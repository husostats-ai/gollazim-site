// Widget uyarı dosyasının şifrelenmesi (yalnızca yerel yayın komutu; admin sitesine GİRMEZ).
//
// Biçim (uyari.bin): 1 bayt sürüm (0x01) + 12 bayt rastgele IV + AES-256-GCM şifreli veri + 16 bayt etiket.
// Ek doğrulama verisi (AAD) yoktur. Anahtar 32 bayttır ve YALNIZCA yerel dosyadan okunur
// (varsayılan ~/.gollazim/uyari.key, izin 600). Anahtar hiçbir zaman ekrana, loga, repoya yazılmaz.
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import { readFileSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

export const UYARI_BIN_VERSION = 1
export const UYARI_IV_BYTES = 12
export const UYARI_TAG_BYTES = 16
export const UYARI_KEY_BYTES = 32
export const DEFAULT_UYARI_KEY_PATH = join(homedir(), '.gollazim', 'uyari.key')

/** plaintext: Buffer | Uint8Array; key: 32 bayt; iv yalnızca test vektörü için verilir (verilmezse rastgele) */
export function encryptUyari(plaintext, key, iv = randomBytes(UYARI_IV_BYTES)) {
  if (key.length !== UYARI_KEY_BYTES) throw new Error('anahtar 32 bayt değil')
  if (iv.length !== UYARI_IV_BYTES) throw new Error('IV 12 bayt değil')
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const body = Buffer.concat([cipher.update(plaintext), cipher.final()])
  return Buffer.concat([Buffer.from([UYARI_BIN_VERSION]), Buffer.from(iv), body, cipher.getAuthTag()])
}

/** Şifreyi çözer; sürüm, boyut ya da etiket uymazsa hata verir */
export function decryptUyari(data, key) {
  const buf = Buffer.from(data)
  if (key.length !== UYARI_KEY_BYTES) throw new Error('anahtar 32 bayt değil')
  if (buf.length < 1 + UYARI_IV_BYTES + UYARI_TAG_BYTES) throw new Error('dosya çok kısa')
  if (buf[0] !== UYARI_BIN_VERSION) throw new Error(`desteklenmeyen sürüm ${buf[0]}`)
  const iv = buf.subarray(1, 1 + UYARI_IV_BYTES)
  const tag = buf.subarray(buf.length - UYARI_TAG_BYTES)
  const body = buf.subarray(1 + UYARI_IV_BYTES, buf.length - UYARI_TAG_BYTES)
  const decipher = createDecipheriv('aes-256-gcm', key, iv)
  decipher.setAuthTag(tag)
  return Buffer.concat([decipher.update(body), decipher.final()])
}

/** Yerel anahtar dosyasını okur: tam 32 bayt ve yalnızca sahibine açık (600) olmalı. İçerik döndürülür, yazdırılmaz. */
export function readUyariKey(path = DEFAULT_UYARI_KEY_PATH) {
  let info
  try {
    info = statSync(path)
  } catch {
    throw new Error(`anahtar dosyası yok: ${path} (oluşturmak için: umask 077; mkdir -p ~/.gollazim; openssl rand -out ~/.gollazim/uyari.key 32)`)
  }
  if ((info.mode & 0o077) !== 0) throw new Error(`anahtar dosyasının izni çok açık (${(info.mode & 0o777).toString(8)}); chmod 600 ${path}`)
  const key = readFileSync(path)
  if (key.length !== UYARI_KEY_BYTES) throw new Error(`anahtar dosyası ${UYARI_KEY_BYTES} bayt değil (${key.length})`)
  return key
}
