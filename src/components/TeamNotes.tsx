import { useState } from 'react'
import type { InfoNote } from '../services/teamData/extras'
import { noteLine, noteParts, SIDE_LABEL, SIGNAL_PREFIX, TEAM_NOTE_STALE_TEXT, TEAM_NOTES_DISCLAIMER, TEAM_NOTES_TITLE, TEAM_NOTES_VISIBLE, type NoteSignal, type TeamNote } from '../services/teamLists/notes'

// Admin kartındaki "Takım notları": yalnızca gösterim. Çelişki amber renk + ⚠ + "Çelişki:" metniyle,
// aynı yönde bilgi nötr mavi-gri + ⓘ + "Aynı yönde:" metniyle verilir (yeşil yok; renk tek başına anlam taşımaz).
// Ham sayı önde, yüzde ikinci planda; her notun altında "bilgi notu, tahmin değildir".

export const SIGNAL_TONE: Record<NoteSignal, string> = {
  conflict: 'border-warn-line bg-warn-soft text-warn',
  support: 'border-info-line bg-info-soft/40 text-white',
  neutral: 'border-line text-muted',
}
export const SIGNAL_ICON: Record<NoteSignal, string> = { conflict: '⚠', support: 'ⓘ', neutral: '' }

export default function TeamNotes({ notes, info = [] }: { notes: readonly TeamNote[]; info?: readonly InfoNote[] }) {
  const [open, setOpen] = useState(false)
  if (notes.length === 0 && info.length === 0) return null
  const shown = open ? notes : notes.slice(0, TEAM_NOTES_VISIBLE)
  const hidden = notes.length - TEAM_NOTES_VISIBLE
  return (
    <section className="text-xs" data-testid="team-notes" aria-label={TEAM_NOTES_TITLE}>
      <p className="mb-1 font-bold tracking-wide text-white uppercase">{TEAM_NOTES_TITLE}</p>
      <ul className="flex flex-col gap-1">
        {shown.map((note) => {
          const { label, value, detail } = noteParts(note)
          return (
            <li
              key={`${note.rule}|${note.side}`}
              className={`rounded-lg border px-2 py-1 break-words ${SIGNAL_TONE[note.signal]}`}
              data-testid="team-note"
              data-signal={note.signal}
              aria-label={`${noteLine(note)} · ${TEAM_NOTES_DISCLAIMER}`}
            >
              <p>
                {SIGNAL_ICON[note.signal] && <span aria-hidden="true">{SIGNAL_ICON[note.signal]} </span>}
                {SIGNAL_PREFIX[note.signal] && <span className="font-bold">{SIGNAL_PREFIX[note.signal]}: </span>}
                <span className="font-semibold text-white">
                  {SIDE_LABEL[note.side]} {note.csvTeam}
                </span>{' '}
                · {label}: <span className="font-bold text-white">{value}</span> <span className="opacity-75">({detail})</span>
                {note.stale && <span className="font-bold text-warn"> · {TEAM_NOTE_STALE_TEXT}</span>}
              </p>
              <p className="text-[11px] text-muted">{TEAM_NOTES_DISCLAIMER}</p>
            </li>
          )
        })}
        {/* H2H ve ilk 30 dakika: yalnızca bilgi (yüzdeye, yıldıza, sıralamaya ve AI istemine girmez) */}
        {info.map((note) => (
          <li
            key={note.key}
            className={`rounded-lg border px-2 py-1 break-words ${SIGNAL_TONE.neutral}`}
            data-testid="team-info-note"
            aria-label={`${note.subject} · ${note.label}: ${note.value} (${note.detail}) · ${TEAM_NOTES_DISCLAIMER}`}
          >
            <p>
              <span className="font-semibold text-white">{note.subject}</span> · {note.label}: <span className="font-bold text-white">{note.value}</span>{' '}
              <span className="opacity-75">({note.detail})</span>
            </p>
            <p className="text-[11px] text-muted">{TEAM_NOTES_DISCLAIMER}</p>
          </li>
        ))}
      </ul>
      {hidden > 0 && (
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="mt-1 py-1 font-semibold text-info underline"
          data-testid="team-notes-more"
        >
          {open ? 'Daha az göster' : `+${hidden} not daha`}
        </button>
      )}
    </section>
  )
}
