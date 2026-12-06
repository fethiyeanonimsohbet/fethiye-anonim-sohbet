import metadata from '../../metadata.json';

export type SettingsInfoSectionId =
  | 'help'
  | 'privacy-policy'
  | 'terms'
  | 'contact-us';

export type InfoTone = 'teal' | 'navy' | 'orange';

export interface InfoSubsection {
  title: string;
  paragraphs?: string[];
  bullets?: string[];
  pendingNote?: string;
}

export interface SettingsInfoSectionData {
  id: SettingsInfoSectionId;
  title: string;
  shortDescription: string;
  categoryLabel: string;
  tone: InfoTone;
  draftNotice?: string;
  intro: string;
  subsections: InfoSubsection[];
  relatedSections?: {
    id: SettingsInfoSectionId;
    label: string;
  }[];
}

export const SUPPORT_EMAIL = 'fethiyeanonimsohbet@gmail.com';

// Uygulama sürüm ve paket bilgileri metadata.json, capacitor.config.ts ve android/app/build.gradle dosyalarından alınmıştır.
export const APP_INFO = {
  name: metadata.name || 'Fethiye Anonim Sohbet',
  description:
    metadata.description ||
    'Fethiye ve çevresi için güvenli, modern ve anonim birebir sohbet uygulaması.',
  versionName: '1.0',
  versionCode: 1,
  applicationId: 'com.fethiye.anonimsohbet',
} as const;

export const SETTINGS_INFO_MENU_ORDER: SettingsInfoSectionId[] = [
  'help',
  'privacy-policy',
  'terms',
  'contact-us',
];

export const SETTINGS_INFO_SECTIONS: Record<SettingsInfoSectionId, SettingsInfoSectionData> = {
  help: {
    id: 'help',
    title: 'Yardım',
    shortDescription: 'Hesap dondurma, silme, engelleme, şikâyet ve itiraz',
    categoryLabel: 'Yardım',
    tone: 'teal',
    intro:
      'Hesap ayarları, gizlilik kontrolleri, engelleme, şikâyet ve itiraz süreçleriyle ilgili temel bilgileri aşağıda bulabilirsiniz.',
    subsections: [
      {
        title: 'Hesabı Dondurma',
        paragraphs: [
          'Hesabınıza ara vermek için Ayarlar > Hesap ve Güvenlik altından "Hesabı Dondur" seçeneğini kullanabilirsiniz. Hesabınız dondurulduğunda Keşfet ve aramalarda görünmezsiniz, bilgileriniz silinmez ve tekrar giriş yaptığınızda hesabınızı yeniden açabilirsiniz.',
        ],
      },
      {
        title: 'Hesap ve Veri Silme',
        paragraphs: [
          'Ayarlar > Hesap ve Güvenlik altından hesabınızı kalıcı olarak silebilirsiniz. Silme işlemi tamamlandığında profiliniz, takip kayıtlarınız, kullanıcı adınız ve kendi gönderdiğiniz mesajlar silinir.',
          'Sohbet ettiğiniz kişinin mesajları, kapatılan sohbet kaydı, geçmiş şikâyetler, yönetici bildirimleri, ayrılma nedeni notunuz ve varsa yasaklama itirazınız otomatik olarak silinmez. Uygulamaya erişemiyorsanız silme talebinizi e-posta ile iletebilirsiniz.',
        ],
        pendingNote:
          'Otomatik silinmeyen kayıtların ne kadar süre saklanacağı ve mağaza için harici web silme sayfası henüz belirlenmemiştir.',
      },
      {
        title: 'Engelleme ve Şikâyet Etme',
        paragraphs: [
          'Sohbet ekranındaki menüden "Kullanıcıyı Engelle" seçeneğiyle karşı tarafın size mesaj göndermesini hemen durdurabilirsiniz; engeli Ayarlar üzerinden kaldırabilirsiniz. Kural ihlallerini aynı menüdeki "Kullanıcıyı Şikâyet Et" seçeneğiyle bildirebilirsiniz.',
        ],
      },
      {
        title: 'Yasaklanma ve İtiraz Hakkı',
        paragraphs: [
          'Kurallara aykırı kullanım nedeniyle askıya alınan hesaplar, kilit ekranındaki "Karara İtiraz Et" bölümünden hesap boyunca yalnızca bir kez itiraz gönderebilir. Başvuru sonucunu aynı ekrandan görebilirsiniz; itiraz reddedilirse yeni bir başvuru yapılamaz.',
        ],
      },
      {
        title: 'Gizlilik Ayarları ve Uygulama Kilidi',
        paragraphs: [
          'Ayarlar üzerinden Hayalet Modu, Keşfet görünürlüğü ve okundu bilgisini yönetebilirsiniz. İsterseniz 4 haneli PIN kilidi açabilir, mevcut PIN\'inizi değiştirebilir veya unuttuğunuzda kilit ekranından e-posta doğrulamasıyla sıfırlayabilirsiniz.',
        ],
      },
    ],
    relatedSections: [
      { id: 'privacy-policy', label: 'Gizlilik Politikası' },
      { id: 'terms', label: 'Kullanım Şartları' },
      { id: 'contact-us', label: 'Bize Ulaşın' },
    ],
  },

  'privacy-policy': {
    id: 'privacy-policy',
    title: 'Gizlilik Politikası',
    shortDescription: 'İşlenen veriler, KVKK aydınlatma ve gizlilik hakları',
    categoryLabel: 'Gizlilik ve KVKK',
    tone: 'orange',
    draftNotice:
      'Bu sayfa 6698 sayılı KVKK kapsamında hazırlanmış ön bilgilendirme taslağıdır; açık rıza metni değildir. Veri sorumlusu bilgileri, yurt dışına aktarım güvenceleri ve saklama süreleri henüz tamamlanmamıştır.',
    intro:
      'Fethiye Anonim Sohbet\'te hangi kişisel verilerinizin işlendiğini, nasıl kullanıldığını, nerede saklandığını ve haklarınızı aşağıda sade şekilde bulabilirsiniz.',
    subsections: [
      {
        title: 'Veri Sorumlusu ve Açık Rıza Ayrımı',
        paragraphs: [
          'Bu metin yalnızca bilgilendirme amaçlıdır ve açık rıza onayı almaz. Açık rıza gerektiren bir durum ortaya çıkarsa bunun için ayrıca onay istenir.',
        ],
        bullets: [
          'Veri Sorumlusu (Gerçek Kişi): [Ad Soyad - eklenecek]',
          'Tebligat Adresi: [Açık adres - eklenecek]',
          `İletişim E-postası: ${SUPPORT_EMAIL}`,
        ],
        pendingNote:
          'Doldurulması Gereken Alanlar: Veri sorumlusu gerçek kişinin ad-soyad ve açık tebligat adresi henüz eklenmemiştir.',
      },
      {
        title: 'Hangi Bilgiler İşlenir ve Ne Amaçla Kullanılır?',
        paragraphs: [
          'Bilgileriniz kayıt olma, profil düzenleme, mesajlaşma, şikâyet/itiraz bildirimi ve ayar güncellemeleri sırasında uygulama üzerinden toplanır. Uygulamada reklam takibi veya analiz ölçümü kullanılmaz.',
        ],
        bullets: [
          'Hesap ve Profil Bilgileri: E-posta adresiniz, kullanıcı adınız, görünen adınız, seçtiğiniz Fethiye semti, simgeniz ve gizlilik tercihleriniz (üyelik, doğrulama ve hesap güvenliği için; e-posta adresiniz diğer kullanıcılara gösterilmez).',
          'Sohbet ve Etkileşim Bilgileri: Takip kayıtları, sohbete özel anonim takma adlar, metin mesajları, ses kayıtları ve fotoğraflar (birebir sohbet ve bildirimler için; tek seferlik fotoğraflar açıldıktan sonra kaldırılır).',
          'Güvenlik ve Moderasyon Kayıtları: Engelleme listesi, şikâyet bildirimleri, yasaklama itirazları ve yönetici bildirimleri (topluluk güvenliğini sağlamak ve ihlalleri incelemek için).',
          'Cihaz Tercihleri: Tema seçimi, bildirim izni ve kullanıyorsanız cihazınızda saklanan 4 haneli Uygulama Kilidi PIN\'i (cihaz dışına gönderilmez).',
        ],
        pendingNote:
          'Netleştirilecek Alan: İşlenen her veri grubunun KVKK madde 5 kapsamındaki hukuki sebebi henüz ayrıca eşleştirilmemiştir.',
      },
      {
        title: 'Hizmet Sağlayıcılar ve Yurt Dışına Aktarım (KVKK m.9)',
        paragraphs: [
          'Uygulama verileri Google\'ın bulut ve kimlik doğrulama hizmetleri kullanılarak işlenir. Ana veritabanı sunucuları Londra, Birleşik Krallık bölgesinde yer almaktadır; kimlik doğrulama ve diğer yardımcı servislerin tam olarak hangi ülkede veri işlediği ise doğrulanmamıştır.',
          'Verileriniz reklam amacıyla satılmaz ve paylaşılmaz; diğer kullanıcılar yalnızca açık profilinizi veya anonim sohbetlerdeki takma adınızı görür. Kanunen zorunlu hâllerde yetkili kamu kurumlarına aktarım yapılabilir.',
          'Veriler Türkiye dışındaki sunucularda işlendiği için KVKK\'nın 9. maddesi kapsamındaki yurt dışına aktarım kuralları geçerlidir. Bu bilgilendirme metni tek başına yurt dışına aktarım için hukuki dayanak oluşturmaz.',
        ],
        pendingNote:
          'Tamamlanmamış Alan: KVKK m.9 kapsamında yeterlilik kararı, standart sözleşme, açık rıza veya başka bir aktarım güvencesinin uygulandığı doğrulanmamıştır; bu koşullar henüz tamamlanmamıştır.',
      },
      {
        title: 'Saklama Süreleri ve Yaş Sınırı',
        paragraphs: [
          'Hesabınızı sildiğinizde profiliniz, takip kayıtlarınız ve kendi mesajlarınız silinir; ancak karşı tarafın mesajları, şikâyet kayıtları, yönetici bildirimleri, ayrılma nedeni notu ve itiraz kayıtları otomatik silme sürecinde silinmez.',
        ],
        pendingNote:
          'Netleştirilecek Alanlar: Otomatik silinmeyen kayıtlar için kesin saklama ve imha süreleri, asgari kullanım yaşı (ör. 18 yaş) ve yürürlük tarihi henüz belirlenmemiştir.',
      },
      {
        title: 'KVKK m.11 Kapsamındaki Haklarınız',
        bullets: [
          'Kişisel verilerinizin işlenip işlenmediğini, işlenme amacını ve amacına uygun kullanılıp kullanılmadığını öğrenme,',
          'Verilerinizin yurt içinde veya yurt dışında aktarıldığı üçüncü kişileri bilme,',
          'Eksik veya yanlış işlenen verilerin düzeltilmesini, şartları oluştuğunda silinmesini ve bu işlemin aktarılan üçüncü kişilere bildirilmesini isteme,',
          'Otomatik sistemlerle yapılan analizlere itiraz etme ve kanuna aykırı işleme nedeniyle zararın giderilmesini talep etme.',
        ],
        pendingNote:
          `Taleplerinizi şimdilik ${SUPPORT_EMAIL} adresine iletebilirsiniz; yazılı başvuru için açık tebligat adresi ([Açık adres - eklenecek]) veri sorumlusu bilgileriyle birlikte tamamlanacaktır.`,
      },
    ],
    relatedSections: [
      { id: 'help', label: 'Yardım' },
      { id: 'terms', label: 'Kullanım Şartları' },
      { id: 'contact-us', label: 'Bize Ulaşın' },
    ],
  },

  terms: {
    id: 'terms',
    title: 'Kullanım Şartları',
    shortDescription: 'Üyelik, kullanıcı sorumlulukları, kurallar ve yaptırımlar',
    categoryLabel: 'Kullanım Şartları',
    tone: 'navy',
    draftNotice:
      'Bu metin uygulamanın kullanım kurallarını özetleyen bir taslaktır; işleten bilgileri ve eksik hukuki alanlar henüz tamamlanmamıştır.',
    intro:
      'Fethiye Anonim Sohbet\'i kullanırken geçerli olan temel üyelik, kullanıcı sorumluluğu, topluluk ve yaptırım kuralları aşağıdadır.',
    subsections: [
      {
        title: 'Üyelik ve Hesap Güvenliği',
        paragraphs: [
          'Uygulamayı kullanabilmek için doğrulanmış bir e-posta adresi ve benzersiz bir kullanıcı adı gerekir; yönetici veya sistem unvanlarını taklit eden kullanıcı adları seçilemez. Şifrenizin ve cihazınızdaki 4 haneli PIN kodunun güvenliği sizin sorumluluğunuzdadır.',
          'Uygulama bireysel olarak geliştirilmekte olup teknik bakım veya bağlantı koşullarına bağlı geçici kesintiler yaşanabilir.',
        ],
        pendingNote:
          'Doldurulması Gereken Alan: Uygulamayı kullanmak için gereken asgari yaş sınırı (ör. 18 yaş) henüz netleştirilmemiştir.',
      },
      {
        title: 'Topluluk Kuralları ve Yasaklanan Davranışlar',
        paragraphs: [
          'Uygulama içindeki tüm davranışlarınızdan; paylaştığınız metin mesajlarından, fotoğraflardan, ses kayıtlarından ve profil bilgilerinizden bizzat sorumlusunuz. Anonimlik kimseyi rahatsız etmek veya hukuka aykırı davranmak için kullanılamaz; aşağıdaki davranışlar yasaktır:',
        ],
        bullets: [
          'Hakaret, tehdit, şantaj, taciz, zorbalık, ayrımcılık veya nefret söylemi içeren ifadeler kullanmak,',
          'Karşı taraf istemediği hâlde ısrarla mesaj, fotoğraf veya ses kaydı göndermek,',
          'Yasa dışı, müstehcen veya şiddet içeren içerik paylaşmak,',
          'Spam, izinsiz reklam, dolandırıcılık veya oltalama bağlantıları göndermek,',
          'Başkalarının gizliliğini veya kişisel bilgilerini izinsiz paylaşmak ya da kendini yönetici gibi tanıtmak.',
        ],
      },
      {
        title: 'Yaptırımlar ve İtiraz',
        paragraphs: [
          'Kurallara aykırı davranan hesaplar inceleme sonucunda askıya alınabilir (yasaklanabilir). Yasaklanan kullanıcılar, kilit ekranından hesabı boyunca yalnızca bir kez itiraz başvurusu yapabilir.',
        ],
      },
      {
        title: 'Eksik Hukuki Bilgiler',
        pendingNote:
          'Doldurulması Gereken Alanlar: Uygulamayı işleten gerçek kişi bilgileri ([Ad Soyad - eklenecek], [Açık adres - eklenecek]), sorumluluk sınırları ve uyuşmazlık çözüm hükümleri henüz eklenmemiştir.',
      },
    ],
    relatedSections: [
      { id: 'help', label: 'Yardım' },
      { id: 'privacy-policy', label: 'Gizlilik Politikası' },
      { id: 'contact-us', label: 'Bize Ulaşın' },
    ],
  },

  'contact-us': {
    id: 'contact-us',
    title: 'Bize Ulaşın',
    shortDescription: 'Kısa tanıtım ve destek e-posta adresi',
    categoryLabel: 'İletişim',
    tone: 'teal',
    intro:
      'Fethiye Anonim Sohbet, Fethiye ve çevresindeki kullanıcıların kimliklerini gizleyerek güvenli ve saygılı biçimde birebir sohbet edebilmeleri için geliştirilen yerel bir mesajlaşma uygulamasıdır.',
    subsections: [
      {
        title: 'Destek ve İletişim',
        paragraphs: [
          `Teknik sorunlar, hesap talepleri, gizlilik veya KVKK başvurularınız için ${SUPPORT_EMAIL} adresine kullanıcı adınızla birlikte yazabilirsiniz.`,
        ],
      },
      {
        title: 'İşleten Bilgileri',
        bullets: [
          'İşleten / Geliştirici (Gerçek Kişi): [Ad Soyad - eklenecek]',
          'Tebligat Adresi: [Açık adres - eklenecek]',
          `Destek E-postası: ${SUPPORT_EMAIL}`,
        ],
        pendingNote:
          'Doldurulması Gereken Alanlar: Gerçek kişi ad-soyad ve açık tebligat adresi henüz eklenmemiştir; destek için kesin bir yanıt süresi taahhüdü bulunmamaktadır.',
      },
    ],
    relatedSections: [
      { id: 'help', label: 'Yardım' },
      { id: 'privacy-policy', label: 'Gizlilik Politikası' },
      { id: 'terms', label: 'Kullanım Şartları' },
    ],
  },
};
