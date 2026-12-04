import { TEAM_GOAL_DISCLAIMER, TEAM_GOAL_TITLE, teamGoalDetail, teamGoalLine, teamGoalSides, type TeamGoalInfo } from '../services/teamGoal/info'

// Admin kartındaki "Takım golü bilgisi": yalnızca gösterim, nötr renk, en fazla iki satır (ev ≥2, dep ≥2).
// Takım notlarının üç satır sınırına sayılmaz. Gösterilecek satır yoksa hiçbir şey çizilmez.
export default function TeamGoalInfoBlock({ info }: { info: TeamGoalInfo | null }) {
  const sides = teamGoalSides(info)
  if (sides.length === 0) return null
  return (
    <section className="text-xs text-muted" data-testid="team-goal-info" aria-label={TEAM_GOAL_TITLE}>
      <p className="mb-1 font-bold tracking-wide text-white uppercase">{TEAM_GOAL_TITLE}</p>
      <ul className="flex flex-col gap-0.5">
        {sides.map(([key, side]) => (
          <li key={key} className="break-words" data-testid="team-goal-line" data-side={key} data-source={side.source}>
            <span className="text-white">{teamGoalLine(key, side)}</span> <span className="opacity-75">· {teamGoalDetail(side)}</span>
          </li>
        ))}
      </ul>
      <p className="mt-0.5 opacity-75">{TEAM_GOAL_DISCLAIMER}</p>
    </section>
  )
}
