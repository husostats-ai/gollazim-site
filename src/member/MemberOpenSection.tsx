import { useEffect, useState } from 'react'
import { MEMBER_OPEN_URL } from '../config/member'
import { OPEN_TEXTS } from '../config/openTexts'
import { loadOpenList, type OpenState } from '../services/member/openSource'
import { todayInAppZone } from '../utils/date'
import MemberStars from './MemberStars'

// GİRİŞ YAPMADAN görülen bölüm: "Günün paylaşılanları" (şifresiz acik.json) ve "Nasıl çalışır".
// Şifreli pakete ve oturuma dokunmaz. Kulüp logosu, oran, sonuç ya da not yoktur.

/** Liste ve durum metinleri (çizim; testler doğrudan bunu çizer) */
export function MemberOpenList({ state }: { state: OpenState }) {
  return (
    <section className="rounded-2xl border border-line bg-navy-700 p-4" data-testid="member-open" data-state={state.kind}>
      <h2 className="text-lg font-black tracking-tight">{OPEN_TEXTS.sharedTitle}</h2>
      {state.kind === 'loading' && <p className="mt-2 text-sm text-muted">{OPEN_TEXTS.loading}</p>}
      {state.kind === 'empty' && <p className="mt-2 text-sm text-muted" data-testid="member-open-empty">{OPEN_TEXTS.emptyToday}</p>}
      {state.kind === 'unavailable' && <p className="mt-2 text-sm text-muted" data-testid="member-open-unavailable">{OPEN_TEXTS.unavailable}</p>}
      {state.kind === 'list' && (
        <>
          <p className="mt-1 text-xs text-muted">{OPEN_TEXTS.sharedIntro}</p>
          <ul className="mt-3 divide-y divide-line rounded-xl border border-line bg-navy-800" data-testid="member-open-list">
            {state.list.items.map((item, i) => (
              <li key={i} className="flex items-center gap-3 px-3 py-2.5" data-testid="member-open-item">
                <span className="min-w-0 flex-1">
                  <span className="block text-[11px] text-muted">
                    {item.time ?? '—'}
                    {item.league ? ` · ${item.league}` : ''}
                  </span>
                  <span className="block font-bold break-words">
                    {item.home} <span className="text-muted">–</span> {item.away}
                  </span>
                  <span className="block text-[11px] font-bold tracking-wide text-brand">{item.category}</span>
                </span>
                <span className="shrink-0 text-right">
                  <span className="block text-2xl leading-none font-black text-brand">%{item.percent}</span>
                  <span className="mt-1 block text-xs">
                    <MemberStars count={item.stars} />
                  </span>
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[11px] text-muted">
            {OPEN_TEXTS.percentNote} · {OPEN_TEXTS.timeZone}
          </p>
        </>
      )}
    </section>
  )
}

/** "Nasıl çalışır": mevcut yasal uyarı metni ve sabit uyarı (yeni iddia yok) */
export function MemberHowItWorks() {
  return (
    <section className="rounded-2xl border border-line bg-navy-700 p-4" data-testid="member-how">
      <h2 className="text-lg font-black tracking-tight">{OPEN_TEXTS.howTitle}</h2>
      <div className="mt-2 space-y-2 text-sm text-muted">
        {OPEN_TEXTS.howParagraphs.map((text) => (
          <p key={text}>{text}</p>
        ))}
        <p className="font-semibold text-white">{OPEN_TEXTS.disclaimer}</p>
      </div>
    </section>
  )
}

/** Açık dosyayı bir kez (ağdan, önbelleksiz) getirip listeyi çizer */
export default function MemberOpenSection() {
  const [state, setState] = useState<OpenState>({ kind: 'loading' })
  useEffect(() => {
    let cancelled = false
    void loadOpenList((url, init) => fetch(url, init), MEMBER_OPEN_URL, todayInAppZone(), Date.now()).then((next) => {
      if (!cancelled) setState(next)
    })
    return () => {
      cancelled = true
    }
  }, [])
  return <MemberOpenList state={state} />
}
