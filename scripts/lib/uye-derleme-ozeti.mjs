// ÜYE DERLEMESİNİN İÇERİK ÖZETİ (SHA-256). Üye sitesi bunu surum.json'da `buildDigest` olarak
// bildirir; admin derlemesi de aynı üye derlemesini bellekte yapıp özetini gömer. Admin'in
// "Yayınla" ekranı iki özeti karşılaştırır: aynıysa yayındaki üye sitesi bu sürümün üreteceği
// üye sitesiyle bayt bayt aynıdır (commit farklı olsa bile).
//
// Özet, surum.json DIŞINDAKİ tüm çıktı dosyalarını kapsar (surum.json özeti ve commit'i taşır).
// Biçim: yol sırasına göre her dosya için "<yol>\t<dosyanın sha256'sı>\n" satırları, bunların sha256'sı.
import { createHash } from 'node:crypto'

export const MEMBER_VERSION_FILE = 'surum.json'

const sha256 = (data) => createHash('sha256').update(data).digest('hex')

/** files: { path, content } (content: Buffer, Uint8Array ya da metin) */
export function memberBuildDigest(files) {
  const lines = files
    .filter((f) => f.path !== MEMBER_VERSION_FILE)
    .map((f) => `${f.path}\t${sha256(f.content)}\n`)
    .sort()
  return sha256(lines.join(''))
}
