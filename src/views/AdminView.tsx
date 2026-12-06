import React, { useState, useEffect, useRef, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  ShieldAlert,
  Users,
  MessageSquare,
  AlertTriangle,
  Ban,
  CheckCircle,
  XCircle,
  Megaphone,
  Trash2,
  Send,
  Search,
  ShieldCheck,
  Lock,
  RefreshCw,
  Database,
  Loader2,
  AlertCircle,
  Bell,
  User,
  Mail,
  MessageCircle,
  MoreVertical,
  Eye,
  UserPlus,
  UserMinus,
  ShieldOff,
  History,
  Clock,
  Check,
  FileText,
} from 'lucide-react';
import { HORIZONTAL_SCENERY_SRC } from '../components/Navbar';

const CrownLaurelIcon: React.FC<{ className?: string }> = ({ className = 'w-11 h-9' }) => (
  <svg viewBox="0 0 64 52" fill="none" aria-hidden="true" className={className}>
    <path
      d="M17 44C10 38 7 29 9 19C12 22 14 26 14 31C11 25 11 19 15 14C17 18 18 23 17 28C16 22 18 16 22 12"
      stroke="#fbbf24"
      strokeWidth="2.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M47 44C54 38 57 29 55 19C52 22 50 26 50 31C53 25 53 19 49 14C47 18 46 23 47 28C48 22 46 16 42 12"
      stroke="#fbbf24"
      strokeWidth="2.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M20 34L17 18L26 25L32 14L38 25L47 18L44 34H20Z"
      fill="#fbbf24"
      stroke="#fef08a"
      strokeWidth="1.5"
      strokeLinejoin="round"
    />
    <rect x="20" y="36" width="24" height="3.5" rx="1.75" fill="#f59e0b" />
  </svg>
);

const BroomIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
    <path d="m14.5 4.5 5 5" />
    <path d="M18 3 11 10" />
    <path d="M9.5 11.5 4 17l3 3 5.5-5.5" />
    <path d="M11 10c-2 0-4 1-5 2l6 6c1-1 2-3 2-5" />
  </svg>
);
import {
  collection,
  query,
  orderBy,
  onSnapshot,
  getDocs,
  doc,
  updateDoc,
  deleteDoc,
  addDoc,
  writeBatch,
  setDoc,
  deleteField,
  limit,
  startAfter,
  where,
  QueryDocumentSnapshot,
  QuerySnapshot,
  Query,
  DocumentData,
} from 'firebase/firestore';
import { auth, db, ADMIN_UID, getDisplayUsername, matchesUsernameSearch, OperationType } from '../firebase';
import { useAuth } from '../context/AuthContext';
import {
  ReportItem,
  UserProfile,
  AnnouncementItem,
  NotificationItem,
  BanAppealItem,
  MAX_ADMIN_APPEAL_NOTE_LENGTH,
} from '../types';
import { AdminCleanupPreview } from '../components/AdminCleanupPreview';
import { PublicProfileModal } from '../components/PublicProfileModal';
import { AdminUserChatHistoryModal } from '../components/AdminUserChatHistoryModal';
import { AdminUserActivityHistoryModal } from '../components/AdminUserActivityHistoryModal';
import { openOrStartPendingChat } from '../utils/chatNavigation';

interface ConfirmModalConfig {
  isOpen: boolean;
  title: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  danger?: boolean;
  onConfirm: () => Promise<void> | void;
}

interface AdminViewProps {
  onStartChat?: (chatId: string, partner: UserProfile, isPending?: boolean) => void;
}

export const AdminView: React.FC<AdminViewProps> = ({ onStartChat }) => {
  const {
    currentUser,
    profile,
    isAdmin,
    blockedUserIds,
    hiddenChatIds,
    isFollowing,
    followUser,
    unfollowUser,
    blockUser,
    unblockUser,
    refreshFollowing,
  } = useAuth();

  type ReportsLoadStatus = 'loading' | 'empty' | 'error' | 'ready';

  const [activeTab, setActiveTab] = useState<
    'reports' | 'appeals' | 'users' | 'announcements' | 'migration' | 'sentNotifications' | 'cleanup'
  >('reports');
  const [reports, setReports] = useState<ReportItem[]>([]);
  const [isReportsLoading, setIsReportsLoading] = useState(true);
  const [reportsLoadStatus, setReportsLoadStatus] = useState<ReportsLoadStatus>('loading');
  const [reportsError, setReportsError] = useState<{
    code?: string;
    message: string;
    isPermissionDenied?: boolean;
  } | null>(null);
  const [usersList, setUsersList] = useState<UserProfile[]>([]);
  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>([]);
  const [announcementsError, setAnnouncementsError] = useState<string | null>(null);
  const [totalChatsCount, setTotalChatsCount] = useState(0);

  // In-app confirmation modal and toast notification states
  const [confirmModal, setConfirmModal] = useState<ConfirmModalConfig | null>(null);
  const [isActionLoading, setIsActionLoading] = useState(false);
  const [actionToast, setActionToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  useEffect(() => {
    if (actionToast) {
      const timer = setTimeout(() => setActionToast(null), 4000);
      return () => clearTimeout(timer);
    }
  }, [actionToast]);

  // Migration & reconciliation states
  const [isMigrating, setIsMigrating] = useState(false);
  const [migrationLog, setMigrationLog] = useState<{
    scannedUsers: number;
    totalFollows: number;
    updatedCount: number;
    discrepancies: { username: string; legacy: number; actual: number }[];
    completedAt: string;
  } | null>(null);
  const [migrationError, setMigrationError] = useState<string | null>(null);

  // New announcement form
  const [annTitle, setAnnTitle] = useState('');
  const [annContent, setAnnContent] = useState('');
  const [isSubmittingAnn, setIsSubmittingAnn] = useState(false);

  // User search
  const [userSearchTerm, setUserSearchTerm] = useState('');

  // Users tab three-dot menu & modals
  const [openUserMenu, setOpenUserMenu] = useState<{
    uid: string;
    top: number;
    bottom: number;
    right: number;
    openUpward: boolean;
  } | null>(null);
  const menuDropdownRef = useRef<HTMLDivElement | null>(null);
  const [viewingProfileUser, setViewingProfileUser] = useState<UserProfile | null>(null);
  const [chatHistoryUser, setChatHistoryUser] = useState<UserProfile | null>(null);
  const [activityHistoryUser, setActivityHistoryUser] = useState<UserProfile | null>(null);
  const [busyUserActionUid, setBusyUserActionUid] = useState<string | null>(null);
  const [adminChatPartnerUids, setAdminChatPartnerUids] = useState<Set<string>>(new Set());

  // Targeted private notification modal states (2-step: compose -> confirm)
  const [notifyTargetUser, setNotifyTargetUser] = useState<UserProfile | null>(null);
  const [notifyTitle, setNotifyTitle] = useState('');
  const [notifyBody, setNotifyBody] = useState('');
  const [notifyStep, setNotifyStep] = useState<'compose' | 'confirm'>('compose');
  const [notifyError, setNotifyError] = useState<string | null>(null);
  const [isSendingNotification, setIsSendingNotification] = useState(false);

  // Admin sent notifications management states
  const [sentNotifications, setSentNotifications] = useState<NotificationItem[]>([]);
  const [isSentNotificationsLoading, setIsSentNotificationsLoading] = useState(true);
  const [sentNotificationsError, setSentNotificationsError] = useState<string | null>(null);
  const [sentNotifSearchTerm, setSentNotifSearchTerm] = useState('');
  const [sentNotifFilter, setSentNotifFilter] = useState<'all' | 'unread' | 'read'>('all');

  // Ban appeals management states
  const [banAppeals, setBanAppeals] = useState<BanAppealItem[]>([]);
  const [isAppealsLoading, setIsAppealsLoading] = useState(true);
  const [appealsError, setAppealsError] = useState<string | null>(null);
  const [appealFilter, setAppealFilter] = useState<'all' | 'pending' | 'accepted' | 'rejected'>('all');
  const [appealSearchTerm, setAppealSearchTerm] = useState('');
  const [appealDecisionModal, setAppealDecisionModal] = useState<{
    appeal: BanAppealItem;
    decision: 'accepted' | 'rejected';
  } | null>(null);
  const [appealAdminNote, setAppealAdminNote] = useState('');
  const [appealDecisionError, setAppealDecisionError] = useState<string | null>(null);
  const [isResolvingAppeal, setIsResolvingAppeal] = useState(false);

  // 1. Subscribe to reports
  useEffect(() => {
    if (!isAdmin) return;

    setIsReportsLoading(true);
    setReportsLoadStatus('loading');
    setReportsError(null);

    const reportsRef = collection(db, 'reports');
    const q = query(reportsRef, orderBy('createdAt', 'desc'));

    const unsubscribe = onSnapshot(
      q,
      (snap) => {
        const list: ReportItem[] = [];
        snap.forEach((d) => {
          list.push({ id: d.id, ...d.data() } as ReportItem);
        });
        setReports(list);
        setReportsError(null);
        setIsReportsLoading(false);
        setReportsLoadStatus(list.length === 0 ? 'empty' : 'ready');
      },
      (err) => {
        console.warn('Reports err:', err);
        const errCode = (err as { code?: string })?.code || 'unknown';
        const errMsg = (err as Error)?.message || String(err);
        const isPermissionDenied =
          errCode === 'permission-denied' ||
          errMsg.toLowerCase().includes('permission-denied') ||
          errMsg.toLowerCase().includes('missing or insufficient permissions');

        setReportsError({
          code: errCode,
          message: errMsg,
          isPermissionDenied,
        });
        setIsReportsLoading(false);
        setReportsLoadStatus('error');
      }
    );

    return () => unsubscribe();
  }, [isAdmin]);

  // 2. Fetch platform statistics and users
  useEffect(() => {
    if (!isAdmin) return;

    const loadPlatformData = async () => {
      try {
        // Users
        const uSnap = await getDocs(collection(db, 'users'));
        const uList: UserProfile[] = [];
        uSnap.forEach((d) => uList.push(d.data() as UserProfile));
        setUsersList(uList);

        // Chats count
        const cSnap = await getDocs(collection(db, 'chats'));
        setTotalChatsCount(cSnap.size);
      } catch (e) {
        console.warn('Admin stats error:', e);
      }
    };

    loadPlatformData();
  }, [isAdmin]);

  // 2b. Live subscription for published announcements
  useEffect(() => {
    if (!isAdmin) return;

    setAnnouncementsError(null);
    const annQuery = query(collection(db, 'announcements'), orderBy('createdAt', 'desc'));
    const unsubscribe = onSnapshot(
      annQuery,
      (snap) => {
        const aList: AnnouncementItem[] = [];
        snap.forEach((d) => aList.push({ id: d.id, ...d.data() } as AnnouncementItem));
        setAnnouncements(aList);
        setAnnouncementsError(null);
      },
      (err) => {
        console.warn('Admin announcements listener error:', err);
        setAnnouncementsError('Duyurular yüklenemedi. Yetkileri ve bağlantıyı kontrol edin.');
      }
    );

    return () => unsubscribe();
  }, [isAdmin]);

  // 2c. Keep admin chat partners synced to prevent blocking users with existing admin chats
  useEffect(() => {
    if (!isAdmin || currentUser?.uid !== ADMIN_UID) return;

    const adminChatsQuery = query(
      collection(db, 'chats'),
      where('participantIds', 'array-contains', ADMIN_UID)
    );
    const unsubscribe = onSnapshot(
      adminChatsQuery,
      (snap) => {
        const partnerSet = new Set<string>();
        snap.forEach((d) => {
          const participants = d.data()?.participantIds;
          if (Array.isArray(participants)) {
            participants.forEach((pid) => {
              if (typeof pid === 'string' && pid && pid !== ADMIN_UID) {
                partnerSet.add(pid);
              }
            });
          }
        });
        setAdminChatPartnerUids(partnerSet);
      },
      (err) => {
        console.warn('Admin chats listener error:', err);
      }
    );

    return () => unsubscribe();
  }, [isAdmin, currentUser?.uid]);

  // 2d. Ensure admin follow list is loaded
  useEffect(() => {
    if (isAdmin && currentUser?.uid === ADMIN_UID) {
      void refreshFollowing(currentUser.uid);
    }
  }, [isAdmin, currentUser?.uid, refreshFollowing]);

  // 2f. Live subscription for admin-sent private notifications
  useEffect(() => {
    if (!isAdmin || currentUser?.uid !== ADMIN_UID) {
      setSentNotifications([]);
      setIsSentNotificationsLoading(false);
      return;
    }

    setIsSentNotificationsLoading(true);
    setSentNotificationsError(null);

    const notifQuery = query(
      collection(db, 'notifications'),
      orderBy('createdAt', 'desc')
    );

    const unsubscribe = onSnapshot(
      notifQuery,
      (snap) => {
        const list: NotificationItem[] = [];
        snap.forEach((d) => {
          const item = { id: d.id, ...(d.data() as Omit<NotificationItem, 'id'>) };
          if (item.type === 'admin_notice' && item.senderUid === ADMIN_UID) {
            list.push(item);
          }
        });
        setSentNotifications(list);
        setSentNotificationsError(null);
        setIsSentNotificationsLoading(false);
      },
      (err) => {
        console.warn('Admin sent notifications listener error:', err);
        setSentNotificationsError(
          'Gönderilen bildirimler yüklenemedi. Yetkileri ve bağlantıyı kontrol edin.'
        );
        setIsSentNotificationsLoading(false);
      }
    );

    return () => unsubscribe();
  }, [isAdmin, currentUser?.uid]);

  // 2g. Live subscription for user ban appeals
  useEffect(() => {
    if (!isAdmin || currentUser?.uid !== ADMIN_UID) {
      setBanAppeals([]);
      setIsAppealsLoading(false);
      return;
    }

    setIsAppealsLoading(true);
    setAppealsError(null);

    const appealsQuery = query(collection(db, 'ban_appeals'), orderBy('createdAt', 'desc'));
    const unsubscribe = onSnapshot(
      appealsQuery,
      (snap) => {
        const list: BanAppealItem[] = [];
        snap.forEach((d) => {
          list.push({ id: d.id, ...(d.data() as Omit<BanAppealItem, 'id'>) });
        });
        setBanAppeals(list);
        setAppealsError(null);
        setIsAppealsLoading(false);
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
        setAppealsError('Kullanıcı itirazları yüklenemedi. Yetkileri ve bağlantıyı kontrol edin.');
        setIsAppealsLoading(false);
      }
    );

    return () => unsubscribe();
  }, [isAdmin, currentUser?.uid]);

  // 2e. Close three-dot dropdown on Escape, outside click, resize, or outer scroll
  useEffect(() => {
    if (!openUserMenu) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpenUserMenu(null);
      }
    };

    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (menuDropdownRef.current && menuDropdownRef.current.contains(target)) {
        return;
      }
      if (target instanceof Element && target.closest('[data-admin-menu-trigger="true"]')) {
        return;
      }
      setOpenUserMenu(null);
    };

    const handleScroll = (e: Event) => {
      const target = e.target as Node | null;
      if (target && menuDropdownRef.current && menuDropdownRef.current.contains(target)) {
        return;
      }
      setOpenUserMenu(null);
    };

    const handleResize = () => {
      setOpenUserMenu(null);
    };

    window.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    window.addEventListener('scroll', handleScroll, true);
    window.addEventListener('resize', handleResize);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      window.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('resize', handleResize);
    };
  }, [openUserMenu]);

  const usersByUid = useMemo(() => {
    const map = new Map<string, UserProfile>();
    usersList.forEach((u) => {
      if (u?.uid) {
        map.set(u.uid, u);
      }
    });
    return map;
  }, [usersList]);

  // If user is not the verified admin UID, deny access
  if (!isAdmin || currentUser?.uid !== ADMIN_UID) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-6 text-center bg-slate-50 dark:bg-slate-950">
        <div className="w-16 h-16 rounded-3xl bg-rose-100 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400 flex items-center justify-center mb-4">
          <Lock className="w-8 h-8" />
        </div>
        <h3 className="text-lg font-black text-slate-800 dark:text-slate-100">Yetkisiz Erişim</h3>
        <p className="text-xs text-slate-500 dark:text-slate-400 max-w-xs mt-1">
          Bu alan yalnızca doğrulanmış platform yöneticisi hesabı için ayrılmıştır.
        </p>
      </div>
    );
  }

  // Handle report actions
  const handleUpdateReportStatus = async (reportId: string, status: ReportItem['status']) => {
    try {
      await updateDoc(doc(db, 'reports', reportId), { status });
      setReports((prev) =>
        prev.map((r) => (r.id === reportId ? { ...r, status } : r))
      );
      setActionToast({
        type: 'success',
        message: status === 'reviewed' ? 'Şikâyet incelendi ve kapatıldı.' : 'Şikâyet durumu güncellendi.',
      });
    } catch (e) {
      console.error('Report update error:', e);
      setActionToast({ type: 'error', message: 'Şikâyet güncellenirken hata oluştu.' });
    }
  };

  const handleDeleteReport = (reportId: string, reportedUsername?: string) => {
    if (!isAdmin) return;
    setConfirmModal({
      isOpen: true,
      title: 'Şikâyeti Kalıcı Olarak Sil',
      message: `${reportedUsername ? '@' + reportedUsername + ' hakkındaki ' : ''}bu şikâyet kaydı Firestore'dan kalıcı olarak silinecektir. Bu işlem geri alınamaz. Devam etmek istiyor musunuz?`,
      confirmText: 'Evet, Şikâyeti Sil',
      cancelText: 'Vazgeç',
      danger: true,
      onConfirm: async () => {
        if (!isAdmin) return;
        try {
          setIsActionLoading(true);
          await deleteDoc(doc(db, 'reports', reportId));
          setReports((prev) => {
            const next = prev.filter((r) => r.id !== reportId);
            if (next.length === 0 && !reportsError) {
              setReportsLoadStatus('empty');
            }
            return next;
          });
          setActionToast({
            type: 'success',
            message: 'Şikâyet kaydı kalıcı olarak silindi.',
          });
        } catch (e) {
          console.error('Report delete error:', e);
          setActionToast({
            type: 'error',
            message: 'Şikâyet silinirken bir hata oluştu.',
          });
        } finally {
          setIsActionLoading(false);
          setConfirmModal(null);
        }
      },
    });
  };

  const handleBanUser = (targetUid: string, username?: string, reportId?: string) => {
    if (!isAdmin || currentUser?.uid !== ADMIN_UID) return;
    if (targetUid === ADMIN_UID || targetUid === currentUser?.uid) {
      setActionToast({ type: 'error', message: 'Yönetici hesabı yasaklanamaz.' });
      return;
    }

    setConfirmModal({
      isOpen: true,
      title: 'Kullanıcıyı Yasakla',
      message: `${username ? '@' + username : 'Bu kullanıcı'} adlı hesabın erişimini askıya almak ve yasaklamak istediğinize emin misiniz? Yasaklanan kullanıcı uygulamaya giriş yapamayacaktır.`,
      confirmText: 'Evet, Yasakla',
      cancelText: 'Vazgeç',
      danger: true,
      onConfirm: async () => {
        if (!isAdmin || currentUser?.uid !== ADMIN_UID || targetUid === ADMIN_UID) return;
        try {
          setIsActionLoading(true);
          await updateDoc(doc(db, 'users', targetUid), { isBanned: true });
          if (reportId) {
            await updateDoc(doc(db, 'reports', reportId), { status: 'action_taken' });
          }
          setUsersList((prev) =>
            prev.map((u) => (u.uid === targetUid ? { ...u, isBanned: true } : u))
          );
          setActionToast({
            type: 'success',
            message: `${username ? '@' + username : 'Kullanıcı'} başarıyla yasaklandı.`,
          });
        } catch (e) {
          console.error('Ban error:', e);
          setActionToast({ type: 'error', message: 'Kullanıcı yasaklanırken hata oluştu.' });
        } finally {
          setIsActionLoading(false);
          setConfirmModal(null);
        }
      },
    });
  };

  const handleUnbanUser = (targetUid: string, username?: string) => {
    if (!isAdmin || currentUser?.uid !== ADMIN_UID) return;
    if (targetUid === ADMIN_UID || targetUid === currentUser?.uid) return;

    setConfirmModal({
      isOpen: true,
      title: 'Kullanıcı Yasağını Kaldır',
      message: `${username ? '@' + username : 'Bu kullanıcı'} adlı hesabın yasağını kaldırmak ve erişimini tekrar açmak istiyor musunuz?`,
      confirmText: 'Yasağı Kaldır',
      cancelText: 'Vazgeç',
      danger: false,
      onConfirm: async () => {
        if (!isAdmin || currentUser?.uid !== ADMIN_UID || targetUid === ADMIN_UID) return;
        try {
          setIsActionLoading(true);
          const nowIso = new Date().toISOString();
          const batch = writeBatch(db);
          batch.update(doc(db, 'users', targetUid), { isBanned: false });

          const pendingForUser = banAppeals.filter(
            (a) => a.userId === targetUid && a.status === 'pending'
          );
          pendingForUser.forEach((a) => {
            batch.update(doc(db, 'ban_appeals', a.id), {
              status: 'accepted',
              adminNote: 'Kullanıcı yasağı yönetici tarafından doğrudan kaldırıldı.',
              decidedBy: currentUser.uid,
              decidedAt: nowIso,
              updatedAt: nowIso,
            });
          });

          await batch.commit();
          setUsersList((prev) =>
            prev.map((u) => (u.uid === targetUid ? { ...u, isBanned: false } : u))
          );
          setActionToast({
            type: 'success',
            message: `${username ? '@' + username : 'Kullanıcı'} yasağı kaldırıldı.`,
          });
        } catch (e) {
          console.error('Unban error:', e);
          setActionToast({ type: 'error', message: 'Yasak kaldırılırken hata oluştu.' });
        } finally {
          setIsActionLoading(false);
          setConfirmModal(null);
        }
      },
    });
  };

  const handleOpenAppealDecision = (
    appeal: BanAppealItem,
    decision: 'accepted' | 'rejected'
  ) => {
    if (!isAdmin || currentUser?.uid !== ADMIN_UID) return;
    if (appeal.status !== 'pending') return;
    setAppealAdminNote('');
    setAppealDecisionError(null);
    setAppealDecisionModal({ appeal, decision });
  };

  const handleConfirmAppealDecision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || currentUser?.uid !== ADMIN_UID || !appealDecisionModal || isResolvingAppeal) {
      return;
    }

    const { appeal, decision } = appealDecisionModal;
    const trimmedNote = appealAdminNote.trim();
    if (trimmedNote.length > MAX_ADMIN_APPEAL_NOTE_LENGTH) {
      setAppealDecisionError(
        `Karar açıklaması en fazla ${MAX_ADMIN_APPEAL_NOTE_LENGTH} karakter olabilir.`
      );
      return;
    }

    setIsResolvingAppeal(true);
    setAppealDecisionError(null);

    try {
      const nowIso = new Date().toISOString();
      const batch = writeBatch(db);

      const appealUpdatePayload: Record<string, string> = {
        status: decision,
        decidedBy: currentUser.uid,
        decidedAt: nowIso,
        updatedAt: nowIso,
      };
      if (trimmedNote.length > 0) {
        appealUpdatePayload.adminNote = trimmedNote;
      }

      batch.update(doc(db, 'ban_appeals', appeal.id), appealUpdatePayload);

      if (decision === 'accepted') {
        batch.update(doc(db, 'users', appeal.userId), { isBanned: false });
      }

      await batch.commit();

      if (decision === 'accepted') {
        setUsersList((prev) =>
          prev.map((u) => (u.uid === appeal.userId ? { ...u, isBanned: false } : u))
        );
      }

      setAppealDecisionModal(null);
      setAppealAdminNote('');
      setActionToast({
        type: 'success',
        message:
          decision === 'accepted'
            ? `@${getDisplayUsername(appeal.userId, appeal.username, appeal.username)} itirazı kabul edildi ve yasağı kaldırıldı.`
            : `@${getDisplayUsername(appeal.userId, appeal.username, appeal.username)} itirazı reddedildi ve karar kaydedildi.`,
      });
    } catch (err: unknown) {
      const rawMsg = err instanceof Error ? err.message : String(err);
      console.error(
        'Firestore Error: ',
        JSON.stringify({
          error: rawMsg,
          operationType: OperationType.UPDATE,
          path: `ban_appeals/${appeal.id}`,
          authInfo: {
            userId: auth.currentUser?.uid,
            emailVerified: auth.currentUser?.emailVerified,
          },
        })
      );
      setAppealDecisionError(
        'Karar kaydedilirken bir hata oluştu. Yetkilerinizi ve kullanıcının mevcut durumunu kontrol edin.'
      );
    } finally {
      setIsResolvingAppeal(false);
    }
  };

  const handleStartChatWithUser = async (targetUser: UserProfile) => {
    if (!isAdmin || currentUser?.uid !== ADMIN_UID) return;
    if (!profile || !onStartChat) {
      setActionToast({ type: 'error', message: 'Sohbet başlatma bağlantısı şu anda kullanılamıyor.' });
      return;
    }
    if (targetUser.uid === ADMIN_UID || targetUser.uid === currentUser.uid) {
      setActionToast({ type: 'error', message: 'Kendinizle sohbet başlatamazsınız.' });
      return;
    }

    setBusyUserActionUid(targetUser.uid);
    try {
      await openOrStartPendingChat({
        currentUid: currentUser.uid,
        hasProfile: Boolean(profile),
        targetUser,
        blockedUserIds,
        hiddenChatIds,
        onStartChat,
      });
    } catch (err) {
      const msg =
        err instanceof Error && !err.message.startsWith('{')
          ? err.message
          : 'Sohbet başlatılamadı. Lütfen tekrar deneyin.';
      setActionToast({ type: 'error', message: msg });
    } finally {
      setBusyUserActionUid(null);
    }
  };

  const handleToggleFollowUser = async (targetUser: UserProfile) => {
    if (!isAdmin || currentUser?.uid !== ADMIN_UID) return;
    if (targetUser.uid === ADMIN_UID || targetUser.uid === currentUser.uid) return;
    if (busyUserActionUid) return;

    const displayUname = getDisplayUsername(targetUser.uid, targetUser.username);
    const currentlyFollowing = isFollowing(targetUser.uid);

    setBusyUserActionUid(targetUser.uid);
    try {
      if (currentlyFollowing) {
        await unfollowUser(targetUser.uid);
        setActionToast({ type: 'success', message: `@${displayUname} takipten çıkarıldı.` });
      } else {
        await followUser(targetUser.uid);
        setActionToast({ type: 'success', message: `@${displayUname} takip edildi.` });
      }
    } catch (err) {
      let msg = 'Takip işlemi gerçekleştirilemedi.';
      if (err instanceof Error && !err.message.startsWith('{')) {
        msg = err.message;
      }
      setActionToast({ type: 'error', message: msg });
    } finally {
      setBusyUserActionUid(null);
    }
  };

  const verifyUserHasAdminChat = async (targetUid: string): Promise<boolean> => {
    if (adminChatPartnerUids.has(targetUid)) return true;
    const snap = await getDocs(
      query(collection(db, 'chats'), where('participantIds', 'array-contains', ADMIN_UID))
    );
    const hasChat = snap.docs.some((d) => {
      const participants = d.data()?.participantIds;
      return Array.isArray(participants) && participants.includes(targetUid);
    });
    if (hasChat) {
      setAdminChatPartnerUids((prev) => new Set(prev).add(targetUid));
    }
    return hasChat;
  };

  const handleToggleBlockUser = async (targetUser: UserProfile) => {
    if (!isAdmin || currentUser?.uid !== ADMIN_UID) return;
    if (targetUser.uid === ADMIN_UID || targetUser.uid === currentUser.uid) {
      setActionToast({ type: 'error', message: 'Yönetici hesabı engellenemez.' });
      return;
    }

    const displayUname = getDisplayUsername(targetUser.uid, targetUser.username);
    setBusyUserActionUid(targetUser.uid);
    try {
      const hasAdminChat = await verifyUserHasAdminChat(targetUser.uid);
      if (hasAdminChat) {
        setActionToast({
          type: 'error',
          message: 'Yöneticiyle mevcut sohbeti olan kullanıcılar için engelleme işlemi kapalıdır.',
        });
        return;
      }
    } catch (err) {
      console.error('Admin chat check error before block:', err);
      setActionToast({
        type: 'error',
        message: 'Güvenlik doğrulaması yapılamadı. Lütfen tekrar deneyin.',
      });
      return;
    } finally {
      setBusyUserActionUid(null);
    }

    const isCurrentlyBlocked = blockedUserIds.includes(targetUser.uid);

    setConfirmModal({
      isOpen: true,
      title: isCurrentlyBlocked ? 'Kullanıcı Engelini Kaldır' : 'Kullanıcıyı Engelle',
      message: isCurrentlyBlocked
        ? `@${displayUname} kullanıcısının engelini kaldırmak istediğinize emin misiniz?`
        : `@${displayUname} kullanıcısını engellemek istediğinize emin misiniz? Engellediğiniz kullanıcıyla yeni sohbet başlatamazsınız.`,
      confirmText: isCurrentlyBlocked ? 'Engeli Kaldır' : 'Evet, Engelle',
      cancelText: 'Vazgeç',
      danger: !isCurrentlyBlocked,
      onConfirm: async () => {
        if (!isAdmin || currentUser?.uid !== ADMIN_UID) return;
        if (targetUser.uid === ADMIN_UID || targetUser.uid === currentUser.uid) return;

        try {
          setIsActionLoading(true);
          const hasAdminChatNow = await verifyUserHasAdminChat(targetUser.uid);
          if (hasAdminChatNow) {
            setActionToast({
              type: 'error',
              message: 'Yöneticiyle mevcut sohbeti olan kullanıcılar için engelleme işlemi kapalıdır.',
            });
            return;
          }

          if (isCurrentlyBlocked) {
            await unblockUser(targetUser.uid);
            setActionToast({
              type: 'success',
              message: `@${displayUname} kullanıcısının engeli kaldırıldı.`,
            });
          } else {
            await blockUser(targetUser.uid);
            setActionToast({
              type: 'success',
              message: `@${displayUname} engellendi.`,
            });
          }
        } catch (err) {
          console.error('Admin block/unblock error:', err);
          const msg =
            err instanceof Error && !err.message.startsWith('{')
              ? err.message
              : 'Engelleme işlemi sırasında bir hata oluştu.';
          setActionToast({ type: 'error', message: msg });
        } finally {
          setIsActionLoading(false);
          setConfirmModal(null);
        }
      },
    });
  };

  const handleCreateAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!annTitle.trim() || !annContent.trim()) return;

    setIsSubmittingAnn(true);
    try {
      const nowIso = new Date().toISOString();
      const docRef = await addDoc(collection(db, 'announcements'), {
        title: annTitle.trim(),
        content: annContent.trim(),
        authorId: currentUser?.uid || 'admin',
        createdAt: nowIso,
      });

      const newItem: AnnouncementItem = {
        id: docRef.id,
        title: annTitle.trim(),
        content: annContent.trim(),
        authorId: currentUser?.uid || 'admin',
        createdAt: nowIso,
      };

      setAnnouncements((prev) =>
        prev.some((a) => a.id === newItem.id) ? prev : [newItem, ...prev]
      );
      setAnnTitle('');
      setAnnContent('');
      setActionToast({ type: 'success', message: 'Duyuru tüm kullanıcılara yayınlandı.' });
    } catch (e) {
      console.error('Announcement create error:', e);
      setActionToast({ type: 'error', message: 'Duyuru eklenirken hata oluştu.' });
    } finally {
      setIsSubmittingAnn(false);
    }
  };

  const openPrivateNotificationModal = (user: UserProfile) => {
    if (!isAdmin || currentUser?.uid !== ADMIN_UID) return;
    if (user.uid === ADMIN_UID || user.uid === currentUser?.uid) return;
    setNotifyTargetUser(user);
    setNotifyTitle('');
    setNotifyBody('');
    setNotifyStep('compose');
    setNotifyError(null);
  };

  const closePrivateNotificationModal = () => {
    if (isSendingNotification) return;
    setNotifyTargetUser(null);
    setNotifyTitle('');
    setNotifyBody('');
    setNotifyStep('compose');
    setNotifyError(null);
  };

  const handleProceedToNotifyConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    setNotifyError(null);
    const cleanTitle = notifyTitle.trim();
    const cleanBody = notifyBody.trim();

    if (!cleanTitle || cleanTitle.length > 120) {
      setNotifyError('Bildirim başlığı 1 ile 120 karakter arasında olmalıdır.');
      return;
    }
    if (!cleanBody || cleanBody.length > 1000) {
      setNotifyError('Bildirim mesajı 1 ile 1000 karakter arasında olmalıdır.');
      return;
    }
    setNotifyStep('confirm');
  };

  const handleConfirmSendPrivateNotification = async () => {
    if (!isAdmin || currentUser?.uid !== ADMIN_UID || !notifyTargetUser || isSendingNotification) return;

    const cleanTitle = notifyTitle.trim();
    const cleanBody = notifyBody.trim();
    if (!cleanTitle || cleanTitle.length > 120 || !cleanBody || cleanBody.length > 1000) {
      setNotifyError('Başlık ve mesaj sınırlarını kontrol edin.');
      setNotifyStep('compose');
      return;
    }

    setIsSendingNotification(true);
    setNotifyError(null);
    try {
      const notifRef = doc(collection(db, 'notifications'));
      const nowIso = new Date().toISOString();

      await setDoc(notifRef, {
        id: notifRef.id,
        recipientUid: notifyTargetUser.uid,
        senderUid: ADMIN_UID,
        title: cleanTitle,
        body: cleanBody,
        type: 'admin_notice',
        isRead: false,
        createdAt: nowIso,
      });

      const sentUsername = getDisplayUsername(notifyTargetUser.uid, notifyTargetUser.username);
      setNotifyTargetUser(null);
      setNotifyTitle('');
      setNotifyBody('');
      setNotifyStep('compose');
      setActionToast({
        type: 'success',
        message: `@${sentUsername} kullanıcısına özel bildirim gönderildi.`,
      });
    } catch (err) {
      console.error('Private notification create error:', err);
      setNotifyError('Bildirim gönderilemedi. Yetkileri veya bağlantıyı kontrol edip tekrar deneyin.');
    } finally {
      setIsSendingNotification(false);
    }
  };

  const handleDeleteSentNotification = (notif: NotificationItem, recipientLabel: string) => {
    if (!isAdmin || currentUser?.uid !== ADMIN_UID) return;

    setConfirmModal({
      isOpen: true,
      title: 'Gönderilen Bildirimi Sil',
      message: `"${notif.title}" başlıklı özel bildirim (${recipientLabel}) kalıcı olarak silinecek ve kullanıcının bildirim listesinden kaldırılacaktır. Devam etmek istiyor musunuz?`,
      confirmText: 'Evet, Sil',
      cancelText: 'Vazgeç',
      danger: true,
      onConfirm: async () => {
        if (!isAdmin || currentUser?.uid !== ADMIN_UID) return;
        try {
          setIsActionLoading(true);
          await deleteDoc(doc(db, 'notifications', notif.id));
          setActionToast({
            type: 'success',
            message: 'Gönderilen bildirim kalıcı olarak silindi.',
          });
        } catch (err) {
          console.error('Delete sent notification error:', err);
          setActionToast({
            type: 'error',
            message: 'Bildirim silinirken bir hata oluştu.',
          });
        } finally {
          setIsActionLoading(false);
          setConfirmModal(null);
        }
      },
    });
  };

  const handleDeleteAnnouncement = (id: string, title?: string) => {
    setConfirmModal({
      isOpen: true,
      title: 'Duyuruyu Sil',
      message: `"${title || 'Bu duyuru'}" sistemden kalıcı olarak silinecektir. Devam etmek istiyor musunuz?`,
      confirmText: 'Sil',
      cancelText: 'Vazgeç',
      danger: true,
      onConfirm: async () => {
        try {
          setIsActionLoading(true);
          await deleteDoc(doc(db, 'announcements', id));
          setAnnouncements((prev) => prev.filter((a) => a.id !== id));
          setActionToast({ type: 'success', message: 'Duyuru silindi.' });
        } catch (e) {
          console.error('Delete announcement error:', e);
          setActionToast({ type: 'error', message: 'Duyuru silinirken hata oluştu.' });
        } finally {
          setIsActionLoading(false);
          setConfirmModal(null);
        }
      },
    });
  };

  const handleReconcileAndMigrate = () => {
    if (!isAdmin) return;
    setConfirmModal({
      isOpen: true,
      title: 'Takipçi Sayılarını Eşitle ve Temizle',
      message:
        'Tüm kullanıcıların takipçi sayıları fiziksel /follows kayıtlarıyla tek tek karşılaştırılacak, /user_stats içine yazılacak ve /users belgelerindeki eski followersCount alanı kalıcı olarak temizlenecektir. Devam etmek istiyor musunuz?',
      confirmText: 'Evet, Başlat',
      cancelText: 'Vazgeç',
      danger: true,
      onConfirm: async () => {
        setIsActionLoading(true);
        setConfirmModal(null);
        setIsMigrating(true);
        setMigrationError(null);
        setMigrationLog(null);

        try {
          // 1. Tüm /follows kayıtlarını sayfalama (limit + startAfter) ile oku
          const actualFollowersMap = new Map<string, number>();
          let totalFollowsCount = 0;
          let lastFollowDoc: QueryDocumentSnapshot<DocumentData> | null = null;
          let hasMoreFollows = true;

          while (hasMoreFollows) {
            const followQ: Query<DocumentData> = lastFollowDoc
              ? query(collection(db, 'follows'), orderBy('__name__'), startAfter(lastFollowDoc), limit(300))
              : query(collection(db, 'follows'), orderBy('__name__'), limit(300));

            const followsSnap: QuerySnapshot<DocumentData> = await getDocs(followQ);
            if (followsSnap.empty) {
              hasMoreFollows = false;
            } else {
              totalFollowsCount += followsSnap.size;
              followsSnap.forEach((d: QueryDocumentSnapshot<DocumentData>) => {
                const data = d.data();
                if (data.targetUid && typeof data.targetUid === 'string') {
                  const current = actualFollowersMap.get(data.targetUid) || 0;
                  actualFollowersMap.set(data.targetUid, current + 1);
                }
              });
              lastFollowDoc = followsSnap.docs[followsSnap.docs.length - 1];
              if (followsSnap.size < 300) {
                hasMoreFollows = false;
              }
            }
          }

          // 2. Tüm /users kayıtlarını sayfalama ile oku ve batch halinde güvenle işle
          const discrepancies: { username: string; legacy: number; actual: number }[] = [];
          let updatedCount = 0;
          let scannedUsersCount = 0;
          let lastUserDoc: QueryDocumentSnapshot<DocumentData> | null = null;
          let hasMoreUsers = true;

          const nowIso = new Date().toISOString();
          let currentBatch = writeBatch(db);
          let opCount = 0;

          while (hasMoreUsers) {
            const userQ: Query<DocumentData> = lastUserDoc
              ? query(collection(db, 'users'), orderBy('__name__'), startAfter(lastUserDoc), limit(200))
              : query(collection(db, 'users'), orderBy('__name__'), limit(200));

            const usersSnap: QuerySnapshot<DocumentData> = await getDocs(userQ);
            if (usersSnap.empty) {
              hasMoreUsers = false;
            } else {
              scannedUsersCount += usersSnap.size;

              for (const uDoc of usersSnap.docs) {
                const uData = uDoc.data() as UserProfile;
                const uid = uDoc.id;
                const actualCount = actualFollowersMap.get(uid) || 0;
                const legacyCount = typeof uData.followersCount === 'number' ? uData.followersCount : 0;

                if (legacyCount !== actualCount) {
                  discrepancies.push({
                    username: getDisplayUsername(uid, uData.username, uid),
                    legacy: legacyCount,
                    actual: actualCount,
                  });
                }

                // user_stats belgesini yaz / güncelle
                const statsRef = doc(db, 'user_stats', uid);
                currentBatch.set(
                  statsRef,
                  {
                    userId: uid,
                    followersCount: actualCount,
                    showFollowersCount: true,
                    updatedAt: nowIso,
                  },
                  { merge: true }
                );
                opCount++;

                // users belgesinden followersCount alanını deleteField ile temizle
                if (uData.followersCount !== undefined) {
                  const userRef = doc(db, 'users', uid);
                  currentBatch.update(userRef, {
                    followersCount: deleteField(),
                  });
                  opCount++;
                }

                updatedCount++;

                // Firestore 500 işlem sınırını aşmamak için 400 işlemde bir commit
                if (opCount >= 400) {
                  await currentBatch.commit();
                  currentBatch = writeBatch(db);
                  opCount = 0;
                }
              }

              lastUserDoc = usersSnap.docs[usersSnap.docs.length - 1];
              if (usersSnap.size < 200) {
                hasMoreUsers = false;
              }
            }
          }

          if (opCount > 0) {
            await currentBatch.commit();
          }

          setMigrationLog({
            scannedUsers: scannedUsersCount,
            totalFollows: totalFollowsCount,
            updatedCount,
            discrepancies,
            completedAt: new Date().toLocaleTimeString('tr-TR'),
          });
        } catch (err: unknown) {
          console.error('Migration error:', err);
          setMigrationError(err instanceof Error ? err.message : 'Geçiş sırasında bir hata oluştu.');
        } finally {
          setIsMigrating(false);
          setIsActionLoading(false);
        }
      },
    });
  };

  const pendingReportsCount = reports.filter((r) => r.status === 'pending').length;
  const pendingAppealsCount = banAppeals.filter((a) => a.status === 'pending').length;
  const bannedUsersCount = usersList.filter((u) => u.isBanned).length;

  const filteredBanAppeals = banAppeals.filter((appeal) => {
    if (appealFilter !== 'all' && appeal.status !== appealFilter) return false;

    const q = appealSearchTerm.trim().toLowerCase();
    if (!q) return true;

    const userRecord = usersByUid.get(appeal.userId);
    const matchesUser = matchesUsernameSearch(
      appealSearchTerm,
      appeal.userId,
      userRecord?.username || appeal.username
    );

    return (
      matchesUser ||
      appeal.userId.toLowerCase().includes(q) ||
      appeal.reason.toLowerCase().includes(q) ||
      (appeal.adminNote ? appeal.adminNote.toLowerCase().includes(q) : false)
    );
  });

  const filteredUsers = usersList.filter((u) => {
    if (!userSearchTerm) return true;
    const q = userSearchTerm.toLowerCase();
    return (
      matchesUsernameSearch(userSearchTerm, u.uid, u.username) ||
      u.fethiyeDistrict?.toLowerCase().includes(q)
    );
  });

  const filteredSentNotifications = sentNotifications.filter((notif) => {
    if (sentNotifFilter === 'unread' && notif.isRead) return false;
    if (sentNotifFilter === 'read' && !notif.isRead) return false;

    const q = sentNotifSearchTerm.trim().toLowerCase();
    if (!q) return true;

    const recipientProfile = usersByUid.get(notif.recipientUid);
    const recipientMatches = recipientProfile
      ? matchesUsernameSearch(sentNotifSearchTerm, notif.recipientUid, recipientProfile.username)
      : false;

    return (
      recipientMatches ||
      notif.recipientUid.toLowerCase().includes(q) ||
      notif.title.toLowerCase().includes(q) ||
      notif.body.toLowerCase().includes(q)
    );
  });

  const formatAdminDateTime = (iso?: string): string => {
    if (!iso) return 'Tarih yok';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime()) || d.getTime() <= 0) return 'Geçersiz tarih';
    return d.toLocaleString('tr-TR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const isMainAdminScreen = activeTab === 'reports';

  return (
    <div className="flex-1 flex flex-col h-full overflow-y-scroll [scrollbar-gutter:stable] bg-gradient-to-b from-sky-100 via-cyan-50/70 to-sky-100 dark:from-slate-950 dark:via-slate-950 dark:to-slate-950 w-full">
      {/* Üst Yatay Fethiye Manzara Bandı */}
      <div className="relative h-24 sm:h-28 w-full flex-shrink-0 overflow-hidden bg-sky-700">
        <img
          src={HORIZONTAL_SCENERY_SRC}
          alt=""
          aria-hidden="true"
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover object-center dark:opacity-75"
        />
      </div>

      {/* Buzlu Ana İçerik Çerçevesi */}
      <div className="relative z-10 -mt-7 mx-2.5 mb-3 rounded-[28px] bg-white/85 dark:bg-slate-900/95 backdrop-blur-md border border-white/90 dark:border-slate-800 shadow-[0_8px_30px_rgba(8,51,68,0.12)] p-3 space-y-3 flex-shrink-0">
        {/* In-app Notification / Toast */}
        {actionToast && (
          <div
            className={`w-full flex-shrink-0 flex items-center justify-between p-3 rounded-2xl border text-xs shadow-xs animate-in fade-in slide-in-from-top-1 ${
              actionToast.type === 'success'
                ? 'bg-emerald-50 dark:bg-emerald-500/15 border-emerald-200 dark:border-emerald-500/30 text-emerald-800 dark:text-emerald-300'
                : 'bg-rose-50 dark:bg-rose-500/15 border-rose-200 dark:border-rose-500/30 text-rose-800 dark:text-rose-300'
            }`}
          >
            <div className="flex items-center gap-2">
              {actionToast.type === 'success' ? (
                <CheckCircle className="w-4 h-4 text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 flex-shrink-0" />
              )}
              <span className="font-semibold">{actionToast.message}</span>
            </div>
            <button
              type="button"
              onClick={() => setActionToast(null)}
              className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 px-1 text-sm font-bold"
            >
              &times;
            </button>
          </div>
        )}

        {/* Hero Banner: Ana Sayfa vs İç Bölümler Ayrımı */}
        {isMainAdminScreen ? (
          <>
            {/* Ana Ekran Kompakt Hero Kartı (İstatistik Kartları Dışarıda) */}
            <div className="w-full flex-shrink-0 bg-gradient-to-br from-[#072a60] via-[#0b588f] to-[#0891b2] text-white rounded-[22px] p-4 shadow-md border border-cyan-300/25 relative overflow-hidden">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center gap-2">
                    <ShieldAlert className="w-5 h-5 text-cyan-200 flex-shrink-0" />
                    <h3 className="text-[17px] font-black tracking-tight leading-tight">
                      Yönetici Kontrol Paneli
                    </h3>
                  </div>
                  <p className="text-sm font-bold text-white/95">Fethiye Anonim Moderasyon</p>
                  <div className="pt-0.5 space-y-0.5 text-[11px] text-cyan-100/90">
                    <div className="flex items-center gap-1.5">
                      <User className="w-3.5 h-3.5 text-cyan-200 flex-shrink-0" />
                      <span>Giriş yapan yönetici:</span>
                    </div>
                    <div className="flex items-center gap-1.5 min-w-0">
                      <Mail className="w-3.5 h-3.5 text-cyan-200 flex-shrink-0" />
                      <span className="font-bold text-white truncate">
                        {currentUser?.email || 'admin'}
                      </span>
                    </div>
                    <p className="pl-5 text-[10px] font-mono text-cyan-200/85 truncate">
                      ({ADMIN_UID})
                    </p>
                  </div>
                </div>
                <div className="flex-shrink-0">
                  <CrownLaurelIcon className="w-12 h-10 drop-shadow-sm" />
                </div>
              </div>
            </div>

            {/* Ana Ekran: Hero Dışında 4 Pastel İstatistik Kartı */}
            <div className="grid grid-cols-4 gap-2 text-center">
              <div className="bg-sky-100/95 dark:bg-sky-900/35 border border-sky-200/80 dark:border-sky-700/40 rounded-2xl py-2.5 px-1.5 shadow-2xs">
                <Users className="w-5 h-5 text-sky-600 dark:text-sky-400 mx-auto mb-1" />
                <span className="text-[11px] font-bold text-[#0c2344] dark:text-slate-200 block leading-tight">
                  Kullanıcı
                </span>
                <span className="text-lg font-black text-[#0c2344] dark:text-white leading-tight">
                  {usersList.length}
                </span>
              </div>
              <div className="bg-teal-100/90 dark:bg-teal-900/35 border border-teal-200/80 dark:border-teal-700/40 rounded-2xl py-2.5 px-1.5 shadow-2xs">
                <MessageCircle className="w-5 h-5 text-teal-600 dark:text-teal-400 mx-auto mb-1" />
                <span className="text-[11px] font-bold text-[#0c2344] dark:text-slate-200 block leading-tight">
                  Sohbet
                </span>
                <span className="text-lg font-black text-[#0c2344] dark:text-white leading-tight">
                  {totalChatsCount}
                </span>
              </div>
              <div className="bg-rose-100/90 dark:bg-rose-900/35 border border-rose-200/80 dark:border-rose-700/40 rounded-2xl py-2.5 px-1.5 shadow-2xs">
                <AlertTriangle className="w-5 h-5 text-rose-600 dark:text-rose-400 mx-auto mb-1" />
                <span className="text-[11px] font-bold text-rose-800 dark:text-rose-300 block leading-tight">
                  Şikâyet
                </span>
                <span className="text-lg font-black text-rose-700 dark:text-rose-300 leading-tight">
                  {pendingReportsCount}
                </span>
              </div>
              <div className="bg-indigo-100/90 dark:bg-indigo-900/35 border border-indigo-200/80 dark:border-indigo-700/40 rounded-2xl py-2.5 px-1.5 shadow-2xs">
                <Ban className="w-5 h-5 text-indigo-700 dark:text-indigo-400 mx-auto mb-1" />
                <span className="text-[11px] font-bold text-indigo-950 dark:text-indigo-200 block leading-tight">
                  Yasaklı
                </span>
                <span className="text-lg font-black text-indigo-950 dark:text-white leading-tight">
                  {bannedUsersCount}
                </span>
              </div>
            </div>

            {/* Ana Ekran: Sekme Kartları */}
            <div className="space-y-2">
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => setActiveTab('reports')}
                  className="py-2.5 px-2 rounded-2xl bg-gradient-to-br from-teal-400 via-teal-600 to-sky-950 text-white shadow-md shadow-teal-700/20 flex flex-col items-center justify-center gap-1 cursor-pointer relative"
                >
                  <Megaphone className="w-5 h-5" />
                  <span className="text-[11px] font-extrabold leading-tight text-center">
                    Gelen Şikâyetler
                  </span>
                  {pendingReportsCount > 0 && (
                    <span className="absolute top-1.5 right-1.5 min-w-[18px] h-[18px] px-1 text-[10px] bg-white text-teal-800 font-extrabold rounded-full flex items-center justify-center">
                      {pendingReportsCount}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('appeals')}
                  className="py-2.5 px-2 rounded-2xl bg-white/95 dark:bg-slate-800/90 hover:bg-sky-50 dark:hover:bg-slate-800 border border-sky-200/80 dark:border-slate-700 text-[#0c2344] dark:text-slate-100 shadow-2xs flex flex-col items-center justify-center gap-1 cursor-pointer transition-colors relative"
                >
                  <FileText className="w-5 h-5 text-amber-600 dark:text-amber-400" />
                  <span className="text-[11px] font-bold leading-tight text-center">
                    Kullanıcı İtirazları
                  </span>
                  {pendingAppealsCount > 0 && (
                    <span className="absolute top-1.5 right-1.5 min-w-[18px] h-[18px] px-1 text-[10px] bg-amber-500 text-white font-extrabold rounded-full flex items-center justify-center">
                      {pendingAppealsCount}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('users')}
                  className="py-2.5 px-2 rounded-2xl bg-white/95 dark:bg-slate-800/90 hover:bg-sky-50 dark:hover:bg-slate-800 border border-sky-200/80 dark:border-slate-700 text-[#0c2344] dark:text-slate-100 shadow-2xs flex flex-col items-center justify-center gap-1 cursor-pointer transition-colors"
                >
                  <User className="w-5 h-5 text-teal-600 dark:text-teal-400" />
                  <span className="text-[11px] font-bold leading-tight text-center">
                    Kullanıcılar ({usersList.length})
                  </span>
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setActiveTab('announcements')}
                  className="py-2.5 px-2 rounded-2xl bg-white/95 dark:bg-slate-800/90 hover:bg-sky-50 dark:hover:bg-slate-800 border border-sky-200/80 dark:border-slate-700 text-[#0c2344] dark:text-slate-100 shadow-2xs flex flex-col items-center justify-center gap-1 cursor-pointer transition-colors"
                >
                  <Megaphone className="w-5 h-5 text-sky-600 dark:text-sky-400" />
                  <span className="text-[11px] font-bold leading-tight text-center">
                    Duyuru Yayınla
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('sentNotifications')}
                  className="py-2.5 px-2 rounded-2xl bg-white/95 dark:bg-slate-800/90 hover:bg-sky-50 dark:hover:bg-slate-800 border border-sky-200/80 dark:border-slate-700 text-[#0c2344] dark:text-slate-100 shadow-2xs flex flex-col items-center justify-center gap-1 cursor-pointer transition-colors relative"
                >
                  <Bell className="w-5 h-5 text-teal-600 dark:text-teal-400" />
                  <span className="text-[11px] font-bold leading-tight text-center">
                    Gönderilen Bildirimler
                  </span>
                  {sentNotifications.length > 0 && (
                    <span className="absolute top-1.5 right-1.5 min-w-[18px] h-[18px] px-1 text-[10px] bg-teal-600 text-white font-extrabold rounded-full flex items-center justify-center">
                      {sentNotifications.length}
                    </span>
                  )}
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setActiveTab('migration')}
                  className="py-2.5 px-2 rounded-2xl bg-white/95 dark:bg-slate-800/90 hover:bg-sky-50 dark:hover:bg-slate-800 border border-sky-200/80 dark:border-slate-700 text-[#0c2344] dark:text-slate-100 shadow-2xs flex flex-col items-center justify-center gap-1 cursor-pointer transition-colors"
                >
                  <Database className="w-5 h-5 text-sky-700 dark:text-sky-400" />
                  <span className="text-[11px] font-bold leading-tight text-center">
                    Takipçi Mutabakatı
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('cleanup')}
                  className="py-2.5 px-2 rounded-2xl bg-white/95 dark:bg-slate-800/90 hover:bg-amber-50/70 dark:hover:bg-slate-800 border border-sky-200/80 dark:border-slate-700 text-[#0c2344] dark:text-slate-100 shadow-2xs flex flex-col items-center justify-center gap-1 cursor-pointer transition-colors"
                >
                  <BroomIcon className="w-5 h-5 text-amber-500" />
                  <span className="text-[11px] font-bold leading-tight text-center">
                    Test Temizliği
                  </span>
                </button>
              </div>
            </div>
          </>
        ) : (
          <>
            {/* İç Bölümler: 4 Cam İstatistik Kartı Hero Kartının İçinde */}
            <div className="w-full flex-shrink-0 bg-gradient-to-br from-[#072a60] via-[#0b588f] to-[#0891b2] text-white rounded-[22px] p-4 shadow-md border border-cyan-300/25 relative overflow-hidden">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-teal-400/20 border border-teal-300/35 text-cyan-200 text-[10px] font-extrabold uppercase tracking-wider mb-1.5">
                    <ShieldAlert className="w-3 h-3" />
                    <span>Yönetici Kontrol Paneli</span>
                  </div>
                  <h3 className="text-[17px] font-black tracking-tight leading-tight">
                    Fethiye Anonim Moderasyon
                  </h3>
                  <div className="mt-1.5 space-y-0.5 text-[11px] text-cyan-100/90">
                    <div className="flex items-center gap-1.5">
                      <User className="w-3.5 h-3.5 text-cyan-200 flex-shrink-0" />
                      <span>Giriş yapan yönetici:</span>
                    </div>
                    <div className="flex items-center gap-1.5 min-w-0">
                      <Mail className="w-3.5 h-3.5 text-cyan-200 flex-shrink-0" />
                      <span className="font-bold text-white truncate">
                        {currentUser?.email || 'admin'}
                      </span>
                    </div>
                    <p className="pl-5 text-[10px] font-mono text-cyan-200/85 truncate">
                      ({ADMIN_UID})
                    </p>
                  </div>
                </div>
                <div className="flex-shrink-0 pt-2">
                  <CrownLaurelIcon className="w-12 h-10 drop-shadow-sm" />
                </div>
              </div>

              {/* Hero İçi 4 Cam İstatistik Kartı */}
              <div className="grid grid-cols-4 gap-2 mt-3 pt-3 border-t border-white/15 text-center">
                <div className="bg-sky-400/20 border border-sky-200/20 rounded-2xl py-2 px-1">
                  <Users className="w-4 h-4 text-cyan-200 mx-auto mb-0.5" />
                  <span className="text-[10px] text-cyan-100 block font-semibold">Kullanıcı</span>
                  <span className="text-base font-black text-white">{usersList.length}</span>
                </div>
                <div className="bg-teal-400/20 border border-teal-200/20 rounded-2xl py-2 px-1">
                  <MessageCircle className="w-4 h-4 text-cyan-200 mx-auto mb-0.5" />
                  <span className="text-[10px] text-cyan-100 block font-semibold">Sohbet</span>
                  <span className="text-base font-black text-white">{totalChatsCount}</span>
                </div>
                <div className="bg-rose-400/20 border border-rose-300/25 rounded-2xl py-2 px-1">
                  <AlertTriangle className="w-4 h-4 text-rose-300 mx-auto mb-0.5" />
                  <span className="text-[10px] text-rose-200 block font-semibold">Şikâyet</span>
                  <span className="text-base font-black text-rose-200">{pendingReportsCount}</span>
                </div>
                <div className="bg-indigo-400/20 border border-indigo-200/20 rounded-2xl py-2 px-1">
                  <Ban className="w-4 h-4 text-slate-200 mx-auto mb-0.5" />
                  <span className="text-[10px] text-cyan-100 block font-semibold">Yasaklı</span>
                  <span className="text-base font-black text-white">{bannedUsersCount}</span>
                </div>
              </div>
            </div>

            {/* İç Bölümler: Kompakt Hap Sekme Çubuğu */}
            <div className="space-y-1.5">
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() => setActiveTab('reports')}
                  className="py-2 px-2 rounded-full text-[11px] font-bold flex items-center justify-center gap-1 bg-white/95 dark:bg-slate-800/90 hover:bg-sky-50 dark:hover:bg-slate-800 text-[#0c2344] dark:text-slate-200 border border-sky-200/80 dark:border-slate-700 shadow-2xs cursor-pointer transition-all"
                >
                  <MessageSquare className="w-3.5 h-3.5 text-sky-700 dark:text-sky-400 flex-shrink-0" />
                  <span className="truncate">Gelen Şikâyetler</span>
                  {pendingReportsCount > 0 && (
                    <span className="px-1.5 py-0.2 text-[9px] bg-rose-600 text-white font-extrabold rounded-full">
                      {pendingReportsCount}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('appeals')}
                  className={`py-2 px-2 rounded-full text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer transition-all ${
                    activeTab === 'appeals'
                      ? 'bg-gradient-to-r from-teal-400 via-teal-600 to-sky-950 text-white shadow-sm'
                      : 'bg-white/95 dark:bg-slate-800/90 hover:bg-sky-50 dark:hover:bg-slate-800 text-[#0c2344] dark:text-slate-200 border border-sky-200/80 dark:border-slate-700 shadow-2xs'
                  }`}
                >
                  <FileText
                    className={`w-3.5 h-3.5 flex-shrink-0 ${
                      activeTab === 'appeals' ? 'text-white' : 'text-amber-600 dark:text-amber-400'
                    }`}
                  />
                  <span className="truncate">Kullanıcı İtirazları</span>
                  {pendingAppealsCount > 0 && (
                    <span
                      className={`px-1.5 py-0.2 text-[9px] font-extrabold rounded-full ${
                        activeTab === 'appeals'
                          ? 'bg-white text-teal-800'
                          : 'bg-amber-500 text-white'
                      }`}
                    >
                      {pendingAppealsCount}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('users')}
                  className={`py-2 px-2 rounded-full text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer transition-all ${
                    activeTab === 'users'
                      ? 'bg-gradient-to-r from-teal-400 via-teal-600 to-sky-950 text-white shadow-sm'
                      : 'bg-white/95 dark:bg-slate-800/90 hover:bg-sky-50 dark:hover:bg-slate-800 text-[#0c2344] dark:text-slate-200 border border-sky-200/80 dark:border-slate-700 shadow-2xs'
                  }`}
                >
                  <Users
                    className={`w-3.5 h-3.5 flex-shrink-0 ${
                      activeTab === 'users' ? 'text-white' : 'text-sky-700 dark:text-sky-400'
                    }`}
                  />
                  <span className="truncate">Kullanıcılar ({usersList.length})</span>
                </button>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => setActiveTab('announcements')}
                  className={`py-2 px-2 rounded-full text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer transition-all ${
                    activeTab === 'announcements'
                      ? 'bg-gradient-to-r from-teal-400 via-teal-600 to-sky-950 text-white shadow-sm'
                      : 'bg-white/95 dark:bg-slate-800/90 hover:bg-sky-50 dark:hover:bg-slate-800 text-[#0c2344] dark:text-slate-200 border border-sky-200/80 dark:border-slate-700 shadow-2xs'
                  }`}
                >
                  <Megaphone
                    className={`w-3.5 h-3.5 flex-shrink-0 ${
                      activeTab === 'announcements' ? 'text-white' : 'text-sky-700 dark:text-sky-400'
                    }`}
                  />
                  <span className="truncate">Duyuru Yayınla</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('sentNotifications')}
                  className={`py-2 px-2 rounded-full text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer transition-all ${
                    activeTab === 'sentNotifications'
                      ? 'bg-gradient-to-r from-teal-400 via-teal-600 to-sky-950 text-white shadow-sm'
                      : 'bg-white/95 dark:bg-slate-800/90 hover:bg-sky-50 dark:hover:bg-slate-800 text-[#0c2344] dark:text-slate-200 border border-sky-200/80 dark:border-slate-700 shadow-2xs'
                  }`}
                >
                  <Bell
                    className={`w-3.5 h-3.5 flex-shrink-0 ${
                      activeTab === 'sentNotifications' ? 'text-white' : 'text-teal-600 dark:text-teal-400'
                    }`}
                  />
                  <span className="truncate">Gönderilen Bildirimler</span>
                </button>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => setActiveTab('migration')}
                  className={`py-2 px-2 rounded-full text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer transition-all ${
                    activeTab === 'migration'
                      ? 'bg-gradient-to-r from-teal-400 via-teal-600 to-sky-950 text-white shadow-sm'
                      : 'bg-white/95 dark:bg-slate-800/90 hover:bg-sky-50 dark:hover:bg-slate-800 text-[#0c2344] dark:text-slate-200 border border-sky-200/80 dark:border-slate-700 shadow-2xs'
                  }`}
                >
                  <Database
                    className={`w-3.5 h-3.5 flex-shrink-0 ${
                      activeTab === 'migration' ? 'text-white' : 'text-sky-700 dark:text-sky-400'
                    }`}
                  />
                  <span className="truncate">Takipçi Mutabakatı</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('cleanup')}
                  className={`py-2 px-2 rounded-full text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer transition-all ${
                    activeTab === 'cleanup'
                      ? 'bg-gradient-to-r from-amber-400 via-orange-500 to-amber-600 text-white shadow-sm'
                      : 'bg-amber-50/95 dark:bg-amber-500/15 hover:bg-amber-100/80 dark:hover:bg-amber-500/25 text-amber-900 dark:text-amber-300 border border-amber-200/80 dark:border-amber-500/30 shadow-2xs'
                  }`}
                >
                  <BroomIcon
                    className={`w-3.5 h-3.5 flex-shrink-0 ${
                      activeTab === 'cleanup' ? 'text-white' : 'text-amber-500'
                    }`}
                  />
                  <span className="truncate">Test Temizliği</span>
                </button>
              </div>
            </div>
          </>
        )}

        {/* Dedicated Firestore Error Alert Area */}
        {reportsError && (
          <div
            role="alert"
            className="w-full flex-shrink-0 p-4 bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 rounded-3xl text-xs text-rose-900 dark:text-rose-200 shadow-xs space-y-2.5 animate-in fade-in slide-in-from-top-1"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <div className="w-8 h-8 rounded-2xl bg-rose-100 dark:bg-rose-500/20 text-rose-600 dark:text-rose-400 flex items-center justify-center flex-shrink-0 mt-0.5">
                  <ShieldAlert className="w-4 h-4" />
                </div>
                <div className="space-y-1">
                  <h4 className="font-black text-rose-950 dark:text-rose-100 text-xs leading-snug">
                    {reportsError.isPermissionDenied
                      ? 'Şikâyetler yüklenemedi: Yetki hatası'
                      : `Şikâyetler yüklenemedi (${reportsError.code || 'Bilinmeyen hata'})`}
                  </h4>
                  <p className="text-[11px] text-rose-700 dark:text-rose-300 leading-relaxed">
                    {reportsError.isPermissionDenied
                      ? 'Firestore güvenlik kuralları veya yönetici oturum yetkisi nedeniyle şikâyet listesine erişilemedi.'
                      : 'Şikâyet verileri alınırken beklenmeyen bir hata oluştu.'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setReportsError(null);
                  if (!isReportsLoading) {
                    setReportsLoadStatus(reports.length === 0 ? 'empty' : 'ready');
                  }
                }}
                className="flex-shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-white dark:bg-slate-800 border border-rose-200 dark:border-rose-500/30 text-[11px] font-bold text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-500/20 transition-colors cursor-pointer"
              >
                <XCircle className="w-3.5 h-3.5" />
                <span>Hatayı Temizle</span>
              </button>
            </div>
            <p className="text-[11px] text-rose-700/90 dark:text-rose-300 leading-relaxed font-mono bg-rose-100/70 dark:bg-rose-500/15 px-3 py-2 rounded-xl break-all">
              [{reportsError.code}] {reportsError.message}
            </p>
          </div>
        )}

        {/* Tab 1: Reports Moderation */}
        {activeTab === 'reports' && (
          <div className="space-y-3">
            {reportsLoadStatus === 'loading' ? (
              <div className="py-10 bg-white/95 dark:bg-slate-900 rounded-3xl border border-sky-100 dark:border-slate-800 text-center text-xs text-slate-500 flex flex-col items-center justify-center gap-2">
                <Loader2 className="w-6 h-6 text-teal-600 animate-spin" />
                <span>Şikâyetler yükleniyor...</span>
              </div>
            ) : reportsLoadStatus === 'error' ? (
              <div className="py-9 px-4 bg-white/95 dark:bg-slate-900 rounded-3xl border border-rose-100 dark:border-rose-500/30 text-center text-xs text-slate-500 dark:text-slate-400 space-y-1.5">
                <AlertCircle className="w-7 h-7 text-rose-500 mx-auto mb-1" />
                <p className="font-bold text-rose-700 dark:text-rose-300">
                  {reportsError?.isPermissionDenied
                    ? 'Şikâyetler yüklenemedi: Yetki hatası'
                    : 'Şikâyetler yüklenemedi'}
                </p>
                <p className="text-[11px] text-slate-400">
                  Şikâyet listesi şu anda görüntülenemiyor.
                </p>
              </div>
            ) : reportsLoadStatus === 'empty' ? (
              <div className="py-8 bg-white/95 dark:bg-slate-900 rounded-3xl border border-sky-100 dark:border-slate-800 text-center text-xs text-slate-500 dark:text-slate-400">
                <CheckCircle className="w-8 h-8 text-emerald-500 mx-auto mb-2" />
                <span>Harika! Bekleyen hiçbir şikâyet veya bildirim bulunmuyor.</span>
              </div>
            ) : (
              reports.map((rep) => {
                const reportedUser = usersList.find((u) => u.uid === rep.reportedUserId);
                const isReportedUserBanned = Boolean(reportedUser?.isBanned);
                const repDisplayUsername = getDisplayUsername(
                  rep.reportedUserId,
                  rep.reportedUsername,
                  rep.reportedUsername
                );

                return (
                  <div
                    key={rep.id}
                    className="bg-white/95 dark:bg-slate-900 p-4 rounded-3xl border border-sky-100 dark:border-slate-800 shadow-xs dark:shadow-none space-y-3"
                  >
                    <div className="flex items-start justify-between">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-xs text-[#0c2344] dark:text-slate-100">
                            @{repDisplayUsername}
                          </span>
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                              rep.status === 'pending'
                                ? 'bg-rose-100 dark:bg-rose-500/20 text-rose-700 dark:text-rose-300'
                                : rep.status === 'action_taken'
                                ? 'bg-purple-100 dark:bg-purple-500/20 text-purple-700 dark:text-purple-300'
                                : 'bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                            }`}
                          >
                            {rep.status === 'pending'
                              ? 'İnceleniyor'
                              : rep.status === 'action_taken'
                              ? 'İşlem Yapıldı'
                              : 'Kapatıldı'}
                          </span>
                        </div>
                        <span className="text-[11px] font-semibold text-rose-600 dark:text-rose-400 block mt-0.5">
                          {rep.reason}
                        </span>
                      </div>
                      <span className="text-[10px] text-slate-400 font-mono">
                        {new Date(rep.createdAt).toLocaleDateString('tr-TR')}
                      </span>
                    </div>

                    {rep.details && (
                      <div className="p-2.5 bg-sky-50/70 dark:bg-slate-800 rounded-2xl text-xs text-slate-600 dark:text-slate-300 border border-sky-100 dark:border-slate-700 italic">
                        &quot;{rep.details}&quot;
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                      {isReportedUserBanned ? (
                        <button
                          type="button"
                          disabled
                          className="flex-1 py-1.5 px-3 bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-700 font-bold text-xs rounded-full flex items-center justify-center gap-1.5 cursor-not-allowed whitespace-nowrap"
                        >
                          <Ban className="w-3.5 h-3.5 text-rose-400" />
                          <span>Kullanıcı Yasaklı</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleBanUser(rep.reportedUserId, repDisplayUsername, rep.id)}
                          className="flex-1 py-1.5 px-3 bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs rounded-full shadow-xs flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                        >
                          <Ban className="w-3.5 h-3.5" />
                          <span>Kullanıcıyı Yasakla</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleUpdateReportStatus(rep.id, 'reviewed')}
                        className="py-1.5 px-3.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs rounded-full cursor-pointer whitespace-nowrap"
                      >
                        Kapat
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteReport(rep.id, repDisplayUsername)}
                        className="py-1.5 px-3 bg-rose-50 dark:bg-rose-500/10 hover:bg-rose-100 dark:hover:bg-rose-500/20 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-500/30 font-bold text-xs rounded-full flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
                        title="Şikâyeti kalıcı olarak sil"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Şikâyeti Sil</span>
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}

        {/* Tab 2: Users Management */}
        {activeTab === 'users' && (
          <div className="space-y-2.5">
            <div className="relative">
              <Search className="w-4 h-4 text-[#0c2344]/60 dark:text-slate-400 absolute left-3.5 top-2.5" />
              <input
                type="text"
                value={userSearchTerm}
                onChange={(e) => setUserSearchTerm(e.target.value)}
                placeholder="Kullanıcı adı veya semt ara..."
                className="w-full pl-10 pr-4 py-2 text-xs bg-white dark:bg-slate-900 rounded-full border border-sky-100 dark:border-slate-700 text-[#0c2344] dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:ring-2 focus:ring-teal-500 outline-none shadow-2xs"
              />
            </div>

            <div className="space-y-2">
              {filteredUsers.map((u) => {
                const displayUname = getDisplayUsername(u.uid, u.username);
                const isMenuOpenForUser = openUserMenu?.uid === u.uid;
                const isSelfAdminRow = u.uid === ADMIN_UID || u.uid === currentUser?.uid;
                const isRowBusy = busyUserActionUid === u.uid;
                const isUserBlocked = blockedUserIds.includes(u.uid);

                return (
                <div
                  key={u.uid}
                  className="px-3 py-2.5 bg-white dark:bg-slate-900 rounded-2xl border border-sky-100/90 dark:border-slate-800 shadow-2xs dark:shadow-none flex items-center justify-between gap-2"
                >
                  <div className="min-w-0 flex items-center gap-2 flex-1">
                    <div className="w-8 h-8 rounded-full bg-cyan-50 dark:bg-cyan-500/15 border border-cyan-300 dark:border-cyan-500/40 text-teal-700 dark:text-cyan-300 flex items-center justify-center flex-shrink-0">
                      <User className="w-4 h-4" />
                    </div>
                    <div className="min-w-0 flex-1 flex items-center gap-1.5 flex-wrap">
                      <span className="font-bold text-xs text-[#0c2344] dark:text-slate-100 truncate">
                        @{displayUname}
                      </span>
                      {isSelfAdminRow && (
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300">
                          Yönetici
                        </span>
                      )}
                      {u.isBanned && (
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-rose-100 dark:bg-rose-500/20 text-rose-700 dark:text-rose-300">
                          Yasaklı
                        </span>
                      )}
                      {!isSelfAdminRow && isUserBlocked && !adminChatPartnerUids.has(u.uid) && (
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                          Engelli
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center flex-shrink-0">
                    <button
                      type="button"
                      data-admin-menu-trigger="true"
                      disabled={isRowBusy}
                      aria-haspopup="menu"
                      aria-expanded={isMenuOpenForUser}
                      aria-label={`@${displayUname} işlemleri`}
                      title="Kullanıcı İşlemleri"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (isMenuOpenForUser) {
                          setOpenUserMenu(null);
                          return;
                        }
                        const rect = e.currentTarget.getBoundingClientRect();
                        const estimatedMenuHeight = 330;
                        const openUpward =
                          rect.bottom + estimatedMenuHeight > window.innerHeight - 16 &&
                          rect.top > estimatedMenuHeight;
                        setOpenUserMenu({
                          uid: u.uid,
                          top: Math.min(window.innerHeight - 12, rect.bottom + 6),
                          bottom: Math.max(12, window.innerHeight - rect.top + 6),
                          right: Math.max(8, window.innerWidth - rect.right),
                          openUpward,
                        });
                      }}
                      className={`w-8 h-8 rounded-full border flex items-center justify-center transition-colors cursor-pointer disabled:opacity-60 ${
                        isMenuOpenForUser
                          ? 'bg-teal-50 dark:bg-teal-500/20 border-teal-300 dark:border-teal-500/40 text-teal-700 dark:text-teal-300'
                          : 'bg-sky-50/80 dark:bg-slate-800 hover:bg-sky-100 dark:hover:bg-slate-700 border-sky-200/80 dark:border-slate-700 text-[#0c2344] dark:text-slate-200'
                      }`}
                    >
                      {isRowBusy ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <MoreVertical className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Tab 3: Announcement Publisher */}
        {activeTab === 'announcements' && (
          <div className="space-y-3.5">
            <form
              onSubmit={handleCreateAnnouncement}
              className="bg-white dark:bg-slate-900 p-4 rounded-3xl border border-sky-100 dark:border-slate-800 shadow-2xs dark:shadow-none space-y-3"
            >
              <h4 className="text-xs font-extrabold text-[#0c2344] dark:text-slate-100 flex items-center gap-1.5">
                <Megaphone className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                <span>Yeni Sistem Duyurusu Yayınla</span>
              </h4>

              <div>
                <label className="block text-xs font-semibold text-[#0c2344] dark:text-slate-300 mb-1">
                  Duyuru Başlığı
                </label>
                <input
                  type="text"
                  required
                  value={annTitle}
                  onChange={(e) => setAnnTitle(e.target.value)}
                  placeholder="Örn: Hafta Sonu Ölüdeniz Buluşması"
                  className="w-full px-3.5 py-2 text-xs bg-sky-50/70 dark:bg-slate-800 rounded-full border border-sky-200/80 dark:border-slate-700 text-[#0c2344] dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-teal-500 outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0c2344] dark:text-slate-300 mb-1">
                  Duyuru Metni
                </label>
                <textarea
                  required
                  value={annContent}
                  onChange={(e) => setAnnContent(e.target.value)}
                  placeholder="Duyurunuzu yazın..."
                  rows={3}
                  className="w-full p-3 text-xs bg-sky-50/70 dark:bg-slate-800 rounded-2xl border border-sky-200/80 dark:border-slate-700 text-[#0c2344] dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-teal-500 outline-none resize-none"
                />
              </div>

              <button
                type="submit"
                disabled={isSubmittingAnn}
                className="w-full py-2.5 bg-gradient-to-r from-cyan-400 via-teal-600 to-sky-950 hover:brightness-105 text-white font-bold text-xs rounded-full shadow-md shadow-teal-700/25 transition-all active:scale-98 flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                <Send className="w-4 h-4" />
                <span>{isSubmittingAnn ? 'Yayınlanıyor...' : 'Duyuruyu Yayınla'}</span>
              </button>
            </form>

            {/* Past Announcements */}
            <div className="space-y-2">
              <h5 className="text-xs font-extrabold text-[#0c2344] dark:text-slate-200 px-1 flex items-center gap-1.5">
                <Megaphone className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                <span>Yayınlanan Duyurular</span>
              </h5>
              {announcementsError && (
                <div className="p-3 rounded-2xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 flex-shrink-0" />
                  <span>{announcementsError}</span>
                </div>
              )}
              {announcements.map((a) => (
                <div
                  key={a.id}
                  className="p-3 bg-white dark:bg-slate-900 rounded-2xl border border-sky-100 dark:border-slate-800 shadow-2xs dark:shadow-none flex items-center justify-between"
                >
                  <div className="pr-2">
                    <h6 className="font-bold text-xs text-[#0c2344] dark:text-slate-100">{a.title}</h6>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-1">{a.content}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteAnnouncement(a.id, a.title)}
                    className="p-2 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 transition-colors cursor-pointer"
                    title="Sil"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Tab 4: Follower Reconciliation & Privacy Cleanup */}
        {activeTab === 'migration' && (
          <div className="space-y-3.5">
            <div className="bg-white dark:bg-slate-900 p-4 rounded-3xl border border-sky-100 dark:border-slate-800 shadow-2xs dark:shadow-none space-y-3.5">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-full bg-indigo-50 dark:bg-indigo-500/15 border border-indigo-100 dark:border-indigo-500/30 text-indigo-600 dark:text-indigo-400 flex items-center justify-center flex-shrink-0">
                  <Database className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="text-xs font-extrabold text-[#0c2344] dark:text-slate-100 leading-snug">
                    Takip Sistemi Veri Mutabakatı ve Gizlilik Temizliği
                  </h4>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-1.5 leading-relaxed">
                    Bu araç, oturum açmamış kullanıcılar dahil tüm kayıtlı kullanıcıların profil belgelerindeki (
                    <code className="bg-indigo-50 dark:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 px-1.5 py-0.5 rounded-md font-mono">/users</code>
                    ) eski{' '}
                    <code className="bg-indigo-50 dark:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 px-1.5 py-0.5 rounded-md font-mono">followersCount</code>{' '}
                    alanını kalıcı olarak temizler. Takipçi sayılarını doğrudan fiziksel{' '}
                    <code className="bg-indigo-50 dark:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 px-1.5 py-0.5 rounded-md font-mono">/follows</code>{' '}
                    koleksiyonuyla tek tek karşılaştırarak{' '}
                    <code className="bg-indigo-50 dark:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 px-1.5 py-0.5 rounded-md font-mono">/user_stats</code>{' '}
                    içine eksiksiz aktarır.
                  </p>
                </div>
              </div>

              {/* Uyarı Kartı 1 */}
              <div className="p-3 bg-amber-50/90 dark:bg-amber-500/10 border border-amber-200/90 dark:border-amber-500/30 rounded-2xl text-[11px] text-amber-900 dark:text-amber-300 flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 flex-shrink-0 mt-0.5" />
                <div className="leading-relaxed">
                  <span className="font-extrabold text-amber-800 dark:text-amber-200 block mb-0.5">
                    Güvenlik ve Gizlilik Garantisi:
                  </span>
                  <span>
                    İşlem bittiğinde hiçbir kullanıcının genel profilinde takipçi sayısı kalmayacak; tüm sayılar yalnızca izinli{' '}
                    <code className="bg-indigo-100/80 dark:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 px-1.5 py-0.5 rounded-md font-mono">/user_stats</code>{' '}
                    üzerinden gizlilik kurallarına tabi olarak okunabilecektir.
                  </span>
                </div>
              </div>

              <button
                type="button"
                disabled={isMigrating}
                onClick={handleReconcileAndMigrate}
                className="w-full py-3 bg-gradient-to-r from-cyan-400 via-teal-600 to-sky-950 hover:brightness-105 active:scale-98 text-white rounded-full font-bold text-xs shadow-md shadow-teal-700/25 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                {isMigrating ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Mutabakat ve Temizlik Yapılıyor...</span>
                  </>
                ) : (
                  <>
                    <RefreshCw className="w-4 h-4" />
                    <span>Mutabakatı ve Gizlilik Temizliğini Başlat</span>
                  </>
                )}
              </button>

              {migrationError && (
                <div className="p-3 rounded-2xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2 animate-in fade-in">
                  <AlertCircle className="w-4 h-4 flex-shrink-0" />
                  <span>{migrationError}</span>
                </div>
              )}

              {migrationLog && (
                <div className="p-4 bg-sky-50/70 dark:bg-slate-800 border border-sky-100 dark:border-slate-700 rounded-2xl space-y-3 animate-in fade-in text-xs">
                  <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400 font-bold">
                    <CheckCircle className="w-4 h-4" />
                    <span>Mutabakat Başarıyla Tamamlandı ({migrationLog.completedAt})</span>
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="bg-white dark:bg-slate-900 p-2.5 rounded-xl border border-sky-100 dark:border-slate-700">
                      <span className="text-[10px] text-slate-400 block font-semibold">Taranan Kullanıcı</span>
                      <span className="text-base font-black text-slate-800 dark:text-slate-100">{migrationLog.scannedUsers}</span>
                    </div>
                    <div className="bg-white dark:bg-slate-900 p-2.5 rounded-xl border border-sky-100 dark:border-slate-700">
                      <span className="text-[10px] text-slate-400 block font-semibold">Gerçek Takip Kaydı</span>
                      <span className="text-base font-black text-slate-800 dark:text-slate-100">{migrationLog.totalFollows}</span>
                    </div>
                    <div className="bg-white dark:bg-slate-900 p-2.5 rounded-xl border border-sky-100 dark:border-slate-700">
                      <span className="text-[10px] text-slate-400 block font-semibold">Temizlenen Profil</span>
                      <span className="text-base font-black text-teal-700 dark:text-teal-400">{migrationLog.updatedCount}</span>
                    </div>
                  </div>

                  {migrationLog.discrepancies.length > 0 ? (
                    <div className="mt-2 space-y-1">
                      <span className="text-[11px] font-bold text-amber-700 dark:text-amber-300 block">
                        Düzeltilen Sayaç Uyuşmazlıkları ({migrationLog.discrepancies.length}):
                      </span>
                      <div className="max-h-32 overflow-y-auto space-y-1">
                        {migrationLog.discrepancies.map((d, i) => (
                          <div key={i} className="p-1.5 bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-700 text-[10px] flex items-center justify-between">
                            <span className="font-bold text-slate-700 dark:text-slate-200">@{d.username}</span>
                            <span className="text-slate-500 dark:text-slate-400">
                              Eski: <span className="line-through">{d.legacy}</span> &rarr; Gerçek: <span className="font-bold text-emerald-600 dark:text-emerald-400">{d.actual}</span>
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 italic">
                      Tüm sayaçlar gerçek /follows kayıtlarıyla birebir uyumlu bulundu, hiçbir uyuşmazlık görülmedi.
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Tab 5: Admin Sent Private Notifications */}
        {activeTab === 'sentNotifications' && (
          <div className="space-y-3">
            <div className="bg-white dark:bg-slate-900 p-4 rounded-3xl border border-sky-100 dark:border-slate-800 shadow-2xs dark:shadow-none space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2.5">
                  <div className="w-9 h-9 rounded-2xl bg-teal-50 dark:bg-teal-500/15 text-teal-600 dark:text-teal-400 flex items-center justify-center flex-shrink-0">
                    <Bell className="w-4 h-4" />
                  </div>
                  <div>
                    <h4 className="text-xs font-extrabold text-[#0c2344] dark:text-slate-100">
                      Gönderilen Özel Bildirimler
                    </h4>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                      Kullanıcılara gönderilen yönetici bildirimlerini canlı olarak görüntüleyin, okunma durumunu takip edin ve gerektiğinde kalıcı olarak silin.
                    </p>
                  </div>
                </div>
                <span className="text-[11px] font-extrabold px-2.5 py-1 rounded-full bg-sky-50 dark:bg-slate-800 text-[#0c2344] dark:text-cyan-300 border border-sky-200/80 dark:border-slate-700 flex-shrink-0">
                  {sentNotifications.length}
                </span>
              </div>

              <div className="relative">
                <Search className="w-4 h-4 text-[#0c2344]/60 dark:text-slate-400 absolute left-3.5 top-2.5" />
                <input
                  type="text"
                  value={sentNotifSearchTerm}
                  onChange={(e) => setSentNotifSearchTerm(e.target.value)}
                  placeholder="Alıcı adı, UID, başlık veya içerik ara..."
                  className="w-full pl-10 pr-4 py-2 text-xs bg-sky-50/70 dark:bg-slate-800 rounded-full border border-sky-200/80 dark:border-slate-700 text-[#0c2344] dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-teal-500 outline-none"
                />
              </div>

              <div className="flex items-center gap-1.5 flex-wrap">
                {(
                  [
                    { key: 'all', label: `Tümü (${sentNotifications.length})` },
                    {
                      key: 'unread',
                      label: `Okunmadı (${sentNotifications.filter((n) => !n.isRead).length})`,
                    },
                    {
                      key: 'read',
                      label: `Okundu (${sentNotifications.filter((n) => n.isRead).length})`,
                    },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setSentNotifFilter(item.key)}
                    className={`px-3 py-1 rounded-full text-[11px] font-bold transition-colors cursor-pointer ${
                      sentNotifFilter === item.key
                        ? 'bg-gradient-to-r from-teal-500 to-sky-900 text-white shadow-2xs'
                        : 'bg-sky-50 dark:bg-slate-800 text-[#0c2344] dark:text-slate-300 border border-sky-200/80 dark:border-slate-700 hover:bg-sky-100 dark:hover:bg-slate-700'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            {sentNotificationsError && (
              <div className="p-3 rounded-2xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                <span>{sentNotificationsError}</span>
              </div>
            )}

            {isSentNotificationsLoading ? (
              <div className="py-12 flex flex-col items-center justify-center gap-2 text-slate-500 dark:text-slate-400 text-xs bg-white dark:bg-slate-900 rounded-3xl border border-sky-100 dark:border-slate-800">
                <Loader2 className="w-6 h-6 animate-spin text-teal-600" />
                <span>Gönderilen bildirimler yükleniyor...</span>
              </div>
            ) : filteredSentNotifications.length === 0 ? (
              <div className="py-12 px-5 text-center bg-white dark:bg-slate-900 rounded-3xl border border-sky-100 dark:border-slate-800 space-y-1.5">
                <Bell className="w-7 h-7 text-sky-400 dark:text-slate-600 mx-auto" />
                <p className="text-xs font-bold text-[#0c2344] dark:text-slate-200">
                  {sentNotifications.length === 0
                    ? 'Henüz gönderilmiş özel bildirim bulunmuyor'
                    : 'Filtreye uygun bildirim bulunamadı'}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Kullanıcılar sekmesindeki menüden özel bildirim gönderebilirsiniz.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {filteredSentNotifications.map((notif) => {
                  const recipientProfile = usersByUid.get(notif.recipientUid);
                  const recipientDisplayName = recipientProfile
                    ? `@${getDisplayUsername(notif.recipientUid, recipientProfile.username)}`
                    : 'Bilinmeyen / Silinmiş Kullanıcı';

                  return (
                    <div
                      key={notif.id}
                      className="p-3.5 bg-white dark:bg-slate-900 rounded-2xl border border-sky-100 dark:border-slate-800 shadow-2xs dark:shadow-none space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span
                              className={`text-xs font-extrabold truncate ${
                                recipientProfile
                                  ? 'text-[#0c2344] dark:text-slate-100'
                                  : 'text-amber-700 dark:text-amber-300'
                              }`}
                            >
                              {recipientDisplayName}
                            </span>

                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                notif.isRead
                                  ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30'
                                  : 'bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-500/30'
                              }`}
                            >
                              {notif.isRead && <Check className="w-3 h-3" />}
                              <span>{notif.isRead ? 'Okundu' : 'Okunmadı'}</span>
                            </span>
                          </div>

                          <p className="text-[10px] font-mono text-slate-500 dark:text-slate-400 break-all">
                            UID: {notif.recipientUid}
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={() =>
                            handleDeleteSentNotification(notif, recipientDisplayName)
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-rose-50 dark:bg-rose-500/15 hover:bg-rose-100 dark:hover:bg-rose-500/25 text-rose-600 dark:text-rose-300 border border-rose-200/80 dark:border-rose-500/30 font-bold text-[11px] rounded-full cursor-pointer transition-colors flex-shrink-0"
                          title="Bu bildirimi kalıcı olarak sil"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Sil</span>
                        </button>
                      </div>

                      <div className="p-2.5 rounded-xl bg-sky-50/60 dark:bg-slate-800/70 border border-sky-100 dark:border-slate-700/70 space-y-1">
                        <h5 className="text-xs font-extrabold text-[#0c2344] dark:text-slate-100 break-words">
                          {notif.title}
                        </h5>
                        <p className="text-xs text-slate-600 dark:text-slate-300 whitespace-pre-wrap break-words leading-relaxed">
                          {notif.body}
                        </p>
                      </div>

                      <div className="flex items-center justify-between gap-2 flex-wrap text-[10px] text-slate-500 dark:text-slate-400 pt-0.5">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3 h-3 text-teal-600 dark:text-teal-400" />
                          <span>Gönderim: {formatAdminDateTime(notif.createdAt)}</span>
                        </span>
                        {notif.isRead && notif.readAt && (
                          <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-semibold">
                            <Check className="w-3 h-3" />
                            <span>Okunma: {formatAdminDateTime(notif.readAt)}</span>
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Tab 6: Temporary Read-Only Test User Cleanup Preview */}
        {activeTab === 'cleanup' && <AdminCleanupPreview />}

        {/* Tab 7: User Ban Appeals Management */}
        {activeTab === 'appeals' && (
          <div className="space-y-3">
            <div className="bg-white dark:bg-slate-900 p-4 rounded-3xl border border-sky-100 dark:border-slate-800 shadow-2xs dark:shadow-none space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2.5">
                  <div className="w-9 h-9 rounded-2xl bg-amber-50 dark:bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center flex-shrink-0">
                    <FileText className="w-4 h-4" />
                  </div>
                  <div>
                    <h4 className="text-xs font-extrabold text-[#0c2344] dark:text-slate-100">
                      Kullanıcı İtirazları
                    </h4>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                      Yasaklanan kullanıcıların gönderdiği itirazları inceleyin; kabul ettiğinizde yasak otomatik kaldırılır ve kararınız kayıt altına alınır.
                    </p>
                  </div>
                </div>
                <span className="text-[11px] font-extrabold px-2.5 py-1 rounded-full bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-200/80 dark:border-amber-500/30 flex-shrink-0">
                  {pendingAppealsCount} Bekleyen
                </span>
              </div>

              <div className="relative">
                <Search className="w-4 h-4 text-[#0c2344]/60 dark:text-slate-400 absolute left-3.5 top-2.5" />
                <input
                  type="text"
                  value={appealSearchTerm}
                  onChange={(e) => setAppealSearchTerm(e.target.value)}
                  placeholder="Kullanıcı adı, UID veya itiraz gerekçesi ara..."
                  className="w-full pl-10 pr-4 py-2 text-xs bg-sky-50/70 dark:bg-slate-800 rounded-full border border-sky-200/80 dark:border-slate-700 text-[#0c2344] dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-teal-500 outline-none"
                />
              </div>

              <div className="flex items-center gap-1.5 flex-wrap">
                {(
                  [
                    { key: 'all', label: `Tümü (${banAppeals.length})` },
                    {
                      key: 'pending',
                      label: `Beklemede (${banAppeals.filter((a) => a.status === 'pending').length})`,
                    },
                    {
                      key: 'accepted',
                      label: `Kabul Edildi (${banAppeals.filter((a) => a.status === 'accepted').length})`,
                    },
                    {
                      key: 'rejected',
                      label: `Reddedildi (${banAppeals.filter((a) => a.status === 'rejected').length})`,
                    },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setAppealFilter(item.key)}
                    className={`px-3 py-1 rounded-full text-[11px] font-bold transition-colors cursor-pointer ${
                      appealFilter === item.key
                        ? 'bg-gradient-to-r from-teal-500 to-sky-900 text-white shadow-2xs'
                        : 'bg-sky-50 dark:bg-slate-800 text-[#0c2344] dark:text-slate-300 border border-sky-200/80 dark:border-slate-700 hover:bg-sky-100 dark:hover:bg-slate-700'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            {appealsError && (
              <div className="p-3 rounded-2xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                <span>{appealsError}</span>
              </div>
            )}

            {isAppealsLoading ? (
              <div className="py-12 flex flex-col items-center justify-center gap-2 text-slate-500 dark:text-slate-400 text-xs bg-white dark:bg-slate-900 rounded-3xl border border-sky-100 dark:border-slate-800">
                <Loader2 className="w-6 h-6 animate-spin text-teal-600" />
                <span>Kullanıcı itirazları yükleniyor...</span>
              </div>
            ) : filteredBanAppeals.length === 0 ? (
              <div className="py-12 px-5 text-center bg-white dark:bg-slate-900 rounded-3xl border border-sky-100 dark:border-slate-800 space-y-1.5">
                <CheckCircle className="w-7 h-7 text-emerald-500 mx-auto" />
                <p className="text-xs font-bold text-[#0c2344] dark:text-slate-200">
                  {banAppeals.length === 0
                    ? 'Henüz kullanıcı itirazı bulunmuyor'
                    : 'Filtreye uygun itiraz bulunamadı'}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Yasaklı kullanıcılar itiraz gönderdiğinde başvurular burada anlık listelenir.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {filteredBanAppeals.map((appeal) => {
                  const userProfile = usersByUid.get(appeal.userId);
                  const displayUname = getDisplayUsername(
                    appeal.userId,
                    userProfile?.username || appeal.username,
                    appeal.username
                  );
                  const isUserCurrentlyBanned = Boolean(userProfile?.isBanned);

                  return (
                    <div
                      key={appeal.id}
                      className="p-3.5 bg-white dark:bg-slate-900 rounded-2xl border border-sky-100 dark:border-slate-800 shadow-2xs dark:shadow-none space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-xs font-extrabold text-[#0c2344] dark:text-slate-100 truncate">
                              @{displayUname}
                            </span>

                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                appeal.status === 'pending'
                                  ? 'bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-500/30'
                                  : appeal.status === 'accepted'
                                  ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30'
                                  : 'bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-500/30'
                              }`}
                            >
                              {appeal.status === 'pending' && <Clock className="w-3 h-3" />}
                              {appeal.status === 'accepted' && <CheckCircle className="w-3 h-3" />}
                              {appeal.status === 'rejected' && <XCircle className="w-3 h-3" />}
                              <span>
                                {appeal.status === 'pending'
                                  ? 'Beklemede'
                                  : appeal.status === 'accepted'
                                  ? 'Kabul Edildi'
                                  : 'Reddedildi'}
                              </span>
                            </span>

                            {isUserCurrentlyBanned ? (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-100 dark:bg-rose-500/20 text-rose-700 dark:text-rose-300">
                                Yasaklı
                              </span>
                            ) : (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                                Erişimi Açık
                              </span>
                            )}
                          </div>

                          <p className="text-[10px] font-mono text-slate-500 dark:text-slate-400 break-all">
                            UID: {appeal.userId}
                          </p>
                        </div>

                        <span className="text-[10px] text-slate-500 dark:text-slate-400 flex-shrink-0 inline-flex items-center gap-1">
                          <Clock className="w-3 h-3 text-teal-600 dark:text-teal-400" />
                          <span>{formatAdminDateTime(appeal.createdAt)}</span>
                        </span>
                      </div>

                      <div className="p-2.5 rounded-xl bg-sky-50/70 dark:bg-slate-800/80 border border-sky-100 dark:border-slate-700/80 space-y-1">
                        <span className="text-[10px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400 block">
                          İtiraz Gerekçesi
                        </span>
                        <p className="text-xs text-slate-700 dark:text-slate-200 whitespace-pre-wrap break-words leading-relaxed">
                          {appeal.reason}
                        </p>
                      </div>

                      {appeal.status !== 'pending' && (
                        <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/70 space-y-1 text-[11px]">
                          <div className="flex items-center justify-between gap-2 text-[10px] text-slate-500 dark:text-slate-400">
                            <span className="font-bold text-[#0c2344] dark:text-slate-200">
                              Yönetici Karar Kaydı
                            </span>
                            {appeal.decidedAt && (
                              <span>{formatAdminDateTime(appeal.decidedAt)}</span>
                            )}
                          </div>
                          <p className="text-slate-600 dark:text-slate-300 whitespace-pre-wrap break-words leading-relaxed">
                            {appeal.adminNote
                              ? appeal.adminNote
                              : appeal.status === 'accepted'
                              ? 'İtiraz kabul edildi ve kullanıcının yasağı kaldırıldı.'
                              : 'İtiraz yönetici tarafından reddedildi.'}
                          </p>
                          {appeal.decidedBy && (
                            <p className="text-[10px] font-mono text-slate-400 dark:text-slate-500 truncate">
                              Karar Veren Yönetici: {appeal.decidedBy}
                            </p>
                          )}
                        </div>
                      )}

                      {appeal.status === 'pending' && (
                        <div className="flex items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                          <button
                            type="button"
                            onClick={() => handleOpenAppealDecision(appeal, 'accepted')}
                            className="flex-1 py-2 px-3 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-full shadow-xs flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                          >
                            <CheckCircle className="w-3.5 h-3.5" />
                            <span>Kabul Et</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleOpenAppealDecision(appeal, 'rejected')}
                            className="flex-1 py-2 px-3 bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs rounded-full shadow-xs flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            <span>Reddet</span>
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Ana Yönetici Sayfası Alt Fethiye Manzara Geçişi */}
      {isMainAdminScreen && (
        <div className="mt-auto px-2.5 pb-2 flex-shrink-0">
          <div className="relative h-20 rounded-2xl overflow-hidden shadow-xs border border-white/70 dark:border-slate-800">
            <img
              src={HORIZONTAL_SCENERY_SRC}
              alt=""
              aria-hidden="true"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover object-center dark:opacity-75"
            />
          </div>
        </div>
      )}

      {/* In-App Confirmation Modal */}
      {confirmModal && confirmModal.isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 dark:bg-black/75 backdrop-blur-xs animate-in fade-in">
          <div className="bg-white dark:bg-slate-900 rounded-3xl p-5 max-w-sm w-full shadow-2xl border border-slate-100 dark:border-slate-800 space-y-4 animate-in zoom-in-95">
            <div className="flex items-center gap-3">
              <div
                className={`w-10 h-10 rounded-2xl flex items-center justify-center flex-shrink-0 ${
                  confirmModal.danger
                    ? 'bg-rose-100 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400'
                    : 'bg-emerald-100 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                }`}
              >
                {confirmModal.danger ? (
                  <AlertTriangle className="w-5 h-5" />
                ) : (
                  <CheckCircle className="w-5 h-5" />
                )}
              </div>
              <h4 className="text-sm font-black text-slate-800 dark:text-slate-100">{confirmModal.title}</h4>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {confirmModal.message}
            </p>

            <div className="flex items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                disabled={isActionLoading}
                onClick={() => setConfirmModal(null)}
                className="flex-1 py-2 text-xs font-bold text-slate-600 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-full transition-colors cursor-pointer disabled:opacity-50"
              >
                {confirmModal.cancelText || 'Vazgeç'}
              </button>
              <button
                type="button"
                disabled={isActionLoading}
                onClick={() => confirmModal.onConfirm()}
                className={`flex-1 py-2 text-xs font-bold text-white rounded-full shadow-xs transition-colors cursor-pointer flex items-center justify-center gap-1.5 disabled:opacity-60 ${
                  confirmModal.danger
                    ? 'bg-rose-600 hover:bg-rose-700'
                    : 'bg-emerald-600 hover:bg-emerald-700'
                }`}
              >
                {isActionLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{confirmModal.confirmText || 'Onayla'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Targeted Private Notification Modal (Compose + Mandatory Confirmation) */}
      {notifyTargetUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 dark:bg-black/75 backdrop-blur-xs animate-in fade-in">
          <div className="bg-white dark:bg-slate-900 rounded-3xl p-5 max-w-sm w-full shadow-2xl border border-slate-100 dark:border-slate-800 space-y-4 animate-in zoom-in-95">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-teal-50 dark:bg-teal-500/15 text-teal-600 dark:text-teal-400 flex items-center justify-center flex-shrink-0">
                  <Bell className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="text-sm font-black text-slate-800 dark:text-slate-100">
                    {notifyStep === 'compose' ? 'Özel Bildirim Gönder' : 'Gönderim Onayı'}
                  </h4>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Alıcı: <span className="font-bold text-teal-700 dark:text-teal-400">@{getDisplayUsername(notifyTargetUser.uid, notifyTargetUser.username)}</span>
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={isSendingNotification}
                onClick={closePrivateNotificationModal}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 text-lg font-bold px-1 cursor-pointer"
              >
                &times;
              </button>
            </div>

            {notifyError && (
              <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-[11px] flex items-center gap-1.5">
                <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />
                <span>{notifyError}</span>
              </div>
            )}

            {notifyStep === 'compose' ? (
              <form onSubmit={handleProceedToNotifyConfirm} className="space-y-3">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">Bildirim Başlığı</label>
                    <span className="text-[10px] text-slate-400">{notifyTitle.trim().length}/120</span>
                  </div>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    value={notifyTitle}
                    onChange={(e) => setNotifyTitle(e.target.value)}
                    placeholder="Örn: Hesap Bilgilendirmesi"
                    className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-teal-500 outline-none"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">Bildirim Mesajı</label>
                    <span className="text-[10px] text-slate-400">{notifyBody.trim().length}/1000</span>
                  </div>
                  <textarea
                    required
                    maxLength={1000}
                    rows={4}
                    value={notifyBody}
                    onChange={(e) => setNotifyBody(e.target.value)}
                    placeholder="Yalnızca bu kullanıcıya görünecek mesajınızı yazın..."
                    className="w-full p-3 text-xs bg-slate-50 dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-teal-500 outline-none resize-none"
                  />
                </div>

                <div className="flex items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={closePrivateNotificationModal}
                    className="flex-1 py-2 text-xs font-bold text-slate-600 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-full transition-colors cursor-pointer"
                  >
                    Vazgeç
                  </button>
                  <button
                    type="submit"
                    className="flex-1 py-2 text-xs font-bold text-white bg-gradient-to-r from-teal-500 to-sky-900 hover:brightness-105 rounded-full shadow-xs transition-all cursor-pointer"
                  >
                    Önizle ve Onayla
                  </button>
                </div>
              </form>
            ) : (
              <div className="space-y-3">
                <div className="p-3.5 rounded-2xl bg-amber-50/70 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 space-y-2 text-xs">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-500 dark:text-slate-400 font-semibold">Hedef Kullanıcı:</span>
                    <span className="font-bold text-slate-800 dark:text-slate-100">@{getDisplayUsername(notifyTargetUser.uid, notifyTargetUser.username)}</span>
                  </div>
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-500 dark:text-slate-400 font-semibold">Tür:</span>
                    <span className="font-bold text-amber-800 dark:text-amber-300">Kişiye Özel Bildirim</span>
                  </div>
                  <div className="pt-2 border-t border-amber-200/70 dark:border-amber-500/30 space-y-1">
                    <p className="font-bold text-slate-800 dark:text-slate-100">{notifyTitle.trim()}</p>
                    <p className="text-slate-600 dark:text-slate-300 whitespace-pre-wrap leading-relaxed text-[11px]">
                      {notifyBody.trim()}
                    </p>
                  </div>
                </div>

                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                  Onayladığınızda bu bildirim yalnızca <span className="font-bold text-slate-700 dark:text-slate-200">@{getDisplayUsername(notifyTargetUser.uid, notifyTargetUser.username)}</span> hesabının Bildirimler ekranında görünecektir.
                </p>

                <div className="flex items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    disabled={isSendingNotification}
                    onClick={() => setNotifyStep('compose')}
                    className="flex-1 py-2 text-xs font-bold text-slate-600 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-full transition-colors cursor-pointer disabled:opacity-50"
                  >
                    Düzenle
                  </button>
                  <button
                    type="button"
                    disabled={isSendingNotification}
                    onClick={handleConfirmSendPrivateNotification}
                    className="flex-1 py-2 text-xs font-bold text-white bg-gradient-to-r from-teal-500 to-sky-900 hover:brightness-105 rounded-full shadow-xs transition-all cursor-pointer flex items-center justify-center gap-1.5 disabled:opacity-60"
                  >
                    {isSendingNotification ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Send className="w-3.5 h-3.5" />
                    )}
                    <span>{isSendingNotification ? 'Gönderiliyor...' : 'Onayla ve Gönder'}</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Three-Dot User Actions Portal Menu */}
      {openUserMenu &&
        typeof document !== 'undefined' &&
        (() => {
          const targetUser = usersByUid.get(openUserMenu.uid);
          if (!targetUser) return null;

          const displayUname = getDisplayUsername(targetUser.uid, targetUser.username);
          const isSelfAdminRow = targetUser.uid === ADMIN_UID || targetUser.uid === currentUser?.uid;
          const hasAdminChat = adminChatPartnerUids.has(targetUser.uid);
          const following = isFollowing(targetUser.uid);
          const blocked = blockedUserIds.includes(targetUser.uid);

          return createPortal(
            <div
              ref={menuDropdownRef}
              role="menu"
              aria-label={`@${displayUname} işlem menüsü`}
              style={{
                position: 'fixed',
                right: `${openUserMenu.right}px`,
                ...(openUserMenu.openUpward
                  ? { bottom: `${openUserMenu.bottom}px` }
                  : { top: `${openUserMenu.top}px` }),
              }}
              className="z-[9980] w-60 rounded-2xl bg-white dark:bg-slate-900 border border-sky-100 dark:border-slate-700 shadow-xl py-1.5 text-xs animate-in fade-in zoom-in-95 duration-100 max-h-[75vh] overflow-y-auto"
            >
              <div className="px-3 py-1.5 border-b border-sky-100/80 dark:border-slate-800 mb-1">
                <p className="font-extrabold text-[11px] text-[#0c2344] dark:text-slate-100 truncate">
                  @{displayUname}
                </p>
              </div>

              {/* 1. Profili Görüntüle */}
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpenUserMenu(null);
                  setViewingProfileUser(targetUser);
                }}
                className="w-full px-3 py-2 text-left flex items-center gap-2.5 text-[#0c2344] dark:text-slate-200 hover:bg-sky-50 dark:hover:bg-slate-800 font-semibold transition-colors cursor-pointer"
              >
                <Eye className="w-3.5 h-3.5 text-sky-600 dark:text-cyan-400 flex-shrink-0" />
                <span>Profili Görüntüle</span>
              </button>

              {/* 2. Sohbet Başlat (ADMIN_UID kendi satırında gizli) */}
              {!isSelfAdminRow && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setOpenUserMenu(null);
                    void handleStartChatWithUser(targetUser);
                  }}
                  className="w-full px-3 py-2 text-left flex items-center gap-2.5 text-[#0c2344] dark:text-slate-200 hover:bg-sky-50 dark:hover:bg-slate-800 font-semibold transition-colors cursor-pointer"
                >
                  <MessageCircle className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400 flex-shrink-0" />
                  <span>Sohbet Başlat</span>
                </button>
              )}

              {/* 3. Sohbet Geçmişini Görüntüle */}
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpenUserMenu(null);
                  setChatHistoryUser(targetUser);
                }}
                className="w-full px-3 py-2 text-left flex items-center gap-2.5 text-[#0c2344] dark:text-slate-200 hover:bg-sky-50 dark:hover:bg-slate-800 font-semibold transition-colors cursor-pointer"
              >
                <MessageSquare className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 flex-shrink-0" />
                <span>Sohbet Geçmişini Görüntüle</span>
              </button>

              {/* 4. Takip Et / Takipten Çık (ADMIN_UID kendi satırında gizli) */}
              {!isSelfAdminRow && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setOpenUserMenu(null);
                    void handleToggleFollowUser(targetUser);
                  }}
                  className="w-full px-3 py-2 text-left flex items-center gap-2.5 text-[#0c2344] dark:text-slate-200 hover:bg-sky-50 dark:hover:bg-slate-800 font-semibold transition-colors cursor-pointer"
                >
                  {following ? (
                    <>
                      <UserMinus className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 flex-shrink-0" />
                      <span>Takipten Çık</span>
                    </>
                  ) : (
                    <>
                      <UserPlus className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
                      <span>Takip Et</span>
                    </>
                  )}
                </button>
              )}

              {/* 5. Engelle / Engeli Kaldır (ADMIN_UID satırında ve yöneticiyle sohbeti olan kullanıcılarda gizli) */}
              {!isSelfAdminRow && !hasAdminChat && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setOpenUserMenu(null);
                    void handleToggleBlockUser(targetUser);
                  }}
                  className={`w-full px-3 py-2 text-left flex items-center gap-2.5 font-semibold transition-colors cursor-pointer ${
                    blocked
                      ? 'text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-500/10'
                      : 'text-rose-600 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-500/10'
                  }`}
                >
                  {blocked ? (
                    <>
                      <CheckCircle className="w-3.5 h-3.5 flex-shrink-0" />
                      <span>Engeli Kaldır</span>
                    </>
                  ) : (
                    <>
                      <ShieldOff className="w-3.5 h-3.5 flex-shrink-0" />
                      <span>Engelle</span>
                    </>
                  )}
                </button>
              )}

              {/* 6. Bildirim Gönder (ADMIN_UID kendi satırında gizli) */}
              {!isSelfAdminRow && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setOpenUserMenu(null);
                    openPrivateNotificationModal(targetUser);
                  }}
                  className="w-full px-3 py-2 text-left flex items-center gap-2.5 text-[#0c2344] dark:text-slate-200 hover:bg-sky-50 dark:hover:bg-slate-800 font-semibold transition-colors cursor-pointer"
                >
                  <Bell className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400 flex-shrink-0" />
                  <span>Bildirim Gönder</span>
                </button>
              )}

              {/* 7. Yasakla / Yasağı Kaldır (ADMIN_UID kendi satırında gizli) */}
              {!isSelfAdminRow && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setOpenUserMenu(null);
                    if (targetUser.isBanned) {
                      handleUnbanUser(targetUser.uid, displayUname);
                    } else {
                      handleBanUser(targetUser.uid, displayUname);
                    }
                  }}
                  className={`w-full px-3 py-2 text-left flex items-center gap-2.5 font-semibold transition-colors cursor-pointer ${
                    targetUser.isBanned
                      ? 'text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-500/10'
                      : 'text-rose-600 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-500/10'
                  }`}
                >
                  {targetUser.isBanned ? (
                    <>
                      <CheckCircle className="w-3.5 h-3.5 flex-shrink-0" />
                      <span>Yasağı Kaldır</span>
                    </>
                  ) : (
                    <>
                      <Ban className="w-3.5 h-3.5 flex-shrink-0" />
                      <span>Yasakla</span>
                    </>
                  )}
                </button>
              )}

              <div className="my-1 border-t border-sky-100/80 dark:border-slate-800" />

              {/* 8. Kullanıcı İşlem Geçmişi */}
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpenUserMenu(null);
                  setActivityHistoryUser(targetUser);
                }}
                className="w-full px-3 py-2 text-left flex items-center gap-2.5 text-[#0c2344] dark:text-slate-200 hover:bg-sky-50 dark:hover:bg-slate-800 font-semibold transition-colors cursor-pointer"
              >
                <History className="w-3.5 h-3.5 text-sky-600 dark:text-cyan-400 flex-shrink-0" />
                <span>Kullanıcı İşlem Geçmişi</span>
              </button>
            </div>,
            document.body
          );
        })()}

      {/* Public Profile Modal */}
      <PublicProfileModal
        user={viewingProfileUser}
        onClose={() => setViewingProfileUser(null)}
        onStartChat={
          onStartChat
            ? (target) => {
                void handleStartChatWithUser(target);
              }
            : undefined
        }
        currentUserId={currentUser?.uid}
      />

      {/* Read-Only User Chat History Modal */}
      <AdminUserChatHistoryModal
        user={chatHistoryUser}
        usersByUid={usersByUid}
        onClose={() => setChatHistoryUser(null)}
      />

      {/* Ban Appeal Decision Modal */}
      {appealDecisionModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 dark:bg-black/75 backdrop-blur-xs animate-in fade-in">
          <form
            onSubmit={handleConfirmAppealDecision}
            className="bg-white dark:bg-slate-900 rounded-3xl p-5 max-w-sm w-full shadow-2xl border border-slate-100 dark:border-slate-800 space-y-3.5 animate-in zoom-in-95"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div
                  className={`w-10 h-10 rounded-2xl flex items-center justify-center flex-shrink-0 ${
                    appealDecisionModal.decision === 'accepted'
                      ? 'bg-emerald-100 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                      : 'bg-rose-100 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {appealDecisionModal.decision === 'accepted' ? (
                    <CheckCircle className="w-5 h-5" />
                  ) : (
                    <XCircle className="w-5 h-5" />
                  )}
                </div>
                <div>
                  <h4 className="text-sm font-black text-slate-800 dark:text-slate-100">
                    {appealDecisionModal.decision === 'accepted'
                      ? 'İtirazı Kabul Et'
                      : 'İtirazı Reddet'}
                  </h4>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Kullanıcı:{' '}
                    <span className="font-bold text-[#0c2344] dark:text-slate-200">
                      @
                      {getDisplayUsername(
                        appealDecisionModal.appeal.userId,
                        appealDecisionModal.appeal.username,
                        appealDecisionModal.appeal.username
                      )}
                    </span>
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={isResolvingAppeal}
                onClick={() => {
                  setAppealDecisionModal(null);
                  setAppealDecisionError(null);
                }}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 text-lg font-bold px-1 cursor-pointer"
              >
                &times;
              </button>
            </div>

            <div className="p-2.5 rounded-2xl bg-sky-50/70 dark:bg-slate-800 border border-sky-100 dark:border-slate-700 text-[11px] text-slate-600 dark:text-slate-300 max-h-28 overflow-y-auto whitespace-pre-wrap break-words">
              {appealDecisionModal.appeal.reason}
            </div>

            <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
              {appealDecisionModal.decision === 'accepted'
                ? 'Onayladığınızda itiraz kabul edilecek, kullanıcının hesap yasağı kaldırılacak ve kararınız kalıcı olarak kaydedilecektir.'
                : 'Onayladığınızda itiraz reddedilecek, kullanıcının yasağı devam edecek ve kararınız kalıcı olarak kaydedilecektir. Tek seferlik itiraz hakkı kullanıldığı için kullanıcı tekrar itiraz gönderemeyecektir.'}
            </p>

            {appealDecisionError && (
              <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-[11px] flex items-center gap-1.5">
                <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />
                <span>{appealDecisionError}</span>
              </div>
            )}

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Yönetici Açıklaması (İsteğe bağlı)
                </label>
                <span className="text-[10px] text-slate-400 font-mono">
                  {appealAdminNote.trim().length}/{MAX_ADMIN_APPEAL_NOTE_LENGTH}
                </span>
              </div>
              <textarea
                rows={3}
                maxLength={MAX_ADMIN_APPEAL_NOTE_LENGTH}
                value={appealAdminNote}
                onChange={(e) => {
                  setAppealAdminNote(e.target.value);
                  if (appealDecisionError) setAppealDecisionError(null);
                }}
                placeholder={
                  appealDecisionModal.decision === 'accepted'
                    ? 'Örn: İnceleme sonucu yasağınız kaldırılmıştır...'
                    : 'Örn: Topluluk kuralları ihlali nedeniyle yasağınız devam etmektedir...'
                }
                className="w-full p-3 text-xs bg-slate-50 dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-teal-500 outline-none resize-none"
              />
            </div>

            <div className="flex items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                disabled={isResolvingAppeal}
                onClick={() => {
                  setAppealDecisionModal(null);
                  setAppealDecisionError(null);
                }}
                className="flex-1 py-2 text-xs font-bold text-slate-600 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-full transition-colors cursor-pointer disabled:opacity-50"
              >
                Vazgeç
              </button>
              <button
                type="submit"
                disabled={isResolvingAppeal}
                className={`flex-1 py-2 text-xs font-bold text-white rounded-full shadow-xs transition-colors cursor-pointer flex items-center justify-center gap-1.5 disabled:opacity-60 ${
                  appealDecisionModal.decision === 'accepted'
                    ? 'bg-emerald-600 hover:bg-emerald-700'
                    : 'bg-rose-600 hover:bg-rose-700'
                }`}
              >
                {isResolvingAppeal && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>
                  {appealDecisionModal.decision === 'accepted'
                    ? 'Kabul Et ve Aç'
                    : 'Kararı Kaydet'}
                </span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Read-Only User Activity History Modal */}
      <AdminUserActivityHistoryModal
        user={activityHistoryUser}
        usersByUid={usersByUid}
        onClose={() => setActivityHistoryUser(null)}
      />
    </div>
  );
};
