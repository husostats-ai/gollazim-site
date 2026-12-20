import { useEffect, useState } from 'react'

// "Takım logolarını göster" (admin ayarı, bu tarayıcı): varsayılan açık. Logolar API'nin verdiği adresten
// gösterilir; indirilmez, kopyalanmaz.
const KEY = 'gollazim.takimLogolari'
const EVENT = 'gollazim:takim-logolari'

export const readTeamLogos = (): boolean => {
  try {
    return localStorage.getItem(KEY) !== 'kapali'
  } catch {
    return true
  }
}

export function setTeamLogos(on: boolean): void {
  try {
    localStorage.setItem(KEY, on ? 'acik' : 'kapali')
  } catch {
    /* depolama yoksa yalnızca bu oturum */
  }
  window.dispatchEvent(new Event(EVENT))
}

export function useTeamLogos(): boolean {
  const [on, setOn] = useState(readTeamLogos)
  useEffect(() => {
    const sync = () => setOn(readTeamLogos())
    window.addEventListener(EVENT, sync)
    window.addEventListener('storage', sync)
    return () => {
      window.removeEventListener(EVENT, sync)
      window.removeEventListener('storage', sync)
    }
  }, [])
  return on
}
