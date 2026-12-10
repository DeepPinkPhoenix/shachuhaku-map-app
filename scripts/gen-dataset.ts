// スポットデータセット（public/data/spots.json）を初期データから生成する（設計書 §17）。
// 使い方: npm run dataset
// 版数は日付ベース「YYYYMMDD-通番」。同日に再生成した場合は通番を増やす。
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { parseDataset } from '../src/model'
import { seedData } from '../src/seed'

const PATH = 'public/data/spots.json'
const pad = (n: number) => String(n).padStart(2, '0')
const now = new Date()
const today = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`

let seq = 1
if (existsSync(PATH)) {
  try {
    const prev = JSON.parse(readFileSync(PATH, 'utf-8')) as { dataset_version?: string }
    const m = /^(\d{8})-(\d+)$/.exec(prev.dataset_version ?? '')
    if (m && m[1] === today) seq = Number(m[2]) + 1
  } catch { /* 壊れている場合は初版として作り直す */ }
}

const data = seedData()
const dataset = {
  app: 'shachuhaku-map-dataset',
  dataset_version: `${today}-${seq}`,
  generated_at: now.toISOString(),
  data: {
    spots: data.spots,
    spot_sources: data.spot_sources,
    spot_facilities: data.spot_facilities,
  },
}
parseDataset(dataset) // 生成物が検証を通ることを確認してから書く
mkdirSync('public/data', { recursive: true })
writeFileSync(PATH, JSON.stringify(dataset, null, 2) + '\n')
console.log(`dataset ${dataset.dataset_version}: spots=${data.spots.length} sources=${data.spot_sources.length} facilities=${data.spot_facilities.length}`)
