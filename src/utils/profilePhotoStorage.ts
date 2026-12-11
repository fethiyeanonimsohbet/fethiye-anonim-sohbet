import { deleteObject, getDownloadURL, listAll, ref, uploadBytes } from 'firebase/storage';
import { auth, storage } from '../firebase';

export const MAX_PROFILE_PHOTO_INPUT_BYTES = 15 * 1024 * 1024;
export const MAX_PROFILE_PHOTO_UPLOAD_BYTES = 5 * 1024 * 1024;
export const POST_REG_PHOTO_PROMPT_KEY_PREFIX = 'fethiye_post_reg_photo_prompt_';

const ALLOWED_IMAGE_EXTENSIONS = [
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.gif',
  '.heic',
  '.heif',
  '.avif',
  '.bmp',
];

export interface FileLikeValidationInput {
  name: string;
  type: string;
  size: number;
}

export function isCustomPhotoUrlOrData(value?: string | null): boolean {
  if (!value || typeof value !== 'string') return false;
  return (
    value.startsWith('data:image/') ||
    value.startsWith('http://') ||
    value.startsWith('https://')
  );
}

export function getResolvedProfilePhoto(
  profile?: { photoUrl?: string | null; avatarIcon?: string | null } | null
): string | null {
  if (!profile) return null;
  if (isCustomPhotoUrlOrData(profile.photoUrl)) {
    return profile.photoUrl || null;
  }
  if (isCustomPhotoUrlOrData(profile.avatarIcon)) {
    return profile.avatarIcon || null;
  }
  return null;
}

export function hasUserCustomProfilePhoto(
  profile?: { photoUrl?: string | null; avatarIcon?: string | null } | null
): boolean {
  return Boolean(getResolvedProfilePhoto(profile));
}

export function validateProfilePhotoFile(file: FileLikeValidationInput): {
  valid: boolean;
  error?: string;
} {
  if (!file || typeof file.size !== 'number' || file.size <= 0) {
    return {
      valid: false,
      error: 'Seçilen dosya boş görünüyor. Lütfen başka bir fotoğraf seçin.',
    };
  }

  const normalizedType = (file.type || '').trim().toLowerCase();
  const normalizedName = (file.name || '').trim().toLowerCase();

  if (normalizedType === 'image/svg+xml' || normalizedName.endsWith('.svg')) {
    return {
      valid: false,
      error: 'Güvenlik nedeniyle SVG dosyaları desteklenmiyor. Lütfen JPG, PNG veya WebP bir fotoğraf seçin.',
    };
  }

  const hasValidMime = normalizedType.startsWith('image/');
  const hasValidExt = ALLOWED_IMAGE_EXTENSIONS.some((ext) =>
    normalizedName.endsWith(ext)
  );

  if (!hasValidMime && !(normalizedType === '' && hasValidExt)) {
    return {
      valid: false,
      error: 'Lütfen galeriden geçerli bir fotoğraf dosyası seçin (ör. JPG, PNG, WebP).',
    };
  }

  if (file.size > MAX_PROFILE_PHOTO_INPUT_BYTES) {
    return {
      valid: false,
      error: 'Fotoğraf boyutu çok büyük (en fazla 15 MB). Lütfen daha küçük bir fotoğraf seçin.',
    };
  }

  return { valid: true };
}

export function mapProfilePhotoStorageError(err: unknown): string {
  const errObj = (err && typeof err === 'object' ? err : {}) as {
    code?: string;
    status?: number;
    status_?: number;
    serverResponse?: string | null;
    customData?: { serverResponse?: string | null };
  };
  const code = errObj.code || '';
  const status =
    typeof errObj.status === 'number'
      ? errObj.status
      : typeof errObj.status_ === 'number'
        ? errObj.status_
        : undefined;
  const serverResponse = String(
    errObj.serverResponse || errObj.customData?.serverResponse || ''
  );
  const message =
    err instanceof Error
      ? err.message
      : typeof err === 'string'
        ? err
        : '';
  const combinedLower = `${message} ${serverResponse}`.toLowerCase();

  if (
    code === 'storage/bucket-not-found' ||
    code === 'storage/project-not-found' ||
    code === 'storage/object-not-found' ||
    status === 404 ||
    combinedLower.includes('bucket does not exist') ||
    (code === 'storage/unknown' &&
      (combinedLower.includes('"code": 404') ||
        combinedLower.includes('not found')))
  ) {
    return 'Firebase Storage bu proje için henüz etkinleştirilmemiş (404). Lütfen Firebase Console > Storage bölümünden Storage alanını başlatıp storage.rules kurallarını yayınlayın.';
  }

  if (
    code === 'storage/unauthorized' ||
    code === 'permission-denied' ||
    status === 403 ||
    combinedLower.includes('unauthorized') ||
    combinedLower.includes('permission')
  ) {
    return 'Profil fotoğrafı yükleme izni reddedildi (403). E-posta doğrulamanızın tamamlandığından ve storage.rules kurallarının yayınlandığından emin olun.';
  }

  if (code === 'storage/unauthenticated' || status === 401) {
    return 'Fotoğraf yüklemek için oturumunuzu yenileyip tekrar deneyin.';
  }

  if (code === 'storage/canceled') {
    return 'Fotoğraf yükleme işlemi iptal edildi.';
  }

  if (code === 'storage/quota-exceeded' || status === 402) {
    return 'Depolama kotası aşıldı. Lütfen daha sonra tekrar deneyin.';
  }

  if (
    code === 'storage/retry-limit-exceeded' ||
    code === 'storage/network-request-failed' ||
    status === 0 ||
    combinedLower.includes('network') ||
    combinedLower.includes('offline') ||
    combinedLower.includes('timeout')
  ) {
    return 'İnternet bağlantısı zayıf veya kesildi. Lütfen bağlantınızı kontrol edip tekrar deneyin.';
  }

  if (
    message &&
    !message.startsWith('{') &&
    !message.toLowerCase().includes('firebase storage:')
  ) {
    return message;
  }

  return 'Profil fotoğrafı yüklenemedi. Lütfen tekrar deneyin.';
}

export function dataUrlToBlob(dataUrl: string): Blob {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) {
    throw new Error('Görsel verisi okunamadı.');
  }

  const header = dataUrl.slice(0, commaIdx);
  const body = dataUrl.slice(commaIdx + 1);
  const mimeMatch = header.match(/data:([^;]+)/i);
  const mimeType = mimeMatch?.[1] || 'image/jpeg';

  if (header.toLowerCase().includes(';base64')) {
    const binary = atob(body);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new Blob([bytes], { type: mimeType });
  }

  const decoded = decodeURIComponent(body);
  return new Blob([decoded], { type: mimeType });
}

export async function uploadProfilePhoto(
  uid: string,
  croppedDataUrl: string
): Promise<string> {
  if (!uid) {
    throw new Error('Kullanıcı oturumu bulunamadı. Lütfen tekrar giriş yapın.');
  }

  let blob: Blob;
  try {
    blob = dataUrlToBlob(croppedDataUrl);
  } catch (err) {
    throw new Error(mapProfilePhotoStorageError(err));
  }

  if (blob.size <= 0) {
    throw new Error('Hazırlanan görsel dosyası boş görünüyor. Lütfen başka bir fotoğraf seçin.');
  }

  if (blob.size > MAX_PROFILE_PHOTO_UPLOAD_BYTES) {
    throw new Error('Fotoğraf boyutu 5 MB sınırını aşıyor. Lütfen daha küçük bir fotoğraf seçin.');
  }

  const randomSuffix = Math.random().toString(36).slice(2, 10);
  const fileName = `${Date.now()}_${randomSuffix}.jpg`;
  const storageRef = ref(storage, `profile_photos/${uid}/${fileName}`);

  try {
    const activeUser = auth.currentUser;
    if (activeUser && activeUser.uid === uid && activeUser.emailVerified) {
      try {
        const tokenRes = await activeUser.getIdTokenResult();
        if (!tokenRes.claims.email_verified) {
          await activeUser.getIdToken(true);
        }
      } catch {
        // Token yenileme başarısız olsa bile yüklemeyi mevcut oturumla dene
      }
    }

    await uploadBytes(storageRef, blob, {
      contentType: blob.type || 'image/jpeg',
      cacheControl: 'public, max-age=31536000',
    });
    return await getDownloadURL(storageRef);
  } catch (err) {
    const diag = err as {
      code?: string;
      status?: number;
      status_?: number;
      serverResponse?: string | null;
      customData?: { serverResponse?: string | null };
      message?: string;
    };
    console.warn('Firebase Storage profile photo upload failed:', {
      code: diag?.code,
      status: diag?.status ?? diag?.status_,
      serverResponse: diag?.serverResponse ?? diag?.customData?.serverResponse,
      message: diag?.message,
    });
    throw new Error(mapProfilePhotoStorageError(err));
  }
}

export function extractOwnedStoragePathFromUrl(
  url?: string | null,
  uid?: string | null
): string | null {
  if (!url || !uid || !url.startsWith('https://')) return null;
  try {
    const parsed = new URL(url);
    const encodedPathMatch = parsed.pathname.match(/\/o\/(.+)$/);
    if (!encodedPathMatch) return null;
    const objectPath = decodeURIComponent(encodedPathMatch[1]);
    if (objectPath.startsWith(`profile_photos/${uid}/`)) {
      return objectPath;
    }
    return null;
  } catch {
    return null;
  }
}

export async function deleteProfilePhotoByUrl(
  url?: string | null,
  uid?: string | null
): Promise<void> {
  const objectPath = extractOwnedStoragePathFromUrl(url, uid);
  if (!objectPath) return;
  try {
    await deleteObject(ref(storage, objectPath));
  } catch {
    // Eski fotoğraf dosyası zaten yoksa veya Storage erişilemiyorsa akışı engelleme
  }
}

export async function deleteUserProfilePhotosFolder(uid: string): Promise<void> {
  if (!uid) return;
  try {
    const folderRef = ref(storage, `profile_photos/${uid}`);
    const listResult = await listAll(folderRef);
    await Promise.all(
      listResult.items.map((itemRef) => deleteObject(itemRef).catch(() => undefined))
    );
  } catch {
    // Klasör boşsa veya Storage devre dışıysa hesap silme akışını engelleme
  }
}

export function markPostRegistrationPhotoPromptPending(uid: string): void {
  if (!uid || typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(`${POST_REG_PHOTO_PROMPT_KEY_PREFIX}${uid}`, '1');
  } catch {
    // localStorage erişim hatalarını yoksay
  }
}

export function hasPendingPostRegistrationPhotoPrompt(uid?: string | null): boolean {
  if (!uid || typeof localStorage === 'undefined') return false;
  try {
    return localStorage.getItem(`${POST_REG_PHOTO_PROMPT_KEY_PREFIX}${uid}`) === '1';
  } catch {
    return false;
  }
}

export function clearPostRegistrationPhotoPromptPending(uid?: string | null): void {
  if (!uid || typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem(`${POST_REG_PHOTO_PROMPT_KEY_PREFIX}${uid}`);
  } catch {
    // localStorage erişim hatalarını yoksay
  }
}
