import { useEffect, useState } from 'react'

// "Üyeye öne çıkan veriler gönder" (admin yayın ayarı, bu tarayıcı): varsayılan açık. Kapalıyken üye paketine öne çıkan
// veriler girmez ve üye sitesi sekmeyi göstermez. Takım logoları ayarıyla aynı yöntem (localStorage).
const KEY = 'gollazim.uyeOneCikanVeriler'
const EVENT = 'gollazim:uye-one-cikan-veriler'

export const readStatLinesToMembers = (): boolean => {
  try {
    return localStorage.getItem(KEY) !== 'kapali'
  } catch {
    return true
  }
}

export function setStatLinesToMembers(on: boolean): void {
  try {
    localStorage.setItem(KEY, on ? 'acik' : 'kapali')
  } catch {
    /* depolama yoksa yalnızca bu oturum */
  }
  window.dispatchEvent(new Event(EVENT))
}

export function useStatLinesToMembers(): boolean {
  const [on, setOn] = useState(readStatLinesToMembers)
  useEffect(() => {
    const sync = () => setOn(readStatLinesToMembers())
    window.addEventListener(EVENT, sync)
    window.addEventListener('storage', sync)
    return () => {
      window.removeEventListener(EVENT, sync)
      window.removeEventListener('storage', sync)
    }
  }, [])
  return on
}
