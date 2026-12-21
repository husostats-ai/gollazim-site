import type { AssistNote } from '../../types'
import { memberShortName } from '../member/labels'

// TEST: "En çok asist yapanlar" (API oyuncu verisi). Yalnız admin maç kartında, "En çok gol atanlar" satırının
// altında gösterilir. Bilgi notudur; analize, yüzdeye, yıldıza, sıralamaya, AI prompt'una ve üye paketine girmez.

/** Kart satırının görünen etiketi (dar etiket sütunu) */
export const ASSISTS_LABEL = 'En çok asist (test)'
/** Etiketin tam metni (ipucu ve ekran okuyucu) */
export const ASSISTS_TITLE = 'En çok asist yapanlar (test) · bilgi notu, tahmin değildir'

/** "N. Jackson 5 asist" */
export const assistText = (p: AssistNote): string => `${memberShortName(p.name)} ${p.assists} asist`
