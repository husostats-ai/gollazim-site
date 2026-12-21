import type { LeagueSummary } from '../statLines/leagueSummary'
import type { AiProvider } from '../../config/ai'
import type { StoryTexts } from '../../config/storyTexts'
import type { CategoryId } from '../../config/categories'
import type {
  AiPromptBatch,
  AiShare,
  AiVerdict,
  BackupFile,
  Highlight,
  LeagueTable,
  LeagueTableSnapshot,
  Match,
  MatchNote,
  MatchResult,
  Pick,
  SharedPick,
  StorySelection,
  StreakStep,
  TeamAlias,
  Thresholds,
  Upload,
} from '../../types'
import type { MemberMeta, MemberRecord, MemberSnapshot, PublicationRecord } from '../memberAdmin/types'
import type { TeamList } from '../teamLists/types'
import type { Membership } from '../membership/membership'

// Uygulamanın geri kalanı sadece bu arayüzleri bilir. Supabase'e geçiş:
// bu arayüzleri uygulayan yeni dosyalar yazıp index.ts'te değiştirmek.

export interface UploadsRepo {
  list(): Promise<Upload[]>
  add(upload: Upload): Promise<void>
  /** Yüklemeyi ve ona bağlı maç, skor, öneri, yapay zekâ kararlarını ve maç notlarını siler */
  remove(id: string): Promise<void>
}

export interface MatchesRepo {
  /** Verisi olan günler, yeniden eskiye */
  listDates(): Promise<string[]>
  listByDate(date: string): Promise<Match[]>
  /** Widget uyarısı dondurulmuş maçlar (uyariAtFreeze alanı olanlar) */
  listUyariFrozen(): Promise<Match[]>
  get(id: string): Promise<Match | undefined>
  /** Verilen kimliklerden kayıtlı olan maçlar */
  getMany(ids: string[]): Promise<Match[]>
  countByUpload(uploadId: string): Promise<number>
  /** Lig adı -> o ligde CSV'de geçen takım adları (alfabetik) */
  listTeamsByLeague(): Promise<Record<string, string[]>>
  upsertMany(matches: Match[]): Promise<void>
  update(id: string, patch: Partial<Omit<Match, 'id'>>): Promise<void>
  /** Maçı, skorunu, önerilerini, yapay zekâ kararlarını ve notunu siler */
  remove(id: string): Promise<void>
}

export interface ResultsRepo {
  listAll(): Promise<MatchResult[]>
  get(matchId: string): Promise<MatchResult | undefined>
  listByMatchIds(matchIds: string[]): Promise<MatchResult[]>
  save(result: MatchResult): Promise<void>
  remove(matchId: string): Promise<void>
}

export interface PicksRepo {
  listAll(): Promise<Pick[]>
  listByDate(date: string): Promise<Pick[]>
  listByMatch(matchId: string): Promise<Pick[]>
  /** Maçın dondurulmuş önerilerini verilen listeyle değiştirir */
  replaceForMatch(matchId: string, picks: Pick[]): Promise<void>
}

export interface AiRepo {
  listVerdicts(): Promise<AiVerdict[]>
  listVerdictsByDate(date: string): Promise<AiVerdict[]>
  /** Aynı maç + sağlayıcı için kayıt varsa üzerine yazar */
  saveVerdicts(verdicts: AiVerdict[]): Promise<void>
  removeVerdict(id: string): Promise<void>
  getPromptBatch(date: string, provider: AiProvider): Promise<AiPromptBatch | undefined>
  savePromptBatch(batch: AiPromptBatch): Promise<void>
}

export interface StorySelectionsRepo {
  listAll(): Promise<StorySelection[]>
  listByDate(date: string): Promise<StorySelection[]>
  /** Gün + kategorinin seçimini verilen listeyle değiştirir; boş liste kaydı siler */
  set(date: string, categoryId: CategoryId, matchIds: string[]): Promise<void>
}

export interface LeagueRepo {
  listTables(): Promise<LeagueTable[]>
  /**
   * Ligin tablosunu kaydeder; aynı lig için eski tablo varsa üzerine yazar. Yapıştırma ayrıca
   * geçmişe eklenir (içerik son görüntüyle aynıysa yeni kayıt açılmaz).
   */
  saveTable(table: LeagueTable): Promise<void>
  /**
   * API takım verisi: görüntüleri olduğu gibi geçmişe yazar (kimlik lig + veri anı; aynı dosya yeniden
   * gelirse üzerine yazılır). Güncel tablo yalnızca ligin kayıtlı tablosundan yeni ise değişir.
   */
  saveApiTables(tables: LeagueTable[], snapshots: LeagueTableSnapshot[]): Promise<void>
  /** Tüm liglerin yapıştırma geçmişi */
  listSnapshots(): Promise<LeagueTableSnapshot[]>
  listAliases(): Promise<TeamAlias[]>
  saveAliases(aliases: TeamAlias[]): Promise<void>
  removeAlias(id: string): Promise<void>
}

export interface SharedRepo {
  /** Çıkarılmış kayıtlar dahil */
  listAll(): Promise<SharedPick[]>
  listByDate(date: string): Promise<SharedPick[]>
  addMany(records: SharedPick[]): Promise<void>
  /** Kaydı silmez; çıkarıldı olarak işaretler */
  markRemoved(id: string, removedAt: string): Promise<void>
}

export interface HighlightsRepo {
  listByDate(date: string): Promise<Highlight[]>
  put(record: Highlight): Promise<void>
  /** Kaydı siler (kilitlenmeden önce kaldırılan seçim silinmiş sayılır) */
  remove(id: string): Promise<void>
  /** Verilen seçimleri yayınlandı olarak işaretler; daha önce yayınlanmış olanın ilk yayın anı korunur */
  markPublished(ids: string[], publishedAt: string): Promise<void>
}

/** "AI öneri güveni" satırı üyeye giden maçların kaydı. Yalnızca kayıttır; silme işlemi yoktur. */
export interface AiSharesRepo {
  listAll(): Promise<AiShare[]>
  listByDate(date: string): Promise<AiShare[]>
  /** Verilen kimliklerden kayıtlı olanlar */
  getMany(ids: string[]): Promise<AiShare[]>
  putMany(records: AiShare[]): Promise<void>
}

/** "Seri takibi" adımları. Seriler tutulmaz; adımlardan türetilir. */
export interface StreakRepo {
  /** Tüm adımlar, sırayla */
  listAll(): Promise<StreakStep[]>
  putMany(records: StreakStep[]): Promise<void>
  /** Kaydı siler (kilitlenmeden önce geri alınan adım silinmiş sayılır) */
  remove(id: string): Promise<void>
  /** Verilen adımları yayınlandı olarak işaretler; ilk yayın anları korunur */
  markPublished(ids: string[], publishedAt: string): Promise<void>
  /** Maçın günü ya da saati düzenlenince adımın görünümünü günceller */
  syncSchedule(matchId: string, schedule: { date: string; time?: string | null }): Promise<void>
}

/** Maç kartlarındaki özel notlar: maç başına bir kayıt */
/**
 * Takım listeleri (yalnızca admin). Her yapıştırma ayrı kayıttır; yeni yapıştırma eskisini silmez
 * (dondurmada maçtan önceki son liste gerekir). Takma adlar lig tablosununkilerden ayrıdır.
 */
export interface TeamListsRepo {
  list(): Promise<TeamList[]>
  save(list: TeamList): Promise<void>
  listAliases(): Promise<TeamAlias[]>
  saveAliases(aliases: TeamAlias[]): Promise<void>
  removeAlias(id: string): Promise<void>
}

export interface MatchNotesRepo {
  /** Verilen maçlardan notu olanlar */
  listByMatchIds(matchIds: string[]): Promise<MatchNote[]>
  get(matchId: string): Promise<MatchNote | undefined>
  put(note: MatchNote): Promise<void>
  remove(matchId: string): Promise<void>
}

export interface SettingsRepo {
  getThresholds(): Promise<Thresholds>
  setThresholds(thresholds: Thresholds): Promise<void>
  /** Günlük görselin alt metinleri; kayıt yoksa varsayılanlar */
  getStoryTexts(): Promise<StoryTexts>
  setStoryTexts(texts: StoryTexts): Promise<void>
  /** Piyasa çelişkisi sınırı (puan); kayıt yoksa varsayılan */
  getMarketConflictLimit(): Promise<number>
  setMarketConflictLimit(limit: number): Promise<void>
  /** Bu tarayıcıda son JSON yedeğinin alındığı an (ISO); hiç alınmadıysa null. Yedek dosyasına girmez. */
  /** Lig tablosu kaynağının API'ye geçtiği an (ISO); hiç API takım verisi yüklenmediyse null */
  getTableApiSince(): Promise<string | null>
  setTableApiSince(at: string): Promise<void>
  /** ÖNE ÇIKAN VERİLER için yüklenen lig özeti; yüklenmediyse null (yedeğe girer) */
  getLeagueSummary(): Promise<LeagueSummary | null>
  setLeagueSummary(summary: LeagueSummary): Promise<void>
  getLastBackupAt(): Promise<string | null>
  setLastBackupAt(at: string): Promise<void>
}

export interface BackupRepo {
  exportAll(): Promise<BackupFile>
  /** Mevcut tüm veriyi yedekteki veriyle değiştirir */
  importAll(backup: BackupFile): Promise<void>
}

/**
 * Üye sayfasının admin kayıtları. Normal yedeğe (BackupRepo) girmez ve normal yedeğin
 * geri yüklenmesinden etkilenmez; kendi şifreli yedeği vardır.
 */
export interface MemberAdminRepo {
  listMembers(): Promise<MemberRecord[]>
  /** Kayıtları ekler; aynı kullanıcı adı varsa üzerine yazar */
  putMembers(records: MemberRecord[]): Promise<void>
  /** Kayıt yoksa varsayılanlar */
  getMeta(): Promise<MemberMeta>
  patchMeta(patch: Partial<MemberMeta>): Promise<void>
  /** Yeniden eskiye */
  listPublications(): Promise<PublicationRecord[]>
  addPublication(record: PublicationRecord): Promise<void>
  /** Üye anahtar yedeğinden: üye kayıtlarının tamamını yedektekiyle değiştirir */
  restore(snapshot: MemberSnapshot, restoredAt: string): Promise<void>
}

/** Üyelik süresi takibi (yalnızca admin). Normal yedeğe girer; üye anahtarlarından ayrıdır. */
export interface MembershipsRepo {
  listAll(): Promise<Membership[]>
  /** Aynı kullanıcı adı varsa üzerine yazar */
  put(record: Membership): Promise<void>
}
