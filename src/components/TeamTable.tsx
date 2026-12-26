import type { ReactNode } from 'react'
import { FORM_BLOCK_TEXT, STANDING_BLOCK_TEXT, type MatchStandings, type TeamForm as TeamFormInfo } from '../services/league/standing'
import { memberOverUnderParts } from '../services/member/labels'
import { first30Text, scorerShort } from '../services/teamData/extras'
import { ASSISTS_LABEL, ASSISTS_TITLE, assistText } from '../services/teamData/assists'
import { isRateType, type RateRow, type ShotsRow } from '../services/teamLists/types'
import { TEAM_NOTE_STALE_TEXT, type MatchTeamNotes, type NoteSignal, type TeamNote } from '../services/teamLists/notes'
import type { Match } from '../types'
import { formLetters, formSpoken } from './TeamForm'

// Admin kartındaki takım tablosu: iki sütun (ev, dep), yalnızca gösterim. Sıra, form, sezon golü, takım
// listeleri, ilk 30 dakika ve golcüler tek tabloda; veri olmayan satır çizilmez. Takım notunun işareti hücrede:
// aynı yönde mavi, çelişki amber + ⚠ (renk tek başına anlam taşımaz: hücrenin ekran okuyucu metninde yazar).
// Yalnızca üye CSS'inde zaten bulunan sınıflar; tablo düzeni satır içi stille (Tailwind üye stiline sızmasın).
// Dikkat: kaynaktaki her kelime (yorumlar dahil) Tailwind sınıf adıysa üye CSS'ine sınıf ekler.

type Side = 'home' | 'away'
type Cell = { content: ReactNode; signal?: NoteSignal; stale?: boolean; spoken?: string } | null
interface Row {
  key: string
  label: string
  /** Kısa etiketin tam metni (title) */
  title?: string
  cells: Record<Side, Cell>
}

const TONE: Record<NoteSignal, string> = { support: 'bg-info-soft/40 text-white', conflict: 'bg-warn-soft text-warn', neutral: '' }
const SIGNAL_WORD: Record<NoteSignal, string> = { support: 'aynı yönde', conflict: 'çelişki', neutral: '' }
const decimal = (n: number) => n.toLocaleString('tr-TR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })

interface Props {
  match: Match
  standings: MatchStandings
  forms: { home: TeamFormInfo | null; away: TeamFormInfo | null }
  teamNotes: MatchTeamNotes
  footer: string | null
}

function listRows(teamNotes: MatchTeamNotes): Row[] {
  const noteOf = (side: Side, type: string): TeamNote | undefined =>
    teamNotes.notes.find((n) => n.side === side && (type === 'shots' ? n.rule === 'shots' : type === 'cleanSheet' ? n.rule === 'cleanSheetHigh' : n.rule === 'overHigh' || n.rule === 'overLow'))
  const cell = (side: Side, type: 'over25' | 'cleanSheet' | 'shots'): Cell => {
    const entry = teamNotes.listing.listed.find((l) => l.side === side && l.list.type === type)
    if (!entry) return null
    const note = noteOf(side, type)
    const base = { signal: note?.signal, stale: note?.stale }
    if (!isRateType(entry.list.type)) {
      const r = entry.row as ShotsRow
      return { ...base, content: `${decimal(Math.round((r.shots / r.played) * 10) / 10)} (${r.played} maç)` }
    }
    const r = entry.row as RateRow
    if (type === 'over25') {
      const [over, under] = memberOverUnderParts(r)
      // Dar hücrede "ALT" ile sayısı ayrılmasın
      return { ...base, content: <>{over} <span style={{ whiteSpace: 'nowrap' }}>{under}</span></> }
    }
    return { ...base, content: `${r.hits}/${r.played} (%${r.percent})` }
  }
  const row = (key: string, label: string, type: 'over25' | 'cleanSheet' | 'shots'): Row => ({ key, label, cells: { home: cell('home', type), away: cell('away', type) } })
  return [
    { ...row('over25', '2.5 ÜST/ALT', 'over25'), title: '2.5 ÜST / ALT biten maç' },
    { ...row('cleanSheet', 'Kale kapattı', 'cleanSheet'), title: 'Kalesini kapattığı maç' },
    row('shots', 'Maç başı şut', 'shots'),
  ]
}

export function teamTableRows({ match, standings, forms, teamNotes }: Omit<Props, 'footer'>): Row[] {
  const both = (f: (side: Side) => Cell) => ({ home: f('home'), away: f('away') })
  const rows: Row[] = [
    {
      key: 'rank',
      label: 'Sıra',
      cells: both((side) => {
        const info = standings[side]
        if (!info) return null
        const warn = [info.stale && '⚠ güncel değil', info.detail?.block && STANDING_BLOCK_TEXT[info.detail.block]].filter(Boolean).join(' · ')
        return {
          content: (
            <>
              {info.rank}.{warn && <span className="font-bold text-warn"> · {warn}</span>}
            </>
          ),
        }
      }),
    },
    {
      key: 'form',
      label: 'Son 5 maç',
      cells: both((side) => {
        const f = forms[side]
        if (!f) return null
        const letters = formLetters(f.last5)
        const blocked = f.blocked && FORM_BLOCK_TEXT[f.blocked]
        if (letters.length === 0 && !blocked) return null
        return {
          spoken: formSpoken(f.last5),
          content: (
            <>
              {letters.length > 0 && (
                <span className="inline-flex flex-wrap gap-1" aria-hidden="true">
                  {letters.map((l, i) => (
                    <span key={i} className={`grid h-5 w-5 place-items-center rounded border text-[11px] leading-none font-bold ${l.tone}`}>
                      {l.letter}
                    </span>
                  ))}
                </span>
              )}
              {blocked && <span className="block font-bold text-warn">{blocked}</span>}
            </>
          ),
        }
      }),
    },
    { key: 'goals', label: 'Gol (A–Y)', title: 'Sezon golü (attığı–yediği)', cells: both((side) => (forms[side] ? { content: `${forms[side]!.goalsFor}–${forms[side]!.goalsAgainst}` } : null)) },
    { key: 'cs', label: 'Gol yemedi', title: 'Gol yemediği maç', cells: both((side) => (forms[side] && forms[side]!.cs !== null ? { content: `%${forms[side]!.cs}` } : null)) },
    ...listRows(teamNotes),
    { key: 'first30For', label: 'İlk 30 dk attığı', cells: both((side) => cellOf(first30Text(match.teamExtras?.[side]?.first30?.scored))) },
    { key: 'first30Against', label: 'İlk 30 dk yediği', cells: both((side) => cellOf(first30Text(match.teamExtras?.[side]?.first30?.conceded))) },
    {
      key: 'scorers',
      label: 'En çok gol atanlar',
      cells: both((side) => {
        const s = match.teamExtras?.[side]?.scorers ?? []
        return s.length > 0 ? { content: s.map((p) => <span key={p.name} className="block">{scorerShort(p)}</span>) } : null
      }),
    },
    {
      key: 'assists',
      label: ASSISTS_LABEL,
      title: ASSISTS_TITLE,
      cells: both((side) => {
        const a = match.teamExtras?.[side]?.assists ?? []
        return a.length > 0 ? { content: a.map((p) => <span key={p.name} className="block">{assistText(p)}</span>) } : null
      }),
    },
  ]
  return rows.filter((r) => r.cells.home || r.cells.away)
}

const cellOf = (text: string | null): Cell => (text ? { content: text } : null)

const tdStyle = { padding: '3px 4px', verticalAlign: 'top' } as const

export default function TeamTable(props: Props) {
  const rows = teamTableRows(props)
  if (rows.length === 0) return null
  const { match, footer } = props
  return (
    <section className="text-xs text-muted" data-testid="team-table" aria-label="Takım karşılaştırması">
      <table style={{ width: '100%', tableLayout: 'fixed', borderSpacing: 0 }}>
        <colgroup>
          {/* Etiket sütunu kısa etiketlere göre sabit; takım sütunları kalan alanı eşit paylaşır */}
          <col style={{ width: 96 }} />
          <col />
          <col />
        </colgroup>
        <thead>
          <tr className="text-white">
            <th style={tdStyle} className="text-left font-semibold">
              <span className="sr-only">Satır</span>
            </th>
            <th style={tdStyle} className="text-left font-bold break-words">
              {match.home}
            </th>
            <th style={tdStyle} className="text-left font-bold break-words">
              {match.away}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key} data-testid="team-table-row" data-row={row.key}>
              <th scope="row" style={tdStyle} className="border-t border-line text-left font-normal break-words" title={row.title}>
                {row.title ? (
                  <>
                    <span aria-hidden="true">{row.label}</span>
                    <span className="sr-only">{row.title}</span>
                  </>
                ) : (
                  row.label
                )}
              </th>
              {(['home', 'away'] as const).map((side) => {
                const c = row.cells[side]
                const signal = c?.signal && c.signal !== 'neutral' ? c.signal : undefined
                return (
                  <td
                    key={side}
                    style={tdStyle}
                    className={`border-t border-line break-words ${signal ? `rounded ${TONE[signal]}` : 'text-white'}`}
                    data-testid={c?.signal ? 'team-note' : undefined}
                    data-signal={c?.signal}
                    data-side={side}
                  >
                    {c ? (
                      <>
                        {c.spoken && <span className="sr-only">{c.spoken}</span>}
                        {signal === 'conflict' && <span aria-hidden="true">⚠ </span>}
                        {signal && <span className="sr-only">{SIGNAL_WORD[signal]}: </span>}
                        {c.content}
                        {c.stale && <span className="block text-[11px] font-bold text-warn">{TEAM_NOTE_STALE_TEXT}</span>}
                      </>
                    ) : (
                      <span aria-label="veri yok">—</span>
                    )}
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
      {footer && <p className="mt-1 text-[11px] opacity-80">{footer}</p>}
    </section>
  )
}
