/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import { Capacitor } from '@capacitor/core';
import { collection, doc, getDoc, onSnapshot, query, where } from 'firebase/firestore';
import { db, ADMIN_UID, ADMIN_DISPLAY_USERNAME, getDisplayUsername } from './firebase';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AppLockProvider, useAppLock } from './context/AppLockContext';
import { ThemeProvider } from './context/ThemeContext';
import { DeviceFrame } from './components/DeviceFrame';
import { PinLockScreen } from './components/PinLockScreen';
import { Navbar } from './components/Navbar';
import { BottomNav, TabType } from './components/BottomNav';
import { syncGlobalBannerState } from './utils/admob';
import { AuthView } from './views/AuthView';
import { ChatsListView } from './views/ChatsListView';
import { ChatRoomView } from './views/ChatRoomView';
import { DiscoverView } from './views/DiscoverView';
import { AnnouncementsView } from './views/AnnouncementsView';
import { FollowingView } from './views/FollowingView';
import { ProfileView } from './views/ProfileView';
import { SettingsView } from './views/SettingsView';
import { AdminView } from './views/AdminView';
import { VerifyEmailView } from './views/VerifyEmailView';
import { BanAppealSection } from './components/BanAppealSection';
import { TermsAcceptanceGate } from './components/TermsConsent';
import { PostRegistrationPhotoPrompt } from './components/PostRegistrationPhotoPrompt';
import { ShieldAlert, PauseCircle, Loader2, LogOut, AlertCircle, Trash2, Lock, Eye, EyeOff } from 'lucide-react';
import { Chat, UserProfile } from './types';
import {
  addNotificationTapListener,
  cancelChatNotification,
  consumePendingNotificationChatId,
  formatSafeNotificationPreview,
  showIncomingMessageNotification,
} from './utils/localNotifications';
import {
  clearDeliveredPushNotificationsForChat,
  initPushNotificationsForUser,
  isPushRegistrationActiveForUid,
} from './utils/pushNotifications';
import {
  getParticipantChatAnonIdentity,
  isUserAnonymousToViewer,
  isValidAnonymousAlias,
} from './utils/anonymousIdentity';

interface ActiveChatState {
  chatId: string;
  partner?: UserProfile;
  isPending?: boolean;
}

function MainApp() {
  const {
    currentUser,
    profile,
    isLoading,
    needsProfileSetup,
    isDeletionPending,
    pendingDeletionInfo,
    hasPasswordProvider,
    resumeAccountDeletion,
    isAccountFrozen,
    reactivateAccount,
    blockedUserIds,
    hiddenChatIds,
    lastReadTimes,
    isPrivateDataLoaded,
    hasAcceptedTerms,
    acceptCurrentTerms,
    shouldShowPostRegistrationPhotoPrompt,
    dismissPostRegistrationPhotoPrompt,
    updateUserProfile,
    refreshProfile,
    logout,
  } = useAuth();
  const { isAppLockLoaded, isAppLocked } = useAppLock();
  const [currentTab, setCurrentTab] = useState<TabType>('chats');
  const [activeChat, setActiveChat] = useState<ActiveChatState | null>(null);
  const [unreadTotal, setUnreadTotal] = useState<number>(0);
  const [isReactivating, setIsReactivating] = useState(false);
  const [reactivateError, setReactivateError] = useState<string | null>(null);
  const [resumePassword, setResumePassword] = useState('');
  const [showResumePassword, setShowResumePassword] = useState(false);
  const [isResumingDeletion, setIsResumingDeletion] = useState(false);
  const [resumeError, setResumeError] = useState<string | null>(null);

  const activeChatIdRef = useRef<string | null>(null);
  const blockedUserIdsRef = useRef<string[]>(blockedUserIds);
  const hiddenChatIdsRef = useRef<string[]>(hiddenChatIds);
  const lastReadTimesRef = useRef<Record<string, string>>(lastReadTimes);
  const isPrivateDataLoadedRef = useRef<boolean>(isPrivateDataLoaded);
  const notifiedMessageIdsRef = useRef<Set<string>>(new Set());
  const partnerUsernameCacheRef = useRef<Record<string, string>>({});

  useEffect(() => {
    activeChatIdRef.current = activeChat?.chatId || null;
  }, [activeChat?.chatId]);

  useEffect(() => {
    blockedUserIdsRef.current = blockedUserIds;
  }, [blockedUserIds]);

  useEffect(() => {
    hiddenChatIdsRef.current = hiddenChatIds;
  }, [hiddenChatIds]);

  useEffect(() => {
    lastReadTimesRef.current = lastReadTimes;
  }, [lastReadTimes]);

  useEffect(() => {
    isPrivateDataLoadedRef.current = isPrivateDataLoaded;
  }, [isPrivateDataLoaded]);

  const isReadyForChatNotifications = Boolean(
    currentUser &&
      currentUser.emailVerified &&
      !isLoading &&
      isPrivateDataLoaded &&
      hasAcceptedTerms &&
      !needsProfileSetup &&
      !isDeletionPending &&
      !profile?.isBanned &&
      !isAccountFrozen
  );

  const isMainShellEligible = isReadyForChatNotifications && isAppLockLoaded;
  const isGlobalBannerVisible = isMainShellEligible && !isAppLocked && !activeChat;

  useEffect(() => {
    void syncGlobalBannerState({
      eligible: isMainShellEligible,
      visible: isGlobalBannerVisible,
    });
  }, [isMainShellEligible, isGlobalBannerVisible]);

  // Kullanıcı ilgili sohbet odasını açtığında o sohbete ait yerel ve FCM bildirimlerini temizle
  useEffect(() => {
    if (activeChat?.chatId) {
      void cancelChatNotification(activeChat.chatId);
      void clearDeliveredPushNotificationsForChat(activeChat.chatId);
    }
  }, [activeChat?.chatId]);

  // Android FCM token kaydını başlat ve bildirime tıklandığında ilgili chatId sohbet odasına yönlendir
  useEffect(() => {
    if (!isReadyForChatNotifications || !currentUser?.uid) return;

    const openChatFromNotification = (chatId: string) => {
      if (!chatId) return;
      setCurrentTab('chats');
      setActiveChat((prev) => (prev?.chatId === chatId ? prev : { chatId, isPending: false }));
      void cancelChatNotification(chatId);
      void clearDeliveredPushNotificationsForChat(chatId);
    };

    const cleanupPush = initPushNotificationsForUser({
      uid: currentUser.uid,
      onTapChat: openChatFromNotification,
    });

    void consumePendingNotificationChatId().then((pendingChatId) => {
      if (pendingChatId) {
        openChatFromNotification(pendingChatId);
      }
    });

    const unsubscribeTap = addNotificationTapListener((tappedChatId) => {
      openChatFromNotification(tappedChatId);
    });

    return () => {
      cleanupPush();
      unsubscribeTap();
    };
  }, [isReadyForChatNotifications, currentUser?.uid]);

  useEffect(() => {
    notifiedMessageIdsRef.current.clear();
    partnerUsernameCacheRef.current = {};
  }, [currentUser?.uid]);

  useEffect(() => {
    if (!isReadyForChatNotifications || !currentUser?.uid) return;
    if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== 'android') {
      return;
    }

    const uid = currentUser.uid;

    let isDisposed = false;
    let hasInitialChatsLoaded = false;
    const listenerStartMs = Date.now();
    const messageUnsubs = new Map<string, () => void>();
    const chatMetaMap = new Map<string, Chat>();

    const resolveSenderUsername = async (
      chat: Chat | undefined,
      senderId: string
    ): Promise<string> => {
      if (senderId === ADMIN_UID) {
        return ADMIN_DISPLAY_USERNAME;
      }

      if (chat && isUserAnonymousToViewer(chat, senderId, uid)) {
        const senderAnon = getParticipantChatAnonIdentity(chat, senderId);
        if (senderAnon?.alias && isValidAnonymousAlias(senderAnon.alias)) {
          return senderAnon.alias;
        }
        const fallbackAlias =
          senderId === chat.starterUserId ? chat.starterAnonAlias : undefined;
        if (fallbackAlias && isValidAnonymousAlias(fallbackAlias)) {
          return fallbackAlias;
        }
        return 'fethiyeanon';
      }

      if (!chat) {
        return 'Anonim';
      }

      if (partnerUsernameCacheRef.current[senderId]) {
        return partnerUsernameCacheRef.current[senderId];
      }

      if (!chat.isAnonymousChat && chat?.participantIds && chat?.participantUsernames) {
        const idx = chat.participantIds.indexOf(senderId);
        const rawFromChat = idx >= 0 ? chat.participantUsernames[idx] : undefined;
        if (rawFromChat && !rawFromChat.includes('@') && !isValidAnonymousAlias(rawFromChat)) {
          partnerUsernameCacheRef.current[senderId] = rawFromChat;
          return rawFromChat;
        }
      }

      try {
        const userSnap = await getDoc(doc(db, 'users', senderId));
        if (userSnap.exists()) {
          const uname = (userSnap.data()?.username as string) || '';
          if (uname && !uname.includes('@')) {
            partnerUsernameCacheRef.current[senderId] = uname;
            return uname;
          }
        }
      } catch {
        // Profil okunamazsa anonim başlık kullan
      }

      return 'Anonim';
    };

    const attachMessagesListener = (chatId: string, isNewlyAddedChat: boolean) => {
      if (messageUnsubs.has(chatId)) return;

      let isFirstMessagesSnap = true;
      const msgsRef = collection(db, 'chats', chatId, 'messages');

      const unsub = onSnapshot(
        msgsRef,
        (snap) => {
          if (isDisposed) return;

          const processCandidateMessage = async (
            msgId: string,
            data: Record<string, unknown>
          ) => {
            if (notifiedMessageIdsRef.current.has(msgId)) return;
            notifiedMessageIdsRef.current.add(msgId);

            const senderId = (data.senderId as string) || '';
            if (!senderId || senderId === uid) return;

            // Kullanıcı zaten mesajın geldiği sohbet odasındaysa bildirim gösterme (çift ses engellenir)
            if (activeChatIdRef.current === chatId) return;

            const latestChat = chatMetaMap.get(chatId);
            if (latestChat?.status === 'closed') return;
            if (blockedUserIdsRef.current.includes(senderId)) return;
            if (hiddenChatIdsRef.current.includes(chatId)) return;

            // Okunmuş mesajlar için bildirim oluşturma
            if (data.status === 'read' || Boolean(data.readAt)) return;
            const createdAt = (data.createdAt as string) || '';
            const lastRead = lastReadTimesRef.current[chatId] || '';
            if (lastRead && createdAt && createdAt <= lastRead) return;

            const senderUsername = await resolveSenderUsername(latestChat, senderId);
            if (isDisposed || activeChatIdRef.current === chatId) return;

            if (
              typeof document !== 'undefined' &&
              document.visibilityState !== 'visible' &&
              isPushRegistrationActiveForUid(uid)
            ) {
              return;
            }

            const body = formatSafeNotificationPreview({
              type: (data.type as string) || '',
              photoMode: data.photoMode as string | undefined,
              content:
                (data.content as string) || (data.audioUrl as string) || '',
            });

            await showIncomingMessageNotification({
              chatId,
              senderUsername,
              body,
            });
          };

          if (isFirstMessagesSnap) {
            isFirstMessagesSnap = false;

            if (!isNewlyAddedChat) {
              snap.docs.forEach((d) => {
                notifiedMessageIdsRef.current.add(d.id);
              });
              return;
            }

            // Uygulama açıkken yeni başlatılan bir sohbetse yalnızca yeni ve okunmamış mesajı bildir
            let newestCandidate: { id: string; data: Record<string, unknown>; ts: number } | null = null;
            snap.docs.forEach((d) => {
              const data = d.data() as Record<string, unknown>;
              const createdAtStr = (data.createdAt as string) || '';
              const createdMs = createdAtStr ? new Date(createdAtStr).getTime() : 0;
              const isRecent = !createdMs || createdMs >= listenerStartMs - 120000;
              if (
                isRecent &&
                data.senderId &&
                data.senderId !== uid &&
                data.status !== 'read' &&
                !data.readAt
              ) {
                if (!newestCandidate || createdMs >= newestCandidate.ts) {
                  newestCandidate = { id: d.id, data, ts: createdMs };
                }
              }
            });

            snap.docs.forEach((d) => {
              if (newestCandidate?.id !== d.id) {
                notifiedMessageIdsRef.current.add(d.id);
              }
            });

            if (newestCandidate) {
              const chosen = newestCandidate as {
                id: string;
                data: Record<string, unknown>;
              };
              void processCandidateMessage(chosen.id, chosen.data);
            }
            return;
          }

          snap.docChanges().forEach((change) => {
            if (change.type !== 'added') return;
            const d = change.doc;
            void processCandidateMessage(d.id, d.data() as Record<string, unknown>);
          });
        },
        (err) => {
          console.warn(`Bildirim mesaj dinleyici uyarısı (${chatId}):`, err);
        }
      );

      messageUnsubs.set(chatId, unsub);
    };

    const chatsQuery = query(
      collection(db, 'chats'),
      where('participantIds', 'array-contains', uid)
    );

    const unsubscribeChats = onSnapshot(
      chatsQuery,
      (snap) => {
        if (isDisposed) return;

        const activeChatIds = new Set<string>();

        snap.docs.forEach((d) => {
          const c = { id: d.id, ...d.data() } as Chat;
          const partnerId = c.participantIds?.find((id) => id !== uid);
          const isBlocked = Boolean(
            partnerId && blockedUserIdsRef.current.includes(partnerId)
          );
          const isBlockedByPartner =
            Array.isArray(c.blockedByUserIds) && c.blockedByUserIds.includes(uid);
          const isHidden = hiddenChatIdsRef.current.includes(c.id);
          const isClosed = c.status === 'closed';

          if (isBlocked || isHidden || isClosed || isBlockedByPartner) {
            return;
          }

          activeChatIds.add(c.id);
          chatMetaMap.set(c.id, c);

          if (!messageUnsubs.has(c.id)) {
            attachMessagesListener(c.id, hasInitialChatsLoaded);
          }
        });

        // Artık aktif olmayan / kapatılan / gizlenen sohbetlerin dinleyicilerini temizle
        Array.from(messageUnsubs.keys()).forEach((existingChatId) => {
          if (!activeChatIds.has(existingChatId)) {
            const unsub = messageUnsubs.get(existingChatId);
            unsub?.();
            messageUnsubs.delete(existingChatId);
            chatMetaMap.delete(existingChatId);
          }
        });

        hasInitialChatsLoaded = true;
      },
      (err) => {
        console.warn('Bildirim sohbet listesi dinleyici uyarısı:', err);
      }
    );

    return () => {
      isDisposed = true;
      unsubscribeChats();
      messageUnsubs.forEach((unsub) => unsub());
      messageUnsubs.clear();
      chatMetaMap.clear();
    };
  }, [isReadyForChatNotifications, currentUser?.uid, blockedUserIds, hiddenChatIds]);

  if (isLoading || !isAppLockLoaded) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center bg-slate-900 text-white p-6">
        <div className="w-10 h-10 border-3 border-teal-500 border-t-transparent rounded-full animate-spin mb-4" />
        <h2 className="text-base font-extrabold tracking-tight">Fethiye Anonim Sohbet</h2>
        <p className="text-xs text-slate-400 mt-1">Yükleniyor...</p>
      </div>
    );
  }

  // 1. Not logged in -> Show login/register view
  if (!currentUser) {
    return <AuthView />;
  }

  // 2. Logged in, but email is NOT verified -> Block access and show dedicated verification screen
  if (!currentUser.emailVerified) {
    return <VerifyEmailView />;
  }

  // 3. Server-verified incomplete account deletion -> Show recovery screen
  if (isDeletionPending) {
    const handleResumeDeletion = async (e: React.FormEvent) => {
      e.preventDefault();
      if (isResumingDeletion) return;
      if (!hasPasswordProvider) {
        setResumeError(
          'Bu hesap yalnızca Google ile giriş yaptığı için şifre doğrulaması yapılamıyor.'
        );
        return;
      }
      if (!resumePassword.trim()) {
        setResumeError('Lütfen mevcut hesap şifrenizi girin.');
        return;
      }

      setResumeError(null);
      setIsResumingDeletion(true);
      try {
        await resumeAccountDeletion(resumePassword);
        setResumePassword('');
      } catch (err: unknown) {
        const msg = (err as Error)?.message || '';
        setResumeError(
          msg && !msg.startsWith('{')
            ? msg
            : 'Hesap silme işlemi tamamlanamadı. Lütfen tekrar deneyin.'
        );
      } finally {
        setIsResumingDeletion(false);
      }
    };

    return (
      <div className="flex-1 flex flex-col items-center justify-center p-6 bg-slate-50 dark:bg-slate-950 overflow-y-auto">
        <div className="bg-white dark:bg-slate-900 rounded-3xl p-6 max-w-sm w-full border border-slate-100 dark:border-slate-800 shadow-lg space-y-4">
          <div className="w-16 h-16 rounded-3xl bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400 flex items-center justify-center mx-auto">
            <Trash2 className="w-8 h-8" />
          </div>

          <div className="space-y-1.5 text-center">
            <h2 className="text-lg font-black text-slate-800 dark:text-slate-100">Yarım Kalan Hesap Silme İşlemi</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Hesabınız için sunucuda başlatılmış ancak henüz tamamlanmamış bir kalıcı silme işlemi bulunuyor. Kalan verilerinizi temizleyip hesabınızı tamamen kapatmak için mevcut şifrenizi doğrulayın.
            </p>
            {pendingDeletionInfo?.reason && (
              <p className="text-[11px] text-slate-400 dark:text-slate-500 pt-1">
                Kayıtlı neden: <span className="font-semibold text-slate-600 dark:text-slate-300">{pendingDeletionInfo.reason}</span>
              </p>
            )}
          </div>

          {!hasPasswordProvider && (
            <div className="p-3 rounded-2xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 text-amber-800 dark:text-amber-300 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 flex-shrink-0 mt-0.5" />
              <span>
                Bu hesap yalnızca Google ile giriş yaptığı için şifre doğrulaması yapılamıyor.
              </span>
            </div>
          )}

          <form onSubmit={handleResumeDeletion} className="space-y-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                Mevcut Şifre
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-2.5" />
                <input
                  type={showResumePassword ? 'text' : 'password'}
                  value={resumePassword}
                  onChange={(e) => {
                    setResumePassword(e.target.value);
                    if (resumeError) setResumeError(null);
                  }}
                  disabled={isResumingDeletion || !hasPasswordProvider}
                  placeholder="Mevcut şifrenizi girin"
                  className="w-full pl-9 pr-10 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:bg-white dark:focus:bg-slate-800 text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:ring-2 focus:ring-rose-500 outline-none disabled:opacity-60"
                />
                <button
                  type="button"
                  disabled={isResumingDeletion}
                  onClick={() => setShowResumePassword((prev) => !prev)}
                  className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600 dark:text-slate-500 dark:hover:text-slate-300 cursor-pointer"
                  title={showResumePassword ? 'Şifreyi gizle' : 'Şifreyi göster'}
                >
                  {showResumePassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {resumeError && (
              <div className="p-3 rounded-2xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs flex items-start gap-2">
                <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                <span className="leading-snug">{resumeError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={isResumingDeletion || !hasPasswordProvider}
              className="w-full py-3 rounded-2xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-xs transition-colors active:scale-98 cursor-pointer disabled:opacity-50"
            >
              {isResumingDeletion ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Temizleniyor ve Siliniyor...</span>
                </>
              ) : (
                <span>Silme İşlemini Tamamla</span>
              )}
            </button>
          </form>

          <button
            type="button"
            disabled={isResumingDeletion}
            onClick={logout}
            className="w-full py-3 rounded-2xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
          >
            <LogOut className="w-4 h-4" />
            <span>Çıkış Yap</span>
          </button>
        </div>
      </div>
    );
  }

  // 4. Verified, but profile setup needed (e.g. Google sign-in without username)
  if (needsProfileSetup) {
    return <AuthView />;
  }

  // If user account has been banned by the admin
  if (profile?.isBanned) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-6 text-center bg-slate-900 text-white overflow-y-auto">
        <div className="w-16 h-16 rounded-3xl bg-rose-500/20 text-rose-500 flex items-center justify-center mb-4 flex-shrink-0">
          <ShieldAlert className="w-8 h-8" />
        </div>
        <h2 className="text-xl font-black text-rose-400">Hesabınız Askıya Alındı</h2>
        <p className="text-xs text-slate-300 max-w-xs mt-2 leading-relaxed">
          Topluluk kurallarını ve güvenlik ilkelerimizi ihlal ettiğiniz tespit edildiği için Fethiye Anonim Sohbet hesabınız yönetici tarafından yasaklanmıştır.
        </p>
        <BanAppealSection
          userId={currentUser?.uid || profile.uid}
          username={profile.username}
          onRefreshProfile={refreshProfile}
        />
        <button
          onClick={logout}
          className="mt-5 px-6 py-2.5 bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs rounded-xl shadow-md transition-colors cursor-pointer flex-shrink-0"
        >
          Çıkış Yap
        </button>
      </div>
    );
  }

  // If user account has been frozen by the owner
  if (isAccountFrozen) {
    const handleReactivate = async () => {
      if (isReactivating) return;
      setReactivateError(null);
      setIsReactivating(true);
      try {
        await reactivateAccount();
      } catch (err: unknown) {
        console.error('Reactivate account error:', err);
        setReactivateError(
          (err as Error)?.message && !(err as Error).message.startsWith('{')
            ? (err as Error).message
            : 'Hesap yeniden etkinleştirilemedi. Lütfen tekrar deneyin.'
        );
      } finally {
        setIsReactivating(false);
      }
    };

    return (
      <div className="flex-1 flex flex-col items-center justify-center p-6 text-center bg-slate-50 dark:bg-slate-950">
        <div className="bg-white dark:bg-slate-900 rounded-3xl p-6 max-w-sm w-full border border-slate-100 dark:border-slate-800 shadow-lg space-y-4">
          <div className="w-16 h-16 rounded-3xl bg-amber-50 dark:bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center mx-auto">
            <PauseCircle className="w-8 h-8" />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-lg font-black text-slate-800 dark:text-slate-100">Hesabınız Dondurulmuş</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              <span className="font-bold text-slate-700 dark:text-slate-200">@{getDisplayUsername(currentUser?.uid || profile?.uid, profile?.username, 'kullanici')}</span> hesabınız dondurulmuş durumda. Profiliniz Keşfet ve aramada gizlidir, çevrimiçi durumunuz görünmez ve tüm verileriniz korunmaktadır.
            </p>
          </div>

          {reactivateError && (
            <div className="p-3 rounded-2xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2 text-left">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>{reactivateError}</span>
            </div>
          )}

          <div className="space-y-2.5 pt-1">
            <button
              type="button"
              disabled={isReactivating}
              onClick={handleReactivate}
              className="w-full py-3 rounded-2xl bg-teal-600 hover:bg-teal-500 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-xs transition-colors active:scale-98 cursor-pointer disabled:opacity-60"
            >
              {isReactivating ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Etkinleştiriliyor...</span>
                </>
              ) : (
                <span>Hesabımı Yeniden Etkinleştir</span>
              )}
            </button>

            <button
              type="button"
              disabled={isReactivating}
              onClick={logout}
              className="w-full py-3 rounded-2xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
            >
              <LogOut className="w-4 h-4" />
              <span>Çıkış Yap</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Uygulama Kilidi aktifse doğru PIN girilmeden hiçbir uygulama içeriği açılmaz
  if (isAppLocked) {
    return <PinLockScreen />;
  }

  // Sunucudaki user_private yüklenene kadar bekle (kabul ekranı veya sohbet yanıp sönmesini önler)
  if (!isPrivateDataLoaded) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center bg-slate-900 text-white p-6">
        <div className="w-10 h-10 border-3 border-teal-500 border-t-transparent rounded-full animate-spin mb-4" />
        <h2 className="text-base font-extrabold tracking-tight">Fethiye Anonim Sohbet</h2>
        <p className="text-xs text-slate-400 mt-1">Hesap bilgileri doğrulanıyor...</p>
      </div>
    );
  }

  // Mevcut veya yeni kullanıcılar güncel Kullanım Şartları ve Topluluk Kuralları'nı kabul etmeden sohbete erişemez
  if (!hasAcceptedTerms) {
    return (
      <TermsAcceptanceGate
        username={
          profile
            ? getDisplayUsername(currentUser?.uid || profile.uid, profile.username, 'kullanici')
            : undefined
        }
        onAccept={acceptCurrentTerms}
        onLogout={logout}
      />
    );
  }

  // Kayıt sonrası profil fotoğrafı ekleme hatırlatması ("Şimdi Ekle" / "Daha Sonra")
  if (shouldShowPostRegistrationPhotoPrompt && currentUser && profile) {
    return (
      <PostRegistrationPhotoPrompt
        uid={currentUser.uid}
        username={getDisplayUsername(currentUser.uid, profile.username, '')}
        onPhotoSaved={async (downloadUrl) => {
          await updateUserProfile({ photoUrl: downloadUrl });
          dismissPostRegistrationPhotoPrompt();
        }}
        onSkip={dismissPostRegistrationPhotoPrompt}
      />
    );
  }

  // When inside a 1-on-1 chat room
  if (activeChat) {
    return (
      <ChatRoomView
        chatId={activeChat.chatId}
        initialPartner={activeChat.partner}
        isPending={activeChat.isPending}
        onBack={() => setActiveChat(null)}
      />
    );
  }

  return (
    <div className="flex-1 flex flex-col h-full overflow-hidden bg-gradient-to-b from-cyan-100/80 via-sky-50 to-cyan-200/80 dark:from-slate-950 dark:via-slate-950 dark:to-slate-950">
      {/* Top Header */}
      <Navbar
        isAdminView={currentTab === 'admin'}
        onOpenProfile={() => setCurrentTab('profile')}
        onOpenNotifications={() => setCurrentTab('announcements')}
      />

      {/* Main Tab Screen */}
      <main className="flex-1 overflow-hidden flex flex-col">
        {currentTab === 'chats' && (
          <ChatsListView
            onSelectChat={(id) => setActiveChat({ chatId: id, isPending: false })}
            onGoToDiscover={() => setCurrentTab('discover')}
            onUnreadTotalChange={setUnreadTotal}
          />
        )}
        {currentTab === 'discover' && (
          <DiscoverView
            onStartChat={(id, partner, isPending) => setActiveChat({ chatId: id, partner, isPending })}
          />
        )}
        {currentTab === 'following' && (
          <FollowingView
            onGoToDiscover={() => setCurrentTab('discover')}
            onStartChat={(id, partner, isPending) => setActiveChat({ chatId: id, partner, isPending })}
          />
        )}
        {currentTab === 'announcements' && (
          <AnnouncementsView onBack={() => setCurrentTab('chats')} />
        )}
        {currentTab === 'profile' && <ProfileView />}
        {currentTab === 'settings' && (
          <SettingsView onOpenNotifications={() => setCurrentTab('announcements')} />
        )}
        {currentTab === 'admin' && (
          <AdminView
            onStartChat={(id, partner, isPending) => setActiveChat({ chatId: id, partner, isPending })}
          />
        )}
      </main>

      {/* Reserved Global AdMob Banner Area directly above BottomNav */}
      <div
        data-banner-spacer="true"
        className="w-full h-[var(--admob-banner-height,0px)] flex-shrink-0 pointer-events-none"
        aria-hidden="true"
      />

      {/* Bottom Nav */}
      <BottomNav
        currentTab={currentTab}
        onTabChange={(tab) => setCurrentTab(tab)}
        unreadCount={unreadTotal}
      />
    </div>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <AppLockProvider>
          <DeviceFrame>
            <MainApp />
          </DeviceFrame>
        </AppLockProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}
