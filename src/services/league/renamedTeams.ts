// Lig tablosunun kaynağı değişince tablodaki adı değişen takımlar. Kullanıcının daha önce seçtiği eşleştirme (takma
// ad kaydı) eski tablo adını gösterir; yeni tabloda o ad yoktur ve satır boş kalırdı.
// YALNIZCA açık ad çiftleri: lig → eski tablo adı → bugünkü tablo adı. Benzerlik ya da ek atma YOK; listede olmayan
// ad eskisi gibi eşleşmez. Kayıtlı takma adlar değiştirilmez: eski görüntüler eski adla eşleşmeyi sürdürür.
export const RENAMED_TABLE_TEAMS: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  'England · Championship': {
    'Queens Park Rangers FC': 'Queens Park Rangers',
    'West Ham United FC': 'West Ham United',
  },
  'England · National League': {
    'Boreham Wood FC': 'Boreham Wood',
    'Sutton United FC': 'Sutton United',
  },
  'Scotland · Premiership': {
    'Heart of Midlothian FC': 'Hearts',
    'Saint Johnstone FC': 'St. Johnstone',
    'Saint Mirren FC': 'St. Mirren',
  },
}

/** Eski tablo adının bugünkü karşılığı; açık listede yoksa undefined */
export const renamedTableTeam = (league: string, tableTeam: string): string | undefined => {
  const names = Object.hasOwn(RENAMED_TABLE_TEAMS, league) ? RENAMED_TABLE_TEAMS[league] : undefined
  return names && Object.hasOwn(names, tableTeam) ? names[tableTeam] : undefined
}
