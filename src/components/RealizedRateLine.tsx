import { realizedLine, type RealizedEntry } from '../config/realized'

/**
 * Kategori başlığının altındaki tek satır: "Son 60 günde %63 gerçekleşti (n=187)". Admin ve üye sitesi
 * aynı bileşeni kullanır; metin config/realized'da, hesap services/stats/categoryRealized'dadır. Satır yalnızca bilgi verir.
 */
export default function RealizedRateLine({ entry, title, className = 'text-sm' }: { entry: RealizedEntry; title: string; className?: string }) {
  const line = realizedLine(entry)
  return (
    <p className={`text-muted ${className}`} title={title} data-testid={`realized-${entry.categoryId}`}>
      {line.before}
      {line.rate !== null && <span className="font-bold text-brand">{line.rate}</span>}
      {line.after}
    </p>
  )
}
