import React, { useState, useRef, useEffect } from 'react';
import { Play, Pause, Volume2, Mic, AlertCircle } from 'lucide-react';

interface AudioPlayerProps {
  src: string;
  duration?: number;
  isMyMessage?: boolean;
}

export const AudioPlayer: React.FC<AudioPlayerProps> = ({
  src,
  duration = 0,
  isMyMessage = false,
}) => {
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [audioDuration, setAudioDuration] = useState(duration);
  const [loadError, setLoadError] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  // Normalize src: support data URIs, raw base64, blob, or http
  const normalizedSrc = (() => {
    if (!src) return '';
    if (
      src.startsWith('data:') ||
      src.startsWith('http://') ||
      src.startsWith('https://') ||
      src.startsWith('blob:')
    ) {
      return src;
    }
    return `data:audio/webm;base64,${src}`;
  })();

  useEffect(() => {
    setAudioDuration(duration);
    setCurrentTime(0);
    setIsPlaying(false);
    setLoadError(null);
  }, [src, duration]);

  const handleLoadedMetadata = () => {
    const el = audioRef.current;
    if (el && el.duration && !isNaN(el.duration) && el.duration !== Infinity) {
      setAudioDuration(Math.round(el.duration));
    }
  };

  const handleTimeUpdate = () => {
    const el = audioRef.current;
    if (el) {
      setCurrentTime(el.currentTime);
    }
  };

  const handleEnded = () => {
    setIsPlaying(false);
    setCurrentTime(0);
  };

  const handleAudioError = (e: React.SyntheticEvent<HTMLAudioElement, Event>) => {
    console.warn('Audio playback error on element:', e);
    setLoadError('Ses çalınamıyor');
  };

  const togglePlay = () => {
    const el = audioRef.current;
    if (!el || !normalizedSrc) return;

    if (isPlaying) {
      el.pause();
      setIsPlaying(false);
    } else {
      const playPromise = el.play();
      if (playPromise !== undefined) {
        playPromise
          .then(() => {
            setIsPlaying(true);
            setLoadError(null);
          })
          .catch((err) => {
            console.warn('Audio play was prevented or failed:', err);
            setIsPlaying(false);
            setLoadError('Oynatma engellendi');
          });
      }
    }
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const newTime = Number(e.target.value);
    setCurrentTime(newTime);
    if (audioRef.current) {
      try {
        audioRef.current.currentTime = newTime;
      } catch {
        // ignore
      }
    }
  };

  const formatSeconds = (sec: number) => {
    if (!sec || isNaN(sec) || sec === Infinity) return '0:00';
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  const activeDuration = audioDuration || duration || 1;
  const progressPercent = activeDuration > 0 ? (currentTime / activeDuration) * 100 : 0;

  return (
    <div
      className={`flex flex-col gap-1 py-0.5 px-0.5 min-w-[190px] max-w-xs ${
        isMyMessage ? 'text-white' : 'text-slate-800 dark:text-slate-100'
      }`}
    >
      {/* Hidden audio element managed natively by React */}
      {normalizedSrc && (
        <audio
          ref={audioRef}
          src={normalizedSrc}
          preload="metadata"
          onLoadedMetadata={handleLoadedMetadata}
          onTimeUpdate={handleTimeUpdate}
          onEnded={handleEnded}
          onError={handleAudioError}
        />
      )}

      {/* Header with mic badge */}
      <div
        className={`flex items-center justify-between text-[10px] font-semibold tracking-wide ${
          isMyMessage ? 'text-teal-100' : 'text-slate-500 dark:text-slate-400'
        }`}
      >
        <span className="flex items-center gap-1">
          <Mic className="w-3 h-3" />
          <span>Sesli Mesaj</span>
        </span>
        {loadError && (
          <span className="text-amber-300 text-[9px] flex items-center gap-0.5" title={loadError}>
            <AlertCircle className="w-2.5 h-2.5" />
            <span>{loadError}</span>
          </span>
        )}
      </div>

      <div className="flex items-center gap-2.5">
        <button
          type="button"
          onClick={togglePlay}
          disabled={!normalizedSrc}
          className={`w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 shadow-sm transition-transform active:scale-95 disabled:opacity-50 ${
            isMyMessage
              ? 'bg-white text-teal-700 hover:bg-slate-100'
              : 'bg-teal-600 text-white hover:bg-teal-700'
          }`}
          title={isPlaying ? 'Durdur' : 'Dinle'}
        >
          {isPlaying ? (
            <Pause className="w-4 h-4 fill-current" />
          ) : (
            <Play className="w-4 h-4 fill-current ml-0.5" />
          )}
        </button>

        <div className="flex-1 flex flex-col gap-1">
          {/* Waveform visual mimic with seek slider */}
          <div className="relative h-5 flex items-center gap-0.5 cursor-pointer">
            <input
              type="range"
              min={0}
              max={activeDuration}
              step={0.1}
              value={currentTime}
              onChange={handleSeek}
              className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
            />
            {/* Simulated waveform bars */}
            <div className="w-full flex items-center justify-between gap-[2px] h-full pointer-events-none">
              {[18, 30, 45, 20, 60, 80, 50, 35, 70, 95, 40, 25, 65, 85, 30, 50, 75, 40, 20].map(
                (h, i) => {
                  const barPercent = (i / 19) * 100;
                  const isPassed = barPercent <= progressPercent;
                  return (
                    <div
                      key={i}
                      style={{ height: `${h}%` }}
                      className={`w-1 rounded-full transition-colors duration-150 ${
                        isPassed
                          ? isMyMessage
                            ? 'bg-white'
                            : 'bg-teal-600 dark:bg-teal-400'
                          : isMyMessage
                          ? 'bg-teal-300/60'
                          : 'bg-slate-300 dark:bg-slate-600'
                      }`}
                    />
                  );
                }
              )}
            </div>
          </div>

          <div
            className={`flex items-center justify-between text-[10px] font-mono leading-none ${
              isMyMessage ? 'text-teal-100' : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            <span>{formatSeconds(currentTime)}</span>
            <span className="flex items-center gap-1">
              <Volume2 className="w-3 h-3 opacity-70" />
              {formatSeconds(audioDuration || duration)}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};

