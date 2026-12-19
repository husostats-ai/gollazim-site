export declare const UYARI_BIN_VERSION: 1
export declare const UYARI_IV_BYTES: 12
export declare const UYARI_TAG_BYTES: 16
export declare const UYARI_KEY_BYTES: 32
export declare const DEFAULT_UYARI_KEY_PATH: string
export declare function encryptUyari(plaintext: Uint8Array, key: Uint8Array, iv?: Uint8Array): Buffer
export declare function decryptUyari(data: Uint8Array, key: Uint8Array): Buffer
export declare function readUyariKey(path?: string): Buffer
