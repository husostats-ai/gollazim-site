import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom'
import '../index.css'
import { browserAppMode } from './appMode'
import MemberApp from './MemberApp'
import PwaBar from './pwa/PwaBar'

// AYRI ÜYE SİTESİNİN girişi (https://husostats-ai.github.io/gollazim-uye/). Bu derlemede
// yalnızca üye uygulaması vardır: admin sayfaları, uygulama durumu ve veri deposu yoktur.
// Üye uygulaması kökte çalışır; eski "#/uye" bağlantıları köke yönlenir. PwaBar (service worker,
// yeni sürüm bildirimi, yükleme önerisi) yalnızca bu girişte vardır; admin'deki üye rotasında yoktur.
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {/* Uygulama modunda (Android uygulaması) üst bant hiç görünmez; service worker yine kaydedilir. */}
    <PwaBar appMode={browserAppMode()} />
    <HashRouter>
      <Routes>
        <Route path="/uye/*" element={<Navigate to="/" replace />} />
        <Route path="*" element={<MemberApp basePath="" />} />
      </Routes>
    </HashRouter>
  </StrictMode>,
)
