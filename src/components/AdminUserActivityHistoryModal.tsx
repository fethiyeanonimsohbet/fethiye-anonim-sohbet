import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  History,
  Loader2,
  AlertCircle,
  UserCheck,
  Snowflake,
  Trash2,
  Bell,
  Flag,
  MessageCircle,
  Clock,
  Info,
  ShieldAlert,
} from 'lucide-react';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  where,
} from 'firebase/firestore';
import { db, ADMIN_UID, getDisplayUsername } from '../firebase';
import { useAuth } from '../context/AuthContext';
import {
  Chat,
  NotificationItem,
  ReportItem,
  UserPrivate,
  UserProfile,
} from '../types';

interface AdminUserActivityHistoryModalProps {
  user: UserProfile | null;
  usersByUid: Map<string, UserProfile>;
  onClose: () => void;
}

interface TimelineEvent {
  id: string;
  timestampMs: number;
  isoDate: string;
  title: string;
  detail: string;
  sourceLabel: string;
  category: 'account' | 'freeze' | 'deletion' | 'notification' | 'report' | 'chat';
}

const parseValidTimestampMs = (iso?: unknown): number | null => {
  if (typeof iso !== 'string' || !iso.trim()) return null;
  const ms = new Date(iso).getTime();
  if (Number.isNaN(ms) || ms <= 0) return null;
  return ms;
};

const formatDateTimeTr = (iso: string): string => {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime()) || date.getTime() <= 0) return iso;
  return date.toLocaleString('tr-TR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

const getReportStatusLabel = (status: ReportItem['status']): string => {
  switch (status) {
    case 'pending':
      return 'Beklemede';
    case 'reviewed':
      return 'İncelendi';
    case 'dismissed':
      return 'Reddedildi';
    case 'action_taken':
      return 'İşlem Yapıldı';
    default:
      return status;
  }
};

const getChatStatusLabel = (status: Chat['status']): string => {
  switch (status) {
    case 'closed':
      return 'Kapalı';
    case 'blocked':
      return 'Engelli';
    default:
      return 'Aktif';
  }
};

export const AdminUserActivityHistoryModal: React.FC<AdminUserActivityHistoryModalProps> = ({
  user,
  usersByUid,
  onClose,
}) => {
  const { currentUser, isAdmin } = useAuth();

  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [freshProfile, setFreshProfile] = useState<UserProfile | null>(null);
  const [privateData, setPrivateData] = useState<UserPrivate | null>(null);
  const [events, setEvents] = useState<TimelineEvent[]>([]);

  const isVerifiedAdmin = Boolean(isAdmin && currentUser?.uid === ADMIN_UID);

  useEffect(() => {
    if (!user) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [user, onClose]);

  useEffect(() => {
    if (!user || !isVerifiedAdmin) {
      setFreshProfile(null);
      setPrivateData(null);
      setEvents([]);
      return;
    }

    let isMounted = true;

    const loadActivityHistory = async () => {
      setIsLoading(true);
      setLoadError(null);
      setFreshProfile(null);
      setPrivateData(null);
      setEvents([]);

      try {
        const [
          userSnapRes,
          privateSnapRes,
          notifSnapRes,
          reportedSnapRes,
          reporterSnapRes,
          chatsSnapRes,
        ] = await Promise.allSettled([
          getDoc(doc(db, 'users', user.uid)),
          getDoc(doc(db, 'user_private', user.uid)),
          getDocs(query(collection(db, 'notifications'), where('recipientUid', '==', user.uid))),
          getDocs(query(collection(db, 'reports'), where('reportedUserId', '==', user.uid))),
          getDocs(query(collection(db, 'reports'), where('reporterId', '==', user.uid))),
          getDocs(query(collection(db, 'chats'), where('participantIds', 'array-contains', user.uid))),
        ]);

        if (!isMounted) return;

        const loadedProfile: UserProfile | null =
          userSnapRes.status === 'fulfilled' && userSnapRes.value.exists()
            ? (userSnapRes.value.data() as UserProfile)
            : user;

        const loadedPrivate: UserPrivate | null =
          privateSnapRes.status === 'fulfilled' && privateSnapRes.value.exists()
            ? (privateSnapRes.value.data() as UserPrivate)
            : null;

        setFreshProfile(loadedProfile);
        setPrivateData(loadedPrivate);

        const timeline: TimelineEvent[] = [];

        // 1. users/{uid} tarihli kayıtları
        if (loadedProfile) {
          const createdMs = parseValidTimestampMs(loadedProfile.createdAt);
          if (createdMs !== null && loadedProfile.createdAt) {
            timeline.push({
              id: `user-created-${user.uid}`,
              timestampMs: createdMs,
              isoDate: loadedProfile.createdAt,
              title: 'Hesap Oluşturuldu',
              detail: `Kullanıcı adı: @${getDisplayUsername(loadedProfile.uid, loadedProfile.username)}`,
              sourceLabel: 'users',
              category: 'account',
            });
          }

          const lastSeenMs = parseValidTimestampMs(loadedProfile.lastSeen);
          if (lastSeenMs !== null && loadedProfile.lastSeen) {
            timeline.push({
              id: `user-lastseen-${user.uid}`,
              timestampMs: lastSeenMs,
              isoDate: loadedProfile.lastSeen,
              title: 'Son Görülme Kaydı',
              detail: loadedProfile.isGhostMode
                ? 'Hayalet modu şu anda açık.'
                : 'Son çevrimiçi aktivite sinyali.',
              sourceLabel: 'users',
              category: 'account',
            });
          }
        }

        // 2. user_private/{uid} tarihli kayıtları (dondurma, aktifleştirme, silme süreci)
        if (loadedPrivate) {
          const frozenMs = parseValidTimestampMs(loadedPrivate.frozenAt);
          if (frozenMs !== null && loadedPrivate.frozenAt) {
            timeline.push({
              id: `priv-frozen-${user.uid}`,
              timestampMs: frozenMs,
              isoDate: loadedPrivate.frozenAt,
              title: 'Hesap Donduruldu',
              detail: loadedPrivate.isFrozen
                ? 'Hesap şu anda dondurulmuş durumda.'
                : 'Hesap bu tarihte dondurulmuş (mevcut durumda aktif).',
              sourceLabel: 'user_private',
              category: 'freeze',
            });
          }

          const reactivatedMs = parseValidTimestampMs(loadedPrivate.reactivatedAt);
          if (reactivatedMs !== null && loadedPrivate.reactivatedAt) {
            timeline.push({
              id: `priv-reactivated-${user.uid}`,
              timestampMs: reactivatedMs,
              isoDate: loadedPrivate.reactivatedAt,
              title: 'Hesap Yeniden Aktifleştirildi',
              detail: 'Dondurulmuş hesap yeniden etkinleştirildi.',
              sourceLabel: 'user_private',
              category: 'freeze',
            });
          }

          const deletionMs = parseValidTimestampMs(loadedPrivate.deletionStartedAt);
          if (deletionMs !== null && loadedPrivate.deletionStartedAt) {
            const reasonText = loadedPrivate.deletionReason
              ? `Sebep: ${loadedPrivate.deletionReason}`
              : 'Hesap silme talebi kaydı mevcut.';
            timeline.push({
              id: `priv-deletion-${user.uid}`,
              timestampMs: deletionMs,
              isoDate: loadedPrivate.deletionStartedAt,
              title: 'Hesap Silme Süreci Başlatıldı',
              detail: `${reasonText}${loadedPrivate.deletionInProgress ? ' (Süreç aktif)' : ''}`,
              sourceLabel: 'user_private',
              category: 'deletion',
            });
          }

          const updatedMs = parseValidTimestampMs(loadedPrivate.updatedAt);
          if (
            updatedMs !== null &&
            loadedPrivate.updatedAt &&
            loadedPrivate.updatedAt !== loadedPrivate.frozenAt &&
            loadedPrivate.updatedAt !== loadedPrivate.reactivatedAt &&
            loadedPrivate.updatedAt !== loadedPrivate.deletionStartedAt
          ) {
            timeline.push({
              id: `priv-updated-${user.uid}`,
              timestampMs: updatedMs,
              isoDate: loadedPrivate.updatedAt,
              title: 'Özel Hesap Kaydı Güncellendi',
              detail: 'Gizlilik, engelleme, okundu veya hesap ayarları son güncelleme tarihi.',
              sourceLabel: 'user_private',
              category: 'account',
            });
          }
        }

        // 3. notifications kayıtları
        if (notifSnapRes.status === 'fulfilled') {
          notifSnapRes.value.forEach((d) => {
            const n = d.data() as NotificationItem;
            const createdMs = parseValidTimestampMs(n.createdAt);
            if (createdMs !== null && n.createdAt) {
              timeline.push({
                id: `notif-created-${d.id}`,
                timestampMs: createdMs,
                isoDate: n.createdAt,
                title: 'Yönetici Bildirimi Gönderildi',
                detail: `Başlık: "${n.title}" (${n.isRead ? 'Okundu' : 'Okunmadı'})`,
                sourceLabel: 'notifications',
                category: 'notification',
              });
            }

            const readMs = parseValidTimestampMs(n.readAt);
            if (readMs !== null && n.readAt) {
              timeline.push({
                id: `notif-read-${d.id}`,
                timestampMs: readMs,
                isoDate: n.readAt,
                title: 'Yönetici Bildirimi Okundu',
                detail: `Başlık: "${n.title}"`,
                sourceLabel: 'notifications',
                category: 'notification',
              });
            }

            const dismissedMs = parseValidTimestampMs(n.dismissedAt);
            if (dismissedMs !== null && n.dismissedAt) {
              timeline.push({
                id: `notif-dismissed-${d.id}`,
                timestampMs: dismissedMs,
                isoDate: n.dismissedAt,
                title: 'Yönetici Bildirimi Kapatıldı',
                detail: `Başlık: "${n.title}"`,
                sourceLabel: 'notifications',
                category: 'notification',
              });
            }
          });
        }

        // 4. reports kayıtları (id bazlı tekilleştirilmiş)
        const reportDocsMap = new Map<string, ReportItem>();
        if (reportedSnapRes.status === 'fulfilled') {
          reportedSnapRes.value.forEach((d) => {
            reportDocsMap.set(d.id, { id: d.id, ...(d.data() as Omit<ReportItem, 'id'>) });
          });
        }
        if (reporterSnapRes.status === 'fulfilled') {
          reporterSnapRes.value.forEach((d) => {
            if (!reportDocsMap.has(d.id)) {
              reportDocsMap.set(d.id, { id: d.id, ...(d.data() as Omit<ReportItem, 'id'>) });
            }
          });
        }

        reportDocsMap.forEach((rep) => {
          const repMs = parseValidTimestampMs(rep.createdAt);
          if (repMs === null || !rep.createdAt) return;

          const isTarget = rep.reportedUserId === user.uid;
          const isReporter = rep.reporterId === user.uid;
          const statusLabel = getReportStatusLabel(rep.status);

          if (isTarget) {
            const reporterName = getDisplayUsername(
              rep.reporterId,
              usersByUid.get(rep.reporterId)?.username,
              rep.reporterId
            );
            timeline.push({
              id: `report-target-${rep.id}`,
              timestampMs: repMs,
              isoDate: rep.createdAt,
              title: 'Kullanıcı Hakkında Şikâyet Kaydı',
              detail: `Sebep: ${rep.reason} • Durum: ${statusLabel} • Bildiren: @${reporterName}`,
              sourceLabel: 'reports',
              category: 'report',
            });
          } else if (isReporter) {
            const targetName = getDisplayUsername(
              rep.reportedUserId,
              usersByUid.get(rep.reportedUserId)?.username || rep.reportedUsername
            );
            timeline.push({
              id: `report-reporter-${rep.id}`,
              timestampMs: repMs,
              isoDate: rep.createdAt,
              title: 'Kullanıcı Şikâyet Bildirdi',
              detail: `Hedef: @${targetName} • Sebep: ${rep.reason} • Durum: ${statusLabel}`,
              sourceLabel: 'reports',
              category: 'report',
            });
          }
        });

        // 5. chats kayıtları
        if (chatsSnapRes.status === 'fulfilled') {
          chatsSnapRes.value.forEach((d) => {
            const c = { id: d.id, ...(d.data() as Omit<Chat, 'id'>) };
            const partnerUid =
              c.participantIds?.find((id) => id !== user.uid) || c.participantIds?.[0];
            const partnerProfile = partnerUid ? usersByUid.get(partnerUid) : undefined;
            const partnerIdx =
              partnerUid && Array.isArray(c.participantIds)
                ? c.participantIds.indexOf(partnerUid)
                : -1;
            const fallbackPartnerName =
              partnerIdx >= 0 && Array.isArray(c.participantUsernames)
                ? c.participantUsernames[partnerIdx]
                : undefined;
            const partnerName = partnerUid
              ? getDisplayUsername(partnerUid, partnerProfile?.username || fallbackPartnerName, 'Bilinmeyen')
              : 'Bilinmeyen';

            const chatCreatedMs = parseValidTimestampMs(c.createdAt);
            if (chatCreatedMs !== null && c.createdAt) {
              timeline.push({
                id: `chat-created-${c.id}`,
                timestampMs: chatCreatedMs,
                isoDate: c.createdAt,
                title: 'Sohbet Oluşturuldu',
                detail: `Karşı taraf: @${partnerName} • Başlatan: ${
                  c.starterUserId === user.uid ? 'Bu kullanıcı' : '@' + partnerName
                } • Mevcut durum: ${getChatStatusLabel(c.status)}`,
                sourceLabel: 'chats',
                category: 'chat',
              });
            }

            const lastMsgMs = parseValidTimestampMs(c.lastMessageTime);
            if (lastMsgMs !== null && c.lastMessageTime && c.lastMessageTime !== c.createdAt) {
              const lastSenderName =
                c.lastSenderId === user.uid
                  ? 'Bu kullanıcı'
                  : '@' +
                    getDisplayUsername(
                      c.lastSenderId,
                      usersByUid.get(c.lastSenderId)?.username || fallbackPartnerName,
                      'Diğer taraf'
                    );
              timeline.push({
                id: `chat-lastmsg-${c.id}`,
                timestampMs: lastMsgMs,
                isoDate: c.lastMessageTime,
                title: 'Sohbette Son Mesaj Hareketi',
                detail: `Karşı taraf: @${partnerName} • Son gönderen: ${lastSenderName}`,
                sourceLabel: 'chats',
                category: 'chat',
              });
            }
          });
        }

        timeline.sort((a, b) => b.timestampMs - a.timestampMs);
        setEvents(timeline);
      } catch (err) {
        console.error('Admin user activity history error:', err);
        if (isMounted) {
          setLoadError('Kullanıcı işlem geçmişi okunurken bir hata oluştu.');
        }
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    };

    void loadActivityHistory();

    return () => {
      isMounted = false;
    };
  }, [user, isVerifiedAdmin, usersByUid]);

  if (!user || !isVerifiedAdmin) return null;

  const displayName = getDisplayUsername(user.uid, (freshProfile || user).username);
  const effectiveProfile = freshProfile || user;

  const getCategoryIcon = (category: TimelineEvent['category']) => {
    switch (category) {
      case 'freeze':
        return <Snowflake className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />;
      case 'deletion':
        return <Trash2 className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />;
      case 'notification':
        return <Bell className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />;
      case 'report':
        return <Flag className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />;
      case 'chat':
        return <MessageCircle className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />;
      default:
        return <UserCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />;
    }
  };

  return typeof document !== 'undefined'
    ? createPortal(
        <div
          className="fixed inset-0 z-[9990] bg-slate-950/65 dark:bg-black/80 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-in fade-in duration-150"
          onClick={onClose}
        >
          <div
            className="bg-white dark:bg-slate-900 rounded-[28px] max-w-xl w-full max-h-[86vh] overflow-hidden shadow-2xl border border-sky-100 dark:border-slate-800 flex flex-col animate-in zoom-in-95 duration-150"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Üst Başlık */}
            <div className="px-4 py-3.5 bg-gradient-to-r from-[#072a60] via-[#0b588f] to-[#0891b2] text-white flex items-center justify-between gap-3 flex-shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-2xl bg-white/15 border border-white/25 flex items-center justify-center flex-shrink-0">
                  <History className="w-4 h-4 text-cyan-100" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-black truncate">
                    @{displayName} – İşlem Geçmişi
                  </h3>
                  <p className="text-[11px] text-cyan-100/90 truncate">
                    Firestore mevcut kayıtları (salt okunur)
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 border border-white/25 text-white flex items-center justify-center transition-colors cursor-pointer flex-shrink-0"
                aria-label="Kapat"
                title="Kapat"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* İçerik */}
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {isLoading ? (
                <div className="py-16 flex flex-col items-center justify-center gap-2 text-slate-500 dark:text-slate-400 text-xs">
                  <Loader2 className="w-6 h-6 animate-spin text-teal-600" />
                  <span>Mevcut Firestore kayıtları inceleniyor...</span>
                </div>
              ) : loadError ? (
                <div className="p-3 rounded-2xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 flex-shrink-0" />
                  <span>{loadError}</span>
                </div>
              ) : (
                <>
                  {/* Mevcut Durum (Anlık Alanlar - Tarihsel Olay Değildir) */}
                  <div className="p-3.5 rounded-2xl bg-sky-50/70 dark:bg-slate-800/70 border border-sky-100 dark:border-slate-700/80 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="text-xs font-black text-[#0c2344] dark:text-slate-100 flex items-center gap-1.5">
                        <ShieldAlert className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                        <span>Mevcut Hesap Durumu (Anlık)</span>
                      </h4>
                      <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                        Tarih içermez
                      </span>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-[11px]">
                      <div className="p-2 rounded-xl bg-white dark:bg-slate-900 border border-sky-100 dark:border-slate-700">
                        <span className="text-[10px] text-slate-400 block">Yasak Durumu</span>
                        <span
                          className={`font-bold ${
                            effectiveProfile.isBanned
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-emerald-700 dark:text-emerald-400'
                          }`}
                        >
                          {effectiveProfile.isBanned ? 'Yasaklı' : 'Aktif'}
                        </span>
                      </div>

                      <div className="p-2 rounded-xl bg-white dark:bg-slate-900 border border-sky-100 dark:border-slate-700">
                        <span className="text-[10px] text-slate-400 block">Hayalet Modu</span>
                        <span className="font-bold text-[#0c2344] dark:text-slate-200">
                          {effectiveProfile.isGhostMode ? 'Açık' : 'Kapalı'}
                        </span>
                      </div>

                      <div className="p-2 rounded-xl bg-white dark:bg-slate-900 border border-sky-100 dark:border-slate-700">
                        <span className="text-[10px] text-slate-400 block">Keşfet Görünürlüğü</span>
                        <span className="font-bold text-[#0c2344] dark:text-slate-200">
                          {(effectiveProfile.showInDiscover ?? true) ? 'Görünür' : 'Gizli'}
                        </span>
                      </div>

                      {privateData && (
                        <>
                          <div className="p-2 rounded-xl bg-white dark:bg-slate-900 border border-sky-100 dark:border-slate-700">
                            <span className="text-[10px] text-slate-400 block">Hesap Dondurma</span>
                            <span
                              className={`font-bold ${
                                privateData.isFrozen
                                  ? 'text-sky-600 dark:text-sky-400'
                                  : 'text-slate-700 dark:text-slate-200'
                              }`}
                            >
                              {privateData.isFrozen ? 'Dondurulmuş' : 'Hayır'}
                            </span>
                          </div>

                          <div className="p-2 rounded-xl bg-white dark:bg-slate-900 border border-sky-100 dark:border-slate-700">
                            <span className="text-[10px] text-slate-400 block">Silme Süreci</span>
                            <span
                              className={`font-bold ${
                                privateData.deletionInProgress
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : 'text-slate-700 dark:text-slate-200'
                              }`}
                            >
                              {privateData.deletionInProgress ? 'Aktif' : 'Yok'}
                            </span>
                          </div>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Şeffaflık Notu */}
                  <div className="p-2.5 rounded-2xl bg-amber-50/70 dark:bg-amber-500/10 border border-amber-200/80 dark:border-amber-500/30 text-[11px] text-amber-800 dark:text-amber-300 flex items-start gap-2">
                    <Info className="w-3.5 h-3.5 flex-shrink-0 mt-0.5" />
                    <span>
                      Aşağıda yalnızca Firestore kayıtlarında gerçek tarih damgasıyla bulunan veriler listelenir. Ayrı bir geçmiş denetim günlüğü tutulmadığı için kaydedilmemiş eski işlemler (ör. geçmiş yasaklama sayıları) gösterilmez.
                    </span>
                  </div>

                  {/* Kronolojik Tarihsel Kayıtlar */}
                  <div className="space-y-2">
                    <h4 className="text-xs font-black text-[#0c2344] dark:text-slate-100 flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                      <span>Kayıtlı Tarihli Hareketler ({events.length})</span>
                    </h4>

                    {events.length === 0 ? (
                      <div className="py-10 px-4 text-center rounded-2xl border border-dashed border-sky-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/50">
                        <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                          Bu kullanıcı için ayrıca kaydedilmiş bir geçmiş işlem kaydı bulunmamaktadır.
                        </p>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {events.map((ev) => (
                          <div
                            key={ev.id}
                            className="p-3 rounded-2xl bg-white dark:bg-slate-900 border border-sky-100 dark:border-slate-800 shadow-2xs flex items-start gap-2.5"
                          >
                            <div className="w-7 h-7 rounded-xl bg-sky-50 dark:bg-slate-800 border border-sky-100 dark:border-slate-700 flex items-center justify-center flex-shrink-0 mt-0.5">
                              {getCategoryIcon(ev.category)}
                            </div>

                            <div className="min-w-0 flex-1 space-y-0.5">
                              <div className="flex items-center justify-between gap-2 flex-wrap">
                                <span className="text-xs font-extrabold text-[#0c2344] dark:text-slate-100">
                                  {ev.title}
                                </span>
                                <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                                  {formatDateTimeTr(ev.isoDate)}
                                </span>
                              </div>
                              <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed break-words">
                                {ev.detail}
                              </p>
                              <span className="inline-block text-[9px] font-mono px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400">
                                {ev.sourceLabel}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>,
        document.body
      )
    : null;
};
