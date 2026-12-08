export declare const MEMBER_VERSION_FILE: 'surum.json'
/** Üye derlemesinin içerik özeti (64 hane onaltılık); surum.json hariç tüm dosyalar */
export declare function memberBuildDigest(files: { path: string; content: string | Uint8Array }[]): string
