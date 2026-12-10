import { useEffect, useMemo, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import {
  AVAILABILITIES,
  CATEGORIES,
  CATEGORY_LABELS,
  FACILITY_LABELS,
  OVERNIGHT_LABELS,
  OVERNIGHT_STATUSES,
  SCORE_KEYS,
  SCORE_LABELS,
  SOURCE_LABELS,
  STORE_NAMES,
  freshnessWarning,
  makeBackup,
  newId,
  nowIso,
  overallScore,
  type AppData,
  type Availability,
  type Category,
  type FacilityType,
  type MySpot,
  type OvernightStatus,
  type Spot,
  type SpotFacility,
  type StayLog,
} from './model'
import { deleteRow, importBackup, loadAll, putRow, putRows } from './db'

type Tab = 'map' | 'spots' | 'candidates' | 'data'

const FILTER_FACILITIES: { type: FacilityType; label: string }[] = [
  { type: 'TOILET', label: 'トイレ' },
  { type: 'ONSEN', label: '温泉' },
  { type: 'POWER', label: '電源' },
]

function pinColor(spot: Spot, data: AppData): string {
  if (spot.overnight_status === 'PROHIBITED') return '#c0392b' // 禁止=赤
  if (data.stay_logs.some((l) => l.spot_id === spot.spot_id && !l.deleted_at)) return '#2e8b57' // 宿泊済み=緑
  const mine = data.my_spots.find((m) => m.spot_id === spot.spot_id)
  if (mine?.is_candidate) return '#d9a400' // 候補=黄
  return '#5b7a99'
}

function MapView({ data, spots, onSelect }: { data: AppData; spots: Spot[]; onSelect: (id: string) => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const mapRef = useRef<L.Map | null>(null)

  useEffect(() => {
    if (!ref.current) return
    if (!mapRef.current) {
      const map = L.map(ref.current).setView([37.5, 138.5], 5)
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap contributors',
        maxZoom: 18,
      }).addTo(map)
      mapRef.current = map
    }
    const map = mapRef.current
    const layer = L.layerGroup().addTo(map)
    for (const spot of spots) {
      const color = pinColor(spot, data)
      const icon = L.divIcon({
        className: 'spot-pin-wrap',
        html: `<div class="spot-pin" style="background:${color}">泊</div>`,
        iconSize: [26, 26],
        iconAnchor: [13, 13],
      })
      const marker = L.marker([spot.latitude, spot.longitude], { icon }).addTo(layer)
      marker.bindPopup(
        `<strong>${escapeHtml(spot.name)}</strong><br>${CATEGORY_LABELS[spot.category]}／${OVERNIGHT_LABELS[spot.overnight_status]}<br>${escapeHtml(spot.address)}`,
      )
      marker.on('click', () => onSelect(spot.spot_id))
    }
    return () => {
      layer.remove()
    }
  }, [data, spots, onSelect])

  return <div ref={ref} className="map" />
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string)
}

const emptySpotForm = (): Spot => ({
  spot_id: '',
  name: '',
  name_kana: '',
  category: 'ROADSIDE_STATION',
  prefecture: '',
  city: '',
  address: '',
  latitude: 0,
  longitude: 0,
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
  created_at: '',
  updated_at: '',
  deleted_at: null,
})

export default function App() {
  const [data, setData] = useState<AppData | null>(null)
  const [tab, setTab] = useState<Tab>('map')
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState<Category | ''>('')
  const [prefecture, setPrefecture] = useState('')
  const [status, setStatus] = useState<OvernightStatus | ''>('')
  const [facilityFilters, setFacilityFilters] = useState<FacilityType[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [editing, setEditing] = useState<Spot | null>(null)
  const [editFacilities, setEditFacilities] = useState<Record<string, Availability>>({})
  const [stayForm, setStayForm] = useState<StayLog | null>(null)
  const [message, setMessage] = useState('')

  const reload = async () => setData(await loadAll())

  useEffect(() => {
    void loadAll().then(setData)
  }, [])

  const visibleSpots = useMemo(() => {
    if (!data) return []
    const q = query.trim()
    return data.spots.filter((s) => {
      if (s.deleted_at) return false
      if (q && !`${s.name} ${s.address} ${s.city}`.includes(q)) return false
      if (category && s.category !== category) return false
      if (prefecture && s.prefecture !== prefecture) return false
      if (status && s.overnight_status !== status) return false
      for (const f of facilityFilters) {
        const row = data.spot_facilities.find((x) => x.spot_id === s.spot_id && x.facility_type === f)
        if (!row || row.availability !== 'YES') return false
      }
      return true
    })
  }, [data, query, category, prefecture, status, facilityFilters])

  const prefectures = useMemo(
    () => (data ? [...new Set(data.spots.filter((s) => !s.deleted_at).map((s) => s.prefecture).filter(Boolean))].sort() : []),
    [data],
  )

  if (!data) return <div className="loading">読み込み中…</div>

  const selected = selectedId ? data.spots.find((s) => s.spot_id === selectedId) : undefined
  const stayedIds = new Set(data.stay_logs.filter((l) => !l.deleted_at).map((l) => l.spot_id))

  const mySpotFor = (spotId: string): MySpot =>
    data.my_spots.find((m) => m.spot_id === spotId) ?? {
      spot_id: spotId,
      is_candidate: false,
      is_favorite: false,
      is_excluded: false,
      priority: null,
      personal_note: '',
      created_at: nowIso(),
      updated_at: nowIso(),
      deleted_at: null,
    }

  const saveMySpot = async (next: MySpot) => {
    await putRow('my_spots', { ...next, updated_at: nowIso() })
    await reload()
  }

  const startEdit = (spot: Spot | null) => {
    const form = spot ? { ...spot } : emptySpotForm()
    setEditing(form)
    const fac: Record<string, Availability> = {}
    if (spot) {
      for (const row of data.spot_facilities.filter((f) => f.spot_id === spot.spot_id)) fac[row.facility_type] = row.availability
    }
    setEditFacilities(fac)
  }

  const saveSpot = async () => {
    if (!editing) return
    if (!editing.name.trim()) {
      setMessage('施設名称を入力してください')
      return
    }
    const isNew = !editing.spot_id
    const spot: Spot = {
      ...editing,
      spot_id: editing.spot_id || newId(),
      created_at: editing.created_at || nowIso(),
      updated_at: nowIso(),
      deleted_at: null,
    }
    await putRow('spots', spot)
    // 設備は編集対象の種別だけ差し替える（他の種別の行は保持する）
    const facilityRows: SpotFacility[] = []
    for (const [type, availability] of Object.entries(editFacilities)) {
      const existing = data.spot_facilities.find((f) => f.spot_id === spot.spot_id && f.facility_type === type)
      facilityRows.push({
        facility_id: existing?.facility_id ?? newId(),
        spot_id: spot.spot_id,
        facility_type: type as FacilityType,
        availability,
        available_24h: existing?.available_24h ?? null,
        fee: existing?.fee ?? null,
        source_id: existing?.source_id ?? null,
        verified_at: existing?.verified_at ?? null,
        notes: existing?.notes ?? '',
      })
    }
    if (facilityRows.length > 0) await putRows('spot_facilities', facilityRows)
    if (isNew) {
      await putRow('spot_sources', {
        source_id: newId(),
        spot_id: spot.spot_id,
        source_type: 'MANUAL',
        external_id: spot.spot_id,
        source_url: '',
        source_name: spot.name,
        source_rating: null,
        source_updated_at: null,
        fetched_at: nowIso(),
        verified_at: null,
        attributes_json: '',
        notes: 'アプリから手動登録',
      })
    }
    setEditing(null)
    setSelectedId(spot.spot_id)
    await reload()
  }

  const softDeleteSpot = async (spot: Spot) => {
    await putRow('spots', { ...spot, deleted_at: nowIso(), updated_at: nowIso() })
    setSelectedId(null)
    await reload()
  }

  const saveStayLog = async () => {
    if (!stayForm) return
    await putRow('stay_logs', {
      ...stayForm,
      stay_id: stayForm.stay_id || newId(),
      created_at: stayForm.created_at || nowIso(),
      updated_at: nowIso(),
      deleted_at: null,
    })
    setStayForm(null)
    await reload()
  }

  const exportBackup = () => {
    const blob = new Blob([makeBackup(data)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `shachuhaku-map-backup-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    URL.revokeObjectURL(url)
  }

  const onImportFile = async (file: File) => {
    try {
      const text = await file.text()
      // importBackup 内で全件検証を通るまで何も書き込まない
      const next = await importBackup(text)
      setData(next)
      setMessage('バックアップを復元しました')
    } catch (e) {
      setMessage(`取り込みを拒否しました（データは変更されていません）: ${e instanceof Error ? e.message : String(e)}`)
    }
  }

  const spotDetail = (spot: Spot) => {
    const facilities = data.spot_facilities.filter((f) => f.spot_id === spot.spot_id)
    const sources = data.spot_sources.filter((s) => s.spot_id === spot.spot_id)
    const warning = freshnessWarning(spot, sources)
    const mine = mySpotFor(spot.spot_id)
    const logs = data.stay_logs.filter((l) => l.spot_id === spot.spot_id && !l.deleted_at)
    return (
      <div className="detail card">
        <div className="detail-head">
          <h3>{spot.name}</h3>
          <button onClick={() => setSelectedId(null)}>閉じる</button>
        </div>
        {warning && <p className="warning">⚠ {warning}：情報が古い可能性があります。利用前に公式情報で再確認してください。</p>}
        <p className="meta">
          {CATEGORY_LABELS[spot.category]}／{OVERNIGHT_LABELS[spot.overnight_status]}
          {spot.overnight_status_source && `（根拠：${SOURCE_LABELS[spot.overnight_status_source]}）`}
          {stayedIds.has(spot.spot_id) && '／宿泊済み'}
        </p>
        <p>{spot.address}</p>
        {spot.elevation_m != null && <p>標高 {spot.elevation_m}m</p>}
        {(spot.price_min != null || spot.price_max != null) && (
          <p>
            料金 {spot.price_min ?? '―'}円〜{spot.price_max ?? '―'}円
          </p>
        )}
        {spot.price_notes && <p className="note">{spot.price_notes}</p>}
        {spot.parking_capacity != null && <p>駐車 {spot.parking_capacity}台</p>}
        {(spot.check_in || spot.check_out) && (
          <p>
            チェックイン {spot.check_in || '―'}／チェックアウト {spot.check_out || '―'}
          </p>
        )}
        {spot.phone && <p>電話 {spot.phone}</p>}
        {spot.mapcode && <p>マップコード {spot.mapcode}</p>}
        {spot.official_url && (
          <p>
            <a href={spot.official_url} target="_blank" rel="noreferrer">
              公式サイト
            </a>
          </p>
        )}
        {facilities.length > 0 && (
          <p className="facilities">
            {facilities.map((f) => (
              <span key={f.facility_id} className={`chip fac-${f.availability.toLowerCase()}`}>
                {FACILITY_LABELS[f.facility_type]}：{f.availability === 'YES' ? 'あり' : f.availability === 'NO' ? 'なし' : '不明'}
                {f.fee != null && `（${f.fee}円）`}
              </span>
            ))}
          </p>
        )}
        {sources.length > 0 && (
          <div className="sources">
            <h4>情報源</h4>
            {sources.map((s) => (
              <p key={s.source_id} className="meta">
                {SOURCE_LABELS[s.source_type]}
                {s.source_updated_at && `（更新 ${s.source_updated_at}）`}
                {s.source_url && (
                  <>
                    {' '}
                    <a href={s.source_url} target="_blank" rel="noreferrer">
                      参照元
                    </a>
                  </>
                )}
                {s.notes && <span className="note"> {s.notes}</span>}
              </p>
            ))}
          </div>
        )}
        {logs.length > 0 && (
          <div className="sources">
            <h4>宿泊記録</h4>
            {logs.map((l) => (
              <p key={l.stay_id} className="meta">
                {l.arrival_at?.slice(0, 10) ?? '日付未記録'}：総合 {overallScore(l) ?? '―'}点{l.notes && `／${l.notes}`}
              </p>
            ))}
          </div>
        )}
        <div className="actions">
          <button onClick={() => void saveMySpot({ ...mine, is_candidate: !mine.is_candidate })}>{mine.is_candidate ? '候補から外す' : '候補に追加'}</button>
          <button onClick={() => void saveMySpot({ ...mine, is_favorite: !mine.is_favorite })}>{mine.is_favorite ? 'お気に入り解除' : 'お気に入り'}</button>
          <button onClick={() => void saveMySpot({ ...mine, is_excluded: !mine.is_excluded })}>{mine.is_excluded ? '除外を解除' : '除外する'}</button>
          <button
            onClick={() =>
              setStayForm({
                stay_id: '',
                spot_id: spot.spot_id,
                trip_id: data.trips[0]?.trip_id ?? null,
                arrival_at: new Date().toISOString().slice(0, 10),
                departure_at: null,
                nights: 1,
                cost: null,
                vehicle: 'シエンタ',
                weather: '',
                temperature_max: null,
                temperature_min: null,
                quietness_score: null,
                flatness_score: null,
                toilet_score: null,
                safety_score: null,
                congestion_score: null,
                comfort_score: null,
                convenience_score: null,
                revisit: null,
                notes: '',
                created_at: '',
                updated_at: '',
                deleted_at: null,
              })
            }
          >
            宿泊記録を追加
          </button>
          <button onClick={() => startEdit(spot)}>編集</button>
          <button className="danger" onClick={() => void softDeleteSpot(spot)}>
            削除
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="app">
      <header>
        <h1>車中泊マップ</h1>
        <span className="version">v{__APP_VERSION__}</span>
      </header>

      {tab === 'map' && (
        <main>
          <MapView data={data} spots={visibleSpots} onSelect={setSelectedId} />
          <p className="meta legend">ピン色：緑=宿泊済み／黄=候補／赤=車中泊禁止／青=その他</p>
          {selected && spotDetail(selected)}
        </main>
      )}

      {tab === 'spots' && (
        <main>
          <div className="filters">
            <input placeholder="名称・住所で検索" value={query} onChange={(e) => setQuery(e.target.value)} />
            <select value={category} onChange={(e) => setCategory(e.target.value as Category | '')}>
              <option value="">区分すべて</option>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {CATEGORY_LABELS[c]}
                </option>
              ))}
            </select>
            <select value={prefecture} onChange={(e) => setPrefecture(e.target.value)}>
              <option value="">都道府県すべて</option>
              {prefectures.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
            <select value={status} onChange={(e) => setStatus(e.target.value as OvernightStatus | '')}>
              <option value="">可否すべて</option>
              {OVERNIGHT_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {OVERNIGHT_LABELS[s]}
                </option>
              ))}
            </select>
            <div className="chip-row">
              {FILTER_FACILITIES.map((f) => (
                <button
                  key={f.type}
                  className={facilityFilters.includes(f.type) ? 'chip active' : 'chip'}
                  onClick={() =>
                    setFacilityFilters((prev) => (prev.includes(f.type) ? prev.filter((x) => x !== f.type) : [...prev, f.type]))
                  }
                >
                  {f.label}あり
                </button>
              ))}
            </div>
          </div>
          <button className="primary" onClick={() => startEdit(null)}>
            スポットを追加
          </button>
          <ul className="spot-list">
            {visibleSpots.map((spot) => {
              const sources = data.spot_sources.filter((s) => s.spot_id === spot.spot_id)
              const warning = freshnessWarning(spot, sources)
              return (
                <li key={spot.spot_id} className="card" onClick={() => setSelectedId(spot.spot_id)}>
                  <div className="spot-title">
                    <span className="dot" style={{ background: pinColor(spot, data) }} />
                    {spot.name}
                  </div>
                  <p className="meta">
                    {CATEGORY_LABELS[spot.category]}／{OVERNIGHT_LABELS[spot.overnight_status]}／{spot.prefecture}
                    {stayedIds.has(spot.spot_id) && '／宿泊済み'}
                  </p>
                  {warning && <p className="warning">⚠ {warning}</p>}
                </li>
              )
            })}
          </ul>
          {visibleSpots.length === 0 && <p className="meta">該当するスポットがありません</p>}
          {selected && spotDetail(selected)}
        </main>
      )}

      {tab === 'candidates' && (
        <main>
          {(
            [
              { title: '宿泊候補', rows: data.my_spots.filter((m) => m.is_candidate && !m.is_excluded) },
              { title: 'お気に入り', rows: data.my_spots.filter((m) => m.is_favorite && !m.is_excluded) },
              { title: '除外', rows: data.my_spots.filter((m) => m.is_excluded) },
            ] as const
          ).map((section) => (
            <section key={section.title}>
              <h2>{section.title}</h2>
              {section.rows.length === 0 && <p className="meta">なし</p>}
              <ul className="spot-list">
                {[...section.rows]
                  .sort((a, b) => (a.priority ?? 99) - (b.priority ?? 99))
                  .map((m) => {
                    const spot = data.spots.find((s) => s.spot_id === m.spot_id && !s.deleted_at)
                    if (!spot) return null
                    return (
                      <li key={m.spot_id} className="card">
                        <div className="spot-title" onClick={() => setSelectedId(spot.spot_id)}>
                          {spot.name}
                          {stayedIds.has(spot.spot_id) && <span className="meta">（宿泊済み）</span>}
                        </div>
                        <label className="priority">
                          優先度
                          <select
                            value={m.priority ?? ''}
                            onChange={(e) => void saveMySpot({ ...m, priority: e.target.value ? Number(e.target.value) : null })}
                          >
                            <option value="">未設定</option>
                            {[1, 2, 3, 4, 5].map((n) => (
                              <option key={n} value={n}>
                                {n}
                              </option>
                            ))}
                          </select>
                        </label>
                        {m.personal_note && <p className="note">{m.personal_note}</p>}
                      </li>
                    )
                  })}
              </ul>
              {selected && section.title === '宿泊候補' && spotDetail(selected)}
            </section>
          ))}
        </main>
      )}

      {tab === 'data' && (
        <main>
          <div className="card">
            <h2>データ件数</h2>
            {STORE_NAMES.map((name) => (
              <p key={name} className="meta">
                {name}：{data[name].length}件
              </p>
            ))}
            <p className="meta">
              旅行：{data.trips.map((t) => `${t.name}（${t.start_date}〜${t.end_date}）`).join('、') || 'なし'}
            </p>
          </div>
          <div className="card">
            <h2>情報源</h2>
            {data.source_sites.filter((s) => !s.deleted_at).length === 0 && <p className="meta">登録された情報源はありません。</p>}
            {data.source_sites
              .filter((s) => !s.deleted_at)
              .map((site) => (
                <div key={site.site_id}>
                  <p className="meta">
                    {site.name}（{site.source_type}）
                  </p>
                  <p className="meta">
                    <a href={site.top_url} target="_blank" rel="noreferrer">
                      {site.top_url}
                    </a>
                    {site.map_url && (
                      <>
                        {' ／ 地図：'}
                        <a href={site.map_url} target="_blank" rel="noreferrer">
                          車中泊マップ
                        </a>
                      </>
                    )}
                  </p>
                  {site.notes && <p className="meta">{site.notes}</p>}
                </div>
              ))}
          </div>
          <div className="card">
            <h2>バックアップ</h2>
            <p className="meta">JSONに全ストアを書き出します。取り込みは全件検証を通った場合のみ実行し、不正があれば全体を拒否して既存データは変更しません。</p>
            <div className="actions">
              <button className="primary" onClick={exportBackup}>
                バックアップを書き出す
              </button>
              <label className="file-label">
                バックアップを取り込む
                <input
                  type="file"
                  accept="application/json"
                  hidden
                  onChange={(e) => {
                    const f = e.target.files?.[0]
                    if (f) void onImportFile(f)
                    e.target.value = ''
                  }}
                />
              </label>
            </div>
            {message && <p className="note">{message}</p>}
          </div>
          <div className="card">
            <h2>データの扱い</h2>
            <p className="meta">
              外部スポット情報と個人記録（候補・宿泊記録・写真）は別の層です。スポット情報の更新で個人記録は上書き・削除されません。削除は deleted_at
              による論理削除です。
            </p>
            <button
              className="danger"
              onClick={async () => {
                for (const name of STORE_NAMES) {
                  for (const row of data[name]) {
                    const key = (row as unknown as Record<string, unknown>)[
                      name === 'spots'
                        ? 'spot_id'
                        : name === 'spot_sources'
                          ? 'source_id'
                          : name === 'source_sites'
                            ? 'site_id'
                            : name === 'spot_facilities'
                            ? 'facility_id'
                            : name === 'my_spots'
                              ? 'spot_id'
                              : name === 'stay_logs'
                                ? 'stay_id'
                                : name === 'stay_photos'
                                  ? 'photo_id'
                                  : name === 'nearby_places'
                                    ? 'nearby_id'
                                    : name === 'trips'
                                      ? 'trip_id'
                                      : 'trip_spot_id'
                    ] as string
                    await deleteRow(name, key)
                  }
                }
                await reload()
              }}
            >
              全データを消して初期データに戻す
            </button>
          </div>
        </main>
      )}

      {editing && (
        <div className="sheet">
          <h2>{editing.spot_id ? 'スポット編集' : 'スポット追加'}</h2>
          <SpotForm
            spot={editing}
            facilities={editFacilities}
            onChange={setEditing}
            onFacilitiesChange={setEditFacilities}
            onSave={() => void saveSpot()}
            onCancel={() => setEditing(null)}
          />
        </div>
      )}

      {stayForm && (
        <div className="sheet">
          <h2>宿泊記録</h2>
          <p className="meta">総合評価：{overallScore(stayForm) ?? '―'}点（未評価の項目は重みから外して計算）</p>
          <label>
            到着日
            <input
              type="date"
              value={stayForm.arrival_at?.slice(0, 10) ?? ''}
              onChange={(e) => setStayForm({ ...stayForm, arrival_at: e.target.value || null })}
            />
          </label>
          <label>
            旅行
            <select
              value={stayForm.trip_id ?? ''}
              onChange={(e) => setStayForm({ ...stayForm, trip_id: e.target.value || null })}
            >
              <option value="">なし</option>
              {data.trips.map((t) => (
                <option key={t.trip_id} value={t.trip_id}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
          {SCORE_KEYS.map((key) => (
            <label key={key}>
              {SCORE_LABELS[key]}
              {key === 'congestion_score' && '（5=空いている）'}
              <select
                value={stayForm[key] ?? ''}
                onChange={(e) => setStayForm({ ...stayForm, [key]: e.target.value ? Number(e.target.value) : null })}
              >
                <option value="">未評価</option>
                {[1, 2, 3, 4, 5].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
          ))}
          <label>
            費用（円）
            <input
              type="number"
              value={stayForm.cost ?? ''}
              onChange={(e) => setStayForm({ ...stayForm, cost: e.target.value ? Number(e.target.value) : null })}
            />
          </label>
          <label>
            次回も利用したい
            <select
              value={stayForm.revisit == null ? '' : stayForm.revisit ? 'yes' : 'no'}
              onChange={(e) => setStayForm({ ...stayForm, revisit: e.target.value === '' ? null : e.target.value === 'yes' })}
            >
              <option value="">未記録</option>
              <option value="yes">はい</option>
              <option value="no">いいえ</option>
            </select>
          </label>
          <label>
            メモ
            <textarea value={stayForm.notes} onChange={(e) => setStayForm({ ...stayForm, notes: e.target.value })} />
          </label>
          <div className="actions">
            <button className="primary" onClick={() => void saveStayLog()}>
              保存
            </button>
            <button onClick={() => setStayForm(null)}>キャンセル</button>
          </div>
        </div>
      )}

      <nav className="tabbar">
        {(
          [
            ['map', '地図'],
            ['spots', 'スポット'],
            ['candidates', '候補'],
            ['data', 'データ'],
          ] as [Tab, string][]
        ).map(([key, label]) => (
          <button key={key} className={tab === key ? 'active' : ''} onClick={() => setTab(key)}>
            {label}
          </button>
        ))}
      </nav>
    </div>
  )
}

function SpotForm({
  spot,
  facilities,
  onChange,
  onFacilitiesChange,
  onSave,
  onCancel,
}: {
  spot: Spot
  facilities: Record<string, Availability>
  onChange: (s: Spot) => void
  onFacilitiesChange: (f: Record<string, Availability>) => void
  onSave: () => void
  onCancel: () => void
}) {
  const set = <K extends keyof Spot>(key: K, value: Spot[K]) => onChange({ ...spot, [key]: value })
  const numOrNull = (v: string) => (v === '' ? null : Number(v))
  const editableFacilities: FacilityType[] = ['TOILET', 'ONSEN', 'SHOWER', 'POWER', 'WATER', 'GARBAGE', 'WIFI', 'LAUNDRY', 'EV_CHARGER', 'MOBILE_SIGNAL']
  return (
    <div className="form">
      <label>
        施設名称
        <input value={spot.name} onChange={(e) => set('name', e.target.value)} />
      </label>
      <label>
        区分
        <select value={spot.category} onChange={(e) => set('category', e.target.value as Category)}>
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {CATEGORY_LABELS[c]}
            </option>
          ))}
        </select>
      </label>
      <label>
        車中泊可否（根拠なしに「可」にしないこと）
        <select value={spot.overnight_status} onChange={(e) => set('overnight_status', e.target.value as OvernightStatus)}>
          {OVERNIGHT_STATUSES.map((s) => (
            <option key={s} value={s}>
              {OVERNIGHT_LABELS[s]}
            </option>
          ))}
        </select>
      </label>
      <label>
        都道府県
        <input value={spot.prefecture} onChange={(e) => set('prefecture', e.target.value)} />
      </label>
      <label>
        市区町村
        <input value={spot.city} onChange={(e) => set('city', e.target.value)} />
      </label>
      <label>
        住所
        <input value={spot.address} onChange={(e) => set('address', e.target.value)} />
      </label>
      <div className="row">
        <label>
          緯度
          <input type="number" step="0.000001" value={spot.latitude} onChange={(e) => set('latitude', Number(e.target.value))} />
        </label>
        <label>
          経度
          <input type="number" step="0.000001" value={spot.longitude} onChange={(e) => set('longitude', Number(e.target.value))} />
        </label>
      </div>
      <div className="row">
        <label>
          料金 最小（円）
          <input type="number" value={spot.price_min ?? ''} onChange={(e) => set('price_min', numOrNull(e.target.value))} />
        </label>
        <label>
          料金 最大（円）
          <input type="number" value={spot.price_max ?? ''} onChange={(e) => set('price_max', numOrNull(e.target.value))} />
        </label>
      </div>
      <label>
        料金メモ
        <input value={spot.price_notes} onChange={(e) => set('price_notes', e.target.value)} />
      </label>
      <div className="row">
        <label>
          駐車台数
          <input type="number" value={spot.parking_capacity ?? ''} onChange={(e) => set('parking_capacity', numOrNull(e.target.value))} />
        </label>
        <label>
          標高（m）
          <input type="number" value={spot.elevation_m ?? ''} onChange={(e) => set('elevation_m', numOrNull(e.target.value))} />
        </label>
      </div>
      <div className="row">
        <label>
          チェックイン
          <input value={spot.check_in} onChange={(e) => set('check_in', e.target.value)} />
        </label>
        <label>
          チェックアウト
          <input value={spot.check_out} onChange={(e) => set('check_out', e.target.value)} />
        </label>
      </div>
      <label>
        電話
        <input value={spot.phone} onChange={(e) => set('phone', e.target.value)} />
      </label>
      <label>
        マップコード
        <input value={spot.mapcode} onChange={(e) => set('mapcode', e.target.value)} />
      </label>
      <label>
        公式URL
        <input value={spot.official_url} onChange={(e) => set('official_url', e.target.value)} />
      </label>
      <label className="checkbox">
        <input type="checkbox" checked={spot.reservation_required} onChange={(e) => set('reservation_required', e.target.checked)} />
        予約が必要
      </label>
      <h3>設備</h3>
      {editableFacilities.map((type) => (
        <label key={type}>
          {FACILITY_LABELS[type]}
          <select
            value={facilities[type] ?? ''}
            onChange={(e) => {
              const next = { ...facilities }
              if (e.target.value === '') delete next[type]
              else next[type] = e.target.value as Availability
              onFacilitiesChange(next)
            }}
          >
            <option value="">記録しない</option>
            {AVAILABILITIES.map((a) => (
              <option key={a} value={a}>
                {a === 'YES' ? 'あり' : a === 'NO' ? 'なし' : '不明'}
              </option>
            ))}
          </select>
        </label>
      ))}
      <div className="actions">
        <button className="primary" onClick={onSave}>
          保存
        </button>
        <button onClick={onCancel}>キャンセル</button>
      </div>
    </div>
  )
}
