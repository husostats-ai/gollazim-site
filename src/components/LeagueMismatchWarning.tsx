import { LEAGUE_MISMATCH_TEXT, leagueFitDetail, type LeagueFit } from '../services/league/leagueFit'

/** Yapıştırılan tablo seçili ligle uyuşmuyorsa kırmızı uyarı (kaydetmeden önce); uyuşuyorsa hiçbir şey çizilmez */
export default function LeagueMismatchWarning({ fit, testId }: { fit: LeagueFit | null; testId: string }) {
  if (!fit?.mismatch) return null
  return (
    <div role="alert" className="mt-2 rounded-xl border border-loss-line bg-loss-soft p-3 text-sm text-loss-text" data-testid={testId}>
      <p className="font-bold">⚠ {LEAGUE_MISMATCH_TEXT}</p>
      <p className="mt-1 text-xs">{leagueFitDetail(fit)} Kaydederken onay istenir.</p>
    </div>
  )
}
