import type { CategoryId } from '../config/categories'
import { realizedEntryOf, type RealizedRates } from '../config/realized'
import { adminRealizedTitle } from '../services/stats/categoryRealized'
import RealizedRateLine from './RealizedRateLine'

/** Admin kategori başlıklarının gerçekleşen oran satırı; hesap yoksa çizilmez. Üye sitesi bu dosyayı kullanmaz. */
export default function AdminRealizedLine({ rates, categoryId, className }: { rates: RealizedRates | null; categoryId: CategoryId; className?: string }) {
  const entry = realizedEntryOf(rates, categoryId)
  if (!rates || !entry) return null
  return <RealizedRateLine entry={entry} title={adminRealizedTitle(rates)} className={className} />
}
