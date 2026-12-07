import { useState } from 'react'
import { membershipsRepo } from '../../services/data'
import { editMembership, endDate, MAX_MEMBERSHIP_DAYS, membershipStatus, renewMembership, RENEW_DAYS, type Membership, type MembershipLevel } from '../../services/membership/membership'
import { toAppDateTime } from '../../utils/date'
import { formatDay } from '../../utils/format'
import { notifyMemberAdminChanged } from './useMemberAdmin'

// ÜYELER listesindeki "Süre" hücresi: kalan gün, bitiş, Yenile (+30 gün) ve elle düzenleme.
// Yalnızca admin kaydıdır: üye sitesinde erişimi kesmez, pakete girmez.

const SMALL = 'rounded-lg border border-navy-500 px-2.5 py-1.5 text-xs font-bold hover:bg-navy-600 disabled:cursor-not-allowed disabled:opacity-40'
const INPUT = 'rounded-lg border border-navy-500 bg-navy-800 px-2 py-1 text-xs outline-none focus:border-brand'

const renewedOn = (iso: string): string => formatDay(toAppDateTime(new Date(iso)).date)

/** Süresi geçen kırmızı; bugün ya da 3 gün içinde dolan turuncu */
export const MEMBERSHIP_TONE: Record<MembershipLevel, string> = {
  ok: 'text-white',
  soon: 'text-due',
  today: 'text-due',
  expired: 'text-loss-text',
}

export default function MembershipCell({ membership, today, disabled }: { membership: Membership; today: string; disabled: boolean }) {
  const [editing, setEditing] = useState(false)
  const [start, setStart] = useState(membership.baslangicTarihi)
  const [days, setDays] = useState(String(membership.sureGun))
  const [error, setError] = useState<string | null>(null)
  const status = membershipStatus(membership, today)
  const name = membership.username

  const save = async (next: Membership) => {
    await membershipsRepo.put(next)
    notifyMemberAdminChanged()
  }

  const onRenew = () => {
    const next = renewMembership(membership, today, new Date().toISOString())
    const from = status.level === 'expired' ? 'bugünden' : 'bitiş tarihinden'
    if (!window.confirm(`“${name}” üyeliği ${RENEW_DAYS} gün uzatılacak (${from} itibaren): yeni bitiş ${formatDay(endDate(next))}. Devam edilsin mi?`)) return
    void save(next)
  }

  const openEdit = () => {
    setStart(membership.baslangicTarihi)
    setDays(String(membership.sureGun))
    setError(null)
    setEditing(true)
  }

  const onSaveEdit = () => {
    const next = editMembership(membership, start, Number(days))
    if (typeof next === 'string') return setError(next)
    setEditing(false)
    void save(next)
  }

  const last = membership.yenilemeler.at(-1)
  return (
    <div data-testid={`membership-${name}`} data-level={status.level}>
      <p className={`font-bold whitespace-nowrap ${MEMBERSHIP_TONE[status.level]}`} data-testid={`membership-remaining-${name}`}>
        {status.text}
      </p>
      <p className="text-[11px] whitespace-nowrap text-muted">
        {formatDay(membership.baslangicTarihi)} → {formatDay(status.end)} · {membership.sureGun} gün
      </p>
      {last && (
        <p className="text-[11px] text-muted" title={membership.yenilemeler.map((r) => `${renewedOn(r.tarih)}: ${formatDay(r.oncekiBitis)} → ${formatDay(r.yeniBitis)}`).join('\n')} data-testid={`membership-renewals-${name}`}>
          {membership.yenilemeler.length} yenileme · son {renewedOn(last.tarih)}
        </p>
      )}
      {!editing ? (
        <span className="mt-1 flex flex-wrap gap-1.5">
          <button type="button" className={`${SMALL} border-brand text-brand`} disabled={disabled} onClick={onRenew} data-testid={`membership-renew-${name}`}>
            Yenile +{RENEW_DAYS}
          </button>
          <button type="button" className={SMALL} disabled={disabled} onClick={openEdit} data-testid={`membership-edit-${name}`}>
            Düzenle
          </button>
        </span>
      ) : (
        <div className="mt-1 flex flex-wrap items-end gap-1.5" data-testid={`membership-form-${name}`}>
          <label className="text-[11px] text-muted">
            Başlangıç
            <input type="date" value={start} onChange={(e) => setStart(e.target.value)} className={`${INPUT} mt-0.5 block`} data-testid={`membership-start-${name}`} />
          </label>
          <label className="text-[11px] text-muted">
            Süre (gün)
            <input type="number" min={1} max={MAX_MEMBERSHIP_DAYS} step={1} value={days} onChange={(e) => setDays(e.target.value)} className={`${INPUT} mt-0.5 block w-20`} data-testid={`membership-days-${name}`} />
          </label>
          <button type="button" className={`${SMALL} border-brand text-brand`} onClick={onSaveEdit} data-testid={`membership-save-${name}`}>
            Kaydet
          </button>
          <button type="button" className={SMALL} onClick={() => setEditing(false)}>
            Vazgeç
          </button>
          {error && <p className="w-full text-[11px] text-loss-text">{error}</p>}
        </div>
      )}
    </div>
  )
}
