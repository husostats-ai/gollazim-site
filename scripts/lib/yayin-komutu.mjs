// gunluk ve geri-al komutlarının ortak parçaları: terminalde onay sorusu ve MEVCUT yayın komutunun çağrılması.
import { spawnSync } from 'node:child_process'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { createInterface } from 'node:readline/promises'
import { fileURLToPath } from 'node:url'

const YAYINLA = join(dirname(fileURLToPath(import.meta.url)), '..', 'yayinla.mjs')

/** İndirilenler klasörü (GUNLUK_KLASOR ile değiştirilebilir) */
export const downloadsDir = () => process.env.GUNLUK_KLASOR ?? join(homedir(), 'İndirilenler')

/** Soruyu sorar; terminal yoksa boş yanıt döner (onay sayılmaz) */
export const askInTerminal = async (question) => {
  if (!process.stdin.isTTY) return ''
  const rl = createInterface({ input: process.stdin, output: process.stdout })
  try {
    return await rl.question(question)
  } finally {
    rl.close()
  }
}

/** scripts/yayinla.mjs <paket> <acik> <uyari-ham>; çıktısı olduğu gibi ekrana gelir */
export const runPublishCommand = async (paths, env = {}) => {
  const r = spawnSync(process.execPath, [YAYINLA, ...paths], { stdio: 'inherit', env: { ...process.env, ...env } })
  return r.status === 0 ? { ok: true } : { ok: false, error: `Yayın komutu ${r.status ?? r.signal} ile bitti.` }
}
