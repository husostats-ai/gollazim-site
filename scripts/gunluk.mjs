// npm run gunluk [-- --evet] : günlük yayın akışı. Ayrıntı: scripts/lib/gunluk.mjs (seçim, denetim, taşıma).
// Gönderim MEVCUT yayın komutuyla yapılır: node scripts/yayinla.mjs <paket> <acik> <uyari-ham> (ikinci mantık yok).
// Klasör: ~/İndirilenler (GUNLUK_KLASOR ile değiştirilebilir). Anahtar okunmaz, yazdırılmaz.
import { existsSync } from 'node:fs'
import { HELP, runDaily } from './lib/gunluk.mjs'
import { askInTerminal, downloadsDir, runPublishCommand } from './lib/yayin-komutu.mjs'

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

const dir = downloadsDir()
if (!existsSync(dir)) {
  console.error(`✗ Klasör bulunamadı: ${dir} (GUNLUK_KLASOR ile değiştirilebilir)`)
  process.exit(1)
}
console.log(`Klasör: ${dir}\n`)
const result = await runDaily({ dir, yes: args.includes('--evet'), ask: askInTerminal, publish: (paths) => runPublishCommand(paths) })
process.exit(result.status === 'published' || result.status === 'cancelled' ? 0 : 1)
