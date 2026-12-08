/// <reference types="vite/client" />

/** Derlemenin yapıldığı commit (kısa kimlik); git yoksa 'bilinmiyor'. vite.config.ts ve vite.uye.config.ts tanımlar. */
declare const __APP_COMMIT__: string

/** Bu sürümün üreteceği üye derlemesinin içerik özeti (64 hane) ya da 'bilinmiyor'. vite.config.ts tanımlar. */
declare const __MEMBER_BUILD_DIGEST__: string
