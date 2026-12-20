import { TEAM_GOAL_TITLE, teamGoalDetail, teamGoalLine, teamGoalSides, type TeamGoalInfo } from '../services/teamGoal/info'

// Admin kartındaki "Takım golü bilgisi": yalnızca gösterim, nötr renk, en fazla iki satır (ev ≥2, dep ≥2),
// kompakt (başlık satır içinde). "bilgi notu, tahmin değildir" kartın altında tek satır olarak yazar.
export default function TeamGoalInfoBlock({ info }: { info: TeamGoalInfo | null }) {
  const sides = teamGoalSides(info)
  if (sides.length === 0) return null
  return (
    <section className="text-xs text-muted" data-testid="team-goal-info" aria-label={TEAM_GOAL_TITLE}>
      <p className="font-bold text-white">{TEAM_GOAL_TITLE}</p>
      {sides.map(([key, side]) => (
        <p key={key} className="break-words" data-testid="team-goal-line" data-side={key} data-source={side.source}>
          <span className="text-white">{teamGoalLine(key, side)}</span> <span className="opacity-75">· {teamGoalDetail(side)}</span>
        </p>
      ))}
    </section>
  )
}
