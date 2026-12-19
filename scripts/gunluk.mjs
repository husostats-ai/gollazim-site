// npm run gunluk [-- --evet] : günlük yayın akışı. Ayrıntı: scripts/lib/gunluk.mjs (seçim, denetim, taşıma).
// Gönderim MEVCUT yayın komutuyla yapılır: node scripts/yayinla.mjs <paket> <acik> <uyari-ham> (ikinci mantık yok).
// Klasör: ~/İndirilenler (GUNLUK_KLASOR ile değiştirilebilir). Anahtar okunmaz, yazdırılmaz.
import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { createInterface } from 'node:readline/promises'
import { fileURLToPath } from 'node:url'
import { HELP, runDaily } from './lib/gunluk.mjs'

const args = process.argv.slice(2)
if (args.includes('--help') || args.includes('-h')) {
  console.log(HELP)
  process.exit(0)
}
const unknown = args.filter((a) => a !== '--evet')
if (unknown.length > 0) {
  console.error(`Bilinmeyen argüman: ${unknown.join(' ')}\n\n${HELP}`)
  process.exit(1)
}

const dir = process.env.GUNLUK_KLASOR ?? join(homedir(), 'İndirilenler')
if (!existsSync(dir)) {
  console.error(`✗ Klasör bulunamadı: ${dir} (GUNLUK_KLASOR ile değiştirilebilir)`)
  process.exit(1)
}
const yayinla = join(dirname(fileURLToPath(import.meta.url)), 'yayinla.mjs')

const ask = async (question) => {
  if (!process.stdin.isTTY) return ''
  const rl = createInterface({ input: process.stdin, output: process.stdout })
  try {
    return await rl.question(question)
  } finally {
    rl.close()
  }
}

/** Mevcut yayın komutu (çıktısı olduğu gibi ekrana gelir) */
const publish = async (paths) => {
  const r = spawnSync(process.execPath, [yayinla, ...paths], { stdio: 'inherit' })
  return r.status === 0 ? { ok: true } : { ok: false, error: `Yayın komutu ${r.status ?? r.signal} ile bitti.` }
}

console.log(`Klasör: ${dir}\n`)
const result = await runDaily({ dir, yes: args.includes('--evet'), ask, publish })
process.exit(result.status === 'published' || result.status === 'cancelled' ? 0 : 1)
