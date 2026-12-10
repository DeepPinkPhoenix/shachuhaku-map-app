import { describe, expect, it } from 'vitest'
import {
  classifyDuplicate,
  freshnessWarning,
  haversineMeters,
  overallScore,
  seedSourceSites,
  validateBackup,
  withSeededSourceSites,
  type SourceSite,
  type StayScores,
} from './model'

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
      [{ source_updated_at: '2022-10-19', verified_at: null }],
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
