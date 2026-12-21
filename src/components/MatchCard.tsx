import { useMemo, useState, type ReactNode } from 'react'
import { getCategory, HT05_NOTE, supportsCautious } from '../config/categories'
import { marketNotes } from '../services/analysis/market'
import { statSummary } from '../services/analysis/summary'
import { matchForms, matchStandings, playedHint } from '../services/league/standing'
import type { Prediction, SortMode } from '../services/analysis/types'
import { matchTeamNotes, TEAM_NOTES_DISCLAIMER } from '../services/teamLists/notes'
import { useApp } from '../state/AppContext'
import type { SharedPick } from '../types'
import { formatScore } from '../utils/score'
import AiVerdictBadges from './ai/AiVerdictBadges'
import CautiousBadge from './CautiousBadge'
import HighlightButton from './HighlightButton'
import LeagueEmblem from './LeagueEmblem'
import MatchNotePanel from './MatchNotePanel'
import { leagueEmblem } from './leagueEmblem'
import ModelSourceLine from './ModelSourceLine'
import NoteBadges from './NoteBadges'
import OutcomeBadge from './OutcomeBadge'
import ReliabilityBadge from './ReliabilityBadge'
import ScoreOdds from './ScoreOdds'
import SharedBadge from './SharedBadge'
import TeamLogo from './TeamLogo'
import TeamTable from './TeamTable'
import { ABSENCES_DISCLAIMER, ABSENCES_LABEL, absencesLine, h2hLine } from '../services/teamData/extras'
import { CATEGORY_NOTE_DISCLAIMER, categoryNoteLines } from '../services/teamData/categoryNotes'
import TeamGoalInfoBlock from './TeamGoalInfo'
import { teamGoalInfoFor } from '../services/teamGoal/load'
import Stars from './Stars'
import StreakButton from './StreakButton'

/** Başlıkta bir takım satırı: 24 px logo sütunu + ad; ad satır bölse de logo solda, logo yoksa sütun boş kalır */
function TeamLine({ name, logo }: { name: string; logo?: string }) {
  return (
    <span className="flex items-start gap-1.5">
      <span aria-hidden="true" className="flex shrink-0 items-center justify-center" style={{ width: 24, height: '1.375em' }}>
        <TeamLogo src={logo} />
      </span>
      <span className="min-w-0 break-words">{name}</span>
    </span>
  )
}

/** Varsayılan kapalı başlık satırı (tıklayınca açılır) */
function Collapsible({ title, testId, children }: { title: string; testId: string; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="min-w-0 text-xs" data-testid={testId}>
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} data-testid={`${testId}-toggle`} className="flex w-full items-center justify-between py-1 text-left font-bold text-white">
        <span>{title}</span>
        <span aria-hidden="true" className="text-muted">
          {open ? '▲' : '▼'}
        </span>
      </button>
      {open && <div className="mt-1">{children}</div>}
    </div>
  )
}

interface Props {
  prediction: Prediction
  rank: number
  sortMode: SortMode
  /** Verilirse kartta "Görsele ekle" kutusu görünür; yalnızca Story görselini etkiler */
  storySelection?: { checked: boolean; onToggle: () => void }
  /** Maçın bu kategorideki geçerli paylaşım kaydı (varsa) ve çıkarma işlemi */
  shared?: { record: SharedPick; onRemove: () => void }
  /** İY 0.5 ÜST kartındaki (*) notu (showsHt05Note; yüzde listelerinden, üye kartıyla aynı kural) */
  ht05Note?: boolean
}

export default function MatchCard({ prediction, rank, sortMode, storySelection, shared, ht05Note = false }: Props) {
  const { match, percent, stars, reliability, cautiousPercent, basis, categoryId, secondPercent, secondLabel, secondSource, notes, market } =
    prediction
  const category = getCategory(categoryId)
  const summary = statSummary(match, categoryId)
  const { pickFor, results, marketConflictLimit, matches, leagueTables, leagueSnapshots, teamAliases, teamLists, teamListAliases, teamGoal, aiVerdicts } = useApp()
  // Lig tablosu yalnızca gösterilir; tablo yoksa kartta hiçbir şey değişmez.
  const standings = matchStandings(match, matches, leagueTables, teamAliases, new Date(), leagueSnapshots)
  const forms = matchForms(match, matches, leagueSnapshots, teamAliases)
  const gameWeek = (standings.home ?? standings.away)?.detail?.gameWeek
  // Takım listeleri yalnızca bilgi notudur (beş büyük lig, dört kategori); liste yoksa kartta hiçbir şey değişmez.
  const teamNotes = matchTeamNotes(categoryId, match, matches, teamLists, teamListAliases, new Date())
  // Takım golü bilgisi yalnızca bilgi notudur (bütün kartlarda); analiz, yüzde ve sıralama bundan etkilenmez.
  const goalInfo = useMemo(() => teamGoal && teamGoalInfoFor(match, teamGoal), [match, teamGoal])
  const pick = pickFor(match.id, categoryId)
  const hasAi = aiVerdicts.some((v) => v.matchId === match.id)
  const h2h = h2hLine(match)
  const absences = absencesLine(match)
  // Kategoriye özel bilgi notu (takım verisi v2, ev sahibi evinde / deplasman dışarıda): yalnızca gösterim.
  const categoryNotes = categoryNoteLines(match, categoryId)
  // Tablo kaynağı ("Kaynak: API, maç öncesi" ya da "tablo 2 gün önce") ve CSV turu: tablonun altında tek satır.
  const tableSource = [...new Set([standings.home, standings.away].flatMap((i) => (i ? [i.text.split(' · ').slice(2).join(' · ')] : [])).filter(Boolean))].join(' / ')
  const tableFooter =
    [tableSource, gameWeek != null ? `CSV turu ${gameWeek} · tablo MP ${[standings.home?.played, standings.away?.played].filter((n) => n !== undefined).join(' / ')}` : null]
      .filter(Boolean)
      .join(' · ') || null
  const score = formatScore(results[match.id])

  return (
    <article className="flex min-w-0 flex-col gap-3 rounded-2xl border border-line bg-navy-700 p-4">
      <div className="flex items-center gap-2 text-xs text-muted">
        <span className="grid h-6 min-w-6 place-items-center rounded-full bg-navy-600 px-1.5 font-bold text-white">
          {rank}
        </span>
        {match.time && <span className="font-semibold text-white">{match.time}</span>}
        {/* Yalnızca Avrupa kupalarında rozet; bayrak ve küre admin kartında yoktur. */}
        {match.league &&
          (leagueEmblem(match.league) ? (
            <span className="flex min-w-0 items-center gap-1.5">
              <LeagueEmblem league={match.league} testId="league-emblem" />
              <span className="min-w-0 truncate">{match.league}</span>
            </span>
          ) : (
            <span className="min-w-0 truncate">{match.league}</span>
          ))}
        {storySelection && (
          // Negatif kenar boşluğu dokunma alanını kartın yüksekliğini değiştirmeden büyütür.
          <label className="-my-2.5 ml-auto flex shrink-0 cursor-pointer items-center gap-1.5 py-2.5 pl-2 font-semibold whitespace-nowrap text-white">
            <input
              type="checkbox"
              checked={storySelection.checked}
              onChange={storySelection.onToggle}
              data-testid="story-select"
              className="h-5 w-5 shrink-0 accent-brand"
            />
            Görsele ekle
          </label>
        )}
      </div>

      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="flex flex-col text-base leading-snug font-extrabold sm:text-lg" data-testid="match-teams">
            <TeamLine name={match.home} logo={match.teamExtras?.home?.logo} />
            <span className="sr-only"> – </span>
            <TeamLine name={match.away} logo={match.teamExtras?.away?.logo} />
          </h3>
          <p className="mt-1 text-xs font-bold tracking-wide text-brand">
            {category.label}
            {ht05Note && <span data-testid="ht05-note-mark"> *</span>}
          </p>
        </div>
        <div className="shrink-0 text-right">
          <p className="text-3xl leading-none font-black text-brand">%{percent}</p>
          <ModelSourceLine categoryId={categoryId} secondPercent={secondPercent} secondLabel={secondLabel} secondSource={secondSource} />
          {market && market.percent !== null && (
            <p className="mt-1 text-xs text-muted" data-testid="market-percent">
              Piyasa <span className="font-bold text-white">%{market.percent}</span>
            </p>
          )}
          <Stars count={stars} className="mt-1.5 block text-sm" />
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {pick && <OutcomeBadge outcome={pick.outcome} />}
        {score && <span className="self-center text-xs font-bold">{score}</span>}
        <ReliabilityBadge reliability={reliability} hint={playedHint(standings)} />
        <NoteBadges notes={notes} />
        <NoteBadges notes={marketNotes(percent, market, marketConflictLimit)} />
        {sortMode === 'cautious' && supportsCautious(category) && <CautiousBadge value={cautiousPercent} />}
      </div>

      {ht05Note && (
        <p className="text-xs break-words text-muted" data-testid="ht05-note">
          {HT05_NOTE}
        </p>
      )}

      {/* Yalnızca gösterim: sıra, form, sezon golü, takım listeleri, ilk 30 dakika ve golcüler tek tabloda. */}
      <TeamTable match={match} standings={standings} forms={forms} teamNotes={teamNotes} footer={tableFooter} />

      {categoryNotes.length > 0 && (
        <section className="text-xs break-words text-muted" data-testid="category-notes" aria-label="Kategori bilgi notu">
          {categoryNotes.map((line) => (
            <p key={line} data-testid="category-note">
              {line}
            </p>
          ))}
          <p className="mt-1 text-[11px] opacity-80">{CATEGORY_NOTE_DISCLAIMER}</p>
        </section>
      )}

      {h2h && (
        <p className="text-xs break-words text-muted" data-testid="h2h-line">
          <span className="font-semibold text-white">{h2h.head}</span> <span className="opacity-75">({h2h.detail})</span>
        </p>
      )}

      {absences && (
        <p className="text-xs break-words text-muted" data-testid="team-absences">
          <span className="font-semibold text-white">{ABSENCES_LABEL}:</span> {absences}
          <span className="block opacity-75">{ABSENCES_DISCLAIMER}</span>
        </p>
      )}

      <TeamGoalInfoBlock info={goalInfo} />

      <div className="flex flex-wrap items-center gap-1.5">
        <HighlightButton prediction={prediction} />
        <StreakButton prediction={prediction} />
      </div>

      {shared && <SharedBadge record={shared.record} onRemove={shared.onRemove} />}

      {hasAi && (
        <Collapsible title="AI görüşleri" testId="ai-opinions">
          <AiVerdictBadges matchId={match.id} categoryId={categoryId} />
        </Collapsible>
      )}

      {/* Özel not maça aittir (her kategorideki kartta aynı); yalnızca gösterim, hiçbir hesaba girmez. */}
      <MatchNotePanel matchId={match.id} />

      <ScoreOdds match={match} />

      <div className="border-t border-line pt-2.5 text-xs text-muted">
        {summary.length > 0 && (
          <p className="flex flex-wrap gap-x-3 gap-y-1">
            {summary.map((item) => (
              <span key={item.label}>
                {item.label} <span className="font-semibold text-white">{item.value}</span>
              </span>
            ))}
          </p>
        )}
        <p className="mt-1 opacity-80" data-testid="basis">
          Kaynak: {basis}
        </p>
        {/* Kartın sonunda tek satır: tablo, H2H, eksikler ve takım golü bilgisi için */}
        <p className="mt-1 opacity-80" data-testid="info-disclaimer">
          {TEAM_NOTES_DISCLAIMER}
        </p>
      </div>
    </article>
  )
}
