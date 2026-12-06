import React, { useState, useEffect, useCallback } from 'react';
import {
  ShieldCheck,
  ShieldAlert,
  Trash2,
  RefreshCw,
  AlertTriangle,
  AlertCircle,
  CheckCircle2,
  Lock,
  Users,
  MessageSquare,
  Image as ImageIcon,
  Loader2,
  Copy,
  Check,
  ShieldX,
} from 'lucide-react';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  writeBatch,
} from 'firebase/firestore';
import { db, ADMIN_UID, getDisplayUsername } from '../firebase';
import { useAuth } from '../context/AuthContext';
import { UserProfile } from '../types';

const MAX_BATCH_OPS = 400;

interface CollectionStatus {
  ok: boolean;
  errorCode?: string;
  errorMessage?: string;
}

interface ChatCleanupPreviewItem {
  chatId: string;
  participantIds: string[];
  participantLabels: string[];
  starterUserId?: string;
  lastMessage?: string;
  lastMessageTime?: string;
  createdAt?: string;
  involvesAdmin: boolean;
  messageCount: number | null;
  oncePhotoCount: number;
  keepPhotoCount: number;
  audioCount: number;
  messagesError?: string;
  readableForDelete: boolean;
}

interface CleanupPreviewData {
  scannedAt: string;
  usersStatus: CollectionStatus;
  totalUsersCount: number;
  adminUserExists: boolean;
  chatsStatus: CollectionStatus;
  adminChatsToDelete: ChatCleanupPreviewItem[];
  userChatsToDelete: ChatCleanupPreviewItem[];
  chatsToDelete: ChatCleanupPreviewItem[];
  totalMessagesCount: number;
  totalOncePhotosCount: number;
  totalKeepPhotosCount: number;
  totalAudiosCount: number;
  safetyHalts: string[];
}

interface ExecutionFailureItem {
  path: string;
  reason: string;
}

interface CleanupExecutionResult {
  startedAt: string;
  finishedAt: string;
  aborted: boolean;
  abortReason?: string;
  deletedChatsCount: number;
  deletedAdminChatsCount: number;
  deletedUserChatsCount: number;
  deletedMessagesCount: number;
  deletedOncePayloadsCount: number;
  deletedChatsPaths: string[];
  failures: ExecutionFailureItem[];
  postCheck: {
    passed: boolean;
    adminAccountIntact: boolean;
    usersIntact: boolean;
    preUsersCount: number | null;
    postUsersCount: number | null;
    remainingChatsCount: number | null;
    remainingMessagesCount: number | null;
    details: string[];
  };
}

const formatFbError = (err: unknown): { code: string; message: string } => {
  const fb = err as { code?: string; message?: string };
  return {
    code: fb?.code || 'unknown',
    message: fb?.message || String(err),
  };
};

const isPermissionOrAuthError = (code: string): boolean =>
  code === 'permission-denied' || code === 'unauthenticated';

const buildVerificationReportText = (p: CleanupPreviewData): string => {
  const lines: string[] = [];
  lines.push('=== TEST TEMİZLİĞİ — SOHBET VE MESAJ ÖNİZLEME RAPORU (SALT OKUNUR) ===');
  lines.push(`Tarama Zamanı: ${p.scannedAt}`);
  lines.push(
    `Kapsam: Tüm sohbetler (${p.chatsToDelete.length}), alt mesajlar (${p.totalMessagesCount}) ve tek seferlik fotoğraf payload/data belgeleri (${p.totalOncePhotosCount}).`
  );
  lines.push(
    `Korunanlar: Firebase Auth, yönetici hesabı (${ADMIN_UID}), tüm users (${p.totalUsersCount}), usernames, user_private, follows, user_stats, reports, announcements, notifications ve firestore.rules.`
  );
  lines.push(
    `Durum: ${
      p.safetyHalts.length === 0
        ? p.chatsToDelete.length === 0
          ? 'TEMİZ (Silinecek sohbet yok)'
          : 'HAZIR (Onay Bekliyor)'
        : `DURDURULDU (${p.safetyHalts.length} engel)`
    }`
  );

  if (p.safetyHalts.length > 0) {
    lines.push('');
    lines.push('--- GÜVENLİK / OKUMA ENGELLERİ ---');
    p.safetyHalts.forEach((h, i) => lines.push(`  ${i + 1}. ${h}`));
  }

  lines.push('');
  lines.push(
    `1. YÖNETİCİ DÂHİL SOHBETLER (${p.adminChatsToDelete.length} sohbet):`
  );
  p.adminChatsToDelete.forEach((c, i) => {
    lines.push(
      `  ${i + 1}. chats/${c.chatId} | mesaj=${c.messageCount ?? c.messagesError ?? '?'} | tekSeferlikFoto=${c.oncePhotoCount} | katılımcılar=[${c.participantLabels.join(', ')}]`
    );
  });

  lines.push('');
  lines.push(
    `2. KULLANICILAR ARASI SOHBETLER (${p.userChatsToDelete.length} sohbet):`
  );
  p.userChatsToDelete.forEach((c, i) => {
    lines.push(
      `  ${i + 1}. chats/${c.chatId} | mesaj=${c.messageCount ?? c.messagesError ?? '?'} | tekSeferlikFoto=${c.oncePhotoCount} | katılımcılar=[${c.participantLabels.join(', ')}]`
    );
  });

  lines.push('');
  lines.push('Not: Salt okunur önizleme raporudur. Hiçbir veri değiştirilmedi/silinmedi.');
  return lines.join('\n');
};

const buildExecutionReportText = (res: CleanupExecutionResult): string => {
  const lines: string[] = [];
  lines.push('=== TEST TEMİZLİĞİ — SİLME SONUÇ VE DOĞRULAMA RAPORU ===');
  lines.push(`Başlangıç: ${res.startedAt} | Bitiş: ${res.finishedAt}`);
  lines.push(
    `Genel Durum: ${
      !res.aborted && res.failures.length === 0 && res.postCheck.passed
        ? 'BAŞARILI VE CANLI DOĞRULANDI (0 sohbet / 0 mesaj kaldı)'
        : res.aborted
        ? `DURDURULDU (${res.abortReason || 'Güvenlik / Yetki Engeli'})`
        : 'KISMİ TAMAMLANDI / UYARI VAR'
    }`
  );
  lines.push('');
  lines.push('SİLİNEN KAYITLAR:');
  lines.push(`  - Yönetici dâhil silinen sohbet: ${res.deletedAdminChatsCount}`);
  lines.push(`  - Kullanıcılar arası silinen sohbet: ${res.deletedUserChatsCount}`);
  lines.push(`  - Toplam silinen sohbet (chats): ${res.deletedChatsCount}`);
  lines.push(`  - Toplam silinen mesaj (messages): ${res.deletedMessagesCount}`);
  lines.push(
    `  - Tek seferlik fotoğraf payload/data temizliği: ${res.deletedOncePayloadsCount}`
  );
  lines.push('');
  lines.push('SİLME SONRASI CANLI DOĞRULAMA:');
  lines.push(
    `  - Kalan sohbet (chats): ${res.postCheck.remainingChatsCount ?? 'Okunamadı'}`
  );
  lines.push(
    `  - Kalan mesaj (messages): ${res.postCheck.remainingMessagesCount ?? 'Okunamadı'}`
  );
  lines.push(
    `  - Yönetici hesabı: ${res.postCheck.adminAccountIntact ? 'KORUNDU (SAĞLAM)' : 'KONTROL HATASI'}`
  );
  lines.push(
    `  - Kullanıcı profilleri (users): ${
      res.postCheck.usersIntact
        ? `KORUNDU (${res.postCheck.preUsersCount ?? '?'} -> ${res.postCheck.postUsersCount ?? '?'})`
        : `UYARI (${res.postCheck.preUsersCount ?? '?'} -> ${res.postCheck.postUsersCount ?? '?'})`
    }`
  );
  if (res.postCheck.details.length > 0) {
    res.postCheck.details.forEach((d) => lines.push(`  - Not: ${d}`));
  }
  if (res.failures.length > 0) {
    lines.push('');
    lines.push(`HATA / YARIM KALAN İŞLEMLER (${res.failures.length}):`);
    res.failures.forEach((f, i) => lines.push(`  ${i + 1}. ${f.path} -> ${f.reason}`));
  }
  lines.push('');
  lines.push(
    'Dokunulmayanlar: Firebase Auth, users, usernames, user_private, follows, user_stats, reports, announcements, notifications, admins ve firestore.rules.'
  );
  return lines.join('\n');
};

export const AdminCleanupPreview: React.FC = () => {
  const { currentUser, isAdmin } = useAuth();
  const [isScanning, setIsScanning] = useState(false);
  const [preview, setPreview] = useState<CleanupPreviewData | null>(null);
  const [globalError, setGlobalError] = useState<string | null>(null);
  const [copiedReport, setCopiedReport] = useState(false);
  const [showPlainTextReport, setShowPlainTextReport] = useState(false);
  const [confirmScopeChecked, setConfirmScopeChecked] = useState(false);
  const [isExecuting, setIsExecuting] = useState(false);
  const [executionProgress, setExecutionProgress] = useState<string>('');
  const [executionResult, setExecutionResult] = useState<CleanupExecutionResult | null>(null);
  const [copiedExecReport, setCopiedExecReport] = useState(false);

  const isVerifiedStrictAdmin = Boolean(
    isAdmin &&
      currentUser &&
      currentUser.emailVerified === true &&
      currentUser.uid === ADMIN_UID
  );

  const runReadOnlyPreview = useCallback(async () => {
    if (!isVerifiedStrictAdmin || !currentUser) return;

    setIsScanning(true);
    setGlobalError(null);

    try {
      // 1. Read users (yalnızca ad çözümü ve korunan hesap sayısı gösterimi için salt okunur)
      let usersStatus: CollectionStatus = { ok: true };
      const usersById = new Map<string, UserProfile>();
      let totalUsersCount = 0;
      let adminUserExists = false;

      try {
        const uSnap = await getDocs(collection(db, 'users'));
        totalUsersCount = uSnap.size;
        uSnap.forEach((d) => {
          const data = d.data() as UserProfile;
          usersById.set(d.id, data);
          if (d.id === ADMIN_UID) {
            adminUserExists = true;
          }
        });
      } catch (err) {
        const e = formatFbError(err);
        usersStatus = { ok: false, errorCode: e.code, errorMessage: e.message };
      }

      // 2. Read ALL chats & inspect messages subcollections
      let chatsStatus: CollectionStatus = { ok: true };
      const chatsToDelete: ChatCleanupPreviewItem[] = [];
      const adminChatsToDelete: ChatCleanupPreviewItem[] = [];
      const userChatsToDelete: ChatCleanupPreviewItem[] = [];

      try {
        const cSnap = await getDocs(collection(db, 'chats'));
        const chatPromises = cSnap.docs.map(async (cDoc) => {
          const data = cDoc.data();
          const participantIds = Array.isArray(data.participantIds)
            ? (data.participantIds as string[])
            : [];
          const participantUsernames = Array.isArray(data.participantUsernames)
            ? (data.participantUsernames as string[])
            : [];
          const starterUserId =
            typeof data.starterUserId === 'string' ? data.starterUserId : undefined;

          const participantLabels =
            participantIds.length > 0
              ? participantIds.map((pid, idx) => {
                  const u = usersById.get(pid);
                  const resolvedName = getDisplayUsername(
                    pid,
                    u?.username || participantUsernames[idx] || undefined,
                    ''
                  );
                  return resolvedName ? `@${resolvedName} (${pid})` : pid;
                })
              : participantUsernames.map((uname) => `@${uname}`);

          const involvesAdmin =
            participantIds.includes(ADMIN_UID) || starterUserId === ADMIN_UID;

          let messageCount: number | null = null;
          let oncePhotoCount = 0;
          let keepPhotoCount = 0;
          let audioCount = 0;
          let messagesError: string | undefined;

          try {
            const mSnap = await getDocs(collection(db, 'chats', cDoc.id, 'messages'));
            messageCount = mSnap.size;
            mSnap.forEach((mDoc) => {
              const mData = mDoc.data() as Record<string, unknown>;
              if (mData.type === 'photo') {
                if (mData.photoMode === 'once') {
                  oncePhotoCount += 1;
                } else {
                  keepPhotoCount += 1;
                }
              } else if (mData.type === 'audio') {
                audioCount += 1;
              }
            });
          } catch (mErr) {
            const e = formatFbError(mErr);
            messagesError = `[${e.code}] ${e.message}`;
          }

          return {
            chatId: cDoc.id,
            participantIds,
            participantLabels,
            starterUserId,
            lastMessage: typeof data.lastMessage === 'string' ? data.lastMessage : undefined,
            lastMessageTime:
              typeof data.lastMessageTime === 'string' ? data.lastMessageTime : undefined,
            createdAt: typeof data.createdAt === 'string' ? data.createdAt : undefined,
            involvesAdmin,
            messageCount,
            oncePhotoCount,
            keepPhotoCount,
            audioCount,
            messagesError,
            readableForDelete: messageCount !== null && !messagesError,
          } satisfies ChatCleanupPreviewItem;
        });

        const resolved = await Promise.all(chatPromises);
        resolved.sort((a, b) => {
          const ta = a.lastMessageTime || a.createdAt || '';
          const tb = b.lastMessageTime || b.createdAt || '';
          return tb.localeCompare(ta);
        });

        resolved.forEach((item) => {
          chatsToDelete.push(item);
          if (item.involvesAdmin) {
            adminChatsToDelete.push(item);
          } else {
            userChatsToDelete.push(item);
          }
        });
      } catch (err) {
        const e = formatFbError(err);
        chatsStatus = { ok: false, errorCode: e.code, errorMessage: e.message };
      }

      const safetyHalts: string[] = [];
      if (currentUser.uid !== ADMIN_UID) {
        safetyHalts.push(
          `Mevcut oturum UID (${currentUser.uid}) doğrulanmış yönetici UID (${ADMIN_UID}) ile eşleşmiyor.`
        );
      }
      if (!chatsStatus.ok) {
        safetyHalts.push(
          `chats koleksiyonu okunamadı: [${chatsStatus.errorCode}] ${chatsStatus.errorMessage}`
        );
      }
      const unreadableChats = chatsToDelete.filter((c) => !c.readableForDelete);
      if (unreadableChats.length > 0) {
        safetyHalts.push(
          `${unreadableChats.length} sohbetin messages alt koleksiyonu okunamadığı için silme güvenlik gereği devre dışı bırakıldı.`
        );
      }

      const totalMessagesCount = chatsToDelete.reduce(
        (sum, c) => sum + (c.messageCount ?? 0),
        0
      );
      const totalOncePhotosCount = chatsToDelete.reduce(
        (sum, c) => sum + c.oncePhotoCount,
        0
      );
      const totalKeepPhotosCount = chatsToDelete.reduce(
        (sum, c) => sum + c.keepPhotoCount,
        0
      );
      const totalAudiosCount = chatsToDelete.reduce(
        (sum, c) => sum + c.audioCount,
        0
      );

      setPreview({
        scannedAt: new Date().toLocaleTimeString('tr-TR'),
        usersStatus,
        totalUsersCount,
        adminUserExists,
        chatsStatus,
        adminChatsToDelete,
        userChatsToDelete,
        chatsToDelete,
        totalMessagesCount,
        totalOncePhotosCount,
        totalKeepPhotosCount,
        totalAudiosCount,
        safetyHalts,
      });
    } catch (err) {
      console.error('Cleanup preview scan error:', err);
      setGlobalError(
        err instanceof Error
          ? err.message
          : 'Önizleme taraması sırasında beklenmeyen bir hata oluştu.'
      );
    } finally {
      setIsScanning(false);
    }
  }, [isVerifiedStrictAdmin, currentUser]);

  const handleCopyReport = async () => {
    if (!preview) return;
    try {
      await navigator.clipboard.writeText(buildVerificationReportText(preview));
      setCopiedReport(true);
      window.setTimeout(() => setCopiedReport(false), 2500);
    } catch {
      setShowPlainTextReport(true);
    }
  };

  const handleCopyExecutionReport = async () => {
    if (!executionResult) return;
    try {
      await navigator.clipboard.writeText(buildExecutionReportText(executionResult));
      setCopiedExecReport(true);
      window.setTimeout(() => setCopiedExecReport(false), 2500);
    } catch {
      // ignore clipboard errors
    }
  };

  const executeVerifiedCleanup = async () => {
    if (!isVerifiedStrictAdmin || !currentUser) return;
    if (currentUser.uid !== ADMIN_UID) {
      setGlobalError(
        `Güvenlik Engeli: Mevcut UID (${currentUser.uid}) yönetici UID ile eşleşmiyor.`
      );
      return;
    }
    if (!confirmScopeChecked) return;

    setIsExecuting(true);
    setGlobalError(null);
    setExecutionProgress('Silme öncesi güncel Firestore verileri yeniden kontrol ediliyor...');

    const startedAt = new Date().toLocaleTimeString('tr-TR');
    const deletedChatsPaths: string[] = [];
    let deletedChatsCount = 0;
    let deletedAdminChatsCount = 0;
    let deletedUserChatsCount = 0;
    let deletedMessagesCount = 0;
    let deletedOncePayloadsCount = 0;
    const failures: ExecutionFailureItem[] = [];
    let aborted = false;
    let abortReason: string | undefined;

    let preUsersCount: number | null = null;
    let postUsersCount: number | null = null;
    let adminAccountIntact = false;
    let usersIntact = false;
    let remainingChatsCount: number | null = null;
    let remainingMessagesCount: number | null = null;
    const postDetails: string[] = [];

    const abortRun = (reason: string) => {
      aborted = true;
      abortReason = reason;
    };

    try {
      // 1. Silme öncesinde yönetici hesabını ve mevcut kullanıcı sayısını doğrula (kullanıcılara dokunmadan)
      try {
        const [adminSnap, preUsersSnap] = await Promise.all([
          getDoc(doc(db, 'users', ADMIN_UID)),
          getDocs(collection(db, 'users')),
        ]);
        preUsersCount = preUsersSnap.size;
        if (!adminSnap.exists()) {
          abortRun(`Yönetici hesabı (users/${ADMIN_UID}) doğrulanamadığı için işlem durduruldu.`);
        }
      } catch (preErr) {
        const e = formatFbError(preErr);
        abortRun(`Silme öncesi doğrulama okunamadı: [${e.code}] ${e.message}`);
      }

      // 2. Silme öncesinde güncel sohbet listesini canlıdan yeniden çek
      let liveChatsDocs: Array<{
        chatId: string;
        involvesAdmin: boolean;
      }> = [];

      if (!aborted) {
        try {
          const liveChatsSnap = await getDocs(collection(db, 'chats'));
          liveChatsDocs = liveChatsSnap.docs.map((cDoc) => {
            const data = cDoc.data();
            const participantIds = Array.isArray(data.participantIds)
              ? (data.participantIds as string[])
              : [];
            const starterUserId =
              typeof data.starterUserId === 'string' ? data.starterUserId : undefined;
            return {
              chatId: cDoc.id,
              involvesAdmin:
                participantIds.includes(ADMIN_UID) || starterUserId === ADMIN_UID,
            };
          });
        } catch (listErr) {
          const e = formatFbError(listErr);
          abortRun(`Güncel sohbet listesi okunamadı: [${e.code}] ${e.message}`);
        }
      }

      // 3. Her sohbetin tüm mesajlarını ve tek seferlik payload/data belgelerini güvenli batch parçalarıyla sil,
      // 0 mesaj kaldığını doğrula ve ancak ondan sonra chats/{chatId} üst belgesini sil
      if (!aborted) {
        for (let i = 0; i < liveChatsDocs.length; i++) {
          const entry = liveChatsDocs[i];
          const chatPath = `chats/${entry.chatId}`;
          setExecutionProgress(
            `Sohbet temizleniyor (${i + 1}/${liveChatsDocs.length}): ${chatPath}`
          );

          try {
            const chatRef = doc(db, 'chats', entry.chatId);
            const msgsRef = collection(db, 'chats', entry.chatId, 'messages');
            const msgsSnap = await getDocs(msgsRef);

            interface DeleteGroup {
              refs: Array<ReturnType<typeof doc>>;
              hasOncePayload: boolean;
            }

            const deleteGroups: DeleteGroup[] = msgsSnap.docs.map((mDoc) => {
              const mData = mDoc.data() as Record<string, unknown>;
              const msgRef = doc(db, 'chats', entry.chatId, 'messages', mDoc.id);
              if (mData.type === 'photo' && mData.photoMode === 'once') {
                const payloadRef = doc(
                  db,
                  'chats',
                  entry.chatId,
                  'messages',
                  mDoc.id,
                  'payload',
                  'data'
                );
                return { refs: [payloadRef, msgRef], hasOncePayload: true };
              }
              return { refs: [msgRef], hasOncePayload: false };
            });

            // Firestore batch limiti (500) altında kalacak şekilde en fazla 400 işlemlik parçalar hâlinde sil
            let batchRefs: Array<ReturnType<typeof doc>> = [];
            let batchMsgCount = 0;
            let batchPayloadCount = 0;
            let chatBatchFailed = false;

            const flushBatch = async () => {
              if (batchRefs.length === 0) return;
              const batch = writeBatch(db);
              batchRefs.forEach((ref) => batch.delete(ref));
              await batch.commit();
              deletedMessagesCount += batchMsgCount;
              deletedOncePayloadsCount += batchPayloadCount;
              batchRefs = [];
              batchMsgCount = 0;
              batchPayloadCount = 0;
            };

            for (const group of deleteGroups) {
              if (
                batchRefs.length > 0 &&
                batchRefs.length + group.refs.length > MAX_BATCH_OPS
              ) {
                try {
                  await flushBatch();
                } catch (bErr) {
                  const e = formatFbError(bErr);
                  failures.push({
                    path: `${chatPath}/messages`,
                    reason: `Toplu silme (batch) hatası — üst sohbet silinmedi: [${e.code}] ${e.message}`,
                  });
                  chatBatchFailed = true;
                  if (isPermissionOrAuthError(e.code)) {
                    abortRun(`Yetki hatası (${chatPath}): [${e.code}] ${e.message}`);
                  }
                  break;
                }
              }
              batchRefs.push(...group.refs);
              batchMsgCount += 1;
              if (group.hasOncePayload) {
                batchPayloadCount += 1;
              }
            }

            if (!chatBatchFailed && batchRefs.length > 0) {
              try {
                await flushBatch();
              } catch (bErr) {
                const e = formatFbError(bErr);
                failures.push({
                  path: `${chatPath}/messages`,
                  reason: `Toplu silme (batch) hatası — üst sohbet silinmedi: [${e.code}] ${e.message}`,
                });
                chatBatchFailed = true;
                if (isPermissionOrAuthError(e.code)) {
                  abortRun(`Yetki hatası (${chatPath}): [${e.code}] ${e.message}`);
                }
              }
            }

            if (aborted) break;
            if (chatBatchFailed) continue;

            // Alt mesajların tamamen silindiğini doğrula; mesaj kalmışsa üst sohbet belgesini SİLME
            const remainingChatMsgs = await getDocs(msgsRef);
            if (!remainingChatMsgs.empty) {
              failures.push({
                path: chatPath,
                reason: `Alt mesajlar tamamen temizlenemedi (${remainingChatMsgs.size} mesaj kaldı); üst sohbet belgesi korundu.`,
              });
              continue;
            }

            await deleteDoc(chatRef);
            deletedChatsPaths.push(chatPath);
            deletedChatsCount += 1;
            if (entry.involvesAdmin) {
              deletedAdminChatsCount += 1;
            } else {
              deletedUserChatsCount += 1;
            }
          } catch (cErr) {
            const e = formatFbError(cErr);
            failures.push({
              path: chatPath,
              reason: `[${e.code}] ${e.message}`,
            });
            if (isPermissionOrAuthError(e.code)) {
              abortRun(`Yetki hatası (${chatPath}): [${e.code}] ${e.message}`);
              break;
            }
          }
        }
      }

      // 4. Silme sonrası canlı doğrulama: sohbet ve mesaj kalmadığını, hesap ve profillerin korunduğunu denetle
      setExecutionProgress('İşlem sonrası sohbet/mesaj ve hesap koruma doğrulaması yapılıyor...');
      try {
        const [remChatsSnap, postUsersSnap, adminPostSnap] = await Promise.all([
          getDocs(collection(db, 'chats')),
          getDocs(collection(db, 'users')),
          getDoc(doc(db, 'users', ADMIN_UID)),
        ]);

        remainingChatsCount = remChatsSnap.size;
        postUsersCount = postUsersSnap.size;
        adminAccountIntact = adminPostSnap.exists();
        usersIntact =
          preUsersCount === null
            ? postUsersCount > 0
            : postUsersCount >= preUsersCount;

        if (remainingChatsCount === 0) {
          remainingMessagesCount = 0;
        } else {
          let countedRemainingMsgs = 0;
          for (const remChat of remChatsSnap.docs) {
            try {
              const remMsgs = await getDocs(
                collection(db, 'chats', remChat.id, 'messages')
              );
              countedRemainingMsgs += remMsgs.size;
            } catch {
              // ignore individual error in post-count
            }
          }
          remainingMessagesCount = countedRemainingMsgs;
          postDetails.push(
            `Hâlâ ${remainingChatsCount} sohbet ve ${countedRemainingMsgs} alt mesaj Firestore'da duruyor.`
          );
        }

        if (!adminAccountIntact) {
          postDetails.push(`Yönetici hesabı (users/${ADMIN_UID}) doğrulamada bulunamadı.`);
        }
        if (!usersIntact) {
          postDetails.push(
            `Kullanıcı sayısı işlem öncesinden (${preUsersCount}) düşük görünüyor (${postUsersCount}).`
          );
        }
      } catch (postErr) {
        const e = formatFbError(postErr);
        postDetails.push(`Son doğrulama okuma hatası: [${e.code}] ${e.message}`);
      }

      const postPassed =
        !aborted &&
        failures.length === 0 &&
        adminAccountIntact &&
        usersIntact &&
        remainingChatsCount === 0 &&
        remainingMessagesCount === 0;

      setExecutionResult({
        startedAt,
        finishedAt: new Date().toLocaleTimeString('tr-TR'),
        aborted,
        abortReason,
        deletedChatsCount,
        deletedAdminChatsCount,
        deletedUserChatsCount,
        deletedMessagesCount,
        deletedOncePayloadsCount,
        deletedChatsPaths,
        failures,
        postCheck: {
          passed: postPassed,
          adminAccountIntact,
          usersIntact,
          preUsersCount,
          postUsersCount,
          remainingChatsCount,
          remainingMessagesCount,
          details: postDetails,
        },
      });
      setConfirmScopeChecked(false);
      await runReadOnlyPreview();
    } catch (err) {
      const e = formatFbError(err);
      setGlobalError(`Silme yürütme hatası: [${e.code}] ${e.message}`);
    } finally {
      setIsExecuting(false);
      setExecutionProgress('');
    }
  };

  useEffect(() => {
    if (isVerifiedStrictAdmin) {
      runReadOnlyPreview();
    }
  }, [isVerifiedStrictAdmin, runReadOnlyPreview]);

  if (!isVerifiedStrictAdmin) {
    return (
      <div className="bg-white dark:bg-slate-900 p-6 rounded-3xl border border-rose-200 dark:border-rose-500/30 text-center space-y-2">
        <Lock className="w-8 h-8 text-rose-500 mx-auto" />
        <h4 className="text-sm font-black text-slate-800 dark:text-slate-100">Yetkisiz Erişim</h4>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Bu temizlik ekranına yalnızca doğrulanmış yönetici hesabı (UID: {ADMIN_UID}) erişebilir.
        </p>
      </div>
    );
  }

  const hasChatsToDelete = Boolean(preview && preview.chatsToDelete.length > 0);
  const canExecuteCleanup = Boolean(
    preview &&
      hasChatsToDelete &&
      confirmScopeChecked &&
      !isExecuting &&
      !isScanning &&
      preview.safetyHalts.length === 0 &&
      currentUser?.uid === ADMIN_UID
  );

  return (
    <div className="space-y-4">
      {/* 0. Önizleme Başlık Kartı */}
      <div className="bg-white dark:bg-slate-900 p-4 rounded-3xl border border-sky-100 dark:border-slate-800 shadow-2xs dark:shadow-none space-y-3">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-full bg-amber-50 dark:bg-amber-500/15 border border-amber-100 dark:border-amber-500/30 text-amber-500 dark:text-amber-400 flex items-center justify-center flex-shrink-0">
            <ShieldAlert className="w-5 h-5" />
          </div>
          <div className="space-y-1 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] font-extrabold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-teal-50 dark:bg-teal-500/20 text-teal-800 dark:text-teal-300 border border-teal-200/70 dark:border-teal-500/30">
                Tekrar Kullanılabilir Sohbet Temizliği
              </span>
              <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-500/30">
                Hesaplar &amp; Profiller Korunur
              </span>
            </div>
            <h4 className="text-xs font-black text-[#0c2344] dark:text-slate-100">
              Test Temizliği — Tüm Sohbetler ve Mesajlar
            </h4>
            <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
              Bu araç canlı Firestore kayıtlarını tarar; onay verdiğinizde yalnızca{' '}
              <strong>tüm sohbetleri (chats)</strong>, içlerindeki <strong>tüm mesajları</strong> ve{' '}
              <strong>fotoğraf / tek seferlik fotoğraf (payload/data)</strong> kayıtlarını temizler.
              Kullanıcı hesaplarına, yönetici hesabına, profillere, engellemelere, raporlara, duyurulara
              ve güvenlik kurallarına kesinlikle dokunulmaz.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-sky-100/80 dark:border-slate-800">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            {preview ? (
              <span>
                Son tarama: <strong className="text-[#0c2344] dark:text-slate-200">{preview.scannedAt}</strong>
              </span>
            ) : (
              <span>Canlı tarama bekleniyor...</span>
            )}
          </div>
          <button
            type="button"
            disabled={isScanning || isExecuting}
            onClick={runReadOnlyPreview}
            className="px-4 py-2 rounded-full bg-gradient-to-r from-[#072a60] to-[#0b588f] dark:from-teal-600 dark:to-teal-500 hover:brightness-110 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60 shadow-xs"
          >
            {isScanning ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Taranıyor...</span>
              </>
            ) : (
              <>
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Önizlemeyi Yenile</span>
              </>
            )}
          </button>
        </div>

        {currentUser && currentUser.uid !== ADMIN_UID && (
          <div className="p-3 rounded-2xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-rose-800 dark:text-rose-300 text-[11px] flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 flex-shrink-0 mt-0.5" />
            <span>
              <strong>Dikkat:</strong> Giriş yapılan mevcut UID (<code className="font-mono">{currentUser.uid}</code>) doğrulanmış yönetici UID (<code className="font-mono">{ADMIN_UID}</code>) ile eşleşmiyor!
            </span>
          </div>
        )}
      </div>

      {globalError && (
        <div className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-rose-800 dark:text-rose-300 text-xs flex items-start gap-2">
          <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 flex-shrink-0 mt-0.5" />
          <span>{globalError}</span>
        </div>
      )}

      {isScanning && !preview && (
        <div className="py-12 bg-white dark:bg-slate-900 rounded-3xl border border-slate-100 dark:border-slate-800 text-center text-xs text-slate-500 dark:text-slate-400 flex flex-col items-center gap-2">
          <Loader2 className="w-6 h-6 text-teal-600 animate-spin" />
          <span>Canlı sohbetler ve mesaj alt koleksiyonları taranıyor...</span>
        </div>
      )}

      {preview && (
        <>
          {/* Hızlı Özet Sayaçları */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <div className="bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 rounded-2xl p-3 text-center">
              <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300 block">
                Korunan Profil (users)
              </span>
              <span className="text-lg font-black text-emerald-900 dark:text-emerald-100">
                {preview.usersStatus.ok ? preview.totalUsersCount : 'Korunur'}
              </span>
            </div>
            <div className="bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 rounded-2xl p-3 text-center">
              <span className="text-[10px] font-bold text-rose-700 dark:text-rose-300 block">
                Silinecek Sohbet (chats)
              </span>
              <span className="text-lg font-black text-rose-900 dark:text-rose-100">
                {preview.chatsStatus.ok ? preview.chatsToDelete.length : 'Hata'}
              </span>
            </div>
            <div className="bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 rounded-2xl p-3 text-center">
              <span className="text-[10px] font-bold text-rose-700 dark:text-rose-300 block">
                Silinecek Mesaj
              </span>
              <span className="text-lg font-black text-rose-900 dark:text-rose-100">
                {preview.chatsStatus.ok ? preview.totalMessagesCount : 'Hata'}
              </span>
            </div>
            <div className="bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 rounded-2xl p-3 text-center">
              <span className="text-[10px] font-bold text-amber-800 dark:text-amber-300 block">
                Tek Seferlik / Foto / Ses
              </span>
              <span className="text-sm font-black text-amber-900 dark:text-amber-100 leading-7">
                {preview.totalOncePhotosCount} / {preview.totalKeepPhotosCount} / {preview.totalAudiosCount}
              </span>
            </div>
          </div>

          {/* Güvenlik ve Kapsam Doğrulama Kartı */}
          <div
            className={`p-4 rounded-3xl border shadow-xs dark:shadow-none space-y-3 ${
              preview.safetyHalts.length > 0
                ? 'bg-rose-50 dark:bg-rose-500/10 border-rose-300 dark:border-rose-500/40'
                : 'bg-emerald-50/70 dark:bg-emerald-500/10 border-emerald-300 dark:border-emerald-500/40'
            }`}
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="flex items-start gap-2.5">
                {preview.safetyHalts.length > 0 ? (
                  <ShieldX className="w-5 h-5 text-rose-600 dark:text-rose-400 flex-shrink-0 mt-0.5" />
                ) : (
                  <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400 flex-shrink-0 mt-0.5" />
                )}
                <div className="space-y-0.5">
                  <h5 className="text-xs font-black text-slate-900 dark:text-slate-100">
                    Canlı Kapsam ve Güvenlik Kontrolü (Salt Okunur)
                  </h5>
                  <p className="text-[11px] text-slate-700 dark:text-slate-300">
                    {preview.safetyHalts.length > 0
                      ? 'KRİTİK ENGEL TESPİT EDİLDİ — Eksik veya okunamayan kayıt nedeniyle silme düğmesi devre dışı.'
                      : preview.chatsToDelete.length === 0
                      ? 'Sohbet listesi tamamen boş; tüm kullanıcı profilleri ve sistem verileri korunuyor.'
                      : `Toplam ${preview.chatsToDelete.length} sohbet ve ${preview.totalMessagesCount} mesaj silme için doğrulandı; tüm kullanıcı ve yönetici hesapları korunuyor.`}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleCopyReport}
                  className="px-3.5 py-1.5 rounded-full bg-gradient-to-r from-[#072a60] to-[#0b588f] dark:bg-slate-700 hover:brightness-110 text-white text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {copiedReport ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copiedReport ? 'Rapor Kopyalandı!' : 'Önizleme Raporunu Kopyala'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowPlainTextReport((prev) => !prev)}
                  className="px-3 py-1.5 rounded-full bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-[#0c2344] dark:text-slate-200 text-[11px] font-bold cursor-pointer"
                >
                  {showPlainTextReport ? 'Metni Gizle' : 'Metni Göster'}
                </button>
              </div>
            </div>

            {preview.safetyHalts.length > 0 && (
              <div className="p-3 rounded-2xl bg-rose-100 dark:bg-rose-500/20 border border-rose-300 dark:border-rose-500/40 space-y-1 text-[11px] text-rose-900 dark:text-rose-200">
                <div className="font-black">İŞLEM DURDURULDU:</div>
                {preview.safetyHalts.map((halt, idx) => (
                  <div key={idx}>• {halt}</div>
                ))}
              </div>
            )}

            {showPlainTextReport && (
              <pre className="p-3 rounded-2xl bg-slate-900 text-slate-100 text-[10px] font-mono overflow-x-auto max-h-72 whitespace-pre-wrap break-all">
                {buildVerificationReportText(preview)}
              </pre>
            )}
          </div>

          {/* 1. KESİNLİKLE KORUNACAK VERİLER */}
          <div className="bg-white dark:bg-slate-900 p-4 rounded-3xl border border-emerald-200 dark:border-emerald-500/30 shadow-xs dark:shadow-none space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h5 className="text-xs font-black text-emerald-900 dark:text-emerald-200 flex items-center gap-1.5">
                <Users className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <span>1. Kesinlikle Korunacak Hesaplar ve Sistemler</span>
              </h5>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300">
                DOKUNULMAYACAK
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] text-slate-700 dark:text-slate-300">
              <div className="p-2.5 rounded-2xl bg-emerald-50/50 dark:bg-emerald-500/10 border border-emerald-200/80 dark:border-emerald-500/30 space-y-1">
                <div className="font-bold text-emerald-900 dark:text-emerald-200">
                  Hesaplar &amp; Profiller
                </div>
                <p className="text-[10px] leading-relaxed">
                  • Firebase Authentication hesapları
                  <br />• Yönetici hesabı (<code className="font-mono">{ADMIN_UID}</code>) ve yetkileri
                  <br />• Tüm kullanıcı profilleri (<code>users</code>:{' '}
                  <strong>{preview.usersStatus.ok ? preview.totalUsersCount : 'Tümü'}</strong>)
                  <br />• Kullanıcı adları (<code>usernames</code>) ve özel veriler (<code>user_private</code>)
                </p>
              </div>
              <div className="p-2.5 rounded-2xl bg-emerald-50/50 dark:bg-emerald-500/10 border border-emerald-200/80 dark:border-emerald-500/30 space-y-1">
                <div className="font-bold text-emerald-900 dark:text-emerald-200">
                  İlişkiler, Koleksiyonlar &amp; Kurallar
                </div>
                <p className="text-[10px] leading-relaxed">
                  • Engelleme kayıtları ve takip ilişkileri (<code>follows</code>, <code>user_stats</code>)
                  <br />• Şikâyetler (<code>reports</code>), duyurular (<code>announcements</code>) ve bildirimler (<code>notifications</code>)
                  <br />• Yönetici özellikleri ve <code>firestore.rules</code>
                </p>
              </div>
            </div>
          </div>

          {/* 2. SİLİNECEK TÜM SOHBETLER VE MESAJLAR */}
          <div className="bg-white dark:bg-slate-900 p-4 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-xs dark:shadow-none space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h5 className="text-xs font-black text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                <MessageSquare className="w-4 h-4 text-rose-600 dark:text-rose-400" />
                <span>
                  2. Silinecek Tüm Sohbetler ({preview.chatsToDelete.length}) ve Mesajlar (
                  {preview.totalMessagesCount})
                </span>
              </h5>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-500/30">
                Yalnızca Sohbetler, Mesajlar &amp; Medya İçerikleri
              </span>
            </div>

            {!preview.chatsStatus.ok ? (
              <div className="p-3 rounded-2xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-rose-800 dark:text-rose-300 text-[11px]">
                <strong>chats Okuma Hatası:</strong> [{preview.chatsStatus.errorCode}]{' '}
                {preview.chatsStatus.errorMessage}
              </div>
            ) : preview.chatsToDelete.length === 0 ? (
              <div className="p-4 rounded-2xl bg-emerald-50/70 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 text-emerald-800 dark:text-emerald-300 text-xs flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
                <span>
                  Firestore&apos;da kayıtlı sohbet bulunmuyor. Tüm sohbet listeleri zaten tamamen boş.
                </span>
              </div>
            ) : (
              <div className="space-y-3">
                {/* 2A. Yönetici Hesabının Dâhil Olduğu Sohbetler */}
                <div className="space-y-1.5">
                  <div className="text-[11px] font-bold text-rose-800 dark:text-rose-300">
                    2A. Yönetici Hesabının Dâhil Olduğu Sohbetler ({preview.adminChatsToDelete.length}{' '}
                    sohbet,{' '}
                    {preview.adminChatsToDelete.reduce((s, c) => s + (c.messageCount ?? 0), 0)}{' '}
                    mesaj):
                  </div>
                  {preview.adminChatsToDelete.length === 0 ? (
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Yöneticinin dâhil olduğu sohbet bulunmuyor.
                    </p>
                  ) : (
                    <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
                      {preview.adminChatsToDelete.map((c) => (
                        <div
                          key={c.chatId}
                          className="p-2.5 rounded-2xl bg-rose-50/50 dark:bg-rose-500/10 border border-rose-100 dark:border-rose-500/20 text-[10px] space-y-0.5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-1 font-bold text-slate-800 dark:text-slate-100">
                            <span className="font-mono">chats/{c.chatId}</span>
                            <span className="text-rose-700 dark:text-rose-400">
                              {c.messageCount !== null
                                ? `${c.messageCount} mesaj${
                                    c.oncePhotoCount > 0 ? ` • ${c.oncePhotoCount} tek seferlik` : ''
                                  }${c.keepPhotoCount > 0 ? ` • ${c.keepPhotoCount} foto` : ''}${
                                    c.audioCount > 0 ? ` • ${c.audioCount} ses` : ''
                                  }`
                                : `Mesaj okunamadı: ${c.messagesError}`}
                            </span>
                          </div>
                          <div className="text-slate-600 dark:text-slate-400 font-mono break-all">
                            Katılımcılar: {c.participantLabels.join(' • ') || '(yok)'}
                          </div>
                          {c.lastMessage && (
                            <div className="text-slate-500 dark:text-slate-400 truncate flex items-center gap-1">
                              {(c.keepPhotoCount > 0 || c.oncePhotoCount > 0) && (
                                <ImageIcon className="w-3 h-3 flex-shrink-0" />
                              )}
                              <span>Son mesaj: {c.lastMessage}</span>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* 2B. Kullanıcıların Birbirleriyle Yaptığı Sohbetler */}
                <div className="space-y-1.5">
                  <div className="text-[11px] font-bold text-rose-800 dark:text-rose-300">
                    2B. Kullanıcıların Birbirleriyle Yaptığı Sohbetler ({preview.userChatsToDelete.length}{' '}
                    sohbet,{' '}
                    {preview.userChatsToDelete.reduce((s, c) => s + (c.messageCount ?? 0), 0)}{' '}
                    mesaj):
                  </div>
                  {preview.userChatsToDelete.length === 0 ? (
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Kullanıcılar arası sohbet bulunmuyor.
                    </p>
                  ) : (
                    <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
                      {preview.userChatsToDelete.map((c) => (
                        <div
                          key={c.chatId}
                          className="p-2.5 rounded-2xl bg-rose-50/40 dark:bg-rose-500/10 border border-rose-200/80 dark:border-rose-500/25 text-[10px] space-y-0.5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-1 font-bold text-slate-800 dark:text-slate-100">
                            <span className="font-mono">chats/{c.chatId}</span>
                            <span className="text-rose-700 dark:text-rose-400">
                              {c.messageCount !== null
                                ? `${c.messageCount} mesaj${
                                    c.oncePhotoCount > 0 ? ` • ${c.oncePhotoCount} tek seferlik` : ''
                                  }${c.keepPhotoCount > 0 ? ` • ${c.keepPhotoCount} foto` : ''}${
                                    c.audioCount > 0 ? ` • ${c.audioCount} ses` : ''
                                  }`
                                : `Mesaj okunamadı: ${c.messagesError}`}
                            </span>
                          </div>
                          <div className="text-slate-600 dark:text-slate-400 font-mono break-all">
                            Katılımcılar: {c.participantLabels.join(' • ') || '(yok)'}
                          </div>
                          {c.lastMessage && (
                            <div className="text-slate-500 dark:text-slate-400 truncate">
                              Son mesaj: {c.lastMessage}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* 3. ONAY VE YÜRÜTME PANELİ */}
          <div className="bg-white dark:bg-slate-900 p-4 rounded-3xl border-2 border-rose-200 dark:border-rose-500/40 shadow-xs dark:shadow-none space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h5 className="text-xs font-black text-rose-900 dark:text-rose-200 flex items-center gap-1.5">
                <Trash2 className="w-4 h-4 text-rose-600 dark:text-rose-400" />
                <span>3. Sohbet Temizliğini Onayla ve Başlat</span>
              </h5>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-rose-100 dark:bg-rose-500/20 text-rose-800 dark:text-rose-300">
                Yalnızca Sohbetler &amp; Mesajlar
              </span>
            </div>

            <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] text-slate-700 dark:text-slate-300 space-y-1">
              <div>
                <strong>Güncel Temizlik Kapsamı:</strong>{' '}
                <strong>{preview.chatsToDelete.length}</strong> sohbet belgesi (
                {preview.adminChatsToDelete.length} yönetici dâhil +{' '}
                {preview.userChatsToDelete.length} kullanıcılar arası),{' '}
                <strong>{preview.totalMessagesCount}</strong> alt mesaj ve{' '}
                <strong>{preview.totalOncePhotosCount}</strong> tek seferlik fotoğraf{' '}
                <code>payload/data</code> belgesi kalıcı olarak silinecektir.
              </div>
              <div>
                <strong>Korunan Veriler:</strong> Hiçbir kullanıcı/yönetici hesabı (Auth,{' '}
                <code>users</code>, <code>usernames</code>, <code>user_private</code>), engelleme
                kaydı, takip, şikâyet, duyuru, bildirim veya <code>firestore.rules</code> kuralı
                değiştirilmez veya silinmez.
              </div>
            </div>

            <label className="flex items-start gap-2.5 p-3 rounded-2xl bg-rose-50/70 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 cursor-pointer text-[11px] text-rose-950 dark:text-rose-200">
              <input
                type="checkbox"
                checked={confirmScopeChecked}
                onChange={(e) => setConfirmScopeChecked(e.target.checked)}
                disabled={
                  !hasChatsToDelete ||
                  isExecuting ||
                  isScanning ||
                  preview.safetyHalts.length > 0
                }
                className="mt-0.5 rounded border-rose-300 text-rose-600 focus:ring-rose-500"
              />
              <span>
                Tüm kullanıcı ve yönetici hesaplarının/profillerinin korunacağını; yalnızca tüm{' '}
                <code>chats</code> belgelerinin, alt <code>messages</code> mesajlarının ve bağlı
                fotoğraf/<code>payload/data</code> kayıtlarının kalıcı olarak silineceğini
                onaylıyorum.
              </span>
            </label>

            {executionProgress && (
              <div className="p-3 rounded-2xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 text-amber-900 dark:text-amber-200 text-[11px] flex items-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin flex-shrink-0" />
                <span className="font-mono break-all">{executionProgress}</span>
              </div>
            )}

            <button
              type="button"
              disabled={!canExecuteCleanup}
              onClick={executeVerifiedCleanup}
              className="w-full py-3 px-4 rounded-full bg-rose-600 hover:bg-rose-700 text-white text-xs font-black flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed shadow-sm"
            >
              {isExecuting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Sohbetler ve Mesajlar Temizleniyor...</span>
                </>
              ) : !hasChatsToDelete ? (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Silinecek Sohbet Yok (Liste Zaten Temiz)</span>
                </>
              ) : (
                <>
                  <Trash2 className="w-4 h-4" />
                  <span>Tüm Sohbetleri ve Mesajları Şimdi Temizle</span>
                </>
              )}
            </button>
          </div>

          {executionResult && (
            <div
              className={`p-4 rounded-3xl border-2 space-y-3 ${
                executionResult.postCheck.passed
                  ? 'bg-emerald-50 dark:bg-emerald-500/10 border-emerald-300 dark:border-emerald-500/40'
                  : 'bg-rose-50 dark:bg-rose-500/10 border-rose-300 dark:border-rose-500/40'
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="space-y-0.5">
                  <h5 className="text-xs font-black text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                    {executionResult.postCheck.passed ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400" />
                    )}
                    <span>
                      {executionResult.postCheck.passed
                        ? 'Temizlik Tamamlandı — Sohbet ve Mesaj Kalmadı'
                        : executionResult.aborted
                        ? 'Temizlik Güvenlik / Yetki Nedeniyle Durduruldu'
                        : 'Temizlik Sonrası Uyarı / Yarım Kalan Kayıt Var'}
                    </span>
                  </h5>
                  <div className="text-[10px] text-slate-600 dark:text-slate-400">
                    Başlangıç: {executionResult.startedAt} • Bitiş: {executionResult.finishedAt}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleCopyExecutionReport}
                  className="px-3.5 py-1.5 rounded-full bg-gradient-to-r from-[#072a60] to-[#0b588f] dark:bg-slate-700 hover:brightness-110 text-white text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {copiedExecReport ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {copiedExecReport ? 'Sonuç Raporu Kopyalandı!' : 'Sonuç Raporunu Kopyala'}
                  </span>
                </button>
              </div>

              {executionResult.abortReason && (
                <div className="p-2.5 rounded-2xl bg-rose-100 dark:bg-rose-500/20 border border-rose-300 dark:border-rose-500/40 text-[11px] text-rose-900 dark:text-rose-200 font-semibold">
                  Durdurma Nedeni: {executionResult.abortReason}
                </div>
              )}

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-[10px]">
                <div className="p-2.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                  <div className="text-slate-500 dark:text-slate-400 font-bold">Silinen Sohbet</div>
                  <div className="text-sm font-black text-slate-900 dark:text-slate-100">
                    {executionResult.deletedChatsCount}
                  </div>
                  <div className="text-[9.5px] text-slate-500 dark:text-slate-400">
                    ({executionResult.deletedAdminChatsCount} yönetici +{' '}
                    {executionResult.deletedUserChatsCount} kullanıcı)
                  </div>
                </div>
                <div className="p-2.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                  <div className="text-slate-500 dark:text-slate-400 font-bold">
                    Silinen Mesaj / Tek Seferlik
                  </div>
                  <div className="text-sm font-black text-slate-900 dark:text-slate-100">
                    {executionResult.deletedMessagesCount} /{' '}
                    {executionResult.deletedOncePayloadsCount}
                  </div>
                </div>
                <div className="p-2.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                  <div className="text-slate-500 dark:text-slate-400 font-bold">
                    Kalan Sohbet / Mesaj
                  </div>
                  <div className="text-sm font-black text-slate-900 dark:text-slate-100">
                    {executionResult.postCheck.remainingChatsCount ?? '?'} /{' '}
                    {executionResult.postCheck.remainingMessagesCount ?? '?'}
                  </div>
                </div>
              </div>

              <div className="p-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 text-[10px] space-y-1">
                <div className="font-bold text-slate-800 dark:text-slate-100">
                  İşlem Sonrası Canlı Doğrulama:
                </div>
                <div>
                  • Yönetici hesabı ({ADMIN_UID}):{' '}
                  <strong>
                    {executionResult.postCheck.adminAccountIntact ? 'SAĞLAM (KORUNDU)' : 'HATA'}
                  </strong>
                </div>
                <div>
                  • Kullanıcı profilleri (<code>users</code>):{' '}
                  <strong>
                    {executionResult.postCheck.usersIntact ? 'KORUNDU' : 'UYARI'} (
                    {executionResult.postCheck.preUsersCount ?? '?'} →{' '}
                    {executionResult.postCheck.postUsersCount ?? '?'})
                  </strong>
                </div>
                <div>
                  • Kalan sohbetler (<code>chats</code>):{' '}
                  <strong>{executionResult.postCheck.remainingChatsCount ?? '?'}</strong> • Kalan
                  mesajlar (<code>messages</code>):{' '}
                  <strong>{executionResult.postCheck.remainingMessagesCount ?? '?'}</strong>
                </div>
                {executionResult.postCheck.details.map((d, idx) => (
                  <div key={idx} className="text-amber-800 dark:text-amber-300">
                    • {d}
                  </div>
                ))}
              </div>

              {executionResult.failures.length > 0 && (
                <div className="p-3 rounded-2xl bg-rose-100 dark:bg-rose-500/20 border border-rose-300 dark:border-rose-500/40 text-[10px] text-rose-900 dark:text-rose-200 space-y-1">
                  <div className="font-black">
                    Hata / Yarım Kalan Kayıtlar ({executionResult.failures.length}):
                  </div>
                  {executionResult.failures.map((f, i) => (
                    <div key={i} className="font-mono break-all">
                      • {f.path} → {f.reason}
                    </div>
                  ))}
                </div>
              )}

              <pre className="p-3 rounded-2xl bg-slate-900 text-slate-100 text-[10px] font-mono overflow-x-auto max-h-72 whitespace-pre-wrap break-all">
                {buildExecutionReportText(executionResult)}
              </pre>
            </div>
          )}
        </>
      )}
    </div>
  );
};
