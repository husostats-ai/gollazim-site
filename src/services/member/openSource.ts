import { MAX_OPEN_BYTES, parseOpenList, type OpenList } from './openSchema'

// Üye sitesinin giriş ekranındaki "Günün paylaşılanları" için açık dosyayı (acik.json) getirir.
// Şifreli pakete, oturuma ve anahtarlara hiç dokunmaz. Dosya yoksa (404), ağ hatası varsa, dosya
// bozuksa, bilinmeyen bir sürümdeyse ya da çok büyükse sonuç "unavailable" olur: sayfa çökmez.
// Her zaman ağdan, önbelleksiz istenir (service worker da bu adrese karışmaz: kapsam dışıdır).

export type OpenState =
  | { kind: 'loading' }
  /** Bugünün listesi (en az bir satır) */
  | { kind: 'list'; list: OpenList }
  /** Dosya geçerli ama bugün için satır yok (ya da dosya başka bir güne ait) */
  | { kind: 'empty' }
  /** Dosya yok, ulaşılamadı ya da geçersiz */
  | { kind: 'unavailable' }

export type OpenFetch = (url: string, init: { cache: 'no-store'; credentials: 'omit' }) => Promise<{ ok: boolean; status: number; text(): Promise<string> }>

export async function loadOpenList(fetchImpl: OpenFetch, url: string, today: string, now: number): Promise<OpenState> {
  try {
    const response = await fetchImpl(`${url}${url.includes('?') ? '&' : '?'}t=${now}`, { cache: 'no-store', credentials: 'omit' })
    if (!response.ok) return { kind: 'unavailable' }
    const text = await response.text()
    if (text.length > MAX_OPEN_BYTES) return { kind: 'unavailable' }
    const list = parseOpenList(JSON.parse(text) as unknown)
    if (!list) return { kind: 'unavailable' }
    // Başka bir güne ait liste "günün paylaşılanları" olarak gösterilmez.
    if (list.day !== today || list.items.length === 0) return { kind: 'empty' }
    return { kind: 'list', list }
  } catch {
    return { kind: 'unavailable' }
  }
}
