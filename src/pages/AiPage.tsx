import { useEffect, useMemo, useState } from 'react'
import DatePicker from '../components/DatePicker'
import EmptyState from '../components/EmptyState'
import NoData from '../components/NoData'
import NoteBadges from '../components/NoteBadges'
import PageTitle from '../components/PageTitle'
import ReliabilityBadge from '../components/ReliabilityBadge'
import { AgreementBadge, LegacyVerdicts, MemberShareBadge } from '../components/ai/AiVerdictBadges'
import PromptPanel from '../components/ai/PromptPanel'
import ResponsePanel from '../components/ai/ResponsePanel'
import { AI_CATEGORY_IDS, AI_PROMPT_VERSION, AI_PROVIDERS, decisionLabel, promptVersionOf, providerLabel, type AiProvider } from '../config/ai'
import { getCategory } from '../config/categories'
import { collectAiMatches, withTableRows } from '../services/ai/collect'
import { MAJORITY_NOTE, summarizeVerdicts } from '../services/ai/consensus'
import { askedMap, numberMap } from '../services/ai/parser'
import { buildPrompts } from '../services/ai/prompt'
import { categoryVotes, isUnanswered, orderedVerdicts } from '../services/ai/verdicts'
import { analyzeDay } from '../services/analysis/engine'
import { aiRepo } from '../services/data'
import { useApp } from '../state/AppContext'
import type { AiPromptBatch } from '../types'
import { formatLongDate } from '../utils/format'

const sameIds = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((id, i) => id === b[i])
const copiedAtFmt = new Intl.DateTimeFormat('tr-TR', { dateStyle: 'medium', timeStyle: 'short' })

export default function AiPage() {
  const { matches, thresholds, marketConflictLimit, selectedDate, dates, loading, aiVerdicts, aiShares, refresh, dataVersion, leagueSnapshots, teamAliases, teamLists, teamListAliases } = useApp()
  const [provider, setProvider] = useState<AiProvider>('chatgpt')
  const [batch, setBatch] = useState<AiPromptBatch | null>(null)

  // Liste her zaman yüzdeye göre sıralı analizden çıkar; temkinli sıra seçimi etkilemez. Piyasa çelişki sınırı
  // Admin'deki ayardır (kart ve üye paketiyle aynı); yalnızca prompt'taki "Piyasa çelişkisi" notunu belirler.
  const items = useMemo(() => collectAiMatches(analyzeDay(matches, thresholds, 'percent', marketConflictLimit)), [matches, thresholds, marketConflictLimit])
  const liveIds = useMemo(() => items.map((i) => i.match.id), [items])

  useEffect(() => {
    let cancelled = false
    setBatch(null)
    if (selectedDate) {
      // Kategori bazlı karardan önce kopyalanmış prompt kayıtlarında "Değerlendir" listesi yoktur: geçersiz sayılır.
      void aiRepo.getPromptBatch(selectedDate, provider).then((b) => !cancelled && setBatch(b?.categories ? b : null))
    }
    return () => {
      cancelled = true
    }
  }, [selectedDate, provider, dataVersion])

  if (loading) return <PageTitle title="AI ANALİZİ" />
  if (dates.length === 0 || !selectedDate) {
    return (
      <>
        <PageTitle title="AI ANALİZİ" />
        <NoData />
      </>
    )
  }

  const label = providerLabel(provider)
  // Cevap, kopyalanan son prompt'un numaralarına göre eşleştirilir; hiç kopyalanmadıysa güncel listeye göre.
  const numberedIds = batch?.matchIds ?? liveIds
  const numbers = numberMap(numberedIds)
  const liveCategories = items.map((i) => i.evaluate)
  // Her maç için sorulan kategoriler de kopyalama anındaki hâliyle kullanılır.
  const asked = askedMap(batch?.categories ?? liveCategories)
  const stale = batch !== null && (!sameIds(batch.matchIds, liveIds) || !(batch.categories ?? []).every((ids, i) => sameIds(ids, liveCategories[i] ?? [])))
  // Lig tablosu ve takım verisi satırları yalnızca prompt metnine girer; maç listesi, numaralar ve "Değerlendir" satırı değişmez.
  const chunks = buildPrompts(withTableRows(items, matches, leagueSnapshots, teamAliases, teamLists, teamListAliases), provider, formatLongDate(selectedDate))
  const matchesById = new Map(matches.map((m) => [m.id, m]))
  const verdictsOf = (matchId: string) => orderedVerdicts(aiVerdicts.filter((v) => v.matchId === matchId))

  const onCopied = async () => {
    const next: AiPromptBatch = {
      id: `${selectedDate}|${provider}`,
      date: selectedDate,
      provider,
      createdAt: new Date().toISOString(),
      matchIds: liveIds,
      categories: liveCategories,
      promptVersion: AI_PROMPT_VERSION,
    }
    await aiRepo.savePromptBatch(next)
    setBatch(next)
  }

  const removeVerdict = async (id: string) => {
    await aiRepo.removeVerdict(id)
    await refresh()
  }

  return (
    <>
      <PageTitle
        title="AI ANALİZİ"
        subtitle="Site hiçbir veriyi kendiliğinden göndermez ve API anahtarı kullanmaz. Prompt’u kopyalayıp kendi ChatGPT, Gemini ya da Claude uygulamanıza yapıştırırsınız; cevabı buraya geri yapıştırırsınız."
      />
      <div className="mb-4 space-y-3">
        <DatePicker />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-muted">
            <span className="font-bold text-white">{formatLongDate(selectedDate)}</span> · eşiği geçen {items.length}{' '}
            maç
          </p>
          <div className="inline-flex rounded-xl border border-navy-600 bg-navy-800 p-0.5" role="group" aria-label="Yapay zekâ">
            {AI_PROVIDERS.map((p) => (
              <button
                key={p.id}
                type="button"
                aria-pressed={provider === p.id}
                onClick={() => setProvider(p.id)}
                className={`rounded-[10px] px-4 py-1.5 text-sm font-bold transition-colors ${
                  provider === p.id ? 'bg-brand text-navy-950' : 'text-muted hover:text-white'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {items.length === 0 ? (
        <EmptyState>Bu tarihte eşiği geçen maç yok; yapay zekâya sorulacak bir şey bulunmuyor.</EmptyState>
      ) : (
        <div className="grid grid-cols-1 gap-4">
          <section className="min-w-0 rounded-2xl border border-line bg-navy-700 p-4">
            <h2 className="font-extrabold tracking-wide">1. {label.toUpperCase()} İÇİN PROMPT</h2>
            <p className="mt-1 mb-3 text-sm text-muted">
              Her maçın bir numarası var (#1, #2 …). Cevap bu numaralarla geri eşleştirilir.
            </p>
            <PromptPanel chunks={chunks} providerLabel={label} onCopied={onCopied} />
          </section>

          <section className="min-w-0 rounded-2xl border border-line bg-navy-700 p-4">
            <h2 className="font-extrabold tracking-wide">2. {label.toUpperCase()} CEVABINI YAPIŞTIR</h2>
            <p className="mt-1 mb-3 text-sm text-muted">
              Beklenen biçim, her maç için tek satır:{' '}
              <code className="text-white">#numara | KATEGORİ: KARAR ; KATEGORİ: KARAR | gerekçe | risk | SKOR: ev-deplasman</code>. Karar
              yalnızca {AI_CATEGORY_IDS.map((id) => getCategory(id).label).join(', ')} için alınır; her maçta prompttaki “Değerlendir”
              satırındaki kategoriler beklenir.
            </p>
            {batch && (
              <p className="mb-3 text-xs text-muted" data-testid="batch-info">
                Numaralar, {copiedAtFmt.format(new Date(batch.createdAt))} tarihinde kopyalanan {label} prompt’una göre (
                {batch.matchIds.length} maç).
              </p>
            )}
            {stale && (
              <p className="mb-3 rounded-xl border border-warn-line bg-warn-soft px-3 py-2 text-xs text-warn" data-testid="stale-warning">
                ⚠ Maç listesi, son kopyaladığınız prompt’tan sonra değişti (eşik ya da veri değişikliği). Yapıştırdığınız
                cevap, kopyaladığınız prompt’un numaralarına göre eşleştirilir. Güncel listeyle çalışmak için prompt’u
                yeniden kopyalayın.
              </p>
            )}
            <ResponsePanel
              key={`${selectedDate}|${provider}`}
              date={selectedDate}
              provider={provider}
              providerLabel={label}
              numbers={numbers}
              asked={asked}
              matchesById={matchesById}
              // Cevap kopyalanan prompt'a aittir: sürüm o kayıttan okunur; hiç kopyalanmadıysa ekrandaki (güncel) prompt
              promptVersion={batch ? promptVersionOf(batch) : AI_PROMPT_VERSION}
              onSaved={refresh}
            />
          </section>

          <section className="min-w-0 rounded-2xl border border-line bg-navy-700 p-4">
            <h2 className="font-extrabold tracking-wide">MAÇLAR VE KARARLAR</h2>
            <p className="mt-1 text-xs text-muted" data-testid="ai-majority-note">
              Kararlar kategori bazındadır; özet her kategori için ayrı hesaplanır ve ortalama değil çoğunluktur: “3/3 aynı”, “2/3
              çoğunluk”, “3 farklı”. {MAJORITY_NOTE} Yalnızca başka kategorilerde (2. yarı, korner, kart…) görünen maçlar bu listede yer
              almaz.
            </p>
            <ul className="mt-2 divide-y divide-line">
              {items.map((item) => {
                const number = numberedIds.indexOf(item.match.id) + 1
                const verdicts = verdictsOf(item.match.id)
                return (
                  <li key={item.match.id} className="py-3" data-testid="ai-match">
                    <div className="flex items-start gap-2.5">
                      <span className="grid h-7 min-w-7 shrink-0 place-items-center rounded-full bg-navy-600 px-1.5 text-xs font-bold">
                        {number > 0 ? `#${number}` : '—'}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-extrabold break-words">
                          {item.match.home} <span className="text-muted">–</span> {item.match.away}
                        </p>
                        <p className="truncate text-xs text-muted">
                          {[item.match.time, item.match.league].filter(Boolean).join(' · ')}
                        </p>
                        <ul className="mt-1.5 space-y-1">
                          {item.predictions.map((p) => (
                            <li key={p.categoryId} className="flex flex-wrap items-center gap-1.5 text-xs">
                              <span className="font-bold text-brand">{getCategory(p.categoryId).label}</span>
                              <span className="font-bold">%{p.percent}</span>
                              <ReliabilityBadge reliability={p.reliability} compact />
                              <NoteBadges notes={p.notes} />
                            </li>
                          ))}
                        </ul>

                        {verdicts.length > 0 && (
                          <div className="mt-2 space-y-1.5" data-testid="ai-verdicts">
                            {/* Kategori bazlı kararlar: her kategori kendi satırında, kendi özeti ve üye işaretiyle */}
                            {verdicts.some((v) => v.byCategory) && (
                              <ul className="space-y-1" data-testid="ai-category-rows">
                                {item.evaluate.map((categoryId) => (
                                  <li key={categoryId} className="flex flex-wrap items-center gap-1.5 text-xs" data-testid="ai-category-row" data-category={categoryId}>
                                    <span className="font-bold text-brand">{getCategory(categoryId).label}:</span>
                                    {verdicts
                                      .filter((v) => v.byCategory)
                                      .map((v) => {
                                        const decision = v.byCategory?.[categoryId]
                                        return (
                                          <span key={v.id} className="whitespace-nowrap" data-ai={v.provider}>
                                            <span className="text-muted">{providerLabel(v.provider)}</span>{' '}
                                            {decision ? <span className="font-extrabold">{decisionLabel(decision)}</span> : <span className="text-muted italic">{isUnanswered(v, categoryId) ? 'cevapsız' : '—'}</span>}
                                          </span>
                                        )
                                      })}
                                    <AgreementBadge agreement={summarizeVerdicts(categoryVotes(verdicts, categoryId))} />
                                    <MemberShareBadge match={item.match} verdicts={verdicts} categoryId={categoryId} shares={aiShares} />
                                  </li>
                                ))}
                              </ul>
                            )}
                            <LegacyVerdicts verdicts={verdicts} />
                            <ul className="space-y-1.5">
                              {verdicts.map((v) => (
                                <li key={v.id} className="rounded-lg bg-navy-800 px-2.5 py-2 text-xs" data-ai={v.provider}>
                                  <p className="flex flex-wrap items-center justify-between gap-2">
                                    <span>
                                      <span className="font-bold text-muted">{providerLabel(v.provider)}</span>
                                      {!v.byCategory && v.decision && (
                                        <span className="ml-1.5 text-muted">
                                          maç geneli (eski): <span className="font-extrabold text-white">{decisionLabel(v.decision)}</span>
                                        </span>
                                      )}
                                      {v.score && (
                                        <span className="ml-1.5 font-semibold text-muted" data-testid="ai-verdict-score">
                                          · Skor {v.score.home}-{v.score.away}
                                          {v.scoreLate && ' (başladıktan sonra; ölçüme girmez)'}
                                        </span>
                                      )}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => void removeVerdict(v.id)}
                                      className="rounded-md border border-navy-500 px-2 py-0.5 text-[11px] font-bold text-muted hover:bg-navy-600"
                                    >
                                      Kararı sil
                                    </button>
                                  </p>
                                  <p className="mt-1 text-muted">{v.reason}</p>
                                  {v.risk && (
                                    <p className="mt-0.5 text-muted">
                                      <span className="font-semibold text-white">Risk:</span> {v.risk}
                                    </p>
                                  )}
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </div>
                    </div>
                  </li>
                )
              })}
            </ul>
          </section>
        </div>
      )}
    </>
  )
}
