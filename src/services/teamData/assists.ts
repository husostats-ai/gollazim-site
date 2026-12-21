import type { AssistNote } from '../../types'
import { MEMBER_TEAM_ROWS, memberAssistText } from '../member/labels'

// "En çok asist yapanlar" (API oyuncu verisi): admin maç kartında "En çok gol atanlar" satırının altında; üye kartında
// aynı etiket ve aynı metinle (paket sürümü 18, yalnızca ad ve asist sayısı). Bilgi notudur; analize, yüzdeye, yıldıza,
// sıralamaya ve AI prompt'una girmez.

/** Kart satırının görünen etiketi (admin ve üye kartında aynı) */
export const ASSISTS_LABEL = MEMBER_TEAM_ROWS.assists.label
/** Etiketin tam metni (ipucu ve ekran okuyucu) */
export const ASSISTS_TITLE = `${MEMBER_TEAM_ROWS.assists.full} · bilgi notu, tahmin değildir`

/** "C. Palmer 3 asist" (üye kartıyla aynı metin) */
export const assistText = (p: AssistNote): string => memberAssistText(p)
