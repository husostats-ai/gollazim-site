import { defaultThresholds } from '../../../config/categories'
import { normalizeStoryTexts } from '../../../config/storyTexts'
import { normalizeMarketConflictLimit } from '../../analysis/market'
import type { Thresholds } from '../../../types'
import { isLeagueSummary } from '../../statLines/leagueSummary'
import type { SettingsRepo } from '../types'
import { db } from './db'

const THRESHOLDS_KEY = 'thresholds'
const STORY_TEXTS_KEY = 'storyTexts'
const MARKET_CONFLICT_LIMIT_KEY = 'marketConflictLimit'
/** Lig tablosu kaynağının API'ye geçtiği an (yedeğe girer) */
const TABLE_API_SINCE_KEY = 'tableApiSince'
/** ÖNE ÇIKAN VERİLER lig özeti (yedeğe girer) */
const LEAGUE_SUMMARY_KEY = 'ligOzeti'
/** Yedek dosyasına girmeyen, yalnızca bu tarayıcıya ait kayıt */
export const LAST_BACKUP_KEY = 'lastBackupAt'

export const settingsRepo: SettingsRepo = {
  async getThresholds() {
    const row = await db.settings.get(THRESHOLDS_KEY)
    // Sonradan eklenen kategoriler kayıtlı ayarda yoksa varsayılanı alır.
    return { ...defaultThresholds(), ...((row?.value as Partial<Thresholds>) ?? {}) }
  },

  async setThresholds(thresholds) {
    await db.settings.put({ key: THRESHOLDS_KEY, value: thresholds })
  },

  async getStoryTexts() {
    return normalizeStoryTexts((await db.settings.get(STORY_TEXTS_KEY))?.value)
  },

  async setStoryTexts(texts) {
    await db.settings.put({ key: STORY_TEXTS_KEY, value: normalizeStoryTexts(texts) })
  },

  async getMarketConflictLimit() {
    return normalizeMarketConflictLimit((await db.settings.get(MARKET_CONFLICT_LIMIT_KEY))?.value)
  },

  async getTableApiSince() {
    const value = (await db.settings.get(TABLE_API_SINCE_KEY))?.value
    return typeof value === 'string' && !Number.isNaN(Date.parse(value)) ? value : null
  },

  async setTableApiSince(at) {
    await db.settings.put({ key: TABLE_API_SINCE_KEY, value: at })
  },

  async getLeagueSummary() {
    const value = (await db.settings.get(LEAGUE_SUMMARY_KEY))?.value
    return isLeagueSummary(value) ? value : null
  },

  async setLeagueSummary(summary) {
    await db.settings.put({ key: LEAGUE_SUMMARY_KEY, value: summary })
  },

  async getLastBackupAt() {
    const value = (await db.settings.get(LAST_BACKUP_KEY))?.value
    return typeof value === 'string' && !Number.isNaN(new Date(value).getTime()) ? value : null
  },

  async setLastBackupAt(at) {
    await db.settings.put({ key: LAST_BACKUP_KEY, value: at })
  },

  async setMarketConflictLimit(limit) {
    await db.settings.put({ key: MARKET_CONFLICT_LIMIT_KEY, value: normalizeMarketConflictLimit(limit) })
  },
}
