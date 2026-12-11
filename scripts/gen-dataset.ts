// スポットデータセット（public/data/spots.json）を初期データから生成する（設計書 §17）。
// 使い方: npm run dataset
// 版数は日付ベース「YYYYMMDD-通番」。同日に再生成した場合は通番を増やす。
import { existsSync, readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs'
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
// 候補の一括取り込み（設計書 §20・§31）: scripts/*-candidates.json をすべて取り込む
const candPaths = readdirSync('scripts').filter((f) => f.endsWith('-candidates.json')).sort().map((f) => 'scripts/' + f)
for (const candPath of candPaths) {
  if (!existsSync(candPath)) continue
  const cand = JSON.parse(readFileSync(candPath, 'utf-8')) as { spots: typeof data.spots; spot_sources: typeof data.spot_sources; spot_facilities?: typeof data.spot_facilities }
  const known = new Set(data.spots.map((s) => s.spot_id))
  for (const spot of cand.spots) if (!known.has(spot.spot_id)) data.spots.push(spot)
  const knownSrc = new Set(data.spot_sources.map((s) => s.source_id))
  const knownExt = new Set(data.spot_sources.map((s) => JSON.stringify([s.source_type, s.external_id])))
  for (const src of cand.spot_sources) {
    const extKey = JSON.stringify([src.source_type, src.external_id])
    if (!knownSrc.has(src.source_id) && !knownExt.has(extKey)) {
      data.spot_sources.push(src)
      knownExt.add(extKey)
    }
  }
  const knownFac = new Set(data.spot_facilities.map((f) => f.facility_id))
  for (const fac of cand.spot_facilities ?? []) if (!knownFac.has(fac.facility_id)) data.spot_facilities.push(fac)
  console.log(`${candPath}: spots=${cand.spots.length}`)
}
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
