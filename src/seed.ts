import type { AppData, Spot, SpotSource, SpotFacility} from './model'
import { emptyData, seedSourceSites} from './model'

const T = '2026-12-10T00:00:00+09:00'

// Individually verified listing. Overnight permission has not been confirmed.
export const sattsuruSpot: Spot = {
  spot_id: 'spot-papasland-sattsuru', name: '道の駅 パパスランドさっつる',
  name_kana: 'ぱぱすらんどさっつる', category: 'ROADSIDE_STATION',
  prefecture: '北海道', city: '清里町', address: '北海道斜里郡清里町字神威1071',
  latitude: 43.79046, longitude: 144.53399, elevation_m: null,
  overnight_status: 'UNKNOWN', overnight_status_source: null, overnight_verified_at: null,
  business_status: '', price_min: null, price_max: null, price_notes: '',
  parking_capacity: null, check_in: '', check_out: '', reservation_required: false,
  phone: '', official_url: 'https://www.hkd.mlit.go.jp/ab/douro_keikaku/v6dkjr0000003qsg.html',
  mapcode: '', last_verified_at: T, created_at: T, updated_at: T, deleted_at: null,
}

const sattsuruSources: [SpotSource['source_type'], string, string, string][] = [
  ['ROADTRIPS', 'hokkaido-papasland-sattsuru', 'https://roadtrips.jp/spot/hokkaido/', '候補と住所の参照。掲載ページの更新日は未確認。'],
  ['OFFICIAL', 'papasland-sattsuru-mlit', sattsuruSpot.official_url, '施設区分と所在地の自治体名を確認。宿泊許可は未確認。'],
  ['MANUAL', 'papasland-sattsuru-coordinates', 'https://www.route459.com/michinoeki/m-0098/', '地図ピンの座標の参照。'],
]

export const sattsuruSourceRows: SpotSource[] = sattsuruSources.map(([source_type, external_id, source_url, notes]) => ({
  source_id: external_id, spot_id: sattsuruSpot.spot_id, source_type, external_id, source_url,
  source_name: sattsuruSpot.name, source_rating: null, source_updated_at: null, fetched_at: T,
  verified_at: T, attributes_json: '', notes,
}))

const kaikatsuUrl = 'https://www.kaikatsu.jp/shop/detail/20176.html'
const kaikatsuSpot: Spot = {
  ...sattsuruSpot,
  spot_id: 'spot-kaikatsu-asahikawa-omachi',
  name: '快活CLUB 旭川大町店',
  name_kana: 'かいかつくらぶ あさひかわおおまちてん',
  category: 'OTHER', city: '旭川市', address: '北海道旭川市大町1条3-14-13',
  latitude: 43.785484, longitude: 142.358761,
  official_url: kaikatsuUrl, business_status: '24時間営業。店内利用向け。店舗駐車場での車中泊は未確認。',
  price_notes: '店内料金は公式の店舗別料金表を確認してください。',
}
const kaikatsuSource: SpotSource = {
  source_id: 'official-kaikatsu-20176', spot_id: kaikatsuSpot.spot_id,
  source_type: 'OFFICIAL', external_id: 'kaikatsu-20176', source_url: kaikatsuUrl,
  source_name: kaikatsuSpot.name, source_rating: null, source_updated_at: null,
  fetched_at: T, verified_at: T, attributes_json: '',
  notes: '店舗公式ページの設備案内と掲載地図を参照。駐車場あり。駐車場での宿泊許可は未確認。',
}
const kaikatsuFacilities: SpotFacility[] = (['SHOWER', 'LAUNDRY', 'WIFI'] as const).map((type) => ({
  facility_id: `kaikatsu-20176-${type.toLowerCase()}`, spot_id: kaikatsuSpot.spot_id,
  facility_type: type, availability: 'YES', available_24h: null,
  fee: type === 'LAUNDRY' ? null : 0, source_id: kaikatsuSource.source_id, verified_at: T,
  notes: type === 'LAUNDRY' ? '有料' : '店舗利用料金は別途',
}))
export const verifiedListings = [
  { version: 3, spot: sattsuruSpot, sources: sattsuruSourceRows, facilities: [] },
  { version: 4, spot: kaikatsuSpot, sources: [kaikatsuSource], facilities: kaikatsuFacilities },
]

/**
* 初期データ。
* - 王子神谷は Roadtrips の実データ（出典を spot_sources に明記）。
* - 北海道の3件は UI デモ用のサンプル。notes にと明記し、
* 道の駅は掲載だけでは車中泊可と判定しないため overnight_status は UNKNOWN。
* - 座標はいずれも概算。
*/
export function seedData(): AppData {
const data = emptyData()

data.source_sites.push(...seedSourceSites(T))

data.spots.push(
{
spot_id: 'seed-oji-kamiya',
name: 'くるま旅パーク東京オートキャンパー王子神谷',
name_kana: 'くるまたびぱーくとうきょうおーときゃんぱーおうじかみや',
category: 'CAR_STAY',
prefecture: '東京都',
city: '北区',
address: '東京都北区神谷1-10-7',
latitude: 35.765, // 概算座標
longitude: 139.731, // 概算座標
elevation_m: 2,
overnight_status: 'ALLOWED',
overnight_status_source: 'ROADTRIPS',
overnight_verified_at: '2022-10-19',
business_status: '営業中（2022年時点の情報）',
price_min: 1500,
price_max: 3100,
price_notes:
'トイレ利用なし 1,500円〜／1泊、トイレ利用あり 3,100円〜／1泊。風呂は別途350円／大人、外部電源は+400円。座標は概算。',
parking_capacity: 4,
check_in: '12:00～18:00',
check_out: '～10:00',
reservation_required: true,
phone: '090-6040-5133',
official_url: 'https://www.kurumatabi.com/park/kurumatabipark/723.html',
mapcode: '3 043 793*14',
last_verified_at: '2022-10-19',
created_at: T,
updated_at: T,
deleted_at: null,
},
{
spot_id: 'seed-sample-asahikawa',
name: '道の駅 あさひかわ（サンプル）',
name_kana: '',
category: 'ROADSIDE_STATION',
prefecture: '北海道',
city: '旭川市',
address: '北海道旭川市神楽4条6丁目1-12',
latitude: 43.762, // 概算座標
longitude: 142.359, // 概算座標
elevation_m: null,
overnight_status: 'UNKNOWN',
overnight_status_source: null,
overnight_verified_at: null,
business_status: '',
price_min: null,
price_max: null,
price_notes: '',
parking_capacity: null,
check_in: '',
check_out: '',
reservation_required: false,
phone: '',
official_url: '',
mapcode: '',
last_verified_at: null,
created_at: T,
updated_at: T,
deleted_at: null,
},
{
spot_id: 'seed-sample-biei',
name: '道の駅 びえい「丘のくら」（サンプル）',
name_kana: '',
category: 'ROADSIDE_STATION',
prefecture: '北海道',
city: '美瑛町',
address: '北海道上川郡美瑛町本町1丁目9-21',
latitude: 43.589, // 概算座標
longitude: 142.462, // 概算座標
elevation_m: null,
overnight_status: 'UNKNOWN',
overnight_status_source: null,
overnight_verified_at: null,
business_status: '',
price_min: null,
price_max: null,
price_notes: '',
parking_capacity: null,
check_in: '',
check_out: '',
reservation_required: false,
phone: '',
official_url: '',
mapcode: '',
last_verified_at: null,
created_at: T,
updated_at: T,
deleted_at: null,
},
{
spot_id: 'seed-sample-abashiri',
name: '道の駅 流氷街道網走（サンプル）',
name_kana: '',
category: 'ROADSIDE_STATION',
prefecture: '北海道',
city: '網走市',
address: '北海道網走市南3条東4丁目5-1',
latitude: 44.02, // 概算座標
longitude: 144.272, // 概算座標
elevation_m: null,
overnight_status: 'UNKNOWN',
overnight_status_source: null,
overnight_verified_at: null,
business_status: '',
price_min: null,
price_max: null,
price_notes: '',
parking_capacity: null,
check_in: '',
check_out: '',
reservation_required: false,
phone: '',
official_url: '',
mapcode: '',
last_verified_at: null,
created_at: T,
updated_at: T,
deleted_at: null,
},
)

data.spot_sources.push(
{
source_id: 'seed-source-oji-roadtrips',
spot_id: 'seed-oji-kamiya',
source_type: 'ROADTRIPS',
external_id: '13401',
source_url: 'https://roadtrips.jp/spot/d/tokyo/13401/',
source_name: 'くるま旅パーク東京オートキャンパー王子神谷',
source_rating: null,
source_updated_at: '2022-10-19',
fetched_at: T,
verified_at: null,
attributes_json: '',
notes: '登録日2022-10-18／最終更新日2022-10-19（Roadtrips表記）。情報が古いため利用前に公式で再確認すること。',
},
...['seed-sample-asahikawa', 'seed-sample-biei', 'seed-sample-abashiri'].map((spotId, i) => ({
source_id: `seed-source-sample-${i}`,
spot_id: spotId,
source_type: 'MANUAL' as const,
external_id: `sample-${i}`,
source_url: '',
source_name: '',
source_rating: null,
source_updated_at: null,
fetched_at: T,
verified_at: null,
attributes_json: '',
notes: 'UIデモ用のダミーデータ。座標は概算で、車中泊可否は未確認。実データに差し替えること。',
})),
)

const fac = (
facility_id: string,
facility_type: AppData['spot_facilities'][number]['facility_type'],
availability: AppData['spot_facilities'][number]['availability'],
fee: number | null = null,
notes = '',
): AppData['spot_facilities'][number] => ({
facility_id,
spot_id: 'seed-oji-kamiya',
facility_type,
availability,
available_24h: null,
fee,
source_id: 'seed-source-oji-roadtrips',
verified_at: null,
notes,
})
data.spot_facilities.push(
fac('seed-fac-oji-toilet', 'TOILET', 'YES', null, 'プランにより利用可否・料金が変わる'),
fac('seed-fac-oji-onsen', 'ONSEN', 'YES', 350, '風呂350円／大人（Roadtrips表記）'),
fac('seed-fac-oji-shower', 'SHOWER', 'UNKNOWN'),
fac('seed-fac-oji-power', 'POWER', 'YES', 400, '外部電源+400円'),
fac('seed-fac-oji-wifi', 'WIFI', 'UNKNOWN', null, '根拠がないため不明'),
)

data.trips.push({
trip_id: 'seed-trip-hokkaido-2027',
name: '北海道30日間 2027',
start_date: '2027-07-16',
end_date: '2027-08-14',
vehicle: 'シエンタ',
total_distance_km: null,
notes: '2027年7月の北海道30日間の車旅。車中泊マップの初回実践投入。',
created_at: T,
updated_at: T,
deleted_at: null,
})

data.trip_spots.push(
{
trip_spot_id: 'seed-trip-spot-asahikawa',
trip_id: 'seed-trip-hokkaido-2027',
spot_id: 'seed-sample-asahikawa',
role: 'CANDIDATE',
planned_date: null,
sort_order: 1,
},
{
trip_spot_id: 'seed-trip-spot-biei',
trip_id: 'seed-trip-hokkaido-2027',
spot_id: 'seed-sample-biei',
role: 'CANDIDATE',
planned_date: null,
sort_order: 2,
},
{
trip_spot_id: 'seed-trip-spot-abashiri',
trip_id: 'seed-trip-hokkaido-2027',
spot_id: 'seed-sample-abashiri',
role: 'CANDIDATE',
planned_date: null,
sort_order: 3,
},
)

data.my_spots.push({
spot_id: 'seed-sample-asahikawa',
is_candidate: true,
is_favorite: false,
is_excluded: false,
priority: 3,
personal_note: 'サンプルの候補です。',
created_at: T,
updated_at: T,
deleted_at: null,
})

for (const { spot, sources, facilities } of verifiedListings) {
  data.spots.push(spot)
  data.spot_sources.push(...sources)
  data.spot_facilities.push(...facilities)
}
return data
}

