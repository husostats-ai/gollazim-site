import { useEffect, useState } from 'react'
import { getCategory } from '../../config/categories'
import { SAMPLE_LIMIT } from '../../config/samplePage'
import { memberAdminRepo } from '../../services/data'
import { previewPublication } from '../../services/memberAdmin/actions'
import { buildSampleData, sampleFileName } from '../../services/sample/build'
import { parseSampleData, type SampleOpen } from '../../sample/data'
import { useApp } from '../../state/AppContext'
import { toAppDateTime } from '../../utils/date'
import { formatPlainDate } from '../../utils/format'
import { downloadText, publishSources, useMemberAdminData } from '../member/useMemberAdmin'

const BUTTON = 'rounded-xl bg-brand px-4 py-2.5 text-sm font-bold text-navy-950 hover:bg-brand-dark disabled:cursor-not-allowed disabled:opacity-60'
const INPUT = 'rounded-lg border border-navy-500 bg-navy-800 px-2 py-1.5 text-sm font-semibold text-white'

const wallTime = (iso: string): string => {
  const t = toAppDateTime(new Date(iso))
  return `${formatPlainDate(t.date)} ${t.time}`
}

/**
 * "Günün örnek taraması" verisi: üye yayınıyla AYNI paket kurulur (şifrelenmez, kaydedilmez), seçilen günün her
 * listesinin ilk SAMPLE_LIMIT maçı alınır ve ornek-GÜN.json olarak indirilir. Hiçbir kaydı değiştirmez.
 */
export default function SamplePanel() {
  const { dates, today, dataVersion } = useApp()
  const members = useMemberAdminData()
  const last = members?.publications.length ? members.publications.reduce((a, b) => (b.n > a.n ? b : a)) : null
  const [day, setDay] = useState<string | null>(null)
  const chosen = day && dates.includes(day) ? day : last && dates.includes(last.day) ? last.day : dates.includes(today) ? today : (dates[0] ?? null)
  const [sample, setSample] = useState<SampleOpen | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    setSample(null)
    setError(null)
    if (!chosen) return
    void previewPublication(memberAdminRepo, publishSources, chosen, new Date().toISOString()).then(
      (draft) => {
        if (cancelled) return
        const built = buildSampleData(draft.payload, chosen)
        // Sayfanın kabul ettiği biçimle birebir aynı olmalı.
        if (parseSampleData(JSON.parse(JSON.stringify(built))) === null) setError('Örnek veri biçim denetiminden geçmedi.')
        else setSample(built)
      },
      (e: unknown) => !cancelled && setError(e instanceof Error ? e.message : String(e)),
    )
    return () => {
      cancelled = true
    }
  }, [chosen, dataVersion])

  const expired = sample !== null && Date.now() >= Date.parse(sample.closesAt)
  const items = sample?.lists.reduce((s, l) => s + l.items.length, 0) ?? 0

  return (
    <section className="min-w-0 rounded-2xl border border-line bg-navy-700 p-4" data-testid="sample-admin">
      <h2 className="font-extrabold tracking-wide">ÖRNEK SAYFA (HERKESE AÇIK)</h2>
      <p className="mt-1 text-xs text-muted">
        Üye yayınıyla aynı listelerden her kategorinin ilk {SAMPLE_LIMIT} maçı. Dosyayı indirip <code className="font-mono">npm run ornek-yayinla -- dosya.json</code> ile yayınlayın. Sayfa
        D günü 10:00'da açılır, D+1 günü 08:00'de kapanır (İstanbul). Hiçbir kaydı değiştirmez.
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
        <label className="flex items-center gap-2 font-bold">
          Gün
          <select value={chosen ?? ''} onChange={(e) => setDay(e.target.value)} disabled={dates.length === 0} data-testid="sample-day" className={INPUT}>
            {dates.length === 0 && <option value="">veri yok</option>}
            {dates.map((d) => (
              <option key={d} value={d}>
                {formatPlainDate(d)}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p className="mt-2 text-xs text-muted" data-testid="sample-last-publication">
        {last ? `Son üye yayını: no ${last.n}, gün ${formatPlainDate(last.day)} (${wallTime(last.publishedAt)})` : 'Henüz üye yayını yok.'}
      </p>
      {chosen && last && chosen !== last.day && (
        <p className="mt-1 text-xs font-semibold text-warn" data-testid="sample-day-warning">
          Seçilen gün son üye yayınının günü değil; örnek sayfa üyelerin gördüğünden farklı olabilir.
        </p>
      )}
      {error && <p className="mt-2 text-sm font-semibold text-loss-text">{error}</p>}
      {sample && (
        <>
          <p className="mt-2 text-sm" data-testid="sample-summary">
            {sample.lists.length} kategori, {items} maç · açık {wallTime(sample.opensAt)} – {wallTime(sample.closesAt)}
          </p>
          <p className="mt-1 text-xs text-muted">{sample.lists.map((l) => `${getCategory(l.categoryId as Parameters<typeof getCategory>[0]).label} ${l.items.length}`).join(' · ')}</p>
          {expired && <p className="mt-1 text-xs font-semibold text-warn">Bu günün süresi dolmuş; yayın komutu bu dosyayı kabul etmez.</p>}
        </>
      )}
      <button
        type="button"
        className={`${BUTTON} mt-3`}
        disabled={!sample || items === 0}
        onClick={() => sample && downloadText(sampleFileName(sample.day), `${JSON.stringify(sample)}\n`, 'application/json')}
        data-testid="sample-download"
      >
        Örnek sayfa verisini indir
      </button>
    </section>
  )
}
