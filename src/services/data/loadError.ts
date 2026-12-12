// Admin açılışında tarayıcıdaki veri okunamadığında gösterilen ekranın metinleri.
// Hata türü Dexie / IndexedDB hata adından çıkarılır; ekran nedeni ve ne yapılacağını söyler.

export type LoadErrorKind = 'version' | 'blocked' | 'closed' | 'quota' | 'unavailable' | 'render' | 'unknown'

export interface LoadErrorInfo {
  kind: LoadErrorKind
  /** Tarayıcının verdiği teknik ayrıntı (ad ve ileti); ekranda küçük yazılır */
  detail: string
}

export interface LoadErrorText {
  title: string
  /** Nedenin sade anlatımı */
  reason: string
  /** Ne yapılmalı (sırayla) */
  steps: string[]
  /** Yedekten geri yükleme bu ekranda önerilsin mi (eski sürümde veritabanı açılamaz, önerilmez) */
  offerRestore: boolean
}

const errorName = (error: unknown): string => {
  if (error && typeof error === 'object') {
    const { name, inner } = error as { name?: unknown; inner?: unknown }
    // Dexie bazı hataları sarar: asıl IndexedDB hatası "inner"dadır.
    if (name === 'OpenFailedError' || name === 'DatabaseClosedError') {
      const innerName = inner && typeof inner === 'object' ? (inner as { name?: unknown }).name : undefined
      if (typeof innerName === 'string' && innerName !== '') return innerName
    }
    if (typeof name === 'string') return name
  }
  return ''
}

/** Yakalanan hatayı ekrandaki türe çevirir. */
export function describeLoadError(error: unknown): LoadErrorInfo {
  const name = errorName(error)
  const message = error instanceof Error ? error.message : typeof error === 'string' ? error : ''
  const detail = [name, message].filter(Boolean).join(': ') || 'ayrıntı yok'
  if (name === 'VersionError') return { kind: 'version', detail }
  if (name === 'QuotaExceededError') return { kind: 'quota', detail }
  if (name === 'MissingAPIError' || name === 'InvalidStateError' || name === 'SecurityError') return { kind: 'unavailable', detail }
  if (name === 'DatabaseClosedError') return { kind: 'closed', detail }
  return { kind: 'unknown', detail }
}

/** Veritabanı yükseltmesi başka bir sekme yüzünden bekliyor */
export const BLOCKED_ERROR: LoadErrorInfo = { kind: 'blocked', detail: 'Veritabanı yükseltmesi başka bir sekme tarafından engellendi (blocked).' }

const DO_NOT_CLEAR = 'Tarayıcıda "site verilerini temizle" YAPMAYIN: veri büyük olasılıkla yerinde duruyor ve temizlenirse yalnızca yedekten geri gelir.'

export const LOAD_ERROR_TEXT: Record<LoadErrorKind, LoadErrorText> = {
  version: {
    title: 'Veritabanı sürümü bu sayfayla uyuşmuyor',
    reason: 'Tarayıcı, kayıtlı veritabanının bu sayfanın açabileceği sürümde olmadığını bildirdi (VersionError). Veri silinmedi.',
    steps: ['Sayfayı yenileyin (Ctrl+Shift+R).', 'Düzelmezse sitenin en güncel sürümünün yayınlandığını denetleyin; eski sürüm bu veritabanını açamaz.', DO_NOT_CLEAR],
    offerRestore: false,
  },
  blocked: {
    title: 'Veritabanı başka bir sekmede açık',
    reason: 'Site güncellendi ve veritabanını yeni sürüme geçirmesi gerekiyor, ama sitenin eski sürümü başka bir sekmede ya da pencerede açık olduğu için bekliyor.',
    steps: ['Bu sitenin açık olan diğer bütün sekmelerini kapatın.', 'Sonra bu sayfayı yenileyin.', DO_NOT_CLEAR],
    offerRestore: false,
  },
  closed: {
    title: 'Veritabanı bağlantısı kapandı',
    reason: 'Tarayıcı veritabanı bağlantısını kapattı (çoğunlukla site başka bir sekmede güncellendiği için).',
    steps: ['Sayfayı yenileyin.', 'Düzelmezse diğer sekmeleri kapatıp yeniden deneyin.', DO_NOT_CLEAR],
    offerRestore: true,
  },
  quota: {
    title: 'Tarayıcıda yer kalmadı',
    reason: 'Tarayıcı bu siteye ayrılan depolama alanının dolduğunu bildirdi; veri okunamadı ya da yazılamadı.',
    steps: ['Diskte yer açın ve sayfayı yenileyin.', DO_NOT_CLEAR, 'Veri yine açılmazsa son JSON yedeğini geri yükleyin.'],
    offerRestore: true,
  },
  unavailable: {
    title: 'Tarayıcı veri deposu kullanılamıyor',
    reason: 'Bu tarayıcı penceresinde veri deposu (IndexedDB) açılamadı. Gizli pencere, kapatılmış site verisi izni ya da tarayıcı ayarı buna yol açabilir.',
    steps: ['Siteyi her zamanki (gizli olmayan) tarayıcı penceresinde açın.', 'Tarayıcı ayarlarında bu site için veri saklama izninin açık olduğunu denetleyin.'],
    offerRestore: false,
  },
  render: {
    title: 'Sayfa çizilirken bir hata oluştu',
    reason: 'Uygulama verileri gösterirken beklenmeyen bir hatayla karşılaştı. Bu, bozuk ya da beklenmeyen bir kayıttan kaynaklanabilir.',
    steps: ['Sayfayı yenileyin.', 'Hata sürerse son JSON yedeğini geri yükleyin (önce mevcut verinin güvenlik yedeği istenir).', DO_NOT_CLEAR],
    offerRestore: true,
  },
  unknown: {
    title: 'Tarayıcıdaki veri okunamadı',
    reason: 'Uygulama açılırken tarayıcıdaki veri okunamadı.',
    steps: ['Sayfayı yenileyin.', 'Hata sürerse son JSON yedeğini geri yükleyin (önce mevcut verinin güvenlik yedeği istenir).', DO_NOT_CLEAR],
    offerRestore: true,
  },
}
