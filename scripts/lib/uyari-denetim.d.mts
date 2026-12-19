export declare const UYARI_FORMAT_VERSION: 1
export declare const MAX_UYARI_BYTES: number
export declare const MAX_UYARI_ITEMS: number
export declare function checkUyariText(text: string): { ok: boolean; problems: string[]; day: string | null; items: number; lines: number; bytes: number }
