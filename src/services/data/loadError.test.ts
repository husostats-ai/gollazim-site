import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import LoadErrorScreen from '../../components/LoadErrorScreen'
import { BLOCKED_ERROR, describeLoadError, LOAD_ERROR_TEXT, type LoadErrorKind } from './loadError'

const visible = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()

describe('Açılış hatasının türü', () => {
  it('tarayıcı hata adından tür çıkarılır', () => {
    expect(describeLoadError(Object.assign(new Error('x'), { name: 'QuotaExceededError' })).kind).toBe('quota')
    expect(describeLoadError(Object.assign(new Error('x'), { name: 'MissingAPIError' })).kind).toBe('unavailable')
    expect(describeLoadError(Object.assign(new Error('x'), { name: 'DatabaseClosedError' })).kind).toBe('closed')
    expect(describeLoadError(new Error('beklenmeyen')).kind).toBe('unknown')
    expect(describeLoadError('düz metin').detail).toBe('düz metin')
    expect(describeLoadError(undefined).detail).toBe('ayrıntı yok')
  })

  it('Dexie sarmalı hatada içteki ad kullanılır', () => {
    const wrapped = Object.assign(new Error('open failed'), { name: 'OpenFailedError', inner: { name: 'VersionError' } })
    expect(describeLoadError(wrapped).kind).toBe('version')
  })

  it('Dexie 4: kayıtlı veritabanı koddan yeni sürümdeyse yine açılır (geri alınan sürüm veriyi okuyabilir)', async () => {
    // Bu yüzden "version" türü yalnızca tarayıcının doğrudan VersionError verdiği durum içindir.
    const name = `surum-testi-${Math.random()}`
    const newer = new Dexie(name)
    newer.version(5).stores({ t: 'id', u: 'id' })
    await newer.open()
    await newer.table('t').put({ id: 'a' })
    newer.close()
    const older = new Dexie(name)
    older.version(2).stores({ t: 'id' })
    await older.open()
    expect(await older.table('t').count()).toBe(1)
    older.close()
  })
})

describe('Açılış hata ekranı', () => {
  const kinds = Object.keys(LOAD_ERROR_TEXT) as LoadErrorKind[]

  it('her tür için başlık, neden ve en az bir adım var', () => {
    for (const kind of kinds) {
      const text = LOAD_ERROR_TEXT[kind]
      expect(text.title, kind).not.toBe('')
      expect(text.reason, kind).not.toBe('')
      expect(text.steps.length, kind).toBeGreaterThan(0)
    }
  })

  it('neden, adımlar ve teknik ayrıntı görünür; yenile düğmesi hep var', () => {
    const html = renderToStaticMarkup(createElement(LoadErrorScreen, { error: { kind: 'unknown', detail: 'UnknownError: bozuk' } }))
    const text = visible(html)
    expect(text).toContain(LOAD_ERROR_TEXT.unknown.title)
    expect(text).toContain('1. Sayfayı yenileyin.')
    expect(text).toContain('Teknik ayrıntı: UnknownError: bozuk')
    expect(html).toContain('data-testid="load-error-reload"')
    expect(html).toContain('role="alert"')
  })

  it('yedekten geri yükleme yalnızca işe yarayacağı türlerde önerilir', () => {
    for (const kind of kinds) {
      const html = renderToStaticMarkup(createElement(LoadErrorScreen, { error: { kind, detail: 'd' } }))
      expect(html.includes('data-testid="load-error-restore"'), kind).toBe(LOAD_ERROR_TEXT[kind].offerRestore)
    }
    // Eski sürüm ve engellenen yükseltmede veritabanı açılamaz: geri yükleme önerilmez, "temizleme" uyarısı var.
    expect(LOAD_ERROR_TEXT.version.offerRestore).toBe(false)
    expect(LOAD_ERROR_TEXT[BLOCKED_ERROR.kind].offerRestore).toBe(false)
    expect(LOAD_ERROR_TEXT.version.steps.join(' ')).toContain('YAPMAYIN')
  })
})
