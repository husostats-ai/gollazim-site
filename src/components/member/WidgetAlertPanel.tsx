import { useState } from 'react'
import { WIDGET_ALERT } from '../../config/widgetAlert'
import { matchesRepo, picksRepo } from '../../services/data'
import { alertFileText, buildAlertFile, UYARI_FILE_NAME, type AlertFile } from '../../services/widgetAlert/build'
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

  const download = async () => {
    if (!day || busy) return
    setBusy(true)
    setError(null)
    setDone(null)
    try {
      const [picks, dayMatches] = await Promise.all([picksRepo.listAll(), matchesRepo.listByDate(day)])
      const matches = await matchesRepo.getMany([...new Set(picks.map((p) => p.matchId))])
      const file = buildAlertFile({ day, now: new Date().toISOString(), dayMatches, picks, matches, thresholds, sortMode, marketConflictLimit })
      downloadText(UYARI_FILE_NAME, alertFileText(file), 'application/json')
      setDone(file)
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
