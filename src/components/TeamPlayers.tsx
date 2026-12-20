import type { Match } from '../types'
import { ABSENCES_DISCLAIMER, ABSENCES_LABEL, absenceText, SCORERS_DISCLAIMER, SCORERS_TITLE, scorerText, sideExtras } from '../services/teamData/extras'

const SIDE = { home: 'Ev', away: 'Dep' } as const

/**
 * Admin kartında "En çok gol atanlar" ve "Son maçlarda yok" (API oyuncu verisi). Yalnızca gösterim;
 * veri yoksa bölüm hiç çizilmez.
 */
export default function TeamPlayers({ match }: { match: Match }) {
  const sides = sideExtras(match)
  const scorers = sides.filter((s) => s.scorers.length > 0)
  const absences = sides.filter((s) => s.absences.length > 0)
  if (scorers.length === 0 && absences.length === 0) return null
  return (
    <section className="text-xs text-muted" data-testid="team-players" aria-label={SCORERS_TITLE}>
      {scorers.length > 0 && (
        <>
          <p className="mb-1 font-bold tracking-wide text-white uppercase">{SCORERS_TITLE}</p>
          {scorers.map((s) => (
            <p key={s.side} className="break-words" data-testid="team-scorers">
              <span className="font-semibold text-white">
                {SIDE[s.side]} {s.team}:
              </span>{' '}
              {s.scorers.map(scorerText).join(', ')}
            </p>
          ))}
          <p className="opacity-75">{SCORERS_DISCLAIMER}</p>
        </>
      )}
      {absences.length > 0 && (
        <div className="mt-1" data-testid="team-absences">
          {absences.map((s) => (
            <p key={s.side} className="break-words">
              {ABSENCES_LABEL}: <span className="font-semibold text-white">{SIDE[s.side]} {s.team}</span> · {s.absences.map(absenceText).join(', ')}
            </p>
          ))}
          <p className="opacity-75">{ABSENCES_DISCLAIMER}</p>
        </div>
      )}
    </section>
  )
}
