import { Component, type ReactNode } from 'react'
import type { LoadErrorInfo } from '../services/data/loadError'
import LoadErrorScreen from './LoadErrorScreen'

// Admin uygulamasının kök hata sınırı: çizim sırasında yakalanmayan bir hata boş (beyaz) ekran
// yerine nedenli bir hata ekranı bırakır.

export default class RootErrorBoundary extends Component<{ children: ReactNode }, { error: LoadErrorInfo | null }> {
  state: { error: LoadErrorInfo | null } = { error: null }

  static getDerivedStateFromError(error: unknown): { error: LoadErrorInfo } {
    const detail = error instanceof Error ? [error.name, error.message].filter(Boolean).join(': ') : String(error)
    return { error: { kind: 'render', detail: detail || 'ayrıntı yok' } }
  }

  componentDidCatch(error: unknown): void {
    console.error('Admin uygulaması çizilirken hata:', error)
  }

  render(): ReactNode {
    return this.state.error ? <LoadErrorScreen error={this.state.error} /> : this.props.children
  }
}
