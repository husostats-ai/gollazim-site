// HERKESE AÇIK, SÜRELİ ÖRNEK SAYFAYI yayınlar: https://husostats-ai.github.io/gollazim-ornek/
//
//   npm run ornek-yayinla -- <ornek-YYYY-MM-DD.json>   günün örnek verisini yayınlar (Admin > ÜYELER > ÖRNEK SAYFA'dan iner)
//   npm run ornek-yayinla -- --kapat                   sayfayı hemen kapatır (veri kaldırılır, "süresi doldu" görünür)
//   npm run ornek-yayinla -- --kur                     İLK KEZ: repoyu oluşturur, Pages'i "GitHub Actions" kaynağına alır
//
// Repo (gollazim-ornek) iki daldan oluşur; ikisi de her yayında SIFIRDAN, geçmişsiz tek commit olarak yazılır:
//   main : derlenmiş sayfa (veri YOK) + .github/workflows/sayfa.yml (scripts/ornek/sayfa.yml'nin kopyası)
//   veri : yalnızca ornek.json
// Gönderimden sonra sayfa.yml elle başlatılır; o da sayfayı yayınlar. Aynı iş akışı zamanlanmıştır: D+1 08:00'den
// sonraki ilk çalıştırmada veri dalını "kapalı" dosyayla yeniden yazar ve sayfayı veri olmadan yayınlar.
//
// Ön koşullar (biri sağlanmazsa hiçbir şey gönderilmez): ornek.json denetimden geçer (scripts/lib/ornek-denetim.mjs),
// süresi dolmamıştır; çalışma ağacı temiz ve HEAD uzak main ile aynı; tip denetimi ve örnek sayfa testleri geçer;
// derleme çıktısı denetimden geçer. 10:00'dan önce çalıştırılırsa veri 10:00'a kadar GÖNDERİLMEZ (komut bekler).
//
// Kimlik: yalnızca mevcut `gh` oturumu. Üye sitesine, yayın paketine ve admin sitesine dokunmaz.
// Ayarlar (isteğe bağlı): ORNEK_REPO (hesap/repo), ORNEK_BEKLE_SN.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { checkSampleBuild, checkSampleText, istanbulWall, MAX_SAMPLE_BYTES } from './lib/ornek-denetim.mjs'

const REPO = process.env.ORNEK_REPO ?? 'husostats-ai/gollazim-ornek'
const SITE = `https://${REPO.split('/')[0]}.github.io/${REPO.split('/')[1]}/`
const WAIT_SECONDS = Number(process.env.ORNEK_BEKLE_SN ?? 600)
const DIST = resolve('dist-ornek')
const WORKFLOW = resolve('scripts/ornek/sayfa.yml')
const CLOSED = '{"v":1,"closed":true}\n'

const fail = (message) => {
  console.error(`\n✗ ${message}`)
  process.exit(1)
}
const sha256 = (buffer) => createHash('sha256').update(buffer).digest('hex')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const run = (command, args, cwd) => execFileSync(command, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 }).trim()
function step(label, command, args) {
  process.stdout.write(`… ${label}`)
  const started = Date.now()
  try {
    run(command, args)
    console.log(`\r✓ ${label} (${((Date.now() - started) / 1000).toFixed(0)} sn)`)
  } catch (error) {
    const output = `${error.stdout ?? ''}${error.stderr ?? ''}`.trim().split('\n').slice(-12).join('\n  ')
    fail(`${label} BAŞARISIZ; hiçbir şey gönderilmedi.\n  ${output}`)
  }
}

const args = process.argv.slice(2)
const close = args.includes('--kapat')
const setup = args.includes('--kur')
const input = args.find((a) => !a.startsWith('--'))
if (args.length !== 1 || (!close && !setup && !input)) fail('Kullanım: npm run ornek-yayinla -- <ornek.json>   |   -- --kapat   |   -- --kur')

// 1) Veri dosyası
let data = CLOSED
let checked = null
if (input) {
  const path = resolve(input)
  try {
    if (statSync(path).size > MAX_SAMPLE_BYTES) fail(`Dosya çok büyük; örnek sayfa verisi değil gibi görünüyor. Hiçbir şey gönderilmedi.`)
  } catch {
    fail(`Dosya bulunamadı: ${path}`)
  }
  data = readFileSync(path, 'utf8')
  checked = checkSampleText(data)
  if (!checked.ok || checked.kind !== 'open') fail(`Bu dosya yayınlanamaz; hiçbir şey gönderilmedi.\n  - ${checked.problems.join('\n  - ') || 'açık sayfa verisi değil'}`)
  if (Date.now() >= Date.parse(checked.closesAt)) fail(`Bu verinin süresi dolmuş (kapanış ${istanbulWall(checked.closesAt)}). Hiçbir şey gönderilmedi.`)
  console.log(`✓ Örnek veri: ${checked.day}, ${checked.lists} kategori, ${checked.items} maç, ${checked.bytes} bayt; açık ${istanbulWall(checked.opensAt)} – ${istanbulWall(checked.closesAt)} (İstanbul)`)
}

// 2) Ön koşullar
let login
try {
  if (run('git', ['status', '--porcelain']) !== '') fail('Çalışma ağacı temiz değil. Değişiklikleri commit edin ya da geri alın; hiçbir şey gönderilmedi.')
  run('git', ['fetch', '--quiet', 'origin'])
  const head = run('git', ['rev-parse', 'HEAD'])
  if (head !== run('git', ['rev-parse', 'origin/main'])) fail('HEAD, uzak main ile aynı değil. Örnek sayfa yalnızca repoya gönderilmiş main sürümünden yayınlanır; hiçbir şey gönderilmedi.')
  run('gh', ['auth', 'status'])
  login = run('gh', ['api', 'user', '-q', '.login'])
  console.log(`✓ Çalışma ağacı temiz, sürüm ${head.slice(0, 7)} uzak main ile aynı`)
} catch (error) {
  fail(`Ön koşullar denetlenemedi (git / gh oturumu): ${String(error.message).split('\n')[0]}`)
}

let exists = true
try {
  run('gh', ['api', `repos/${REPO}`, '-q', '.name'])
} catch {
  exists = false
}
if (!exists && !setup) fail(`${REPO} reposu yok. İlk kez bir kere \`npm run ornek-yayinla -- --kur\` çalıştırın.`)

// 3) Derleme ve denetim
step('tip denetimi', 'npx', ['tsc', '--noEmit'])
step('örnek sayfa testleri', 'npx', ['vitest', 'run', 'src/sample', 'src/services/sample'])
step('örnek sayfa derlemesi', 'npx', ['vite', 'build', '--config', 'vite.ornek.config.ts'])
const build = checkSampleBuild(DIST)
if (!build.ok) fail(`Örnek sayfa çıktısı denetimden GEÇMEDİ; hiçbir şey gönderilmedi.\n  - ${build.problems.join('\n  - ')}`)
console.log(`✓ Çıktı denetimi geçti: ${build.files.length} dosya, ${build.totalBytes} bayt (veri dosyası yok)`)

// 4) Açılıştan önceyse bekle: veri 10:00'dan önce hiçbir yere gönderilmez.
if (checked && Date.now() < Date.parse(checked.opensAt)) {
  console.log(`… Açılış ${istanbulWall(checked.opensAt)} (İstanbul). Veri o saate kadar gönderilmeyecek; komut bekliyor (Ctrl+C ile iptal).`)
  while (Date.now() < Date.parse(checked.opensAt)) await sleep(Math.min(30_000, Date.parse(checked.opensAt) - Date.now()))
}

// 5) İlk kurulum: repo
if (!exists) {
  try {
    run('gh', ['repo', 'create', REPO, '--public', '--description', 'GOL LAZIM · günün örnek taraması (süreli, herkese açık)'])
    console.log(`✓ Repo oluşturuldu: ${REPO}`)
  } catch (error) {
    fail(`Repo oluşturulamadı: ${String(error.stderr ?? error.message).split('\n')[0]}`)
  }
}

/** Geçici klasörde tek commit kurar ve dala zorla gönderir; gönderilen commit'i döner */
function pushBranch(branch, files, message) {
  const work = mkdtempSync(join(tmpdir(), `gollazim-ornek-${branch}-`))
  try {
    // `git init -b` git 2.28 ister; bu makinedeki eski git için init + checkout -b.
    run('git', ['init', '-q'], work)
    run('git', ['checkout', '-q', '-b', branch], work)
    for (const [path, source] of files) {
      mkdirSync(dirname(join(work, path)), { recursive: true })
      if (typeof source === 'string' && source.startsWith('@')) copyFileSync(source.slice(1), join(work, path))
      else writeFileSync(join(work, path), source)
    }
    const expected = files.map(([p]) => p).sort()
    run('git', ['add', '--', ...expected], work)
    const staged = run('git', ['ls-files'], work).split('\n').sort()
    if (staged.join('\n') !== expected.join('\n')) throw new Error(`gönderilecek dosyalar beklenenden farklı: ${staged.join(', ')}`)
    run('git', ['-c', 'user.name=GOLLAZIM örnek sayfa', '-c', `user.email=${login}@users.noreply.github.com`, 'commit', '-q', '-m', message], work)
    const commit = run('git', ['rev-parse', 'HEAD'], work)
    run('git', ['-c', 'credential.helper=', '-c', 'credential.helper=!gh auth git-credential', 'push', '--force', '--quiet', `https://github.com/${REPO}.git`, `${branch}:${branch}`], work)
    const tree = JSON.parse(run('gh', ['api', `repos/${REPO}/git/trees/${commit}?recursive=1`]))
    const paths = tree.tree.filter((t) => t.type === 'blob').map((t) => t.path).sort()
    if (paths.join('\n') !== expected.join('\n')) throw new Error(`repoda beklenmeyen dosyalar var (${branch}): ${paths.join(', ')}`)
    return commit
  } finally {
    rmSync(work, { recursive: true, force: true })
  }
}

// 6) Gönder: önce sayfa (main), sonra veri (veri)
try {
  const site = [...build.files.map((f) => [f.path, `@${join(DIST, f.path)}`]), ['.github/workflows/sayfa.yml', `@${WORKFLOW}`]]
  const main = pushBranch('main', site, `Örnek sayfa ${run('git', ['rev-parse', '--short=7', 'HEAD'])}`)
  const veri = pushBranch('veri', [['ornek.json', data]], checked ? `Örnek veri ${checked.day}` : 'Kapatıldı')
  console.log(`✓ Gönderildi: ${REPO} (main ${main.slice(0, 8)}, veri ${veri.slice(0, 8)}; ikisi de geçmişsiz tek commit)`)
} catch (error) {
  fail(`Gönderilemedi: ${String(error.stderr ?? error.message).split('\n')[0]}`)
}

// 7) İlk kurulum: Pages kaynağı GitHub Actions
if (!exists || setup) {
  try {
    run('gh', ['api', '-X', 'POST', `repos/${REPO}/pages`, '-f', 'build_type=workflow'])
    console.log('✓ Pages açıldı (kaynak: GitHub Actions)')
  } catch (error) {
    const text = String(error.stderr ?? error.message)
    if (!/already|409|exist/i.test(text)) fail(`Pages açılamadı: ${text.split('\n')[0]}`)
    run('gh', ['api', '-X', 'PUT', `repos/${REPO}/pages`, '-f', 'build_type=workflow'])
  }
}

// 8) Yayın iş akışını başlat ve bitmesini bekle
let runId = null
try {
  const before = Date.now()
  await sleep(3000)
  run('gh', ['workflow', 'run', 'sayfa.yml', '--repo', REPO, '--ref', 'main'])
  for (let i = 0; i < 30 && !runId; i++) {
    await sleep(3000)
    const runs = JSON.parse(run('gh', ['run', 'list', '--repo', REPO, '--workflow', 'sayfa.yml', '--event', 'workflow_dispatch', '-L', '5', '--json', 'databaseId,createdAt']))
    runId = runs.find((r) => Date.parse(r.createdAt) >= before - 5000)?.databaseId ?? null
  }
  if (!runId) throw new Error('çalıştırma görünmedi')
  process.stdout.write(`… Yayın iş akışı çalışıyor (${runId})`)
  run('gh', ['run', 'watch', String(runId), '--repo', REPO, '--exit-status', '--interval', '5'])
  console.log(`\r✓ Yayın iş akışı bitti (${runId})            `)
} catch (error) {
  fail(`Yayın iş akışı başarısız ya da izlenemedi${runId ? ` (gh run view ${runId} --repo ${REPO} --log-failed)` : ''}: ${String(error.message).split('\n')[0]}`)
}

// 9) Canlı doğrulama
const expect = [...build.files.map((f) => ({ path: f.path, sha256: f.sha256 })), { path: 'ornek.json', sha256: sha256(Buffer.from(data, 'utf8')) }]
const started = Date.now()
process.stdout.write('  Canlı sayfa bekleniyor')
let different = ['henüz denetlenmedi']
while ((Date.now() - started) / 1000 < WAIT_SECONDS) {
  different = []
  for (const file of expect) {
    try {
      const response = await fetch(`${SITE}${file.path === 'index.html' ? '' : file.path}?t=${Date.now()}`, { cache: 'no-store' })
      if (!response.ok || sha256(Buffer.from(await response.arrayBuffer())) !== file.sha256) different.push(`${file.path} (HTTP ${response.status})`)
    } catch {
      different.push(`${file.path} (ulaşılamadı)`)
    }
  }
  if (different.length === 0) break
  process.stdout.write('.')
  await sleep(5000)
}
console.log('')
if (different.length > 0) fail(`Yayınlandı ama canlıda doğrulanamadı (önbellek gecikmesi olabilir; birkaç dakika sonra adresi açın):\n  ${different.join(', ')}`)
console.log(`✓ Canlıda doğrulandı: ${expect.length} dosya yereldekiyle aynı\n  ${SITE}`)
if (checked) console.log(`  Açık: ${istanbulWall(checked.opensAt)} – ${istanbulWall(checked.closesAt)} (İstanbul). Kapanış otomatiktir (sayfa.yml).`)
else console.log('  Sayfa kapalı: "süresi doldu" mesajı görünür, maç verisi yoktur.')
