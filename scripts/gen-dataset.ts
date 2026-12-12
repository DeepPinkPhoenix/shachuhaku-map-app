// スポットデータセット（public/data/spots.json）を初期データから生成する（設計書 §17）。
// 使い方: npm run dataset
// 版数は日付ベース「YYYYMMDD-通番」。同日に再生成した場合は通番を増やす。
import { existsSync, readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs'
import { categoryByName, parseDataset } from '../src/model'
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
// 区分修正の再生成時保持（設計書 §54）。候補ファイルには修正前の区分が残っているため、
// 2026-12-12 に現在のデータセットへ適用した判定をここでも適用する。
for (const spot of data.spots) {
  if ((spot.category as string) === 'PA') spot.category = 'SA'
  if (spot.category !== 'OTHER') continue
  if (spot.name.includes('道の駅')) spot.category = 'ROADSIDE_STATION'
  else if (/(?<![A-Za-z])(?:SA|PA)(?![A-Za-z])/.test(spot.name)) spot.category = 'SA'
}
// 名称の機械的クリーニング（設計書 §52）。現在のデータセットへの適用は
// scripts/clean_spot_names.py が同じ処理を行う。
{
  const nowIso = now.toISOString()
  const sourcesBySpot = new Map<string, typeof data.spot_sources>()
  for (const src of data.spot_sources) {
    const rows = sourcesBySpot.get(src.spot_id) ?? []
    rows.push(src)
    sourcesBySpot.set(src.spot_id, rows)
  }
  for (const spot of data.spots) {
    const notes: string[] = []
    let name = spot.name
    const elev = /\[標高(-?\d+)[mｍ]\]\s*/.exec(name)
    if (elev) {
      spot.elevation_m = Number(elev[1])
      name = name.replace(/\[標高-?\d+[mｍ]\]\s*/g, '')
    }
    name = name.replace(/（※(?:<[^>]+>)+([^<]+)(?:<\/[^>]+>)+）/g, '（※$1）')
    name = name.replace(/（(?:<[^>]+>)+([^<]+)(?:<\/[^>]+>)+）/g, '（$1）')
    name = name.replace(/^（([SA]ランクは[^）]*（[^）]*）[^）]*)）/, (_m, note: string) => { notes.push(note); return '' })
    name = name.replace(/[（(]([SA]ランク[^）)]*)[）)]/, (_m, note: string) => { notes.push(note); return '' })
    name = name.replace(/[（(]?\s*(?:<[^>]+>)+\s*([^<]*?)\s*(?:<\/[^>]+>)+\s*[）)]?/g, (_m, text: string) => {
      const note = text.trim().replace(/^[（）()]+|[（）()]+$/g, '').replace(/^※/, '').trim()
      if (note) notes.push(note)
      return ''
    })
    name = name.replace(/<[^>]+>/g, '')
    name = name.replace(/[（(](※[^）)]*)[）)]/g, (_m, note: string) => { notes.push(note.replace(/^※/, '').trim()); return '' })
    name = name.replace(/\s*(※.+)$/, (_m, note: string) => { notes.push(note.replace(/^※/, '').trim()); return '' })
    name = name.replace(/[\uFE0F\u{E0100}-\u{E01EF}\p{Extended_Pictographic}]/gu, '')
    name = name.replace(/[\u200D\u200E\u200F\uFEFF]/g, '') // 不可視文字（§64）
    name = name.replace(/[\u2668\u2606\u2605\u2661]/g, '')
    name = name.replace(/[（(]\s*[）)]/g, '').replace(/（※?$/, '')
    name = name.replace(/\s+/g, ' ').trim().replace(/^[・･]+|[・･]+$/g, '')
    if (!name || (name === spot.name && notes.length === 0)) continue
    const oldName = spot.name
    spot.name = name
    spot.updated_at = nowIso
    if (notes.length > 0) {
      const addition = notes.join('。')
      if (!spot.business_status.includes(addition)) {
        spot.business_status = spot.business_status ? `${spot.business_status} ${addition}。` : `${addition}。`
      }
    }
    const first = sourcesBySpot.get(spot.spot_id)?.[0]
    if (first && !first.notes.includes(`旧名称: ${oldName}`)) {
      first.notes = first.notes ? `${first.notes} 旧名称: ${oldName}` : `旧名称: ${oldName}`
    }
  }
}
// 重複統合（設計書 §51）: 対応表を適用し、消える側を論理削除して設備・出典を寄せる。
// 現在のデータセットへの適用は scripts/apply_spot_merges.py が同じ処理を行う。
const mergesPath = 'scripts/spot-merges.json'
const spotMerges: { from_spot_id: string; to_spot_id: string }[] = existsSync(mergesPath)
  ? (JSON.parse(readFileSync(mergesPath, 'utf-8')) as { merges: { from_spot_id: string; to_spot_id: string }[] }).merges
  : []
{
  const nowIso = now.toISOString()
  const byId = new Map(data.spots.map((s) => [s.spot_id, s]))
  const fillFields = ['name_kana', 'prefecture', 'city', 'address', 'elevation_m', 'price_min', 'price_max', 'price_notes', 'parking_capacity', 'check_in', 'check_out', 'phone', 'official_url', 'mapcode', 'last_verified_at'] as const
  for (const merge of spotMerges) {
    const from = byId.get(merge.from_spot_id)
    const to = byId.get(merge.to_spot_id)
    if (!from || !to || from.deleted_at !== null) continue
    for (const field of fillFields) {
      // SA・PAは休憩施設のため、統合相手の料金を車中泊料金として補わない（§65・§67）
      if (to.category === 'SA' && (field === 'price_min' || field === 'price_max')) continue
      if ((to[field] === null || to[field] === '') && from[field] !== null && from[field] !== '') {
        ;(to as Record<string, unknown>)[field] = from[field]
      }
    }
    if (to.category === 'OTHER' && from.category !== 'OTHER') to.category = from.category
    if (to.overnight_status === 'UNKNOWN' && from.overnight_status !== 'UNKNOWN') {
      to.overnight_status = from.overnight_status
      to.overnight_status_source = from.overnight_status_source
      to.overnight_verified_at = from.overnight_verified_at
    }
    if ((!to.business_status || to.business_status.startsWith('住所未登録')) && from.business_status && !from.business_status.startsWith('住所未登録')) {
      to.business_status = from.business_status
    }
    to.reservation_required = to.reservation_required || from.reservation_required
    to.updated_at = nowIso
    const existingExt = new Set(data.spot_sources.filter((s) => s.spot_id === to.spot_id).map((s) => JSON.stringify([s.source_type, s.external_id])))
    for (const src of data.spot_sources) {
      if (src.spot_id !== from.spot_id) continue
      const key = JSON.stringify([src.source_type, src.external_id])
      if (!existingExt.has(key)) { src.spot_id = to.spot_id; existingExt.add(key) }
    }
    const toFac = new Map(data.spot_facilities.filter((f) => f.spot_id === to.spot_id).map((f) => [f.facility_type, f]))
    data.spot_facilities = data.spot_facilities.filter((fac) => {
      if (fac.spot_id !== from.spot_id) return true
      const cur = toFac.get(fac.facility_type)
      if (!cur) { fac.spot_id = to.spot_id; toFac.set(fac.facility_type, fac); return true }
      if (cur.availability === 'UNKNOWN' && fac.availability !== 'UNKNOWN') {
        cur.availability = fac.availability
        cur.available_24h = fac.available_24h
        cur.fee = fac.fee
        cur.source_id = fac.source_id
        cur.verified_at = fac.verified_at
        if (fac.notes) cur.notes = fac.notes
      }
      return false
    })
    from.deleted_at = nowIso
    from.updated_at = nowIso
  }
}
// 区分の名称統一と日本RV協会認定の記録（設計書 §55）。
// 現在のデータセットへの適用は scripts/apply_category_jrva.py が同じ処理を行う。
for (const spot of data.spots) {
  spot.category = categoryByName(spot.name, spot.category)
}
{
  const verifiedPath = 'scripts/jrva-verified.json'
  const verified: { spot_id: string; facility_name: string; source_url: string; verified_at: string; basis: string }[] =
    existsSync(verifiedPath) ? JSON.parse(readFileSync(verifiedPath, 'utf-8')) : []
  const nowIso = now.toISOString()
  const spotIds = new Set(data.spots.map((s) => s.spot_id))
  for (const row of verified) {
    if (!spotIds.has(row.spot_id)) continue
    let source = data.spot_sources.find((s) => s.spot_id === row.spot_id && s.source_url === row.source_url)
    if (!source) {
      source = {
        source_id: `jrva-${row.spot_id}`,
        spot_id: row.spot_id,
        source_type: 'OFFICIAL',
        external_id: `jrva-${row.spot_id}`,
        source_url: row.source_url,
        source_name: row.facility_name,
        source_rating: null,
        source_updated_at: null,
        fetched_at: nowIso,
        verified_at: row.verified_at,
        attributes_json: '',
        notes: `日本RV協会認定施設。${row.basis}（確認日${row.verified_at}）。`,
      }
      data.spot_sources.push(source)
    }
    if (!data.spot_facilities.some((f) => f.spot_id === row.spot_id && f.facility_type === 'JRVA')) {
      data.spot_facilities.push({
        facility_id: `jrva-fac-${row.spot_id}`,
        spot_id: row.spot_id,
        facility_type: 'JRVA',
        availability: 'YES',
        available_24h: null,
        fee: null,
        source_id: source.source_id,
        verified_at: row.verified_at,
        notes: row.facility_name,
      })
    }
  }
}
// 車中泊可否の拡充（設計書 §57）と設備記録の拡充（§58）。
// 現在のデータセットへの適用は scripts/apply_overnight_facilities.py が同じ判定を行う。
{
  const verifiedAt = '2026-12-12'
  const jrvaFac = new Map(data.spot_facilities
    .filter((f) => f.facility_type === 'JRVA' && f.availability === 'YES')
    .map((f) => [f.spot_id, f]))
  const verifiedRows: { spot_id: string; facility_name: string; source_url: string }[] =
    existsSync('scripts/jrva-verified.json')
      ? JSON.parse(readFileSync('scripts/jrva-verified.json', 'utf-8')) : []
  const verifiedById = new Map(verifiedRows.map((r) => [r.spot_id, r]))
  const relaxed = ['smart', 'ライト', 'コンビニ', 'くるま旅パーク', 'yypark', '湯YOU']
  const existingFac = new Set(data.spot_facilities.map((f) => `${f.spot_id}:${f.facility_type}`))
  for (const spot of data.spots) {
    if (spot.deleted_at) continue
    if (spot.overnight_status === 'UNKNOWN') {
      let next: typeof spot.overnight_status | null = null
      if (jrvaFac.has(spot.spot_id)) {
        next = 'CONDITIONAL'
      } else if (spot.category === 'SA') {
        next = 'REST_ONLY'
        const note = '高速道路の休憩施設。宿泊目的の利用は認められていない。'
        if (!spot.business_status.includes(note)) {
          spot.business_status = spot.business_status ? `${spot.business_status} ${note}` : note
        }
      } else if (spot.category === 'NET_CAFE') {
        next = 'REST_ONLY'
        const note = '店内滞在（車中泊ではない）。'
        if (!spot.business_status.includes(note)) {
          spot.business_status = spot.business_status ? `${spot.business_status} ${note}` : note
        }
      }
      if (next) {
        spot.overnight_status = next
        spot.overnight_status_source = 'OFFICIAL'
        spot.overnight_verified_at = verifiedAt
      }
    }
    // 誤表示方向の是正（設計書 §65）。現在のデータセットへの適用は
    // scripts/apply_overnight_correction.py が同じ判定を行う。
    if (spot.category === 'SA' && spot.overnight_status === 'CONDITIONAL') {
      spot.overnight_status = 'REST_ONLY'
      spot.overnight_status_source = 'OFFICIAL'
      spot.overnight_verified_at = verifiedAt
      spot.business_status = '高速道路の休憩施設。宿泊目的の利用は認められていない。'
    }
    if (jrvaFac.has(spot.spot_id) && spot.overnight_status === 'CONDITIONAL') {
      const facilityName = jrvaFac.get(spot.spot_id)?.notes || '併設RVパーク'
      const note = spot.category === 'ROADSIDE_STATION'
        ? `車中泊は併設RVパーク区画（${facilityName}）のみ。一般駐車場での車中泊可否は未確認。`
        : spot.business_status.includes('メモに車中泊禁止・不可の記述あり')
          ? `車中泊はRVパーク区画（${facilityName}）のみ。一般駐車場は車中泊禁止のメモあり。`
          : ''
      if (note && !spot.business_status.includes(note)) {
        spot.business_status = spot.business_status ? `${spot.business_status} ${note}` : note
      }
    }
    let types: string[] = []
    let sourceId: string | null = null
    let note = ''
    if (jrvaFac.has(spot.spot_id)) {
      const row = verifiedById.get(spot.spot_id)
      const text = `${row?.facility_name ?? ''} ${spot.name} ${row?.source_url ?? ''}`
      if (relaxed.some((k) => text.includes(k))) {
        types = ['TOILET']
        note = `日本RV協会認定施設（種別により認定条件が緩和されるためトイレのみ記録、確認日${verifiedAt}）`
      } else {
        types = ['TOILET', 'POWER', 'GARBAGE']
        note = `日本RV協会RVパーク認定条件による（確認日${verifiedAt}）`
      }
      sourceId = jrvaFac.get(spot.spot_id)?.source_id ?? null
    } else if (spot.category === 'SA') {
      types = ['TOILET']
      note = `高速道路SA・PAの休憩施設（確認日${verifiedAt}）`
    }
    for (const type of types) {
      const key = `${spot.spot_id}:${type}`
      if (existingFac.has(key)) continue
      data.spot_facilities.push({
        facility_id: `fac-${type.toLowerCase()}-${spot.spot_id}`,
        spot_id: spot.spot_id,
        facility_type: type as never,
        availability: 'YES',
        available_24h: type === 'TOILET' && jrvaFac.has(spot.spot_id) ? true : null,
        fee: null,
        source_id: sourceId,
        verified_at: verifiedAt,
        notes: note,
      })
      existingFac.add(key)
    }
  }
}
// 住所補完の再生成時保持（設計書 §56）: キャッシュから欠損だけを埋める。
{
  const cachePath = 'scripts/reverse-geocode-cache.json'
  const cache: Record<string, { prefecture: string; city: string; town?: string } | null> =
    existsSync(cachePath) ? JSON.parse(readFileSync(cachePath, 'utf-8')) : {}
  for (const spot of data.spots) {
    if (spot.deleted_at || spot.prefecture) continue
    const row = cache[spot.spot_id]
    if (!row) continue
    spot.prefecture = row.prefecture
    spot.city = row.city
    spot.address = row.prefecture + row.city + (row.town ?? '')
    spot.business_status = spot.business_status.replace(/^住所未登録。\s*/, '')
    if (!data.spot_sources.some((s) => s.source_id === `gsi-${spot.spot_id}`)) {
      data.spot_sources.push({
        source_id: `gsi-${spot.spot_id}`,
        spot_id: spot.spot_id,
        source_type: 'OFFICIAL',
        external_id: `gsi-reverse-${spot.spot_id}`,
        source_url: 'https://mreversegeocoder.gsi.go.jp/reverse-geocoder/LonLatToAddress',
        source_name: '国土地理院 逆ジオコーダ',
        source_rating: null,
        source_updated_at: null,
        fetched_at: now.toISOString(),
        verified_at: '2026-12-12',
        attributes_json: '',
        notes: '座標から都道府県・市区町村・町字を補完（出典：国土地理院、公共データ利用規約PDL1.0）。住所は町字までで番地を含まない。',
      })
    }
  }
}
// 温泉設備の個別確認の再生成時保持（設計書 §59）。
{
  const rows: { spot_id: string; onsen: boolean; basis: string; source_url: string; verified_at: string }[] =
    existsSync('scripts/onsen-verified.json')
      ? JSON.parse(readFileSync('scripts/onsen-verified.json', 'utf-8')) : []
  const existing = new Set(data.spot_facilities.map((f) => `${f.spot_id}:${f.facility_type}`))
  for (const row of rows) {
    if (!row.onsen || existing.has(`${row.spot_id}:ONSEN`)) continue
    const sourceId = `onsen-${row.spot_id}`
    if (!data.spot_sources.some((s) => s.source_id === sourceId)) {
      data.spot_sources.push({
        source_id: sourceId, spot_id: row.spot_id, source_type: 'OFFICIAL',
        external_id: `onsen-check-${row.spot_id}`, source_url: row.source_url,
        source_name: '施設公式', source_rating: null, source_updated_at: null,
        fetched_at: now.toISOString(), verified_at: row.verified_at, attributes_json: '',
        notes: `温泉設備の個別確認（設計書§59）: ${row.basis}`,
      })
    }
    data.spot_facilities.push({
      facility_id: `fac-onsen-${row.spot_id}`, spot_id: row.spot_id, facility_type: 'ONSEN',
      availability: 'YES', available_24h: null, fee: null, source_id: sourceId,
      verified_at: row.verified_at, notes: row.basis,
    })
  }
}
// 標高補完の再生成時保持（設計書 §61）: キャッシュから欠損だけを埋める。
{
  const cachePath = 'scripts/elevation-cache.json'
  const cache: Record<string, number | null> =
    existsSync(cachePath) ? JSON.parse(readFileSync(cachePath, 'utf-8')) : {}
  for (const spot of data.spots) {
    if (spot.deleted_at || spot.elevation_m != null) continue
    const elev = cache[spot.spot_id]
    if (elev == null) continue
    // Python側（fill_elevation.py）のround()と同じ四捨五入（.5は偶数側）に合わせる
    spot.elevation_m = Math.abs(elev % 1) === 0.5 && Math.floor(elev) % 2 === 0
      ? Math.floor(elev) : Math.round(elev)
    if (!data.spot_sources.some((s) => s.source_id === `gsi-elev-${spot.spot_id}`)) {
      data.spot_sources.push({
        source_id: `gsi-elev-${spot.spot_id}`, spot_id: spot.spot_id, source_type: 'OFFICIAL',
        external_id: `gsi-elevation-${spot.spot_id}`,
        source_url: 'https://cyberjapandata2.gsi.go.jp/general/dem/scripts/getelevation.php',
        source_name: '国土地理院 標高API', source_rating: null, source_updated_at: null,
        fetched_at: now.toISOString(), verified_at: '2026-12-12', attributes_json: '',
        notes: '座標から標高を補完（出典：国土地理院、公共データ利用規約PDL1.0）。',
      })
    }
  }
}
// 読み仮名の再生成時保持（設計書 §62）: 生成結果から欠損だけを埋める。
{
  const kanaPath = 'scripts/name-kana.json'
  const kana: Record<string, string> =
    existsSync(kanaPath) ? JSON.parse(readFileSync(kanaPath, 'utf-8')) : {}
  for (const spot of data.spots) {
    if (!spot.name_kana && kana[spot.spot_id]) spot.name_kana = kana[spot.spot_id]
  }
}
// official_url の是正（設計書 §66）。現在のデータセットへの適用は
// scripts/apply_official_url.py が同じ判定を行う。
{
  const sourcesBySpot = new Map<string, typeof data.spot_sources>()
  for (const src of data.spot_sources) {
    const rows = sourcesBySpot.get(src.spot_id) ?? []
    rows.push(src)
    sourcesBySpot.set(src.spot_id, rows)
    if (src.source_url === 'https://www.kurumatabi.com/rvpark/list.html'
      && !src.notes.includes('リンク先は認定施設一覧ページ')) {
      const note = 'リンク先は認定施設一覧ページ（個別の施設ページではない）。'
      src.notes = src.notes ? `${src.notes} ${note}` : note
    }
  }
  for (const spot of data.spots) {
    if (spot.deleted_at || !spot.official_url) continue
    let host = ''
    try { host = new URL(spot.official_url).hostname } catch { continue }
    if (!host.endsWith('fxtec.info') || spot.official_url.includes('?')) continue
    const individual = sourcesBySpot.get(spot.spot_id)
      ?.find((s) => s.source_type === 'FXTEC' && s.source_url.includes('?'))?.source_url
    if (individual) spot.official_url = individual
  }
}
const dataset = {
  app: 'shachuhaku-map-dataset',
  dataset_version: `${today}-${seq}`,
  generated_at: now.toISOString(),
  spot_merges: spotMerges,
  data: {
    spots: data.spots,
    spot_sources: data.spot_sources,
    spot_facilities: data.spot_facilities,
  },
}
parseDataset(dataset) // 生成物が検証を通ることを確認してから書く
mkdirSync('public/data', { recursive: true })
writeFileSync(PATH, JSON.stringify(dataset) + '\n') // §63 コンパクト出力（インデントなし）
writeFileSync('public/data/spots-version.json', JSON.stringify({
  app: 'shachuhaku-map-dataset-version',
  dataset_version: dataset.dataset_version,
  generated_at: dataset.generated_at,
}) + '\n') // §68 版数だけの軽量ファイル
console.log(`dataset ${dataset.dataset_version}: spots=${data.spots.length} sources=${data.spot_sources.length} facilities=${data.spot_facilities.length}`)
