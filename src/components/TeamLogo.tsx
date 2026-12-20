import { useState } from 'react'
import { useTeamLogos } from '../state/teamLogos'

/**
 * Takım adının yanındaki logo: API'nin verdiği adresten, tembel yükleme. Ayar kapalıysa, adres yoksa ya da
 * görsel yüklenemezse hiçbir şey çizilmez (boş kutu ya da kırık görsel simgesi kalmaz).
 */
export default function TeamLogo({ src }: { src?: string }) {
  const on = useTeamLogos()
  const [failed, setFailed] = useState(false)
  if (!on || !src || failed) return null
  return (
    <img
      src={src}
      alt=""
      aria-hidden="true"
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      width={18}
      height={18}
      onError={() => setFailed(true)}
      // Yalnızca üye CSS'inde zaten bulunan sınıflar (Tailwind admin dosyalarını da tarar; yeni sınıf üye derlemesini değiştirir).
      className="mr-1 inline-block h-4 w-4 object-contain"
      style={{ verticalAlign: '-0.15em' }}
      data-testid="team-logo"
    />
  )
}
