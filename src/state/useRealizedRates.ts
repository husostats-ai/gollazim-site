import { useEffect, useState } from 'react'
import { picksRepo } from '../services/data'
import type { RealizedRates } from '../config/realized'
import { categoryRealizedRates } from '../services/stats/categoryRealized'
import { useApp } from './AppContext'

/**
 * Kategori başlıklarındaki "gerçekleşen oran" satırının değerleri: tüm dondurulmuş öneriler, üye paketiyle
 * aynı fonksiyon (categoryRealizedRates). Yalnızca okur. Veri değişince (dataVersion) ve skor girilince
 * (seçili günün önerileri) yenilenir. Yüklenene kadar ya da hiç sonuçlanmış öneri yoksa null.
 */
export function useRealizedRates(): RealizedRates | null {
  const { today, dataVersion, picks, results } = useApp()
  const [rates, setRates] = useState<RealizedRates | null>(null)

  useEffect(() => {
    let cancelled = false
    picksRepo
      .listAll()
      .then((all) => {
        if (!cancelled) setRates(categoryRealizedRates(all, today))
      })
      .catch(() => {
        if (!cancelled) setRates(null)
      })
    return () => {
      cancelled = true
    }
  }, [today, dataVersion, picks, results])

  return rates
}
