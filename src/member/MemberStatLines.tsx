import { useEffect, useRef, useState } from 'react'
import { MEMBER_STAT_LINES_TEXTS as T } from '../services/member/labels'
import type { MemberDay, MemberMatch, MemberStatMatch } from '../services/member/payload'
import CountryFlag from './CountryFlag'
import { CHIP, chipTone } from './MemberAnalysis'
import { MemberTeamsHeading } from './MemberTeamSection'
import { dayChip, dayTitle } from './view'

// "Öne çıkan veriler" sekmesi (paket sürümü 19+; sürüm 20'den beri günlük satır sınırı yok). Paketteki hazır satırları OLDUĞU GİBİ gösterir: hesap, sıralama
// değişikliği, kopyalama ya da görsel aracı yoktur. Karşılaştırma parçası (cmp) satırın altında küçük ve soluk.

/** Sekmeyi gösteren günler: öne çıkan veriler anahtarı olanlar (sürüm 1-18 paketlerde ve gönderme kapalıyken yok) */
export const statLineDays = (days: readonly MemberDay[]): MemberDay[] => days.filter((d) => d.statLines !== undefined)

function StatMatch({ match, entry }: { match: MemberMatch; entry: MemberStatMatch }) {
  return (
    <li className="flex min-w-0 flex-col gap-2 rounded-2xl border border-line bg-navy-700" style={{ padding: '12px 14px' }} data-testid="member-stat-match">
      <div className="flex min-w-0 items-center gap-2 text-xs text-muted">
        {match.time && <span className="shrink-0 font-semibold text-white">{match.time} TSİ</span>}
        {match.league && (
          <span className="flex min-w-0 items-center gap-1.5">
            <CountryFlag league={match.league} />
            <span className="min-w-0 truncate">{match.league}</span>
          </span>
        )}
      </div>
      {match.team ? (
        <MemberTeamsHeading match={match} />
      ) : (
        <h3 className="text-base leading-snug font-extrabold break-words">
          {match.home} <span className="text-muted">–</span> {match.away}
        </h3>
      )}
      <ul className="space-y-2 border-t border-line pt-2">
        {entry.lines.map((line, i) => (
          <li key={i} className="flex min-w-0 gap-2" data-testid="member-stat-line">
            <span aria-hidden="true" className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-brand" />
            <span className="min-w-0">
              <span className="block text-sm leading-snug break-words text-white">{line.text}</span>
              {line.cmp && (
                <span className="mt-0.5 block text-xs break-words text-muted" data-testid="member-stat-cmp">
                  {line.cmp}
                </span>
              )}
            </span>
          </li>
        ))}
      </ul>
    </li>
  )
}

/** Gün seçici + seçili günün maçları; veri yoksa sabit boş metin. */
export default function MemberStatLines({ days, today }: { days: MemberDay[]; today: string }) {
  const shown = statLineDays(days)
  const [index, setIndex] = useState(0)
  const day = shown[Math.min(index, shown.length - 1)]
  const selected = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    selected.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [day?.date])
  if (!day) return null
  const entries = day.statLines ?? []
  return (
    <div data-testid="member-stat-lines">
      <div className="no-scrollbar -mx-4 flex gap-1.5 overflow-x-auto px-4" role="tablist" aria-label="Gün">
        {shown.map((d, i) => (
          <button key={d.date} ref={d === day ? selected : undefined} type="button" role="tab" aria-selected={d === day} onClick={() => setIndex(i)} data-testid={`member-stat-day-${i}`} className={`${CHIP} ${chipTone(d === day)}`}>
            {dayChip(d.date, today)}
          </button>
        ))}
      </div>
      <h1 className="mt-4 text-xl font-black tracking-tight sm:text-2xl">{T.title}</h1>
      <p className="mt-0.5 text-xs text-muted" data-testid="member-stat-day-title">
        {dayTitle(day.date)}
      </p>
      <p className="mt-2 rounded-xl border border-warn-line bg-warn-soft px-3 py-2 text-sm font-semibold text-warn" data-testid="member-stat-disclaimer">
        {T.disclaimer}
      </p>
      <p className="mt-2 text-xs text-muted">{T.intro}</p>
      {entries.length === 0 ? (
        <p className="mt-4 rounded-xl border border-line bg-navy-800 px-3 py-3 text-sm text-muted" data-testid="member-stat-empty">
          {day.date === today ? T.emptyToday : T.emptyDay}
        </p>
      ) : (
        <ul className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2" data-testid="member-stat-list">
          {entries.map((entry) => (
            <StatMatch key={entry.match} match={day.matches[entry.match]} entry={entry} />
          ))}
        </ul>
      )}
    </div>
  )
}
