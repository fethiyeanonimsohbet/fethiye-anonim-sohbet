import React, { useState, useRef, useEffect } from 'react';
import {
  Mic,
  Square,
  Trash2,
  Send,
  AlertCircle,
  Play,
  Pause,
  RotateCcw,
  Smartphone,
  ExternalLink,
  RefreshCw,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { playRecordStartSound } from '../utils/sound';

interface AudioRecorderProps {
  onSendAudio: (audioBase64: string, durationSeconds: number) => void;
  onCancel: () => void;
}

interface DiagnosticInfo {
  errorName: string;
  errorMessage: string;
  inIframe: boolean;
  policyBlocked: boolean;
  isSecure: boolean;
  hasGetUserMedia: boolean;
  permissionState?: string;
  timestamp: string;
}

export const AudioRecorder: React.FC<AudioRecorderProps> = ({ onSendAudio, onCancel }) => {
  const [status, setStatus] = useState<'recording' | 'preview'>('recording');
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [isRequestingPermission, setIsRequestingPermission] = useState(false);
  const [diagnostics, setDiagnostics] = useState<DiagnosticInfo | null>(null);
  const [showAndroidInfo, setShowAndroidInfo] = useState(false);

  // Preview state
  const [audioBase64, setAudioBase64] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isPlayingPreview, setIsPlayingPreview] = useState(false);
  const [previewCurrentTime, setPreviewCurrentTime] = useState(0);
  const [finalDuration, setFinalDuration] = useState(0);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    // Attempt permission and start recording on initial mount
    requestMicrophoneAndStart();
    return () => {
      cleanup();
    };
  }, []);

  const cleanup = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // ignore
      }
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
      previewAudioRef.current = null;
    }
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
    }
  };

  const inspectEnvironment = async (err?: unknown): Promise<DiagnosticInfo> => {
    const error = err as { name?: string; message?: string };
    const errorName = error?.name || 'UnknownError';
    const errorMessage = error?.message || (err ? String(err) : 'Bilinmeyen hata');

    let inIframe = false;
    try {
      inIframe = window.self !== window.top;
    } catch {
      inIframe = true;
    }

    let policyBlocked = false;
    try {
      const docAny = document as unknown as {
        permissionsPolicy?: { allowsFeature: (f: string) => boolean };
        featurePolicy?: { allowsFeature: (f: string) => boolean };
      };
      if (docAny.permissionsPolicy?.allowsFeature) {
        policyBlocked = !docAny.permissionsPolicy.allowsFeature('microphone');
      } else if (docAny.featurePolicy?.allowsFeature) {
        policyBlocked = !docAny.featurePolicy.allowsFeature('microphone');
      }
    } catch {
      // ignore
    }

    let permissionState: string | undefined;
    if (navigator.permissions && navigator.permissions.query) {
      try {
        const p = await navigator.permissions.query({ name: 'microphone' as PermissionName });
        permissionState = p.state;
      } catch {
        // ignore
      }
    }

    const isSecure = typeof window !== 'undefined' ? Boolean(window.isSecureContext) : false;
    const hasGetUserMedia = Boolean(navigator?.mediaDevices?.getUserMedia);

    return {
      errorName,
      errorMessage,
      inIframe,
      policyBlocked,
      isSecure,
      hasGetUserMedia,
      permissionState,
      timestamp: new Date().toLocaleTimeString('tr-TR'),
    };
  };

  // Direct user-action triggered function for requesting mic and starting recording
  const requestMicrophoneAndStart = async () => {
    setIsRequestingPermission(true);
    setDiagnostics(null);

    // 1. Check secure context
    if (typeof window !== 'undefined' && window.isSecureContext === false) {
      const diag = await inspectEnvironment(new Error('HTTPS_REQUIRED'));
      diag.errorName = 'InsecureContextError';
      diag.errorMessage = 'WebRTC ses kaydı yalnızca HTTPS güvenli bağlantı üzerinden çalıştırılabilir.';
      setDiagnostics(diag);
      setIsRequestingPermission(false);
      return;
    }

    // 2. Check getUserMedia API
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      const diag = await inspectEnvironment(new Error('GETUSERMEDIA_UNSUPPORTED'));
      diag.errorName = 'NotSupportedError';
      diag.errorMessage = 'Tarayıcınız veya mevcut WebView ortamı getUserMedia ses kaydı API’sini desteklemiyor.';
      setDiagnostics(diag);
      setIsRequestingPermission(false);
      return;
    }

    try {
      // 3. Directly call navigator.mediaDevices.getUserMedia({ audio: true })
      // This is the standard WebRTC audio capture request
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      }).catch(async (primaryErr) => {
        // Fallback to basic audio constraints without advanced flags
        console.warn('Advanced audio constraints failed, trying basic audio: true', primaryErr);
        return await navigator.mediaDevices.getUserMedia({ audio: true });
      });

      // Stream successfully acquired!
      streamRef.current = stream;
      setStatus('recording');
      setRecordingSeconds(0);
      setIsPlayingPreview(false);
      setPreviewCurrentTime(0);

      playRecordStartSound();

      // Check supported MIME type
      let mimeType = 'audio/webm';
      if (typeof MediaRecorder !== 'undefined') {
        if (MediaRecorder.isTypeSupported('audio/webm;codecs=opus')) {
          mimeType = 'audio/webm;codecs=opus';
        } else if (MediaRecorder.isTypeSupported('audio/mp4')) {
          mimeType = 'audio/mp4';
        } else if (MediaRecorder.isTypeSupported('audio/ogg;codecs=opus')) {
          mimeType = 'audio/ogg;codecs=opus';
        }
      }

      const recorder = new MediaRecorder(stream, { mimeType });
      mediaRecorderRef.current = recorder;
      audioChunksRef.current = [];

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) {
          audioChunksRef.current.push(e.data);
        }
      };

      recorder.onstop = () => {
        const mime = recorder.mimeType || 'audio/webm';
        const audioBlob = new Blob(audioChunksRef.current, { type: mime });
        const objectUrl = URL.createObjectURL(audioBlob);
        setPreviewUrl(objectUrl);

        // Convert blob to base64 data url for storage/sending
        const reader = new FileReader();
        reader.onloadend = () => {
          const b64 = reader.result as string;
          setAudioBase64(b64);
        };
        reader.readAsDataURL(audioBlob);

        // Setup audio element for preview
        const audio = new Audio(objectUrl);
        previewAudioRef.current = audio;

        audio.addEventListener('timeupdate', () => {
          setPreviewCurrentTime(audio.currentTime);
        });

        audio.addEventListener('ended', () => {
          setIsPlayingPreview(false);
          setPreviewCurrentTime(0);
        });
      };

      recorder.start(100);
      setRecordingSeconds(0);

      timerRef.current = window.setInterval(() => {
        setRecordingSeconds((prev) => {
          // Max 2 minutes audio
          if (prev >= 120) {
            handleStopRecording();
            return prev;
          }
          return prev + 1;
        });
      }, 1000);
    } catch (err: unknown) {
      console.warn('navigator.mediaDevices.getUserMedia kısıtlaması/izni:', err);
      const diag = await inspectEnvironment(err);
      setDiagnostics(diag);
    } finally {
      setIsRequestingPermission(false);
    }
  };

  const handleStopRecording = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }

    const duration = recordingSeconds || 1;
    setFinalDuration(duration);

    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // ignore
      }
    }

    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }

    setStatus('preview');
  };

  const togglePreviewPlay = () => {
    const audio = previewAudioRef.current;
    if (!audio) return;

    if (isPlayingPreview) {
      audio.pause();
      setIsPlayingPreview(false);
    } else {
      audio
        .play()
        .then(() => {
          setIsPlayingPreview(true);
        })
        .catch((e) => {
          console.warn('Preview play warning:', e);
        });
    }
  };

  const handleSend = () => {
    if (!audioBase64) return;
    const dur = finalDuration || recordingSeconds || 1;
    onSendAudio(audioBase64, dur);
    cleanup();
  };

  const handleCancel = () => {
    cleanup();
    onCancel();
  };

  const handleRerecord = () => {
    cleanup();
    requestMicrophoneAndStart();
  };

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  // Diagnosed Error View with Real Cause Analysis
  if (diagnostics) {
    const isIframeConstraint =
      diagnostics.inIframe &&
      (diagnostics.policyBlocked ||
        diagnostics.errorMessage.toLowerCase().includes('permissions-policy') ||
        diagnostics.errorMessage.toLowerCase().includes('permission denied') ||
        diagnostics.errorName === 'NotAllowedError');

    return (
      <div className="flex flex-col gap-3 bg-slate-900 border border-slate-800 text-white p-4 rounded-3xl w-full shadow-2xl animate-in fade-in">
        {/* Header and Cause Badge */}
        <div className="flex items-start gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-amber-500/20 text-amber-400 flex items-center justify-center flex-shrink-0 mt-0.5">
            <AlertCircle className="w-4 h-4" />
          </div>
          <div className="flex-1 text-xs">
            <div className="flex items-center gap-2 mb-1 flex-wrap">
              <span className="font-extrabold text-white text-xs">Mikrofon Erişim Durumu</span>
              <span className="px-2 py-0.5 bg-rose-500/20 text-rose-300 font-mono text-[10px] font-bold rounded-md">
                {diagnostics.errorName}
              </span>
            </div>

            {/* Differentiated explanation based on exact error */}
            {isIframeConstraint ? (
              <p className="text-slate-300 text-[11px] leading-relaxed">
                <strong>AI Studio Önizleme Iframe Kısıtlaması Tespit Edildi:</strong> Önizleme penceresi (<code className="text-teal-300">iframe</code>) tarayıcı Permissions-Policy kuralları gereği mikrofon donanımına erişim izni vermiyor. Bu kısıtlama uygulama kodundan değil, önizleme çerçevesinin izin politikasından kaynaklanmaktadır.
              </p>
            ) : diagnostics.errorName === 'NotAllowedError' ? (
              <p className="text-slate-300 text-[11px] leading-relaxed">
                <strong>Tarayıcı Mikrofon İzni Engellendi:</strong> Tarayıcı adres çubuğundaki kilit simgesinden mikrofon iznini &quot;İzin Ver&quot; olarak değiştirip aşağıdaki butona tekrar tıklayın.
              </p>
            ) : diagnostics.errorName === 'NotFoundError' || diagnostics.errorName === 'DevicesNotFoundError' ? (
              <p className="text-slate-300 text-[11px] leading-relaxed">
                <strong>Mikrofon Cihazı Bulunamadı:</strong> Cihazınıza bağlı aktif bir mikrofon veya ses giriş aygıtı tespit edilemedi.
              </p>
            ) : diagnostics.errorName === 'NotReadableError' || diagnostics.errorName === 'TrackStartError' ? (
              <p className="text-slate-300 text-[11px] leading-relaxed">
                <strong>Mikrofon Meşgul:</strong> Mikrofon donanımı işletim sisteminizdeki başka bir uygulama (Zoom, Meet, telefon araması) tarafından kullanılıyor.
              </p>
            ) : (
              <p className="text-slate-300 text-[11px] leading-relaxed">
                {diagnostics.errorMessage}
              </p>
            )}
          </div>
        </div>

        {/* Technical Diagnostics Box */}
        <div className="p-2.5 bg-slate-950/80 rounded-2xl border border-slate-800 text-[10px] font-mono text-slate-400 space-y-1">
          <div className="flex justify-between">
            <span>Ortam (Iframe):</span>
            <span className={diagnostics.inIframe ? 'text-amber-400' : 'text-emerald-400'}>
              {diagnostics.inIframe ? 'Evet (Önizleme Penceresi)' : 'Hayır (Bağımsız Sekme)'}
            </span>
          </div>
          <div className="flex justify-between">
            <span>Güvenli Bağlantı (HTTPS):</span>
            <span className={diagnostics.isSecure ? 'text-emerald-400' : 'text-rose-400'}>
              {diagnostics.isSecure ? 'Aktif' : 'Pasif (Güvensiz)'}
            </span>
          </div>
          <div className="flex justify-between">
            <span>Tarayıcı İzin Durumu:</span>
            <span className="text-slate-200">{diagnostics.permissionState || 'Bilinmiyor / Sorulmadı'}</span>
          </div>
          <div className="truncate text-slate-500 pt-0.5 border-t border-slate-900">
            Hata Mesajı: {diagnostics.errorMessage}
          </div>
        </div>

        {/* Android / Gerçek Cihaz İzin Bilgilendirmesi Açılır Menüsü */}
        <div className="border-t border-slate-800/80 pt-2">
          <button
            type="button"
            onClick={() => setShowAndroidInfo(!showAndroidInfo)}
            className="flex items-center justify-between w-full text-[11px] text-teal-400 hover:text-teal-300 font-semibold py-1 transition-colors"
          >
            <div className="flex items-center gap-1.5">
              <Smartphone className="w-3.5 h-3.5" />
              <span>Gerçek Android Uygulaması İzin Yapılandırması</span>
            </div>
            {showAndroidInfo ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>

          {showAndroidInfo && (
            <div className="mt-2 p-3 bg-slate-950 rounded-2xl border border-slate-800 text-[10px] text-slate-300 space-y-2 animate-in fade-in">
              <p className="text-slate-400">
                Gerçek Android (Capacitor/Cordova/WebView) uygulamasında mikrofonun çalışması için gereken iki temel yapılandırma:
              </p>
              <div>
                <span className="font-bold text-amber-300 block mb-1">1. AndroidManifest.xml:</span>
                <pre className="bg-slate-900 p-2 rounded-xl text-teal-300 font-mono text-[9px] overflow-x-auto">
{`<uses-permission android:name="android.permission.RECORD_AUDIO" />
<uses-permission android:name="android.permission.MODIFY_AUDIO_SETTINGS" />`}
                </pre>
              </div>
              <div>
                <span className="font-bold text-amber-300 block mb-1">2. Android WebView WebChromeClient:</span>
                <pre className="bg-slate-900 p-2 rounded-xl text-teal-300 font-mono text-[9px] overflow-x-auto">
{`webView.webChromeClient = object : WebChromeClient() {
    override fun onPermissionRequest(request: PermissionRequest) {
        request.grant(request.resources) // RESOURCE_AUDIO_CAPTURE izni
    }
}`}
                </pre>
              </div>
            </div>
          )}
        </div>

        {/* Action Buttons */}
        <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-800 flex-wrap">
          {isIframeConstraint ? (
            <a
              href={typeof window !== 'undefined' ? window.location.href : '#'}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1.5 px-3 py-1.5 bg-teal-500/20 text-teal-300 hover:bg-teal-500/30 text-xs font-bold rounded-xl transition-colors"
            >
              <span>Yeni Sekmede Aç</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          ) : (
            <div />
          )}

          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              disabled={isRequestingPermission}
              onClick={requestMicrophoneAndStart}
              className="flex items-center gap-1.5 px-3.5 py-1.5 bg-teal-600 hover:bg-teal-500 disabled:opacity-50 text-white rounded-xl font-bold text-xs shadow-xs transition-transform active:scale-95"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRequestingPermission ? 'animate-spin' : ''}`} />
              <span>{isRequestingPermission ? 'İzin İsteniyor...' : 'Mikrofon İzni İste / Yeniden Dene'}</span>
            </button>
            <button
              type="button"
              onClick={handleCancel}
              className="px-3.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl font-medium text-xs transition-colors"
            >
              Kapat
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Preview state: User can listen to the recorded audio before sending
  if (status === 'preview') {
    return (
      <div className="flex items-center justify-between w-full bg-slate-900 text-white px-4 py-2.5 rounded-2xl shadow-lg border border-slate-800 animate-in fade-in duration-150">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={togglePreviewPlay}
            className="w-8 h-8 rounded-full bg-teal-500 hover:bg-teal-400 text-slate-950 flex items-center justify-center transition-transform active:scale-95 shadow-xs"
            title={isPlayingPreview ? 'Durdur' : 'Dinle'}
          >
            {isPlayingPreview ? (
              <Pause className="w-4 h-4 fill-current" />
            ) : (
              <Play className="w-4 h-4 fill-current ml-0.5" />
            )}
          </button>

          <div className="flex flex-col">
            <span className="text-xs font-mono font-bold text-teal-300">
              {formatTimer(isPlayingPreview ? previewCurrentTime : finalDuration)}
            </span>
            <span className="text-[10px] text-slate-400">Ön Dinleme</span>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleRerecord}
            className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium rounded-xl transition-colors flex items-center gap-1"
            title="Yeniden Kaydet"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Yeniden</span>
          </button>

          <button
            type="button"
            onClick={handleCancel}
            className="p-1.5 text-slate-400 hover:text-rose-400 hover:bg-slate-800 rounded-xl transition-colors"
            title="İptal Et"
          >
            <Trash2 className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={handleSend}
            disabled={!audioBase64}
            className="flex items-center gap-1 px-3 py-1.5 bg-teal-600 hover:bg-teal-500 disabled:opacity-50 text-white rounded-xl font-bold text-xs shadow-md transition-transform active:scale-95"
            title="Sesli Mesajı Gönder"
          >
            <span>Gönder</span>
            <Send className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    );
  }

  // Active recording state: User can stop to preview or cancel
  return (
    <div className="flex items-center justify-between w-full bg-slate-900 text-white px-4 py-2.5 rounded-2xl shadow-lg border border-slate-800 animate-in fade-in slide-in-from-bottom-2 duration-150">
      <div className="flex items-center gap-3">
        <div className="relative flex items-center justify-center">
          <span className="w-3 h-3 rounded-full bg-rose-500 animate-ping absolute opacity-75" />
          <span className="w-3 h-3 rounded-full bg-rose-600 relative" />
        </div>
        <div className="flex flex-col">
          <span className="text-xs font-mono font-bold tracking-wider text-rose-300">
            {formatTimer(recordingSeconds)}
          </span>
          <span className="text-[10px] text-slate-400">Kayıt Yapılıyor...</span>
        </div>
      </div>

      {/* Live recording wave bars */}
      <div className="flex items-center gap-1 h-5">
        {[20, 50, 85, 45, 95, 60, 35, 80, 25].map((h, i) => (
          <div
            key={i}
            className="w-1 bg-rose-400 rounded-full animate-pulse"
            style={{
              height: `${h}%`,
              animationDelay: `${i * 110}ms`,
            }}
          />
        ))}
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={handleCancel}
          className="p-1.5 text-slate-400 hover:text-rose-400 hover:bg-slate-800 rounded-xl transition-colors"
          title="Kaydı İptal Et"
        >
          <Trash2 className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={handleStopRecording}
          className="flex items-center gap-1.5 px-3 py-1.5 bg-rose-600 hover:bg-rose-500 text-white rounded-xl font-bold text-xs shadow-md transition-transform active:scale-95"
          title="Kaydı Durdur ve Dinle"
        >
          <Square className="w-3.5 h-3.5 fill-current" />
          <span>Durdur & Dinle</span>
        </button>
      </div>
    </div>
  );
};
