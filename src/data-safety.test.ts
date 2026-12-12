import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { IDBFactory, IDBObjectStore } from 'fake-indexeddb'
import { emptyData, makeBackup, validateBackup, type AppData } from './model'
import { seedData } from './seed'

beforeEach(() => {
  vi.restoreAllMocks()
  vi.stubGlobal('indexedDB', new IDBFactory())
  vi.resetModules()
})

const fixture = (): AppData => {
  const data = seedData()
  const T = data.spots[0].created_at
  // §64 初期データに個人計画・個人メモは含まれないため、テスト側で互換保持行を用意する
  data.trips.push({ trip_id: 'legacy-trip', name: '互換保持の旅行', start_date: '2027-01-01', end_date: '2027-01-02', vehicle: '', total_distance_km: null, notes: '', created_at: T, updated_at: T, deleted_at: null })
  data.trip_spots.push({ trip_spot_id: 'legacy-trip-spot', trip_id: 'legacy-trip', spot_id: data.spots[0].spot_id, role: 'CANDIDATE', planned_date: null, sort_order: 1 })
  data.my_spots.push({ spot_id: data.spots[0].spot_id, is_candidate: true, is_favorite: false, is_excluded: false, priority: 3, personal_note: '互換保持のメモ', tonight_date: null, created_at: T, updated_at: T, deleted_at: null })
  data.stay_logs.push({
    stay_id: 'legacy-stay', spot_id: data.spots[0].spot_id, trip_id: 'legacy-trip',
    arrival_at: T, departure_at: null, nights: 1, cost: 0, vehicle: '', weather: '', temperature_max: null,
    temperature_min: null, revisit: null, notes: '互換性保持の記録', created_at: T, updated_at: T, deleted_at: null,
    quietness_score: null, flatness_score: 4, toilet_score: null, safety_score: null,
    congestion_score: null, comfort_score: null, convenience_score: null,
  })
  data.stay_photos.push({ photo_id: 'legacy-photo', stay_id: 'legacy-stay', file_path: 'photos/test.jpg', photo_type: '', captured_at: T, caption: '' })
  data.nearby_places.push({ nearby_id: 'nearby', spot_id: data.spots[0].spot_id, name: '周辺施設', category: 'SHOP', latitude: null, longitude: null,
    distance_m: null, price: null, business_hours: '', source_url: '', verified_at: null })
  return data
}
const backup = (data = fixture()) => JSON.parse(makeBackup(data))

describe('全ストアのバックアップ検証', () => {
  it('初期データの全ストアを欠損なく往復する', () => {
    const data = fixture()
    expect(validateBackup(backup(data))).toEqual(data)
  })
  it.each([undefined, 0, 2, '1'])('対応外バージョン %s を拒否', (version) => {
    expect(() => validateBackup({ ...backup(), version })).toThrow('バージョン')
  })
  it.each([
    ['latitude', 91], ['longitude', -181], ['latitude', NaN], ['longitude', Infinity],
    ['price_min', -1], ['price_max', 100], ['name', ''], ['parking_capacity', 1.5],
    ['official_url', 'javascript:alert(1)'], ['last_verified_at', '2026-02-30'], ['updated_at', undefined],
  ])('スポットの不正項目 %s=%s を拒否', (field, value) => {
    const raw = backup()
    raw.data.spots[0][field] = value
    expect(() => validateBackup(raw)).toThrow()
  })
  it('書き出し時も非有限値をnullへ変換せず拒否する', () => {
    const data = fixture()
    data.spots[0].price_min = NaN
    expect(() => makeBackup(data)).toThrow('price_min')
    data.spots[0].price_min = 0
    data.spots[0].elevation_m = Infinity
    expect(() => makeBackup(data)).toThrow('elevation_m')
  })
  it('主キー重複を拒否し、行を黙って上書きしない', () => {
    const raw = backup()
    raw.data.spots.push({ ...raw.data.spots[0] })
    expect(() => validateBackup(raw)).toThrow('重複')
  })
  it('設備の一意キー重複を拒否', () => {
    const raw = backup()
    raw.data.spot_facilities.push({ ...raw.data.spot_facilities[0], facility_id: 'other' })
    expect(() => validateBackup(raw)).toThrow('重複')
  })
  it.each(['spot_sources', 'spot_facilities', 'my_spots', 'trip_spots'])('%s の参照切れを拒否', (store) => {
    const raw = backup()
    raw.data[store][0].spot_id = 'missing'
    expect(() => validateBackup(raw)).toThrow('参照先')
  })
  it('設備と出典が異なるスポットを参照していたら拒否', () => {
    const raw = backup()
    raw.data.spot_facilities[0].source_id = raw.data.spot_sources[1].source_id
    expect(() => validateBackup(raw)).toThrow('出典')
  })
  it('書き出し時は設備の出典参照切れを修復し、設備と個人記録を保持する（§72）', () => {
    const data = fixture()
    const facility = data.spot_facilities[0]
    const otherSource = data.spot_sources.find((s) => s.spot_id !== facility.spot_id)!
    facility.source_id = otherSource.source_id // 別スポットの出典を指す参照切れ
    data.spot_facilities[1].source_id = 'missing-source' // 存在しない出典
    const exported = validateBackup(JSON.parse(makeBackup(data)))
    expect(exported.spot_facilities[0]).toEqual({ ...facility, source_id: null })
    expect(exported.spot_facilities[1].source_id).toBeNull()
    expect(exported.my_spots).toEqual(data.my_spots)
  })
  it('周辺施設・写真も全項目の型を検証', () => {
    const raw = backup()
    raw.data.nearby_places = [{ nearby_id: 'n', spot_id: raw.data.spots[0].spot_id }]
    expect(() => validateBackup(raw)).toThrow('nearby_places')
    raw.data.nearby_places = []
    raw.data.stay_photos = [{ photo_id: 'p', stay_id: 'missing', file_path: '', photo_type: '', captured_at: null, caption: '' }]
    expect(() => validateBackup(raw)).toThrow('参照先')
  })
  it('旧形式の source_sites 省略だけは受け入れる', () => {
    const raw = backup()
    delete raw.data.source_sites
    expect(validateBackup(raw).source_sites).toEqual([])
    delete raw.data.nearby_places
    expect(() => validateBackup(raw)).toThrow('nearby_places')
  })
})

describe('IndexedDB の保存・退避・復元', () => {
  it('読み込み時に設備の出典参照切れを修復して書き戻す（§72）', async () => {
    const db = await import('./db')
    const original = await db.loadAll()
    const facility = original.spot_facilities[0]
    await db.putRow('spot_facilities', { ...facility, source_id: 'missing-source' })
    const loaded = await db.loadAll()
    expect(loaded.spot_facilities.find((f) => f.facility_id === facility.facility_id)?.source_id).toBeNull()
    // 書き戻されているため、再読み込みでも整合し、バックアップも書き出せる
    expect(() => makeBackup(loaded)).not.toThrow()
    const reloaded = await db.loadAll()
    expect(reloaded.spot_facilities.find((f) => f.facility_id === facility.facility_id)?.source_id).toBeNull()
  })
  it('復元前の個人メモを退避し、ファイルから元に戻せる', async () => {
    const db = await import('./db')
    const original = await db.loadAll()
    const mine = { spot_id: original.spots[0].spot_id, is_candidate: false, is_favorite: true, is_excluded: false, priority: null, personal_note: '大切なメモ', tonight_date: null, created_at: original.spots[0].created_at, updated_at: original.spots[0].updated_at, deleted_at: null }
    await db.putRow('my_spots', mine)
    await db.importBackup(makeBackup(emptyData()))
    const saved = await db.readRecoveryBackup()
    expect(saved?.reason).toBe('restore')
    expect(validateBackup(JSON.parse(saved!.json)).my_spots[0]).toEqual(mine)
    await db.importBackup(saved!.json)
    expect((await db.loadAll()).my_spots[0]).toEqual(mine)
  })
  it('空バックアップ復元後の再起動で初期データを再投入しない', async () => {
    const db = await import('./db')
    await db.loadAll()
    await db.importBackup(makeBackup(emptyData()))
    vi.resetModules()
    const restarted = await import('./db')
    expect(await restarted.loadAll()).toEqual(emptyData())
    expect((await restarted.loadAll()).my_spots).toEqual([])
  })
  it('不正ファイルでは現データ・既存退避の両方を変更しない', async () => {
    const db = await import('./db')
    const original = await db.loadAll()
    await db.resetToSeed()
    const saved = await db.readRecoveryBackup()
    await expect(db.importBackup(JSON.stringify({ ...backup(), version: 2 }))).rejects.toThrow()
    expect(await db.loadAll()).toEqual(original)
    expect(await db.readRecoveryBackup()).toEqual(saved)
  })
  it('退避保存が容量不足なら復元・初期化・削除を中止する', async () => {
    const db = await import('./db')
    const original = await db.loadAll()
    const put = IDBObjectStore.prototype.put
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore, ...args: Parameters<typeof put>) {
      if (this.name === 'backups') throw new DOMException('容量不足', 'QuotaExceededError')
      return put.apply(this, args)
    })
    await expect(db.importBackup(makeBackup(emptyData()))).rejects.toThrow('容量不足')
    await expect(db.resetToSeed()).rejects.toThrow('容量不足')
    await expect(db.softDeleteSpot(original.spots[0].spot_id)).rejects.toThrow('容量不足')
    expect(await db.loadAll()).toEqual(original)
  })
  it('全量置換の途中失敗では全ストアをロールバックする', async () => {
    const db = await import('./db')
    const original = await db.loadAll()
    const changed = fixture()
    changed.spots[0].name = '置換されてはいけない'
    const put = IDBObjectStore.prototype.put
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore, ...args: Parameters<typeof put>) {
      if (this.name === 'spot_facilities') throw new DOMException('書き込み失敗', 'QuotaExceededError')
      return put.apply(this, args)
    })
    await expect(db.importBackup(makeBackup(changed))).rejects.toThrow('書き込み失敗')
    expect(await db.loadAll()).toEqual(original)
    expect(validateBackup(JSON.parse((await db.readRecoveryBackup())!.json))).toEqual(original)
  })
  it('初期化も途中失敗で個人メモを保持する', async () => {
    const db = await import('./db')
    const initial = await db.loadAll()
    await db.putRow('my_spots', { spot_id: initial.spots[0].spot_id, is_candidate: false, is_favorite: true, is_excluded: false, priority: null, personal_note: '消えてはいけない', tonight_date: null, created_at: initial.spots[0].created_at, updated_at: initial.spots[0].updated_at, deleted_at: null })
    const original = await db.loadAll()
    const put = IDBObjectStore.prototype.put
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore, ...args: Parameters<typeof put>) {
      if (this.name === 'spots') throw new Error('初期化失敗')
      return put.apply(this, args)
    })
    await expect(db.resetToSeed()).rejects.toThrow('初期化失敗')
    expect(await db.loadAll()).toEqual(original)
  })
  it('設備保存の途中失敗でスポット本体も元に戻る', async () => {
    const db = await import('./db')
    const original = await db.loadAll()
    const spot = original.spots.find((s) => s.spot_id === original.spot_facilities[0].spot_id)!
    const put = IDBObjectStore.prototype.put
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore, ...args: Parameters<typeof put>) {
      if (this.name === 'spot_facilities') throw new Error('設備保存失敗')
      return put.apply(this, args)
    })
    await expect(db.saveSpotRows({ ...spot, name: '更新失敗' }, original.spot_facilities)).rejects.toThrow('設備保存失敗')
    expect(await db.loadAll()).toEqual(original)
  })
  it('不正な座標は保存せず、スポットの追加も全件拒否する', async () => {
    const db = await import('./db')
    const original = await db.loadAll()
    await expect(db.saveSpotRows({ ...original.spots[0], latitude: 91 }, [])).rejects.toThrow('latitude')
    expect(await db.loadAll()).toEqual(original)
  })
  it('削除は論理削除で、削除前の全データを復旧用に保持する', async () => {
    const db = await import('./db')
    const original = await db.loadAll()
    await db.softDeleteSpot(original.spots[0].spot_id)
    const after = await db.loadAll()
    expect(after.spots).toHaveLength(original.spots.length)
    expect(after.spots[0].deleted_at).not.toBeNull()
    expect(after.my_spots).toEqual(original.my_spots)
    expect(validateBackup(JSON.parse((await db.readRecoveryBackup())!.json))).toEqual(original)
  })
  it('互換保持の宿泊記録・写真・周辺施設を含めて初期化前に退避する', async () => {
    const db = await import('./db')
    await db.loadAll()
    await db.importBackup(makeBackup(fixture()))
    const original = await db.loadAll()
    await db.resetToSeed()
    const saved = validateBackup(JSON.parse((await db.readRecoveryBackup())!.json))
    expect(saved).toEqual(original)
    expect(saved.stay_logs).toHaveLength(1)
    expect(saved.stay_photos).toHaveLength(1)
    expect(saved.nearby_places).toHaveLength(1)
  })
  it('退避を読み戻せない場合も変更操作を中止する', async () => {
    const db = await import('./db')
    const original = await db.loadAll()
    const get = IDBObjectStore.prototype.get
    vi.spyOn(IDBObjectStore.prototype, 'get').mockImplementation(function (this: IDBObjectStore, ...args: Parameters<typeof get>) {
      if (this.name === 'backups') throw new Error('読み戻し失敗')
      return get.apply(this, args)
    })
    await expect(db.importBackup(makeBackup(emptyData()))).rejects.toThrow('読み戻し失敗')
    expect(await db.loadAll()).toEqual(original)
  })
  it('実際の一意制約エラーによる非同期失敗でも全量置換をロールバックする', async () => {
    const db = await import('./db')
    const original = await db.loadAll()
    const put = IDBObjectStore.prototype.put
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore, ...args: Parameters<typeof put>) {
      if (this.name === 'spot_facilities') {
        const row = args[0] as AppData['spot_facilities'][number]
        return put.call(this, { ...row, facility_type: 'TOILET' })
      }
      return put.apply(this, args)
    })
    await expect(db.importBackup(makeBackup(fixture()))).rejects.toThrow()
    expect(await db.loadAll()).toEqual(original)
  })
  it('同時に要求した復元は直列化し、直前の状態を退避する', async () => {
    const db = await import('./db')
    await db.loadAll()
    const first = fixture()
    first.spots[0].name = '1回目'
    const second = fixture()
    second.spots[0].name = '2回目'
    await Promise.all([db.importBackup(makeBackup(first)), db.importBackup(makeBackup(second))])
    expect((await db.loadAll()).spots.find((s) => s.spot_id === first.spots[0].spot_id)?.name).toBe('2回目')
    const saved = validateBackup(JSON.parse((await db.readRecoveryBackup())!.json))
    for (const store of Object.keys(first) as (keyof typeof first)[]) {
      expect(saved[store]).toHaveLength(first[store].length)
      expect(saved[store] as unknown[]).toEqual(expect.arrayContaining(first[store] as unknown[]))
    }
  })
})

describe('初期サンプルの実データ置き換え（設計書 §13）', () => {
  it('初期データにサンプル表記がなく、網走は公式根拠で休憩・仮眠のみ', () => {
    const data = seedData()
    expect(data.spots.some((s) => s.name.includes('サンプル'))).toBe(false)
    const abashiri = data.spots.find((s) => s.spot_id === 'seed-sample-abashiri')!
    expect(abashiri.overnight_status).toBe('REST_ONLY')
    expect(abashiri.overnight_status_source).toBe('OFFICIAL')
    expect(abashiri.latitude).toBeCloseTo(44.02206, 5)
    const source = data.spot_sources.find((s) => s.spot_id === abashiri.spot_id)!
    expect(source.source_type).toBe('OFFICIAL')
    expect(source.notes).toContain('お断り')
  })

  it('v5の未編集サンプルはv6で置き換わり、個人メモは保持され、編集済みの行は変わらない', async () => {
    const { openDB } = await import('idb')
    const T = '2026-12-10T00:00:00+09:00'
    const base = seedData().spots.find((s) => s.spot_id === 'seed-sample-asahikawa')!
    const oldAbashiri = { ...base, spot_id: 'seed-sample-abashiri', name: '道の駅 流氷街道網走（サンプル）', latitude: 44.02, longitude: 144.272, overnight_status: 'UNKNOWN' as const, overnight_status_source: null, overnight_verified_at: null, last_verified_at: null }
    const editedAsahikawa = { ...base, name: '道の駅 あさひかわ（自分で編集）', latitude: 43.762, longitude: 142.359 }
    const oldDb = await openDB('shachuhaku-map-v1', 5, {
      upgrade(db) {
        db.createObjectStore('spots', { keyPath: 'spot_id' })
        db.createObjectStore('spot_sources', { keyPath: 'source_id' })
        db.createObjectStore('spot_facilities', { keyPath: 'facility_id' })
        db.createObjectStore('my_spots', { keyPath: 'spot_id' })
        db.createObjectStore('stay_logs', { keyPath: 'stay_id' })
        db.createObjectStore('stay_photos', { keyPath: 'photo_id' })
        db.createObjectStore('nearby_places', { keyPath: 'nearby_id' })
        db.createObjectStore('trips', { keyPath: 'trip_id' })
        db.createObjectStore('trip_spots', { keyPath: 'trip_spot_id' })
        db.createObjectStore('source_sites', { keyPath: 'site_id' })
      },
    })
    await oldDb.put('spots', oldAbashiri)
    await oldDb.put('spots', editedAsahikawa)
    await oldDb.put('spot_sources', { source_id: 'seed-source-sample-2', spot_id: 'seed-sample-abashiri', source_type: 'MANUAL', external_id: 'sample-2', source_url: '', source_name: '', source_rating: null, source_updated_at: null, fetched_at: T, verified_at: null, attributes_json: '', notes: 'ダミー' })
    await oldDb.put('my_spots', { spot_id: 'seed-sample-abashiri', is_candidate: true, is_favorite: true, is_excluded: false, priority: 3, personal_note: '自分のメモ', created_at: T, updated_at: T, deleted_at: null })
    oldDb.close()

    const db = await import('./db')
    const data = await db.loadAll()
    const abashiri = data.spots.find((s) => s.spot_id === 'seed-sample-abashiri')!
    expect(abashiri.name).toBe('道の駅 流氷街道網走')
    expect(abashiri.overnight_status).toBe('REST_ONLY')
    expect(abashiri.latitude).toBeCloseTo(44.02206, 5)
    expect(data.my_spots.find((m) => m.spot_id === 'seed-sample-abashiri')?.personal_note).toBe('自分のメモ')
    const asahikawa = data.spots.find((s) => s.spot_id === 'seed-sample-asahikawa')!
    expect(asahikawa.name).toBe('道の駅 あさひかわ（自分で編集）')
    expect(asahikawa.latitude).toBeCloseTo(43.762, 5)
  })
})

describe('データセット同期（設計書 §17）', () => {
  it('新版で消えたスポットは論理削除され、個人メモは保持され、再登場で復活する', async () => {
    const { parseDataset } = await import('./model')
    const db = await import('./db')
    const initial = await db.loadAll()
    const target = initial.spots.find((s) => s.spot_id === 'seed-sample-biei')!
    const mine = { ...(initial.my_spots.find((m) => m.spot_id === target.spot_id) ?? { spot_id: target.spot_id, is_candidate: false, is_favorite: true, is_excluded: false, priority: null, personal_note: '', tonight_date: null, created_at: '2026-12-10T00:00:00+09:00', updated_at: '2026-12-10T00:00:00+09:00', deleted_at: null }), personal_note: '消えても残るメモ', is_favorite: true }
    await db.putRow('my_spots', mine)
    const allIds = initial.spots.map((s) => s.spot_id)
    const without = {
      app: 'shachuhaku-map-dataset', dataset_version: '20261210-2', generated_at: '2026-12-10T01:00:00+09:00',
      data: {
        spots: initial.spots.filter((s) => s.spot_id !== target.spot_id),
        spot_sources: initial.spot_sources.filter((s) => s.spot_id !== target.spot_id),
        spot_facilities: initial.spot_facilities.filter((f) => f.spot_id !== target.spot_id),
      },
    }
    const result = await db.applyDatasetSync(parseDataset(without), allIds)
    expect(result.hidden).toBe(1)
    let after = await db.loadAll()
    expect(after.spots.find((s) => s.spot_id === target.spot_id)?.deleted_at).not.toBeNull()
    expect(after.my_spots.find((m) => m.spot_id === target.spot_id)?.personal_note).toBe('消えても残るメモ')
    const restored = {
      app: 'shachuhaku-map-dataset', dataset_version: '20261210-3', generated_at: '2026-12-10T02:00:00+09:00',
      data: { spots: initial.spots, spot_sources: initial.spot_sources, spot_facilities: initial.spot_facilities },
    }
    await db.applyDatasetSync(parseDataset(restored), allIds)
    after = await db.loadAll()
    expect(after.spots.find((s) => s.spot_id === target.spot_id)?.deleted_at).toBeNull()
  })
})
