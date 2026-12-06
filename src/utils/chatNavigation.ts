import { collection, doc, getDocs, query, where } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { Chat, UserProfile } from '../types';
import { isPartnerAnonymousToViewer } from './anonymousIdentity';

export interface OpenChatParams {
  currentUid: string;
  hasProfile: boolean;
  targetUser: UserProfile;
  blockedUserIds: string[];
  hiddenChatIds: string[];
  onStartChat: (chatId: string, partner: UserProfile, isPending?: boolean) => void;
}

/**
 * Mevcut aktif, gizlenmemiş ve karşı tarafın anonim olmadığı bir 1-1 sohbet varsa onu açar;
 * karşı tarafın hâlâ anonim kaldığı sohbeti de-anonimize etmemek için onu açmaz,
 * yoksa Firestore'a henüz kayıt yazmadan geçici pendingChatId üretip sohbet ekranını başlatır.
 */
export const openOrStartPendingChat = async ({
  currentUid,
  hasProfile,
  targetUser,
  blockedUserIds,
  hiddenChatIds,
  onStartChat,
}: OpenChatParams): Promise<void> => {
  if (!currentUid || !hasProfile) return;

  if (targetUser.uid === currentUid) {
    throw new Error('Kendinizle sohbet başlatamazsınız.');
  }

  if (blockedUserIds.includes(targetUser.uid)) {
    throw new Error('Engellenmiş bir kullanıcıyla sohbet başlatılamaz.');
  }

  try {
    const chatsRef = collection(db, 'chats');
    const q = query(
      chatsRef,
      where('participantIds', 'array-contains', currentUid)
    );
    const snap = await getDocs(q);

    const allMatchingDocs = snap.docs.filter((d) => {
      const cData = d.data();
      const participants = (cData.participantIds as string[]) || [];
      return participants.includes(targetUser.uid);
    });

    allMatchingDocs.sort((a, b) => {
      const ta = new Date(
        (a.data().lastMessageTime || a.data().createdAt || 0) as string
      ).getTime();
      const tb = new Date(
        (b.data().lastMessageTime || b.data().createdAt || 0) as string
      ).getTime();
      return tb - ta;
    });

    const visibleMatchingDocs = allMatchingDocs.filter(
      (d) => !hiddenChatIds.includes(d.id)
    );
    const visibleKnownPartnerDocs = visibleMatchingDocs.filter((d) => {
      const cData = d.data() as Partial<Chat>;
      return !isPartnerAnonymousToViewer(cData, currentUid);
    });

    if (visibleKnownPartnerDocs.length > 0) {
      const existingVisibleChatId = visibleKnownPartnerDocs[0].id;
      onStartChat(existingVisibleChatId, targetUser, false);
      return;
    }

    const isBlockedByPartner = allMatchingDocs.some((d) => {
      const blockedBy = d.data().blockedByUserIds;
      return Array.isArray(blockedBy) && blockedBy.includes(targetUser.uid);
    });

    if (isBlockedByPartner) {
      throw new Error('Bu kullanıcı tarafından engellendiğiniz için yeni sohbet başlatılamaz.');
    }

    const newChatDocRef = doc(collection(db, 'chats'));
    const pendingChatId = newChatDocRef.id;
    onStartChat(pendingChatId, targetUser, true);
  } catch (err) {
    if (
      err instanceof Error &&
      err.message.includes('engellendiğiniz için yeni sohbet başlatılamaz')
    ) {
      throw err;
    }
    console.error('Chat start error:', err);
    handleFirestoreError(err, OperationType.LIST, 'chats');
  }
};
