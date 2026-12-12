import App from './App'
import RootErrorBoundary from './components/RootErrorBoundary'
import { ensurePersistence } from './services/data/backupFile'
import { AppProvider } from './state/AppContext'

// Açılışta kalıcı depo istenir (bir kez): tarayıcı veriyi depolama baskısında kendiliğinden silmesin.
void ensurePersistence()

/**
 * Uygulamanın üye sayfası dışındaki tamamı: uygulama durumu (tarayıcıdaki veri) ve sayfalar.
 * Kök hata sınırı çizim hatalarında boş ekran yerine nedenli hata ekranı gösterir; veri okunamazsa
 * AppProvider aynı ekranı kendisi gösterir.
 */
export default function AdminRoot() {
  return (
    <RootErrorBoundary>
      <AppProvider>
        <App />
      </AppProvider>
    </RootErrorBoundary>
  )
}
