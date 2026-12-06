#!/usr/bin/env node

/**
 * ==============================================================================
 * Fethiye Anonim Sohbet — Takipçi Mutabakatı ve Geçiş Scripti (Firebase Admin SDK)
 * ==============================================================================
 * 
 * Bu script Firebase Admin SDK kullanarak:
 * 1. Fiziksel /follows kayıtlarını sayfalayarak tarar.
 * 2. Her kullanıcı için gerçek takipçi sayısını hesaplar.
 * 3. /users belgesindeki eski "followersCount" ile karşılaştırıp uyuşmazlıkları raporlar.
 * 4. Varsayılan olarak DRY-RUN (salt-okunur simülasyon) modunda çalışır.
 * 5. Canlı veritabanına yazmak için AÇIKÇA '--apply' parametresi ve 'CONFIRM_APPLY=yes' gerektirir.
 * 
 * GÜVENLİK:
 * - Hiçbir servis hesabı anahtarı veya gizli anahtar bu dosyaya yazılmaz.
 * - GOOGLE_APPLICATION_CREDENTIALS ortam değişkeni üzerinden harici anahtar dosyası referans alınır.
 * - İstemci güvenlik kurallarını (firestore.rules) delmez, Firebase IAM yetkisiyle doğrudan çalışır.
 * ==============================================================================
 */

import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { initializeApp, cert, applicationDefault } from 'firebase-admin/app';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';

// ANSI Renk Kodları
const RESET = '\x1b[0m';
const BOLD = '\x1b[1m';
const RED = '\x1b[31m';
const GREEN = '\x1b[32m';
const YELLOW = '\x1b[33m';
const BLUE = '\x1b[34m';
const CYAN = '\x1b[36m';
const GRAY = '\x1b[90m';

// Yapılandırma Bilgileri
const DEFAULT_PROJECT_ID = 'fethiye-anonim-sohbet-4a1d1';
const DEFAULT_DATABASE_ID = 'ai-studio-fethiyeanonimsoh-b699e453-71ab-4577-a5df-cfd40f014b89';

const isApplyMode = process.argv.includes('--apply');
const isConfirmed = process.env.CONFIRM_APPLY === 'yes';

console.log(`\n${BOLD}${CYAN}================================================================${RESET}`);
console.log(`${BOLD}${CYAN}   FETHİYE ANONİM SOHBET — TAKİPÇİ MUTABAKATI & GEÇİŞ SCRIPTI   ${RESET}`);
console.log(`${BOLD}${CYAN}================================================================${RESET}\n`);

if (!isApplyMode) {
  console.log(`${BOLD}${YELLOW}>>> MOD: DRY-RUN (SİMÜLASYON) <<<${RESET}`);
  console.log(`${GRAY}Veritabanında HİÇBİR değişiklik yapılmayacaktır. Yalnızca tarama ve analiz yapılacaktır.${RESET}\n`);
} else {
  if (!isConfirmed) {
    console.error(`${BOLD}${RED}[HATA] --apply parametresi ile canlı veritabanına yazabilmek için${RESET}`);
    console.error(`${BOLD}${RED}CONFIRM_APPLY=yes ortam değişkenini de belirtmelisiniz.${RESET}`);
    console.error(`${GRAY}Örnek: CONFIRM_APPLY=yes node scripts/reconcile.mjs --apply${RESET}\n`);
    process.exit(1);
  }
  console.log(`${BOLD}${RED}>>> DİKKAT: CANLI YAZMA MODU AKTİF (--apply + CONFIRM_APPLY=yes) <<<${RESET}`);
  console.log(`${YELLOW}Hesaplanan veriler /user_stats belgelerine yazılacak ve /users belgelerinden eski sayaçlar silinecektir.${RESET}\n`);
}

// 1. Firebase Admin SDK Başlatma
function initFirebaseAdmin() {
  const credPath = process.env.GOOGLE_APPLICATION_CREDENTIALS || process.env.SERVICE_ACCOUNT_KEY_PATH;

  let credential;
  if (credPath) {
    const fullPath = resolve(process.cwd(), credPath);
    if (!existsSync(fullPath)) {
      console.error(`${BOLD}${RED}[HATA] Belirtilen servis hesabı anahtarı bulunamadı:${RESET} ${fullPath}`);
      console.error(`${GRAY}Lütfen geçerli bir servis hesabı json dosyasının yolunu belirtin.${RESET}\n`);
      process.exit(1);
    }
    console.log(`${GREEN}✔ Servis hesabı anahtarı yüklendi:${RESET} ${credPath}`);
    credential = cert(JSON.parse(readFileSync(fullPath, 'utf-8')));
  } else {
    console.log(`${YELLOW}ℹ GOOGLE_APPLICATION_CREDENTIALS tanımlanmamış, ortamın varsayılan kimliği aranıyor...${RESET}`);
    credential = applicationDefault();
  }

  const app = initializeApp({
    credential,
    projectId: process.env.FIREBASE_PROJECT_ID || DEFAULT_PROJECT_ID,
  });

  const dbId = process.env.FIRESTORE_DATABASE_ID || DEFAULT_DATABASE_ID;
  const db = getFirestore(app, dbId);

  console.log(`${GREEN}✔ Firestore bağlantısı hazırlandı.${RESET}`);
  console.log(`  Proje ID:     ${BOLD}${app.options.projectId}${RESET}`);
  console.log(`  Veritabanı:   ${BOLD}${dbId}${RESET}\n`);

  return { app, db };
}

// 2. Ana Mutabakat Fonksiyonu
async function runReconciliation() {
  const { db } = initFirebaseAdmin();

  console.log(`${BOLD}${BLUE}Adım 1: /follows Koleksiyonu Taranıyor (Sayfalama ile)...${RESET}`);

  const actualFollowersMap = new Map(); // targetUid -> count
  let totalFollowsScanned = 0;
  let lastFollowDoc = null;
  let hasMoreFollows = true;

  while (hasMoreFollows) {
    let q = db.collection('follows').orderBy('__name__').limit(500);
    if (lastFollowDoc) {
      q = q.startAfter(lastFollowDoc);
    }

    const snap = await q.get();
    if (snap.empty) {
      hasMoreFollows = false;
    } else {
      totalFollowsScanned += snap.size;
      snap.docs.forEach((docSnap) => {
        const data = docSnap.data();
        if (data.targetUid && typeof data.targetUid === 'string') {
          const count = actualFollowersMap.get(data.targetUid) || 0;
          actualFollowersMap.set(data.targetUid, count + 1);
        }
      });
      lastFollowDoc = snap.docs[snap.docs.length - 1];
      process.stdout.write(`  -> Taranan takip kaydı: ${totalFollowsScanned}...\r`);
      if (snap.size < 500) {
        hasMoreFollows = false;
      }
    }
  }

  console.log(`\n${GREEN}✔ Takip taraması tamamlandı.${RESET} Toplam: ${BOLD}${totalFollowsScanned}${RESET} takip ilişkisi bulundu.`);
  console.log(`  En az 1 takipçisi olan kullanıcı sayısı: ${BOLD}${actualFollowersMap.size}${RESET}\n`);

  console.log(`${BOLD}${BLUE}Adım 2: /users Koleksiyonu Taranıyor ve Karşılaştırılıyor...${RESET}`);

  let totalUsersScanned = 0;
  let lastUserDoc = null;
  let hasMoreUsers = true;

  const discrepancies = [];
  const plannedWrites = [];

  while (hasMoreUsers) {
    let q = db.collection('users').orderBy('__name__').limit(300);
    if (lastUserDoc) {
      q = q.startAfter(lastUserDoc);
    }

    const snap = await q.get();
    if (snap.empty) {
      hasMoreUsers = false;
    } else {
      totalUsersScanned += snap.size;

      for (const uDoc of snap.docs) {
        const uid = uDoc.id;
        const uData = uDoc.data();
        const actualCount = actualFollowersMap.get(uid) || 0;
        const legacyCount = typeof uData.followersCount === 'number' ? uData.followersCount : null;

        const hasLegacy = legacyCount !== null;
        const isDiscrepant = hasLegacy && legacyCount !== actualCount;

        if (isDiscrepant) {
          discrepancies.push({
            uid,
            username: uData.username || uid,
            legacy: legacyCount,
            actual: actualCount,
          });
        }

        // Planlanan İşlemler
        plannedWrites.push({
          uid,
          username: uData.username || uid,
          actualCount,
          legacyCount,
          needsLegacyPurge: hasLegacy,
        });
      }

      lastUserDoc = snap.docs[snap.docs.length - 1];
      process.stdout.write(`  -> İncelenen kullanıcı: ${totalUsersScanned}...\r`);
      if (snap.size < 300) {
        hasMoreUsers = false;
      }
    }
  }

  console.log(`\n${GREEN}✔ Kullanıcı analizi tamamlandı.${RESET} Toplam: ${BOLD}${totalUsersScanned}${RESET} kullanıcı incelendi.\n`);

  // 3. Rapor ve Uyuşmazlık Tablosu
  console.log(`${BOLD}${CYAN}================================================================${RESET}`);
  console.log(`${BOLD}${CYAN}                       MUTABAKAT RAPORU                         ${RESET}`);
  console.log(`${BOLD}${CYAN}================================================================${RESET}`);
  console.log(`Toplam Kullanıcı:                    ${BOLD}${totalUsersScanned}${RESET}`);
  console.log(`Fiziksel /follows Kayıtları:        ${BOLD}${totalFollowsScanned}${RESET}`);
  console.log(`Eski /users.followersCount Taşıyan:  ${BOLD}${plannedWrites.filter(p => p.needsLegacyPurge).length}${RESET}`);
  console.log(`Tespit Edilen Sayaç Uyuşmazlıkları:  ${discrepancies.length > 0 ? `${BOLD}${RED}${discrepancies.length}${RESET}` : `${BOLD}${GREEN}0 (Tam Uyumlu)${RESET}`}`);
  console.log(`${BOLD}${CYAN}----------------------------------------------------------------${RESET}\n`);

  if (discrepancies.length > 0) {
    console.log(`${BOLD}${YELLOW}Sayaç Uyuşmazlığı Bulunan Kullanıcılar:${RESET}`);
    discrepancies.slice(0, 20).forEach((d) => {
      console.log(`  - @${d.username.padEnd(20)} | Eski Kayıt: ${String(d.legacy).padStart(4)} | Gerçek Takip: ${BOLD}${GREEN}${String(d.actual).padStart(4)}${RESET}`);
    });
    if (discrepancies.length > 20) {
      console.log(`  ... ve ${discrepancies.length - 20} kullanıcı daha.`);
    }
    console.log();
  }

  // 4. Planlanan İşlem Detayları
  console.log(`${BOLD}${BLUE}Planlanan Veritabanı Değişiklikleri:${RESET}`);
  console.log(`  1. /user_stats/{uid} belgeleri güncellenecek / oluşturulacak : ${BOLD}${plannedWrites.length}${RESET} adet`);
  console.log(`  2. /users/{uid} belgelerinden followersCount temizlenecek   : ${BOLD}${plannedWrites.filter(p => p.needsLegacyPurge).length}${RESET} adet\n`);

  // 5. Canlıya Uygulama veya Dry-Run Bitişi
  if (!isApplyMode) {
    console.log(`${BOLD}${YELLOW}================================================================${RESET}`);
    console.log(`${BOLD}${YELLOW}   [DRY-RUN TAMAMLANDI] HİÇBİR VERİ DEĞİŞTİRİLMEDİ              ${RESET}`);
    console.log(`${BOLD}${YELLOW}================================================================${RESET}`);
    console.log(`Gerçek veritabanına bu değişiklikleri yazmak için şu komutu çalıştırabilirsiniz:`);
    console.log(`  ${BOLD}${GREEN}CONFIRM_APPLY=yes node scripts/reconcile.mjs --apply${RESET}\n`);
    return;
  }

  // GERÇEK UYGULAMA (SADECE --apply ve CONFIRM_APPLY=yes İLE)
  console.log(`${BOLD}${RED}Canlı veritabanına yazılıyor... (Toplu Batch İşlemleri)${RESET}`);

  const nowIso = new Date().toISOString();
  let currentBatch = db.batch();
  let opCount = 0;
  let committedBatches = 0;

  for (const item of plannedWrites) {
    // 1. /user_stats/{uid} belgesine mutlak gerçek sayıyı yaz
    const statsRef = db.collection('user_stats').doc(item.uid);
    currentBatch.set(
      statsRef,
      {
        userId: item.uid,
        followersCount: item.actualCount,
        showFollowersCount: true,
        updatedAt: nowIso,
      },
      { merge: true }
    );
    opCount++;

    // 2. /users/{uid} belgesinden followersCount alanını sil
    if (item.needsLegacyPurge) {
      const userRef = db.collection('users').doc(item.uid);
      currentBatch.update(userRef, {
        followersCount: FieldValue.delete(),
      });
      opCount++;
    }

    // 400 operasyonda bir commit et (Firestore limiti 500'dür)
    if (opCount >= 400) {
      await currentBatch.commit();
      committedBatches++;
      process.stdout.write(`  -> Batch #${committedBatches} uygulandı (${committedBatches * 400} operasyon)...\r`);
      currentBatch = db.batch();
      opCount = 0;
    }
  }

  if (opCount > 0) {
    await currentBatch.commit();
    committedBatches++;
  }

  console.log(`\n\n${BOLD}${GREEN}✔ TÜM MUTABAKAT VE GEÇİŞ İŞLEMLERİ BAŞARIYLA TAMAMLANDI!${RESET}`);
  console.log(`  - İşlenen Kullanıcı:      ${plannedWrites.length}`);
  console.log(`  - Temizlenen Eski Alan:   ${plannedWrites.filter(p => p.needsLegacyPurge).length}`);
  console.log(`  - Başarılı Batch Sayısı:  ${committedBatches}\n`);
}

runReconciliation().catch((err) => {
  console.error(`\n${BOLD}${RED}[KRİTİK HATA]:${RESET}`, err.message);
  if (err.stack) {
    console.error(GRAY + err.stack + RESET);
  }
  process.exit(1);
});
