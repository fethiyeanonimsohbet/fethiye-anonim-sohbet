import React, { useMemo, useState } from 'react';
import {
  Bell,
  Sparkles,
  Calendar,
  ArrowLeft,
  Megaphone,
  CheckCheck,
  Check,
  Loader2,
  AlertCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

interface AnnouncementsViewProps {
  onBack?: () => void;
}

type UnifiedFeedItem =
  | {
      kind: 'announcement';
      id: string;
      title: string;
      body: string;
      createdAt: string;
      isRead: boolean;
    }
  | {
      kind: 'notification';
      id: string;
      title: string;
      body: string;
      createdAt: string;
      isRead: boolean;
      readAt?: string;
    };

export const AnnouncementsView: React.FC<AnnouncementsViewProps> = ({ onBack }) => {
  const {
    announcementsList,
    readAnnouncementIds,
    privateNotifications,
    isNotificationsLoading,
    hasUnreadNotifications,
    markAnnouncementAsRead,
    markNotificationAsRead,
    markAllNotificationsAsRead,
  } = useAuth();

  const [busyItemId, setBusyItemId] = useState<string | null>(null);
  const [isMarkingAll, setIsMarkingAll] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const unifiedItems = useMemo<UnifiedFeedItem[]>(() => {
    const readSet = new Set(readAnnouncementIds);

    const mappedAnnouncements: UnifiedFeedItem[] = announcementsList.map((ann) => ({
      kind: 'announcement',
      id: ann.id,
      title: ann.title,
      body: ann.content,
      createdAt: ann.createdAt,
      isRead: readSet.has(ann.id),
    }));

    const mappedPrivate: UnifiedFeedItem[] = privateNotifications.map((notif) => ({
      kind: 'notification',
      id: notif.id,
      title: notif.title,
      body: notif.body,
      createdAt: notif.createdAt,
      isRead: notif.isRead,
      readAt: notif.readAt,
    }));

    return [...mappedAnnouncements, ...mappedPrivate].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }, [announcementsList, readAnnouncementIds, privateNotifications]);

  const formatDate = (iso: string) => {
    try {
      const d = new Date(iso);
      return d.toLocaleDateString('tr-TR', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return '';
    }
  };

  const handleMarkItemRead = async (item: UnifiedFeedItem) => {
    if (item.isRead || busyItemId === item.id) return;
    setActionError(null);
    setBusyItemId(item.id);
    try {
      if (item.kind === 'announcement') {
        await markAnnouncementAsRead(item.id);
      } else {
        await markNotificationAsRead(item.id);
      }
    } catch (err) {
      console.error('Mark notification read error:', err);
      setActionError('Okundu bilgisi kaydedilemedi. Lütfen tekrar deneyin.');
    } finally {
      setBusyItemId(null);
    }
  };

  const handleMarkAllRead = async () => {
    if (!hasUnreadNotifications || isMarkingAll) return;
    setActionError(null);
    setIsMarkingAll(true);
    try {
      await markAllNotificationsAsRead();
    } catch (err) {
      console.error('Mark all notifications read error:', err);
      setActionError('Tüm bildirimler okundu olarak işaretlenemedi. Lütfen tekrar deneyin.');
    } finally {
      setIsMarkingAll(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col h-full overflow-y-auto bg-slate-50 dark:bg-slate-950 p-4 space-y-4">
      {/* Top Banner */}
      <div className="bg-gradient-to-r from-teal-700 to-cyan-600 rounded-3xl p-5 text-white shadow-md relative overflow-hidden">
        <div className="relative z-10 flex items-start justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/20 text-[10px] font-bold uppercase tracking-wider mb-2">
              <Bell className="w-3 h-3" />
              <span>Bildirim Merkezi</span>
            </div>
            <h3 className="text-base font-black">Bildirimler & Duyurular</h3>
          </div>
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="w-9 h-9 rounded-2xl bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition-colors flex-shrink-0 cursor-pointer"
              title="Geri Dön"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Unified Chronological Notifications & Announcements List */}
      <div className="space-y-3">
        <div className="flex items-center justify-between px-1 gap-2">
          <h4 className="text-xs font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
            <Sparkles className="w-4 h-4 text-teal-600 dark:text-teal-400" />
            <span>Tüm Bildirimler ve Duyurular</span>
          </h4>

          {hasUnreadNotifications && (
            <button
              type="button"
              disabled={isMarkingAll}
              onClick={handleMarkAllRead}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-teal-50 dark:bg-teal-500/15 hover:bg-teal-100 dark:hover:bg-teal-500/25 text-teal-700 dark:text-teal-300 border border-teal-200/80 dark:border-teal-500/30 text-[11px] font-bold transition-colors cursor-pointer disabled:opacity-60"
            >
              {isMarkingAll ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                <CheckCheck className="w-3.5 h-3.5" />
              )}
              <span>Tümünü Okundu İşaretle</span>
            </button>
          )}
        </div>

        {actionError && (
          <div className="p-3 rounded-2xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
            <span>{actionError}</span>
          </div>
        )}

        {isNotificationsLoading ? (
          <div className="py-6 text-center text-xs text-slate-400 flex items-center justify-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin text-teal-600" />
            <span>Bildirimler yükleniyor...</span>
          </div>
        ) : unifiedItems.length === 0 ? (
          <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-xs dark:shadow-none text-xs text-slate-500 dark:text-slate-400">
            <p className="font-bold text-slate-700 dark:text-slate-200 mb-1">Fethiye Anonim Sohbet'e Hoş Geldiniz!</p>
            <p>
              Henüz yeni bir duyuru veya size özel bir bildirim bulunmuyor. Yönetici duyuruları ve size özel bilgilendirmeler burada görünecektir.
            </p>
          </div>
        ) : (
          unifiedItems.map((item) => {
            const isPrivate = item.kind === 'notification';
            const isBusy = busyItemId === item.id;

            return (
              <div
                key={`${item.kind}_${item.id}`}
                onClick={() => {
                    if (!item.isRead) {
                      handleMarkItemRead(item);
                    }
                  }}
                  className={`p-4 rounded-2xl border shadow-xs dark:shadow-none space-y-2 transition-colors ${
                    !item.isRead
                      ? isPrivate
                        ? 'bg-amber-50/60 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/30 cursor-pointer hover:bg-amber-50 dark:hover:bg-amber-500/15'
                        : 'bg-teal-50/50 dark:bg-teal-500/10 border-teal-200 dark:border-teal-500/30 cursor-pointer hover:bg-teal-50/80 dark:hover:bg-teal-500/15'
                      : 'bg-white dark:bg-slate-900 border-slate-100 dark:border-slate-800'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span
                        className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full ${
                          isPrivate
                            ? 'bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300'
                            : 'bg-teal-100 dark:bg-teal-500/20 text-teal-800 dark:text-teal-300'
                        }`}
                      >
                        {isPrivate ? (
                          <Bell className="w-2.5 h-2.5" />
                        ) : (
                          <Megaphone className="w-2.5 h-2.5" />
                        )}
                        {isPrivate ? 'Size Özel' : 'Genel Duyuru'}
                      </span>

                      {!item.isRead && (
                        <span
                          className="w-2 h-2 rounded-full bg-rose-500 inline-block"
                          title="Okunmadı"
                        />
                      )}
                    </div>

                    <span className="text-[10px] text-slate-400 flex items-center gap-1 flex-shrink-0">
                      <Calendar className="w-3 h-3" />
                      {formatDate(item.createdAt)}
                    </span>
                  </div>

                  <h5 className="font-bold text-xs text-slate-800 dark:text-slate-100">{item.title}</h5>

                  <p className="text-xs text-slate-600 dark:text-slate-300 whitespace-pre-wrap leading-relaxed">
                    {item.body}
                  </p>

                  <div className="flex items-center justify-end gap-3 pt-1">
                    {item.isRead ? (
                      <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-slate-400">
                        <Check className="w-3 h-3 text-emerald-500" />
                        <span>Okundu</span>
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleMarkItemRead(item);
                        }}
                        className="inline-flex items-center gap-1 text-[10px] font-bold text-teal-700 dark:text-teal-400 hover:text-teal-800 dark:hover:text-teal-300 cursor-pointer disabled:opacity-50"
                      >
                        {isBusy ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <Check className="w-3 h-3" />
                        )}
                        <span>Okundu İşaretle</span>
                      </button>
                    )}
                  </div>
                </div>
            );
          })
        )}
      </div>
    </div>
  );
};
