import { useEffect, useMemo, useState } from 'react'
import { decisionLabel } from '../../config/ai'
import { getCategory } from '../../config/categories'
import { onlyMainCategories } from '../../config/mainCategories'
import { AI_SOURCES, buildLegacyAiStats, buildPreMatchAiStats, MAIN_AI_CATEGORY_IDS, type AiSource, type AiStats } from '../../services/ai/aiStats'
import { settingsRepo } from '../../services/data'
import { createYesterdayStoryPngs, yesterdayStoryFileName, yesterdayStoryRows } from '../../services/image/yesterdayStory'
import { buildStats } from '../../services/stats/statsEngine'
import { sharedPicksOnly, type StatsScope } from '../../services/story/shared'
import type { AiVerdict, Match, Pick, SharedPick } from '../../types'
import { formatPlainDate, formatRate, shiftDate } from '../../utils/format'
import LowSampleBadge from './LowSampleBadge'

export const STORY_BUTTON_LABEL = 'Instagram Story görseli indir'

/** İndirmeyi başlatır; birden çok görselde tarayıcı ikinciyi engellemesin diye arada kısa bekleme */
async function downloadAll(blobs: Blob[], names: string[]) {
  for (let i = 0; i < blobs.length; i++) {
    if (i > 0) await new Promise((r) => setTimeout(r, 400))
    const url = URL.createObjectURL(blobs[i])
    const a = document.createElement('a')
    a.href = url
    a.download = names[i]
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 10_000)
  }
}

/** Bölümün üstündeki tek not; kategori satırlarındaki "az veri" rozetlerinin yerine */
export const YESTERDAY_NOTE = 'Günlük sonuç özeti. Tek günün oranları kesin başarıyı göstermez.'

const SOURCE_LABELS: Record<AiSource, string> = {
  chatgpt: 'ChatGPT',
  gemini: 'Gemini',
  claude: 'Claude',
  majority: 'Çoğunluk',
}

function AiDecisionTable({ stats, label, testId }: { stats: AiStats; label: string; testId: string }) {
  const hasAny = AI_SOURCES.some(s => stats.units[s] > 0)
  if (!hasAny) return null
  return (
    <div>
      <p className="mb-1.5 text-xs font-semibold text-muted">{label}</p>
      <div className="overflow-x-auto">
        <table className="min-w-[380px] text-xs" data-testid={testId}>
          <thead className="text-muted">
            <tr className="border-b border-line">
              <th className="pb-1.5 pr-3 text-left font-semibold">Karar</th>
              {AI_SOURCES.map(s => (
                <th key={s} className="pb-1.5 pr-1.5 text-right font-semibold">{SOURCE_LABELS[s]}</th>
              ))}
            </tr>
          </thead>
          <tbody className="tabular-nums">
            {stats.byDecision.map(({ decision, tallies }) => (
              <tr key={decision} className="border-b border-line last:border-0">
                <td className="py-1.5 pr-3 font-semibold">{decisionLabel(decision)}</td>
                {AI_SOURCES.map(s => {
                  const t = tallies[s]
                  return (
                    <td key={s} className="py-1.5 pr-1.5 text-right align-top">
                      {t.decided === 0 ? (
                        <span className="text-muted">—</span>
                      ) : (
                        <span className="inline-flex flex-wrap items-center justify-end gap-1">
                          <span>{t.won}/{t.decided}</span>
                          <span className="text-muted whitespace-nowrap">{formatRate(t.rate)}</span>
                          {t.lowSample && <LowSampleBadge />}
                        </span>
                      )}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

export default function YesterdaySummaryCard({
  picks,
  verdicts,
  shared,
  legacyMatches,
  today,
}: {
  picks: Pick[]
  verdicts: AiVerdict[]
  shared: SharedPick[]
  legacyMatches: Match[]
  today: string
}) {
  const yesterday = shiftDate(today, -1)
  const [viewDate, setViewDate] = useState(yesterday)
  const [scope, setScope] = useState<StatsScope>('all')

  /** Dondurulmuş önerisi olan en son gün — tüm kategoriler (boş gün navigasyonu için) */
  const lastDecidedDate = useMemo(() => {
    let latest: string | null = null
    for (const p of picks) {
      if (p.outcome !== 'won' && p.outcome !== 'lost') continue
      if (latest === null || p.date > latest) latest = p.date
    }
    return latest
  }, [picks])

  const dayPicks = useMemo(() => picks.filter(p => p.date === viewDate), [picks, viewDate])
  const scopedDayPicks = useMemo(
    () => (scope === 'shared' ? sharedPicksOnly(dayPicks, shared) : dayPicks),
    [scope, dayPicks, shared],
  )
  const stats = useMemo(() => buildStats(scopedDayPicks), [scopedDayPicks])

  /** Dün (tüm kategoriler) skoru girilmemiş benzersiz maç sayısı; oran hesabını etkilemez */
  const pendingMatchCount = useMemo(
    () => new Set(dayPicks.filter(p => p.outcome === 'pending').map(p => p.matchId)).size,
    [dayPicks],
  )

  /** En az bir sonuçlanan (kazandı / kaybetti / değerlendirilemedi) öneri olan kategoriler */
  const categoryRows = useMemo(
    () =>
      stats.byCategory
        .filter(b => b.tally.decided > 0 || b.tally.void > 0)
        .map(b => ({ ...b, label: getCategory(b.key).label })),
    [stats],
  )

  const dayMainPicks = useMemo(() => onlyMainCategories(dayPicks), [dayPicks])
  const dayVerdicts = useMemo(() => verdicts.filter(v => v.date === viewDate), [verdicts, viewDate])

  /** Kategori bazlı AI kararları (yalnızca maç başlamadan önce kaydedilenler) */
  const aiCategoryStats = useMemo(
    () => buildPreMatchAiStats(dayMainPicks, dayVerdicts, legacyMatches, MAIN_AI_CATEGORY_IDS),
    [dayMainPicks, dayVerdicts, legacyMatches],
  )

  /** Kategori başına AI karar başarısı (onaylanan öneri başarısı): ana kart gizliyken özet için */
  const aiCategoryBreakdown = useMemo(() => {
    if (!aiCategoryStats) return null
    return MAIN_AI_CATEGORY_IDS.map(catId => {
      const catPicks = dayMainPicks.filter(p => p.categoryId === catId)
      const catStats = buildPreMatchAiStats(catPicks, dayVerdicts, legacyMatches, [catId])
      return { categoryId: catId, label: getCategory(catId).label, stats: catStats }
    }).filter(x => x.stats !== null)
  }, [aiCategoryStats, dayMainPicks, dayVerdicts, legacyMatches])

  /** Eski maç geneli AI kararları */
  const aiLegacyStats = useMemo(
    () => buildLegacyAiStats(dayMainPicks, dayVerdicts),
    [dayMainPicks, dayVerdicts],
  )

  /** Görsele girecek satırlar: yalnızca sonuçlanmış (N > 0) kategoriler, kart tablosuyla aynı sıra */
  const storyRows = useMemo(() => yesterdayStoryRows(stats.byCategory), [stats])
  const [storyBusy, setStoryBusy] = useState(false)
  const [storyStatus, setStoryStatus] = useState<string | null>(null)
  // Gün ya da ölçü değişince eski "indirildi" bilgisi geçersizdir.
  useEffect(() => setStoryStatus(null), [viewDate, scope])

  const isEmpty = dayPicks.length === 0
  const canGoNext = viewDate < yesterday
  const isYesterday = viewDate === yesterday
  const dateLabel = isYesterday ? `Dün · ${formatPlainDate(viewDate)}` : formatPlainDate(viewDate)

  const onStory = async () => {
    setStoryBusy(true)
    setStoryStatus(null)
    try {
      // Alt metinler (Telegram, Instagram, uyarı) Admin ayarlarından okunur; diğer Story görselleriyle aynı.
      const texts = await settingsRepo.getStoryTexts()
      const blobs = await createYesterdayStoryPngs(
        { dateLabel: formatPlainDate(viewDate), isYesterday, scope, overall: stats.overall, rows: storyRows },
        texts,
      )
      await downloadAll(blobs, blobs.map((_, i) => yesterdayStoryFileName(viewDate, i, blobs.length)))
      setStoryStatus(blobs.length > 1 ? `${blobs.length} görsel indirildi (kategoriler tek görsele sığmadı).` : 'Görsel indirildi.')
    } catch (e) {
      setStoryStatus(e instanceof Error ? e.message : 'Görsel oluşturulamadı.')
    } finally {
      setStoryBusy(false)
    }
  }

  return (
    <section
      className="mb-4 rounded-2xl border border-line bg-navy-700 p-4"
      data-testid="yesterday-summary"
    >
      {/* Başlık + navigasyon */}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h2 className="font-extrabold tracking-wide">DÜNÜN ÖZETİ</h2>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setViewDate(d => shiftDate(d, -1))}
            className="rounded-lg border border-navy-500 bg-navy-800 px-2.5 py-1 text-sm font-bold text-muted hover:text-white"
            aria-label="Önceki gün"
          >
            ‹
          </button>
          <span className="text-sm font-semibold" data-testid="yesterday-date">
            {dateLabel}
          </span>
          <button
            type="button"
            onClick={() => setViewDate(d => shiftDate(d, 1))}
            disabled={!canGoNext}
            className="rounded-lg border border-navy-500 bg-navy-800 px-2.5 py-1 text-sm font-bold text-muted hover:text-white disabled:opacity-40"
            aria-label="Sonraki gün"
          >
            ›
          </button>
        </div>
      </div>

      {/* Öneri kümesi seçici (ana seçiciden bağımsız) */}
      <div className="mt-2">
        <div className="inline-flex rounded-xl border border-navy-600 bg-navy-800 p-0.5" role="group" aria-label="Liste kaydı kümesi">
          {(['all', 'shared'] as const).map(id => (
            <button
              key={id}
              type="button"
              aria-pressed={scope === id}
              onClick={() => setScope(id)}
              className={`rounded-[10px] px-2.5 py-1 text-xs font-bold transition-colors ${
                scope === id ? 'bg-brand text-navy-950' : 'text-muted hover:text-white'
              }`}
            >
              {id === 'all' ? 'Tümü' : 'Paylaşılan'}
            </button>
          ))}
        </div>
        <p className="mt-1.5 text-[11px] text-muted" data-testid="yesterday-note">
          {YESTERDAY_NOTE}
        </p>
        {!isEmpty && storyRows.length > 0 && (
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void onStory()}
              disabled={storyBusy}
              data-testid="yesterday-story"
              className="rounded-xl bg-brand px-3 py-1.5 text-xs font-bold text-navy-950 hover:bg-brand-dark disabled:cursor-not-allowed disabled:opacity-60"
            >
              {storyBusy ? 'Görsel hazırlanıyor…' : STORY_BUTTON_LABEL}
            </button>
            <span className="text-[11px] text-muted">1080 × 1920 PNG · seçili gün ve {scope === 'shared' ? 'Paylaşılan' : 'Tümü'}</span>
            {storyStatus && (
              <span className="text-[11px] text-muted" role="status" data-testid="yesterday-story-status">
                {storyStatus}
              </span>
            )}
          </div>
        )}
      </div>

      {isEmpty ? (
        <div className="mt-4 space-y-2" data-testid="yesterday-empty">
          <p className="text-sm text-muted">
            {isYesterday ? 'Dün için sonuç girilmemiş.' : 'Bu gün için sonuç girilmemiş.'}
          </p>
          {lastDecidedDate && lastDecidedDate !== viewDate && (
            <button
              type="button"
              onClick={() => setViewDate(lastDecidedDate)}
              className="rounded-lg border border-navy-500 bg-navy-800 px-3 py-1.5 text-xs font-bold text-brand hover:text-white"
            >
              Son sonuç gününe git ({formatPlainDate(lastDecidedDate)})
            </button>
          )}
        </div>
      ) : (
        <div className="mt-4 space-y-5">
          {/* Genel toplam — tüm kategoriler (kategori tablosundaki decided toplamıyla aynı) */}
          <div>
            <p className="mb-1 text-xs font-extrabold tracking-wide text-muted">GENEL · TÜM KATEGORİLER</p>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="text-2xl font-black" data-testid="yesterday-overall-rate">
                {formatRate(stats.overall.rate)}
              </span>
              <span className="text-sm text-muted">
                <span className="font-bold text-white">{stats.overall.won}</span> tuttu
                {' · '}
                <span className="font-bold text-white">{stats.overall.lost}</span> tutmadı
                {' · '}
                {stats.overall.decided} sonuçlanan
              </span>
              {stats.overall.decided > 0 && stats.overall.lowSample && <LowSampleBadge />}
            </div>
            {pendingMatchCount > 0 && (
              <p className="mt-1 text-xs text-muted" data-testid="yesterday-pending">
                {pendingMatchCount} maç sonuç bekliyor · oran yalnızca sonuçlananlar üzerinden
              </p>
            )}
          </div>

          {/* Kategori bazlı tablo */}
          {categoryRows.length > 0 && (
            <div data-testid="yesterday-categories">
              <p className="mb-2 text-xs font-extrabold tracking-wide text-muted">KATEGORİ BAZLI</p>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[280px] text-sm">
                  <thead className="text-xs text-muted">
                    <tr className="border-b border-line">
                      <th className="pb-1.5 pr-3 text-left font-semibold">Kategori</th>
                      <th className="pb-1.5 pr-3 text-right font-semibold">Tuttu</th>
                      <th className="pb-1.5 pr-3 text-right font-semibold">Tutmadı</th>
                      <th className="pb-1.5 text-right font-semibold">Oran</th>
                    </tr>
                  </thead>
                  <tbody className="tabular-nums">
                    {categoryRows.map(({ key, label, tally: t }) => (
                      <tr key={key} className="border-b border-line last:border-0">
                        <td className="py-1.5 pr-3 font-semibold">{label}</td>
                        <td className="py-1.5 pr-3 text-right">{t.won}</td>
                        <td className="py-1.5 pr-3 text-right">{t.lost}</td>
                        <td className="py-1.5 text-right">
                          {/* Bu bölümde "az veri" rozeti yok: tek günün satırları hep az örneklidir; bölüm notu bunu söyler. */}
                          <span className="font-semibold">{formatRate(t.rate)}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Yapay zekâ kararları */}
          {(aiCategoryStats || aiLegacyStats) && (
            <div data-testid="yesterday-ai" className="space-y-4">
              <p className="text-xs font-extrabold tracking-wide text-muted">YAPAY ZEKÂ KARARLARI</p>
              {aiCategoryStats && (
                <>
                  <AiDecisionTable
                    stats={aiCategoryStats}
                    label="Kategori bazlı (yalnızca maç başlamadan önce kaydedilmiş)"
                    testId="yesterday-ai-category"
                  />
                  {aiCategoryStats.excluded.late + aiCategoryStats.excluded.noKickoff > 0 && (
                    <p className="text-xs text-muted">
                      {aiCategoryStats.excluded.late + aiCategoryStats.excluded.noKickoff} karar başlama saatinden
                      sonra kaydedildiği için ölçüme girmedi.
                    </p>
                  )}
                  {aiCategoryBreakdown && aiCategoryBreakdown.length > 0 && (
                    <details className="mt-1">
                      <summary className="cursor-pointer text-xs font-bold text-brand">
                        Kategori bazında onaylanan analiz başarısı
                      </summary>
                      <div className="mt-2 overflow-x-auto">
                        <table className="min-w-[380px] text-xs" data-testid="yesterday-ai-category-breakdown">
                          <thead className="text-muted">
                            <tr className="border-b border-line">
                              <th className="pb-1.5 pr-3 text-left font-semibold">Kategori</th>
                              {AI_SOURCES.map(s => (
                                <th key={s} className="pb-1.5 pr-1.5 text-right font-semibold">{SOURCE_LABELS[s]}</th>
                              ))}
                            </tr>
                          </thead>
                          <tbody className="tabular-nums">
                            {aiCategoryBreakdown.map(({ categoryId, label, stats: catStats }) => (
                              <tr key={categoryId} className="border-b border-line last:border-0">
                                <td className="py-1.5 pr-3 font-semibold">{label}</td>
                                {AI_SOURCES.map(s => {
                                  const t = catStats!.approved[s]
                                  return (
                                    <td key={s} className="py-1.5 pr-1.5 text-right align-top">
                                      {t.decided === 0 ? (
                                        <span className="text-muted">—</span>
                                      ) : (
                                        <span className="inline-flex flex-wrap items-center justify-end gap-1">
                                          <span>{t.won}/{t.decided}</span>
                                          {t.lowSample && <LowSampleBadge />}
                                        </span>
                                      )}
                                    </td>
                                  )
                                })}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                        <p className="mt-1 text-xs text-muted">Onaylanan (Güçlü + Orta) analiz başarısı, kategori başına.</p>
                      </div>
                    </details>
                  )}
                </>
              )}
              {aiLegacyStats && (
                <AiDecisionTable
                  stats={aiLegacyStats}
                  label="Maç geneli (eski)"
                  testId="yesterday-ai-legacy"
                />
              )}
            </div>
          )}
        </div>
      )}
    </section>
  )
}
