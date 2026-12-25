// npm run geri-al [-- --tarih YYYY-AA-GG] [--goster] : önceki paketi yeniden yayınlar. Ayrıntı: scripts/lib/geri-al.mjs.
// Onaysız yayın seçeneği yoktur; terminal yoksa iptal edilir. Gönderim MEVCUT yayın komutuyladır (scripts/yayinla.mjs).
import { existsSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { HELP, runRollback } from './lib/geri-al.mjs'
import { askInTerminal, downloadsDir, runPublishCommand } from './lib/yayin-komutu.mjs'

let values
try {
  ;({ values } = parseArgs({ options: { tarih: { type: 'string' }, goster: { type: 'boolean' }, help: { type: 'boolean', short: 'h' } } }))
  if (values.tarih !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(values.tarih)) throw new Error(`--tarih YYYY-AA-GG olmalı: ${values.tarih}`)
} catch (error) {
  console.error(`${error.message}\n\n${HELP}`)
  process.exit(1)
}
if (values.help) {
  console.log(HELP)
  process.exit(0)
}
const dir = downloadsDir()
if (!existsSync(dir)) {
  console.error(`✗ Klasör bulunamadı: ${dir} (GUNLUK_KLASOR ile değiştirilebilir)`)
  process.exit(1)
}
// Eski günün uyarıları ölçüm kaydına ikinci kez eklenmez.
const publish = (paths, { oldDay }) => runPublishCommand(paths, oldDay ? { UYARI_KAYIT_ATLA: '1' } : {})
const result = await runRollback({ dir, date: values.tarih, showOnly: values.goster, ask: askInTerminal, publish })
process.exit(['published', 'cancelled', 'shown'].includes(result.status) ? 0 : 1)
