// UYDURMA takım listeleri: takım adları, bağlantılar ve bütün sayılar üretilmiştir, gerçek bir kaynaktan alınmamıştır.
// Yalnızca BİÇİM gerçektir (sohbetten yapıştırılan FootyStats listesi): markdown bağlantılı, takım adı iki kez geçiyor,
// sütunlar 4 boşlukla ayrılmış. İki takımın bir maçı eksiktir. Liste, verideki (CSV) adlardan FC/AFC ekiyle ayrılır.

export const CLEAN_SHEET_PL = `#         Takım    O    Gol yememeden    GYM%    Ev Sahibi    Deplasman
1    Dunmere Rovers FC    [Dunmere Rovers FC](https://example.org/tr/clubs/dunmere-rovers-fc-11)    14    8    57%    43%    71%
2    Ravenport FC    [Ravenport FC](https://example.org/tr/clubs/ravenport-fc-18)    15    8    53%    63%    43%
3    Marlow & Fenwick Athletic FC    [Marlow & Fenwick Athletic FC](https://example.org/tr/clubs/marlow-fenwick-athletic-fc-25)    15    6    40%    63%    14%
4    Pellham FC    [Pellham FC](https://example.org/tr/clubs/pellham-fc-32)    14    5    36%    25%    50%
5    Linden Villa FC    [Linden Villa FC](https://example.org/tr/clubs/linden-villa-fc-39)    15    5    33%    57%    13%
6    Brackwell FC    [Brackwell FC](https://example.org/tr/clubs/brackwell-fc-46)    15    5    33%    14%    50%
7    Cindermoor City FC    [Cindermoor City FC](https://example.org/tr/clubs/cindermoor-city-fc-53)    15    5    33%    25%    43%
8    Amber Palace FC    [Amber Palace FC](https://example.org/tr/clubs/amber-palace-fc-60)    15    5    33%    50%    14%
9    Northvale City FC    [Northvale City FC](https://example.org/tr/clubs/northvale-city-fc-67)    15    5    33%    50%    22%
10    Northvale United FC    [Northvale United FC](https://example.org/tr/clubs/northvale-united-fc-74)    15    5    33%    50%    14%
11    Greyhaven United FC    [Greyhaven United FC](https://example.org/tr/clubs/greyhaven-united-fc-81)    15    5    33%    33%    33%
12    Eastermoor FC    [Eastermoor FC](https://example.org/tr/clubs/eastermoor-fc-88)    15    4    27%    25%    29%
13    Tidewell Town FC    [Tidewell Town FC](https://example.org/tr/clubs/tidewell-town-fc-95)    15    4    27%    29%    25%
14    Oakhollow United FC    [Oakhollow United FC](https://example.org/tr/clubs/oakhollow-united-fc-102)    15    4    27%    43%    13%
15    Thornmouth FC    [Thornmouth FC](https://example.org/tr/clubs/thornmouth-fc-109)    15    4    27%    50%    0%
16    AFC Saltcliffe    [AFC Saltcliffe](https://example.org/tr/clubs/afc-saltcliffe-116)    15    3    20%    13%    29%
17    Quillford FC    [Quillford FC](https://example.org/tr/clubs/quillford-fc-123)    15    3    20%    13%    29%
18    Stonewick AFC    [Stonewick AFC](https://example.org/tr/clubs/stonewick-afc-130)    15    2    13%    17%    11%
19    Larkspur Forest FC    [Larkspur Forest FC](https://example.org/tr/clubs/larkspur-forest-fc-137)    15    1    7%    0%    14%
20    Wyrmdale City AFC    [Wyrmdale City AFC](https://example.org/tr/clubs/wyrmdale-city-afc-144)    15    0    0%    0%    0%`

export const OVER25_PL = `     Takım    O    2.5 Üst    %    Ev Sahibi    Deplasman
1    Stonewick AFC    [Stonewick AFC](https://example.org/tr/clubs/stonewick-afc-11)    15    12    80%    83%    78%
2    Quillford FC    [Quillford FC](https://example.org/tr/clubs/quillford-fc-18)    15    11    73%    88%    57%
3    Greyhaven United FC    [Greyhaven United FC](https://example.org/tr/clubs/greyhaven-united-fc-25)    15    10    67%    83%    56%
4    Thornmouth FC    [Thornmouth FC](https://example.org/tr/clubs/thornmouth-fc-32)    15    9    60%    38%    86%
5    Northvale United FC    [Northvale United FC](https://example.org/tr/clubs/northvale-united-fc-39)    15    9    60%    63%    57%
6    Larkspur Forest FC    [Larkspur Forest FC](https://example.org/tr/clubs/larkspur-forest-fc-46)    15    9    60%    63%    57%
7    AFC Saltcliffe    [AFC Saltcliffe](https://example.org/tr/clubs/afc-saltcliffe-53)    15    8    53%    50%    57%
8    Linden Villa FC    [Linden Villa FC](https://example.org/tr/clubs/linden-villa-fc-60)    15    8    53%    57%    50%
9    Amber Palace FC    [Amber Palace FC](https://example.org/tr/clubs/amber-palace-fc-67)    15    8    53%    38%    71%
10    Oakhollow United FC    [Oakhollow United FC](https://example.org/tr/clubs/oakhollow-united-fc-74)    15    8    53%    43%    63%
11    Northvale City FC    [Northvale City FC](https://example.org/tr/clubs/northvale-city-fc-81)    15    8    53%    50%    56%
12    Ravenport FC    [Ravenport FC](https://example.org/tr/clubs/ravenport-fc-88)    15    7    47%    50%    43%
13    Brackwell FC    [Brackwell FC](https://example.org/tr/clubs/brackwell-fc-95)    15    7    47%    71%    25%
14    Cindermoor City FC    [Cindermoor City FC](https://example.org/tr/clubs/cindermoor-city-fc-102)    15    7    47%    63%    29%
15    Eastermoor FC    [Eastermoor FC](https://example.org/tr/clubs/eastermoor-fc-109)    15    7    47%    63%    29%
16    Pellham FC    [Pellham FC](https://example.org/tr/clubs/pellham-fc-116)    14    5    36%    50%    17%
17    Marlow & Fenwick Athletic FC    [Marlow & Fenwick Athletic FC](https://example.org/tr/clubs/marlow-fenwick-athletic-fc-123)    15    5    33%    13%    57%
18    Wyrmdale City AFC    [Wyrmdale City AFC](https://example.org/tr/clubs/wyrmdale-city-afc-130)    15    5    33%    13%    57%
19    Tidewell Town FC    [Tidewell Town FC](https://example.org/tr/clubs/tidewell-town-fc-137)    15    4    27%    29%    25%
20    Dunmere Rovers FC    [Dunmere Rovers FC](https://example.org/tr/clubs/dunmere-rovers-fc-144)    14    3    21%    14%    29%`

export const SHOTS_PL = `Oyuncu    O    Şutlar    Goller    Ev Sahibi    Deplasman
1    [Wyrmdale City LogoWyrmdale City](https://example.org/clubs/wyrmdale-city-afc-11)    15    202    14    94    108
2    [Pellham LogoPellham](https://example.org/clubs/pellham-fc-18)    14    191    18    107    84
3    [Ravenport LogoRavenport](https://example.org/clubs/ravenport-fc-25)    15    183    22    113    70
4    [Eastermoor LogoEastermoor](https://example.org/clubs/eastermoor-fc-32)    15    182    22    97    85
5    [Cindermoor City LogoCindermoor City](https://example.org/clubs/cindermoor-city-fc-39)    15    181    19    85    96
6    [Quillford LogoQuillford](https://example.org/clubs/quillford-fc-46)    15    179    30    86    93
7    [AFC Saltcliffe LogoAFC Saltcliffe](https://example.org/clubs/afc-saltcliffe-53)    15    178    23    95    83
8    [Stonewick LogoStonewick](https://example.org/clubs/stonewick-afc-60)    15    170    21    90    80
9    [Larkspur Forest LogoLarkspur Forest](https://example.org/clubs/larkspur-forest-fc-67)    15    169    13    102    67
10    [Northvale United LogoNorthvale United](https://example.org/clubs/northvale-united-fc-74)    15    163    23    98    65
11    [Brackwell LogoBrackwell](https://example.org/clubs/brackwell-fc-81)    15    159    26    77    82
12    [Oakhollow United LogoOakhollow United](https://example.org/clubs/oakhollow-united-fc-88)    15    154    16    72    82
13    [Marlow & Fenwick Athletic LogoMarlow & Fenwick Athletic](https://example.org/clubs/marlow-fenwick-athletic-fc-95)    15    153    19    78    75
14    [Amber Palace LogoAmber Palace](https://example.org/clubs/amber-palace-fc-102)    15    148    26    89    59
15    [Dunmere Rovers LogoDunmere Rovers](https://example.org/clubs/dunmere-rovers-fc-109)    14    145    14    84    61
16    [Tidewell Town LogoTidewell Town](https://example.org/clubs/tidewell-town-fc-116)    15    142    7    82    60
17    [Northvale City LogoNorthvale City](https://example.org/clubs/northvale-city-fc-123)    15    140    24    73    67
18    [Greyhaven United LogoGreyhaven United](https://example.org/clubs/greyhaven-united-fc-130)    15    138    25    71    67
19    [Thornmouth LogoThornmouth](https://example.org/clubs/thornmouth-fc-137)    15    127    24    67    60
20    [Linden Villa LogoLinden Villa](https://example.org/clubs/linden-villa-fc-144)    15    124    23    64    60`

/** Listelerdeki 20 takımın maç verisindeki (CSV) yazımı */
export const PL_CSV_TEAMS = [
  'AFC Saltcliffe',
  'Amber Palace',
  'Brackwell',
  'Cindermoor City',
  'Dunmere Rovers',
  'Eastermoor',
  'Greyhaven United',
  'Larkspur Forest',
  'Linden Villa',
  'Marlow & Fenwick Athletic',
  'Northvale City',
  'Northvale United',
  'Oakhollow United',
  'Pellham',
  'Quillford',
  'Ravenport',
  'Stonewick',
  'Thornmouth',
  'Tidewell Town',
  'Wyrmdale City',
]

/**
 * İngilizce sayfa kopyasının biçimi (gol yememe, 6 satır): takım adı önce
 * düz metin + resim alt metni ("… Badge"), sonra bağlantı metni olarak geliyor.
 */
export const CLEAN_SHEET_PL_EN_REAL = `#         Team    MP    Clean Sheets    CS%    Home    Away
1    Dunmere Rovers FC Badge    [Dunmere Rovers FC](https://example.org/clubs/dunmere-rovers-fc-11)    14    8    57%    43%    71%
2    Ravenport FC Badge    [Ravenport FC](https://example.org/clubs/ravenport-fc-18)    15    8    53%    63%    43%
3    Marlow & Fenwick Athletic FC Badge    [Marlow & Fenwick Athletic FC](https://example.org/clubs/marlow-fenwick-athletic-fc-25)    15    6    40%    63%    14%
4    Thornmouth FC Badge    [Thornmouth FC](https://example.org/clubs/thornmouth-fc-109)    15    4    27%    50%    0%
5    AFC Saltcliffe Badge    [AFC Saltcliffe](https://example.org/clubs/afc-saltcliffe-116)    15    3    20%    13%    29%
6    Wyrmdale City AFC Badge    [Wyrmdale City AFC](https://example.org/clubs/wyrmdale-city-afc-144)    15    0    0%    0%    0%`

/**
 * Aynı sayfa biçiminde 20 satır: Türkçe örneğin (CLEAN_SHEET_PL) satırları İngilizce kopyanın biçimine çevrilir
 * (İngilizce başlık, "Ad Badge", /tr'siz bağlantı).
 */
export const CLEAN_SHEET_PL_EN_20 = [
  '#         Team    MP    Clean Sheets    CS%    Home    Away',
  ...CLEAN_SHEET_PL.split('\n')
    .slice(1)
    .map((l) => l.replace(/^(\d+) {4}(.+?) {4}\[/, '$1    $2 Badge    [').replace('example.org/tr/', 'example.org/')),
].join('\n')
