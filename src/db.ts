import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import {
  STORE_NAMES,
  emptyData,
  validateBackup,
  withSeededSourceSites,
  type AppData,
  type StoreName,
} from './model'
import { seedData } from './seed'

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

const KEY_PATH: Record<StoreName, string> = {
  spots: 'spot_id',
  spot_sources: 'source_id',
  source_sites: 'site_id',
  spot_facilities: 'facility_id',
  my_spots: 'spot_id',
  stay_logs: 'stay_id',
  stay_photos: 'photo_id',
  nearby_places: 'nearby_id',
  trips: 'trip_id',
  trip_spots: 'trip_spot_id',
}

let dbPromise: Promise<IDBPDatabase<ShachuhakuDB>> | null = null

function getDb(): Promise<IDBPDatabase<ShachuhakuDB>> {
  if (!dbPromise) {
    dbPromise = openDB<ShachuhakuDB>('shachuhaku-map-v1', 2, {
      upgrade(db, oldVersion) {
        if (oldVersion >= 1) {
          // v1→v2: source_sites ストアの追加のみ。既存ストア・データはそのまま保持する
          if (oldVersion < 2) db.createObjectStore('source_sites', { keyPath: 'site_id' })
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
      },
    })
  }
  return dbPromise
}

export async function loadAll(): Promise<AppData> {
  const db = await getDb()
  const data = emptyData()
  for (const store of STORE_NAMES) {
    const rows = await db.getAll(store)
    ;(data as unknown as Record<string, unknown>)[store] = rows
  }
  if (data.spots.length === 0) {
    const seed = seedData()
    await replaceAll(seed)
    return seed
  }
  // 情報源レジストリが空の場合だけシードする（冪等。既存データがある場合は何もしない）
  const seededSites = withSeededSourceSites(data.source_sites)
  if (seededSites !== data.source_sites) {
    await putRows('source_sites', seededSites)
    data.source_sites = seededSites
  }
  return data
}

export async function putRow<K extends StoreName>(store: K, row: AppData[K][number]): Promise<void> {
  const db = await getDb()
  await db.put(store, row as never)
}

export async function putRows<K extends StoreName>(store: K, rows: AppData[K][number][]): Promise<void> {
  const db = await getDb()
  const tx = db.transaction(store, 'readwrite')
  for (const row of rows) await tx.store.put(row as never)
  await tx.done
}

export async function deleteRow(store: StoreName, key: string): Promise<void> {
  const db = await getDb()
  await db.delete(store, key)
}

/** 全ストアを置き換える（バックアップ復元専用）。呼び出し前に validateBackup を通すこと。 */
export async function replaceAll(data: AppData): Promise<void> {
  const db = await getDb()
  const tx = db.transaction([...STORE_NAMES], 'readwrite')
  for (const store of STORE_NAMES) {
    await tx.objectStore(store).clear()
    for (const row of data[store]) {
      await tx.objectStore(store).put(row as never)
    }
  }
  await tx.done
}

/**
 * バックアップJSON文字列を取り込む。
 * 全件検証（validateBackup）が通るまでは何も書き込まない。不正なら全体を拒否する。
 * これはユーザー操作による全量復元であり、外部スポット更新とは別経路。
 */
export async function importBackup(json: string): Promise<AppData> {
  const parsed: unknown = JSON.parse(json)
  const data = validateBackup(parsed)
  await replaceAll(data)
  return data
}

export { KEY_PATH }
