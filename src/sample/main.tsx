import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '../index.css'
import SampleApp from './SampleApp'

// Herkese açık, süreli örnek sayfanın girişi (https://husostats-ai.github.io/gollazim-ornek/).
// Bu derlemede yalnızca bu sayfa vardır: üye uygulaması, admin, veri deposu ve analiz kodu yoktur.
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <SampleApp />
  </StrictMode>,
)
