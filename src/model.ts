// 車中泊マップ データモデル（DB設計 v1.0 + 修正）
// 外部スポット情報（spots / spot_sources / spot_facilities）と
// 個人記録（my_spots / stay_logs / stay_photos）は別の層として扱う。
// 外部データの取り込み・更新で個人記録を上書き・削除してはならない。

export const CATEGORIES = [
  'RV_PARK',
  'ROADSIDE_STATION',
  'SA',
  'PA',
  'CAMPSITE',
  'PARKING',
  'CAR_STAY',
  'PUBLIC_PARK',
  'OTHER',
] as const
export type Category = (typeof CATEGORIES)[number]

export const CATEGORY_LABELS: Record<Category, string> = {
  RV_PARK: 'RVパーク',
  ROADSIDE_STATION: '道の駅',
  SA: 'SA',
  PA: 'PA',
  CAMPSITE: 'キャンプ場',
  PARKING: '一般駐車場',
  CAR_STAY: '車中泊専用施設',
  PUBLIC_PARK: '公園駐車場',
  OTHER: 'その他',
}

export const OVERNIGHT_STATUSES = ['ALLOWED', 'CONDITIONAL', 'REST_ONLY', 'PROHIBITED', 'UNKNOWN'] as const
export type OvernightStatus = (typeof OVERNIGHT_STATUSES)[number]

export const OVERNIGHT_LABELS: Record<OvernightStatus, string> = {
  ALLOWED: '車中泊可',
  CONDITIONAL: '条件付き可',
  REST_ONLY: '休憩・仮眠のみ',
  PROHIBITED: '車中泊禁止',
  UNKNOWN: '未確認',
}

export const SOURCE_TYPES = ['ROADTRIPS', 'FXTEC', 'OFFICIAL', 'ON_SITE', 'MANUAL'] as const
export type SourceType = (typeof SOURCE_TYPES)[number]

export const SOURCE_LABELS: Record<SourceType, string> = {
  ROADTRIPS: 'Roadtrips',
  FXTEC: '全国車中泊マップ',
  OFFICIAL: '公式・マップ管理者確認',
  ON_SITE: '現地確認',
  MANUAL: '手動登録',
}

export const FACILITY_TYPES = [
  'TOILET',
  'ONSEN',
  'SHOWER',
  'POWER',
  'WATER',
  'GARBAGE',
  'WIFI',
  'RESTAURANT',
  'SHOP',
  'LAUNDRY',
  'DOG_RUN',
  'EV_CHARGER',
  'NIGHT_LIGHT',
  'MOBILE_SIGNAL',
  'LARGE_VEHICLE',
] as const
export type FacilityType = (typeof FACILITY_TYPES)[number]

export const FACILITY_LABELS: Record<FacilityType, string> = {
  TOILET: 'トイレ',
  ONSEN: '温泉・風呂',
  SHOWER: 'シャワー',
  POWER: '外部電源',
  WATER: '給水',
  GARBAGE: 'ゴミ処理',
  WIFI: 'Wi-Fi',
  RESTAURANT: '飲食店',
  SHOP: '売店',
  LAUNDRY: 'ランドリー',
  DOG_RUN: 'ドッグラン',
  EV_CHARGER: 'EV充電器',
  NIGHT_LIGHT: '夜間照明',
  MOBILE_SIGNAL: '携帯電波',
  LARGE_VEHICLE: '大型車駐車場',
}

export const AVAILABILITIES = ['YES', 'NO', 'UNKNOWN'] as const
export type Availability = (typeof AVAILABILITIES)[number]
// 設備の有無は YES / NO / UNKNOWN の3状態。「情報がない」ことと「設備がない」ことを混同しない。

export interface Spot {
  spot_id: string
  name: string
  name_kana: string
  category: Category
  prefecture: string
  city: string
  address: string
  latitude: number
  longitude: number
  elevation_m: number | null
  overnight_status: OvernightStatus
  /** 車中泊可否の判定根拠（情報源種別） */
  overnight_status_source: SourceType | null
  /** 車中泊可否を確認した日時 */
  overnight_verified_at: string | null
  business_status: string
  price_min: number | null
  price_max: number | null
  /** 条件で変わる料金の内訳（例：トイレあり／なし、風呂・電源の追加料金） */
  price_notes: string
  parking_capacity: number | null
  check_in: string
  check_out: string
  reservation_required: boolean
  phone: string
  official_url: string
  mapcode: string
  last_verified_at: string | null
  created_at: string
  updated_at: string
  /** 論理削除（同期・復活防止用トムストーン） */
  deleted_at: string | null
}

/** 情報源サイトのレジストリ。OFFICIAL / ON_SITE / MANUAL はWebサイトではないため行を作らない。 */
export interface SourceSite {
  /** 情報源種別コードをそのまま主キーにする（例：ROADTRIPS） */
  site_id: string
  name: string
  top_url: string
  /** 地図ページなど代表ページが別にある場合のみ */
  map_url: string | null
  source_type: SourceType
  notes: string
  created_at: string
  updated_at: string
  deleted_at: string | null
}

export interface SpotSource {
  source_id: string
  spot_id: string
  source_type: SourceType
  external_id: string
  source_url: string
  source_name: string
  source_rating: number | null
  source_updated_at: string | null
  fetched_at: string | null
  verified_at: string | null
  attributes_json: string
  notes: string
}

export interface SpotFacility {
  facility_id: string
  spot_id: string
  facility_type: FacilityType
  availability: Availability
  available_24h: boolean | null
  fee: number | null
  source_id: string | null
  verified_at: string | null
  notes: string
}

export interface MySpot {
  spot_id: string
  is_candidate: boolean
  is_favorite: boolean
  is_excluded: boolean
  /** 1〜5。null は未設定 */
  priority: number | null
  personal_note: string
  created_at: string
  updated_at: string
  deleted_at: string | null
}

/** 宿泊済みかどうかは stay_logs の有無から導出する（my_spots にフラグは持たない） */

export interface StayScores {
  quietness_score: number | null
  flatness_score: number | null
  toilet_score: number | null
  safety_score: number | null
  /** 混雑スコアは「高いほど空いている」を表す（5=空いている、1=混雑） */
  congestion_score: number | null
  comfort_score: number | null
  convenience_score: number | null
}

export interface StayLog extends StayScores {
  stay_id: string
  spot_id: string
  trip_id: string | null
  arrival_at: string | null
  departure_at: string | null
  nights: number | null
  cost: number | null
  vehicle: string
  weather: string
  temperature_max: number | null
  temperature_min: number | null
  revisit: boolean | null
  notes: string
  created_at: string
  updated_at: string
  deleted_at: string | null
}

export interface StayPhoto {
  photo_id: string
  stay_id: string
  file_path: string
  photo_type: string
  captured_at: string | null
  caption: string
}

export interface NearbyPlace {
  nearby_id: string
  spot_id: string
  name: string
  category: string
  latitude: number | null
  longitude: number | null
  distance_m: number | null
  price: number | null
  business_hours: string
  source_url: string
  verified_at: string | null
}

export interface Trip {
  trip_id: string
  name: string
  start_date: string
  end_date: string
  vehicle: string
  total_distance_km: number | null
  notes: string
  created_at: string
  updated_at: string
  deleted_at: string | null
}

export interface TripSpot {
  trip_spot_id: string
  trip_id: string
  spot_id: string
  /** CANDIDATE=候補 / PLANNED=宿泊予定 */
  role: 'CANDIDATE' | 'PLANNED'
  planned_date: string | null
  sort_order: number
}

export const STORE_NAMES = [
  'spots',
  'spot_sources',
  'source_sites',
  'spot_facilities',
  'my_spots',
  'stay_logs',
  'stay_photos',
  'nearby_places',
  'trips',
  'trip_spots',
] as const
export type StoreName = (typeof STORE_NAMES)[number]

export interface AppData {
  spots: Spot[]
  spot_sources: SpotSource[]
  source_sites: SourceSite[]
  spot_facilities: SpotFacility[]
  my_spots: MySpot[]
  stay_logs: StayLog[]
  stay_photos: StayPhoto[]
  nearby_places: NearbyPlace[]
  trips: Trip[]
  trip_spots: TripSpot[]
}

export function emptyData(): AppData {
  return {
    spots: [],
    spot_sources: [],
    source_sites: [],
    spot_facilities: [],
    my_spots: [],
    stay_logs: [],
    stay_photos: [],
    nearby_places: [],
    trips: [],
    trip_spots: [],
  }
}

export function newId(): string {
  return crypto.randomUUID()
}

export function nowIso(): string {
  return new Date().toISOString()
}

// ---- 情報源サイトレジストリ（シード） ----

/** 主要情報源サイト2件。site_id は情報源種別コードと一致させる。 */
export function seedSourceSites(timestamp: string = nowIso()): SourceSite[] {
  return [
    {
      site_id: 'ROADTRIPS',
      name: 'Roadtrips（車中泊マップ）',
      top_url: 'https://roadtrips.jp/spot/',
      map_url: null,
      source_type: 'ROADTRIPS',
      notes:
        'スポット一覧と施設詳細ページが情報源。道の駅・SA・PAは仮眠・休憩施設であり宿泊目的の施設ではない旨が明記されているため、掲載だけで車中泊可否を ALLOWED にしない。',
      created_at: timestamp,
      updated_at: timestamp,
      deleted_at: null,
    },
    {
      site_id: 'FXTEC',
      name: '全国車中泊マップ（車中泊まとめWiki）',
      top_url: 'https://syachuhaku.fxtec.info/',
      map_url:
        'https://syachuhaku.fxtec.info/index.php?%E3%81%BF%E3%82%93%E3%81%AA%E3%81%A7%E3%81%A4%E3%81%8F%E3%82%8B%E3%80%80%E8%BB%8A%E4%B8%AD%E6%B3%8A%E3%83%9E%E3%83%83%E3%83%97',
      source_type: 'FXTEC',
      notes:
        '管理人個人のWikiで編集不可。スポット登録数9,402件（2026年2月時点）。古い投稿が混ざるため鮮度確認が必要。',
      created_at: timestamp,
      updated_at: timestamp,
      deleted_at: null,
    },
  ]
}

/**
 * source_sites が空の場合だけシードを返す冪等なヘルパー。
 * 既に1件でもあれば（論理削除済みも含む）入力をそのまま返し、二重登録しない。
 */
export function withSeededSourceSites(sites: SourceSite[], timestamp: string = nowIso()): SourceSite[] {
  if (sites.length > 0) return sites
  return seedSourceSites(timestamp)
}

// ---- 総合評価（動的算出。DBに固定保存しない） ----

/** 評価の重み。静粛性・平坦性・トイレを重視する暫定値（合計100%） */
export const SCORE_WEIGHTS: Record<keyof StayScores, number> = {
  quietness_score: 0.25,
  flatness_score: 0.2,
  toilet_score: 0.2,
  safety_score: 0.15,
  comfort_score: 0.1,
  congestion_score: 0.05,
  convenience_score: 0.05,
}

export const SCORE_LABELS: Record<keyof StayScores, string> = {
  quietness_score: '静粛性',
  flatness_score: '平坦性',
  toilet_score: 'トイレ',
  safety_score: '安心感',
  comfort_score: '睡眠・快適性',
  congestion_score: '混雑の少なさ',
  convenience_score: '周辺施設',
}

export const SCORE_KEYS = Object.keys(SCORE_WEIGHTS) as (keyof StayScores)[]

/**
 * 総合評価を 0〜100 で返す。未評価（null）の項目は重みから除外し、
 * 評価済み項目の重みで再正規化する。全項目 null の場合は null。
 */
export function overallScore(scores: StayScores): number | null {
  let weighted = 0
  let weightSum = 0
  for (const key of SCORE_KEYS) {
    const value = scores[key]
    if (value == null) continue
    weighted += value * SCORE_WEIGHTS[key]
    weightSum += SCORE_WEIGHTS[key]
  }
  if (weightSum === 0) return null
  const average1to5 = weighted / weightSum
  return Math.round((average1to5 / 5) * 100)
}

// ---- 鮮度警告 ----

/**
 * 最終確認（スポットの確認日、情報源の更新日・確認日のうち最新）から
 * 約1年以上経過していれば「N年以上未確認」を返す。経過が1年未満、または
 * 日付が一切なければ null（日付なしは別途「確認日なし」として扱う想定）。
 */
export function freshnessWarning(
  spot: Pick<Spot, 'last_verified_at' | 'overnight_verified_at'>,
  sources: Pick<SpotSource, 'source_updated_at' | 'verified_at'>[],
  now: Date = new Date(),
): string | null {
  const dates = [
    spot.last_verified_at,
    spot.overnight_verified_at,
    ...sources.flatMap((s) => [s.source_updated_at, s.verified_at]),
  ]
    .filter((d): d is string => !!d)
    .map((d) => new Date(d).getTime())
    .filter((t) => !Number.isNaN(t))
  if (dates.length === 0) return null
  const latest = Math.max(...dates)
  const years = Math.floor((now.getTime() - latest) / (365.25 * 24 * 60 * 60 * 1000))
  if (years >= 1) return `${years}年以上未確認`
  return null
}

// ---- 検索・絞り込み（設計書 v1.0 §01 / ロードマップ v0.3） ----

export interface SpotFilters {
  /** 施設名・読み・住所・市区町村への部分一致 */
  query?: string
  category?: Category | ''
  prefecture?: string
  /** 可否の完全一致フィルター */
  status?: OvernightStatus | ''
  /** true なら車中泊可（ALLOWED）のみ */
  allowedOnly?: boolean
  /** 料金上限（円）。price_min と比較する */
  priceMax?: number | null
  /** 最低標高（m） */
  minElevation?: number | null
  /** すべて YES でなければならない設備 */
  facilityTypes?: FacilityType[]
}

/**
 * スポット一覧に検索・絞り込みを適用する純粋関数。
 * - 料金上限: price_min が上限以下なら通す。料金不明（price_min が null）のスポットは
 *   黙って除外せず通し、表示側で「料金不明」と明示する。
 * - 最低標高: elevation_m が null のスポットは「標高が条件を満たす」とは言えないため通さない
 *   （最低標高が未指定・0 のときは全て通す）。
 * - 設備: 指定した設備がすべて YES のスポットのみ通す（UNKNOWN は「あり」ではない）。
 */
export function filterSpots(
  spots: Spot[],
  facilities: Pick<SpotFacility, 'spot_id' | 'facility_type' | 'availability'>[],
  filters: SpotFilters,
): Spot[] {
  const q = (filters.query ?? '').trim()
  return spots.filter((s) => {
    if (s.deleted_at) return false
    if (q && !`${s.name} ${s.name_kana} ${s.address} ${s.city}`.includes(q)) return false
    if (filters.category && s.category !== filters.category) return false
    if (filters.prefecture && s.prefecture !== filters.prefecture) return false
    if (filters.status && s.overnight_status !== filters.status) return false
    if (filters.allowedOnly && s.overnight_status !== 'ALLOWED') return false
    if (filters.priceMax != null && s.price_min != null && s.price_min > filters.priceMax) return false
    if (filters.minElevation != null && filters.minElevation > 0) {
      if (s.elevation_m == null || s.elevation_m < filters.minElevation) return false
    }
    for (const type of filters.facilityTypes ?? []) {
      const row = facilities.find((f) => f.spot_id === s.spot_id && f.facility_type === type)
      if (!row || row.availability !== 'YES') return false
    }
    return true
  })
}

/** 料金の表示文字列。min/max とも null なら「料金不明」。 */
export function priceLabel(spot: Pick<Spot, 'price_min' | 'price_max'>): string {
  if (spot.price_min == null && spot.price_max == null) return '料金不明'
  if (spot.price_min != null && spot.price_max != null) {
    return spot.price_min === spot.price_max ? `${spot.price_min}円` : `${spot.price_min}円〜${spot.price_max}円`
  }
  if (spot.price_min != null) return `${spot.price_min}円〜`
  return `〜${spot.price_max}円`
}

// ---- 現在地からの距離（端末内でのみ計算し、保存・送信しない） ----

export interface LatLng {
  latitude: number
  longitude: number
}

export interface SpotWithDistance {
  spot: Spot
  distance_m: number
}

/** 現在地に近い順に並べたコピーを返す（元配列は変更しない）。 */
export function sortSpotsByDistance(spots: Spot[], origin: LatLng): SpotWithDistance[] {
  return spots
    .map((spot) => ({
      spot,
      distance_m: haversineMeters(origin.latitude, origin.longitude, spot.latitude, spot.longitude),
    }))
    .sort((a, b) => a.distance_m - b.distance_m)
}

export function formatDistance(distance_m: number): string {
  if (distance_m < 1000) return `${Math.round(distance_m)}m`
  return `${(distance_m / 1000).toFixed(1)}km`
}

// ---- 地図ピン（可否を色と文字で区別する。色だけに依存しない） ----

export const PIN_STYLES: Record<OvernightStatus, { color: string; letter: string }> = {
  ALLOWED: { color: '#27865e', letter: '可' },
  CONDITIONAL: { color: '#b58b32', letter: '条' },
  REST_ONLY: { color: '#5b7a99', letter: '休' },
  PROHIBITED: { color: '#c0392b', letter: '禁' },
  UNKNOWN: { color: '#757575', letter: '未' },
}

export function pinStyle(status: OvernightStatus): { color: string; letter: string } {
  return PIN_STYLES[status]
}

/** Google マップの経路案内URL（外部ナビ） */
export function googleMapsDirectionsUrl(spot: Pick<Spot, 'latitude' | 'longitude'>): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${spot.latitude},${spot.longitude}`
}

// ---- 重複判定（純粋関数） ----

export type DuplicateVerdict =
  | 'same-source' // 同一サイト・同一外部ID → 同一スポット（既存を更新）
  | 'exact-match' // 名称・住所・区分が一致 → 重複候補
  | 'needs-confirmation' // 座標100m以内＋名称類似 → 手動確認（自動統合しない）
  | 'separate-site' // 同一敷地の道の駅と併設RVパーク等 → 原則別スポット
  | 'none'

export interface DuplicateCandidateInput {
  name: string
  address: string
  category: Category
  latitude: number
  longitude: number
  source_type?: SourceType | null
  external_id?: string | null
}

export interface DuplicateExistingInput extends DuplicateCandidateInput {
  sources?: { source_type: SourceType; external_id: string }[]
}

export function normalizeText(text: string): string {
  return text
    .replace(/[Ａ-Ｚａ-ｚ０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/[○〇]/g, ' ')
    .replace(/[\s　・,、\-ー―]/g, '')
    .toLowerCase()
}

export function haversineMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const r = 6371000
  const toRad = (d: number) => (d * Math.PI) / 180
  const dLat = toRad(lat2 - lat1)
  const dLon = toRad(lon2 - lon1)
  const a =
    Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2
  return 2 * r * Math.asin(Math.sqrt(a))
}

function nameSimilar(a: string, b: string): boolean {
  const na = normalizeText(a)
  const nb = normalizeText(b)
  if (!na || !nb) return false
  if (na === nb || na.includes(nb) || nb.includes(na)) return true
  const bigrams = (s: string) => {
    const set = new Set<string>()
    for (let i = 0; i < s.length - 1; i++) set.add(s.slice(i, i + 2))
    return set
  }
  const sa = bigrams(na)
  const sb = bigrams(nb)
  if (sa.size === 0 || sb.size === 0) return false
  let common = 0
  for (const g of sa) if (sb.has(g)) common++
  return common / Math.max(sa.size, sb.size) >= 0.5
}

/**
 * 既存スポットと新規候補の重複を判定する。
 * 自動統合はしない。呼び出し側は判定結果に応じて更新／確認／別登録を選ぶ。
 */
export function classifyDuplicate(
  existing: DuplicateExistingInput,
  candidate: DuplicateCandidateInput,
): DuplicateVerdict {
  // 同一サイト・同一外部ID
  if (candidate.source_type && candidate.external_id) {
    const sources = existing.sources ?? []
    if (sources.some((s) => s.source_type === candidate.source_type && s.external_id === candidate.external_id)) {
      return 'same-source'
    }
    if (existing.source_type && existing.external_id === candidate.external_id && existing.source_type === candidate.source_type) {
      return 'same-source'
    }
  }

  const distance = haversineMeters(existing.latitude, existing.longitude, candidate.latitude, candidate.longitude)

  // 同一敷地の道の駅と併設RVパークは利用条件が異なるため別スポット
  const sitePair = new Set([existing.category, candidate.category])
  if (
    existing.category !== candidate.category &&
    sitePair.has('ROADSIDE_STATION') &&
    sitePair.has('RV_PARK') &&
    distance <= 300
  ) {
    return 'separate-site'
  }

  // 名称・住所・施設区分が一致
  if (
    existing.category === candidate.category &&
    normalizeText(existing.name) === normalizeText(candidate.name) &&
    normalizeText(existing.address) === normalizeText(candidate.address) &&
    normalizeText(candidate.address) !== ''
  ) {
    return 'exact-match'
  }

  // 座標100m以内＋名称類似 → 手動確認
  if (distance <= 100 && nameSimilar(existing.name, candidate.name)) {
    return 'needs-confirmation'
  }

  return 'none'
}

// ---- バックアップ検証（全件検証してから書く。1件でも不正なら全体を拒否） ----

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const isStr = (v: unknown): v is string => typeof v === 'string'
const isNumOrNull = (v: unknown): v is number | null => v === null || (typeof v === 'number' && Number.isFinite(v))
const isBool = (v: unknown): v is boolean => typeof v === 'boolean'

function requireFields(row: Record<string, unknown>, fields: string[], store: string, index: number): void {
  for (const f of fields) {
    if (!(f in row)) throw new Error(`${store}[${index}] に必須項目 ${f} がありません`)
  }
}

/** バックアップJSONを検証し、AppData として返す。不正があれば Error を投げ、呼び出し側は何も書き込まない。 */
export function validateBackup(raw: unknown): AppData {
  if (!isRecord(raw)) throw new Error('バックアップの形式が不正です（オブジェクトではありません）')
  if (raw.app !== 'shachuhaku-map') throw new Error('車中泊マップのバックアップではありません')
  if (!isRecord(raw.data)) throw new Error('data がありません')
  const data = emptyData()
  for (const store of STORE_NAMES) {
    const rows = (raw.data as Record<string, unknown>)[store]
    // source_sites は後から追加したストアのため、旧バックアップに無ければ空として扱う
    if (rows === undefined && store === 'source_sites') {
      data.source_sites = []
      continue
    }
    if (!Array.isArray(rows)) throw new Error(`${store} が配列ではありません`)
    rows.forEach((row, i) => {
      if (!isRecord(row)) throw new Error(`${store}[${i}] がオブジェクトではありません`)
    })
    ;(data as unknown as Record<string, unknown>)[store] = rows
  }
  data.spots.forEach((s, i) => {
    requireFields(s as unknown as Record<string, unknown>, ['spot_id', 'name', 'category', 'latitude', 'longitude'], 'spots', i)
    if (!isStr(s.name) || !(CATEGORIES as readonly string[]).includes(s.category)) throw new Error(`spots[${i}] の名称または区分が不正です`)
    if (typeof s.latitude !== 'number' || typeof s.longitude !== 'number') throw new Error(`spots[${i}] の座標が不正です`)
    if (!(OVERNIGHT_STATUSES as readonly string[]).includes(s.overnight_status)) throw new Error(`spots[${i}] の車中泊可否が不正です`)
  })
  data.spot_sources.forEach((s, i) => {
    requireFields(s as unknown as Record<string, unknown>, ['source_id', 'spot_id', 'source_type', 'external_id'], 'spot_sources', i)
    if (!(SOURCE_TYPES as readonly string[]).includes(s.source_type)) throw new Error(`spot_sources[${i}] の情報源区分が不正です`)
  })
  // 情報源の (source_type, external_id) 一意制約をバックアップ側でも検証する
  const sourceKeys = new Set<string>()
  for (const s of data.spot_sources) {
    if (!s.external_id) continue
    const key = `${s.source_type}:${s.external_id}`
    if (sourceKeys.has(key)) throw new Error(`spot_sources に重複した外部IDがあります: ${key}`)
    sourceKeys.add(key)
  }
  data.source_sites.forEach((s, i) => {
    requireFields(s as unknown as Record<string, unknown>, ['site_id', 'name', 'top_url', 'source_type'], 'source_sites', i)
    if (!isStr(s.site_id) || s.site_id === '') throw new Error(`source_sites[${i}] のサイトIDが不正です`)
    if (!isStr(s.name) || s.name === '') throw new Error(`source_sites[${i}] の名称が不正です`)
    if (!(SOURCE_TYPES as readonly string[]).includes(s.source_type)) throw new Error(`source_sites[${i}] の情報源区分が不正です`)
    if (!isStr(s.top_url)) throw new Error(`source_sites[${i}] のURLが不正です`)
    if ('map_url' in s && s.map_url !== null && !isStr(s.map_url)) throw new Error(`source_sites[${i}] の地図URLが不正です`)
  })
  const siteIds = new Set<string>()
  for (const s of data.source_sites) {
    if (siteIds.has(s.site_id)) throw new Error(`source_sites に重複したサイトIDがあります: ${s.site_id}`)
    siteIds.add(s.site_id)
  }
  data.spot_facilities.forEach((f, i) => {
    requireFields(f as unknown as Record<string, unknown>, ['facility_id', 'spot_id', 'facility_type', 'availability'], 'spot_facilities', i)
    if (!(FACILITY_TYPES as readonly string[]).includes(f.facility_type)) throw new Error(`spot_facilities[${i}] の設備種別が不正です`)
    if (!(AVAILABILITIES as readonly string[]).includes(f.availability)) throw new Error(`spot_facilities[${i}] の有無が不正です`)
  })
  data.my_spots.forEach((m, i) => {
    requireFields(m as unknown as Record<string, unknown>, ['spot_id', 'is_candidate', 'is_favorite', 'is_excluded'], 'my_spots', i)
    if (!isBool(m.is_candidate) || !isBool(m.is_favorite) || !isBool(m.is_excluded)) throw new Error(`my_spots[${i}] のフラグが不正です`)
  })
  data.stay_logs.forEach((l, i) => {
    requireFields(l as unknown as Record<string, unknown>, ['stay_id', 'spot_id'], 'stay_logs', i)
    for (const key of SCORE_KEYS) {
      const v = l[key]
      if (v !== null && (typeof v !== 'number' || v < 1 || v > 5)) throw new Error(`stay_logs[${i}] の評価 ${key} が不正です`)
    }
    if (!isNumOrNull(l.cost)) throw new Error(`stay_logs[${i}] の費用が不正です`)
  })
  data.trips.forEach((t, i) => {
    requireFields(t as unknown as Record<string, unknown>, ['trip_id', 'name', 'start_date', 'end_date'], 'trips', i)
    if (!isStr(t.name)) throw new Error(`trips[${i}] の名称が不正です`)
  })
  return data
}

export function makeBackup(data: AppData): string {
  return JSON.stringify({ app: 'shachuhaku-map', version: 1, exported_at: nowIso(), data }, null, 2)
}
