import { useEffect, useState } from 'react'

// Admin kart listesinin sütun sayısı: < 1000 px tek, 1000 px ve üstü iki, 1700 px ve üstü üç sütun.
// Kırılımlar Tailwind sınıfı yerine JS + satır içi stille: yeni sınıf üye CSS'ine sızmasın.
const QUERIES = ['(min-width: 1700px)', '(min-width: 1000px)'] as const

export type CardColumns = 1 | 2 | 3

export function readCardColumns(): CardColumns {
  if (typeof window === 'undefined' || !window.matchMedia) return 1
  if (window.matchMedia(QUERIES[0]).matches) return 3
  if (window.matchMedia(QUERIES[1]).matches) return 2
  return 1
}

/** Üç sütunda sayfa genişliği (kart ~540 px): 3 × 540 + 2 × 12 boşluk + 2 × 16 kenar */
export const WIDE_PAGE_MAX = 1680

export function useCardColumns(): CardColumns {
  const [cols, setCols] = useState<CardColumns>(readCardColumns)
  useEffect(() => {
    if (!window.matchMedia) return
    const lists = QUERIES.map((q) => window.matchMedia(q))
    const sync = () => setCols(readCardColumns())
    lists.forEach((l) => l.addEventListener('change', sync))
    return () => lists.forEach((l) => l.removeEventListener('change', sync))
  }, [])
  return cols
}
