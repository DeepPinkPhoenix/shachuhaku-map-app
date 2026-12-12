// 車中泊マップ データモデル（DB設計 v1.0 + 修正）
// 外部スポット情報（spots / spot_sources / spot_facilities）と
// 個人記録（my_spots / stay_logs / stay_photos）は別の層として扱う。
// 外部データの取り込み・更新で個人記録を上書き・削除してはならない。

export const CATEGORIES = [
  'RV_PARK',
  'ROADSIDE_STATION',
  'SA',
  'CAMPSITE',
  'PARKING',
  'CAR_STAY',
  'PUBLIC_PARK',
  'NET_CAFE',
  'OTHER',
] as const
export type Category = (typeof CATEGORIES)[number]

export const CATEGORY_LABELS: Record<Category, string> = {
  RV_PARK: 'RVパーク',
  ROADSIDE_STATION: '道の駅',
  SA: 'SA・PA',
  CAMPSITE: 'キャンプ場',
  PARKING: '一般駐車場',
  CAR_STAY: '車中泊専用施設',
  PUBLIC_PARK: '公園駐車場',
  NET_CAFE: 'ネットカフェ',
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

export const OVERNIGHT_DEFINITIONS: Record<OvernightStatus, string> = {
  ALLOWED: '公式情報で車中泊が認められている場所（RVパーク、車中泊専用区画など）。',
  CONDITIONAL: '条件付きで泊まれる場所。予約や登録が必要な場合と、最近の現地報告で「車中泊可能」とされた候補を含みます。後者は公式の許可ではありません。',
  REST_ONLY: '休憩・仮眠のみ。宿泊目的の利用は認められていません。',
  PROHIBITED: '公式情報で車中泊が禁止されている場所。',
  UNKNOWN: '可否が未確認。掲載されているだけでは泊まれるとは限りません。',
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
  // 日本RV協会（JRVA）の認定施設であること（設計書 §55）。設備ではないが、
  // 有無・出典・確認日を設備レコードと同じ形で保持し、絞り込みにも使う。
  'JRVA',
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
  JRVA: '日本RV協会認定',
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
  /** 「今夜の宿」に指定した日（YYYY-MM-DD、端末ローカル）。当日のみ有効（設計書 §16） */
  tonight_date: string | null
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
  sources: Pick<SpotSource, 'source_updated_at' | 'verified_at' | 'source_name'>[],
  now: Date = new Date(),
): string | null {
  const dates = [
    spot.last_verified_at,
    spot.overnight_verified_at,
    // 住所補完の出典（国土地理院）はスポット情報の鮮度には含めない（設計書 §60）
    ...sources
      .filter((s) => !s.source_name.includes('国土地理院'))
      .flatMap((s) => [s.source_updated_at, s.verified_at]),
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

/**
 * FXTEC出典の更新日が2022年より前で、それより新しい出典情報がない場合に
 * true（設計書 §60）。住所補完の出典（国土地理院）は判定に含めない。
 */
export function isStaleFxtecInfo(
  sources: Pick<SpotSource, 'source_type' | 'source_updated_at' | 'verified_at' | 'source_name'>[],
): boolean {
  const relevant = sources.filter((s) => !s.source_name.includes('国土地理院'))
  const hasOldFxtec = relevant.some(
    (s) => s.source_type === 'FXTEC' && s.source_updated_at && s.source_updated_at < '2022-01-01',
  )
  if (!hasOldFxtec) return false
  const dates = relevant.flatMap((s) => [s.source_updated_at, s.verified_at]).filter(Boolean) as string[]
  return dates.every((d) => d < '2022-01-01')
}

// ---- 登録・編集の検証（設計書 §10） ----

/** フォームで入力する出典1件分（保存時に SpotSource 行へ変換する） */
export interface SourceEntryInput {
  source_type: SourceType
  source_url: string
  external_id: string
  source_updated_at: string
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const isValidDate = (v: string) => DATE_RE.test(v) && !Number.isNaN(new Date(v).getTime())

/**
 * スポット保存前の検証。問題があれば理由を返し、なければ null。
 * 可否が未確認以外では、根拠（overnight_status_source）と可否確認日を必須とする。
 */
export function validateSpotEntry(
  spot: Pick<Spot, 'name' | 'latitude' | 'longitude' | 'official_url' | 'overnight_status' | 'overnight_status_source' | 'overnight_verified_at' | 'last_verified_at'>,
  source?: SourceEntryInput,
): string | null {
  if (!spot.name.trim()) return '施設名称を入力してください'
  if (!Number.isFinite(spot.latitude) || !Number.isFinite(spot.longitude) || (spot.latitude === 0 && spot.longitude === 0)
    || spot.latitude < -90 || spot.latitude > 90 || spot.longitude < -180 || spot.longitude > 180) {
    return '緯度・経度を正しく入力してください'
  }
  if (spot.official_url.trim() && !url(spot.official_url.trim())) return '公式URLの形式が正しくありません'
  if (spot.overnight_status !== 'UNKNOWN') {
    if (!spot.overnight_status_source) return '車中泊可否の根拠（情報源種別）を選択してください'
    if (!spot.overnight_verified_at) return '車中泊可否の確認日を入力してください'
  }
  if (spot.overnight_verified_at && !isValidDate(spot.overnight_verified_at)) return '可否確認日の形式が正しくありません'
  if (spot.last_verified_at && !isValidDate(spot.last_verified_at)) return '最終確認日の形式が正しくありません'
  if (source) {
    if (source.source_url.trim() && !url(source.source_url.trim())) return '出典URLの形式が正しくありません'
    if (source.source_updated_at && !isValidDate(source.source_updated_at)) return '情報源の更新日の形式が正しくありません'
  }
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

/** カタカナをひらがなに寄せる（かな検索の正規化、設計書§64） */
export function toHiragana(text: string): string {
  return text.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60))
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
  const q = toHiragana((filters.query ?? '').trim())
  const facilityYes = new Map<string, Set<FacilityType>>()
  if (filters.facilityTypes?.length) {
    for (const f of facilities) {
      if (f.availability !== 'YES') continue
      const set = facilityYes.get(f.spot_id) ?? new Set<FacilityType>()
      set.add(f.facility_type)
      facilityYes.set(f.spot_id, set)
    }
  }
  return spots.filter((s) => {
    if (s.deleted_at) return false
    if (q && !toHiragana(`${s.name} ${s.name_kana} ${s.address} ${s.city}`).includes(q)) return false
    if (filters.category && s.category !== filters.category) return false
    if (filters.prefecture && s.prefecture !== filters.prefecture) return false
    if (filters.status && s.overnight_status !== filters.status) return false
    // §71 「車中泊可・条件付き可のみ」: ALLOWED と CONDITIONAL を通す
    if (filters.allowedOnly && s.overnight_status !== 'ALLOWED' && s.overnight_status !== 'CONDITIONAL') return false
    if (filters.priceMax != null && s.price_min != null && s.price_min > filters.priceMax) return false
    if (filters.minElevation != null && filters.minElevation > 0) {
      if (s.elevation_m == null || s.elevation_m < filters.minElevation) return false
    }
    for (const type of filters.facilityTypes ?? []) {
      if (!facilityYes.get(s.spot_id)?.has(type)) return false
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
export const LIST_PAGE_SIZE = 100

/** 一覧の表示件数制限（設計書 §23）。先頭から limit 件までを返す。 */
export function pageSpots(spots: Spot[], limit: number): Spot[] {
  return spots.slice(0, Math.max(0, limit))
}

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

// ---- 地図ピン（色＝車中泊可否、文字＝スポットの種別。設計書 §29） ----

export const CATEGORY_LETTERS: Record<Category, string> = {
  RV_PARK: 'RV',
  ROADSIDE_STATION: '駅',
  SA: 'S',
  CAMPSITE: '営',
  PARKING: '駐',
  CAR_STAY: '専',
  PUBLIC_PARK: '公',
  NET_CAFE: '快',
  OTHER: '他',
}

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

/** ローソンスポットは看板風ピンにする（設計書 §15） */
export function isLawsonSpot(spot: Pick<Spot, 'name'>): boolean {
  return spot.name.includes('ローソン')
}

/** 快活CLUBスポットはロゴピンにする（設計書 §34） */
export function isKaikatsuSpot(spot: Pick<Spot, 'name'>): boolean {
  return spot.name.includes('快活CLUB')
}

/** 端末ローカルの日付を YYYY-MM-DD で返す */
export function localDateString(d: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/** 今日が「今夜の宿」になっているスポットID。当日以外は無効（設計書 §16） */
export function tonightSpotId(mySpots: MySpot[], today: string): string | null {
  const row = mySpots.find((m) => !m.deleted_at && m.tonight_date === today)
  return row ? row.spot_id : null
}

/**
 * 「今夜の宿」の指定を適用した my_spots のコピーを返す。同時に1件だけとし、
 * spotId が null のときは全件解除する。対象スポットの行がなければ作る。
 */
export function applyTonight(mySpots: MySpot[], spotId: string | null, today: string, now: string): MySpot[] {
  const rows = mySpots.map((m) => (m.tonight_date !== null && m.spot_id !== spotId ? { ...m, tonight_date: null, updated_at: now } : m))
  if (spotId === null) return rows
  const idx = rows.findIndex((m) => m.spot_id === spotId)
  if (idx >= 0) {
    rows[idx] = { ...rows[idx], tonight_date: today, updated_at: now }
    return rows
  }
  return [
    ...rows,
    {
      spot_id: spotId, is_candidate: false, is_favorite: false, is_excluded: false, priority: null,
      personal_note: '', tonight_date: today, created_at: now, updated_at: now, deleted_at: null,
    },
  ]
}

/** Google マップの経路案内URL（外部ナビ） */
export function googleMapsDirectionsUrl(spot: Pick<Spot, 'latitude' | 'longitude'>): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${spot.latitude},${spot.longitude}`
}

/** スポットのGoogleマップ表示URL。名称と所在地で検索し、場所ページ（写真・口コミ）を開く */
export function googleMapsPlaceUrl(spot: Pick<Spot, 'name' | 'prefecture' | 'city' | 'latitude' | 'longitude'>): string {
  const query = [spot.name, spot.prefecture, spot.city].filter(Boolean).join(' ')
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query || `${spot.latitude},${spot.longitude}`)}`
}

/** 詳細画面の外部リンクボタンの表示（設計書 §53）。情報源サイトは公式と誤認させない。 */
export function officialUrlLabel(url: string): string {
  let host = ''
  try { host = new URL(url).hostname } catch { return '公式サイト' }
  if (host === 'rv-park.jp' || host.endsWith('.rv-park.jp')) return '予約ページ'
  if (host === 'fxtec.info' || host.endsWith('.fxtec.info')) return '情報源ページ'
  if (host === 'roadtrips.jp' || host.endsWith('.roadtrips.jp')) return '情報源ページ'
  return '公式サイト'
}

/**
 * 休止・閉業の判定（設計書 §44・§65）。名称の【休止】【閉業】等と、
 * 営業状況の冒頭の休止・閉業だけを対象とし、「キャンプ場は休止中」
 * 「夜間閉鎖」のような部分的な休止・閉鎖は含めない。
 */
export function isClosedSpot(spot: Pick<Spot, 'name' | 'business_status'>): boolean {
  return /休止|閉業|閉鎖|営業終了/.test(spot.name)
    || /^(休止|閉業|閉鎖|営業終了)/.test(spot.business_status.trim())
}

/** 車中泊禁止・不可のメモがあるか（設計書 §65）。断定ではなくメモの存在を示す。 */
export function hasProhibitionMemo(spot: Pick<Spot, 'business_status' | 'price_notes'>): boolean {
  return /車中泊禁止・不可の記述|車中泊が難しい・禁止の記述/.test(spot.business_status + spot.price_notes)
}

/**
 * 区分を名称に寄せる判定（設計書 §55）。
 * - 名称に「RVパーク」を含めばRVパーク区分（道の駅併設の区画も区画側はRVパーク区分）。
 * - 名称の本体（括弧内を除く）に「キャンプ」を含めばキャンプ場区分。
 *   ただし本体に「道の駅」を含むものは道の駅区分のまま。
 * - それ以外は現在の区分を変えない。
 */
export function categoryByName(name: string, current: Category): Category {
  if (name.includes('RVパーク')) return 'RV_PARK'
  const body = name.replace(/[（(][^）)]*[）)]/g, '')
  if (body.includes('キャンプ') && !body.includes('道の駅')) return 'CAMPSITE'
  return current
}

/**
 * 日本RV協会の認定施設ページのURLか（設計書 §55）。
 * くるま旅公式サイト（kurumatabi.com）と、日本RV協会公式のRVパーク予約サイト
 * （RV-Park.jp）の施設ページを認定の根拠とする。
 */
export function isJrvaFacilityUrl(url: string): boolean {
  let host = ''
  try { host = new URL(url).hostname } catch { return false }
  return host === 'kurumatabi.com' || host.endsWith('.kurumatabi.com')
    || host === 'rv-park.jp' || host.endsWith('.rv-park.jp')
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

type FieldRule = (value: unknown) => boolean
const text: FieldRule = (v) => typeof v === 'string'
const id: FieldRule = (v) => typeof v === 'string' && v.trim().length > 0
const bool: FieldRule = (v) => typeof v === 'boolean'
const nullable = (rule: FieldRule): FieldRule => (v) => v === null || rule(v)
const number = (min = -Infinity, max = Infinity, integer = false): FieldRule => (v) =>
  typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max && (!integer || Number.isInteger(v))
const oneOf = (values: readonly string[]): FieldRule => (v) => typeof v === 'string' && values.includes(v)
const date: FieldRule = (v) => {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2}))?$/.test(v)) return false
  const day = v.slice(0, 10)
  return Number.isFinite(Date.parse(v)) && new Date(`${day}T00:00:00Z`).toISOString().slice(0, 10) === day
}
const url: FieldRule = (v) => {
  if (v === '') return true
  if (typeof v !== 'string') return false
  try {
    const parsed = new URL(v)
    return ['http:', 'https:'].includes(parsed.protocol) && !parsed.username && !parsed.password
  } catch { return false }
}
const timestamps = { created_at: date, updated_at: date, deleted_at: nullable(date) }
const price = nullable(number(0))
const schemas: Record<StoreName, Record<string, FieldRule>> = {
  spots: {
    spot_id: id, name: id, name_kana: text, category: oneOf(CATEGORIES), prefecture: text, city: text, address: text,
    latitude: number(-90, 90), longitude: number(-180, 180), elevation_m: nullable(number()),
    overnight_status: oneOf(OVERNIGHT_STATUSES), overnight_status_source: nullable(oneOf(SOURCE_TYPES)),
    overnight_verified_at: nullable(date), business_status: text, price_min: price, price_max: price, price_notes: text,
    parking_capacity: nullable(number(0, Infinity, true)), check_in: text, check_out: text, reservation_required: bool,
    phone: text, official_url: url, mapcode: text, last_verified_at: nullable(date), ...timestamps,
  },
  spot_sources: {
    source_id: id, spot_id: id, source_type: oneOf(SOURCE_TYPES), external_id: text, source_url: url, source_name: text,
    source_rating: nullable(number()), source_updated_at: nullable(date), fetched_at: nullable(date), verified_at: nullable(date),
    attributes_json: text, notes: text,
  },
  source_sites: { site_id: id, name: id, top_url: url, map_url: nullable(url), source_type: oneOf(SOURCE_TYPES), notes: text, ...timestamps },
  spot_facilities: {
    facility_id: id, spot_id: id, facility_type: oneOf(FACILITY_TYPES), availability: oneOf(AVAILABILITIES),
    available_24h: nullable(bool), fee: price, source_id: nullable(id), verified_at: nullable(date), notes: text,
  },
  my_spots: {
    spot_id: id, is_candidate: bool, is_favorite: bool, is_excluded: bool, priority: nullable(number(1, 5, true)), personal_note: text, tonight_date: nullable(date), ...timestamps,
  },
  stay_logs: {
    stay_id: id, spot_id: id, trip_id: nullable(id), arrival_at: nullable(date), departure_at: nullable(date),
    nights: nullable(number(0, Infinity, true)), cost: price, vehicle: text, weather: text,
    temperature_max: nullable(number()), temperature_min: nullable(number()), revisit: nullable(bool), notes: text,
    ...Object.fromEntries(SCORE_KEYS.map((key) => [key, nullable(number(1, 5))])), ...timestamps,
  },
  stay_photos: { photo_id: id, stay_id: id, file_path: text, photo_type: text, captured_at: nullable(date), caption: text },
  nearby_places: {
    nearby_id: id, spot_id: id, name: id, category: text, latitude: nullable(number(-90, 90)), longitude: nullable(number(-180, 180)),
    distance_m: nullable(number(0)), price, business_hours: text, source_url: url, verified_at: nullable(date),
  },
  trips: { trip_id: id, name: id, start_date: date, end_date: date, vehicle: text, total_distance_km: nullable(number(0)), notes: text, ...timestamps },
  trip_spots: { trip_spot_id: id, trip_id: id, spot_id: id, role: oneOf(['CANDIDATE', 'PLANNED']), planned_date: nullable(date), sort_order: number(0, Infinity, true) },
}

const primaryKeys: Record<StoreName, string> = {
  spots: 'spot_id', spot_sources: 'source_id', source_sites: 'site_id', spot_facilities: 'facility_id', my_spots: 'spot_id',
  stay_logs: 'stay_id', stay_photos: 'photo_id', nearby_places: 'nearby_id', trips: 'trip_id', trip_spots: 'trip_spot_id',
}

/** 全ストア・全項目・一意制約・参照整合性を検証する。補完は旧形式の source_sites のみ。 */
export function validateBackup(raw: unknown): AppData {
  if (!isRecord(raw) || raw.app !== 'shachuhaku-map') throw new Error('車中泊マップのバックアップではありません')
  if (raw.version !== 1) throw new Error('対応していないバックアップのバージョンです')
  if (!isRecord(raw.data)) throw new Error('data がありません')
  const data = emptyData()
  const keys = {} as Record<StoreName, Set<string>>
  for (const store of STORE_NAMES) {
    const rows = raw.data[store] === undefined && store === 'source_sites' ? [] : raw.data[store]
    if (!Array.isArray(rows)) throw new Error(`${store} が配列ではありません`)
    keys[store] = new Set()
    rows.forEach((row: unknown, i: number) => {
      if (!isRecord(row)) throw new Error(`${store}[${i}] がオブジェクトではありません`)
      // 旧バックアップ互換：tonight_date（設計書 §16）がない個人記録は未指定として読み込む
      if (store === 'my_spots' && row.tonight_date === undefined) row.tonight_date = null
      // 旧形式互換：SA・PA統合（2026-12-12）前の PA 区分は SA・PA として読み込む
      if (store === 'spots' && row.category === 'PA') row.category = 'SA'
      for (const [field, rule] of Object.entries(schemas[store])) {
        if (!rule(row[field])) throw new Error(`${store}[${i}] の ${field} が未入力または不正です`)
      }
      const key = row[primaryKeys[store]] as string
      if (keys[store].has(key)) throw new Error(`${store} に重複したIDがあります`)
      keys[store].add(key)
    })
    ;(data as unknown as Record<string, unknown>)[store] = rows
  }
  const assert = (ok: boolean, message: string) => { if (!ok) throw new Error(message) }
  const unique = (values: string[], label: string) => assert(new Set(values).size === values.length, `${label} が重複しています`)
  unique(data.spot_sources.map((s) => JSON.stringify([s.source_type, s.external_id])), '情報源の外部ID')
  unique(data.spot_facilities.map((f) => JSON.stringify([f.spot_id, f.facility_type])), 'スポットの設備種別')
  for (const store of ['spot_sources', 'spot_facilities', 'my_spots', 'stay_logs', 'nearby_places', 'trip_spots'] as const) {
    for (const row of data[store]) assert(keys.spots.has(row.spot_id), `${store} の参照先スポットがありません`)
  }
  for (const row of data.stay_photos) assert(keys.stay_logs.has(row.stay_id), '写真の参照先宿泊記録がありません')
  for (const row of [...data.stay_logs, ...data.trip_spots]) {
    if (row.trip_id !== null) assert(keys.trips.has(row.trip_id), '参照先旅行がありません')
  }
  for (const row of data.spot_facilities) {
    if (row.source_id !== null) assert(data.spot_sources.some((s) => s.source_id === row.source_id && s.spot_id === row.spot_id), '設備の参照先出典がありません')
  }
  for (const s of data.spots) assert(s.price_min === null || s.price_max === null || s.price_min <= s.price_max, '料金の最小・最大が逆転しています')
  for (const t of data.trips) assert(Date.parse(t.start_date) <= Date.parse(t.end_date), '旅行の開始日・終了日が逆転しています')
  return data
}

/** スポットデータセット（設計書 §17）。外部情報の層だけをアプリとは別に配信する。 */
export interface SpotDataset {
  dataset_version: string
  generated_at: string
  spots: Spot[]
  spot_sources: SpotSource[]
  spot_facilities: SpotFacility[]
  /** 重複統合の対応表（設計書 §51）。消える側を指す個人記録を残る側へ付け替える */
  spot_merges: SpotMerge[]
}

export interface SpotMerge {
  from_spot_id: string
  to_spot_id: string
}

const DATASET_VERSION_RE = /^\d{8}-\d+$/

/** 統合対応表を検証する。参照先がデータセット内にあり、残る側が論理削除されていないこと。 */
function parseSpotMerges(raw: unknown, spots: Spot[]): SpotMerge[] {
  if (raw === undefined) return []
  if (!Array.isArray(raw)) throw new Error('spot_merges が配列ではありません')
  const byId = new Map(spots.map((s) => [s.spot_id, s]))
  const seen = new Set<string>()
  return raw.map((row, i) => {
    if (!isRecord(row) || typeof row.from_spot_id !== 'string' || typeof row.to_spot_id !== 'string') {
      throw new Error(`spot_merges[${i}] が不正です`)
    }
    const from = byId.get(row.from_spot_id)
    const to = byId.get(row.to_spot_id)
    if (!from || !to || row.from_spot_id === row.to_spot_id) throw new Error(`spot_merges[${i}] の参照先スポットがありません`)
    if (to.deleted_at !== null) throw new Error(`spot_merges[${i}] の統合先が論理削除されています`)
    if (seen.has(row.from_spot_id)) throw new Error('spot_merges に重複した統合元があります')
    seen.add(row.from_spot_id)
    return { from_spot_id: row.from_spot_id, to_spot_id: row.to_spot_id }
  })
}

/** データセットを検証して取り出す。検証にはバックアップと同じ仕組みを使う。 */
export function parseDataset(raw: unknown): SpotDataset {
  if (!isRecord(raw) || raw.app !== 'shachuhaku-map-dataset') throw new Error('車中泊マップのデータセットではありません')
  if (typeof raw.dataset_version !== 'string' || !DATASET_VERSION_RE.test(raw.dataset_version)) throw new Error('データセットの版数が不正です')
  if (typeof raw.generated_at !== 'string' || raw.generated_at === '') throw new Error('データセットの生成日時がありません')
  if (!isRecord(raw.data)) throw new Error('データセットに data がありません')
  const composed = emptyData()
  composed.spots = raw.data.spots as Spot[]
  composed.spot_sources = raw.data.spot_sources as SpotSource[]
  composed.spot_facilities = raw.data.spot_facilities as SpotFacility[]
  const valid = validateBackup({ app: 'shachuhaku-map', version: 1, data: composed })
  const spot_merges = parseSpotMerges(raw.spot_merges, valid.spots)
  return {
    dataset_version: raw.dataset_version,
    generated_at: raw.generated_at,
    spots: valid.spots,
    spot_sources: valid.spot_sources,
    spot_facilities: valid.spot_facilities,
    spot_merges,
  }
}

/** 版数だけの軽量ファイル（設計書 §68）を検証して版数を取り出す。不正なら null。 */
export function parseDatasetVersionFile(raw: unknown): string | null {
  if (!isRecord(raw) || raw.app !== 'shachuhaku-map-dataset-version') return null
  if (typeof raw.dataset_version !== 'string' || !DATASET_VERSION_RE.test(raw.dataset_version)) return null
  return raw.dataset_version
}

/** 日付ベース版数「YYYYMMDD-通番」の新旧を比べる（a が新しければ正） */
export function compareDatasetVersions(a: string, b: string): number {
  const [dateA, seqA] = a.split('-')
  const [dateB, seqB] = b.split('-')
  if (dateA !== dateB) return dateA < dateB ? -1 : 1
  return Number(seqA) - Number(seqB)
}

export interface DatasetSyncPlan {
  spots: Spot[]
  spot_sources: SpotSource[]
  spot_facilities: SpotFacility[]
  /** データセットから外れたため論理削除するスポットID（個人記録は保持する） */
  hideIds: string[]
  datasetIds: string[]
  /** 重複統合で付け替える個人記録（設計書 §51）。変更のある行だけを含む */
  remapped: {
    my_spots: MySpot[]
    stay_logs: StayLog[]
    trip_spots: TripSpot[]
    /** 統合先と重複するため削除する trip_spots のID */
    trip_spot_delete_ids: string[]
    nearby_places: NearbyPlace[]
  }
}

/** 個人記録2行をマージする。フラグとメモを失わないようにする。 */
function mergeMySpot(a: MySpot, b: MySpot): MySpot {
  const notes = [a.personal_note, b.personal_note].filter((n) => n !== '')
  return {
    ...a,
    is_candidate: a.is_candidate || b.is_candidate,
    is_favorite: a.is_favorite || b.is_favorite,
    is_excluded: a.is_excluded && b.is_excluded,
    priority: a.priority === null ? b.priority : b.priority === null ? a.priority : Math.min(a.priority, b.priority),
    personal_note: [...new Set(notes)].join('\n'),
    tonight_date: [a.tonight_date, b.tonight_date].filter((d): d is string => d !== null).sort().at(-1) ?? null,
    created_at: a.created_at < b.created_at ? a.created_at : b.created_at,
    updated_at: a.updated_at > b.updated_at ? a.updated_at : b.updated_at,
    deleted_at: a.deleted_at !== null && b.deleted_at !== null ? (a.deleted_at > b.deleted_at ? a.deleted_at : b.deleted_at) : null,
  }
}

/**
 * 統合で消えるスポットを指す個人記録を残る側へ付け替える計画を作る。
 * 個人記録そのものは消さず、両方にある場合はマージして消える側を論理削除する。
 */
function planMergeRemap(current: AppData, merges: SpotMerge[]): DatasetSyncPlan['remapped'] {
  const remapped: DatasetSyncPlan['remapped'] = { my_spots: [], stay_logs: [], trip_spots: [], trip_spot_delete_ids: [], nearby_places: [] }
  if (merges.length === 0) return remapped
  const toOf = new Map(merges.map((m) => [m.from_spot_id, m.to_spot_id]))
  const resolve = (id: string) => toOf.get(id) ?? id

  const mineById = new Map(current.my_spots.map((m) => [m.spot_id, m]))
  const touched = new Set<string>()
  for (const merge of merges) {
    const from = mineById.get(merge.from_spot_id)
    if (!from) continue
    const to = mineById.get(merge.to_spot_id)
    if (!to) {
      const moved = { ...from, spot_id: merge.to_spot_id }
      mineById.set(merge.to_spot_id, moved)
      mineById.delete(merge.from_spot_id)
      remapped.my_spots.push(moved)
      // 旧IDの行は端末側に残るため、論理削除した行も書き込む
      remapped.my_spots.push({ ...from, deleted_at: from.deleted_at ?? from.updated_at })
    } else if (!touched.has(merge.to_spot_id)) {
      touched.add(merge.to_spot_id)
      const merged = mergeMySpot(to, from)
      mineById.set(merge.to_spot_id, merged)
      remapped.my_spots.push(merged)
      remapped.my_spots.push({ ...from, deleted_at: from.deleted_at ?? from.updated_at })
    }
  }
  for (const log of current.stay_logs) {
    if (toOf.has(log.spot_id)) remapped.stay_logs.push({ ...log, spot_id: resolve(log.spot_id) })
  }
  const tripKeys = new Set(current.trip_spots.map((t) => JSON.stringify([t.trip_id, resolve(t.spot_id), t.role])))
  for (const row of current.trip_spots) {
    if (!toOf.has(row.spot_id)) continue
    const key = JSON.stringify([row.trip_id, resolve(row.spot_id), row.role])
    // 同じ旅行に統合先が既にある場合は重複行を作らず、消える側を落とす（trip_spotsに論理削除はない）
    if (tripKeys.has(key) && current.trip_spots.some((t) => t !== row && t.trip_id === row.trip_id && resolve(t.spot_id) === resolve(row.spot_id) && t.role === row.role)) {
      remapped.trip_spot_delete_ids.push(row.trip_spot_id)
      continue
    }
    remapped.trip_spots.push({ ...row, spot_id: resolve(row.spot_id) })
  }
  for (const place of current.nearby_places) {
    if (toOf.has(place.spot_id)) remapped.nearby_places.push({ ...place, spot_id: resolve(place.spot_id) })
  }
  return remapped
}

/**
 * データセット同期の計画を作る。隠す対象は、前版のデータセットに含まれていて
 * 新版にないスポットだけとする。自分で登録したスポットは対象にしない（設計書 §17）。
 */
export function planDatasetSync(current: AppData, dataset: SpotDataset, previousIds: readonly string[]): DatasetSyncPlan {
  const datasetIds = dataset.spots.map((s) => s.spot_id)
  const inDataset = new Set(datasetIds)
  const hideIds = previousIds.filter((id) => {
    if (inDataset.has(id)) return false
    const spot = current.spots.find((s) => s.spot_id === id)
    return spot !== undefined && spot.deleted_at === null
  })
  return {
    spots: dataset.spots,
    spot_sources: dataset.spot_sources,
    spot_facilities: dataset.spot_facilities,
    hideIds,
    datasetIds,
    remapped: planMergeRemap(current, dataset.spot_merges),
  }
}

/**
 * 設備の出典参照切れを修復する（設計書 §72）。
 * 同期は上書き方式のため旧版の設備行が端末に残り、出典行が別スポットへ
 * 付け替わると source_id が同一スポットの出典を指さなくなることがある。
 * 設備行自体は保持し、参照先のない source_id だけを null にする。
 * 戻り値の repaired は修復した行（端末内データへの書き戻し用）。
 */
export function repairFacilitySourceRefs(data: AppData): { data: AppData; repaired: SpotFacility[] } {
  const valid = new Set(data.spot_sources.map((s) => JSON.stringify([s.source_id, s.spot_id])))
  const repaired: SpotFacility[] = []
  const spot_facilities = data.spot_facilities.map((row) => {
    if (row.source_id === null || valid.has(JSON.stringify([row.source_id, row.spot_id]))) return row
    const fixed = { ...row, source_id: null }
    repaired.push(fixed)
    return fixed
  })
  return { data: repaired.length ? { ...data, spot_facilities } : data, repaired }
}

export function makeBackup(data: AppData): string {
  // 参照切れは修復してから検証する。書き出し自体ができなくなるのを防ぐ（§72）。
  const repaired = repairFacilitySourceRefs(data).data
  // NaN・Infinity・undefined を JSON 化で null／欠落に変えてしまう前に検証する。
  validateBackup({ app: 'shachuhaku-map', version: 1, data: repaired })
  return JSON.stringify({ app: 'shachuhaku-map', version: 1, exported_at: nowIso(), data: repaired }, null, 2)
}


// ---- 地図の種類（設計書 §30・§36） ----

export const MAP_LAYERS = [
  {
    id: 'standard',
    label: '標準',
    // OSMFJ配信の日本語ラベル（osm-bright-ja、CC-BY）。外国も日本語名で表示される
    url: 'https://tile.openstreetmap.jp/styles/osm-bright-ja/{z}/{x}/{y}.png',
    attribution: '&copy; OpenStreetMap contributors',
    maxZoom: 18,
  },
  {
    id: 'satellite',
    label: '衛星',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attribution: 'Esri, Maxar, Earthstar Geographics',
    maxZoom: 18,
  },
  {
    id: 'topo',
    label: '地形',
    url: 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',
    attribution: '&copy; OpenStreetMap contributors, SRTM | &copy; OpenTopoMap (CC-BY-SA)',
    maxZoom: 17,
  },
] as const

export type MapLayerId = (typeof MAP_LAYERS)[number]['id']

/**
 * 地図マーカーの差分更新計画（設計書 §69）。
 * 前回の表示状態（スポットID→表示署名）と今回を比べ、
 * 追加・削除・更新（署名が変わったもの）だけを返す。
 */
export function planMarkerDiff(
  previous: ReadonlyMap<string, string>,
  next: ReadonlyMap<string, string>,
): { add: string[]; remove: string[]; update: string[] } {
  const add: string[] = []
  const remove: string[] = []
  const update: string[] = []
  for (const [id, sig] of next) {
    const prev = previous.get(id)
    if (prev === undefined) add.push(id)
    else if (prev !== sig) update.push(id)
  }
  for (const id of previous.keys()) {
    if (!next.has(id)) remove.push(id)
  }
  return { add, remove, update }
}
