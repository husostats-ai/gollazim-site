import { useEffect, useState } from 'react'
import { CATEGORIES } from '../config/categories'
import { SAMPLE_DATA_FILE, SAMPLE_LIMIT, SAMPLE_TELEGRAM_URL, SAMPLE_TEXTS as T } from '../config/samplePage'
// Üye sitesinin açılıştaki yasal uyarı penceresi: aynı bileşen ve aynı metin (değiştirilmeden kullanılır).
import MemberLegalNotice from '../member/MemberLegalNotice'
import { parseSampleData, type SampleOpen } from './data'
import { isOpenAt } from './window'

/** 18+ onayı bu sayfada tarayıcıda hatırlanır (üye sitesinin kendi davranışı değişmez). */
const ACCEPT_KEY = 'gollazim-ornek-18'
const remembered = (): boolean => {
  try {
    return localStorage.getItem(ACCEPT_KEY) === '1'
  } catch {
    return false
  }
}
const remember = () => {
  try {
    localStorage.setItem(ACCEPT_KEY, '1')
  } catch {
    // Depolama kapalıysa onay yalnızca bu açılışta geçerlidir.
  }
}

const labelOf = (id: string): string => CATEGORIES.find((c) => c.id === id)?.label ?? id
const percentText = (value: number): string => `%${new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 1 }).format(value)}`
const dayText = (day: string): string => new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'long', year: 'numeric', weekday: 'long', timeZone: 'UTC' }).format(new Date(`${day}T00:00:00Z`))

type State = { kind: 'loading' } | { kind: 'error' } | { kind: 'expired' } | { kind: 'open'; data: SampleOpen }

/** Veriyi önbelleğe takılmadan okur; süre dışındaysa ya da biçim tutmuyorsa hiçbir maç tutulmaz. */
async function load(): Promise<State> {
  let response: Response
  try {
    response = await fetch(`./${SAMPLE_DATA_FILE}?t=${Date.now()}`, { cache: 'no-store' })
  } catch {
    return { kind: 'error' }
  }
  if (response.status === 404) return { kind: 'expired' }
  if (!response.ok) return { kind: 'error' }
  let data
  try {
    data = parseSampleData(await response.json())
  } catch {
    return { kind: 'error' }
  }
  if (data === null) return { kind: 'error' }
  if ('closed' in data || !isOpenAt(data, new Date())) return { kind: 'expired' }
  return { kind: 'open', data }
}

function Notes() {
  return (
    <div className="space-y-1 rounded-xl border border-line bg-navy-800 px-3 py-2.5 text-xs text-muted" data-testid="sample-notes">
      <p className="font-semibold text-white">{T.disclaimer}</p>
      <p>{T.percentNote}</p>
    </div>
  )
}

function Membership() {
  return (
    <section className="rounded-2xl border-2 border-brand bg-navy-700 p-4" data-testid="sample-membership">
      <p className="text-base font-extrabold">{T.membership}</p>
      <p className="mt-1 text-sm text-muted">{T.contact}</p>
      <a href={SAMPLE_TELEGRAM_URL} target="_blank" rel="noopener noreferrer nofollow" data-testid="sample-telegram" className="mt-3 flex min-h-[44px] w-full items-center justify-center rounded-xl bg-brand px-4 py-2.5 text-sm font-extrabold text-navy-950 hover:bg-brand-dark">
        {T.telegram}
      </a>
    </section>
  )
}

export default function SampleApp() {
  const [accepted, setAccepted] = useState(remembered)
  const [state, setState] = useState<State>({ kind: 'loading' })

  // Veri yalnızca onaydan sonra okunur.
  useEffect(() => {
    if (!accepted) return
    let stale = false
    void load().then((next) => !stale && setState(next))
    return () => {
      stale = true
    }
  }, [accepted])

  // Sayfa açıkken kapanış saati gelirse içerik kaldırılır (veri bellekten de atılır).
  useEffect(() => {
    if (state.kind !== 'open') return
    const check = () => !isOpenAt(state.data, new Date()) && setState({ kind: 'expired' })
    const timer = window.setInterval(check, 15_000)
    document.addEventListener('visibilitychange', check)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
    }
  }, [state])

  return (
    <div className="mx-auto min-h-screen w-full max-w-xl px-4 pt-5 pb-10">
      {!accepted && (
        <MemberLegalNotice
          onAccept={() => {
            remember()
            setAccepted(true)
          }}
        />
      )}
      <header className="flex items-center gap-3">
        <img src="./logo-256.png" alt="" width={40} height={40} className="h-10 w-10 shrink-0 rounded-lg" />
        <div className="min-w-0">
          <p className="text-xs font-bold tracking-wide text-muted">GOL LAZIM ANALİZ</p>
          <h1 className="text-xl leading-tight font-black tracking-tight">{T.title}</h1>
        </div>
      </header>

      <div className="mt-4">
        <Notes />
      </div>

      {accepted && state.kind === 'open' && (
        <main className="mt-4 space-y-4" data-testid="sample-content">
          <p className="text-sm font-semibold">
            {dayText(state.data.day)}
            <span className="block text-xs font-normal text-muted">{T.limitNote(SAMPLE_LIMIT)}</span>
          </p>
          <Membership />
          {state.data.lists.map((list) => (
            <section key={list.categoryId} className="rounded-2xl border border-line bg-navy-700 p-3" data-testid="sample-list" data-category={list.categoryId}>
              <h2 className="px-1 text-sm font-extrabold tracking-wide">{labelOf(list.categoryId)}</h2>
              <ol className="mt-2 divide-y divide-line">
                {list.items.map((item, i) => (
                  <li key={i} className="flex items-center gap-3 px-1 py-2" data-testid="sample-item">
                    <span className="w-5 shrink-0 text-center text-xs font-bold text-muted">{i + 1}</span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold break-words">
                        {item.home} – {item.away}
                      </p>
                      <p className="text-xs break-words text-muted">
                        {item.time ?? '—'}
                        {item.league && ` · ${item.league}`}
                      </p>
                    </div>
                    <span className="shrink-0 text-base font-black tabular-nums">{percentText(item.percent)}</span>
                  </li>
                ))}
              </ol>
            </section>
          ))}
          <Membership />
        </main>
      )}

      {accepted && state.kind === 'expired' && (
        <main className="mt-6 rounded-2xl border border-line bg-navy-700 p-5 text-center" data-testid="sample-expired">
          <p className="text-base font-extrabold">{T.expired}</p>
        </main>
      )}
      {accepted && state.kind === 'error' && (
        <main className="mt-6 rounded-2xl border border-line bg-navy-700 p-5 text-center" data-testid="sample-error">
          <p className="text-sm font-semibold">{T.loadError}</p>
        </main>
      )}
      {accepted && state.kind === 'loading' && <p className="mt-6 text-center text-sm text-muted">Yükleniyor…</p>}

      <footer className="mt-6">
        <Notes />
      </footer>
    </div>
  )
}
