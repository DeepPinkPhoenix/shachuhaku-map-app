import type { AppData, Spot, SpotSource, SpotFacility} from './model'
import { emptyData, seedSourceSites} from './model'

const T = '2026-12-10T00:00:00+09:00'
const V = '2026-12-10'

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
  category: 'NET_CAFE', city: '旭川市', address: '北海道旭川市大町1条3-14-13',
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
const lawsonStores = [
  ["366","一宮東浪見","一宮町","千葉県長生郡一宮町東浪見562",35.3426656,140.3813055],
  ["370","天津小湊","鴨川市","千葉県鴨川市内浦1909",35.1268914,140.1940496],
  ["369","富浦インター","南房総市","千葉県南房総市富浦町福澤873",35.0362533,139.8518384],
  ["527","御宿新町","御宿町","千葉県夷隅郡御宿町新町417-19",35.1922121,140.3618739],
  ["368","富津湊","富津市","千葉県富津市湊1238-1",35.2355282,139.8864701],
  ["697","成田十余三西","成田市","千葉県成田市十余三128-14",35.8069766,140.3836565],
  ["699","市原馬立","市原市","千葉県市原市馬立字下沢2034-1",35.4279766,140.118946],
  ["700","袖ヶ浦三箇","袖ケ浦市","千葉県袖ケ浦市三箇1976",35.3882324,140.0575338],
  ["701","君津末吉","君津市","千葉県君津市末吉222-1",35.3297286,140.0555484],
  ["702","館山127号バイパス","館山市","千葉県館山市那古387-1",35.0250437,139.8648459],
  ["698","成東西","山武市","千葉県山武市成東2147-7",35.5958595,140.3929883],
] as const

const lawsonListings = lawsonStores.map(([id, store, city, address, latitude, longitude]) => {
  const officialUrl = 'https://web.rv-park.jp/spaces/detail/' + id
  const spot: Spot = {
    ...sattsuruSpot,
    spot_id: 'spot-lawson-rv-' + id,
    name: 'コンビニRVパーク ローソン' + store + '店',
    name_kana: '',
    category: 'RV_PARK',
    prefecture: '千葉県',
    city, address, latitude, longitude,
    overnight_status: 'CONDITIONAL',
    overnight_status_source: 'OFFICIAL',
    overnight_verified_at: T,
    business_status: '事前にWEBで予約した車中泊専用区画を利用',
    price_min: 2500,
    price_notes: '1泊1台あたり。空き状況と最新料金は公式予約ページを確認。',
    parking_capacity: 1,
    check_in: '15:00〜22:00',
    check_out: '〜10:00',
    reservation_required: true,
    official_url: officialUrl,
  }
  const source: SpotSource = {
    source_id: 'official-rvpark-' + id, spot_id: spot.spot_id,
    source_type: 'OFFICIAL', external_id: 'rvpark-' + id, source_url: officialUrl,
    source_name: spot.name, source_rating: null, source_updated_at: null,
    fetched_at: T, verified_at: T, attributes_json: '',
    notes: '公式予約ページで車中泊区画と利用条件を確認。掲載ページの更新日は未確認。',
  }
  const facilities: SpotFacility[] = ([
    ['POWER', null, '電源および電源ドラム（公式予約ページ）'],
    ['TOILET', true, '店舗のトイレ（24時間営業）'],
    ['SHOP', true, 'ローソン店舗'],
  ] as const).map(([type, available24h, notes]) => ({
    facility_id: `${spot.spot_id}-${type.toLowerCase()}`, spot_id: spot.spot_id, facility_type: type,
    availability: 'YES', available_24h: available24h, fee: null, source_id: source.source_id,
    verified_at: T, notes,
  }))
  return { version: 9, spot, sources: [source], facilities }
})

const stationSpot = (over: Partial<Spot>): Spot => ({ ...sattsuruSpot, overnight_status: 'UNKNOWN', overnight_status_source: null, overnight_verified_at: null, ...over })
const stationSource = (spot: Spot, external_id: string, source_url: string, notes: string): SpotSource => ({
  source_id: `official-${external_id}`, spot_id: spot.spot_id, source_type: 'OFFICIAL', external_id,
  source_url, source_name: spot.name, source_rating: null, source_updated_at: null,
  fetched_at: T, verified_at: V, attributes_json: '', notes,
})
const stationFacility = (spot: Spot, source: SpotSource, type: SpotFacility['facility_type'], available_24h: boolean | null, fee: number | null, notes: string): SpotFacility => ({
  facility_id: `${spot.spot_id}-${type.toLowerCase()}`, spot_id: spot.spot_id, facility_type: type,
  availability: 'YES', available_24h, fee, source_id: source.source_id, verified_at: V, notes,
})

const nanairoSpot = stationSpot({
  spot_id: 'spot-nanairo-nanae', name: '道の駅 なないろ・ななえ', name_kana: 'みちのえき なないろ・ななえ',
  city: '七飯町', address: '北海道亀田郡七飯町字峠下380-2', latitude: 41.92597, longitude: 140.65606, elevation_m: 27,
  business_status: '9:00〜18:00', parking_capacity: 171, phone: '0138-86-5195',
  official_url: 'http://nanairo-nanae.jp/', mapcode: '86 604 729', last_verified_at: V,
})
const nanairoSource = stationSource(nanairoSpot, 'michinoeki-01121', 'https://www.michi-no-eki.jp/stations/views/19898', '所在地・駐車場・電話を連絡会と施設公式で確認。トイレ24時間と公衆無線LANは施設設備案内による。車中泊可否の公式根拠は未確認のため未確認。')

const toyakoSpot = stationSpot({
  spot_id: 'spot-toyako', name: '道の駅 とうや湖', name_kana: 'みちのえき とうやこ',
  city: '洞爺湖町', address: '北海道虻田郡洞爺湖町香川9-4', latitude: 42.6645, longitude: 140.82183, elevation_m: null,
  business_status: '8:30〜17:00（4〜10月）／9:00〜16:00（11〜3月）', parking_capacity: 53, phone: '0142-87-2200',
  official_url: 'http://www.michinoeki-toyako.jp/', mapcode: '321 879 392', last_verified_at: V,
})
const toyakoSource = stationSource(toyakoSpot, 'michinoeki-01104', 'https://www.michi-no-eki.jp/stations/views/18889', '所在地・駐車場・営業時間を連絡会と施設公式で確認。トイレは24時間利用可。車中泊可否の公式根拠は未確認のため未確認。')

const akanSpot = stationSpot({
  spot_id: 'spot-akan-tancho', name: '道の駅 阿寒丹頂の里', name_kana: 'みちのえき あかんたんちょうのさと',
  city: '釧路市', address: '北海道釧路市阿寒町上阿寒23-36-1', latitude: 43.14417, longitude: 144.14503, elevation_m: 44,
  overnight_status: 'REST_ONLY', overnight_status_source: 'OFFICIAL', overnight_verified_at: V,
  business_status: '9:00〜18:00（5〜9月）／9:00〜17:00（10〜4月）。敷地内にRVパークあり（別スポット）', parking_capacity: 270, phone: '0154-66-2969',
  official_url: 'https://www.akan.jp/', mapcode: '556 183 843', last_verified_at: V,
})
const akanSource = stationSource(akanSpot, 'michinoeki-01030', 'https://www.michi-no-eki.jp/stations/views/18815', '施設公式の案内で「RVパーク以外の駐車場での宿泊目的の利用はご遠慮ください」とあるため、一般駐車場は休憩・仮眠のみと判定。所在地・営業時間は連絡会と施設公式で確認。')

const akanRvSpot = stationSpot({
  spot_id: 'spot-rv-akan-tancho', name: 'RVパーク 阿寒丹頂の里', name_kana: 'あーるぶいぱーく あかんたんちょうのさと',
  category: 'RV_PARK', city: '釧路市', address: '北海道釧路市阿寒町上阿寒23-36-1', latitude: 43.14417, longitude: 144.14503, elevation_m: 44,
  overnight_status: 'ALLOWED', overnight_status_source: 'OFFICIAL', overnight_verified_at: V,
  business_status: '道の駅阿寒丹頂の里の敷地内。受付は「赤いベレー」。予約は電話・メール（予約サイトなし）',
  price_min: 1500, price_max: 2000, price_notes: '1区画1泊1,500円（電源利用は2,000円）。ゴミ処分料と温泉入浴料1名分を含む。',
  parking_capacity: 19, check_in: '13:00〜21:00', check_out: '〜12:00', reservation_required: true, phone: '0154-66-2330',
  official_url: 'https://www.kurumatabi.com/park/rvpark/1076.html', mapcode: '556 183 843', last_verified_at: V,
})
const akanRvSource: SpotSource = {
  source_id: 'official-rvpark-akan-1076', spot_id: akanRvSpot.spot_id, source_type: 'OFFICIAL',
  external_id: 'kurumatabi-rv-1076', source_url: akanRvSpot.official_url,
  source_name: akanRvSpot.name, source_rating: null, source_updated_at: null,
  fetched_at: T, verified_at: V, attributes_json: '',
  notes: '日本RV協会くるま旅公式ページで区画・料金・電源・温泉を確認。道の駅一般駐車場とは別スポットとして登録。',
}

const utoroSpot = stationSpot({
  spot_id: 'spot-utoro-shirietoku', name: '道の駅 うとろ・シリエトク', name_kana: 'みちのえき うとろ・しりえとく',
  city: '斜里町', address: '北海道斜里郡斜里町ウトロ西186-8', latitude: 44.06903, longitude: 144.99069, elevation_m: null,
  business_status: '9:00〜17:00', parking_capacity: 99, phone: '0152-22-5000',
  official_url: 'http://www.hokkaido-michinoeki.jp/michinoeki/2884/', mapcode: '894 824 850', last_verified_at: V,
})
const utoroSource = stationSource(utoroSpot, 'michinoeki-01099', 'https://www.michi-no-eki.jp/stations/views/18884', '所在地・駐車場・営業時間を連絡会と斜里町公式で確認（駐車台数は公式の普通車87台・大型12台を採用）。トイレは24時間利用可。車中泊可否の公式根拠は未確認のため未確認。')

const otofuke = stationSpot({
  spot_id: 'spot-otofuke-natsuzora', name: '道の駅 おとふけ なつぞらのふる里',
  name_kana: 'みちのえき おとふけ なつぞらのふるさと',
  city: '音更町', address: '北海道河東郡音更町なつぞら2番地',
  latitude: 42.975273, longitude: 143.181469,
  overnight_status: 'CONDITIONAL', overnight_status_source: 'OFFICIAL', overnight_verified_at: V,
  business_status: '車中泊は専用区画12台のみ。利用前に登録が必要。予約不可。一般駐車場は休憩・仮眠まで。',
  phone: '0155-65-0822', official_url: 'https://michinoeki-otofuke.jp/post-436/', last_verified_at: V,
})
const otofukeSource = {
  ...stationSource(otofuke, 'otofuke-overnight', otofuke.official_url, '施設公式で専用区画と利用条件を確認。'),
  source_updated_at: '2022-04-16',
}
const otofukeLocation = stationSource(otofuke, 'otofuke-location', 'https://www.harp.lg.jp/opendata/dataset/77/resource/6425/content.html', '自治体オープンデータの座標を使用。')

const mashu = stationSpot({
  spot_id: 'spot-mashu-onsen', name: '道の駅 摩周温泉', name_kana: 'みちのえき ましゅうおんせん',
  city: '弟子屈町', address: '北海道川上郡弟子屈町湯の島3-5-5',
  latitude: 43.49237711, longitude: 144.4476649,
  overnight_status: 'REST_ONLY', overnight_status_source: 'OFFICIAL', overnight_verified_at: V,
  business_status: '駐車場・トイレは24時間利用可。運転中の休憩・仮眠に利用でき、宿泊目的の利用は原則不可。',
  official_url: 'https://hokkaido-michinoeki.jp/?p=440', last_verified_at: V,
})
const mashuSource = stationSource(mashu, 'mashu-night-use', 'https://www.town.teshikaga.hokkaido.jp/kurashi/soshikiichiran/kankoshokoka/3/6072.html', '弟子屈町の夜間利用案内で休憩・仮眠と宿泊の扱い、24時間トイレを確認。')
const mashuLocation = stationSource(mashu, 'mashu-location', 'https://www.harp.lg.jp/opendata/dataset/1297/resource/2191/content.html', '自治体オープンデータの所在地と座標を使用。')

const atsuta = stationSpot({
  spot_id: 'spot-ishikari-atsuta', name: '道の駅 石狩「あいろーど厚田」', name_kana: 'みちのえき いしかり あいろーどあつた',
  city: '石狩市', address: '北海道石狩市厚田区厚田98番地2',
  latitude: 43.404253, longitude: 141.4313,
  official_url: 'https://aikaze.co.jp/', last_verified_at: V,
})
const atsutaSource = stationSource(atsuta, 'ishikari-atsuta', 'https://hokkaido-michinoeki.jp/michinoeki/14938/', '施設を公式案内で確認。宿泊目的の駐車可否は未確認。')
const atsutaLocation: SpotSource = {
  ...stationSource(atsuta, 'atsuta-mapfan', 'https://mapfan.com/spots/SCAQH%2CJ%2C2ZVZY', '地図掲載の世界測地系座標を十進表記に変換。'),
  source_type: 'MANUAL',
}


// ---- 関東圏（2026-12-10 追加。出典は日本RV協会くるま旅の各施設ページ、座標は Wikipedia 等） ----
const rvSpot = (over: Partial<Spot>): Spot => stationSpot({
  category: 'RV_PARK', overnight_status: 'ALLOWED', overnight_status_source: 'OFFICIAL', overnight_verified_at: V,
  reservation_required: true, ...over,
})
const rvSource = (spot: Spot, pageId: string, notes: string): SpotSource =>
  stationSource(spot, `kurumatabi-${pageId}`, spot.official_url, notes)

const kuniSpot = rvSpot({
  spot_id: 'spot-rv-kuni', name: 'RVパーク応徳温泉 道の駅六合', name_kana: 'あーるぶいぱーく おうとくおんせん みちのえきくに',
  prefecture: '群馬県', city: '中之条町', address: '群馬県吾妻郡中之条町小雨21-1', latitude: 36.60747, longitude: 138.63864, elevation_m: 762,
  business_status: '道の駅六合に併設。水曜定休。', price_min: 3000, price_max: 3000,
  price_notes: '1泊1台3,000円。電源は料金に含む。併設の応徳温泉くつろぎの湯は別料金（大人500円）。ゴミ処理は有料500円。',
  parking_capacity: 3, check_in: '15:00〜20:00（12〜4月は〜19:00）', check_out: '〜12:00', phone: '0279-95-3122',
  official_url: 'https://www.kurumatabi.com/park/rvpark/686.html', last_verified_at: V,
})
const kuniSource = rvSource(kuniSpot, 'rv-686', '日本RV協会くるま旅の施設ページで区画・料金・電源・温泉を確認。座標はWikipedia。')

const takumiSpot = rvSpot({
  spot_id: 'spot-rv-takuminosato', name: 'RVパーク 道の駅たくみの里', name_kana: 'あーるぶいぱーく みちのえき たくみのさと',
  prefecture: '群馬県', city: 'みなかみ町', address: '群馬県利根郡みなかみ町須川847', latitude: 36.69611, longitude: 138.90831,
  business_status: '道の駅たくみの里に併設。年末年始（12/31〜1/2）は休業。', price_min: 3000, price_max: 3000,
  price_notes: '1泊1台3,000円。電源（100V・20A）、奥平温泉遊神館の入浴券、ゴミ処理（指定袋1つ）を含む。予約はRV-Park.jpのWEB予約のみ。',
  parking_capacity: 3, check_in: '13:00〜17:00', check_out: '9:00〜12:00', phone: '0278-64-2210',
  official_url: 'https://www.kurumatabi.com/park/rvpark/1123.html', last_verified_at: V,
})
const takumiSource = rvSource(takumiSpot, 'rv-1123', '日本RV協会くるま旅の施設ページで区画・料金・電源・入浴券を確認。座標はWikipedia。')

const yoshiokaSpot = rvSpot({
  spot_id: 'spot-rv-yoshioka', name: 'RVパークsmart 道の駅よしおか温泉', name_kana: 'あーるぶいぱーくすまーと みちのえき よしおかおんせん',
  prefecture: '群馬県', city: '吉岡町', address: '群馬県北群馬郡吉岡町漆原2004', latitude: 36.44103, longitude: 139.03486, elevation_m: 136,
  business_status: '道の駅よしおか温泉に併設。無人サービス（RVパークsmart）。予約はWEBのみで電話予約は不可。', price_min: 3500, price_max: 3500,
  price_notes: '1泊1台3,500円。電源（100V・1500W）は料金に含む。ゴミは捨てられない。敷地内のリバートピア吉岡は別料金（大人600円）。',
  parking_capacity: 2, check_in: '11:00〜', check_out: '〜翌9:00', phone: '0279-54-1221',
  official_url: 'https://www.kurumatabi.com/park/rvpark/1075.html', last_verified_at: V,
})
const yoshiokaSource = rvSource(yoshiokaSpot, 'rv-1075', '日本RV協会くるま旅の施設ページで区画・料金・電源・予約方法を確認。電話は道の駅の番号。座標はWikipedia。')

const katashinaSpot = rvSpot({
  spot_id: 'spot-rv-oze-katashina', name: 'RVパーク 道の駅尾瀬かたしな', name_kana: 'あーるぶいぱーく みちのえき おぜかたしな',
  prefecture: '群馬県', city: '片品村', address: '群馬県利根郡片品村鎌田3967-1', latitude: 36.772167, longitude: 139.226, elevation_m: 801,
  business_status: '道の駅尾瀬かたしなに併設。', price_min: 3000, price_max: 3500,
  price_notes: '通常日3,000円、特定日3,500円。電源（100V・20A）、水道、ゴミ処理（指定袋1つ）を含む。',
  parking_capacity: 3, check_in: '13:00〜17:00', check_out: '9:00〜11:00', phone: '0278-25-4644',
  official_url: 'https://www.kurumatabi.com/park/rvpark/1172.html', last_verified_at: V,
})
const katashinaSource = rvSource(katashinaSpot, 'rv-1172', '日本RV協会くるま旅の施設ページで区画・料金・電源・水道を確認。座標はWikipedia。')

const shirahamaSpot = rvSpot({
  spot_id: 'spot-rv-shirahama', name: 'RVパーク南房総・白浜', name_kana: 'あーるぶいぱーく みなみぼうそう しらはま',
  prefecture: '千葉県', city: '南房総市', address: '千葉県南房総市白浜町滝口9240番地', latitude: 34.90622, longitude: 139.87739, elevation_m: 12,
  business_status: '道の駅白浜野島崎に併設（道の駅は2025年6月に登録取消し）。年末年始は利用不可。予約は3日前17:00まで。',
  price_min: 1500, price_max: 2550,
  price_notes: '1泊1台1,500円。電源は別料金（1泊1,000円、電源ありの合計は資料により2,550円の案内もあり）。ゴミ処理は料金に含む。',
  parking_capacity: 3, check_in: '9:00〜16:00', check_out: '9:00〜16:00（24時間単位）', phone: '0470-38-5519',
  official_url: 'https://www.kurumatabi.com/park/rvpark/661.html', last_verified_at: V,
})
const shirahamaSource = rvSource(shirahamaSpot, 'rv-661', '日本RV協会くるま旅の施設ページで区画・料金・電源を確認。道の駅の登録取消しは千葉県の道の駅資料による。座標はWikipedia。')

const hotaSpot = rvSpot({
  spot_id: 'spot-rv-hota', name: 'RVパーク 道の駅保田小附属ようちえん', name_kana: 'あーるぶいぱーく みちのえき ほたしょう ふぞくようちえん',
  prefecture: '千葉県', city: '鋸南町', address: '千葉県安房郡鋸南町保田724', latitude: 35.14358, longitude: 139.84394, elevation_m: 15,
  business_status: '都市交流施設・道の駅保田小学校（附属ようちえん側）に併設。予約は電話のみ。区画数は資料により1〜2台と異なる。',
  price_min: 3500, price_max: 3500,
  price_notes: '1泊1枠3,500円。電源・水道・ゴミ処理と、里の小湯の入浴が料金に含まれる。',
  parking_capacity: 2, check_in: '12:00〜17:00', check_out: '〜10:00', phone: '0470-50-1238',
  official_url: 'https://www.kurumatabi.com/park/rvpark/1295.html', last_verified_at: V,
})
const hotaSource = rvSource(hotaSpot, 'rv-1295', '日本RV協会くるま旅の施設ページで料金・電源・入浴を確認。区画数は施設側案内の2枠を採用（くるま旅ページは1台表記）。座標はWikipedia。')

const yotsuyaSpot = rvSpot({
  spot_id: 'spot-rv-yotsuya', name: 'くるま旅パーク 東京都新宿四谷3丁目', name_kana: 'くるまたびぱーく とうきょうとしんじゅくよつやさんちょうめ',
  prefecture: '東京都', city: '新宿区', address: '東京都新宿区左門町11-1', latitude: 35.686, longitude: 139.7192,
  business_status: '四ツ谷YSビル駐車場の1台分。座標は左門町11番地付近の概算。', price_min: 5500, price_max: 6000,
  price_notes: 'プレミアム会員5,500円、一般・スタンダード会員6,000円。電源（AC100V）は無料。ゴミ処理は現地相談（有料）。予約は電話のみ。',
  parking_capacity: 1, check_in: '15:00〜19:00', check_out: '〜11:00', phone: '090-2475-4456',
  official_url: 'https://www.kurumatabi.com/park/kurumatabipark/1416.html', last_verified_at: V,
})
const yotsuyaSource = rvSource(yotsuyaSpot, 'park-1416', '日本RV協会くるま旅の施設ページで料金・電源・予約方法を確認。座標は概算。')

const shinonomeSpot = rvSpot({
  spot_id: 'spot-rv-lawson-shinonome', name: 'コンビニRVパーク ローソン 江東東雲店', name_kana: 'こんびにあーるぶいぱーく ろーそん こうとうしののめてん',
  prefecture: '東京都', city: '江東区', address: '東京都江東区東雲2-3-22', latitude: 35.64217, longitude: 139.800431,
  business_status: 'ローソン江東東雲店の専用区画。予約はRV-Park.jpのWEB予約のみ。店舗への直接の問い合わせは不可。',
  price_min: 2500, price_max: 2500,
  price_notes: '1泊2,500円。電源は無料。支払いはクレジットカード。くるま旅ページの住所表記（2-23-22）は店舗の実住所（2-3-22）と異なるため実住所で登録。',
  parking_capacity: 1, check_in: '15:00〜22:00', check_out: '〜10:00', phone: '',
  official_url: 'https://www.kurumatabi.com/park/rvpark/1919.html', last_verified_at: V,
})
const shinonomeSource = rvSource(shinonomeSpot, 'rv-1919', '日本RV協会くるま旅の施設ページで料金・電源・予約方法を確認。住所と座標は店舗情報（NAVITIME）による。')

const metsaSpot = rvSpot({
  spot_id: 'spot-rv-metsa', name: 'メッツァRVパーク', name_kana: 'めっつぁあーるぶいぱーく',
  prefecture: '埼玉県', city: '飯能市', address: '埼玉県飯能市宮沢327-6', latitude: 35.872343, longitude: 139.331139,
  business_status: 'メッツァビレッジ（宮沢湖）の駐車場。予約はWEBのみ。チェックイン後の途中出庫は不可。',
  price_min: 3500, price_max: 6000,
  price_notes: '時期により変動。電源なし3,500〜5,000円、電源あり4,000〜6,000円。ゴミ処理は有料（袋1枚500円）。隣接の宮沢湖温泉 喜楽里 別邸は別料金。',
  parking_capacity: null, check_in: '14:00〜17:30', check_out: '6:00〜10:00', phone: '0570-03-1066',
  official_url: 'https://www.kurumatabi.com/park/rvpark/1082.html', last_verified_at: V,
})
const metsaSource = rvSource(metsaSpot, 'rv-1082', '日本RV協会くるま旅の施設ページで料金・電源・予約方法を確認。座標はメッツァ公式の地点情報による。')

const yukarakuSpot = rvSpot({
  spot_id: 'spot-yy-yukaraku-hadano', name: '湯遊三昧 湯花楽 秦野店', name_kana: 'ゆうゆうざんまい ゆからく はだのてん',
  category: 'OTHER', prefecture: '神奈川県', city: '秦野市', address: '神奈川県秦野市平沢295-2', latitude: 35.375635, longitude: 139.196309, elevation_m: 153,
  business_status: '湯YOUパーク（温泉施設の駐車場で車中泊）。利用にはくるま旅クラブ会員証の提示が必要。予約は電話のみ。',
  price_min: 2000, price_max: 2000,
  price_notes: '1泊1台2,000円（税別）。入浴（湯花楽の入館料）は別途（大人平日770円）。電源は有料（1晩500円、先着1台のみ）。',
  parking_capacity: null, check_in: '16:00〜23:00', check_out: '〜10:00', phone: '0463-84-4126',
  official_url: 'https://www.kurumatabi.com/park/yypark/579.html', last_verified_at: V,
})
const yukarakuSource = rvSource(yukarakuSpot, 'yy-579', '日本RV協会くるま旅の湯YOUパーク施設ページで料金・電源・会員条件を確認。座標はNAVITIME。')

const ajigauraSpot = rvSpot({
  spot_id: 'spot-rv-ajigaura', name: 'RVパークあじがうら', name_kana: 'あーるぶいぱーく あじがうら',
  prefecture: '茨城県', city: 'ひたちなか市', address: '茨城県ひたちなか市磯崎町4625-2', latitude: 36.381883, longitude: 140.614755,
  business_status: '民宿満州屋の敷地内に併設。予約なしでも利用可。', price_min: 2500, price_max: 3000,
  price_notes: '基本2,500円、繁忙期3,000円（2026年1月に料金改定）。電源は別料金500円。ゴミ処理は料金に含む。施設内にシャワーあり。',
  parking_capacity: 4, check_in: '13:00〜22:00', check_out: '〜10:00', phone: '029-265-8151',
  official_url: 'https://www.kurumatabi.com/park/rvpark/570.html', last_verified_at: V,
})
const ajigauraSource = rvSource(ajigauraSpot, 'rv-570', '日本RV協会くるま旅の施設ページで区画・料金・電源・シャワーを確認。座標は同ページの地点情報による。')

export const verifiedListings = [
  { version: 8, spot: kuniSpot, sources: [kuniSource], facilities: [
    stationFacility(kuniSpot, kuniSource, 'POWER', null, null, '料金に含む'), stationFacility(kuniSpot, kuniSource, 'TOILET', true, null, '24時間利用可'),
    stationFacility(kuniSpot, kuniSource, 'GARBAGE', null, 500, '有料500円'), stationFacility(kuniSpot, kuniSource, 'ONSEN', null, null, '併設の応徳温泉くつろぎの湯（別料金）')] },
  { version: 8, spot: takumiSpot, sources: [takumiSource], facilities: [
    stationFacility(takumiSpot, takumiSource, 'POWER', null, null, '料金に含む（100V・20A）'), stationFacility(takumiSpot, takumiSource, 'TOILET', true, null, '24時間利用可'),
    stationFacility(takumiSpot, takumiSource, 'GARBAGE', null, null, '指定袋1つ分を含む'), stationFacility(takumiSpot, takumiSource, 'ONSEN', null, null, '奥平温泉遊神館の入浴券を含む')] },
  { version: 8, spot: yoshiokaSpot, sources: [yoshiokaSource], facilities: [
    stationFacility(yoshiokaSpot, yoshiokaSource, 'POWER', null, null, '料金に含む（100V・1500W）'), stationFacility(yoshiokaSpot, yoshiokaSource, 'TOILET', true, null, '24時間利用可'),
    { ...stationFacility(yoshiokaSpot, yoshiokaSource, 'GARBAGE', null, null, ''), availability: 'NO' as const, notes: 'ゴミは捨てられない' },
    stationFacility(yoshiokaSpot, yoshiokaSource, 'ONSEN', null, null, '敷地内のリバートピア吉岡（別料金）'), stationFacility(yoshiokaSpot, yoshiokaSource, 'WATER', null, null, '水道あり')] },
  { version: 8, spot: katashinaSpot, sources: [katashinaSource], facilities: [
    stationFacility(katashinaSpot, katashinaSource, 'POWER', null, null, '料金に含む（100V・20A）'), stationFacility(katashinaSpot, katashinaSource, 'TOILET', true, null, '24時間利用可'),
    stationFacility(katashinaSpot, katashinaSource, 'GARBAGE', null, null, '指定袋1つ分を含む'), stationFacility(katashinaSpot, katashinaSource, 'WATER', null, null, '水道あり')] },
  { version: 8, spot: shirahamaSpot, sources: [shirahamaSource], facilities: [
    stationFacility(shirahamaSpot, shirahamaSource, 'POWER', null, 1000, '別料金1泊1,000円'), stationFacility(shirahamaSpot, shirahamaSource, 'TOILET', true, null, '24時間利用可'),
    stationFacility(shirahamaSpot, shirahamaSource, 'GARBAGE', null, null, '料金に含む')] },
  { version: 8, spot: hotaSpot, sources: [hotaSource], facilities: [
    stationFacility(hotaSpot, hotaSource, 'POWER', null, null, '料金に含む'), stationFacility(hotaSpot, hotaSource, 'TOILET', true, null, '24時間利用可'),
    stationFacility(hotaSpot, hotaSource, 'GARBAGE', null, null, '料金に含む'), stationFacility(hotaSpot, hotaSource, 'WATER', null, null, '水道あり'),
    stationFacility(hotaSpot, hotaSource, 'ONSEN', null, null, '里の小湯の入浴が料金に含まれる')] },
  { version: 8, spot: yotsuyaSpot, sources: [yotsuyaSource], facilities: [
    stationFacility(yotsuyaSpot, yotsuyaSource, 'POWER', null, null, '無料（AC100V）'), stationFacility(yotsuyaSpot, yotsuyaSource, 'TOILET', true, null, '24時間利用可'),
    stationFacility(yotsuyaSpot, yotsuyaSource, 'GARBAGE', null, null, '現地相談（有料）')] },
  { version: 8, spot: shinonomeSpot, sources: [shinonomeSource], facilities: [
    stationFacility(shinonomeSpot, shinonomeSource, 'POWER', null, null, '無料'), stationFacility(shinonomeSpot, shinonomeSource, 'TOILET', true, null, '店舗トイレ（24時間営業）'),
    stationFacility(shinonomeSpot, shinonomeSource, 'GARBAGE', null, null, 'ゴミ処理あり')] },
  { version: 8, spot: metsaSpot, sources: [metsaSource], facilities: [
    stationFacility(metsaSpot, metsaSource, 'POWER', null, null, '電源あり区画は別料金帯'), stationFacility(metsaSpot, metsaSource, 'TOILET', true, null, '24時間利用可'),
    stationFacility(metsaSpot, metsaSource, 'GARBAGE', null, 500, '有料（袋1枚500円）')] },
  { version: 8, spot: yukarakuSpot, sources: [yukarakuSource], facilities: [
    stationFacility(yukarakuSpot, yukarakuSource, 'POWER', null, 500, '有料500円・先着1台のみ'), stationFacility(yukarakuSpot, yukarakuSource, 'ONSEN', null, null, '湯花楽の入浴（入館料は別途）')] },
  { version: 8, spot: ajigauraSpot, sources: [ajigauraSource], facilities: [
    stationFacility(ajigauraSpot, ajigauraSource, 'POWER', null, 500, '別料金500円'), stationFacility(ajigauraSpot, ajigauraSource, 'TOILET', true, null, '24時間利用可'),
    stationFacility(ajigauraSpot, ajigauraSource, 'GARBAGE', null, null, '料金に含む'), stationFacility(ajigauraSpot, ajigauraSource, 'SHOWER', null, null, '施設内にシャワーあり')] },
  ...lawsonListings,
  { version: 7, spot: otofuke, sources: [otofukeSource, otofukeLocation],
    facilities: [stationFacility(otofuke, otofukeSource, 'TOILET', true, null, '24時間利用可')] },
  { version: 7, spot: mashu, sources: [mashuSource, mashuLocation],
    facilities: [stationFacility(mashu, mashuSource, 'TOILET', true, null, '24時間利用可')] },
  { version: 7, spot: atsuta, sources: [atsutaSource, atsutaLocation], facilities: [] },
  { version: 3, spot: sattsuruSpot, sources: sattsuruSourceRows, facilities: [] },
  { version: 4, spot: kaikatsuSpot, sources: [kaikatsuSource], facilities: kaikatsuFacilities },
  { version: 7, spot: nanairoSpot, sources: [nanairoSource], facilities: [stationFacility(nanairoSpot, nanairoSource, 'TOILET', true, null, '24時間利用可'), stationFacility(nanairoSpot, nanairoSource, 'WIFI', null, null, '公衆無線LAN')] },
  { version: 7, spot: toyakoSpot, sources: [toyakoSource], facilities: [stationFacility(toyakoSpot, toyakoSource, 'TOILET', true, null, '24時間利用可')] },
  { version: 7, spot: akanSpot, sources: [akanSource], facilities: [stationFacility(akanSpot, akanSource, 'TOILET', true, null, '24時間利用可'), stationFacility(akanSpot, akanSource, 'ONSEN', null, 560, '併設「赤いベレー」丹頂の里温泉の日帰り入浴（大人560円）')] },
  { version: 7, spot: akanRvSpot, sources: [akanRvSource], facilities: [stationFacility(akanRvSpot, akanRvSource, 'POWER', null, 500, '電源利用は追加500円'), stationFacility(akanRvSpot, akanRvSource, 'TOILET', true, null, '道の駅のトイレは24時間利用可'), stationFacility(akanRvSpot, akanRvSource, 'GARBAGE', null, null, 'ゴミ処分料は料金に含む'), stationFacility(akanRvSpot, akanRvSource, 'ONSEN', null, null, '温泉入浴料1名分を料金に含む')] },
  { version: 7, spot: utoroSpot, sources: [utoroSource], facilities: [stationFacility(utoroSpot, utoroSource, 'TOILET', true, null, '24時間利用可')] },
]

/** 初期サンプルだった北海道3件の実データ（設計書 §13）。スポットIDはサンプル時代のものを引き継ぎ、個人記録を保持する。 */
export const asahikawaSpot: Spot = {
  spot_id: 'seed-sample-asahikawa', name: '道の駅 あさひかわ', name_kana: 'みちのえき あさひかわ',
  category: 'ROADSIDE_STATION', prefecture: '北海道', city: '旭川市',
  address: '北海道旭川市神楽4条6丁目1-12', latitude: 43.75992, longitude: 142.34853, elevation_m: 111,
  overnight_status: 'UNKNOWN', overnight_status_source: null, overnight_verified_at: null,
  business_status: '施設営業 9:00〜21:00（季節により変動）', price_min: null, price_max: null, price_notes: '',
  parking_capacity: 106, check_in: '', check_out: '', reservation_required: false,
  phone: '0166-61-2283', official_url: 'http://www.asahikawa-jibasan.com/', mapcode: '79 312 818',
  last_verified_at: V, created_at: T, updated_at: T, deleted_at: null,
}
export const asahikawaSource: SpotSource = {
  source_id: 'seed-source-sample-0', spot_id: asahikawaSpot.spot_id, source_type: 'OFFICIAL',
  external_id: 'michinoeki-01066', source_url: 'https://www.michi-no-eki.jp/stations/views/18851',
  source_name: '全国道の駅連絡会 道の駅「あさひかわ」', source_rating: null, source_updated_at: null,
  fetched_at: T, verified_at: V, attributes_json: '',
  notes: '所在地・駐車場・電話を連絡会と施設公式で確認。座標はWikipedia掲載値。車中泊可否の公式根拠は未確認のため未確認のまま。',
}
export const bieiSpot: Spot = {
  spot_id: 'seed-sample-biei', name: '道の駅 びえい「丘のくら」', name_kana: 'みちのえき びえい おかのくら',
  category: 'ROADSIDE_STATION', prefecture: '北海道', city: '美瑛町',
  address: '北海道上川郡美瑛町本町1丁目9-21', latitude: 43.59214, longitude: 142.46378, elevation_m: null,
  overnight_status: 'UNKNOWN', overnight_status_source: null, overnight_verified_at: null,
  business_status: '9:00〜18:00（6〜8月）／9:00〜17:00（3〜5月・9〜11月）／10:00〜17:00（12〜2月）。駐車場・トイレは24時間利用可',
  price_min: null, price_max: null, price_notes: '',
  parking_capacity: 23, check_in: '', check_out: '', reservation_required: false,
  phone: '0166-92-0920', official_url: 'http://www.hokkaido-michinoeki.jp/michinoeki/2854/', mapcode: '389 011 693',
  last_verified_at: V, created_at: T, updated_at: T, deleted_at: null,
}
export const bieiSource: SpotSource = {
  source_id: 'seed-source-sample-1', spot_id: bieiSpot.spot_id, source_type: 'OFFICIAL',
  external_id: 'michinoeki-01097', source_url: 'https://www.michi-no-eki.jp/stations/views/18882',
  source_name: '全国道の駅連絡会 道の駅「びえい「丘のくら」」', source_rating: null, source_updated_at: null,
  fetched_at: T, verified_at: V, attributes_json: '',
  notes: '所在地・駐車場・営業時間を連絡会と北の道の駅で確認。トイレ24時間・Wi-Fi・EV充電は施設案内による。車中泊可否の公式根拠は未確認のため未確認のまま。',
}
export const bieiFacilities: SpotFacility[] = [
  { facility_id: 'seed-fac-biei-toilet', spot_id: bieiSpot.spot_id, facility_type: 'TOILET', availability: 'YES', available_24h: true, fee: null, source_id: bieiSource.source_id, verified_at: V, notes: '24時間利用可（身障者用トイレ等は24時間対応ではない）' },
  { facility_id: 'seed-fac-biei-wifi', spot_id: bieiSpot.spot_id, facility_type: 'WIFI', availability: 'YES', available_24h: null, fee: null, source_id: bieiSource.source_id, verified_at: V, notes: 'Free Wi-Fi' },
  { facility_id: 'seed-fac-biei-ev', spot_id: bieiSpot.spot_id, facility_type: 'EV_CHARGER', availability: 'YES', available_24h: null, fee: null, source_id: bieiSource.source_id, verified_at: V, notes: 'EV充電スタンドあり' },
]
export const abashiriSpot: Spot = {
  spot_id: 'seed-sample-abashiri', name: '道の駅 流氷街道網走', name_kana: 'みちのえき りゅうひょうかいどうあばしり',
  category: 'ROADSIDE_STATION', prefecture: '北海道', city: '網走市',
  address: '北海道網走市南3条東4丁目5-1', latitude: 44.02206, longitude: 144.27392, elevation_m: 4,
  overnight_status: 'REST_ONLY', overnight_status_source: 'OFFICIAL', overnight_verified_at: V,
  business_status: '9:00〜18:00（4〜9月は〜18:30）。駐車場・トイレは24時間利用可',
  price_min: null, price_max: null, price_notes: '',
  parking_capacity: 122, check_in: '', check_out: '', reservation_required: false,
  phone: '0152-67-5007', official_url: 'https://hokkaido-michinoeki.jp/michinoeki/2986/', mapcode: '305 678 280',
  last_verified_at: V, created_at: T, updated_at: T, deleted_at: null,
}
export const abashiriSource: SpotSource = {
  source_id: 'seed-source-sample-2', spot_id: abashiriSpot.spot_id, source_type: 'OFFICIAL',
  external_id: 'michinoeki-01105', source_url: 'https://hokkaido-michinoeki.jp/michinoeki/2986/',
  source_name: '北の道の駅 道の駅「流氷街道網走」', source_rating: null, source_updated_at: null,
  fetched_at: T, verified_at: V, attributes_json: '',
  notes: '北の道の駅の駅ページに「休憩仮眠以外の宿泊を目的とした長時間駐車はお断り」と明示があるため休憩・仮眠のみと判定。所在地・駐車場は連絡会、トイレ24時間と無線LANは網走市公式で確認。',
}
export const abashiriFacilities: SpotFacility[] = [
  { facility_id: 'seed-fac-abashiri-toilet', spot_id: abashiriSpot.spot_id, facility_type: 'TOILET', availability: 'YES', available_24h: true, fee: null, source_id: abashiriSource.source_id, verified_at: V, notes: '24時間利用可' },
  { facility_id: 'seed-fac-abashiri-wifi', spot_id: abashiriSpot.spot_id, facility_type: 'WIFI', availability: 'YES', available_24h: null, fee: null, source_id: abashiriSource.source_id, verified_at: V, notes: '館内無料無線LAN' },
]

/** 既存端末の未編集サンプルを実データへ置き換えるための移行データ（設計書 §13） */
export const sampleReplacements = [
  { spot: asahikawaSpot, sources: [asahikawaSource], facilities: [] as SpotFacility[] },
  { spot: bieiSpot, sources: [bieiSource], facilities: bieiFacilities },
  { spot: abashiriSpot, sources: [abashiriSource], facilities: abashiriFacilities },
]

/**
* 初期データ。
* - 王子神谷は Roadtrips の実データ（出典を spot_sources に明記）。
* - 北海道の3件は出典付きの実データ（設計書 §13 でサンプルから置き換え）。
* 道の駅は掲載だけでは車中泊可と判定しないため、公式根拠のないものは UNKNOWN。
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
asahikawaSpot,
bieiSpot,
abashiriSpot,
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
asahikawaSource,
bieiSource,
abashiriSource,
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
data.spot_facilities.push(...bieiFacilities, ...abashiriFacilities)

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
personal_note: '北海道旅行の候補です。',
tonight_date: null,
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

