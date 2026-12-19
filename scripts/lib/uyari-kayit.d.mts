interface UyariFile {
  day: string
  items: { league: string | null; home: string; away: string; time: string; iyListe: boolean; lines: { category: string; hit: number; n: number; percent: number }[] }[]
}
export declare const DEFAULT_UYARI_KAYIT_PATH: string
export declare function uyariKayitRows(file: UyariFile, publishedAt: string): Record<string, unknown>[]
export declare function appendUyariKayit(file: UyariFile, publishedAt: string, path?: string): number
