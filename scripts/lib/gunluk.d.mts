export declare const MAX_AGE_MS: number
export declare const ARCHIVE_DIR: string
export declare const KINDS: readonly { kind: 'paket' | 'acik' | 'uyari'; label: string; re: RegExp }[]
export declare const HELP: string
export interface Candidate { name: string; path: string; mtimeMs: number }
export type Found = Record<'paket' | 'acik' | 'uyari', { chosen: Candidate | null; others: Candidate[] }>
export interface Row {
  kind: 'paket' | 'acik' | 'uyari'
  label: string
  file: string | null
  path?: string
  changed?: string
  day?: string | null
  items?: string
  matches?: number | null
  problems: string[]
}
export declare function istanbulParts(date: Date): { day: string; time: string }
export declare function findDailyFiles(dir: string, now?: number, maxAgeMs?: number): Found
export declare function summarize(found: Found): Row[]
export declare function dayProblems(rows: Row[], today: string): string[]
export declare function packageDayWarning(rows: Row[], today: string): string | null
export declare function isYes(answer: string): boolean
export declare function archiveTarget(archiveDir: string, name: string, now: number): string
export declare function archiveFiles(dir: string, paths: string[], day: string, now: number): [string, string][]
export declare function formatTable(rows: Row[]): string
export declare function runDaily(options: {
  dir: string
  now?: number
  yes?: boolean
  ask: (question: string) => Promise<string>
  publish: (paths: string[]) => Promise<{ ok: boolean; error?: string }>
  log?: (line: string) => void
}): Promise<{ status: 'published' | 'cancelled' | 'stopped' | 'failed'; problems?: string[]; rows: Row[]; moved?: [string, string][]; error?: string }>
