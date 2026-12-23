import { GROUPS, standaloneCategories } from './categories'

export interface NavItem {
  label: string
  to: string
}

export const STAT_LINES_NAV: NavItem = { label: 'ÖNE ÇIKAN VERİLER', to: '/one-cikan-veriler' }

export const NAV_ITEMS: NavItem[] = [
  { label: 'ANA SAYFA', to: '/' },
  ...standaloneCategories().map((c) => ({ label: c.label, to: `/kategori/${c.slug}` })),
  ...GROUPS.map((g) => ({ label: g.label, to: `/${g.slug}` })),
  STAT_LINES_NAV,
  { label: 'AI ANALİZİ', to: '/ai-analizi' },
  { label: 'SKOR GİRİŞİ', to: '/skor-girisi' },
  { label: 'İSTATİSTİK', to: '/istatistik' },
  { label: 'ADMİN', to: '/admin' },
]
