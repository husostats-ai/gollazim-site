import { useState } from 'react'
import { WIDGET_ALERT } from '../../config/widgetAlert'
import { matchesRepo, picksRepo } from '../../services/data'
import { alertFileText, buildAlertFileWithTargets, UYARI_FILE_NAME, type AlertFile } from '../../services/widgetAlert/build'
import { importFromKayit, kayitDays, uyariFreezeUpdates } from '../../services/widgetAlert/freeze'
import { applyUyariFreeze } from '../../services/widgetAlert/freezeStore'
import { useApp } from '../../state/AppContext'
import { downloadText } from './useMemberAdmin'

// Yalnızca admin "Üyeler › Yayınla" bölümünün altında: telefon widget'ının uyarı dosyası (uyari-ham.json).
// Dosya şifresizdir ve yalnızca yerelde kalır; yayın komutu şifreleyip uyari.bin olarak yayınlar.
// Sınıflar MemberAdminSection'dakilerle birebir aynıdır (üye derlemesinin CSS'i değişmesin).
const SECONDARY = 'rounded-xl border border-navy-500 px-3.5 py-2 text-sm font-bold hover:bg-navy-600 disabled:cursor-not-allowed disabled:opacity-40'

export default function WidgetAlertPanel({ day, disabled }: { day: string | null; disabled: boolean }) {
  const { thresholds, sortMode, marketConflictLimit } = useApp()
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<AlertFile | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [frozen, setFrozen] = useState<number | null>(null)
  const [imported, setImported] = useState<string | null>(null)

  const download = async () => {
    if (!day || busy) return
    setBusy(true)
    setError(null)
    setDone(null)
    setFrozen(null)
    try {
      const [picks, dayMatches] = await Promise.all([picksRepo.listAll(), matchesRepo.listByDate(day)])
      const matches = await matchesRepo.getMany([...new Set(picks.map((p) => p.matchId))])
      const now = new Date().toISOString()
      const { file, targets } = buildAlertFileWithTargets({ day, now, dayMatches, picks, matches, thresholds, sortMode, marketConflictLimit })
      downloadText(UYARI_FILE_NAME, alertFileText(file), 'application/json')
      setDone(file)
      // Uyarı istatistikleri için: dosyadaki maçlarda uyarı bilgisi dondurulur (yalnızca bu günün maçları).
      setFrozen(await applyUyariFreeze(uyariFreezeUpdates(day, targets, dayMatches, now)))
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  /** Yerel uyarı kaydından (uyari-kayit.jsonl) geçmiş günlerin uyarılarını aktarır; dondurulmuş maça yazmaz */
  const importKayit = async (fileInput: HTMLInputElement) => {
    const f = fileInput.files?.[0]
    fileInput.value = ''
    if (!f || busy) return
    setBusy(true)
    setError(null)
    setImported(null)
    try {
      const text = await f.text()
      const days = kayitDays(text)
      const byDay = new Map(await Promise.all(days.map(async (d) => [d, await matchesRepo.listByDate(d)] as const)))
      const r = importFromKayit(text, byDay)
      const n = await applyUyariFreeze(r.updates)
      setImported(
        `${n} maç aktarıldı` +
          (r.skipped > 0 ? ` · ${r.skipped} zaten kayıtlı` : '') +
          (r.notFound.length > 0 ? ` · bulunamayan: ${r.notFound.join(', ')}` : '') +
          (r.badLines > 0 ? ` · okunamayan satır: ${r.badLines}` : ''),
      )
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  const iy = done ? done.items.filter((i) => i.iyListe).length : 0
  const lines = done ? done.items.reduce((sum, i) => sum + i.lines.length, 0) : 0
  return (
    <div className="mt-3" data-testid="widget-alert">
      <button type="button" className={SECONDARY} disabled={disabled || busy || !day} onClick={() => void download()} data-testid="widget-alert-download">
        Widget uyarı dosyası indir
      </button>
      <p className="mt-1 text-muted">
        Başlamamış maçlar: İY 0.5 ÜST listesi (en fazla {WIDGET_ALERT.IY_LISTE_MAX}) ve lig geçmişi en az %{WIDGET_ALERT.ESIK_YUZDE}, n ≥ {WIDGET_ALERT.MIN_MAC}. Yayın: npm run yayinla -- paket.json acik.json {UYARI_FILE_NAME}
      </p>
      {done && (
        <p className="mt-1 text-white" data-testid="widget-alert-result">
          {UYARI_FILE_NAME} indirildi: {done.items.length} maç ({iy} İY listesi, {lines} lig satırı).
          {frozen !== null && ` Uyarı istatistiği için ${frozen} maç kaydı güncellendi.`}
        </p>
      )}
      <label className="mt-1 block text-muted">
        Yerel uyarı kaydını aktar (uyari-kayit.jsonl):{' '}
        <input type="file" accept=".jsonl,application/json,text/plain" disabled={disabled || busy} onChange={(e) => void importKayit(e.currentTarget)} data-testid="widget-alert-import" />
      </label>
      {imported && (
        <p className="mt-1 text-white" data-testid="widget-alert-imported">
          {imported}
        </p>
      )}
      {error && (
        <p className="mt-1.5 text-sm font-bold text-loss-text" data-testid="widget-alert-error">
          {error}
        </p>
      )}
    </div>
  )
}
