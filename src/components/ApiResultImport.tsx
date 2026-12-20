import { useRef, useState, type ChangeEvent, type ReactNode } from 'react'
import { matchesRepo, picksRepo, resultsRepo, settingsRepo } from '../services/data'
import { listedMatchesOf } from '../services/stats/todayLeagues'
import {
  ApiResultFileError,
  draftFor,
  FIELD_LABELS,
  firstHalfGoals,
  isSavable,
  parseApiResultFile,
  planImport,
  relevantMatchIds,
  type ApiResultRow,
  type ImportItem,
  type ImportPlan,
} from '../services/results/apiImport'
import { saveResult, ScoreValidationError } from '../services/results/resultService'
import { STATUS_LABELS } from '../services/results/validation'
import { useApp } from '../state/AppContext'
import type { MatchStatus } from '../types'

type Status = { kind: 'ok' | 'error'; text: string; details?: string[] } | null

const pair = (h: number | null, a: number | null) => (h === null || a === null ? '—' : `${h}-${a}`)
const scoreLine = (r: ApiResultRow) =>
  `İY ${pair(r.htHome, r.htAway)} · MS ${pair(r.ftHome, r.ftAway)} · Korner ${pair(r.cornersHome, r.cornersAway)} · Kart ${pair(r.cardsHome, r.cardsAway)}`
const valueText = (v: number | string | null) =>
  v === null ? 'boş' : typeof v === 'string' && v in STATUS_LABELS ? STATUS_LABELS[v as MatchStatus] : String(v)
const UNVERIFIED_TEXT: Record<string, string> = {
  kart: 'Kart verisi doğrulanamadı (API 0-0): kart aktarılmaz',
  korner: 'Korner verisi doğrulanamadı (API 0-0): korner aktarılmaz',
}

/** Satırın etiketleri: doğrulanamayan alanlar, İY / gol dakikası uyuşmazlığı, elle korunan alanlar */
function Flags({ api, keptManual, manualHtMismatch = false }: { api: ApiResultRow; keptManual: ImportItem['keptManual']; manualHtMismatch?: boolean }) {
  const minutes = api.golDakikalari
  const minuteText = minutes
    ? ` (45' ve öncesi gol: ${firstHalfGoals(minutes.home)}-${firstHalfGoals(minutes.away)}; dakikalar ev ${minutes.home.join(', ') || '—'} / dep ${minutes.away.join(', ') || '—'})`
    : ''
  return (
    <>
      {api.dogrulanamadi.map((d) => (
        <span key={d} className="block text-xs text-loss-text" data-testid="api-import-unverified" data-field={d}>
          {UNVERIFIED_TEXT[d] ?? d}
        </span>
      ))}
      {api.uyari.includes('iyGolDakika') && (
        <span className="block text-xs text-loss-text" data-testid="api-import-ht-minutes" data-side="api">
          İY skoru gol dakikalarıyla uyuşmuyor (API){minuteText}; düzeltilmez
        </span>
      )}
      {manualHtMismatch && (
        <span className="block text-xs text-loss-text" data-testid="api-import-ht-minutes" data-side="manual">
          İY skoru gol dakikalarıyla uyuşmuyor (elle girilen){minuteText}; düzeltilmez
        </span>
      )}
      {keptManual.length > 0 && (
        <span className="block text-xs text-muted">API'de boş, elle girilen korunur: {keptManual.map((f) => FIELD_LABELS[f]).join(', ')}</span>
      )}
    </>
  )
}

function Section({ title, count, testId, children, open = true }: { title: string; count: number; testId: string; children: ReactNode; open?: boolean }) {
  if (count === 0) return null
  return (
    <details open={open} className="mt-3 rounded-xl border border-navy-500 bg-navy-800 p-3" data-testid={testId}>
      <summary className="cursor-pointer text-sm font-bold">
        {title} <span className="text-muted">({count})</span>
      </summary>
      <div className="mt-2 space-y-1.5 text-sm">{children}</div>
    </details>
  )
}

/**
 * Skor Girişi: "API sonuçlarını içe aktar". `npm run sonuc-cek` dosyasını okur, önizleme gösterir ve yalnızca
 * kullanıcının onayladığı maçları elle girişle aynı fonksiyondan (saveResult) kaydeder. Elle girilmiş sonucun
 * üzerine kendiliğinden yazmaz: farklı olanlar varsayılan olarak seçili değildir.
 */
export default function ApiResultImport({ onImported }: { onImported: () => void }) {
  const { refresh } = useApp()
  const fileInput = useRef<HTMLInputElement>(null)
  const [plan, setPlan] = useState<ImportPlan | null>(null)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [status, setStatus] = useState<Status>(null)
  const [busy, setBusy] = useState(false)

  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setStatus(null)
    setPlan(null)
    try {
      const parsed = parseApiResultFile(await file.text())
      const dayMatches = await matchesRepo.listByDate(parsed.tarih)
      const [saved, thresholds, marketConflictLimit, dayPicks] = await Promise.all([
        resultsRepo.listByMatchIds(dayMatches.map((m) => m.id)),
        settingsRepo.getThresholds(),
        settingsRepo.getMarketConflictLimit(),
        picksRepo.listByDate(parsed.tarih),
      ])
      // Analiz listeleri: İstatistik ve AppContext'teki kural (listedMatchesOf), o günün kayıtlı ayarlarıyla
      const listed = relevantMatchIds(dayMatches, listedMatchesOf(dayMatches, thresholds, marketConflictLimit), dayPicks.map((p) => p.matchId))
      const next = planImport(parsed, dayMatches, Object.fromEntries(saved.map((r) => [r.matchId, r])), listed)
      setPlan(next)
      setSelected(new Set(next.items.filter((i) => i.kind === 'new' && i.suspectZeroCards.length === 0).map((i) => i.match.id)))
    } catch (err) {
      setStatus({ kind: 'error', text: err instanceof ApiResultFileError ? err.message : 'Dosya okunamadı.' })
    }
  }

  const toggle = (id: string) =>
    setSelected((s) => {
      const next = new Set(s)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

  const onConfirm = async () => {
    if (!plan) return
    setBusy(true)
    // Listede olmayan ve aynı olan satırlar hiçbir durumda yazılmaz
    const chosen = plan.items.filter((i) => isSavable(i) && selected.has(i.match.id))
    const failed: string[] = []
    let ok = 0
    // Sırayla: her kayıt kendi gününün maçlarını ve dondurulmuş önerilerini okur
    for (const item of chosen) {
      const { draft, status: matchStatus } = draftFor(item)
      try {
        await saveResult(item.match.id, draft, matchStatus, 'api')
        ok++
      } catch (err) {
        const reason = err instanceof ScoreValidationError ? err.errors.join(' ') : 'beklenmeyen hata'
        failed.push(`${item.match.home} – ${item.match.away}: ${reason}`)
      }
    }
    await refresh()
    onImported()
    setPlan(null)
    setBusy(false)
    setStatus({
      kind: failed.length > 0 ? 'error' : 'ok',
      text: `${ok} maçın sonucu API'den kaydedildi${failed.length > 0 ? `, ${failed.length} maç kaydedilemedi` : ''}.`,
      details: failed,
    })
  }

  const fresh = plan?.items.filter((i) => i.kind === 'new') ?? []
  const conflicts = plan?.items.filter((i) => i.kind === 'conflict') ?? []
  const same = plan?.items.filter((i) => i.kind === 'same') ?? []
  const unlisted = plan?.items.filter((i) => i.kind === 'unlisted') ?? []
  const nameDiffs = plan?.unmatched.filter((u) => u.candidate) ?? []
  const unmatched = plan?.unmatched.filter((u) => !u.candidate) ?? []
  const chosenCount = plan ? plan.items.filter((i) => isSavable(i) && selected.has(i.match.id)).length : 0

  const itemRow = (item: ImportItem) => (
    <label key={item.match.id} className="flex items-start gap-2" data-testid="api-import-item" data-kind={item.kind}>
      <input
        type="checkbox"
        className="mt-1 h-4 w-4 shrink-0 accent-brand"
        checked={isSavable(item) && selected.has(item.match.id)}
        disabled={!isSavable(item)}
        onChange={() => toggle(item.match.id)}
      />
      <span className="min-w-0">
        <span className="font-semibold">
          {item.match.time ? `${item.match.time} · ` : ''}
          {item.match.home} – {item.match.away}
        </span>
        <span className="block text-xs text-muted">{scoreLine(item.api)}</span>
        {item.kind === 'unlisted' && (
          <span className="block text-xs font-semibold text-muted" data-testid="api-import-unlisted-tag">
            Analiz listesinde yok: kaydedilmez
          </span>
        )}
        {item.suspectZeroCards.length > 0 && (
          <span className="block text-xs font-bold text-warn" data-testid="api-import-suspect-cards">
            API şüpheli (0 kart): {item.suspectZeroCards.map((s) => (s === 'home' ? `ev elle ${item.existing?.cardsHome}` : `deplasman elle ${item.existing?.cardsAway}`)).join(', ')} → API 0; seçili gelmez, seçilirse elle kart korunur
          </span>
        )}
        {item.diffs.map((d) => (
          <span key={d.field} className="block text-xs text-loss-text" data-testid="api-import-diff">
            {FIELD_LABELS[d.field]}: elle {valueText(d.manual)} → API {valueText(d.api)}
            {((d.field === 'cardsHome' && item.suspectZeroCards.includes('home')) || (d.field === 'cardsAway' && item.suspectZeroCards.includes('away'))) && ' · yazılmaz, elle korunur'}
          </span>
        ))}
        <Flags api={item.api} keptManual={item.keptManual} manualHtMismatch={item.manualHtMismatch} />
      </span>
    </label>
  )

  return (
    <section className="mb-4 rounded-2xl border border-line bg-navy-700 p-4" data-testid="api-import">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted">
          Biten maçların sonuçları <code>npm run sonuc-cek</code> dosyasından önizlemeyle aktarılır.
        </p>
        <button
          type="button"
          onClick={() => fileInput.current?.click()}
          disabled={busy}
          data-testid="api-import-button"
          className="rounded-xl border border-navy-500 px-4 py-2 text-sm font-bold hover:bg-navy-600 disabled:opacity-50"
        >
          API sonuçlarını içe aktar
        </button>
        <input ref={fileInput} type="file" accept="application/json,.json" hidden onChange={onFile} data-testid="api-import-input" />
      </div>

      {status && (
        <div className={`mt-3 text-sm ${status.kind === 'ok' ? 'text-win' : 'text-loss-text'}`} role="status">
          {status.text}
          {status.details && status.details.length > 0 && (
            <ul className="mt-1 list-disc pl-5 text-xs">
              {status.details.map((d) => (
                <li key={d}>{d}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      {plan && (
        <div data-testid="api-import-preview">
          <p className="mt-3 text-sm font-semibold">
            {plan.date} · eşleşen {plan.items.length + plan.noHalfTime.length} · yeni (listede) {fresh.length} · listede yok{' '}
            {unlisted.length} · elle sonuçla farklı{' '}
            {conflicts.length} · aynı {same.length} · eşleşmeyen {plan.unmatched.length} · bitmeyen {plan.unfinished.length}
          </p>
          <p className="mt-1 text-xs text-muted">
            Elle girilmiş bir sonucun üzerine yalnızca işaretlediğiniz maçlarda yazılır. Kayıt elle girişle aynı yoldan
            yapılır (öneriler dondurulur, istatistik ve seri güncellenir) ve kaynağı "API" olarak işaretlenir.
          </p>

          <Section title="Yeni: analiz listelerinde, elle sonuç yok" count={fresh.length} testId="api-import-new">
            {fresh.map(itemRow)}
          </Section>
          <Section title="Elle girilmiş sonuçla farklı: seçerseniz API değeri yazılır" count={conflicts.length} testId="api-import-conflicts">
            {conflicts.map(itemRow)}
          </Section>
          <Section title="Elle girilmiş sonuçla aynı: yazılmaz" count={same.length} testId="api-import-same" open={false}>
            {same.map((i) => (
              <p key={i.match.id}>
                {i.match.home} – {i.match.away} <span className="text-muted">{scoreLine(i.api)}</span>
                <Flags api={i.api} keptManual={i.keptManual} manualHtMismatch={i.manualHtMismatch} />
              </p>
            ))}
          </Section>
          <Section
            title="Analiz listesinde yok: kaydedilmez (öneri üretmez, skor istatistiklerine girmesin diye)"
            count={unlisted.length}
            testId="api-import-unlisted"
            open={false}
          >
            {unlisted.map(itemRow)}
          </Section>
          <Section title="İlk yarı skoru olmayanlar: yazılamaz" count={plan.noHalfTime.length} testId="api-import-noht">
            {plan.noHalfTime.map(({ api }) => (
              <p key={api.apiId}>
                {api.home} – {api.away} <span className="text-muted">{scoreLine(api)}</span>
              </p>
            ))}
          </Section>
          <Section title="Ertelenen, iptal ya da bitmeyen: yazılmaz" count={plan.unfinished.length} testId="api-import-unfinished">
            {plan.unfinished.map(({ api, match }) => (
              <p key={api.apiId}>
                {api.time} · {api.home} – {api.away}{' '}
                <span className="text-muted">
                  {api.durum}
                  {match ? '' : ' · admin\'de yok'}
                </span>
              </p>
            ))}
          </Section>
          <Section title="Takım adı farkı olabilir: eşleştirilmedi" count={nameDiffs.length} testId="api-import-names">
            {nameDiffs.map(({ api, candidate }) => (
              <p key={api.apiId}>
                API: {api.home} – {api.away} <span className="text-muted">· admin: {candidate?.home} – {candidate?.away}</span>
              </p>
            ))}
          </Section>
          <Section title="Admin'de olmayan API maçları" count={unmatched.length} testId="api-import-unmatched" open={false}>
            {unmatched.map(({ api }) => (
              <p key={api.apiId}>
                {api.time} · {api.league}: {api.home} – {api.away}
              </p>
            ))}
          </Section>
          <Section title="Admin'de olup dosyada sonucu olmayan maçlar" count={plan.adminWithoutApi.length} testId="api-import-missing" open={false}>
            {plan.adminWithoutApi.map((m) => (
              <p key={m.id}>
                {m.time} · {m.league}: {m.home} – {m.away}
              </p>
            ))}
          </Section>

          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={onConfirm}
              disabled={busy || chosenCount === 0}
              data-testid="api-import-confirm"
              className="rounded-xl bg-brand px-4 py-2 text-sm font-bold text-navy-950 hover:bg-brand-dark disabled:opacity-50"
            >
              Seçilenleri kaydet ({chosenCount})
            </button>
            <button
              type="button"
              onClick={() => setPlan(null)}
              disabled={busy}
              className="rounded-xl border border-navy-500 px-4 py-2 text-sm font-bold hover:bg-navy-600 disabled:opacity-50"
            >
              Vazgeç
            </button>
          </div>
        </div>
      )}
    </section>
  )
}
