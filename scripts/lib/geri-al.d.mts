export interface ArchivedFile { kind: 'paket' | 'acik' | 'uyari'; name: string; path: string; at: number; n: number | null; day: string | null; problems: string[] }
export interface Publication { day: string; paket: ArchivedFile | null; acik: ArchivedFile | null; uyari: ArchivedFile | null; problems: string[] }
export declare const HELP: string
export declare function listPublications(dir: string): Publication[]
export declare function pickTarget(publications: Publication[], date?: string): { latest?: Publication; target?: Publication; error?: string }
export declare function runRollback(options: {
  dir: string
  date?: string
  showOnly?: boolean
  now?: number
  ask: (question: string) => Promise<string>
  publish: (paths: string[], info: { oldDay: boolean }) => Promise<{ ok: boolean; error?: string }>
  log?: (line: string) => void
}): Promise<{ status: 'published' | 'cancelled' | 'shown' | 'stopped' | 'failed'; target?: Publication; problems?: string[]; error?: string }>
