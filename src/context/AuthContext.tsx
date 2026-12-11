import React, { createContext, useContext, useEffect, useState, useRef, useCallback } from 'react';
import {
  User,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut as fbSignOut,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  EmailAuthProvider,
  reauthenticateWithCredential,
  updatePassword,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  query,
  runTransaction,
  setDoc,
  updateDoc,
  deleteDoc,
  where,
  writeBatch,
  increment,
  deleteField,
  onSnapshot,
  orderBy,
} from 'firebase/firestore';
import {
  auth,
  db,
  ADMIN_UID,
  isProtectedAccountUid,
  handleFirestoreError,
  OperationType,
} from '../firebase';
import {
  UserProfile,
  UserPrivate,
  BlockedUserMetaItem,
  FethiyeDistrict,
  Follow,
  Chat,
  UserStats,
  AnnouncementItem,
  NotificationItem,
  AccountDeletionReason,
  ACCOUNT_DELETION_REASONS,
  CURRENT_TERMS_VERSION,
  hasAcceptedCurrentTerms,
  isForbiddenUsername,
  isUserOnline,
} from '../types';
import {
  clearSecureCredentials,
  updateStoredPasswordIfRemembered,
} from '../utils/secureCredentials';
import {
  claimUniqueAnonymousAlias,
  getParticipantChatAnonIdentity,
  isPartnerAnonymousToViewer,
  isValidAnonymousAlias,
} from '../utils/anonymousIdentity';
import {
  deleteAllUserFcmTokens,
  unregisterPushTokenOnLogout,
} from '../utils/pushNotifications';
import {
  clearPostRegistrationPhotoPromptPending,
  deleteUserProfilePhotosFolder,
  hasPendingPostRegistrationPhotoPrompt,
  hasUserCustomProfilePhoto,
  isCustomPhotoUrlOrData,
  markPostRegistrationPhotoPromptPending,
} from '../utils/profilePhotoStorage';

interface PendingDeletionInfo {
  reason?: string;
  startedAt?: string;
}

interface AuthContextType {
  currentUser: User | null;
  profile: UserProfile | null;
  privateData: UserPrivate | null;
  userStats: UserStats | null;
  isAdmin: boolean;
  isLoading: boolean;
  isPrivateDataLoaded: boolean;
  isEmailVerified: boolean;
  needsProfileSetup: boolean;
  isDeletionPending: boolean;
  hasLocalDeletionHint: boolean;
  pendingDeletionInfo: PendingDeletionInfo | null;
  deletionSuccessMessage: string | null;
  clearDeletionSuccessMessage: () => void;
  blockedUserIds: string[];
  hiddenChatIds: string[];
  lastReadTimes: Record<string, string>;
  showReadReceipts: boolean;
  followingSet: Set<string>;
  isFollowing: (targetUid: string) => boolean;
  followUser: (targetUid: string) => Promise<void>;
  unfollowUser: (targetUid: string) => Promise<void>;
  refreshFollowing: (userId?: string) => Promise<void>;
  refreshUserStats: (userId?: string) => Promise<void>;
  toggleFollowersVisibility: (show: boolean) => Promise<void>;
  getFollowingProfiles: () => Promise<UserProfile[]>;
  getBlockedProfiles: () => Promise<
    (UserProfile & { isAnonymousBlocked?: boolean; anonAlias?: string })[]
  >;
  markChatAsRead: (chatId: string) => Promise<void>;
  hideChat: (chatId: string) => Promise<void>;
  unhideChat: (chatId: string) => Promise<void>;
  registerWithEmail: (
    email: string,
    pass: string,
    username: string,
    displayName: string,
    avatarColor: string,
    avatarIcon: string,
    bio: string,
    district?: FethiyeDistrict,
    acceptedTerms?: boolean,
    isAdultConfirmed?: boolean
  ) => Promise<void>;
  loginWithEmail: (email: string, pass: string) => Promise<void>;
  sendVerificationEmail: () => Promise<void>;
  reloadUserVerification: () => Promise<boolean>;
  completeProfileSetup: (
    username: string,
    displayName: string,
    avatarColor: string,
    avatarIcon: string,
    bio: string,
    district?: FethiyeDistrict,
    acceptedTerms?: boolean,
    isAdultConfirmed?: boolean
  ) => Promise<void>;
  updateUserProfile: (data: Partial<UserProfile>) => Promise<void>;
  toggleGhostMode: (enabled: boolean) => Promise<void>;
  toggleShowInDiscover: (enabled: boolean) => Promise<void>;
  toggleShowReadReceipts: (enabled: boolean) => Promise<void>;
  blockUser: (
    targetUid: string,
    context?: {
      chatId?: string;
      isAnonymous?: boolean;
      anonAlias?: string;
      anonAvatarColor?: string;
      anonAvatarIcon?: string;
    }
  ) => Promise<void>;
  unblockUser: (targetUid: string) => Promise<void>;
  checkUsernameAvailable: (username: string) => Promise<boolean>;
  hasPasswordProvider: boolean;
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  isAccountFrozen: boolean;
  freezeAccount: () => Promise<void>;
  reactivateAccount: () => Promise<void>;
  deleteAccount: (
    password: string,
    reason: AccountDeletionReason,
    details?: string
  ) => Promise<void>;
  resumeAccountDeletion: (password: string) => Promise<void>;
  deleteOrphanAuthAccount: (password: string) => Promise<void>;
  announcementsList: AnnouncementItem[];
  readAnnouncementIds: string[];
  privateNotifications: NotificationItem[];
  isNotificationsLoading: boolean;
  hasUnreadNotifications: boolean;
  markAnnouncementAsRead: (announcementId: string) => Promise<void>;
  markNotificationAsRead: (notificationId: string) => Promise<void>;
  markAllNotificationsAsRead: () => Promise<void>;
  ensureAnonymousIdentity: () => Promise<{
    anonymousAlias: string;
    anonymousAvatarColor: string;
    anonymousAvatarIcon: string;
  } | null>;
  hasAcceptedTerms: boolean;
  acceptCurrentTerms: () => Promise<void>;
  shouldShowPostRegistrationPhotoPrompt: boolean;
  dismissPostRegistrationPhotoPrompt: () => void;
  refreshProfile: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const getLocalCache = (uid: string) => {
  try {
    const rawHidden = localStorage.getItem(`fethiye_hidden_${uid}`);
    const rawTimes = localStorage.getItem(`fethiye_last_reads_${uid}`);
    return {
      hiddenChatIds: rawHidden ? (JSON.parse(rawHidden) as string[]) : [],
      lastReadTimes: rawTimes ? (JSON.parse(rawTimes) as Record<string, string>) : {},
    };
  } catch {
    return { hiddenChatIds: [], lastReadTimes: {} };
  }
};

const saveLocalCache = (uid: string, hidden: string[], times: Record<string, string>) => {
  try {
    localStorage.setItem(`fethiye_hidden_${uid}`, JSON.stringify(hidden));
    localStorage.setItem(`fethiye_last_reads_${uid}`, JSON.stringify(times));
  } catch {
    // ignore storage quota / access issues
  }
};

const DELETION_PENDING_KEY_PREFIX = 'fethiye_deletion_pending_';

const readLocalDeletionHint = (uid: string): boolean => {
  try {
    return localStorage.getItem(`${DELETION_PENDING_KEY_PREFIX}${uid}`) === '1';
  } catch {
    return false;
  }
};

const writeLocalDeletionHint = (uid: string, active: boolean) => {
  try {
    if (active) {
      localStorage.setItem(`${DELETION_PENDING_KEY_PREFIX}${uid}`, '1');
    } else {
      localStorage.removeItem(`${DELETION_PENDING_KEY_PREFIX}${uid}`);
    }
  } catch {
    // ignore storage quota / access issues
  }
};

const sha256Hex = async (input: string): Promise<string> => {
  const bytes = new TextEncoder().encode(input);
  const hashBuffer = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
};

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [privateData, setPrivateData] = useState<UserPrivate | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isPrivateDataLoaded, setIsPrivateDataLoaded] = useState(false);
  const [needsProfileSetup, setNeedsProfileSetup] = useState(false);
  const [isDeletionPending, setIsDeletionPending] = useState(false);
  const [isDeletionRunning, setIsDeletionRunning] = useState(false);
  const [hasLocalDeletionHint, setHasLocalDeletionHint] = useState(false);
  const [pendingDeletionInfo, setPendingDeletionInfo] = useState<PendingDeletionInfo | null>(null);
  const [deletionSuccessMessage, setDeletionSuccessMessage] = useState<string | null>(null);
  const [followingSet, setFollowingSet] = useState<Set<string>>(new Set());
  const [userStats, setUserStats] = useState<UserStats | null>(null);
  const [announcementsList, setAnnouncementsList] = useState<AnnouncementItem[]>([]);
  const [readAnnouncementIds, setReadAnnouncementIds] = useState<string[]>([]);
  const [privateNotifications, setPrivateNotifications] = useState<NotificationItem[]>([]);
  const [isNotificationsLoading, setIsNotificationsLoading] = useState(false);
  const [pendingPhotoPromptUid, setPendingPhotoPromptUid] = useState<string | null>(null);
  const isRegisteringRef = useRef(false);

  // Fetch or refresh profile
  const fetchUserData = async (user: User) => {
    try {
      const userDocRef = doc(db, 'users', user.uid);
      const privDocRef = doc(db, 'user_private', user.uid);
      const [userSnap, privSnap] = await Promise.all([
        getDoc(userDocRef),
        getDocFromServer(privDocRef).catch(() => getDoc(privDocRef)),
      ]);

      // Secure admin check: Must match fixed ADMIN_UID AND email must be verified
      const checkAdmin = Boolean(user.uid === ADMIN_UID && user.emailVerified === true);
      setIsAdmin(checkAdmin);

      let currentProfileData: UserProfile | null = null;
      const cached = getLocalCache(user.uid);

      if (userSnap.exists()) {
        let uData = userSnap.data() as UserProfile;

        // Tek seferlik atomik yönetici kullanıcı adı geçişi (admin -> YÖNETİCİ)
        // Yalnızca doğrulanmış sabit ADMIN_UID oturumunda ve henüz tamamlanmamışsa çalışır.
        if (checkAdmin) {
          let alreadyVerifiedLocal = false;
          try {
            alreadyVerifiedLocal = localStorage.getItem('fethiye_admin_username_migrated_v1') === '1';
          } catch {
            alreadyVerifiedLocal = false;
          }

          if (
            uData.username !== 'YÖNETİCİ' ||
            uData.displayName !== '@YÖNETİCİ' ||
            !alreadyVerifiedLocal
          ) {
            try {
              const oldUnRef = doc(db, 'usernames', 'admin');
              const newUnRef = doc(db, 'usernames', 'yönetici');

              await runTransaction(db, async (tx) => {
                const [tUserSnap, tOldUnSnap, tNewUnSnap] = await Promise.all([
                  tx.get(userDocRef),
                  tx.get(oldUnRef),
                  tx.get(newUnRef),
                ]);

                if (!tUserSnap.exists()) return;

                try {
                  if (!localStorage.getItem('fethiye_admin_username_migration_backup_v1')) {
                    localStorage.setItem(
                      'fethiye_admin_username_migration_backup_v1',
                      JSON.stringify({
                        backedUpAt: new Date().toISOString(),
                        userDoc: tUserSnap.data(),
                        legacyUsernameDoc: tOldUnSnap.exists() ? tOldUnSnap.data() : null,
                      })
                    );
                  }
                } catch {
                  // ignore localStorage quota errors
                }

                if (tNewUnSnap.exists() && tNewUnSnap.data()?.uid !== ADMIN_UID) {
                  throw new Error('usernames/yönetici başka bir UID tarafından tutuluyor.');
                }

                const tUserData = tUserSnap.data() as UserProfile;
                const preservedCreatedAt =
                  (tOldUnSnap.exists() &&
                  typeof tOldUnSnap.data()?.createdAt === 'string' &&
                  tOldUnSnap.data().createdAt
                    ? (tOldUnSnap.data().createdAt as string)
                    : undefined) ||
                  tUserData.createdAt ||
                  new Date().toISOString();

                if (!tNewUnSnap.exists()) {
                  tx.set(newUnRef, {
                    uid: ADMIN_UID,
                    username: 'YÖNETİCİ',
                    createdAt: preservedCreatedAt,
                  });
                }

                if (tUserData.username !== 'YÖNETİCİ' || tUserData.displayName !== '@YÖNETİCİ') {
                  tx.update(userDocRef, {
                    username: 'YÖNETİCİ',
                    displayName: '@YÖNETİCİ',
                  });
                }

                if (tOldUnSnap.exists() && tOldUnSnap.data()?.uid === ADMIN_UID) {
                  tx.delete(oldUnRef);
                }
              });

              const [vUserSnap, vNewUnSnap, vOldUnSnap] = await Promise.all([
                getDoc(userDocRef),
                getDoc(newUnRef),
                getDoc(oldUnRef),
              ]);

              if (vUserSnap.exists()) {
                uData = vUserSnap.data() as UserProfile;
              }
              if (
                vUserSnap.exists() &&
                uData.username === 'YÖNETİCİ' &&
                uData.displayName === '@YÖNETİCİ' &&
                vNewUnSnap.exists() &&
                vNewUnSnap.data()?.uid === ADMIN_UID &&
                !vOldUnSnap.exists()
              ) {
                try {
                  localStorage.setItem('fethiye_admin_username_migrated_v1', '1');
                } catch {
                  // ignore
                }
              }
            } catch (adminMigErr) {
              console.warn('Admin username atomic migration warning:', adminMigErr);
            }
          }
        }

        currentProfileData = uData;
        setProfile(uData);
        setNeedsProfileSetup(false);
        setIsDeletionPending(false);
        setPendingDeletionInfo(null);
        setHasLocalDeletionHint(false);
        writeLocalDeletionHint(user.uid, false);
        if (hasPendingPostRegistrationPhotoPrompt(user.uid)) {
          if (hasUserCustomProfilePhoto(uData)) {
            clearPostRegistrationPhotoPromptPending(user.uid);
            setPendingPhotoPromptUid(null);
          } else {
            setPendingPhotoPromptUid(user.uid);
          }
        } else {
          setPendingPhotoPromptUid(null);
        }

        // Update lastSeen if not in ghost mode
        if (!uData.isGhostMode) {
          try {
            await updateDoc(userDocRef, {
              lastSeen: new Date().toISOString(),
            });
          } catch {
            // Ignore lastSeen write error
          }
        }

        // Fetch private data (blocked users, hidden chats, last read times)
        try {
          if (privSnap.exists()) {
            const rawPriv = privSnap.data() as UserPrivate;
            const serverHidden = Array.isArray(rawPriv.hiddenChatIds) ? rawPriv.hiddenChatIds : [];
            const serverTimes =
              typeof rawPriv.lastReadTimes === 'object' && rawPriv.lastReadTimes !== null
                ? rawPriv.lastReadTimes
                : {};
            const serverBlocked = Array.isArray(rawPriv.blockedUserIds)
              ? rawPriv.blockedUserIds
              : [];

            // Merge local cache with server to prevent any race condition
            const mergedHidden = Array.from(new Set([...cached.hiddenChatIds, ...serverHidden]));
            const mergedTimes = { ...cached.lastReadTimes, ...serverTimes };

            let anonMeta: {
              anonymousAlias?: string;
              anonymousAvatarColor?: string;
              anonymousAvatarIcon?: string;
            } = {};

            if (
              user.uid !== ADMIN_UID &&
              rawPriv.deletionInProgress !== true &&
              !isValidAnonymousAlias(rawPriv.anonymousAlias)
            ) {
              try {
                const claimed = await claimUniqueAnonymousAlias(user.uid);
                anonMeta = {
                  anonymousAlias: claimed.anonymousAlias,
                  anonymousAvatarColor: claimed.anonymousAvatarColor,
                  anonymousAvatarIcon: claimed.anonymousAvatarIcon,
                };
              } catch (anonErr) {
                console.warn('Anonim takma ad atama uyarısı:', anonErr);
              }
            }

            const finalPriv: UserPrivate = {
              ...rawPriv,
              ...anonMeta,
              hiddenChatIds: mergedHidden,
              blockedUserIds: serverBlocked,
              lastReadTimes: mergedTimes,
              showReadReceipts: rawPriv.showReadReceipts ?? true,
            };

            setPrivateData(finalPriv);
            saveLocalCache(user.uid, mergedHidden, mergedTimes);
          } else {
            const defaultPriv: UserPrivate = {
              uid: user.uid,
              email: user.email || '',
              blockedUserIds: [],
              hiddenChatIds: cached.hiddenChatIds,
              lastReadTimes: cached.lastReadTimes,
              showReadReceipts: true,
              updatedAt: new Date().toISOString(),
            };
            if (user.uid !== ADMIN_UID) {
              try {
                const claimed = await claimUniqueAnonymousAlias(user.uid, {
                  seedPrivateData: defaultPriv,
                });
                setPrivateData({
                  ...defaultPriv,
                  anonymousAlias: claimed.anonymousAlias,
                  anonymousAvatarColor: claimed.anonymousAvatarColor,
                  anonymousAvatarIcon: claimed.anonymousAvatarIcon,
                });
              } catch (anonErr) {
                console.warn('Varsayılan anonim takma ad oluşturma uyarısı:', anonErr);
                await setDoc(privDocRef, defaultPriv);
                setPrivateData(defaultPriv);
              }
            } else {
              await setDoc(privDocRef, defaultPriv);
              setPrivateData(defaultPriv);
            }
          }
          setIsPrivateDataLoaded(true);
        } catch (err) {
          console.warn('Could not read user_private:', err);
          setIsPrivateDataLoaded(true);
        }

        // Fetch private following records for current user
        try {
          await refreshFollowing(user.uid);
        } catch (fErr) {
          console.warn('Could not read following records:', fErr);
        }

        // Fetch user stats (followers count and visibility preference)
        try {
          const statsRef = doc(db, 'user_stats', user.uid);
          const statsSnap = await getDoc(statsRef);
          if (statsSnap.exists()) {
            setUserStats(statsSnap.data() as UserStats);
          } else {
            // Initialize stats: Eski /users/{uid} belgesinde followersCount varsa kayıpsız miras al, yoksa 0
            const legacyCount =
              currentProfileData &&
              typeof currentProfileData.followersCount === 'number' &&
              Number.isInteger(currentProfileData.followersCount) &&
              currentProfileData.followersCount >= 0
                ? currentProfileData.followersCount
                : 0;

            const nowIso = new Date().toISOString();
            const initialStats: UserStats = {
              userId: user.uid,
              followersCount: legacyCount,
              showFollowersCount: true,
              updatedAt: nowIso,
            };
            try {
              await setDoc(statsRef, initialStats);
              setUserStats(initialStats);
            } catch {
              const retrySnap = await getDoc(statsRef);
              if (retrySnap.exists()) {
                setUserStats(retrySnap.data() as UserStats);
              }
            }
          }

          // Güvenli Geçiş & Gizlilik Koruması:
          // Eğer /users/{uid} belgesinde eski followersCount duruyorsa, üçüncü şahısların
          // gizli takipçi sayısını doğrudan /users üzerinden okumasını kalıcı olarak engellemek için
          // deleteField() ile kaldır ve yerel profil durumundan temizle:
          if (currentProfileData && currentProfileData.followersCount !== undefined) {
            try {
              await updateDoc(userDocRef, {
                followersCount: deleteField(),
              });
              setProfile((prev) => {
                if (!prev) return null;
                const copy = { ...prev };
                delete copy.followersCount;
                return copy;
              });
            } catch (delErr) {
              console.warn('Could not clean legacy followersCount from users doc:', delErr);
            }
          }
        } catch (stErr) {
          console.warn('Could not read user_stats:', stErr);
        }
      } else {
        // users/{uid} yok: YALNIZCA sunucu user_private/{uid}.deletionInProgress === true ise
        // kurtarma moduna gir; belge yoksa asla varsayılan user_private oluşturma.
        setProfile(null);
        setUserStats(null);
        setFollowingSet(new Set());

        if (privSnap.exists()) {
          const rawPriv = privSnap.data() as UserPrivate;
          setPrivateData(rawPriv);
          setIsPrivateDataLoaded(true);

          if (rawPriv.deletionInProgress === true && !isProtectedAccountUid(user.uid)) {
            setIsDeletionPending(true);
            setNeedsProfileSetup(false);
            setHasLocalDeletionHint(false);
            setPendingDeletionInfo({
              reason: rawPriv.deletionReason,
              startedAt: rawPriv.deletionStartedAt,
            });
          } else {
            setIsDeletionPending(false);
            setNeedsProfileSetup(true);
            setPendingDeletionInfo(null);
            setHasLocalDeletionHint(readLocalDeletionHint(user.uid));
          }
        } else {
          setPrivateData(null);
          setIsPrivateDataLoaded(true);
          setIsDeletionPending(false);
          setNeedsProfileSetup(true);
          setPendingDeletionInfo(null);
          setHasLocalDeletionHint(readLocalDeletionHint(user.uid));
        }
      }
    } catch (error) {
      console.error('Error fetching user profile:', error);
    }
  };

  const ensureFreshVerifiedToken = async (user: User) => {
    try {
      if (!user.emailVerified) {
        await user.reload();
      }
      const latest = auth.currentUser || user;
      if (latest.emailVerified) {
        const tokenRes = await latest.getIdTokenResult();
        if (!tokenRes.claims.email_verified) {
          await latest.getIdToken(true);
          await latest.getIdTokenResult();
        }
      }
    } catch (err) {
      console.warn('Token yenileme kontrolü uyarısı:', err);
    }
  };

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (user && !isRegisteringRef.current) {
        await ensureFreshVerifiedToken(user);
      }
      const activeUser = user ? (auth.currentUser || user) : null;
      setCurrentUser(
        activeUser
          ? Object.assign(Object.create(Object.getPrototypeOf(activeUser)), activeUser)
          : null
      );
      if (activeUser) {
        setDeletionSuccessMessage(null);
        // Synchronously restore local cache into privateData on frame 0
        // so hidden chats never flash on app open / refresh
        const cached = getLocalCache(activeUser.uid);
        setPrivateData({
          uid: activeUser.uid,
          email: activeUser.email || '',
          blockedUserIds: [],
          hiddenChatIds: cached.hiddenChatIds,
          lastReadTimes: cached.lastReadTimes,
          updatedAt: '',
        });

        // Prevent race condition if registerWithEmail is actively creating profile documents
        if (!isRegisteringRef.current) {
          await fetchUserData(activeUser);
        }
      } else {
        setProfile(null);
        setPrivateData(null);
        setUserStats(null);
        setIsPrivateDataLoaded(false);
        setIsAdmin(false);
        setNeedsProfileSetup(false);
        setIsDeletionPending(false);
        setHasLocalDeletionHint(false);
        setPendingDeletionInfo(null);
        setPendingPhotoPromptUid(null);
      }
      setIsLoading(false);
    });

    return () => unsubscribe();
  }, []);

  // Gerçek zamanlı çevrimiçi (presence) sinyali ve bağlantı takibi
  useEffect(() => {
    if (!currentUser || !profile || profile.isGhostMode || privateData?.isFrozen || isDeletionPending || isDeletionRunning) return;

    const userDocRef = doc(db, 'users', currentUser.uid);

    const updatePresence = async (isLeaving = false) => {
      try {
        await updateDoc(userDocRef, {
          lastSeen: isLeaving ? new Date(0).toISOString() : new Date().toISOString(),
        });
      } catch {
        // Arka plan durum güncelleme hatalarını sessizce yoksay
      }
    };

    // İlk aktif sinyali
    updatePresence(false);

    // Uygulama açık ve odaktayken her 50 saniyede bir sinyali tazele
    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') {
        updatePresence(false);
      }
    }, 50000);

    // Sekmeye/uygulamaya dönüldüğünde hemen güncelle
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        updatePresence(false);
      }
    };

    const handleFocus = () => {
      updatePresence(false);
    };

    // Sayfa kapandığında veya arka plana atıldığında anında çevrimdışı işaretle
    const handlePageHide = () => {
      updatePresence(true);
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('focus', handleFocus);
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('beforeunload', handlePageHide);

    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('beforeunload', handlePageHide);
    };
  }, [currentUser?.uid, profile?.isGhostMode, privateData?.isFrozen, isDeletionPending, isDeletionRunning]);

  const hasAcceptedTerms = hasAcceptedCurrentTerms(privateData);

  // Genel duyurular, kullanıcıya ait duyuru okuma kayıtları ve özel bildirim dinleyicileri
  useEffect(() => {
    if (
      !currentUser ||
      !currentUser.emailVerified ||
      !profile ||
      needsProfileSetup ||
      isDeletionPending ||
      isDeletionRunning ||
      profile.isBanned ||
      privateData?.isFrozen ||
      !hasAcceptedTerms
    ) {
      setAnnouncementsList([]);
      setReadAnnouncementIds([]);
      setPrivateNotifications([]);
      setIsNotificationsLoading(false);
      return;
    }

    const uid = currentUser.uid;
    setIsNotificationsLoading(true);
    let annReady = false;
    let readsReady = false;
    let notifsReady = false;

    const checkAllReady = () => {
      if (annReady && readsReady && notifsReady) {
        setIsNotificationsLoading(false);
      }
    };

    const annQuery = query(collection(db, 'announcements'), orderBy('createdAt', 'desc'));
    const unsubAnn = onSnapshot(
      annQuery,
      (snap) => {
        const list: AnnouncementItem[] = [];
        snap.forEach((d) => {
          list.push({ id: d.id, ...d.data() } as AnnouncementItem);
        });
        setAnnouncementsList(list);
        annReady = true;
        checkAllReady();
      },
      (err) => {
        console.warn('Announcements listener warning:', err);
        annReady = true;
        checkAllReady();
      }
    );

    const readsQuery = query(
      collection(db, 'user_private', uid, 'announcementReads'),
      where('userId', '==', uid)
    );
    const unsubReads = onSnapshot(
      readsQuery,
      (snap) => {
        const ids: string[] = [];
        snap.forEach((d) => {
          ids.push(d.id);
        });
        setReadAnnouncementIds(ids);
        readsReady = true;
        checkAllReady();
      },
      (err) => {
        console.warn('AnnouncementReads listener warning:', err);
        readsReady = true;
        checkAllReady();
      }
    );

    const notifQuery = query(
      collection(db, 'notifications'),
      where('recipientUid', '==', uid)
    );
    const unsubNotifs = onSnapshot(
      notifQuery,
      (snap) => {
        const list: NotificationItem[] = [];
        snap.forEach((d) => {
          const item = { id: d.id, ...d.data() } as NotificationItem;
          if (item.isDismissed !== true) {
            list.push(item);
          }
        });
        list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        setPrivateNotifications(list);
        notifsReady = true;
        checkAllReady();
      },
      (err) => {
        console.warn('Private notifications listener warning:', err);
        notifsReady = true;
        checkAllReady();
      }
    );

    return () => {
      unsubAnn();
      unsubReads();
      unsubNotifs();
    };
  }, [currentUser?.uid, currentUser?.emailVerified, profile?.uid, profile?.isBanned, needsProfileSetup, isDeletionPending, isDeletionRunning, privateData?.isFrozen, hasAcceptedTerms]);

  const checkUsernameAvailable = async (rawUsername: string): Promise<boolean> => {
    const clean = rawUsername.trim().toLowerCase();
    if (!clean || clean.length < 3 || clean.length > 25) return false;
    // Disallowed chars
    if (!/^[a-z0-9_]+$/.test(clean)) return false;

    // Yasaklı sistem ve yetkili kelimeleri kontrolü
    if (isForbiddenUsername(clean).forbidden) {
      return false;
    }

    try {
      const uRef = doc(db, 'usernames', clean);
      const snap = await getDoc(uRef);
      // If doc exists and does NOT belong to current user, it is taken
      if (snap.exists()) {
        const data = snap.data();
        if (data?.uid && data.uid !== currentUser?.uid) {
          return false; // genuinely taken
        }
      }
      return true; // Not taken!
    } catch (e) {
      console.warn('Username availability check warning:', e);
      // In case of transient network or pre-auth check, do not falsely report as taken
      return true;
    }
  };

  const registerWithEmail = async (
    email: string,
    pass: string,
    rawUsername: string,
    displayName: string,
    avatarColor: string,
    avatarIcon: string,
    bio: string,
    district?: FethiyeDistrict,
    acceptedTerms = false,
    isAdultConfirmed = false
  ) => {
    isRegisteringRef.current = true;
    let createdUser: User | null = null;
    let claimedUsername = '';

    try {
      if (!isAdultConfirmed) {
        throw new Error(
          'Kayıt olmak için 18 yaşında veya daha büyük olduğunuzu onaylamalısınız.'
        );
      }

      if (!acceptedTerms) {
        throw new Error(
          "Kayıt olmak için Kullanım Şartları'nı ve Topluluk Kuralları'nı okuyup kabul etmelisiniz."
        );
      }

      const cleanUsername = rawUsername.trim().toLowerCase();
      if (!cleanUsername || cleanUsername.length < 3) {
        throw new Error('Kullanıcı adı en az 3 karakter olmalıdır.');
      }
      if (!/^[a-z0-9_]+$/.test(cleanUsername)) {
        throw new Error('Kullanıcı adı yalnızca küçük harf, rakam ve alt çizgi içerebilir.');
      }

      // Yasaklı kullanıcı adı kontrolü (admin, mod, staff, support, vb.)
      const forbiddenCheck = isForbiddenUsername(cleanUsername);
      if (forbiddenCheck.forbidden) {
        throw new Error(forbiddenCheck.reason || 'Bu kullanıcı adı sistem veya yetkili unvanı içerdiği için kullanılamaz.');
      }

      // 1. Pre-check if username document already exists for someone else
      try {
        const uRef = doc(db, 'usernames', cleanUsername);
        const preSnap = await getDoc(uRef);
        if (preSnap.exists() && preSnap.data()?.uid && preSnap.data()?.uid !== auth.currentUser?.uid) {
          throw new Error(`@${cleanUsername} kullanıcı adı zaten bir başkası tarafından alınmış. Lütfen başka bir kullanıcı adı seçin.`);
        }
      } catch (checkErr) {
        if ((checkErr as Error).message?.includes('alınmış')) {
          throw checkErr;
        }
      }

      // 2. Create the user in Firebase Authentication
      const cred = await createUserWithEmailAndPassword(auth, email, pass);
      createdUser = cred.user;
      const uid = cred.user.uid;

      // Send automatic verification email
      console.log('[EmailVerification][Register] Otomatik doğrulama e-postası gönderiliyor:', {
        uid: cred.user.uid,
        email: cred.user.email,
        emailVerified: cred.user.emailVerified,
        projectId: auth.app.options.projectId,
        authDomain: auth.app.options.authDomain,
        languageCode: auth.languageCode ?? '(varsayılan)',
      });
      try {
        await sendEmailVerification(cred.user);
        console.log('[EmailVerification][Register] sendEmailVerification() başarıyla tamamlandı:', {
          uid: cred.user.uid,
          email: cred.user.email,
          timestamp: new Date().toISOString(),
        });
      } catch (verErr: unknown) {
        const fbErr = verErr as { code?: string; message?: string; name?: string; customData?: unknown };
        console.log('[EmailVerification][Register] sendEmailVerification() HATA yakalandı:', {
          code: fbErr?.code ?? 'unknown',
          message: fbErr?.message ?? String(verErr),
          name: fbErr?.name,
          customData: fbErr?.customData,
          rawError: verErr,
        });
      }

      const nowIso = new Date().toISOString();

      // 3. Post-auth check to ensure atomic ownership
      const uRef = doc(db, 'usernames', cleanUsername);
      const postSnap = await getDoc(uRef);
      if (postSnap.exists() && postSnap.data()?.uid !== uid) {
        throw new Error(`@${cleanUsername} kullanıcı adı başka bir kullanıcı tarafından alınmış. Lütfen başka bir kullanıcı adı seçin.`);
      }

      // 4. Claim username in usernames collection
      await setDoc(uRef, {
        uid,
        username: cleanUsername,
        createdAt: nowIso,
      });
      claimedUsername = cleanUsername;

      // 5. Create user profile in "users" collection with Authentication UID as document ID
      // E-posta adresi bu genel profile yazılmaz; yalnızca Firebase Auth ve user_private'ta saklanır.
      const newProfile: UserProfile = {
        uid,
        username: cleanUsername,
        displayName: `@${cleanUsername}`,
        avatarColor,
        avatarIcon,
        bio: bio.trim(),
        isGhostMode: false,
        isBanned: false,
        createdAt: nowIso,
        lastSeen: nowIso,
        showInDiscover: true,
        ageConfirmedAt: nowIso,
        ...(district ? { fethiyeDistrict: district } : {}),
      };

      await setDoc(doc(db, 'users', uid), newProfile);

      // 6. Create private info + atomic unique anonymous alias
      const priv: UserPrivate = {
        uid,
        email: email.trim(),
        blockedUserIds: [],
        hiddenChatIds: [],
        showReadReceipts: true,
        termsAcceptedVersion: CURRENT_TERMS_VERSION,
        termsAcceptedAt: nowIso,
        updatedAt: nowIso,
      };
      try {
        if (uid !== ADMIN_UID) {
          const claimed = await claimUniqueAnonymousAlias(uid, {
            seedPrivateData: priv,
          });
          setPrivateData({
            ...priv,
            anonymousAlias: claimed.anonymousAlias,
            anonymousAvatarColor: claimed.anonymousAvatarColor,
            anonymousAvatarIcon: claimed.anonymousAvatarIcon,
          });
        } else {
          await setDoc(doc(db, 'user_private', uid), priv);
          setPrivateData(priv);
        }
      } catch (fsErr) {
        console.warn('user_private write issue, attempting fallback write:', fsErr);
        try {
          await setDoc(doc(db, 'user_private', uid), priv, { merge: true });
          setPrivateData(priv);
        } catch (fallbackErr) {
          console.warn('user_private fallback write issue:', fallbackErr);
        }
      } finally {
        setIsPrivateDataLoaded(true);
      }

      // 7. Create initial user stats (followersCount: 0, showFollowersCount: true)
      try {
        const stats: UserStats = {
          userId: uid,
          followersCount: 0,
          showFollowersCount: true,
          updatedAt: nowIso,
        };
        await setDoc(doc(db, 'user_stats', uid), stats);
        setUserStats(stats);
      } catch (stErr) {
        console.warn('user_stats write issue:', stErr);
      }

      markPostRegistrationPhotoPromptPending(uid);
      setPendingPhotoPromptUid(uid);
      setProfile(newProfile);
      setNeedsProfileSetup(false);
      setCurrentUser(cred.user);
    } catch (err) {
      // Rollback on any failure during registration so user or username is not left in broken state
      if (claimedUsername) {
        try {
          await deleteDoc(doc(db, 'usernames', claimedUsername));
        } catch {
          // ignore
        }
      }
      if (createdUser) {
        try {
          await createdUser.delete();
        } catch {
          // ignore
        }
      }
      throw err;
    } finally {
      isRegisteringRef.current = false;
    }
  };

  const loginWithEmail = async (email: string, pass: string) => {
    const cred = await signInWithEmailAndPassword(auth, email, pass);
    try {
      await ensureFreshVerifiedToken(cred.user);
    } catch {
      // ignore reload/token error
    }
    const freshUser = auth.currentUser || cred.user;
    await fetchUserData(freshUser);
    setCurrentUser(Object.assign(Object.create(Object.getPrototypeOf(freshUser)), freshUser));
  };

  const hasPasswordProvider = Boolean(
    currentUser?.providerData?.some((p) => p.providerId === 'password')
  );

  const changePassword = async (currentPassword: string, newPassword: string): Promise<void> => {
    const user = auth.currentUser;
    if (!user || !user.email) {
      throw new Error('Oturum bilgisi bulunamadı. Lütfen çıkış yapıp tekrar giriş yapın.');
    }

    const usesPassword = user.providerData?.some((p) => p.providerId === 'password');
    if (!usesPassword) {
      throw new Error('Bu hesap Google ile giriş yaptığı için şifreniz Google hesabınız üzerinden yönetilmektedir.');
    }

    try {
      const credential = EmailAuthProvider.credential(user.email, currentPassword);
      await reauthenticateWithCredential(user, credential);
      await updatePassword(user, newPassword);
      await updateStoredPasswordIfRemembered(user.email, newPassword);
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/wrong-password' || code === 'auth/invalid-credential') {
        throw new Error('Mevcut şifreniz hatalı. Lütfen kontrol edip tekrar deneyin.');
      }
      if (code === 'auth/weak-password') {
        throw new Error('Yeni şifreniz yeterince güçlü değil. En az 8 karakter, 1 rakam ve 1 özel karakter içeren bir şifre belirleyin.');
      }
      if (code === 'auth/requires-recent-login') {
        throw new Error('Güvenlik nedeniyle oturumunuzun yenilenmesi gerekiyor. Lütfen çıkış yapıp tekrar giriş yaptıktan sonra deneyin.');
      }
      if (code === 'auth/too-many-requests') {
        throw new Error('Çok fazla hatalı deneme yapıldı. Lütfen birkaç dakika bekleyip tekrar deneyin.');
      }
      if (code === 'auth/network-request-failed') {
        throw new Error('Ağ bağlantısı kurulamadı. Lütfen internet bağlantınızı kontrol edin.');
      }
      throw new Error((err as Error)?.message || 'Şifre değiştirilirken bir hata oluştu.');
    }
  };

  const sendPasswordReset = async (email: string): Promise<void> => {
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      throw new Error('Lütfen geçerli bir e-posta adresi girin.');
    }

    try {
      auth.languageCode = 'tr';
      await sendPasswordResetEmail(auth, trimmedEmail);
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/user-not-found') {
        // Hesap varlığını ifşa etmemek için standart başarı akışı döndürülür
        return;
      }
      if (code === 'auth/invalid-email' || code === 'auth/missing-email') {
        throw new Error('Lütfen geçerli bir e-posta adresi girin.');
      }
      if (code === 'auth/too-many-requests') {
        throw new Error(
          'Çok fazla şifre sıfırlama isteği gönderildi. Lütfen birkaç dakika bekleyip tekrar deneyin.'
        );
      }
      if (code === 'auth/network-request-failed') {
        throw new Error('Ağ bağlantısı kurulamadı. Lütfen internet bağlantınızı kontrol edin.');
      }
      if (code === 'auth/operation-not-allowed') {
        throw new Error('E-posta ile şifre sıfırlama şu anda kullanılamıyor.');
      }
      throw new Error('Şifre sıfırlama e-postası gönderilemedi. Lütfen daha sonra tekrar deneyin.');
    }
  };

  const sendVerificationEmail = async () => {
    if (!auth.currentUser) {
      console.log('[EmailVerification][Resend] HATA: auth.currentUser null (oturum açılmamış).');
      throw new Error('Oturum açılmamış.');
    }

    const targetUser = auth.currentUser;
    console.log('[EmailVerification][Resend] sendEmailVerification() çağrılıyor:', {
      uid: targetUser.uid,
      email: targetUser.email,
      emailVerified: targetUser.emailVerified,
      projectId: auth.app.options.projectId,
      authDomain: auth.app.options.authDomain,
      languageCode: auth.languageCode ?? '(varsayılan)',
      providerData: targetUser.providerData.map((p) => ({
        providerId: p.providerId,
        email: p.email,
      })),
    });

    try {
      await sendEmailVerification(targetUser);
      console.log('[EmailVerification][Resend] sendEmailVerification() başarıyla tamamlandı:', {
        uid: targetUser.uid,
        email: targetUser.email,
        timestamp: new Date().toISOString(),
      });
    } catch (err: unknown) {
      const fbErr = err as { code?: string; message?: string; name?: string; customData?: unknown };
      const code = fbErr?.code || 'unknown';
      console.log('[EmailVerification][Resend] sendEmailVerification() HATA yakalandı:', {
        code,
        message: fbErr?.message ?? String(err),
        name: fbErr?.name,
        customData: fbErr?.customData,
        rawError: err,
      });

      let friendlyMessage = fbErr?.message || 'Doğrulama e-postası gönderilemedi.';
      if (code === 'auth/too-many-requests') {
        friendlyMessage =
          'Çok sık doğrulama e-postası istendi. Lütfen 1-2 dakika bekleyip tekrar deneyin.';
      } else if (code === 'auth/network-request-failed') {
        friendlyMessage = 'Ağ bağlantısı hatası. Lütfen internet bağlantınızı kontrol edip tekrar deneyin.';
      } else if (code === 'auth/user-token-expired' || code === 'auth/requires-recent-login') {
        friendlyMessage = 'Oturum süresi dolmuş olabilir. Lütfen çıkış yapıp tekrar giriş yapın.';
      } else if (code !== 'unknown') {
        friendlyMessage = `${fbErr?.message || 'Doğrulama e-postası gönderilemedi.'} (${code})`;
      }

      const wrappedError = new Error(friendlyMessage) as Error & { code?: string; cause?: unknown };
      wrappedError.code = code;
      wrappedError.cause = err;
      throw wrappedError;
    }
  };

  const reloadUserVerification = async (): Promise<boolean> => {
    if (!auth.currentUser) return false;
    await auth.currentUser.reload();
    if (auth.currentUser) {
      try {
        await auth.currentUser.getIdToken(true);
        await ensureFreshVerifiedToken(auth.currentUser);
      } catch (tokenErr) {
        console.warn('Could not force refresh ID token:', tokenErr);
      }
    }
    const refreshed = auth.currentUser;
    if (!refreshed) return false;
    if (refreshed.emailVerified) {
      const checkAdmin = Boolean(
        refreshed.uid === ADMIN_UID &&
        refreshed.emailVerified === true
      );
      setIsAdmin(checkAdmin);
      await fetchUserData(refreshed);
      // Set new reference AFTER token refresh & fetchUserData so verified views mount with an active verified JWT
      setCurrentUser(Object.assign(Object.create(Object.getPrototypeOf(refreshed)), refreshed));
      return true;
    }
    setCurrentUser(Object.assign(Object.create(Object.getPrototypeOf(refreshed)), refreshed));
    return false;
  };

  const completeProfileSetup = async (
    rawUsername: string,
    displayName: string,
    avatarColor: string,
    avatarIcon: string,
    bio: string,
    district?: FethiyeDistrict,
    acceptedTerms = false,
    isAdultConfirmed = false
  ) => {
    if (!currentUser) throw new Error('Oturum açılmamış.');
    if (!isAdultConfirmed) {
      throw new Error(
        'Devam etmek için 18 yaşında veya daha büyük olduğunuzu onaylamalısınız.'
      );
    }
    if (!acceptedTerms) {
      throw new Error(
        "Devam etmek için Kullanım Şartları'nı ve Topluluk Kuralları'nı okuyup kabul etmelisiniz."
      );
    }
    const cleanUsername = rawUsername.trim().toLowerCase();
    const forbiddenCheck = isForbiddenUsername(cleanUsername);
    if (forbiddenCheck.forbidden) {
      throw new Error(forbiddenCheck.reason || 'Bu kullanıcı adı sistem veya yetkili unvanı içerdiği için kullanılamaz.');
    }
    const available = await checkUsernameAvailable(cleanUsername);
    if (!available) {
      throw new Error(`@${cleanUsername} kullanıcı adı zaten bir başkası tarafından alınmış. Lütfen başka bir kullanıcı adı seçin.`);
    }

    const nowIso = new Date().toISOString();
    const uid = currentUser.uid;

    let claimedUsername = '';
    try {
      // 1. Claim username
      await setDoc(doc(db, 'usernames', cleanUsername), {
        uid,
        username: cleanUsername,
        createdAt: nowIso,
      });
      claimedUsername = cleanUsername;

      // 2. Create profile WITHOUT email in "users" collection
      const newProfile: UserProfile = {
        uid,
        username: cleanUsername,
        displayName: `@${cleanUsername}`,
        avatarColor,
        avatarIcon,
        bio: bio.trim(),
        isGhostMode: false,
        isBanned: false,
        createdAt: nowIso,
        lastSeen: nowIso,
        showInDiscover: true,
        ageConfirmedAt: nowIso,
        ...(district ? { fethiyeDistrict: district } : {}),
      };

      await setDoc(doc(db, 'users', uid), newProfile);

      // 3. Create private info + atomic unique anonymous alias
      const priv: UserPrivate = {
        uid,
        email: currentUser.email || '',
        blockedUserIds: [],
        hiddenChatIds: [],
        showReadReceipts: true,
        termsAcceptedVersion: CURRENT_TERMS_VERSION,
        termsAcceptedAt: nowIso,
        updatedAt: nowIso,
      };
      try {
        if (uid !== ADMIN_UID) {
          const claimed = await claimUniqueAnonymousAlias(uid, {
            seedPrivateData: priv,
          });
          setPrivateData({
            ...priv,
            anonymousAlias: claimed.anonymousAlias,
            anonymousAvatarColor: claimed.anonymousAvatarColor,
            anonymousAvatarIcon: claimed.anonymousAvatarIcon,
          });
        } else {
          await setDoc(doc(db, 'user_private', uid), priv);
          setPrivateData(priv);
        }
      } catch (fsErr) {
        console.warn('user_private write issue, attempting fallback write:', fsErr);
        try {
          await setDoc(doc(db, 'user_private', uid), priv, { merge: true });
          setPrivateData(priv);
        } catch (fallbackErr) {
          console.warn('user_private fallback write issue:', fallbackErr);
        }
      } finally {
        setIsPrivateDataLoaded(true);
      }

      // 4. Create initial user_stats (followersCount: 0, showFollowersCount: true)
      try {
        const stats: UserStats = {
          userId: uid,
          followersCount: 0,
          showFollowersCount: true,
          updatedAt: nowIso,
        };
        await setDoc(doc(db, 'user_stats', uid), stats);
        setUserStats(stats);
      } catch (stErr) {
        console.warn('user_stats write issue:', stErr);
      }

      writeLocalDeletionHint(uid, false);
      markPostRegistrationPhotoPromptPending(uid);
      setPendingPhotoPromptUid(uid);
      setHasLocalDeletionHint(false);
      setIsDeletionPending(false);
      setPendingDeletionInfo(null);
      setProfile(newProfile);
      setNeedsProfileSetup(false);
    } catch (err) {
      if (claimedUsername) {
        try {
          await deleteDoc(doc(db, 'usernames', claimedUsername));
        } catch {
          // ignore
        }
      }
      throw err;
    }
  };

  const updateUserProfile = async (data: Partial<UserProfile>) => {
    if (!currentUser || !profile) return;
    try {
      const uRef = doc(db, 'users', currentUser.uid);
      const firestorePayload: Record<string, unknown> = { ...data };
      const isClearingPhotoUrl = 'photoUrl' in data && !data.photoUrl;
      if (isClearingPhotoUrl) {
        firestorePayload.photoUrl = deleteField();
      }
      await updateDoc(uRef, firestorePayload);
      setProfile((prev) => {
        if (!prev) return null;
        const next: UserProfile = { ...prev, ...data };
        if (isClearingPhotoUrl) {
          delete next.photoUrl;
        }
        return next;
      });
      if (isCustomPhotoUrlOrData(data.photoUrl)) {
        clearPostRegistrationPhotoPromptPending(currentUser.uid);
        setPendingPhotoPromptUid((prev) => (prev === currentUser.uid ? null : prev));
      }
    } catch (e) {
      handleFirestoreError(e, OperationType.UPDATE, `users/${currentUser.uid}`);
    }
  };

  const toggleGhostMode = async (enabled: boolean) => {
    await updateUserProfile({ isGhostMode: enabled });
  };

  const toggleShowInDiscover = async (enabled: boolean) => {
    await updateUserProfile({ showInDiscover: enabled });
  };

  const toggleShowReadReceipts = async (enabled: boolean) => {
    if (!currentUser) throw new Error('Oturum açılmamış.');
    const nowIso = new Date().toISOString();
    try {
      const privRef = doc(db, 'user_private', currentUser.uid);
      await setDoc(
        privRef,
        {
          uid: currentUser.uid,
          email: currentUser.email || '',
          showReadReceipts: enabled,
          updatedAt: nowIso,
        },
        { merge: true }
      );
      setPrivateData((prev) =>
        prev
          ? { ...prev, showReadReceipts: enabled, updatedAt: nowIso }
          : {
              uid: currentUser.uid,
              email: currentUser.email || '',
              blockedUserIds: [],
              hiddenChatIds: [],
              lastReadTimes: {},
              showReadReceipts: enabled,
              updatedAt: nowIso,
            }
      );
    } catch (e) {
      handleFirestoreError(e, OperationType.UPDATE, `user_private/${currentUser.uid}`);
    }
  };

  const blockUser = async (
    targetUid: string,
    context?: {
      chatId?: string;
      isAnonymous?: boolean;
      anonAlias?: string;
      anonAvatarColor?: string;
      anonAvatarIcon?: string;
    }
  ) => {
    if (!currentUser || !targetUid || targetUid === currentUser.uid) return;
    if (targetUid === ADMIN_UID) {
      throw new Error('Yönetici hesabı engellenemez.');
    }

    try {
      const chatsQuery = query(
        collection(db, 'chats'),
        where('participantIds', 'array-contains', currentUser.uid)
      );
      const chatsSnap = await getDocs(chatsQuery);
      const matchingChats = chatsSnap.docs.filter((d) => {
        const cData = d.data();
        const participants = (cData.participantIds as string[]) || [];
        return participants.includes(targetUid) && cData.status !== 'closed';
      });

      const matchingChatRefs = matchingChats.map((d) => d.ref);

      let targetMeta: BlockedUserMetaItem | undefined = undefined;
      let chosenContextChatId = context?.chatId;
      let isAnon = context?.isAnonymous;
      let alias = context?.anonAlias;
      let color = context?.anonAvatarColor;
      let icon = context?.anonAvatarIcon;

      if (!chosenContextChatId || isAnon === undefined) {
        if (matchingChats.length === 1) {
          const matchDoc = matchingChats[0];
          const matchChat = { id: matchDoc.id, ...matchDoc.data() } as Chat;
          if (isPartnerAnonymousToViewer(matchChat, currentUser.uid)) {
            const partnerAnon = getParticipantChatAnonIdentity(matchChat, targetUid);
            chosenContextChatId = matchChat.id;
            isAnon = true;
            alias = partnerAnon?.alias || matchChat.starterAnonAlias || 'fethiyeanon';
            color = partnerAnon?.avatarColor || matchChat.starterAnonAvatarColor || 'Turkuaz Ölüdeniz';
            icon = partnerAnon?.avatarIcon || matchChat.starterAnonAvatarIcon || 'Ghost';
          }
        }
      }

      if (isAnon && chosenContextChatId && alias) {
        targetMeta = {
          isAnonymous: true,
          displayLabel: alias,
          avatarColor: color || 'Turkuaz Ölüdeniz',
          avatarIcon: icon || 'Ghost',
          chatId: chosenContextChatId,
          blockedAt: new Date().toISOString(),
        };
      }

      const privRef = doc(db, 'user_private', currentUser.uid);

      const { nextBlockedList, nextMetaMap } = await runTransaction(db, async (transaction) => {
        const privSnap = await transaction.get(privRef);
        const chatSnaps = await Promise.all(
          matchingChatRefs.map((ref) => transaction.get(ref))
        );

        const existingPrivateBlocked: string[] = Array.isArray(
          privSnap.data()?.blockedUserIds
        )
          ? (privSnap.data()?.blockedUserIds as string[])
          : privateData?.blockedUserIds || [];

        const existingMetaMap =
          (privSnap.data()?.blockedUserMeta as Record<string, BlockedUserMetaItem>) ||
          privateData?.blockedUserMeta || {};

        const updatedBlocked = existingPrivateBlocked.includes(targetUid)
          ? existingPrivateBlocked
          : [...existingPrivateBlocked, targetUid];

        const updatedMetaMap = { ...existingMetaMap };
        if (targetMeta) {
          updatedMetaMap[targetUid] = targetMeta;
        } else {
          delete updatedMetaMap[targetUid];
        }

        transaction.update(privRef, {
          blockedUserIds: updatedBlocked,
          blockedUserMeta: updatedMetaMap,
          updatedAt: new Date().toISOString(),
        });

        chatSnaps.forEach((cSnap) => {
          if (!cSnap.exists()) return;
          const cData = cSnap.data();
          if (cData.status === 'closed') return;
          const existingBlockedBy: string[] = Array.isArray(cData.blockedByUserIds)
            ? (cData.blockedByUserIds as string[])
            : [];
          if (!existingBlockedBy.includes(currentUser.uid)) {
            transaction.update(cSnap.ref, {
              blockedByUserIds: [...existingBlockedBy, currentUser.uid],
            });
          }
        });

        return { nextBlockedList: updatedBlocked, nextMetaMap: updatedMetaMap };
      });

      setPrivateData((prev) =>
        prev ? { ...prev, blockedUserIds: nextBlockedList, blockedUserMeta: nextMetaMap } : null
      );
    } catch (e) {
      handleFirestoreError(e, OperationType.UPDATE, `user_private/${currentUser.uid}`);
    }
  };

  const unblockUser = async (targetUid: string) => {
    if (!currentUser || !targetUid) return;

    try {
      const chatsQuery = query(
        collection(db, 'chats'),
        where('participantIds', 'array-contains', currentUser.uid)
      );
      const chatsSnap = await getDocs(chatsQuery);
      const matchingChatRefs = chatsSnap.docs
        .filter((d) => {
          const cData = d.data();
          const participants = (cData.participantIds as string[]) || [];
          return participants.includes(targetUid) && cData.status !== 'closed';
        })
        .map((d) => d.ref);

      const privRef = doc(db, 'user_private', currentUser.uid);

      const { nextBlockedList, nextMetaMap } = await runTransaction(db, async (transaction) => {
        const privSnap = await transaction.get(privRef);
        const chatSnaps = await Promise.all(
          matchingChatRefs.map((ref) => transaction.get(ref))
        );

        const existingPrivateBlocked: string[] = Array.isArray(
          privSnap.data()?.blockedUserIds
        )
          ? (privSnap.data()?.blockedUserIds as string[])
          : privateData?.blockedUserIds || [];

        const existingMetaMap =
          (privSnap.data()?.blockedUserMeta as Record<string, BlockedUserMetaItem>) ||
          privateData?.blockedUserMeta || {};

        const updatedBlocked = existingPrivateBlocked.filter(
          (id) => id !== targetUid
        );

        const updatedMetaMap = { ...existingMetaMap };
        delete updatedMetaMap[targetUid];

        transaction.update(privRef, {
          blockedUserIds: updatedBlocked,
          blockedUserMeta: updatedMetaMap,
          updatedAt: new Date().toISOString(),
        });

        chatSnaps.forEach((cSnap) => {
          if (!cSnap.exists()) return;
          const cData = cSnap.data();
          if (cData.status === 'closed') return;
          const existingBlockedBy: string[] = Array.isArray(cData.blockedByUserIds)
            ? (cData.blockedByUserIds as string[])
            : [];
          if (existingBlockedBy.includes(currentUser.uid)) {
            transaction.update(cSnap.ref, {
              blockedByUserIds: existingBlockedBy.filter(
                (id) => id !== currentUser.uid
              ),
            });
          }
        });

        return { nextBlockedList: updatedBlocked, nextMetaMap: updatedMetaMap };
      });

      setPrivateData((prev) =>
        prev ? { ...prev, blockedUserIds: nextBlockedList, blockedUserMeta: nextMetaMap } : null
      );
    } catch (e) {
      handleFirestoreError(e, OperationType.UPDATE, `user_private/${currentUser.uid}`);
    }
  };

  const refreshFollowing = useCallback(async (userId?: string) => {
    const targetUid = userId || currentUser?.uid;
    if (!targetUid || !auth.currentUser?.emailVerified) {
      setFollowingSet(new Set());
      return;
    }
    try {
      const q = query(
        collection(db, 'follows'),
        where('followerUid', '==', targetUid)
      );
      const snap = await getDocs(q);
      const set = new Set<string>();
      snap.forEach((d) => {
        const data = d.data();
        if (data.targetUid && typeof data.targetUid === 'string') {
          set.add(data.targetUid);
        }
      });
      setFollowingSet(set);
    } catch (err) {
      console.warn('Could not load follows:', err);
    }
  }, [currentUser?.uid]);

  const VALID_UID_REGEX = /^[a-zA-Z0-9_-]+$/;

  const followUser = async (targetUid: string): Promise<void> => {
    if (!currentUser || !profile) {
      throw new Error('Takip edebilmek için giriş yapmalısınız.');
    }
    if (!currentUser.emailVerified) {
      throw new Error('Takip edebilmek için e-posta adresinizi doğrulamalısınız.');
    }
    if (currentUser.uid === targetUid) {
      throw new Error('Kendinizi takip edemezsiniz.');
    }
    if (!VALID_UID_REGEX.test(currentUser.uid) || !VALID_UID_REGEX.test(targetUid)) {
      throw new Error('Geçersiz kullanıcı kimliği biçimi.');
    }

    const followId = `${currentUser.uid}_${targetUid}`;
    const followRef = doc(db, 'follows', followId);
    const targetUserRef = doc(db, 'users', targetUid);
    const statsRef = doc(db, 'user_stats', targetUid);

    // Aşama 1: Mevcut istatistik belgesi üzerine atomik increment(1) ile deneme (okuma yapmadan)
    const executeIncrementTransaction = async (): Promise<boolean> => {
      let alreadyFollowing = false;
      await runTransaction(db, async (transaction) => {
        const followDoc = await transaction.get(followRef);
        if (followDoc.exists()) {
          alreadyFollowing = true;
          return;
        }

        const targetUserDoc = await transaction.get(targetUserRef);
        if (!targetUserDoc.exists()) {
          throw new Error('TARGET_NOT_FOUND');
        }

        const nowIso = new Date().toISOString();

        transaction.set(followRef, {
          id: followId,
          followerUid: currentUser.uid,
          targetUid,
          createdAt: nowIso,
        });

        transaction.update(statsRef, {
          followersCount: increment(1),
          updatedAt: nowIso,
        });
      });
      return alreadyFollowing;
    };

    // Aşama 2: Hedef kullanıcının henüz istatistik belgesi yoksa, kural Yol B gereği atomik followersCount: 1 ile oluşturma
    const executeCreateStatsTransaction = async (): Promise<boolean> => {
      let alreadyFollowing = false;
      await runTransaction(db, async (transaction) => {
        const followDoc = await transaction.get(followRef);
        if (followDoc.exists()) {
          alreadyFollowing = true;
          return;
        }

        const targetUserDoc = await transaction.get(targetUserRef);
        if (!targetUserDoc.exists()) {
          throw new Error('TARGET_NOT_FOUND');
        }

        const nowIso = new Date().toISOString();

        transaction.set(followRef, {
          id: followId,
          followerUid: currentUser.uid,
          targetUid,
          createdAt: nowIso,
        });

        transaction.set(statsRef, {
          userId: targetUid,
          followersCount: 1,
          showFollowersCount: true,
          updatedAt: nowIso,
        });
      });
      return alreadyFollowing;
    };

    try {
      try {
        await executeIncrementTransaction();
      } catch (firstErr: unknown) {
        if (firstErr instanceof Error && firstErr.message === 'TARGET_NOT_FOUND') {
          throw new Error('Hedef kullanıcı bulunamadı.');
        }

        const errCode = (firstErr as { code?: string })?.code || '';
        const errMsg = firstErr instanceof Error ? firstErr.message.toLowerCase() : '';
        const isNotFoundOrDenied =
          errCode === 'not-found' ||
          errCode === 'permission-denied' ||
          errMsg.includes('not-found') ||
          errMsg.includes('permission-denied') ||
          errMsg.includes('no document to update') ||
          errMsg.includes('missing or insufficient permissions');

        // Belge henüz yoksa update reddedilir -> ilk oluşturma (Yol B) denenir
        if (isNotFoundOrDenied) {
          try {
            await executeCreateStatsTransaction();
          } catch (secondErr: unknown) {
            if (secondErr instanceof Error && secondErr.message === 'TARGET_NOT_FOUND') {
              throw new Error('Hedef kullanıcı bulunamadı.');
            }
            // Yarış durumunda son kez artırma denenir
            await executeIncrementTransaction();
          }
        } else {
          throw firstErr;
        }
      }

      setFollowingSet((prev) => new Set(prev).add(targetUid));
    } catch (err: unknown) {
      if (err instanceof Error && err.message === 'Hedef kullanıcı bulunamadı.') {
        throw err;
      }
      handleFirestoreError(err, OperationType.WRITE, `follows/${followId}`);
    }
  };

  const atomicUnfollowByRef = async (
    followRef: ReturnType<typeof doc>,
    targetUid: string
  ): Promise<void> => {
    const statsRef = doc(db, 'user_stats', targetUid);

    const isFallbackEligibleError = (err: unknown): boolean => {
      const errCode = (err as { code?: string })?.code || '';
      const errMsg = err instanceof Error ? err.message.toLowerCase() : '';
      return (
        errCode === 'not-found' ||
        errCode === 'permission-denied' ||
        errCode === 'failed-precondition' ||
        errCode === 'invalid-argument' ||
        errMsg.includes('not-found') ||
        errMsg.includes('permission-denied') ||
        errMsg.includes('no document to update') ||
        errMsg.includes('missing or insufficient permissions')
      );
    };

    const executeDecrementTransaction = async () => {
      await runTransaction(db, async (transaction) => {
        const followDoc = await transaction.get(followRef);
        if (!followDoc.exists()) {
          return;
        }
        const nowIso = new Date().toISOString();
        transaction.delete(followRef);
        transaction.update(statsRef, {
          followersCount: increment(-1),
          updatedAt: nowIso,
        });
      });
    };

    const executeDeleteFollowOnlyTransaction = async () => {
      await runTransaction(db, async (transaction) => {
        const followDoc = await transaction.get(followRef);
        if (!followDoc.exists()) {
          return;
        }
        transaction.delete(followRef);
      });
    };

    try {
      await executeDecrementTransaction();
    } catch (firstErr: unknown) {
      if (!isFallbackEligibleError(firstErr)) {
        throw firstErr;
      }
      try {
        // Hedefin user_stats belgesi yoksa, users belgesi silinmişse veya followersCount == 0 ise
        // kural yalnızca takip belgesinin silinmesine izin verir.
        await executeDeleteFollowOnlyTransaction();
      } catch (secondErr: unknown) {
        if (isFallbackEligibleError(secondErr)) {
          // Eşzamanlı takip ile sayaç 0 -> 1 olduysa bir kez daha atomik -1 dene
          await executeDecrementTransaction();
        } else {
          throw secondErr;
        }
      }
    }
  };

  const unfollowUser = async (targetUid: string): Promise<void> => {
    if (!currentUser) {
      throw new Error('Giriş yapmalısınız.');
    }
    if (!currentUser.emailVerified) {
      throw new Error('İşlem yapabilmek için e-posta adresinizi doğrulamalısınız.');
    }
    if (currentUser.uid === targetUid) {
      throw new Error('Geçersiz işlem.');
    }
    if (!VALID_UID_REGEX.test(currentUser.uid) || !VALID_UID_REGEX.test(targetUid)) {
      throw new Error('Geçersiz kullanıcı kimliği biçimi.');
    }

    const followId = `${currentUser.uid}_${targetUid}`;
    const followRef = doc(db, 'follows', followId);

    try {
      await atomicUnfollowByRef(followRef, targetUid);

      setFollowingSet((prev) => {
        const next = new Set(prev);
        next.delete(targetUid);
        return next;
      });
    } catch (err: unknown) {
      handleFirestoreError(err, OperationType.WRITE, `follows/${followId}`);
    }
  };

  const toggleFollowersVisibility = async (show: boolean): Promise<void> => {
    if (!currentUser || !profile) {
      throw new Error('Oturum açılmamış.');
    }

    const uid = currentUser.uid;
    const statsRef = doc(db, 'user_stats', uid);
    const nowIso = new Date().toISOString();

    try {
      const snap = await getDoc(statsRef);
      if (!snap.exists()) {
        const initialStats: UserStats = {
          userId: uid,
          followersCount: 0,
          showFollowersCount: true,
          updatedAt: nowIso,
        };
        await setDoc(statsRef, initialStats);
        if (!show) {
          const updatedIso = new Date().toISOString();
          await updateDoc(statsRef, {
            showFollowersCount: false,
            updatedAt: updatedIso,
          });
          setUserStats({ ...initialStats, showFollowersCount: false, updatedAt: updatedIso });
        } else {
          setUserStats(initialStats);
        }
      } else {
        await updateDoc(statsRef, {
          showFollowersCount: show,
          updatedAt: nowIso,
        });
        setUserStats((prev) =>
          prev
            ? { ...prev, showFollowersCount: show, updatedAt: nowIso }
            : { ...(snap.data() as UserStats), showFollowersCount: show, updatedAt: nowIso }
        );
      }
    } catch (err: unknown) {
      handleFirestoreError(err, OperationType.UPDATE, `user_stats/${uid}`);
    }
  };

  const refreshUserStats = async (userId?: string): Promise<void> => {
    const uid = userId || currentUser?.uid;
    if (!uid) {
      setUserStats(null);
      return;
    }
    try {
      const statsRef = doc(db, 'user_stats', uid);
      const snap = await getDoc(statsRef);
      if (snap.exists()) {
        setUserStats(snap.data() as UserStats);
      }
    } catch (err) {
      console.warn('Could not refresh user_stats:', err);
    }
  };

  const getFollowingProfiles = async (): Promise<UserProfile[]> => {
    if (!currentUser) return [];
    try {
      const q = query(
        collection(db, 'follows'),
        where('followerUid', '==', currentUser.uid)
      );
      const snap = await getDocs(q);
      const targetUids: string[] = [];
      const newSet = new Set<string>();
      snap.forEach((d) => {
        const data = d.data();
        if (data.targetUid && typeof data.targetUid === 'string') {
          targetUids.push(data.targetUid);
          newSet.add(data.targetUid);
        }
      });
      setFollowingSet(newSet);

      if (targetUids.length === 0) return [];

      const profiles: UserProfile[] = [];
      const staleUids: string[] = [];
      for (const uid of targetUids) {
        try {
          const uSnap = await getDoc(doc(db, 'users', uid));
          if (uSnap.exists()) {
            profiles.push(uSnap.data() as UserProfile);
          } else {
            staleUids.push(uid);
            deleteDoc(doc(db, 'follows', `${currentUser.uid}_${uid}`)).catch(() => {});
          }
        } catch {
          // ignore individual fetch errors
        }
      }
      if (staleUids.length > 0) {
        setFollowingSet((prev) => {
          const next = new Set(prev);
          staleUids.forEach((sUid) => next.delete(sUid));
          return next;
        });
      }
      return profiles;
    } catch (err) {
      console.warn('Could not fetch following profiles:', err);
      return [];
    }
  };

  const getBlockedProfiles = async (): Promise<
    (UserProfile & { isAnonymousBlocked?: boolean; anonAlias?: string })[]
  > => {
    if (!currentUser) return [];
    try {
      const list = privateData?.blockedUserIds || [];
      if (list.length === 0) return [];

      const profiles: (UserProfile & {
        isAnonymousBlocked?: boolean;
        anonAlias?: string;
      })[] = [];
      const metaMap = privateData?.blockedUserMeta || {};

      for (const uid of list) {
        const meta = metaMap[uid];
        if (meta && meta.isAnonymous === true) {
          profiles.push({
            uid,
            username: meta.displayLabel,
            displayName: meta.displayLabel,
            avatarIcon: meta.avatarIcon || 'Ghost',
            avatarColor: meta.avatarColor || 'Turkuaz Ölüdeniz',
            createdAt: '',
            isOnline: false,
            isAnonymousBlocked: true,
            anonAlias: meta.displayLabel,
          } as UserProfile & { isAnonymousBlocked?: boolean; anonAlias?: string });
        } else {
          try {
            const uSnap = await getDoc(doc(db, 'users', uid));
            if (uSnap.exists()) {
              profiles.push(uSnap.data() as UserProfile);
            } else {
              profiles.push({
                uid,
                username: 'anonim',
                displayName: 'Engellenen Kullanıcı',
                avatarIcon: 'User',
                avatarColor: 'bg-slate-500',
                createdAt: '',
                isOnline: false,
              } as UserProfile);
            }
          } catch (err) {
            console.warn('Could not fetch blocked user profile:', err);
          }
        }
      }
      return profiles;
    } catch (err) {
      console.warn('Could not fetch blocked profiles:', err);
      return [];
    }
  };

  const isFollowing = (targetUid: string): boolean => {
    return followingSet.has(targetUid);
  };

  const hideChat = async (chatId: string) => {
    if (!currentUser) return;
    const currentHidden = privateData?.hiddenChatIds || [];
    if (currentHidden.includes(chatId)) return;
    const updated = [...currentHidden, chatId];
    const nowIso = new Date().toISOString();

    // Immediately persist to local cache so page refreshes or view switches never flash
    saveLocalCache(currentUser.uid, updated, privateData?.lastReadTimes || {});

    // Optimistically update React state immediately for zero-lag UI reaction
    setPrivateData((prev) => ({
      uid: currentUser.uid,
      email: currentUser.email || '',
      blockedUserIds: prev?.blockedUserIds || [],
      lastReadTimes: prev?.lastReadTimes || {},
      ...prev,
      hiddenChatIds: updated,
      updatedAt: nowIso,
    }));

    try {
      const privRef = doc(db, 'user_private', currentUser.uid);
      await setDoc(
        privRef,
        {
          uid: currentUser.uid,
          email: currentUser.email || '',
          hiddenChatIds: updated,
          updatedAt: nowIso,
        },
        { merge: true }
      );
    } catch (e) {
      console.error('Error saving hidden chat:', e);
      throw e;
    }
  };

  const unhideChat = async (chatId: string) => {
    if (!currentUser) return;
    const currentHidden = privateData?.hiddenChatIds || [];
    if (!currentHidden.includes(chatId)) return;
    const updated = currentHidden.filter((id) => id !== chatId);
    const nowIso = new Date().toISOString();

    saveLocalCache(currentUser.uid, updated, privateData?.lastReadTimes || {});

    setPrivateData((prev) => ({
      uid: currentUser.uid,
      email: currentUser.email || '',
      blockedUserIds: prev?.blockedUserIds || [],
      lastReadTimes: prev?.lastReadTimes || {},
      ...prev,
      hiddenChatIds: updated,
      updatedAt: nowIso,
    }));

    try {
      const privRef = doc(db, 'user_private', currentUser.uid);
      await setDoc(
        privRef,
        {
          hiddenChatIds: updated,
          updatedAt: nowIso,
        },
        { merge: true }
      );
    } catch (e) {
      console.error('Error unhiding chat:', e);
      throw e;
    }
  };

  const markChatAsRead = async (chatId: string) => {
    if (!currentUser) return;
    const nowIso = new Date().toISOString();
    const currentTimes = privateData?.lastReadTimes || {};
    const newTimes = { ...currentTimes, [chatId]: nowIso };

    // Immediately cache updated read time for instant synchronization
    saveLocalCache(currentUser.uid, privateData?.hiddenChatIds || [], newTimes);

    // Optimistically update React state immediately for instant UI badge clearing
    setPrivateData((prev) => {
      return {
        uid: currentUser.uid,
        email: currentUser.email || '',
        blockedUserIds: prev?.blockedUserIds || [],
        hiddenChatIds: prev?.hiddenChatIds || [],
        ...prev,
        lastReadTimes: newTimes,
        updatedAt: nowIso,
      };
    });

    try {
      localStorage.setItem(`fethiye_read_${currentUser.uid}_${chatId}`, nowIso);
    } catch {
      // ignore storage access issues
    }

    try {
      const privRef = doc(db, 'user_private', currentUser.uid);
      await setDoc(
        privRef,
        {
          lastReadTimes: newTimes,
          updatedAt: nowIso,
        },
        { merge: true }
      );
    } catch (e) {
      console.warn('Could not persist lastReadTimes to Firestore:', e);
    }
  };

  const hasUnreadNotifications = Boolean(
    announcementsList.some((a) => !readAnnouncementIds.includes(a.id)) ||
      privateNotifications.some((n) => !n.isRead)
  );

  const markAnnouncementAsRead = async (announcementId: string): Promise<void> => {
    if (!currentUser || !currentUser.emailVerified || !announcementId) return;
    if (readAnnouncementIds.includes(announcementId)) return;

    const readRef = doc(db, 'user_private', currentUser.uid, 'announcementReads', announcementId);
    try {
      const existingSnap = await getDoc(readRef);
      if (existingSnap.exists()) {
        setReadAnnouncementIds((prev) => (prev.includes(announcementId) ? prev : [...prev, announcementId]));
        return;
      }
      const nowIso = new Date().toISOString();
      await setDoc(readRef, {
        announcementId,
        userId: currentUser.uid,
        readAt: nowIso,
      });
      setReadAnnouncementIds((prev) => (prev.includes(announcementId) ? prev : [...prev, announcementId]));
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.CREATE,
        `user_private/${currentUser.uid}/announcementReads/${announcementId}`
      );
    }
  };

  const markNotificationAsRead = async (notificationId: string): Promise<void> => {
    if (!currentUser || !currentUser.emailVerified || !notificationId) return;
    const target = privateNotifications.find((n) => n.id === notificationId);
    if (!target || target.isRead) return;

    const notifRef = doc(db, 'notifications', notificationId);
    try {
      const nowIso = new Date().toISOString();
      await updateDoc(notifRef, {
        isRead: true,
        readAt: nowIso,
      });
      setPrivateNotifications((prev) =>
        prev.map((n) => (n.id === notificationId ? { ...n, isRead: true, readAt: nowIso } : n))
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `notifications/${notificationId}`);
    }
  };

  const markAllNotificationsAsRead = async (): Promise<void> => {
    if (!currentUser || !currentUser.emailVerified) return;

    const unreadAnnouncements = announcementsList.filter((a) => !readAnnouncementIds.includes(a.id));
    const unreadPrivate = privateNotifications.filter((n) => !n.isRead);

    if (unreadAnnouncements.length === 0 && unreadPrivate.length === 0) return;

    const nowIso = new Date().toISOString();

    // Genel duyurular için henüz oluşturulmamış okuma kayıtlarını belirle (update asla tetiklenmez)
    const announcementsToCreate: string[] = [];
    for (const ann of unreadAnnouncements) {
      const readRef = doc(db, 'user_private', currentUser.uid, 'announcementReads', ann.id);
      try {
        const snap = await getDoc(readRef);
        if (!snap.exists()) {
          announcementsToCreate.push(ann.id);
        }
      } catch {
        announcementsToCreate.push(ann.id);
      }
    }

    try {
      let batch = writeBatch(db);
      let opCount = 0;

      for (const annId of announcementsToCreate) {
        const readRef = doc(db, 'user_private', currentUser.uid, 'announcementReads', annId);
        batch.set(readRef, {
          announcementId: annId,
          userId: currentUser.uid,
          readAt: nowIso,
        });
        opCount++;
        if (opCount >= 450) {
          await batch.commit();
          batch = writeBatch(db);
          opCount = 0;
        }
      }

      for (const notif of unreadPrivate) {
        const notifRef = doc(db, 'notifications', notif.id);
        batch.update(notifRef, {
          isRead: true,
          readAt: nowIso,
        });
        opCount++;
        if (opCount >= 450) {
          await batch.commit();
          batch = writeBatch(db);
          opCount = 0;
        }
      }

      if (opCount > 0) {
        await batch.commit();
      }

      if (unreadAnnouncements.length > 0) {
        setReadAnnouncementIds((prev) =>
          Array.from(new Set([...prev, ...unreadAnnouncements.map((a) => a.id)]))
        );
      }
      if (unreadPrivate.length > 0) {
        setPrivateNotifications((prev) =>
          prev.map((n) => (n.isRead ? n : { ...n, isRead: true, readAt: nowIso }))
        );
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'notifications/markAllAsRead');
    }
  };

  const freezeAccount = async (): Promise<void> => {
    if (!currentUser || !profile) {
      throw new Error('Oturum açılmamış.');
    }
    const uid = currentUser.uid;
    const nowIso = new Date().toISOString();
    const prevShowInDiscover = privateData?.isFrozen
      ? (privateData.frozenPrevShowInDiscover ?? true)
      : (profile.showInDiscover ?? true);
    const prevGhostMode = privateData?.isFrozen
      ? Boolean(privateData.frozenPrevGhostMode)
      : Boolean(profile.isGhostMode);

    const privRef = doc(db, 'user_private', uid);
    const userRef = doc(db, 'users', uid);

    try {
      await setDoc(
        privRef,
        {
          uid,
          email: currentUser.email || '',
          isFrozen: true,
          frozenAt: nowIso,
          frozenPrevShowInDiscover: prevShowInDiscover,
          frozenPrevGhostMode: prevGhostMode,
          updatedAt: nowIso,
        },
        { merge: true }
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `user_private/${uid}`);
    }

    try {
      await updateDoc(userRef, {
        showInDiscover: false,
        isGhostMode: true,
        lastSeen: new Date(0).toISOString(),
      });
    } catch (err) {
      // Kullanıcı profili güncellenemezse özel dondurma bayrağını geri al
      try {
        await setDoc(
          privRef,
          {
            isFrozen: false,
            updatedAt: new Date().toISOString(),
          },
          { merge: true }
        );
      } catch {
        // geri alma hatasını yoksay
      }
      handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
    }

    await fbSignOut(auth);
    setCurrentUser(null);
    setProfile(null);
    setPrivateData(null);
    setUserStats(null);
    setFollowingSet(new Set());
    setAnnouncementsList([]);
    setReadAnnouncementIds([]);
    setPrivateNotifications([]);
    setIsNotificationsLoading(false);
    setIsPrivateDataLoaded(false);
    setIsAdmin(false);
    setNeedsProfileSetup(false);
  };

  const reactivateAccount = async (): Promise<void> => {
    if (!currentUser || !profile) {
      throw new Error('Oturum açılmamış.');
    }
    const uid = currentUser.uid;
    const nowIso = new Date().toISOString();
    const restoredShowInDiscover = privateData?.frozenPrevShowInDiscover ?? true;
    const restoredGhostMode = privateData?.frozenPrevGhostMode ?? false;

    const userRef = doc(db, 'users', uid);
    const privRef = doc(db, 'user_private', uid);

    try {
      await updateDoc(userRef, {
        showInDiscover: restoredShowInDiscover,
        isGhostMode: restoredGhostMode,
        lastSeen: restoredGhostMode ? new Date(0).toISOString() : nowIso,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
    }

    try {
      await setDoc(
        privRef,
        {
          uid,
          email: currentUser.email || '',
          isFrozen: false,
          reactivatedAt: nowIso,
          updatedAt: nowIso,
        },
        { merge: true }
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `user_private/${uid}`);
    }

    setProfile((prev) =>
      prev
        ? {
            ...prev,
            showInDiscover: restoredShowInDiscover,
            isGhostMode: restoredGhostMode,
            lastSeen: restoredGhostMode ? new Date(0).toISOString() : nowIso,
          }
        : null
    );
    setPrivateData((prev) =>
      prev
        ? {
            ...prev,
            isFrozen: false,
            reactivatedAt: nowIso,
            updatedAt: nowIso,
          }
        : null
    );
  };

  const clearDeletedUserLocalState = (uid: string, successMessage?: string) => {
    try {
      localStorage.removeItem(`fethiye_hidden_${uid}`);
      localStorage.removeItem(`fethiye_last_reads_${uid}`);
      localStorage.removeItem(`${DELETION_PENDING_KEY_PREFIX}${uid}`);
      clearPostRegistrationPhotoPromptPending(uid);
      const keysToRemove: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && key.startsWith(`fethiye_read_${uid}_`)) {
          keysToRemove.push(key);
        }
      }
      keysToRemove.forEach((k) => localStorage.removeItem(k));
    } catch {
      // localStorage erişim hatasını yoksay
    }
    void clearSecureCredentials();

    if (successMessage) {
      setDeletionSuccessMessage(successMessage);
    }
    setCurrentUser(null);
    setProfile(null);
    setPrivateData(null);
    setUserStats(null);
    setFollowingSet(new Set());
    setAnnouncementsList([]);
    setReadAnnouncementIds([]);
    setPrivateNotifications([]);
    setIsNotificationsLoading(false);
    setIsPrivateDataLoaded(false);
    setIsAdmin(false);
    setNeedsProfileSetup(false);
    setIsDeletionPending(false);
    setIsDeletionRunning(false);
    setHasLocalDeletionHint(false);
    setPendingDeletionInfo(null);
  };

  const reauthenticatePasswordUser = async (password: string): Promise<User> => {
    const user = auth.currentUser;
    if (!user) {
      throw new Error('Oturum bilgisi bulunamadı. Lütfen çıkış yapıp tekrar giriş yapın.');
    }
    if (isProtectedAccountUid(user.uid)) {
      throw new Error('Bu korunan hesap kalıcı olarak silinemez.');
    }

    const usesPassword = user.providerData?.some((p) => p.providerId === 'password');
    if (!usesPassword || !user.email) {
      throw new Error(
        'Bu hesap yalnızca Google ile giriş yaptığı için mevcut şifre doğrulaması yapılamıyor.'
      );
    }

    if (!password.trim()) {
      throw new Error('Lütfen mevcut hesap şifrenizi girin.');
    }

    try {
      const credential = EmailAuthProvider.credential(user.email, password);
      await reauthenticateWithCredential(user, credential);
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/wrong-password' || code === 'auth/invalid-credential') {
        throw new Error('Mevcut şifreniz hatalı. Lütfen kontrol edip tekrar deneyin.');
      }
      if (code === 'auth/too-many-requests') {
        throw new Error('Çok fazla hatalı deneme yapıldı. Lütfen birkaç dakika bekleyip tekrar deneyin.');
      }
      if (code === 'auth/requires-recent-login') {
        throw new Error('Güvenlik nedeniyle oturumunuzun yenilenmesi gerekiyor. Lütfen çıkış yapıp tekrar giriş yapın.');
      }
      if (code === 'auth/network-request-failed') {
        throw new Error('Ağ bağlantısı kurulamadı. Lütfen internet bağlantınızı kontrol edin.');
      }
      throw new Error((err as Error)?.message || 'Şifre doğrulanırken bir hata oluştu.');
    }

    await user.reload();
    await ensureFreshVerifiedToken(user);
    const activeUser = auth.currentUser || user;
    if (!activeUser.emailVerified) {
      throw new Error('Bu işlem için e-posta adresinizin doğrulanmış olması gerekir.');
    }
    return activeUser;
  };

  const runDeletionCleanupStages = async (
    user: User,
    fallbackReason: AccountDeletionReason,
    fallbackDetails?: string
  ): Promise<void> => {
    const uid = user.uid;
    if (isProtectedAccountUid(uid)) {
      throw new Error('Bu korunan hesap kalıcı olarak silinemez.');
    }

    const userRef = doc(db, 'users', uid);
    const privRef = doc(db, 'user_private', uid);
    const statsRef = doc(db, 'user_stats', uid);

    const commitDeletesInChunks = async (refs: ReturnType<typeof doc>[]) => {
      for (let i = 0; i < refs.length; i += 400) {
        const chunk = refs.slice(i, i + 400);
        const batch = writeBatch(db);
        chunk.forEach((ref) => batch.delete(ref));
        await batch.commit();
      }
    };

    const commitDeleteGroupsInChunks = async (
      groups: Array<Array<ReturnType<typeof doc>>>
    ) => {
      let currentBatchRefs: Array<ReturnType<typeof doc>> = [];
      for (const group of groups) {
        if (group.length === 0) continue;
        if (
          currentBatchRefs.length > 0 &&
          currentBatchRefs.length + group.length > 400
        ) {
          const batch = writeBatch(db);
          currentBatchRefs.forEach((ref) => batch.delete(ref));
          await batch.commit();
          currentBatchRefs = [];
        }
        currentBatchRefs.push(...group);
      }
      if (currentBatchRefs.length > 0) {
        const batch = writeBatch(db);
        currentBatchRefs.forEach((ref) => batch.delete(ref));
        await batch.commit();
      }
    };

    const isPermissionError = (err: unknown): boolean => {
      const code = (err as { code?: string })?.code || '';
      const msg = (err as Error)?.message || '';
      return code === 'permission-denied' || msg.includes('Missing or insufficient permissions');
    };

    const normalizeReason = (candidate?: string): AccountDeletionReason => {
      return (ACCOUNT_DELETION_REASONS as readonly string[]).includes(candidate || '')
        ? (candidate as AccountDeletionReason)
        : fallbackReason;
    };

    setIsDeletionRunning(true);
    let stage1LockedPriv: UserPrivate | null = null;

    try {
      // Aşama 1: Sunucuda deletionInProgress kilidini başlat ve users/{uid} + user_stats/{uid} belgelerini atomik sil
      const [userSnap, initialPrivSnap] = await Promise.all([getDoc(userRef), getDoc(privRef)]);
      let currentPriv = initialPrivSnap.exists() ? (initialPrivSnap.data() as UserPrivate) : null;

      if (userSnap.exists()) {
        if (!initialPrivSnap.exists()) {
          const cached = getLocalCache(uid);
          const seedIso = new Date().toISOString();
          const defaultPriv: UserPrivate = {
            uid,
            email: user.email || '',
            blockedUserIds: [],
            hiddenChatIds: cached.hiddenChatIds,
            lastReadTimes: cached.lastReadTimes,
            showReadReceipts: true,
            updatedAt: seedIso,
          };
          await setDoc(privRef, defaultPriv);
          currentPriv = defaultPriv;
        }

        const statsSnap = await getDoc(statsRef);
        const lockNowIso = new Date().toISOString();
        const cleanDetails = (fallbackDetails || '').trim().slice(0, 500);
        const lockReason = normalizeReason(fallbackReason);

        const coreProfileBatch = writeBatch(db);
        coreProfileBatch.update(privRef, {
          deletionInProgress: true,
          deletionStartedAt: lockNowIso,
          deletionReason: lockReason,
          ...(cleanDetails ? { deletionDetails: cleanDetails } : {}),
          updatedAt: lockNowIso,
        });
        coreProfileBatch.delete(userRef);
        if (statsSnap.exists()) {
          coreProfileBatch.delete(statsRef);
        }
        await coreProfileBatch.commit();

        writeLocalDeletionHint(uid, true);
        currentPriv = {
          ...(currentPriv || {
            uid,
            email: user.email || '',
            blockedUserIds: [],
            hiddenChatIds: [],
            lastReadTimes: {},
            showReadReceipts: true,
          }),
          deletionInProgress: true,
          deletionStartedAt: lockNowIso,
          deletionReason: lockReason,
          ...(cleanDetails ? { deletionDetails: cleanDetails } : {}),
          updatedAt: lockNowIso,
        };
        stage1LockedPriv = currentPriv;
      } else if (currentPriv?.deletionInProgress !== true) {
        throw new Error(
          'Sunucuda aktif profil veya silme kilidi kaydı bulunamadı.'
        );
      } else {
        writeLocalDeletionHint(uid, true);
        stage1LockedPriv = currentPriv;
      }

      // Aşama 2: Deterministik SHA-256 ID ile silme geri bildirimini ve deletionFeedbackSaved bayrağını atomik yaz
      const freshPrivSnap = await getDoc(privRef);
      const freshPriv = freshPrivSnap.exists() ? (freshPrivSnap.data() as UserPrivate) : currentPriv;
      if (freshPriv?.deletionFeedbackSaved !== true) {
        const feedbackId = await sha256Hex(`fethiye_del_v2:${uid}`);
        const effectiveReason = normalizeReason(freshPriv?.deletionReason);
        const effectiveDetails = ((freshPriv?.deletionDetails ?? fallbackDetails) || '')
          .trim()
          .slice(0, 500);
        const fbNowIso = new Date().toISOString();

        const feedbackBatch = writeBatch(db);
        feedbackBatch.set(doc(db, 'account_deletion_feedback', feedbackId), {
          id: feedbackId,
          reason: effectiveReason,
          ...(effectiveDetails ? { details: effectiveDetails } : {}),
          createdAt: fbNowIso,
        });
        feedbackBatch.update(privRef, {
          deletionFeedbackSaved: true,
          updatedAt: fbNowIso,
        });
        await feedbackBatch.commit();
      }

      // Aşama 3: Giden takip kayıtlarını atomik olarak sil ve hedef sayaçlarını tek seferlik düşür
      const outgoingFollowsSnap = await getDocs(
        query(collection(db, 'follows'), where('followerUid', '==', uid))
      );
      for (const followDoc of outgoingFollowsSnap.docs) {
        const followData = followDoc.data() as Partial<Follow>;
        const targetUid = followData.targetUid;
        if (!targetUid) continue;
        await atomicUnfollowByRef(doc(db, 'follows', followDoc.id), targetUid);
      }

      // Aşama 4: Kullanıcının yalnızca kendi gönderdiği mesajları sil (karşı tarafın mesajları korunur)
      const chatsSnap = await getDocs(
        query(collection(db, 'chats'), where('participantIds', 'array-contains', uid))
      );
      for (const chatDoc of chatsSnap.docs) {
        const ownMsgsSnap = await getDocs(
          query(collection(db, 'chats', chatDoc.id, 'messages'), where('senderId', '==', uid))
        );
        if (!ownMsgsSnap.empty) {
          const deleteGroups = ownMsgsSnap.docs.map((m) => {
            const data = m.data() as Record<string, unknown>;
            const isUnopenedOncePhoto =
              data.type === 'photo' &&
              data.photoMode === 'once' &&
              data.onceState === 'unopened';
            if (isUnopenedOncePhoto) {
              const payloadRef = doc(
                db,
                'chats',
                chatDoc.id,
                'messages',
                m.id,
                'payload',
                'data'
              );
              return [payloadRef, m.ref];
            }
            return [m.ref];
          });
          await commitDeleteGroupsInChunks(deleteGroups);
        }
      }

      // Aşama 5: Açık sohbetleri yeni mesajlara kalıcı olarak kapat
      for (const chatDoc of chatsSnap.docs) {
        const chatData = chatDoc.data() as Partial<Chat>;
        if (chatData.status !== 'closed') {
          await updateDoc(chatDoc.ref, {
            status: 'closed',
            ...(chatData.lastSenderId === uid ? { lastMessage: 'Bu hesap silindi' } : {}),
          });
        }
      }

      // Aşama 6: Gelen takip kayıtlarını sil
      const incomingFollowsSnap = await getDocs(
        query(collection(db, 'follows'), where('targetUid', '==', uid))
      );
      if (!incomingFollowsSnap.empty) {
        await commitDeletesInChunks(incomingFollowsSnap.docs.map((f) => f.ref));
      }

      // Aşama 7: Genel duyuru okunma kayıtlarını sil
      const readsSnap = await getDocs(
        query(
          collection(db, 'user_private', uid, 'announcementReads'),
          where('userId', '==', uid)
        )
      );
      if (!readsSnap.empty) {
        await commitDeletesInChunks(readsSnap.docs.map((r) => r.ref));
      }

      // Kayıtlı FCM push bildirim tokenlarını ve Firebase Storage profil fotoğraflarını temizle
      await deleteAllUserFcmTokens(uid);
      await deleteUserProfilePhotosFolder(uid);

      // Aşama 8: Rezerve edilmiş kullanıcı adını, genel/sohbet-bazlı anonim takma adları, user_private belgesini ve Firebase Authentication hesabını sil
      const usernamesSnap = await getDocs(
        query(collection(db, 'usernames'), where('uid', '==', uid))
      );

      const aliasCandidates = new Set<string>();
      const globalAliasCandidate =
        freshPriv?.anonymousAlias ||
        stage1LockedPriv?.anonymousAlias ||
        currentPriv?.anonymousAlias ||
        privateData?.anonymousAlias;
      if (isValidAnonymousAlias(globalAliasCandidate)) {
        aliasCandidates.add(globalAliasCandidate);
      }
      chatsSnap.docs.forEach((chatDoc) => {
        const cData = chatDoc.data() as Partial<Chat>;
        const perChatAlias = cData.participantAnonIdentities?.[uid]?.alias;
        if (isValidAnonymousAlias(perChatAlias)) {
          aliasCandidates.add(perChatAlias);
        }
        if (cData.starterUserId === uid && isValidAnonymousAlias(cData.starterAnonAlias)) {
          aliasCandidates.add(cData.starterAnonAlias);
        }
      });

      const aliasDocRefsToDelete: Array<ReturnType<typeof doc>> = [];
      for (const candidate of aliasCandidates) {
        try {
          const aliasRef = doc(db, 'anonymous_aliases', candidate);
          const aliasSnap = await getDoc(aliasRef);
          if (aliasSnap.exists() && aliasSnap.data()?.uid === uid) {
            aliasDocRefsToDelete.push(aliasRef);
          }
        } catch {
          // Devam et
        }
      }

      const prePrivBatchAliasRefs = aliasDocRefsToDelete.slice(0, 350);
      const remainingAliasRefs = aliasDocRefsToDelete.slice(350);

      const finalBatch = writeBatch(db);
      usernamesSnap.docs.forEach((uDoc) => finalBatch.delete(uDoc.ref));
      prePrivBatchAliasRefs.forEach((aRef) => finalBatch.delete(aRef));
      finalBatch.delete(privRef);
      await finalBatch.commit();

      if (remainingAliasRefs.length > 0) {
        await commitDeletesInChunks(remainingAliasRefs);
      }

      await user.delete();
      clearDeletedUserLocalState(uid, 'Hesabınız başarıyla silindi.');
    } catch (err: unknown) {
      if (stage1LockedPriv) {
        setProfile(null);
        setUserStats(null);
        setIsDeletionPending(true);
        setNeedsProfileSetup(false);
        setPrivateData(stage1LockedPriv);
        setPendingDeletionInfo({
          reason: stage1LockedPriv.deletionReason,
          startedAt: stage1LockedPriv.deletionStartedAt,
        });
      }
      if (isPermissionError(err)) {
        throw new Error(
          'Hesap silme işlemi Firestore güvenlik kuralları nedeniyle tamamlanamadı. Lütfen güncel kuralların dağıtıldığından emin olun veya tekrar deneyin.'
        );
      }
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/requires-recent-login') {
        throw new Error(
          'Güvenlik nedeniyle oturumunuzun yenilenmesi gerekiyor. Lütfen şifrenizi tekrar doğrulayın.'
        );
      }
      throw new Error((err as Error)?.message || 'Hesap silinirken beklenmeyen bir hata oluştu.');
    } finally {
      setIsDeletionRunning(false);
    }
  };

  const deleteAccount = async (
    password: string,
    reason: AccountDeletionReason,
    details?: string
  ): Promise<void> => {
    const activeUser = await reauthenticatePasswordUser(password);
    await runDeletionCleanupStages(activeUser, reason, details);
  };

  const resumeAccountDeletion = async (password: string): Promise<void> => {
    const activeUser = await reauthenticatePasswordUser(password);
    const privSnap = await getDoc(doc(db, 'user_private', activeUser.uid));
    if (!privSnap.exists() || privSnap.data()?.deletionInProgress !== true) {
      await fetchUserData(activeUser);
      throw new Error('Sunucuda devam eden bir hesap silme işlemi bulunamadı.');
    }
    const reasonCandidate = privSnap.data()?.deletionReason as string | undefined;
    const validReason: AccountDeletionReason = (ACCOUNT_DELETION_REASONS as readonly string[]).includes(
      reasonCandidate || ''
    )
      ? (reasonCandidate as AccountDeletionReason)
      : 'Diğer';
    const savedDetails = privSnap.data()?.deletionDetails as string | undefined;
    await runDeletionCleanupStages(activeUser, validReason, savedDetails);
  };

  const deleteOrphanAuthAccount = async (password: string): Promise<void> => {
    const activeUser = await reauthenticatePasswordUser(password);
    const uid = activeUser.uid;
    const [userSnap, privSnap] = await Promise.all([
      getDoc(doc(db, 'users', uid)),
      getDoc(doc(db, 'user_private', uid)),
    ]);

    if (userSnap.exists()) {
      await fetchUserData(activeUser);
      throw new Error(
        'Bu hesabın aktif bir kullanıcı profili bulunuyor. Lütfen Ayarlar > Hesabı Sil bölümünü kullanın.'
      );
    }

    if (privSnap.exists() && privSnap.data()?.deletionInProgress === true) {
      await fetchUserData(activeUser);
      throw new Error(
        'Sunucuda devam eden bir hesap silme kaydı tespit edildi. Lütfen kurtarma ekranından temizliği tamamlayın.'
      );
    }

    try {
      await activeUser.delete();
      clearDeletedUserLocalState(uid);
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/requires-recent-login') {
        throw new Error(
          'Güvenlik nedeniyle oturumunuzun yenilenmesi gerekiyor. Lütfen tekrar giriş yapıp deneyin.'
        );
      }
      throw new Error((err as Error)?.message || 'Giriş hesabı silinemedi. Lütfen tekrar deneyin.');
    }
  };

  const acceptCurrentTerms = async (): Promise<void> => {
    const activeUser = auth.currentUser || currentUser;
    if (!activeUser) {
      throw new Error('Oturum açılmamış.');
    }

    const uid = activeUser.uid;
    const nowIso = new Date().toISOString();
    const privRef = doc(db, 'user_private', uid);

    try {
      await setDoc(
        privRef,
        {
          uid,
          email: activeUser.email || privateData?.email || '',
          termsAcceptedVersion: CURRENT_TERMS_VERSION,
          termsAcceptedAt: nowIso,
          updatedAt: nowIso,
        },
        { merge: true }
      );

      setPrivateData((prev) =>
        prev
          ? {
              ...prev,
              termsAcceptedVersion: CURRENT_TERMS_VERSION,
              termsAcceptedAt: nowIso,
              updatedAt: nowIso,
            }
          : {
              uid,
              email: activeUser.email || '',
              blockedUserIds: [],
              hiddenChatIds: [],
              showReadReceipts: true,
              termsAcceptedVersion: CURRENT_TERMS_VERSION,
              termsAcceptedAt: nowIso,
              updatedAt: nowIso,
            }
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `user_private/${uid}`);
    }
  };

  const logout = async () => {
    try {
      if (currentUser && profile && !profile.isGhostMode && !privateData?.isFrozen && !isDeletionPending) {
        try {
          await updateDoc(doc(db, 'users', currentUser.uid), {
            lastSeen: new Date(0).toISOString(),
          });
        } catch {
          // Çıkış yaparken durum güncelleme hatasını yoksay
        }
      }
    } catch {
      // yoksay
    }
    await unregisterPushTokenOnLogout(currentUser?.uid);
    await fbSignOut(auth);
    setCurrentUser(null);
    setProfile(null);
    setPrivateData(null);
    setUserStats(null);
    setFollowingSet(new Set());
    setAnnouncementsList([]);
    setReadAnnouncementIds([]);
    setPrivateNotifications([]);
    setIsNotificationsLoading(false);
    setIsPrivateDataLoaded(false);
    setIsAdmin(false);
    setNeedsProfileSetup(false);
    setIsDeletionPending(false);
    setHasLocalDeletionHint(false);
    setPendingDeletionInfo(null);
    setPendingPhotoPromptUid(null);
  };

  const ensureAnonymousIdentity = useCallback(async () => {
    const uid = auth.currentUser?.uid || currentUser?.uid;
    if (!uid || uid === ADMIN_UID) return null;
    if (privateData && isValidAnonymousAlias(privateData.anonymousAlias)) {
      return {
        anonymousAlias: privateData.anonymousAlias,
        anonymousAvatarColor: privateData.anonymousAvatarColor || 'Turkuaz Ölüdeniz',
        anonymousAvatarIcon: privateData.anonymousAvatarIcon || 'Ghost',
      };
    }

    const claimed = await claimUniqueAnonymousAlias(uid, {
      seedPrivateData: {
        email: auth.currentUser?.email || currentUser?.email || '',
        blockedUserIds: privateData?.blockedUserIds || [],
        hiddenChatIds: privateData?.hiddenChatIds || [],
        lastReadTimes: privateData?.lastReadTimes || {},
        showReadReceipts: privateData?.showReadReceipts ?? true,
      },
    });

    setPrivateData((prev) =>
      prev
        ? {
            ...prev,
            anonymousAlias: claimed.anonymousAlias,
            anonymousAvatarColor: claimed.anonymousAvatarColor,
            anonymousAvatarIcon: claimed.anonymousAvatarIcon,
          }
        : {
            uid,
            email: auth.currentUser?.email || currentUser?.email || '',
            blockedUserIds: [],
            hiddenChatIds: [],
            showReadReceipts: true,
            anonymousAlias: claimed.anonymousAlias,
            anonymousAvatarColor: claimed.anonymousAvatarColor,
            anonymousAvatarIcon: claimed.anonymousAvatarIcon,
            updatedAt: new Date().toISOString(),
          }
    );

    return {
      anonymousAlias: claimed.anonymousAlias,
      anonymousAvatarColor: claimed.anonymousAvatarColor,
      anonymousAvatarIcon: claimed.anonymousAvatarIcon,
    };
  }, [currentUser?.uid, currentUser?.email, privateData]);

  return (
    <AuthContext.Provider
      value={{
        currentUser,
        profile,
        privateData,
        userStats,
        isAdmin,
        isLoading,
        isPrivateDataLoaded,
        isEmailVerified: !!currentUser?.emailVerified,
        needsProfileSetup,
        isDeletionPending,
        hasLocalDeletionHint,
        pendingDeletionInfo,
        deletionSuccessMessage,
        clearDeletionSuccessMessage: () => setDeletionSuccessMessage(null),
        blockedUserIds: privateData?.blockedUserIds || [],
        hiddenChatIds: privateData?.hiddenChatIds || [],
        lastReadTimes: privateData?.lastReadTimes || {},
        showReadReceipts: privateData?.showReadReceipts ?? true,
        followingSet,
        isFollowing,
        followUser,
        unfollowUser,
        refreshFollowing,
        refreshUserStats,
        toggleFollowersVisibility,
        getFollowingProfiles,
        getBlockedProfiles,
        markChatAsRead,
        hideChat,
        unhideChat,
        registerWithEmail,
        loginWithEmail,
        sendVerificationEmail,
        reloadUserVerification,
        completeProfileSetup,
        updateUserProfile,
        toggleGhostMode,
        toggleShowInDiscover,
        toggleShowReadReceipts,
        blockUser,
        unblockUser,
        checkUsernameAvailable,
        hasPasswordProvider,
        changePassword,
        sendPasswordReset,
        isAccountFrozen: Boolean(privateData?.isFrozen),
        freezeAccount,
        reactivateAccount,
        deleteAccount,
        resumeAccountDeletion,
        deleteOrphanAuthAccount,
        announcementsList,
        readAnnouncementIds,
        privateNotifications,
        isNotificationsLoading,
        hasUnreadNotifications,
        markAnnouncementAsRead,
        markNotificationAsRead,
        markAllNotificationsAsRead,
        ensureAnonymousIdentity,
        hasAcceptedTerms,
        acceptCurrentTerms,
        shouldShowPostRegistrationPhotoPrompt: Boolean(
          currentUser?.uid &&
            pendingPhotoPromptUid === currentUser.uid &&
            !hasUserCustomProfilePhoto(profile)
        ),
        dismissPostRegistrationPhotoPrompt: () => {
          const uid = auth.currentUser?.uid || currentUser?.uid || pendingPhotoPromptUid;
          if (uid) {
            clearPostRegistrationPhotoPromptPending(uid);
          }
          setPendingPhotoPromptUid(null);
        },
        refreshProfile: async () => {
          const active = auth.currentUser || currentUser;
          if (active) {
            await fetchUserData(active);
          }
        },
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within an AuthProvider');
  return context;
};
