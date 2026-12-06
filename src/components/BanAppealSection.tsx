import React, { useEffect, useMemo, useState } from 'react';
import {
  collection,
  doc,
  onSnapshot,
  query,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  FileText,
  History,
  Loader2,
  Send,
  XCircle,
} from 'lucide-react';
import { auth, db, OperationType } from '../firebase';
import {
  BanAppealItem,
  BanAppealStatus,
  MAX_BAN_APPEAL_REASON_LENGTH,
  MIN_BAN_APPEAL_REASON_LENGTH,
} from '../types';

interface BanAppealSectionProps {
  userId: string;
  username: string;
  onRefreshProfile: () => Promise<void>;
}

const formatAppealDate = (iso?: string): string => {
  if (!iso) return 'Tarih belirtilmemiş';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime()) || parsed.getTime() <= 0) {
    return 'Tarih belirtilmemiş';
  }
  return parsed.toLocaleString('tr-TR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

const getStatusBadgeMeta = (status: BanAppealStatus) => {
  switch (status) {
    case 'accepted':
      return {
        label: 'Kabul Edildi',
        badgeClass: 'bg-emerald-500/20 text-emerald-300 border-emerald-400/35',
        cardBorderClass: 'border-emerald-500/35 bg-emerald-950/25',
        Icon: CheckCircle2,
      };
    case 'rejected':
      return {
        label: 'Reddedildi',
        badgeClass: 'bg-rose-500/20 text-rose-300 border-rose-400/35',
        cardBorderClass: 'border-rose-500/35 bg-rose-950/20',
        Icon: XCircle,
      };
    default:
      return {
        label: 'Beklemede',
        badgeClass: 'bg-amber-500/20 text-amber-300 border-amber-400/35',
        cardBorderClass: 'border-amber-500/30 bg-slate-800/85',
        Icon: Clock,
      };
  }
};

export const BanAppealSection: React.FC<BanAppealSectionProps> = ({
  userId,
  username,
  onRefreshProfile,
}) => {
  const [appeals, setAppeals] = useState<BanAppealItem[]>([]);
  const [isLoadingAppeals, setIsLoadingAppeals] = useState(true);
  const [hasAppealLock, setHasAppealLock] = useState(true);
  const [isLoadingLock, setIsLoadingLock] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [serverIsBanned, setServerIsBanned] = useState(true);

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitSuccess, setSubmitSuccess] = useState<string | null>(null);
  const [isRefreshingProfile, setIsRefreshingProfile] = useState(false);
  const [showHistory, setShowHistory] = useState(false);

  // Kullanıcının yalnızca kendi itirazlarını canlı takip et (composite index gerektirmeden client-side sırala)
  useEffect(() => {
    if (!userId) return;

    setIsLoadingAppeals(true);
    setLoadError(null);

    const q = query(collection(db, 'ban_appeals'), where('userId', '==', userId));
    const unsubscribe = onSnapshot(
      q,
      (snap) => {
        const list: BanAppealItem[] = [];
        snap.forEach((docSnap) => {
          list.push({ id: docSnap.id, ...(docSnap.data() as Omit<BanAppealItem, 'id'>) });
        });
        list.sort((a, b) => {
          const ta = new Date(a.createdAt || 0).getTime();
          const tb = new Date(b.createdAt || 0).getTime();
          return tb - ta;
        });
        setAppeals(list);
        setLoadError(null);
        setIsLoadingAppeals(false);
      },
      (err) => {
        console.error(
          'Firestore Error: ',
          JSON.stringify({
            error: err instanceof Error ? err.message : String(err),
            operationType: OperationType.LIST,
            path: 'ban_appeals',
            authInfo: {
              userId: auth.currentUser?.uid,
              emailVerified: auth.currentUser?.emailVerified,
            },
          })
        );
        setLoadError('İtiraz kayıtları şu anda yüklenemedi. Lütfen tekrar deneyin.');
        setIsLoadingAppeals(false);
      }
    );

    return () => unsubscribe();
  }, [userId]);

  // Kalıcı tek seferlik itiraz kilidini canlı takip et
  useEffect(() => {
    if (!userId) return;

    setIsLoadingLock(true);
    const lockUnsub = onSnapshot(
      doc(db, 'ban_appeal_locks', userId),
      (snap) => {
        setHasAppealLock(snap.exists());
        setIsLoadingLock(false);
      },
      (err) => {
        console.error(
          'Firestore Error: ',
          JSON.stringify({
            error: err instanceof Error ? err.message : String(err),
            operationType: OperationType.GET,
            path: `ban_appeal_locks/${userId}`,
            authInfo: {
              userId: auth.currentUser?.uid,
              emailVerified: auth.currentUser?.emailVerified,
            },
          })
        );
        // Güvenlik için hata durumunda kilitli varsay
        setHasAppealLock(true);
        setIsLoadingLock(false);
      }
    );

    return () => lockUnsub();
  }, [userId]);

  // Yasak kaldırma kararını anlık algıla
  useEffect(() => {
    if (!userId) return;

    const unsubscribe = onSnapshot(
      doc(db, 'users', userId),
      (snap) => {
        if (snap.exists()) {
          setServerIsBanned(Boolean(snap.data()?.isBanned));
        }
      },
      () => {
        // Sessizce mevcut profil durumunu koru
      }
    );

    return () => unsubscribe();
  }, [userId]);

  const latestAppeal = appeals[0] || null;
  const pastAppeals = useMemo(() => appeals.slice(1), [appeals]);
  const isCheckingEligibility = isLoadingAppeals || isLoadingLock;
  const hasUsedAppeal = appeals.length > 0 || hasAppealLock;
  const canSubmitNewAppeal =
    serverIsBanned && !isCheckingEligibility && !hasUsedAppeal;

  const handleOpenForm = () => {
    if (!canSubmitNewAppeal) return;
    setFormError(null);
    setSubmitSuccess(null);
    setIsFormOpen(true);
  };

  const handleSubmitAppeal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmitNewAppeal || isSubmitting) return;

    const trimmed = reason.trim();
    if (trimmed.length < MIN_BAN_APPEAL_REASON_LENGTH) {
      setFormError(
        `Lütfen itiraz gerekçenizi en az ${MIN_BAN_APPEAL_REASON_LENGTH} karakter olacak şekilde açıklayın.`
      );
      return;
    }
    if (trimmed.length > MAX_BAN_APPEAL_REASON_LENGTH) {
      setFormError(
        `İtiraz gerekçesi en fazla ${MAX_BAN_APPEAL_REASON_LENGTH} karakter olabilir.`
      );
      return;
    }

    setIsSubmitting(true);
    setFormError(null);
    setSubmitSuccess(null);

    try {
      const nowIso = new Date().toISOString();
      const appealRef = doc(collection(db, 'ban_appeals'));
      const lockRef = doc(db, 'ban_appeal_locks', userId);

      const batch = writeBatch(db);
      batch.set(appealRef, {
        id: appealRef.id,
        userId,
        username,
        reason: trimmed,
        status: 'pending',
        createdAt: nowIso,
        updatedAt: nowIso,
      });
      batch.set(lockRef, {
        userId,
        appealId: appealRef.id,
        createdAt: nowIso,
      });

      await batch.commit();

      setReason('');
      setIsFormOpen(false);
      setSubmitSuccess('İtiraz başvurunuz yönetici incelemesine güvenle iletildi.');
    } catch (err: unknown) {
      const rawMsg = err instanceof Error ? err.message : String(err);
      console.error(
        'Firestore Error: ',
        JSON.stringify({
          error: rawMsg,
          operationType: OperationType.WRITE,
          path: 'ban_appeals',
          authInfo: {
            userId: auth.currentUser?.uid,
            emailVerified: auth.currentUser?.emailVerified,
          },
        })
      );
      if (
        rawMsg.toLowerCase().includes('permission-denied') ||
        rawMsg.toLowerCase().includes('missing or insufficient permissions')
      ) {
        setFormError(
          'Her hesap için yalnızca bir kez itiraz başvurusu yapılabilir. İtiraz hakkınız daha önce kullanıldığı için yeni başvuru gönderilemez.'
        );
      } else {
        setFormError('İtirazınız gönderilirken bir hata oluştu. Lütfen tekrar deneyin.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleContinueIntoApp = async () => {
    if (isRefreshingProfile) return;
    setIsRefreshingProfile(true);
    try {
      await onRefreshProfile();
    } finally {
      setIsRefreshingProfile(false);
    }
  };

  return (
    <div className="w-full max-w-sm mt-5 space-y-3 text-left">
      {/* Yasağı kaldırılmış kullanıcılar için devam kartı */}
      {!serverIsBanned && (
        <div className="p-4 rounded-2xl bg-emerald-500/15 border border-emerald-400/40 space-y-2.5">
          <div className="flex items-center gap-2 text-emerald-300">
            <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
            <span className="text-xs font-extrabold">Hesabınızın Yasağı Kaldırıldı</span>
          </div>
          <p className="text-[11px] text-slate-200 leading-relaxed">
            Hesabınız yönetici tarafından yeniden erişime açılmıştır. Sohbete devam edebilirsiniz.
          </p>
          <button
            type="button"
            disabled={isRefreshingProfile}
            onClick={handleContinueIntoApp}
            className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-teal-500 to-cyan-600 hover:brightness-105 text-white font-bold text-xs shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
          >
            {isRefreshingProfile ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Hesap Yükleniyor...</span>
              </>
            ) : (
              <span>Uygulamaya Devam Et</span>
            )}
          </button>
        </div>
      )}

      {submitSuccess && (
        <div className="p-3 rounded-2xl bg-teal-500/15 border border-teal-400/35 text-teal-200 text-xs flex items-start gap-2">
          <CheckCircle2 className="w-4 h-4 text-teal-300 flex-shrink-0 mt-0.5" />
          <span>{submitSuccess}</span>
        </div>
      )}

      {loadError && (
        <div className="p-3 rounded-2xl bg-rose-500/15 border border-rose-400/35 text-rose-200 text-xs flex items-start gap-2">
          <AlertCircle className="w-4 h-4 text-rose-300 flex-shrink-0 mt-0.5" />
          <span>{loadError}</span>
        </div>
      )}

      {/* Son itiraz durum kartı */}
      {isCheckingEligibility ? (
        <div className="p-4 rounded-2xl bg-slate-800/70 border border-slate-700/80 flex items-center justify-center gap-2 text-xs text-slate-300">
          <Loader2 className="w-4 h-4 animate-spin text-cyan-400" />
          <span>İtiraz durumu kontrol ediliyor...</span>
        </div>
      ) : latestAppeal ? (() => {
          const meta = getStatusBadgeMeta(latestAppeal.status);
          const StatusIcon = meta.Icon;

          return (
            <div className={`p-4 rounded-2xl border space-y-2.5 ${meta.cardBorderClass}`}>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-slate-300 flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5 text-cyan-300" />
                  <span>İtiraz Başvurunuz</span>
                </span>
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold border ${meta.badgeClass}`}
                >
                  <StatusIcon className="w-3 h-3" />
                  <span>{meta.label}</span>
                </span>
              </div>

              <p className="text-[10px] text-slate-400">
                Başvuru Tarihi: {formatAppealDate(latestAppeal.createdAt)}
              </p>

              <div className="p-2.5 rounded-xl bg-slate-900/70 border border-slate-700/70">
                <span className="text-[10px] font-bold uppercase tracking-wide text-slate-400 block mb-1">
                  İtiraz Gerekçeniz
                </span>
                <p className="text-xs text-slate-200 whitespace-pre-wrap break-words leading-relaxed">
                  {latestAppeal.reason}
                </p>
              </div>

              {latestAppeal.status === 'pending' && (
                <p className="text-[11px] text-amber-200/90 leading-relaxed">
                  Başvurunuz yönetici incelemesindedir. Her kullanıcı hesabı boyunca yalnızca bir kez itiraz başvurusu yapabilir.
                </p>
              )}

              {(latestAppeal.status === 'accepted' || latestAppeal.status === 'rejected') && (
                <div className="p-2.5 rounded-xl bg-slate-950/60 border border-slate-700/70 space-y-1">
                  <div className="flex items-center justify-between gap-2 text-[10px] text-slate-400">
                    <span className="font-bold text-slate-300">Yönetici Kararı</span>
                    {latestAppeal.decidedAt && (
                      <span>{formatAppealDate(latestAppeal.decidedAt)}</span>
                    )}
                  </div>
                  <p className="text-xs text-slate-200 whitespace-pre-wrap break-words leading-relaxed">
                    {latestAppeal.adminNote
                      ? latestAppeal.adminNote
                      : latestAppeal.status === 'accepted'
                      ? 'İtirazınız kabul edilerek hesap yasağınız kaldırıldı.'
                      : 'İtirazınız yönetici tarafından reddedildi.'}
                  </p>
                </div>
              )}

              {latestAppeal.status === 'rejected' && (
                <p className="text-[11px] text-rose-200/90 leading-relaxed">
                  Tek seferlik itiraz hakkınız kullanılmıştır. Reddedilen başvurunun ardından yeni bir itiraz gönderilemez.
                </p>
              )}
            </div>
          );
        })() : hasAppealLock && serverIsBanned ? (
        <div className="p-3.5 rounded-2xl bg-slate-800/80 border border-slate-700/80 text-xs text-slate-300 leading-relaxed">
          Bu hesap için tek seferlik itiraz hakkı daha önce kullanılmıştır. Yeni bir itiraz başvurusu yapılamaz.
        </div>
      ) : null}

      {/* Karara İtiraz Et Butonu veya İtiraz Formu (Yalnızca hiç itiraz hakkı kullanılmamışsa) */}
      {!isCheckingEligibility && canSubmitNewAppeal && !isFormOpen && (
        <div className="space-y-1.5">
          <p className="text-[11px] text-slate-400 text-center">
            Her hesap için yalnızca bir kez itiraz başvurusu yapılabilir.
          </p>
          <button
            type="button"
            onClick={handleOpenForm}
            className="w-full py-2.5 px-4 bg-gradient-to-r from-cyan-500 via-teal-600 to-sky-800 hover:brightness-110 text-white font-bold text-xs rounded-xl shadow-md shadow-teal-900/40 transition-all active:scale-98 flex items-center justify-center gap-2 cursor-pointer"
          >
            <FileText className="w-4 h-4" />
            <span>Karara İtiraz Et</span>
          </button>
        </div>
      )}

      {isFormOpen && canSubmitNewAppeal && (
        <form
          onSubmit={handleSubmitAppeal}
          className="p-4 rounded-2xl bg-slate-800/90 border border-cyan-500/35 space-y-3 shadow-lg"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-extrabold text-cyan-200 flex items-center gap-1.5">
              <FileText className="w-3.5 h-3.5 text-cyan-400" />
              <span>Yöneticiye İtiraz Başvurusu</span>
            </h3>
            <span className="text-[10px] text-slate-400 font-mono">
              {reason.trim().length}/{MAX_BAN_APPEAL_REASON_LENGTH}
            </span>
          </div>

          <p className="text-[11px] text-slate-300 leading-relaxed">
            Hesabınızın neden yeniden açılması gerektiğini açık ve saygılı bir dille yazın.
          </p>

          {formError && (
            <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-400/35 text-rose-200 text-[11px] flex items-start gap-1.5">
              <AlertCircle className="w-3.5 h-3.5 flex-shrink-0 mt-0.5 text-rose-300" />
              <span>{formError}</span>
            </div>
          )}

          <textarea
            value={reason}
            onChange={(e) => {
              setReason(e.target.value);
              if (formError) setFormError(null);
            }}
            rows={4}
            maxLength={MAX_BAN_APPEAL_REASON_LENGTH}
            placeholder="İtiraz gerekçenizi yazın (en az 10 karakter)..."
            className="w-full p-3 text-xs bg-slate-900/90 text-slate-100 placeholder:text-slate-500 rounded-xl border border-slate-700 focus:border-cyan-400 focus:ring-2 focus:ring-cyan-500/30 outline-none resize-none"
          />

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => {
                setIsFormOpen(false);
                setFormError(null);
              }}
              className="flex-1 py-2 text-xs font-bold text-slate-200 bg-slate-700 hover:bg-slate-600 rounded-xl transition-colors cursor-pointer disabled:opacity-50"
            >
              Vazgeç
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="flex-1 py-2 text-xs font-bold text-white bg-gradient-to-r from-cyan-500 to-teal-600 hover:brightness-110 rounded-xl shadow-xs transition-all flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Gönderiliyor...</span>
                </>
              ) : (
                <>
                  <Send className="w-3.5 h-3.5" />
                  <span>İtirazı Gönder</span>
                </>
              )}
            </button>
          </div>
        </form>
      )}

      {/* Önceki başvurular geçmişi */}
      {pastAppeals.length > 0 && (
        <div className="pt-1">
          <button
            type="button"
            onClick={() => setShowHistory((prev) => !prev)}
            className="w-full py-2 px-3 rounded-xl bg-slate-800/70 hover:bg-slate-800 border border-slate-700/80 text-[11px] font-bold text-slate-300 flex items-center justify-between cursor-pointer transition-colors"
          >
            <span className="inline-flex items-center gap-1.5">
              <History className="w-3.5 h-3.5 text-cyan-400" />
              <span>Önceki Başvurular ({pastAppeals.length})</span>
            </span>
            {showHistory ? (
              <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
            )}
          </button>

          {showHistory && (
            <div className="mt-2 space-y-2">
              {pastAppeals.map((item) => {
                const meta = getStatusBadgeMeta(item.status);
                const ItemIcon = meta.Icon;
                return (
                  <div
                    key={item.id}
                    className="p-3 rounded-xl bg-slate-800/60 border border-slate-700/70 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] text-slate-400">
                        {formatAppealDate(item.createdAt)}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${meta.badgeClass}`}
                      >
                        <ItemIcon className="w-3 h-3" />
                        <span>{meta.label}</span>
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-200 whitespace-pre-wrap break-words">
                      {item.reason}
                    </p>
                    {item.adminNote && (
                      <p className="text-[10px] text-slate-400 border-t border-slate-700/60 pt-1">
                        Yönetici Açıklaması: {item.adminNote}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
