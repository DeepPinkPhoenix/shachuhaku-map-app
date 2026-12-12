import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import {
  STORE_NAMES,
  emptyData,
  planDatasetSync,
  repairFacilitySourceRefs,
  validateBackup,
  makeBackup,
  nowIso,
  seedSourceSites,
  type AppData,
  type SpotDataset,
  type StoreName,
} from './model'
import { sampleReplacements, seedData, verifiedListings } from './seed'

// IndexedDB に9+1の論理テーブルをオブジェクトストアとして持つ。
// 個人記録（my_spots / stay_logs / stay_photos）は外部スポット情報とは別のストアであり、
// スポット情報の取り込み・更新で個人記録のストアには一切触れない。

interface ShachuhakuDB extends DBSchema {
  spots: { key: string; value: AppData['spots'][number]; indexes: { prefecture: string; category: string; overnight_status: string } }
  spot_sources: {
    key: string
    value: AppData['spot_sources'][number]
    indexes: { spot_id: string; source_key: [string, string] }
  }
  source_sites: { key: string; value: AppData['source_sites'][number] }
  spot_facilities: {
    key: string
    value: AppData['spot_facilities'][number]
    indexes: { spot_id: string; spot_facility: [string, string] }
  }
  my_spots: { key: string; value: AppData['my_spots'][number] }
  stay_logs: { key: string; value: AppData['stay_logs'][number]; indexes: { spot_id: string } }
  stay_photos: { key: string; value: AppData['stay_photos'][number]; indexes: { stay_id: string } }
  nearby_places: { key: string; value: AppData['nearby_places'][number]; indexes: { spot_id: string } }
  trips: { key: string; value: AppData['trips'][number] }
  trip_spots: { key: string; value: AppData['trip_spots'][number]; indexes: { trip_id: string; spot_id: string } }
}

let dbPromise: Promise<IDBPDatabase<ShachuhakuDB>> | null = null

function getDb(): Promise<IDBPDatabase<ShachuhakuDB>> {
  if (!dbPromise) {
    dbPromise = openDB<ShachuhakuDB>('shachuhaku-map-v1', 7, {
      upgrade(db, oldVersion, _newVersion, transaction) {
        if (oldVersion >= 1) {
          // v1→v2: source_sites ストアの追加のみ。既存ストア・データはそのまま保持する
          if (oldVersion < 2) {
            const sites = db.createObjectStore('source_sites', { keyPath: 'site_id' })
            for (const row of seedSourceSites()) void sites.put(row)
          }
          const spots = transaction.objectStore('spots')
          const sources = transaction.objectStore('spot_sources')
          const facilities = transaction.objectStore('spot_facilities')
          void Promise.all([spots.getAll(), sources.getAll(), facilities.getAll()]).then(async ([existing, existingSources, existingFacilities]) => {
            const normalizeName = (name: string) => name.normalize('NFKC').toLowerCase().replace(/\s/g, '')
            for (const listing of verifiedListings) {
              if (oldVersion >= listing.version) continue
              const { spot, sources: sourceRows, facilities: facilityRows } = listing
              const duplicate = existing.some((row) => row.spot_id === spot.spot_id ||
                (row.prefecture === spot.prefecture && normalizeName(row.name) === normalizeName(spot.name)))
              const sourceExists = sourceRows.some((row) => existingSources.some((source) =>
                source.source_id === row.source_id || (source.source_type === row.source_type && source.external_id === row.external_id)))
              const facilityExists = facilityRows.some((row) => existingFacilities.some((item) =>
                item.facility_id === row.facility_id || (item.spot_id === row.spot_id && item.facility_type === row.facility_type)))
              if (duplicate || sourceExists || facilityExists) continue
              await Promise.all([spots.add(spot), ...sourceRows.map((row) => sources.add(row)), ...facilityRows.map((row) => facilities.add(row))])
            }
            // v6: 未編集の初期サンプル（名称に「サンプル」を含む行）だけを実データへ置き換える（設計書 §13）。
            // 個人記録はスポットIDに紐づくため保持される。編集済みの行には触れない。
            if (oldVersion < 6) {
              for (const replacement of sampleReplacements) {
                const current = existing.find((row) => row.spot_id === replacement.spot.spot_id)
                if (!current || !current.name.includes('サンプル')) continue
                await spots.put({ ...replacement.spot, created_at: current.created_at, updated_at: new Date().toISOString() })
                for (const row of replacement.sources) await sources.put(row)
                for (const row of replacement.facilities) {
                  const exists = existingFacilities.some((item) => item.spot_id === row.spot_id && item.facility_type === row.facility_type)
                  if (!exists) await facilities.add(row)
                }
              }
            }
          }).catch(() => { try { transaction.abort() } catch { /* transaction already ended */ } })
          return
        }
        const spots = db.createObjectStore('spots', { keyPath: 'spot_id' })
        spots.createIndex('prefecture', 'prefecture')
        spots.createIndex('category', 'category')
        spots.createIndex('overnight_status', 'overnight_status')
        const sources = db.createObjectStore('spot_sources', { keyPath: 'source_id' })
        sources.createIndex('spot_id', 'spot_id')
        // (source_type, external_id) の一意制約：同一外部施設の二重登録を防ぐ
        sources.createIndex('source_key', ['source_type', 'external_id'], { unique: true })
        const facilities = db.createObjectStore('spot_facilities', { keyPath: 'facility_id' })
        facilities.createIndex('spot_id', 'spot_id')
        facilities.createIndex('spot_facility', ['spot_id', 'facility_type'], { unique: true })
        db.createObjectStore('my_spots', { keyPath: 'spot_id' })
        const logs = db.createObjectStore('stay_logs', { keyPath: 'stay_id' })
        logs.createIndex('spot_id', 'spot_id')
        const photos = db.createObjectStore('stay_photos', { keyPath: 'photo_id' })
        photos.createIndex('stay_id', 'stay_id')
        const nearby = db.createObjectStore('nearby_places', { keyPath: 'nearby_id' })
        nearby.createIndex('spot_id', 'spot_id')
        db.createObjectStore('trips', { keyPath: 'trip_id' })
        const tripSpots = db.createObjectStore('trip_spots', { keyPath: 'trip_spot_id' })
        tripSpots.createIndex('trip_id', 'trip_id')
        tripSpots.createIndex('spot_id', 'spot_id')
        db.createObjectStore('source_sites', { keyPath: 'site_id' })
        // 初回作成トランザクション内だけで初期化する。空バックアップの復元後には再投入しない。
        const seed = seedData()
        for (const store of STORE_NAMES) {
          for (const row of seed[store]) void transaction.objectStore(store).put(row as never)
        }
      },
    })
  }
  return dbPromise
}

/** 一つの読み取りトランザクションで、操作前の整合した全量を得る。 */
async function readAll(): Promise<AppData> {
  const db = await getDb()
  const tx = db.transaction([...STORE_NAMES], 'readonly')
  const data = emptyData()
  await Promise.all(STORE_NAMES.map(async (store) => {
    ;(data as unknown as Record<string, unknown>)[store] = await tx.objectStore(store).getAll()
  }))
  await tx.done
  return data
}

export async function loadAll(): Promise<AppData> {
  const { data, repaired } = repairFacilitySourceRefs(await readAll())
  // 参照切れの修復（設計書 §72）を端末内データへ書き戻し、次回以降も整合させる
  if (repaired.length) await putRows('spot_facilities', repaired)
  return data
}

// 同じ画面内の保存を直列化し、対応ブラウザではタブ間も Web Locks で排他する。
let writes: Promise<unknown> = Promise.resolve()
function exclusive<T>(work: () => Promise<T>): Promise<T> {
  const run = () => typeof navigator !== 'undefined' && navigator.locks
    ? navigator.locks.request('shachuhaku-map-write', work)
    : work()
  const result = writes.then(run, run)
  writes = result.catch(() => undefined)
  return result
}

export async function putRow<K extends StoreName>(store: K, row: AppData[K][number]): Promise<void> {
  await putRows(store, [row])
}

export async function putRows<K extends StoreName>(store: K, rows: AppData[K][number][]): Promise<void> {
  return exclusive(async () => {
    const db = await getDb()
    const tx = db.transaction(store, 'readwrite')
    try {
      for (const row of rows) await tx.store.put(row as never)
      await tx.done
    } catch (error) {
      try { tx.abort() } catch { /* 既に終了したトランザクション */ }
      await tx.done.catch(() => undefined)
      throw error
    }
  })
}

/** スポット・設備・新規出典を一括保存。どれかが失敗すれば全て元に戻る。 */
export async function saveSpotRows(
  spot: AppData['spots'][number],
  facilities: AppData['spot_facilities'],
  source?: AppData['spot_sources'][number],
  deleteFacilityIds: string[] = [],
): Promise<void> {
  return exclusive(async () => {
    const current = await readAll()
    const merged = {
      ...current,
      spots: [...current.spots.filter((row) => row.spot_id !== spot.spot_id), spot],
      spot_facilities: [...current.spot_facilities.filter((row) => !deleteFacilityIds.includes(row.facility_id) && !facilities.some((next) => next.facility_id === row.facility_id)), ...facilities],
      spot_sources: source ? [...current.spot_sources.filter((row) => row.source_id !== source.source_id), source] : current.spot_sources,
    }
    validateBackup(JSON.parse(makeBackup(merged)))
    const db = await getDb()
    const tx = db.transaction(['spots', 'spot_facilities', 'spot_sources'], 'readwrite')
    try {
      await tx.objectStore('spots').put(spot)
      for (const id of deleteFacilityIds) await tx.objectStore('spot_facilities').delete(id)
      for (const row of facilities) await tx.objectStore('spot_facilities').put(row)
      if (source) await tx.objectStore('spot_sources').put(source)
      await tx.done
    } catch (error) {
      try { tx.abort() } catch { /* 終了済み */ }
      await tx.done.catch(() => undefined)
      throw error
    }
  })
}

export interface RecoveryBackup {
  saved_at: string
  reason: 'restore' | 'reset' | 'delete' | 'dataset'
  json: string
}

const recoveryDb = () => openDB('shachuhaku-map-recovery-v1', 1, {
  upgrade(db) { db.createObjectStore('backups') },
})

export async function readRecoveryBackup(): Promise<RecoveryBackup | undefined> {
  const db = await recoveryDb()
  try {
    const value: RecoveryBackup | undefined = await db.get('backups', 'latest')
    if (value) validateBackup(JSON.parse(value.json))
    return value
  } finally { db.close() }
}

/** 退避をコミット後に読み戻し、全量一致と復元可能性を確認してから破壊的操作へ進む。 */
async function preserveCurrent(reason: RecoveryBackup['reason']): Promise<void> {
  const json = makeBackup(await readAll())
  validateBackup(JSON.parse(json))
  const db = await recoveryDb()
  try {
    await db.put('backups', { saved_at: nowIso(), reason, json } satisfies RecoveryBackup, 'latest')
    const saved: RecoveryBackup | undefined = await db.get('backups', 'latest')
    if (!saved || saved.json !== json) throw new Error('変更前データの退避を確認できませんでした')
    validateBackup(JSON.parse(saved.json))
  } finally { db.close() }
}

async function replaceAll(data: AppData): Promise<void> {
  const db = await getDb()
  const tx = db.transaction([...STORE_NAMES], 'readwrite')
  try {
    for (const store of STORE_NAMES) {
      await tx.objectStore(store).clear()
      for (const row of data[store]) await tx.objectStore(store).put(row as never)
    }
    await tx.done
  } catch (error) {
    try { tx.abort() } catch { /* 終了済み */ }
    await tx.done.catch(() => undefined)
    throw error
  }
}

export async function importBackup(json: string): Promise<AppData> {
  // 検証に失敗した取り込みでは、復旧データも含めて何も変更しない。
  const data = validateBackup(JSON.parse(json))
  return exclusive(async () => {
    await preserveCurrent('restore')
    await replaceAll(data)
    return data
  })
}

export async function resetToSeed(): Promise<void> {
  const data = validateBackup(JSON.parse(makeBackup(seedData())))
  return exclusive(async () => {
    await preserveCurrent('reset')
    await replaceAll(data)
  })
}

/**
 * データセットを外部情報の層へ反映する（設計書 §17）。
 * 個人記録は、重複統合（§51）で消えるスポットを指す行の付け替えだけを行う。
 * 反映前に現在データを退避する。
 */
export async function applyDatasetSync(dataset: SpotDataset, previousIds: readonly string[]): Promise<{ hidden: number; total: number }> {
  return exclusive(async () => {
    const current = await readAll()
    const plan = planDatasetSync(current, dataset, previousIds)
    await preserveCurrent('dataset')
    const db = await getDb()
    const tx = db.transaction(['spots', 'spot_sources', 'spot_facilities', 'my_spots', 'stay_logs', 'trip_spots', 'nearby_places'], 'readwrite')
    try {
      for (const row of plan.spots) await tx.objectStore('spots').put(row)
      for (const row of plan.spot_sources) await tx.objectStore('spot_sources').put(row)
      for (const row of plan.spot_facilities) await tx.objectStore('spot_facilities').put(row)
      for (const row of plan.remapped.my_spots) await tx.objectStore('my_spots').put(row)
      for (const row of plan.remapped.stay_logs) await tx.objectStore('stay_logs').put(row)
      for (const row of plan.remapped.trip_spots) await tx.objectStore('trip_spots').put(row)
      for (const id of plan.remapped.trip_spot_delete_ids) await tx.objectStore('trip_spots').delete(id)
      for (const row of plan.remapped.nearby_places) await tx.objectStore('nearby_places').put(row)
      const now = nowIso()
      for (const id of plan.hideIds) {
        const spot = await tx.objectStore('spots').get(id)
        if (spot && !spot.deleted_at) await tx.objectStore('spots').put({ ...spot, deleted_at: now, updated_at: now })
      }
      await tx.done
    } catch (error) {
      try { tx.abort() } catch { /* 終了済み */ }
      await tx.done.catch(() => undefined)
      throw error
    }
    return { hidden: plan.hideIds.length, total: plan.datasetIds.length }
  })
}

export async function softDeleteSpot(spotId: string): Promise<void> {
  return exclusive(async () => {
    const db = await getDb()
    const current = await db.get('spots', spotId)
    if (!current || current.deleted_at) return
    await preserveCurrent('delete')
    await db.put('spots', { ...current, deleted_at: nowIso(), updated_at: nowIso() })
  })
}
