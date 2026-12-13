import type { ReactNode } from 'react'

/** below: başlığın hemen altındaki isteğe bağlı satır (ör. kategori sayfasında gerçekleşen oran) */
export default function PageTitle({ title, subtitle, below }: { title: string; subtitle?: string; below?: ReactNode }) {
  return (
    <div className="mb-5">
      <h1 className="text-2xl font-black tracking-tight sm:text-3xl">{title}</h1>
      {below && <div className="mt-1">{below}</div>}
      {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
    </div>
  )
}
