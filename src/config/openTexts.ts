import { LEGAL_NOTICE } from '../member/legalNotice'
import { DEFAULT_MEMBER_TEXTS } from './memberTexts'

// Üye sitesinin GİRİŞ YAPMADAN görülen bölümünün ("Günün paylaşılanları" ve "Nasıl çalışır")
// ve uygulama modunun (Android) metinleri. Düzenlemek için tek yer burasıdır.
//
// "Nasıl çalışır" yeni bir iddia içermez: üye sitesinin mevcut yasal uyarı metnini (legalNotice.ts)
// ve sabit uyarıyı (memberTexts.ts) aynen kullanır. Nötr dil: "listelendi"; üyelik, fiyat, satın alma,
// mesajla iletişim ya da dış sayfaya yönlendiren hiçbir metin yoktur. Üye derleme denetiminin yasak
// terimleri (scripts/lib/uye-cikti-denetim.mjs) burada da geçerlidir.

export const OPEN_TEXTS = {
  sharedTitle: 'GÜNÜN PAYLAŞILANLARI',
  sharedIntro: 'Bugün sosyal medya görsellerinde, maç başlamadan önce paylaşılan maçlar listelendi.',
  /** Görseldeki not ile aynı */
  percentNote: 'Yüzde = geçmiş verilere dayanır; olasılık ya da kesinlik göstermez',
  timeZone: 'Saatler TSİ',
  loading: 'Liste yükleniyor…',
  /** Dosya geçerli ama bugün için satır yok */
  emptyToday: 'Bugün için paylaşılan liste yok.',
  /** Dosya yok, ulaşılamadı ya da bozuk */
  unavailable: 'Şu an gösterilecek liste yok',
  howTitle: 'NASIL ÇALIŞIR',
  howParagraphs: LEGAL_NOTICE.paragraphs,
  /** "bahis tavsiyesi değildir, sonuç garantisi vermez, 18+" */
  disclaimer: DEFAULT_MEMBER_TEXTS.disclaimer,
} as const


/**
 * Uygulama modu (Android uygulaması, src/member/appMode.ts) metinleri. Uygulama modunda giriş ekranında
 * üyelikle ilgili tek cümle budur; satın alma, fiyat, mesajla üyelik, "üye ol" ve dış sayfa yönlendirmesi
 * ile sosyal medya hesapları gösterilmez. Web sitesi ve PWA'da mevcut metinler aynen kalır.
 */
export const APP_MODE_TEXTS = {
  /** Hesap notunun ("Hesap kişiye özeldir, paylaşılamaz.") yerine */
  loginNote: 'Bu uygulama GOL LAZIM üyelerine yöneliktir.',
  /** "Bu hesabın erişimi sona ermiş." uyarısının nötr eşi (yenileme ya da satın alma çağrışımı olmadan) */
  revoked: 'Bu hesapla şu an giriş yapılamıyor.',
} as const

/**
 * Giriş yapmadan görülen ana ekranın kilitli kategori listesi ve giriş penceresi. Kategori adları
 * sabit kayıt defterinden (config/categories.ts) gelir; burada yalnızca çevresindeki metinler vardır.
 * "Üyelik" sözcüğü uygulama modunda kullanılmaz: orada nötr eşi (loginLeadApp) gösterilir.
 */
export const LOCKED_TEXTS = {
  title: 'KATEGORİLER',
  intro: 'Listeleri görmek için giriş yapın.',
  /** Kilitli düğmenin ekran okuyucu eki: "<kategori>: giriş gerekli" */
  locked: 'giriş gerekli',
  loginButton: 'ÜYE GİRİŞİ',
  dialogTitle: 'ÜYE GİRİŞİ',
  loginLead: 'Üyelik bilgilerinizle giriş yapın.',
  loginLeadApp: 'Hesap bilgilerinizle giriş yapın.',
  /** Kategoriye basılarak açıldıysa: "Giriş sonrası açılacak: 2.5 ÜST" */
  target: 'Giriş sonrası açılacak:',
  cancel: 'Vazgeç',
} as const
