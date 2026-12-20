import { setTeamLogos, useTeamLogos } from '../state/teamLogos'

/** Ayarlar: "Takım logolarını göster" (bu tarayıcı; varsayılan açık) */
export default function TeamLogoSetting() {
  const on = useTeamLogos()
  return (
    <label className="mt-4 flex items-center gap-2 text-sm" data-testid="team-logo-setting">
      <input type="checkbox" className="h-4 w-4 accent-brand" checked={on} onChange={(e) => setTeamLogos(e.target.checked)} />
      Takım logolarını göster
      <span className="text-xs text-muted">(API takım verisindeki görsel adresinden; kapalıyken kartta logo çıkmaz)</span>
    </label>
  )
}
