import { membershipSummary } from '../../services/membership/membership'
import { todayInAppZone } from '../../utils/date'
import type { MemberAdminData } from './useMemberAdmin'

/**
 * Admin sayfasının en üstündeki küçük üyelik şeridi: bugün dolan, 3 gün içinde dolacak ve süresi
 * geçmiş aktif üye sayısı. Hiçbiri yoksa görünmez. Basınca ÜYELER sekmesindeki listeye gider.
 */
export default function MembershipStrip({ data, onOpen }: { data: MemberAdminData; onOpen: () => void }) {
  const summary = membershipSummary(data.members, data.memberships, todayInAppZone())
  if (summary.today + summary.soon + summary.expired === 0) return null
  const parts = [
    summary.today > 0 && { key: 'today', text: `${summary.today} üye bugün doluyor`, tone: 'text-due' },
    summary.soon > 0 && { key: 'soon', text: `${summary.soon} üye 3 gün içinde doluyor`, tone: 'text-due' },
    summary.expired > 0 && { key: 'expired', text: `${summary.expired} üyenin süresi geçti`, tone: 'text-loss-text' },
  ].filter((p) => p !== false)
  return (
    <button
      type="button"
      onClick={onOpen}
      className="mb-3 flex w-full flex-wrap items-center gap-x-3 gap-y-0.5 rounded-xl border border-navy-500 bg-navy-800 px-3 py-1.5 text-left text-xs hover:bg-navy-600"
      data-testid="membership-strip"
      data-today={summary.today}
      data-soon={summary.soon}
      data-expired={summary.expired}
    >
      <span className="font-extrabold text-muted">ÜYELİK</span>
      {parts.map((p) => (
        <span key={p.key} className={`font-bold ${p.tone}`} data-testid={`membership-strip-${p.key}`}>
          {p.text}
        </span>
      ))}
      <span className="ml-auto font-bold text-brand">Listeye git →</span>
    </button>
  )
}
