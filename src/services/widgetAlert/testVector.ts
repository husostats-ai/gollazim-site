// SABİT TEST VEKTÖRÜ (uyari.bin biçimi). Anahtar GERÇEK DEĞİLDİR: 0x00..0x1f baytlarından oluşan herkese açık
// test anahtarıdır. Aynı vektör widget testinde (~/gollazim-widget, AlertCryptoTest.kt) de kullanılır; iki
// taraf aynı çıktıyı üretip çözdüğünü bununla gösterir. scripts/lib/uyari-sifre.mjs ile üretildi.
export const TEST_VECTOR = {
  keyHex: '000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f',
  ivHex: 'a0a1a2a3a4a5a6a7a8a9aaab',
  plaintext:
    '{"uyariVersion":1,"day":"2026-12-19","generatedAt":"2026-12-19T09:00:00.000Z","esik":80,"minMac":10,"items":[{"league":"Turkey · Süper Lig","home":"Ev Takımı","away":"Dep Takımı","time":"20:00","iyListe":true,"lines":[{"category":"2Y 0.5 ÜST","hit":22,"n":24,"percent":91.7}]}]}',
  binBase64:
    'AaChoqOkpaanqKmqq506CVQkuWvpBxf0umgU4uRBgHt0885gVr48FrRJhkQz/0d+3YMANFgx+XapfR/nuDM5fGpQ4ChIbG85c5VJ0YCNhrVfCpXUzsTSz0Kt4u7fvmLAhv/5qVbMGFf0/PsutrW1G4chx/v+86gkat7zz0RBMQbbuxehHnu6rM/RLNKPcjHjvG8y5WUXFZfsMGazvue0yEmE8r/63Zncnmt2We93OjOT1x0hb6AwCWYKopa1Fk05KW+iHxyuoAJQMec9bRYEfPNQ4ZnB0TQ5gyBXRtBw05CaSgb0moGoNoAu5OA8E3NRQM0IvlCyxWBlYDkZXzuT9x9KziPTSYGPAgxHCqglDeWlge6Y0lKPdfUCSQ+2VmUoaoKL7R2FOmuHn0WdLRf4yjUoAxGuM4es138=',
} as const
