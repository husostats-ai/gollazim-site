import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { GROUPS } from '../config/categories'
import { NAV_ITEMS } from '../config/navigation'
import { useCardColumns, WIDE_PAGE_MAX } from '../state/cardColumns'
import './layoutNav.css'

const navLinkClass = ({ isActive }: { isActive: boolean }) =>
  [
    'shrink-0 rounded-full px-3.5 py-2 text-xs font-bold tracking-wide whitespace-nowrap transition-colors',
    isActive ? 'bg-brand text-navy-950' : 'text-muted hover:bg-navy-700 hover:text-white',
  ].join(' ')

/** Kart listesi olan sayfalar (kategori ve grup): üç sütunda sayfa genişler */
const isCardPage = (path: string) => path.startsWith('/kategori/') || GROUPS.some((g) => path === `/${g.slug}`)

export default function Layout() {
  const { pathname } = useLocation()
  const columns = useCardColumns()
  // Üç sütunda (≥ 1700 px) kart sayfaları 1680 px'e genişler; başlık ve menü aynı hizada. Satır içi stil: yeni sınıf yok.
  const wide = columns === 3 && isCardPage(pathname) ? { maxWidth: WIDE_PAGE_MAX } : undefined
  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-20 border-b border-line bg-navy-900">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-2.5" style={wide}>
          <Link to="/" className="flex shrink-0 items-center gap-2.5">
            <img src="./logo-256.png" alt="GOLLAZIM" className="h-11 w-11 rounded-xl sm:h-12 sm:w-12" />
            <span className="text-xl font-black italic tracking-tight sm:text-2xl">
              GOL<span className="text-brand">LAZIM</span>
            </span>
          </Link>
        </div>
        <nav className="gz-admin-nav no-scrollbar mx-auto flex max-w-6xl gap-1.5 overflow-x-auto px-4 pb-2.5 lg:flex-wrap" style={wide}>
          {NAV_ITEMS.map((item) => (
            <NavLink key={item.to} to={item.to} end={item.to === '/'} className={navLinkClass}>
              {item.label}
            </NavLink>
          ))}
        </nav>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6" style={wide}>
        <Outlet />
      </main>
    </div>
  )
}
