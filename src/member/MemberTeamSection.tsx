import { useState, type CSSProperties, type ReactNode } from 'react'
import { formLetters, formSpoken } from '../components/TeamForm'
import {
  MEMBER_ABSENT_LABEL,
  MEMBER_ABSENT_NOTE,
  MEMBER_H2H_LABEL,
  memberAbsentText,
  memberH2hText,
  memberOverUnderParts,
  memberRateText,
  memberScorerText,
  memberShortName,
  memberShareText,
  MEMBER_TEAM_DISCLAIMER,
  MEMBER_TEAM_ROWS,
  MEMBER_TEAM_TABLE_TITLE,
  STALE_TABLE_LABEL,
} from '../services/member/labels'
import type { MemberMatch, MemberTeamSide } from '../services/member/payload'

// Üye kartının takım bölümü (paket sürümü 17): admin kartıyla aynı görsel mantık; başlıkta iki takım satırı (sabit
// logo sütunu) ve iki sütunlu karşılaştırma tablosu. MOBİL ÖNCELİKLİ: ölçüler satır içi stildir (Tailwind'e yeni sınıf
// eklenmesin: üye ve admin CSS'i değişmesin). Yalnızca paketteki değerler gösterilir; değeri olmayan satır çizilmez.
// Golcü adı kısa yazılır ("C. Palmer"); tam ad ekran okuyucuya. Verinin günü (team.asOf) gösterilmez.
// Logo harici adresten gelir: referrer gönderilmez, yüklenemezse aynı boyutta boş sütun kalır.

/** Ölçüler (px): kart başlığı ve tablo */
export const MEMBER_TEAM_SIZES = { logo: 24, logoGap: 10, lineGap: 6, name: 16, label: 92, font: 12, row: 32 } as const

const clamp = (lines: number): CSSProperties => ({ display: '-webkit-box', WebkitLineClamp: lines, WebkitBoxOrient: 'vertical', overflow: 'hidden' })
const oneLine: CSSProperties = { whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }

/** 24 × 24 logo kutusu; adres yoksa ya da görsel yüklenemezse kutu boş kalır (sütun hizası bozulmaz) */
function MemberLogo({ src }: { src?: string }) {
  const [failed, setFailed] = useState(false)
  const size = MEMBER_TEAM_SIZES.logo
  return (
    <span aria-hidden="true" style={{ width: size, height: size, flexShrink: 0, display: 'inline-flex' }} data-testid="member-logo-slot">
      {src && !failed && (
        <img
          src={src}
          alt=""
          width={size}
          height={size}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          style={{ width: size, height: size, objectFit: 'contain' }}
          data-testid="member-logo"
        />
      )}
    </span>
  )
}

/** Başlıkta bir takım satırı: logo sütunu + 10 px + ad; ad bölünse de logo ilk satıra hizalı */
export function MemberTeamLine({ name, logo }: { name: string; logo?: string }) {
  return (
    <span style={{ display: 'flex', alignItems: 'flex-start', gap: MEMBER_TEAM_SIZES.logoGap }} data-testid="member-team-line">
      <MemberLogo src={logo} />
      <span style={{ minWidth: 0, overflowWrap: 'anywhere', fontSize: MEMBER_TEAM_SIZES.name, lineHeight: `${MEMBER_TEAM_SIZES.logo}px`, fontWeight: 500 }}>{name}</span>
    </span>
  )
}

/** İki satırlı başlık (sürüm 17 paketlerde) */
export function MemberTeamsHeading({ match }: { match: MemberMatch }) {
  return (
    <h3 style={{ display: 'flex', flexDirection: 'column', gap: MEMBER_TEAM_SIZES.lineGap }} data-testid="member-teams-heading">
      <MemberTeamLine name={match.home} logo={match.team?.home?.logo} />
      <span className="sr-only"> – </span>
      <MemberTeamLine name={match.away} logo={match.team?.away?.logo} />
    </h3>
  )
}

type Side = 'home' | 'away'
interface Row {
  key: string
  label: string
  full?: string
  cells: Record<Side, ReactNode | null>
}

const nowrap: CSSProperties = { whiteSpace: 'nowrap' }

function FormBoxes({ last }: { last: string | null }) {
  const letters = formLetters(last)
  if (letters.length === 0) return null
  return (
    <>
      <span className="sr-only">{formSpoken(last)}</span>
      <span aria-hidden="true" style={{ display: 'flex', gap: 2 }}>
        {letters.map((l, i) => (
          <span key={i} className={`grid place-items-center rounded border leading-none font-bold ${l.tone}`} style={{ width: 18, height: 18, fontSize: 11 }}>
            {l.letter}
          </span>
        ))}
      </span>
    </>
  )
}

/**
 * Oyuncu adı: kısa ad ("C. Palmer") hiçbir zaman "…" ile kesilmez. Ad ve sayı yan yana sığmazsa önce sayı alt satıra
 * iner (ad bütün kalır); ad tek başına da sığmazsa ad alt satıra sarılır.
 */
const playerName: CSSProperties = { minWidth: 0, overflowWrap: 'anywhere' }

/** Oyuncu satırı: solda kısa ad, sağda sayı ("6 gol", "3 asist"); ekran okuyucuya tam metin */
function PlayerLine({ name, value, spoken, testId }: { name: string; value: string; spoken: string; testId: string }) {
  return (
    <span style={{ display: 'flex', flexWrap: 'wrap', minWidth: 0 }} data-testid={testId}>
      <span className="sr-only">{spoken}</span>
      <span aria-hidden="true" style={playerName}>
        {memberShortName(name)}
      </span>
      <span aria-hidden="true" style={{ ...nowrap, flexShrink: 0, marginLeft: 'auto', paddingLeft: 4 }}>
        {value}
      </span>
    </span>
  )
}

function Scorers({ list }: { list: NonNullable<MemberTeamSide['scorers']> }) {
  return (
    <>
      {list.map((p) => (
        <PlayerLine key={p.name} name={p.name} value={`${p.goals} gol`} spoken={memberScorerText(p)} testId="member-scorer" />
      ))}
    </>
  )
}

function Assists({ list }: { list: NonNullable<MemberTeamSide['assists']> }) {
  return (
    <>
      {list.map((p) => (
        <PlayerLine key={p.name} name={p.name} value={`${p.assists} asist`} spoken={`${p.name} ${p.assists} asist`} testId="member-assist" />
      ))}
    </>
  )
}

/** Tablonun satırları; değeri olmayan satır yok */
export function memberTeamRows(match: MemberMatch): Row[] {
  const team = match.team ?? {}
  const both = (cell: (side: Side) => ReactNode | null) => ({ home: cell('home'), away: cell('away') })
  const standing = (side: Side) => (side === 'home' ? match.homeStanding : match.awayStanding)
  const form = (side: Side) => (side === 'home' ? match.homeForm : match.awayForm) ?? null
  const own = (side: Side): MemberTeamSide => team[side] ?? {}
  const rows: Row[] = [
    {
      key: 'rank',
      label: MEMBER_TEAM_ROWS.rank.label,
      cells: both((side) => {
        const s = standing(side)
        return s ? (
          <span style={nowrap}>
            {s.rank}.{s.stale && <span className="font-bold text-warn"> · {STALE_TABLE_LABEL}</span>}
          </span>
        ) : null
      }),
    },
    { key: 'form', ...MEMBER_TEAM_ROWS.form, cells: both((side) => (formLetters(form(side)?.last ?? null).length > 0 ? <FormBoxes last={form(side)!.last} /> : null)) },
    { key: 'goals', ...MEMBER_TEAM_ROWS.goals, cells: both((side) => (form(side) ? <span style={nowrap}>{`${form(side)!.gf}–${form(side)!.ga}`}</span> : null)) },
    { key: 'cs', ...MEMBER_TEAM_ROWS.cs, cells: both((side) => (form(side) && form(side)!.cs !== null ? <span style={nowrap}>%{form(side)!.cs}</span> : null)) },
    {
      key: 'over25',
      ...MEMBER_TEAM_ROWS.over25,
      cells: both((side) => {
        const r = own(side).over25
        if (!r) return null
        const [counts, rest] = memberOverUnderParts(r)
        // Sığmazsa iki satır: üstte ÜST/ALT sayıları, altta maç sayısı ve yüzde
        return (
          <>
            <span style={nowrap}>{counts}</span> <span style={nowrap}>{rest}</span>
          </>
        )
      }),
    },
    { key: 'cleanSheet', ...MEMBER_TEAM_ROWS.cleanSheet, cells: both((side) => (own(side).cleanSheet ? <span style={nowrap}>{memberRateText(own(side).cleanSheet!)}</span> : null)) },
    { key: 'first30For', ...MEMBER_TEAM_ROWS.first30For, cells: both((side) => (own(side).first30For ? <span style={nowrap}>{memberShareText(own(side).first30For!)}</span> : null)) },
    { key: 'first30Against', ...MEMBER_TEAM_ROWS.first30Against, cells: both((side) => (own(side).first30Against ? <span style={nowrap}>{memberShareText(own(side).first30Against!)}</span> : null)) },
    { key: 'scorers', ...MEMBER_TEAM_ROWS.scorers, cells: both((side) => (own(side).scorers ? <Scorers list={own(side).scorers!} /> : null)) },
    { key: 'assists', ...MEMBER_TEAM_ROWS.assists, cells: both((side) => (own(side).assists ? <Assists list={own(side).assists!} /> : null)) },
  ]
  return rows.filter((r) => r.cells.home !== null || r.cells.away !== null)
}

const cellStyle: CSSProperties = { padding: '6px 4px', height: MEMBER_TEAM_SIZES.row, verticalAlign: 'middle', textAlign: 'left' }

/** Satır etiketi; "En çok gol atanlar" gibi uzun etiket tabloda kendi satırında (etiket sütununa tek satır sığmaz) */
const WIDE_LABELS = new Set(['scorers'])

/** Takım bölümü: tablo, H2H, kadroda olmayanlar ve son satır; hiçbiri yoksa hiçbir şey çizilmez */
export default function MemberTeamSection({ match }: { match: MemberMatch }) {
  const team = match.team ?? {}
  const rows = memberTeamRows(match)
  const absent = (['home', 'away'] as const).flatMap((side) => {
    const list = team[side]?.absent ?? []
    return list.length > 0 ? [`${side === 'home' ? match.home : match.away}: ${list.map(memberAbsentText).join(', ')}`] : []
  })
  const h2h = team.h2h ? memberH2hText(team.h2h, match.home, match.away) : null
  if (rows.length === 0 && !h2h && absent.length === 0) return null
  return (
    <section className="border-t border-line text-muted" style={{ paddingTop: 10, fontSize: MEMBER_TEAM_SIZES.font }} aria-label={MEMBER_TEAM_TABLE_TITLE} data-testid="member-team-section">
      {rows.length > 0 && (
        <table style={{ width: '100%', tableLayout: 'fixed', borderSpacing: 0, fontSize: MEMBER_TEAM_SIZES.font, lineHeight: '16px' }} data-testid="member-team-table">
          <colgroup>
            <col style={{ width: MEMBER_TEAM_SIZES.label }} />
            <col />
            <col />
          </colgroup>
          <thead>
            <tr className="text-white">
              <th style={{ ...cellStyle, paddingLeft: 0 }}>
                <span className="sr-only">Satır</span>
              </th>
              {[match.home, match.away].map((name, i) => (
                <th key={i} scope="col" style={{ ...cellStyle, fontWeight: 600 }}>
                  <span style={{ ...clamp(2), overflowWrap: 'anywhere' }} data-testid="member-team-col">
                    {name}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const label = (
                <>
                  <span aria-hidden={row.full ? true : undefined}>{row.label}</span>
                  {row.full && <span className="sr-only">{row.full}</span>}
                </>
              )
              const wide = WIDE_LABELS.has(row.key)
              const cells = (['home', 'away'] as const).map((side) => (
                <td key={side} className={wide ? 'text-white' : 'border-t border-line text-white'} style={{ ...cellStyle, overflowWrap: 'anywhere', verticalAlign: wide ? 'top' : 'middle' }} data-side={side}>
                  {row.cells[side] ?? <span aria-label="veri yok">—</span>}
                </td>
              ))
              // Uzun etiket kendi satırında, tablonun tam genişliğinde; değerler altındaki satırda takım sütunlarında
              if (wide)
                return [
                  <tr key={`${row.key}-label`} data-testid="member-team-row-label" data-row={row.key}>
                    <th scope="colgroup" colSpan={3} className="border-t border-line font-normal" style={{ ...cellStyle, ...oneLine, paddingLeft: 0, height: 'auto', paddingBottom: 0 }}>
                      {label}
                    </th>
                  </tr>,
                  <tr key={row.key} data-testid="member-team-row" data-row={row.key}>
                    <td style={{ ...cellStyle, paddingLeft: 0 }} />
                    {cells}
                  </tr>,
                ]
              return (
                <tr key={row.key} data-testid="member-team-row" data-row={row.key}>
                  <th scope="row" className="border-t border-line font-normal" style={{ ...cellStyle, ...oneLine, paddingLeft: 0 }}>
                    {label}
                  </th>
                  {cells}
                </tr>
              )
            })}
          </tbody>
        </table>
      )}
      {h2h && (
        <p style={{ ...clamp(2), marginTop: 8, lineHeight: '16px' }} data-testid="member-h2h">
          <span className="font-semibold text-white">{MEMBER_H2H_LABEL}:</span> {h2h}
        </p>
      )}
      {absent.length > 0 && (
        <div style={{ marginTop: 6 }} data-testid="member-absent">
          {/* Oyuncu adları kesilmez ("…" yok): satır gerektiği kadar sarılır */}
          <p style={{ lineHeight: '16px', overflowWrap: 'anywhere' }} data-testid="member-absent-text">
            <span className="font-semibold text-white">{MEMBER_ABSENT_LABEL}:</span> {absent.join(' · ')}
          </p>
          <p style={{ fontSize: 11, lineHeight: '14px', marginTop: 2 }} data-testid="member-absent-note">
            {MEMBER_ABSENT_NOTE}
          </p>
        </div>
      )}
      <div style={{ fontSize: 11, lineHeight: '14px', marginTop: 8, opacity: 0.85 }} data-testid="member-team-footer">
        <p data-testid="member-team-disclaimer">{MEMBER_TEAM_DISCLAIMER}</p>
      </div>
    </section>
  )
}
