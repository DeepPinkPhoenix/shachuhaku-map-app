import { describe, expect, it } from 'vitest'
import {
  OVERNIGHT_LABELS,
  PIN_STYLES,
  applyTonight,
  classifyDuplicate,
  emptyData,
  filterSpots,
  isLawsonSpot,
  freshnessWarning,
  isStaleFxtecInfo,
  googleMapsDirectionsUrl,
  googleMapsPlaceUrl,
  officialUrlLabel,
  hasProhibitionMemo,
  isClosedSpot,
  categoryByName,
  isJrvaFacilityUrl,
  haversineMeters,
  LIST_PAGE_SIZE,
  pageSpots,
  makeBackup,
  overallScore,
  pinStyle,
  priceLabel,
  seedSourceSites,
  sortSpotsByDistance,
  tonightSpotId,
  compareDatasetVersions,
  parseDataset,
  parseDatasetVersionFile,
  planDatasetSync,
  planMarkerDiff,
  validateBackup,
  validateSpotEntry,
  withSeededSourceSites,
  type MySpot,
  type SourceSite,
  type Spot,
  type StayScores,
} from './model'
import { seedData } from './seed'

const noScores: StayScores = {
  quietness_score: null,
  flatness_score: null,
  toilet_score: null,
  safety_score: null,
  congestion_score: null,
  comfort_score: null,
  convenience_score: null,
}

describe('overallScore', () => {
  it('全項目 null なら null', () => {
    expect(overallScore(noScores)).toBeNull()
  })
  it('全項目 5 なら 100、全項目 1 なら 20', () => {
    const all = (v: number): StayScores => ({
      quietness_score: v,
      flatness_score: v,
      toilet_score: v,
      safety_score: v,
      congestion_score: v,
      comfort_score: v,
      convenience_score: v,
    })
    expect(overallScore(all(5))).toBe(100)
    expect(overallScore(all(1))).toBe(20)
  })
  it('未評価項目は重みから外して再正規化する（静粛性のみ5 → 100）', () => {
    expect(overallScore({ ...noScores, quietness_score: 5 })).toBe(100)
    expect(overallScore({ ...noScores, quietness_score: 1 })).toBe(20)
  })
  it('重みが効く：静粛性25%・平坦性20%・トイレ20%が低いと総合も下がる', () => {
    const scores: StayScores = {
      quietness_score: 1,
      flatness_score: 1,
      toilet_score: 1,
      safety_score: 5,
      congestion_score: 5,
      comfort_score: 5,
      convenience_score: 5,
    }
    // 加重平均 = (0.25+0.20+0.20)*1 + (0.15+0.05+0.10+0.05)*5 = 0.65 + 1.75 = 2.4 → 48
    expect(overallScore(scores)).toBe(48)
  })
})

describe('classifyDuplicate', () => {
  const base = {
    name: '道の駅 テスト',
    address: '北海道旭川市テスト1-1',
    category: 'ROADSIDE_STATION' as const,
    latitude: 43.77,
    longitude: 142.365,
  }

  it('同一サイト・同一外部IDは same-source', () => {
    const verdict = classifyDuplicate(
      { ...base, sources: [{ source_type: 'ROADTRIPS', external_id: '999' }] },
      { ...base, latitude: 44.5, longitude: 143.5, source_type: 'ROADTRIPS', external_id: '999' },
    )
    expect(verdict).toBe('same-source')
  })

  it('名称・住所・区分の一致は exact-match', () => {
    const verdict = classifyDuplicate(base, { ...base, latitude: 44.5, longitude: 143.5 })
    expect(verdict).toBe('exact-match')
  })

  it('座標100m以内＋名称類似は needs-confirmation（自動統合しない）', () => {
    // 約50m北
    const verdict = classifyDuplicate(base, { ...base, latitude: 43.77045, address: '住所が違う町2-2' })
    expect(verdict).toBe('needs-confirmation')
  })

  it('座標が近くても名称が全く違えば none', () => {
    const verdict = classifyDuplicate(base, {
      ...base,
      name: '全然別の施設アルファ',
      address: '北海道旭川市別町9-9',
      latitude: 43.77045,
    })
    expect(verdict).toBe('none')
  })

  it('同一敷地の道の駅と併設RVパークは separate-site（別スポット）', () => {
    const verdict = classifyDuplicate(base, {
      ...base,
      name: '道の駅 テスト RVパーク',
      category: 'RV_PARK',
      latitude: 43.77045,
    })
    expect(verdict).toBe('separate-site')
  })

  it('遠く離れた別施設は none', () => {
    const verdict = classifyDuplicate(base, { ...base, name: '道の駅 遠方', latitude: 44.5, longitude: 143.5 })
    expect(verdict).toBe('none')
  })
})

describe('haversineMeters', () => {
  it('緯度0.001度は約111m', () => {
    const d = haversineMeters(35, 139, 35.001, 139)
    expect(d).toBeGreaterThan(105)
    expect(d).toBeLessThan(118)
  })
})

describe('freshnessWarning', () => {
  it('2022年の情報源は2026年時点で「4年以上未確認」', () => {
    const warning = freshnessWarning(
      { last_verified_at: null, overnight_verified_at: null },
      [{ source_updated_at: '2022-10-19', verified_at: null, source_name: '全国車中泊マップ' }],
      new Date('2026-12-10T00:00:00+09:00'),
    )
    expect(warning).toBe('4年以上未確認')
  })
  it('1年未満なら警告なし', () => {
    const warning = freshnessWarning(
      { last_verified_at: '2026-06-01', overnight_verified_at: null },
      [],
      new Date('2026-12-10T00:00:00+09:00'),
    )
    expect(warning).toBeNull()
  })
  it('日付がなければ null', () => {
    expect(freshnessWarning({ last_verified_at: null, overnight_verified_at: null }, [])).toBeNull()
  })
})

describe('isStaleFxtecInfo', () => {
  const fx = (d: string) => ({ source_type: 'FXTEC' as const, source_updated_at: d, verified_at: null, source_name: '全国車中泊マップ' })
  it('2022年より前のFXTECのみなら古い', () => {
    expect(isStaleFxtecInfo([fx('2021-05-01')])).toBe(true)
  })
  it('新しい確認があれば古くない', () => {
    expect(isStaleFxtecInfo([fx('2021-05-01'),
      { source_type: 'OFFICIAL' as const, source_updated_at: null, verified_at: '2026-12-12', source_name: '公式' }])).toBe(false)
  })
  it('国土地理院の住所補完は鮮度に含めない', () => {
    expect(isStaleFxtecInfo([fx('2020-01-01'),
      { source_type: 'OFFICIAL' as const, source_updated_at: null, verified_at: '2026-12-12', source_name: '国土地理院 逆ジオコーダ' }])).toBe(true)
  })
  it('2022年以降のFXTECは古くない', () => {
    expect(isStaleFxtecInfo([fx('2023-01-01')])).toBe(false)
  })
})

const makeSpot = (overrides: Partial<Spot>): Spot => ({
  spot_id: 'spot-x',
  name: 'テストスポット',
  name_kana: '',
  category: 'ROADSIDE_STATION',
  prefecture: '北海道',
  city: '',
  address: '北海道テスト市1-1',
  latitude: 43.0,
  longitude: 141.0,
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
  created_at: '2026-12-10T00:00:00+09:00',
  updated_at: '2026-12-10T00:00:00+09:00',
  deleted_at: null,
  ...overrides,
})

describe('filterSpots', () => {
  const cheap = makeSpot({ spot_id: 'cheap', name: '格安パーク', price_min: 1000, price_max: 2000, elevation_m: 800, overnight_status: 'ALLOWED' })
  const pricey = makeSpot({ spot_id: 'pricey', name: '高級パーク', price_min: 6000, price_max: 8000, elevation_m: 100, overnight_status: 'ALLOWED' })
  const unknownPrice = makeSpot({ spot_id: 'unknown-price', name: '道の駅 サンプル', price_min: null, price_max: null, elevation_m: null, overnight_status: 'UNKNOWN' })
  const prohibited = makeSpot({ spot_id: 'prohibited', name: '禁止パーク', price_min: 0, elevation_m: 300, overnight_status: 'PROHIBITED' })
  const all = [cheap, pricey, unknownPrice, prohibited]
  const ids = (spots: Spot[]) => spots.map((s) => s.spot_id)

  it('条件なしでは論理削除以外すべて通す', () => {
    const deleted = makeSpot({ spot_id: 'deleted', deleted_at: '2026-12-10T00:00:00+09:00' })
    expect(ids(filterSpots([...all, deleted], [], {}))).toEqual(['cheap', 'pricey', 'unknown-price', 'prohibited'])
  })

  it('料金上限は price_min と比較し、上限を超えるスポットを外す', () => {
    expect(ids(filterSpots(all, [], { priceMax: 5000 }))).toContain('cheap')
    expect(ids(filterSpots(all, [], { priceMax: 5000 }))).not.toContain('pricey')
  })

  it('料金不明（price_min が null）のスポットは料金上限があっても除外しない', () => {
    expect(ids(filterSpots(all, [], { priceMax: 5000 }))).toContain('unknown-price')
    expect(priceLabel(unknownPrice)).toBe('料金不明')
  })

  it('最低標高フィルタ: 条件を満たすスポットだけを通す', () => {
    expect(ids(filterSpots(all, [], { minElevation: 500 }))).toEqual(['cheap'])
    // 未指定・0 のときは標高不明も含めすべて通す
    expect(ids(filterSpots(all, [], { minElevation: 0 }))).toHaveLength(4)
    expect(ids(filterSpots(all, [], {}))).toHaveLength(4)
  })

  it('車中泊可・条件付き可のみ（allowedOnly）は ALLOWED と CONDITIONAL を通す（§71）', () => {
    const conditional = makeSpot({ spot_id: 'conditional', overnight_status: 'CONDITIONAL' })
    expect(ids(filterSpots([...all, conditional], [], { allowedOnly: true }))).toEqual(['cheap', 'pricey', 'conditional'])
  })

  it('可否フィルターは UNKNOWN と PROHIBITED を混同しない', () => {
    expect(ids(filterSpots(all, [], { status: 'UNKNOWN' }))).toEqual(['unknown-price'])
    expect(ids(filterSpots(all, [], { status: 'PROHIBITED' }))).toEqual(['prohibited'])
    expect(OVERNIGHT_LABELS.UNKNOWN).not.toBe(OVERNIGHT_LABELS.PROHIBITED)
  })

  it('設備フィルターは YES のスポットだけを通す（UNKNOWN は通さない）', () => {
    const facilities = [
      { spot_id: 'cheap', facility_type: 'TOILET' as const, availability: 'YES' as const },
      { spot_id: 'pricey', facility_type: 'TOILET' as const, availability: 'UNKNOWN' as const },
    ]
    expect(ids(filterSpots(all, facilities, { facilityTypes: ['TOILET'] }))).toEqual(['cheap'])
  })

  it('かな検索はカタカナ入力でも読み仮名に一致する（設計書 §64）', () => {
    const spot = makeSpot({ spot_id: 'kana', name: '道の駅 あさひかわ', name_kana: 'みちのえき あさひかわ' })
    expect(ids(filterSpots([spot], [], { query: 'ミチノエキ' }))).toEqual(['kana'])
    expect(ids(filterSpots([spot], [], { query: 'みちのえき' }))).toEqual(['kana'])
  })

  it('名称検索・区分・都道府県で絞り込める', () => {
    expect(ids(filterSpots(all, [], { query: '格安' }))).toEqual(['cheap'])
    expect(ids(filterSpots(all, [], { category: 'CAMPSITE' }))).toEqual([])
    expect(ids(filterSpots(all, [], { prefecture: '東京都' }))).toEqual([])
    expect(ids(filterSpots(all, [], { prefecture: '北海道' }))).toHaveLength(4)
  })
})

describe('sortSpotsByDistance', () => {
  it('現在地に近い順に並び、距離が昇順になる', () => {
    const near = makeSpot({ spot_id: 'near', latitude: 43.001, longitude: 141.0 })
    const mid = makeSpot({ spot_id: 'mid', latitude: 43.05, longitude: 141.0 })
    const far = makeSpot({ spot_id: 'far', latitude: 44.0, longitude: 141.0 })
    const sorted = sortSpotsByDistance([far, near, mid], { latitude: 43.0, longitude: 141.0 })
    expect(sorted.map((s) => s.spot.spot_id)).toEqual(['near', 'mid', 'far'])
    expect(sorted[0].distance_m).toBeLessThan(sorted[1].distance_m)
    expect(sorted[1].distance_m).toBeLessThan(sorted[2].distance_m)
  })
  it('元配列の順序を変更しない', () => {
    const a = makeSpot({ spot_id: 'a', latitude: 44.0, longitude: 141.0 })
    const b = makeSpot({ spot_id: 'b', latitude: 43.001, longitude: 141.0 })
    const input = [a, b]
    sortSpotsByDistance(input, { latitude: 43.0, longitude: 141.0 })
    expect(input.map((s) => s.spot_id)).toEqual(['a', 'b'])
  })
})

describe('pinStyle / googleMapsDirectionsUrl', () => {
  it('5つの可否で色と文字がすべて異なる（色だけに依存しない）', () => {
    const styles = Object.values(PIN_STYLES)
    expect(new Set(styles.map((s) => s.color)).size).toBe(5)
    expect(new Set(styles.map((s) => s.letter)).size).toBe(5)
    expect(pinStyle('UNKNOWN').letter).not.toBe(pinStyle('PROHIBITED').letter)
  })
  it('Googleマップ表示URLは名称と所在地から組み立てる', () => {
    expect(googleMapsPlaceUrl({ name: '道の駅 摩周温泉', prefecture: '北海道', city: '弟子屈町', latitude: 43.5, longitude: 144.5 })).toBe(
      `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent('道の駅 摩周温泉 北海道 弟子屈町')}`,
    )
  })
  it('リンクボタンの表示はリンク先で切り替える（設計書 §53）', () => {
    expect(officialUrlLabel('https://syachuhaku.fxtec.info/spot/1')).toBe('情報源ページ')
    expect(officialUrlLabel('https://roadtrips.jp/spot/1')).toBe('情報源ページ')
    expect(officialUrlLabel('https://web.rv-park.jp/park/1')).toBe('予約ページ')
    expect(officialUrlLabel('https://www.kaikatsu.jp/shop/1')).toBe('公式サイト')
    expect(officialUrlLabel('https://example.com/fxtec.info')).toBe('公式サイト')
  })
  it('区分は名称に寄せる（設計書 §55）', () => {
    expect(categoryByName('RVパークはこだて緑園通', 'CAR_STAY')).toBe('RV_PARK')
    expect(categoryByName('道の駅 南きよさと（RVパーク併設）', 'ROADSIDE_STATION')).toBe('RV_PARK')
    expect(categoryByName('RVパークオートキャンプ場米三郎', 'CAR_STAY')).toBe('RV_PARK')
    expect(categoryByName('仲洞爺キャンプ場', 'CAR_STAY')).toBe('CAMPSITE')
    expect(categoryByName('道の駅 うらほろ、うらほろ森林公園、有料キャンプ場', 'ROADSIDE_STATION')).toBe('ROADSIDE_STATION')
    expect(categoryByName('多和平展望台（キャンプ有料）', 'PARKING')).toBe('PARKING')
    expect(categoryByName('無料駐車場', 'PARKING')).toBe('PARKING')
  })
  it('日本RV協会の認定施設ページURLを判定する（設計書 §55）', () => {
    expect(isJrvaFacilityUrl('https://www.kurumatabi.com/park/rvpark/686.html')).toBe(true)
    expect(isJrvaFacilityUrl('https://web.rv-park.jp/spaces/detail/512')).toBe(true)
    expect(isJrvaFacilityUrl('https://syachuhaku.fxtec.info/MAP/kantou.htm')).toBe(false)
    expect(isJrvaFacilityUrl('https://example.com/kurumatabi.com')).toBe(false)
    expect(isJrvaFacilityUrl('')).toBe(false)
  })
  it('外部ナビURLは緯度経度から組み立てる', () => {
    expect(googleMapsDirectionsUrl({ latitude: 35.765, longitude: 139.731 })).toBe(
      'https://www.google.com/maps/dir/?api=1&destination=35.765,139.731',
    )
  })
})

describe('バックアップ往復（お気に入りの保持）', () => {
  it('makeBackup → validateBackup で my_spots のお気に入りが保持される', () => {
    const data = emptyData()
    const spot = makeSpot({ spot_id: 'fav-spot', name: 'お気に入りスポット' })
    data.spots.push(spot)
    data.my_spots.push({
      spot_id: 'fav-spot',
      is_candidate: true,
      is_favorite: true,
      is_excluded: false,
      priority: null,
      personal_note: '静かだった',
      tonight_date: null,
      created_at: '2026-12-10T00:00:00+09:00',
      updated_at: '2026-12-10T00:00:00+09:00',
      deleted_at: null,
    })
    const restored = validateBackup(JSON.parse(makeBackup(data)))
    expect(restored.spots).toHaveLength(1)
    expect(restored.my_spots).toHaveLength(1)
    expect(restored.my_spots[0].is_favorite).toBe(true)
    expect(restored.my_spots[0].is_candidate).toBe(true)
    expect(restored.my_spots[0].personal_note).toBe('静かだった')
  })
})

describe('seedSourceSites / withSeededSourceSites', () => {
  const T = '2026-12-10T00:00:00+09:00'
  it('主要情報源2件を、種別コードを site_id として返す', () => {
    const sites = seedSourceSites(T)
    expect(sites).toHaveLength(2)
    expect(sites.map((s) => s.site_id)).toEqual(['ROADTRIPS', 'FXTEC'])
    for (const s of sites) {
      expect(s.source_type).toBe(s.site_id)
      expect(s.name).not.toBe('')
      expect(s.top_url).toMatch(/^https:\/\//)
      expect(s.created_at).toBe(T)
      expect(s.updated_at).toBe(T)
      expect(s.deleted_at).toBeNull()
    }
    expect(sites[0].map_url).toBeNull()
    expect(sites[0].top_url).toBe('https://roadtrips.jp/spot/')
    expect(sites[1].top_url).toBe('https://syachuhaku.fxtec.info/')
    expect(sites[1].map_url).toContain('syachuhaku.fxtec.info/index.php')
  })
  it('空のときだけシードし、再適用しても増えない（冪等）', () => {
    const once = withSeededSourceSites([], T)
    expect(once).toHaveLength(2)
    const twice = withSeededSourceSites(once, T)
    expect(twice).toBe(once)
    expect(twice).toHaveLength(2)
  })
  it('既存の行があればそのまま返す', () => {
    const existing = seedSourceSites(T).slice(0, 1)
    expect(withSeededSourceSites(existing, T)).toBe(existing)
  })
})

describe('validateBackup', () => {
  const valid = {
    app: 'shachuhaku-map',
    version: 1,
    data: {
      spots: [],
      spot_sources: [],
      spot_facilities: [],
      my_spots: [],
      stay_logs: [],
      stay_photos: [],
      nearby_places: [],
      trips: [],
      trip_spots: [],
    },
  }
  it('正しいバックアップを通す', () => {
    expect(validateBackup(valid).spots).toEqual([])
  })
  it('別アプリのバックアップを拒否する', () => {
    expect(() => validateBackup({ ...valid, app: 'visited-map' })).toThrow()
  })
  it('不正な区分のスポットを拒否する', () => {
    const bad = JSON.parse(JSON.stringify(valid)) as { data: { spots: unknown[] } }
    bad.data.spots = [
      { spot_id: 'x', name: 'x', category: 'NOPE', latitude: 0, longitude: 0, overnight_status: 'UNKNOWN' },
    ]
    expect(() => validateBackup(bad)).toThrow()
  })
  it('source_sites が無い旧バックアップも通し、空配列として扱う', () => {
    const data = validateBackup(valid)
    expect(data.source_sites).toEqual([])
  })
  it('source_sites の正しい行を通す', () => {
    const withSites = JSON.parse(JSON.stringify(valid)) as { data: { source_sites: SourceSite[] } }
    withSites.data.source_sites = seedSourceSites('2026-12-10T00:00:00+09:00')
    const data = validateBackup(withSites)
    expect(data.source_sites.map((s) => s.site_id)).toEqual(['ROADTRIPS', 'FXTEC'])
  })
  it('source_sites に不正な行があれば全体を拒否する', () => {
    const bad = JSON.parse(JSON.stringify(valid)) as { data: { source_sites: unknown[] } }
    bad.data.source_sites = [
      {
        site_id: 'ROADTRIPS',
        name: 'Roadtrips（車中泊マップ）',
        top_url: 'https://roadtrips.jp/spot/',
        map_url: null,
        source_type: 'NOPE',
        notes: '',
        created_at: '2026-12-10T00:00:00+09:00',
        updated_at: '2026-12-10T00:00:00+09:00',
        deleted_at: null,
      },
    ]
    expect(() => validateBackup(bad)).toThrow()
  })
  it('source_sites の site_id 重複を拒否する', () => {
    const bad = JSON.parse(JSON.stringify(valid)) as { data: { source_sites: SourceSite[] } }
    const row = seedSourceSites('2026-12-10T00:00:00+09:00')[0]
    bad.data.source_sites = [row, { ...row }]
    expect(() => validateBackup(bad)).toThrow()
  })
  it('重複した (source_type, external_id) を拒否する', () => {
    const bad = JSON.parse(JSON.stringify(valid)) as { data: { spot_sources: unknown[] } }
    bad.data.spot_sources = [
      { source_id: 'a', spot_id: 's', source_type: 'ROADTRIPS', external_id: '1' },
      { source_id: 'b', spot_id: 's', source_type: 'ROADTRIPS', external_id: '1' },
    ]
    expect(() => validateBackup(bad)).toThrow()
  })
})

describe('validateSpotEntry（設計書 §10）', () => {
  const base = { name: 'テストスポット', latitude: 35.0, longitude: 139.0, official_url: '', overnight_status: 'UNKNOWN' as const, overnight_status_source: null, overnight_verified_at: null, last_verified_at: null }
  it('未確認なら根拠なしで保存できる', () => {
    expect(validateSpotEntry(base)).toBeNull()
  })
  it('可否を付けたら根拠が必須', () => {
    expect(validateSpotEntry({ ...base, overnight_status: 'ALLOWED' })).toMatch(/根拠/)
  })
  it('根拠があっても可否確認日が必須', () => {
    expect(validateSpotEntry({ ...base, overnight_status: 'ALLOWED', overnight_status_source: 'OFFICIAL' })).toMatch(/確認日/)
  })
  it('根拠と確認日があれば通る', () => {
    expect(validateSpotEntry({ ...base, overnight_status: 'CONDITIONAL', overnight_status_source: 'ROADTRIPS', overnight_verified_at: '2026-12-10' })).toBeNull()
  })
  it('不正な出典URLを拒否する', () => {
    expect(validateSpotEntry(base, { source_type: 'ROADTRIPS', source_url: 'javascript:alert(1)', external_id: '', source_updated_at: '' })).toMatch(/出典URL/)
    expect(validateSpotEntry(base, { source_type: 'ROADTRIPS', source_url: 'https://roadtrips.jp/spot/', external_id: '1', source_updated_at: '2026-12-01' })).toBeNull()
  })
  it('座標未入力（0,0）と不正な公式URLを拒否する（設計書 §64）', () => {
    expect(validateSpotEntry({ ...base, latitude: 0, longitude: 0 })).toMatch(/緯度・経度/)
    expect(validateSpotEntry({ ...base, latitude: 91 })).toMatch(/緯度・経度/)
    expect(validateSpotEntry({ ...base, official_url: 'javascript:alert(1)' })).toMatch(/公式URL/)
  })
  it('不正な日付形式を拒否する', () => {
    expect(validateSpotEntry({ ...base, last_verified_at: '2026/12/10' })).toMatch(/最終確認日/)
  })
})

describe('isLawsonSpot（設計書 §15）', () => {
  it('名称にローソンを含むスポットだけが対象', () => {
    expect(isLawsonSpot({ name: 'コンビニRVパーク ローソン一宮東浪見店' })).toBe(true)
    expect(isLawsonSpot({ name: '道の駅 あさひかわ' })).toBe(false)
    expect(isLawsonSpot({ name: 'RVパーク 阿寒丹頂の里' })).toBe(false)
  })
})

describe('今夜の宿（設計書 §16）', () => {
  const mine = (spot_id: string, tonight_date: string | null): MySpot => ({
    spot_id, is_candidate: false, is_favorite: false, is_excluded: false, priority: null,
    personal_note: '', tonight_date, created_at: '2026-12-10T00:00:00+09:00', updated_at: '2026-12-10T00:00:00+09:00', deleted_at: null,
  })
  it('当日の指定だけが有効で、翌日の指定は無効', () => {
    expect(tonightSpotId([mine('a', '2026-12-10')], '2026-12-10')).toBe('a')
    expect(tonightSpotId([mine('a', '2026-12-09')], '2026-12-10')).toBeNull()
  })
  it('設定すると他の指定は解除され、行がなければ作られる', () => {
    const next = applyTonight([mine('a', '2026-12-10')], 'b', '2026-12-10', '2026-12-10T10:00:00+09:00')
    expect(next.find((m) => m.spot_id === 'a')?.tonight_date).toBeNull()
    expect(next.find((m) => m.spot_id === 'b')?.tonight_date).toBe('2026-12-10')
    expect(tonightSpotId(next, '2026-12-10')).toBe('b')
  })
  it('null で全件解除される', () => {
    const next = applyTonight([mine('a', '2026-12-10')], null, '2026-12-10', '2026-12-10T10:00:00+09:00')
    expect(tonightSpotId(next, '2026-12-10')).toBeNull()
  })
  it('旧バックアップ（tonight_dateなし）も読み込める', () => {
    const data = seedData()
    const backup = JSON.parse(makeBackup(data)) as { data: { my_spots: Record<string, unknown>[] } }
    for (const row of backup.data.my_spots) delete row.tonight_date
    expect(validateBackup(backup).my_spots.every((m) => m.tonight_date === null)).toBe(true)
  })
})

describe('データセット（設計書 §17）', () => {
  const makeDataset = () => {
    const data = seedData()
    return {
      app: 'shachuhaku-map-dataset',
      dataset_version: '20261210-1',
      generated_at: '2026-12-10T00:00:00+09:00',
      data: { spots: data.spots, spot_sources: data.spot_sources, spot_facilities: data.spot_facilities },
    }
  }
  it('正しいデータセットを検証して取り出せる', () => {
    const parsed = parseDataset(makeDataset())
    expect(parsed.spots.length).toBeGreaterThan(0)
    expect(parsed.dataset_version).toBe('20261210-1')
  })
  it('版数の形式が違うものは拒否する', () => {
    expect(() => parseDataset({ ...makeDataset(), dataset_version: 'v1' })).toThrow()
    expect(() => parseDataset({ ...makeDataset(), app: 'visited-map' })).toThrow()
  })
  it('版数の新旧は日付→通番の順で比べる', () => {
    expect(compareDatasetVersions('20261210-2', '20261210-1')).toBeGreaterThan(0)
    expect(compareDatasetVersions('20261211-1', '20261210-9')).toBeGreaterThan(0)
    expect(compareDatasetVersions('20261210-1', '20261210-1')).toBe(0)
  })
  it('重複統合では個人記録を残る側へ付け替える（設計書 §51）', () => {
    const data = seedData()
    const dataset = parseDataset(makeDataset())
    const [to, from] = dataset.spots
    const merged = parseDataset({
      ...makeDataset(),
      dataset_version: '20261210-2',
      spot_merges: [{ from_spot_id: from.spot_id, to_spot_id: to.spot_id }],
      data: {
        spots: dataset.spots.map((s) => (s.spot_id === from.spot_id ? { ...s, deleted_at: '2026-12-10T00:00:00+09:00' } : s)),
        spot_sources: dataset.spot_sources.filter((s) => s.spot_id !== from.spot_id),
        spot_facilities: dataset.spot_facilities.filter((f) => f.spot_id !== from.spot_id),
      },
    })
    const base = { is_candidate: false, is_favorite: false, is_excluded: false, priority: null, personal_note: '', tonight_date: null, created_at: '2026-12-10T00:00:00+09:00', updated_at: '2026-12-10T00:00:00+09:00', deleted_at: null }
    data.my_spots = [
      { ...base, spot_id: from.spot_id, is_favorite: true, personal_note: '消える側のメモ', tonight_date: '2026-12-10' },
      { ...base, spot_id: to.spot_id, is_candidate: true, personal_note: '残る側のメモ' },
    ]
    const plan = planDatasetSync(data, merged, dataset.spots.map((s) => s.spot_id))
    const moved = plan.remapped.my_spots.find((m) => m.spot_id === to.spot_id)!
    expect(moved.is_favorite).toBe(true)
    expect(moved.is_candidate).toBe(true)
    expect(moved.personal_note).toContain('消える側のメモ')
    expect(moved.personal_note).toContain('残る側のメモ')
    expect(moved.tonight_date).toBe('2026-12-10')
    expect(plan.remapped.my_spots.find((m) => m.spot_id === from.spot_id)?.deleted_at).not.toBeNull()
    // 統合先が論理削除されている対応表は拒否する
    expect(() => parseDataset({
      ...makeDataset(),
      spot_merges: [{ from_spot_id: to.spot_id, to_spot_id: from.spot_id }],
      data: { spots: merged.spots, spot_sources: merged.spot_sources, spot_facilities: merged.spot_facilities },
    })).toThrow()
  })
  it('同期計画は前版にあって新版にないスポットだけを隠し、自分の登録は隠さない', () => {
    const data = seedData()
    const dataset = parseDataset(makeDataset())
    const removed = dataset.spots[0]
    const smaller = parseDataset({ ...makeDataset(), dataset_version: '20261210-2', data: { spots: dataset.spots.slice(1), spot_sources: dataset.spot_sources.filter((s) => s.spot_id !== removed.spot_id), spot_facilities: dataset.spot_facilities.filter((f) => f.spot_id !== removed.spot_id) } })
    const plan = planDatasetSync(data, smaller, dataset.spots.map((s) => s.spot_id))
    expect(plan.hideIds).toEqual([removed.spot_id])
    const planNoPrev = planDatasetSync(data, smaller, [])
    expect(planNoPrev.hideIds).toEqual([])
  })
})

describe('一覧の表示件数（設計書 §23）', () => {
  it('最初は100件まで表示する', () => {
    expect(LIST_PAGE_SIZE).toBe(100)
    const spots = seedData().spots
    expect(pageSpots(spots, LIST_PAGE_SIZE).length).toBe(Math.min(100, spots.length))
  })
  it('上限を超える件数は切り捨て、上限内は全件返す', () => {
    const spots = seedData().spots
    expect(pageSpots(spots, 2).length).toBe(2)
    expect(pageSpots(spots, spots.length + 50).length).toBe(spots.length)
    expect(pageSpots(spots, 0).length).toBe(0)
  })
})

describe('休止・閉業と禁止メモの判定（§65）', () => {
  it('名称の【休止】【閉業】を休止・閉業とする', () => {
    expect(isClosedSpot({ name: '【休止】RVパーク', business_status: '' })).toBe(true)
    expect(isClosedSpot({ name: '【閉業】RVパーク', business_status: '' })).toBe(true)
  })
  it('部分的な休止・夜間閉鎖は休止・閉業としない', () => {
    expect(isClosedSpot({ name: '道の駅 かつら', business_status: 'キャンプ場は休止中。' })).toBe(false)
    expect(isClosedSpot({ name: '道の駅 吉野ヶ里', business_status: '営業時間：9:00～18:00。メモに夜間閉鎖の記述あり。' })).toBe(false)
  })
  it('禁止メモの有無を判定する', () => {
    expect(hasProhibitionMemo({ business_status: 'メモに車中泊禁止・不可の記述あり。', price_notes: '' })).toBe(true)
    expect(hasProhibitionMemo({ business_status: 'メモに車中泊可能の記述あり（現地実績）。', price_notes: '' })).toBe(false)
  })
})

describe('版数の軽量ファイル（§68）', () => {
  it('正しい形式から版数を取り出す', () => {
    expect(parseDatasetVersionFile({ app: 'shachuhaku-map-dataset-version', dataset_version: '20261212-20' })).toBe('20261212-20')
  })
  it('不正な形式は null', () => {
    expect(parseDatasetVersionFile(null)).toBeNull()
    expect(parseDatasetVersionFile({ app: 'other', dataset_version: '20261212-20' })).toBeNull()
    expect(parseDatasetVersionFile({ app: 'shachuhaku-map-dataset-version', dataset_version: 'x' })).toBeNull()
  })
})

describe('マーカー差分更新（§69）', () => {
  it('追加・削除・更新だけを返す', () => {
    const prev = new Map([['a', '1'], ['b', '1'], ['c', '1']])
    const next = new Map([['b', '1'], ['c', '2'], ['d', '1']])
    expect(planMarkerDiff(prev, next)).toEqual({ add: ['d'], remove: ['a'], update: ['c'] })
  })
  it('変化がなければ空', () => {
    const m = new Map([['a', '1']])
    expect(planMarkerDiff(m, new Map(m))).toEqual({ add: [], remove: [], update: [] })
  })
})
