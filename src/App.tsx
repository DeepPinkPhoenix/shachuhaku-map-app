import { useEffect, useMemo, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import 'leaflet.markercluster'
import 'leaflet.markercluster/dist/MarkerCluster.css'
import {
  AVAILABILITIES,
  CATEGORIES,
  CATEGORY_LABELS,
  FACILITY_LABELS,
  OVERNIGHT_DEFINITIONS, OVERNIGHT_LABELS,
  OVERNIGHT_STATUSES,
  SOURCE_LABELS,
  SOURCE_TYPES,
  STORE_NAMES,
  applyTonight,
  compareDatasetVersions,
  filterSpots,
  formatDistance,
  freshnessWarning,
  hasProhibitionMemo,
  isClosedSpot,
  isStaleFxtecInfo,
  googleMapsDirectionsUrl,
  googleMapsPlaceUrl,
  officialUrlLabel,
  haversineMeters,
  localDateString,
  LIST_PAGE_SIZE,
  pageSpots,
  planMarkerDiff,
  makeBackup,
  parseDataset,
  parseDatasetVersionFile,
  newId,
  nowIso,
  isKaikatsuSpot,
  isLawsonSpot,
  CATEGORY_LETTERS, MAP_LAYERS, type MapLayerId, pinStyle,
  priceLabel,
  sortSpotsByDistance,
  tonightSpotId,
  type AppData,
  type Availability,
  type Category,
  type FacilityType,
  type LatLng,
  type MySpot,
  type OvernightStatus,
  type Spot,
  type SpotFacility,
  type SourceEntryInput,
  type SourceType,
  type SpotSource,
  validateBackup,
  validateSpotEntry,
} from './model'
import { applyDatasetSync, importBackup, loadAll, putRow, readRecoveryBackup, resetToSeed, saveSpotRows, softDeleteSpot as deleteSpot, type RecoveryBackup } from './db'

const DATASET_META_KEY = 'shachuhaku-dataset-v1'
interface DatasetMeta { version: string; ids: string[] }
function readDatasetMeta(): DatasetMeta | null {
  try {
    const raw = localStorage.getItem(DATASET_META_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as DatasetMeta
    return typeof parsed.version === 'string' && Array.isArray(parsed.ids) ? parsed : null
  } catch { return null }
}

// 準拠仕様: docs/carstay_design_v1.0.html
// 対象はスポット検索・比較・選定のみ。宿泊記録・旅行管理のUIは持たない
// （stay_logs / trips 等のストアとデータは保持し、UIからのみ撤去している）。

type Tab = 'map' | 'list' | 'favorites'

/** 絞り込みチップで選べる設備（編集フォームで扱う設備と揃える） */
const FILTER_FACILITIES: FacilityType[] = [
  'TOILET',
  'ONSEN',
  'SHOWER',
  'POWER',
  'WATER',
  'GARBAGE',
  'WIFI',
  'LAUNDRY',
  'EV_CHARGER',
  'MOBILE_SIGNAL',
  'JRVA',
]


interface MapCenter extends LatLng {
  seq: number
}

function MapView({
  spots,
  favoriteIds,
  onsenIds,
  tonightId,
  userPos,
  center,
  layerId,
  onSelect,
}: {
  spots: Spot[]
  favoriteIds: Set<string>
  onsenIds: Set<string>
  tonightId: string | null
  userPos: LatLng | null
  center: MapCenter | null
  layerId: MapLayerId
  onSelect: (id: string) => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  const mapRef = useRef<L.Map | null>(null)
  const tileRef = useRef<L.TileLayer | null>(null)

  useEffect(() => {
    if (!ref.current) return
    if (!mapRef.current) {
      mapRef.current = L.map(ref.current).setView([37.5, 138.5], 5)
    }
    const def = MAP_LAYERS.find((l) => l.id === layerId) ?? MAP_LAYERS[0]
    if (tileRef.current) tileRef.current.remove()
    tileRef.current = L.tileLayer(def.url, { attribution: def.attribution, maxZoom: def.maxZoom }).addTo(mapRef.current)
    tileRef.current.bringToBack()
  }, [layerId])

  const clusterRef = useRef<L.MarkerClusterGroup | null>(null)
  const markersRef = useRef(new Map<string, { marker: L.Marker; sig: string }>())
  const userMarkerRef = useRef<L.CircleMarker | null>(null)

  // マーカーはスポット単位で保持し、差分だけを更新する（設計書 §69）。
  // ピンのタップでは詳細シートだけを開く（ポップアップは出さない、§71）。
  useEffect(() => {
    if (!ref.current) return
    if (!mapRef.current) {
      mapRef.current = L.map(ref.current).setView([37.5, 138.5], 5)
    }
    const map = mapRef.current
    if (!clusterRef.current) {
      clusterRef.current = L.markerClusterGroup({
        maxClusterRadius: 25,
        disableClusteringAtZoom: 14,
        showCoverageOnHover: false,
        chunkedLoading: true,
        iconCreateFunction: (cluster) => {
          const count = cluster.getChildCount()
          const size = count < 10 ? 26 : count < 100 ? 34 : 42
          return L.divIcon({
            className: 'cluster-wrap',
            html: `<div class="cluster-pin" style="width:${size}px;height:${size}px;font-size:${count < 10 ? 10 : count < 100 ? 12 : 14}px">${count}</div>`,
            iconSize: L.point(size, size),
          })
        },
      }).addTo(map)
    }
    const layer = clusterRef.current
    const iconFor = (spot: Spot) => {
      const style = pinStyle(spot.overnight_status)
      const star = favoriteIds.has(spot.spot_id) ? '<span class="pin-star">★</span>' : ''
      const onsen = onsenIds.has(spot.spot_id) ? '<span class="pin-onsen">♨</span>' : ''
      const tonight = spot.spot_id === tonightId ? '<span class="pin-tonight">今夜</span>' : ''
      return isLawsonSpot(spot) || isKaikatsuSpot(spot)
        ? L.divIcon({
            className: 'lawson-pin-wrap',
            html: `<div class="lawson-pin"><img class="lawson-img" src="${isLawsonSpot(spot) ? '/lawson-pin.png' : '/kaikatsu-pin.png'}" alt="${isLawsonSpot(spot) ? 'LAWSON' : '快活CLUB'}">${tonight}${star}${onsen}</div>`,
            iconSize: [20, 20],
            iconAnchor: [10, 18],
          })
        : L.divIcon({
            className: 'spot-pin-wrap',
            html: `<div class="spot-pin${CATEGORY_LETTERS[spot.category].length > 1 ? ' spot-pin-small' : ''}" style="background:${style.color}">${CATEGORY_LETTERS[spot.category]}${tonight}${star}${onsen}</div>`,
            iconSize: [20, 20],
            iconAnchor: [10, 10],
          })
    }
    const sigFor = (spot: Spot) => [
      spot.latitude, spot.longitude, spot.category, spot.overnight_status,
      favoriteIds.has(spot.spot_id) ? 'fav' : '',
      onsenIds.has(spot.spot_id) ? 'onsen' : '',
      spot.spot_id === tonightId ? 'tonight' : '',
      isLawsonSpot(spot) ? 'lawson' : isKaikatsuSpot(spot) ? 'kaikatsu' : '',
    ].join('|')
    const byId = new Map(spots.map((spot) => [spot.spot_id, spot]))
    const nextSigs = new Map(spots.map((spot) => [spot.spot_id, sigFor(spot)]))
    const prevSigs = new Map([...markersRef.current].map(([id, row]) => [id, row.sig]))
    const diff = planMarkerDiff(prevSigs, nextSigs)
    for (const id of diff.remove) {
      const row = markersRef.current.get(id)
      if (row) layer.removeLayer(row.marker)
      markersRef.current.delete(id)
    }
    for (const id of diff.add) {
      const spot = byId.get(id)
      if (!spot) continue
      const marker = L.marker([spot.latitude, spot.longitude], { icon: iconFor(spot) })
      marker.on('click', () => onSelect(spot.spot_id))
      layer.addLayer(marker)
      markersRef.current.set(id, { marker, sig: nextSigs.get(id) ?? '' })
    }
    for (const id of diff.update) {
      const spot = byId.get(id)
      const row = markersRef.current.get(id)
      if (!spot || !row) continue
      row.marker.setLatLng([spot.latitude, spot.longitude])
      row.marker.setIcon(iconFor(spot))
      row.sig = nextSigs.get(id) ?? ''
      layer.refreshClusters(row.marker)
    }
  }, [spots, favoriteIds, onsenIds, tonightId, onSelect])

  useEffect(() => {
    if (!ref.current) return
    if (!mapRef.current) {
      mapRef.current = L.map(ref.current).setView([37.5, 138.5], 5)
    }
    const map = mapRef.current
    if (userMarkerRef.current) {
      userMarkerRef.current.remove()
      userMarkerRef.current = null
    }
    if (userPos) {
      userMarkerRef.current = L.circleMarker([userPos.latitude, userPos.longitude], {
        radius: 8,
        color: '#fff',
        weight: 2,
        fillColor: '#4285ef',
        fillOpacity: 1,
      })
        .addTo(map)
        .bindPopup('現在地')
    }
  }, [userPos])

  useEffect(() => {
    if (mapRef.current && center) {
      // §12 中心だけ戻す。拡大して見ている場合はズームを変えない
      mapRef.current.setView([center.latitude, center.longitude], Math.max(mapRef.current.getZoom(), 11))
    }
  }, [center])

  useEffect(() => {
    if (!ref.current) return
    const observer = new ResizeObserver(() => mapRef.current?.invalidateSize({ pan: false }))
    observer.observe(ref.current)
    return () => observer.disconnect()
  }, [])

  return <div ref={ref} className="map" />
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

interface FilterState {
  query: string
  category: Category | ''
  prefecture: string
  status: OvernightStatus | ''
  allowedOnly: boolean
  priceMax: string
  minElevation: string
  facilityTypes: FacilityType[]
  sortDist: boolean
}

function FilterBar({
  value,
  onChange,
  userPos,
  onLocate,
  geoNote,
}: {
  value: FilterState
  onChange: (next: FilterState) => void
  userPos: LatLng | null
  onLocate: () => void
  geoNote: string
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [draft, setDraft] = useState(value)
  const set = <K extends keyof FilterState>(key: K, next: FilterState[K]) =>
    setDraft((current) => ({ ...current, [key]: next }))
  const count = [value.category, value.prefecture, value.status, value.allowedOnly,
    value.priceMax, value.minElevation, value.sortDist].filter(Boolean).length + value.facilityTypes.length

  return (
    <div className="filters">
      <input aria-label="施設名で検索" placeholder="施設名で検索" value={value.query}
        onChange={(e) => onChange({ ...value, query: e.target.value })} />
      <button aria-haspopup="dialog" onClick={() => {
        setDraft(value)
        dialog.current?.showModal()
      }}>絞り込み{count ? ` (${count})` : ''}</button>
      <dialog ref={dialog} className="map-dialog" aria-label="絞り込み条件">
        <div className="dialog-header">
          <h2>絞り込み</h2>
          <button onClick={() => dialog.current?.close()}>閉じる</button>
        </div>
        <div className="filter-panel">
          <p className="meta">設備（すべて「あり」のスポットのみ）</p>
          <div className="chip-row">
            {FILTER_FACILITIES.map((type) => (
              <button
                key={type}
                className={draft.facilityTypes.includes(type) ? 'chip active' : 'chip'}
                aria-pressed={draft.facilityTypes.includes(type)}
                onClick={() =>
                  set(
                    'facilityTypes',
                    draft.facilityTypes.includes(type)
                      ? draft.facilityTypes.filter((x) => x !== type)
                      : [...draft.facilityTypes, type],
                  )
                }
              >
                {FACILITY_LABELS[type]}
              </button>
            ))}
          </div>
        <select value={draft.category} onChange={(e) => set('category', e.target.value as Category | '')} aria-label="区分">
          <option value="">区分すべて</option>
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {CATEGORY_LABELS[c]}
            </option>
          ))}
        </select>
          <select value={draft.status} onChange={(e) => set('status', e.target.value as OvernightStatus | '')} aria-label="車中泊可否">
            <option value="">可否すべて</option>
            {OVERNIGHT_STATUSES.map((s) => (
              <option key={s} value={s}>
                {OVERNIGHT_LABELS[s]}
              </option>
            ))}
          </select>
          <label className="checkbox">
            <input type="checkbox" checked={draft.allowedOnly} onChange={(e) => set('allowedOnly', e.target.checked)} />
            車中泊可・条件付き可のみ
          </label>
          <div className="row">
            <label>
              料金上限（円）
              <input
                type="number"
                min="0"
                placeholder="上限なし"
                value={draft.priceMax}
                onChange={(e) => set('priceMax', e.target.value)}
              />
            </label>
            <label>
              最低標高（m）
              <input
                type="number"
                min="0"
                placeholder="指定なし"
                value={draft.minElevation}
                onChange={(e) => set('minElevation', e.target.value)}
              />
            </label>
          </div>
          <div className="filter-row">
            <button onClick={onLocate}>現在地を取得</button>
            <label className="checkbox">
              <input
                type="checkbox"
                checked={draft.sortDist}
                disabled={!userPos}
                onChange={(e) => set('sortDist', e.target.checked)}
              />
              現在地から近い順
            </label>
          </div>
          {geoNote && <p className="meta">{geoNote}</p>}
        </div>
        <div className="dialog-actions">
          <button onClick={() => setDraft({
            ...draft, category: '', prefecture: '', status: '', allowedOnly: false,
            priceMax: '', minElevation: '', facilityTypes: [], sortDist: false,
          })}>クリア</button>
          <button className="primary" onClick={() => {
            onChange({ ...draft, query: value.query })
            dialog.current?.close()
          }}>適用</button>
        </div>
      </dialog>
    </div>
  )
}

function NearbyFacilities({ spot, data, onsenIds }: {
  spot: Spot
  data: AppData
  onsenIds: ReadonlySet<string>
}) {
  const places = data.nearby_places
    .filter((place) => place.spot_id === spot.spot_id)
    .map((place) => ({
      ...place,
      distance: place.distance_m ?? (
        place.latitude != null && place.longitude != null
          ? haversineMeters(spot.latitude, spot.longitude, place.latitude, place.longitude)
          : null
      ),
    }))
    .sort((a, b) => (a.distance ?? Infinity) - (b.distance ?? Infinity))

  const baths = sortSpotsByDistance(data.spots.filter((candidate) =>
    candidate.spot_id !== spot.spot_id && onsenIds.has(candidate.spot_id)
    && !candidate.deleted_at && !isClosedSpot(candidate),
  ), spot).filter(({ distance_m }) => distance_m <= 10_000).slice(0, 3)

  return (
    <details className="spot-extra">
      <summary>周辺施設</summary>
      {places.length > 0 && (
        <ul className="nearby-facilities">
          {places.map((place) => (
            <li key={place.nearby_id}>
              <strong>{place.name}</strong>
              <p className="meta">
                {[place.category === 'SHOP' ? '買い物' : place.category,
                  place.distance != null ? `約${formatDistance(place.distance)}` : '距離不明',
                  place.price != null ? `${place.price.toLocaleString('ja-JP')}円` : '',
                  place.business_hours,
                  place.verified_at ? `確認日 ${place.verified_at.slice(0, 10)}` : '',
                ].filter(Boolean).join('／')}
              </p>
              {/^https?:\/\//i.test(place.source_url) && (
                <a className="button-link" href={place.source_url} target="_blank" rel="noreferrer">
                  出典を開く
                </a>
              )}
            </li>
          ))}
        </ul>
      )}
      {baths.length > 0 && (
        <>
          <h4>近くの温泉・風呂</h4>
          <ul className="nearby-facilities">
            {baths.map(({ spot: bath, distance_m }) => (
              <li key={bath.spot_id}>
                <strong>{bath.name}</strong>
                <p className="meta">直線で約{formatDistance(distance_m)}</p>
                <a className="button-link" href={googleMapsPlaceUrl(bath)} target="_blank" rel="noreferrer"
                  aria-label={`${bath.name}をGoogleマップで開く`}>地図で見る</a>
              </li>
            ))}
          </ul>
          <p className="meta">外来入浴の可否と営業時間は、利用前に施設へご確認ください。</p>
        </>
      )}
      {places.length === 0 && baths.length === 0 && (
        <p className="meta">登録・掲載されている周辺施設は見つかりませんでした。</p>
      )}
    </details>
  )
}

function SpotDetailSheet({
  spot,
  data,
  onsenIds,
  mine,
  isTonight,
  onClose,
  onToggleFavorite,
  onToggleTonight,
  onSaveMySpot,
  onEdit,
  onDelete,
  operationMessage,
}: {
  spot: Spot
  data: AppData
  onsenIds: ReadonlySet<string>
  mine: MySpot
  isTonight: boolean
  onClose: () => void
  onToggleFavorite: () => void
  onToggleTonight: () => void
  onSaveMySpot: (next: MySpot) => void
  onEdit: () => void
  onDelete: () => void
  operationMessage: string
}) {
  const [note, setNote] = useState(mine.personal_note)
  const facilities = data.spot_facilities.filter((f) => f.spot_id === spot.spot_id)
  const sources = data.spot_sources.filter((s) => s.spot_id === spot.spot_id)
  const warning = freshnessWarning(spot, sources)
  const toilet = facilities.find((f) => f.facility_type === 'TOILET')
  const toiletLabel = toilet?.availability === 'YES'
    ? toilet.available_24h === true ? '24時間利用可'
      : toilet.available_24h === false ? 'あり（24時間利用不可）' : 'あり（利用時間は未確認）'
    : toilet?.availability === 'NO' ? 'なし' : '未確認'
  const statusStyle = pinStyle(spot.overnight_status)
  return (
    <>
      <div className="sheet-backdrop" onClick={onClose} />
      <div className="bottom-sheet" role="dialog" aria-label="スポット詳細">
        <div className="detail-head">
          <h3>{spot.name}</h3>
          <div className="detail-head-actions">
            <button className="star-button" onClick={onToggleFavorite} aria-label="お気に入り" aria-pressed={mine.is_favorite}>
              {mine.is_favorite ? '★' : '☆'}
            </button>
            <button onClick={onClose}>閉じる</button>
          </div>
        </div>
        <div className="spot-summary-status">
          <span className="pin-badge" style={{ background: statusStyle.color }}>{statusStyle.letter}</span>
          <strong>{OVERNIGHT_LABELS[spot.overnight_status]}</strong>
          <span className="meta">{CATEGORY_LABELS[spot.category]}</span>
        </div>
        {operationMessage && <p role="status" className="notice">{operationMessage}</p>}
        {warning && <p className="warning">⚠ {warning}。利用前に再確認してください。</p>}
        {isClosedSpot(spot) && <p className="warning">⚠ 休止・閉業と記録されています。利用できません。</p>}
        {hasProhibitionMemo(spot) && (
          <p className="warning">⚠ 車中泊禁止・不可のメモがあります。公式に確認するまで車中泊しないでください。</p>
        )}
        <p className="meta">
          {spot.overnight_status_source && `（根拠：${SOURCE_LABELS[spot.overnight_status_source]}）`}
          {facilities.some((f) => f.facility_type === 'JRVA' && f.availability === 'YES') && (
            <span className="jrva-badge">日本RV協会認定</span>
          )}
        </p>
        <section className="spot-summary" aria-label="利用の目安">
          {(spot.check_in || spot.check_out || spot.parking_capacity != null || spot.reservation_required || spot.business_status) && (
            <div>
              <h4>利用条件</h4>
              {spot.business_status && <p className="meta">営業状況：{spot.business_status}</p>}
              {(spot.check_in || spot.check_out) && (
                <p className="meta">
                  チェックイン {spot.check_in || '―'}／チェックアウト {spot.check_out || '―'}
                </p>
              )}
              {spot.parking_capacity != null && <p className="meta">駐車 {spot.parking_capacity}台</p>}
              {spot.reservation_required && <p className="meta">予約が必要</p>}
            </div>
          )}
          <dl className="spot-summary-facts">
            <div><dt>料金</dt><dd>{priceLabel(spot)}{spot.price_notes && <small>{spot.price_notes}</small>}</dd></div>
            <div><dt>トイレ</dt><dd>{toiletLabel}</dd></div>
          </dl>
          {spot.official_url && (
            <a className="button-link" href={spot.official_url} target="_blank" rel="noreferrer">
              {officialUrlLabel(spot.official_url)}
            </a>
          )}
          <p className="meta">
            最終確認日：{spot.last_verified_at ? spot.last_verified_at.slice(0, 10) : '確認日なし'}
            {spot.overnight_verified_at && `／可否確認日：${spot.overnight_verified_at.slice(0, 10)}`}
          </p>
        </section>
        <NearbyFacilities spot={spot} data={data} onsenIds={onsenIds} />
        <details className="spot-extra">
          <summary>所在地・設備・出典</summary>
          <p>{spot.address}</p>
          <p>標高 {spot.elevation_m != null ? `${spot.elevation_m}m` : '不明'}</p>
          {spot.phone && <p className="meta">電話 {spot.phone}</p>}
          {spot.mapcode && <p className="meta">マップコード {spot.mapcode}</p>}
          {facilities.length > 0 && (
            <p className="facilities">
              {facilities.filter((f) => f.facility_type !== 'JRVA').map((f) => (
                <span key={f.facility_id} className={`chip fac-${f.availability.toLowerCase()}`}>
                  {FACILITY_LABELS[f.facility_type]}：{f.availability === 'YES' ? 'あり' : f.availability === 'NO' ? 'なし' : '不明'}
                  {f.fee != null && `（${f.fee}円）`}
                </span>
              ))}
            </p>
          )}
          {sources.length > 0 && (
            <div>
              <h4>出典</h4>
              {isStaleFxtecInfo(sources) && (
                <p className="warning">⚠ 出典情報が古い可能性があります（2022年より前の更新）。利用前に再確認してください。</p>
              )}
              {sources.map((s) => (
                <p key={s.source_id} className="meta">
                  {SOURCE_LABELS[s.source_type]}
                  {s.source_updated_at && `（更新 ${s.source_updated_at.slice(0, 10)}）`}
                  {s.verified_at && `（確認 ${s.verified_at.slice(0, 10)}）`}
                  {s.source_url && (
                    <>
                      {' '}
                      <a href={s.source_url} target="_blank" rel="noreferrer">
                        参照元を開く
                      </a>
                    </>
                  )}
                  {s.notes && <span className="note"> {s.notes}</span>}
                </p>
              ))}
            </div>
          )}
        </details>
        <div>
          <h4>個人メモ</h4>
          <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} placeholder="自分のメモ（端末内にのみ保存）" />
          <div className="actions">
            <button onClick={() => onSaveMySpot({ ...mine, personal_note: note })}>メモを保存</button>
          </div>
        </div>
        <div className="actions">
          <button className={isTonight ? '' : 'primary'} onClick={onToggleTonight}>
            {isTonight ? '今夜の宿を取り消す' : '今夜の宿にする'}
          </button>
        </div>
        <div className="actions">
          <a className="button-link" href={googleMapsPlaceUrl(spot)} target="_blank" rel="noreferrer">
            Googleマップ
          </a>
          <a className="button-link" href={googleMapsDirectionsUrl(spot)} target="_blank" rel="noreferrer">
            Gマップ経路共有
          </a>
          <button onClick={onEdit}>編集</button>
          <button className="danger" onClick={onDelete}>
            削除
          </button>
        </div>
      </div>
    </>
  )
}

export default function App() {
  const [data, setData] = useState<AppData | null>(null)
  const [loadError, setLoadError] = useState('')
  const [message, setMessage] = useState('')
  // §63 通知は6秒で自動的に消す（重ね表示でレイアウトを押し下げない）
  useEffect(() => {
    if (!message) return
    const timer = setTimeout(() => setMessage(''), 6000)
    return () => clearTimeout(timer)
  }, [message])
  const [busy, setBusy] = useState(false)
  const busyRef = useRef(false)
  const [recovery, setRecovery] = useState<RecoveryBackup | undefined>()
  const runOperation = async (work: () => Promise<void>) => {
    if (busyRef.current) return
    busyRef.current = true
    setBusy(true)
    setMessage('')
    try { await work() }
    catch (error) { setMessage(`操作を完了できませんでした：${error instanceof Error ? error.message : String(error)}`) }
    finally {
      try { setRecovery(await readRecoveryBackup()) }
      catch { setMessage((value) => `${value} 変更前バックアップを読み出せませんでした。`) }
      busyRef.current = false
      setBusy(false)
    }
  }
  const [tab, setTab] = useState<Tab>('map')
  const [settingsOpen, setSettingsOpen] = useState(false)
  const legendDialog = useRef<HTMLDialogElement>(null)
  const [filters, setFilters] = useState<FilterState>({
    query: '',
    category: '',
    prefecture: '',
    status: '',
    allowedOnly: false,
    priceMax: '',
    minElevation: '',
    facilityTypes: [],
    sortDist: false,
  })
  const [tonightCandidates, setTonightCandidates] = useState(false)
  const [listLimit, setListLimit] = useState(LIST_PAGE_SIZE)
  // 一覧の表示件数制限（設計書 §23）。条件を変えたら先頭100件に戻る。
  useEffect(() => { setListLimit(LIST_PAGE_SIZE) }, [filters, tonightCandidates])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [editing, setEditing] = useState<Spot | null>(null)
  const [editFacilities, setEditFacilities] = useState<Record<string, Availability>>({})
  const emptySourceInput = (): SourceEntryInput => ({ source_type: 'MANUAL', source_url: '', external_id: '', source_updated_at: '' })
  const [editSource, setEditSource] = useState<SourceEntryInput>(emptySourceInput())
  const [datasetVersion, setDatasetVersion] = useState<string | null>(() => readDatasetMeta()?.version ?? null)
  const [userPos, setUserPos] = useState<LatLng | null>(null)
  const [center, setCenter] = useState<MapCenter | null>(null)
  const [geoNote, setGeoNote] = useState('')
  const [mapLayer, setMapLayer] = useState<MapLayerId>(() => {
    try {
      const saved = localStorage.getItem('shachuhaku-map-layer')
      return MAP_LAYERS.some((l) => l.id === saved) ? (saved as MapLayerId) : 'standard'
    } catch { return 'standard' }
  })
  const changeMapLayer = (id: MapLayerId) => {
    setMapLayer(id)
    try { localStorage.setItem('shachuhaku-map-layer', id) } catch { /* 保存できなくても表示は切り替える */ }
  }
  const [online, setOnline] = useState<boolean>(() => navigator.onLine)

  const reload = async () => setData(await loadAll())

  useEffect(() => {
    // §63 初期表示を先に描画し、データセット同期はその後に始める
    void loadAll()
      .then((loaded) => { setData(loaded); setTimeout(() => void syncDataset(), 300) })
      .catch((error: unknown) => { setLoadError(error instanceof Error ? error.message : String(error)); setTimeout(() => void syncDataset(), 300) })
    void readRecoveryBackup().then(setRecovery).catch(() => setMessage('変更前バックアップを読み出せませんでした。'))
    // スポットデータセットの同期（設計書 §17）。失敗しても端末内のデータで続行する。
    const syncDataset = async () => {
      try {
        if (!navigator.onLine) return
        const storedMeta = readDatasetMeta()
        // §68 版数だけの軽量チェックを先に行い、新しくなければ全量を取得しない。
        // 軽量ファイルが取れない場合は従来どおり全量取得に進む。
        if (storedMeta) {
          try {
            const vres = await fetch('/data/spots-version.json', { cache: 'no-store' })
            if (vres.ok) {
              const remoteVersion = parseDatasetVersionFile(await vres.json())
              if (remoteVersion && compareDatasetVersions(remoteVersion, storedMeta.version) <= 0) return
            }
          } catch { /* 軽量チェック失敗時は全量取得へ進む */ }
        }
        const res = await fetch('/data/spots.json', { cache: 'no-store' })
        if (!res.ok) return
        const dataset = parseDataset(await res.json())
        const stored = readDatasetMeta()
        if (stored && compareDatasetVersions(dataset.dataset_version, stored.version) <= 0) return
        await applyDatasetSync(dataset, stored?.ids ?? [])
        try {
          localStorage.setItem(DATASET_META_KEY, JSON.stringify({ version: dataset.dataset_version, ids: dataset.spots.map((s) => s.spot_id) } satisfies DatasetMeta))
        } catch { /* 保存できなくても同期自体は完了している */ }
        setDatasetVersion(dataset.dataset_version)
        setData(await loadAll())
        setMessage(`スポットデータを更新しました（版数 ${dataset.dataset_version}）`)
      } catch { /* 取得・検証に失敗した場合は端末内のデータで続行する */ }
    }
  }, [])

  useEffect(() => {
    const on = () => setOnline(true)
    const off = () => setOnline(false)
    window.addEventListener('online', on)
    window.addEventListener('offline', off)
    return () => {
      window.removeEventListener('online', on)
      window.removeEventListener('offline', off)
    }
  }, [])

  const showTonightCandidates = tab === 'list' && tonightCandidates
  const sortByDistance = filters.sortDist || showTonightCandidates

  const filtered = useMemo(() => {
    if (!data) return []
    const results = filterSpots(data.spots, data.spot_facilities, {
      query: filters.query,
      category: filters.category,
      prefecture: filters.prefecture,
      status: showTonightCandidates ? undefined : filters.status,
      allowedOnly: showTonightCandidates || filters.allowedOnly,
      priceMax: filters.priceMax === '' ? null : Number(filters.priceMax),
      minElevation: filters.minElevation === '' ? null : Number(filters.minElevation),
      facilityTypes: filters.facilityTypes,
    })
    return showTonightCandidates
      ? results.filter((spot) => !isClosedSpot(spot) && !hasProhibitionMemo(spot))
      : results
  }, [data, filters, showTonightCandidates])

  const withDistance = useMemo(() => (userPos && sortByDistance ? sortSpotsByDistance(filtered, userPos) : null), [filtered, userPos, sortByDistance])

  const visibleSpots = useMemo(() => {
    if (withDistance) return withDistance.map((x) => x.spot)
    return filtered
  }, [filtered, withDistance])

  const distanceById = useMemo(
    () => new Map((withDistance ?? []).map((x) => [x.spot.spot_id, x.distance_m] as const)),
    [withDistance],
  )

  const favoriteIds = useMemo(
    () => new Set((data?.my_spots ?? []).filter((m) => m.is_favorite && !m.deleted_at).map((m) => m.spot_id)),
    [data],
  )

  // 一覧行の描画で全件走査しないための索引（設計書§64）
  const sourcesBySpot = useMemo(() => {
    const map = new Map<string, SpotSource[]>()
    for (const s of data?.spot_sources ?? []) {
      const rows = map.get(s.spot_id) ?? []
      rows.push(s)
      map.set(s.spot_id, rows)
    }
    return map
  }, [data])
  const facilityYesBySpot = useMemo(() => {
    const map = new Map<string, Set<string>>()
    for (const f of data?.spot_facilities ?? []) {
      if (f.availability !== 'YES') continue
      const set = map.get(f.spot_id) ?? new Set<string>()
      set.add(f.facility_type)
      map.set(f.spot_id, set)
    }
    return map
  }, [data])

  const onsenIds = useMemo(
    () => new Set((data?.spot_facilities ?? [])
      .filter((f) => f.facility_type === 'ONSEN' && f.availability === 'YES')
      .map((f) => f.spot_id)),
    [data],
  )

  const today = localDateString()
  const tonightId = useMemo(() => (data ? tonightSpotId(data.my_spots, today) : null), [data, today])
  const centeredTonightRef = useRef<string | null>(null)

  // 起動時に「今夜の宿」があれば、そのスポットを中心に地図を開く（設計書 §16）
  useEffect(() => {
    if (!data || !tonightId || centeredTonightRef.current === tonightId) return
    const spot = data.spots.find((s) => s.spot_id === tonightId && !s.deleted_at)
    if (!spot) return
    centeredTonightRef.current = tonightId
    setCenter({ latitude: spot.latitude, longitude: spot.longitude, seq: Date.now() })
  }, [data, tonightId])

  const favoriteSpots = useMemo(() => {
    if (!data) return []
    const rows = data.spots.filter((s) => !s.deleted_at && favoriteIds.has(s.spot_id))
    if (filters.sortDist && userPos) return sortSpotsByDistance(rows, userPos).map((x) => x.spot)
    return [...rows].sort((a, b) => a.name.localeCompare(b.name, 'ja'))
  }, [data, favoriteIds, filters.sortDist, userPos])

  if (!data) return <div className="loading">{loadError ? `データを読み込めませんでした：${loadError}。再読み込みしてお試しください。` : '読み込み中…'}</div>

  const mapIsFiltered = Boolean(filters.query.trim() || filters.category || filters.prefecture ||
    filters.status || filters.allowedOnly || filters.priceMax !== '' ||
    Number(filters.minElevation) > 0 || filters.facilityTypes.length)
  const selected = selectedId ? data.spots.find((s) => s.spot_id === selectedId && !s.deleted_at) : undefined
  const tonightSpot = tonightId ? data.spots.find((s) => s.spot_id === tonightId && !s.deleted_at) : undefined

  const mySpotFor = (spotId: string): MySpot =>
    data.my_spots.find((m) => m.spot_id === spotId) ?? {
      spot_id: spotId,
      is_candidate: false,
      is_favorite: false,
      is_excluded: false,
      priority: null,
      personal_note: '',
      tonight_date: null,
      created_at: nowIso(),
      updated_at: nowIso(),
      deleted_at: null,
    }

  const saveMySpot = async (next: MySpot) => {
    await putRow('my_spots', { ...next, updated_at: nowIso() })
    await reload()
    setMessage('保存しました。')
  }

  const toggleFavorite = async (spotId: string) => {
    const mine = mySpotFor(spotId)
    await saveMySpot({ ...mine, is_favorite: !mine.is_favorite })
  }

  /** 「今夜の宿」の指定・取り消し。同時に1件だけ（設計書 §16） */
  const setTonight = async (spotId: string | null) => {
    const now = nowIso()
    const before = new Map(data.my_spots.map((m) => [m.spot_id, m.tonight_date]))
    const next = applyTonight(data.my_spots, spotId, today, now)
    for (const row of next) {
      if (!before.has(row.spot_id) || before.get(row.spot_id) !== row.tonight_date) await putRow('my_spots', row)
    }
    await reload()
    setMessage(spotId ? '今夜の宿にしました。' : '今夜の宿を取り消しました。')
  }

  /** 現在地ボタン: 取得済みなら再取得せず中心だけ戻す（設計書 §12） */
  const recenterToUser = () => {
    if (userPos) {
      setCenter({ ...userPos, seq: Date.now() })
      return
    }
    locate()
  }

  const locate = () => {
    if (!('geolocation' in navigator)) {
      setGeoNote('この端末・ブラウザでは位置情報を利用できません。')
      setMessage('この端末・ブラウザでは位置情報を利用できません。')
      return
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const p = { latitude: pos.coords.latitude, longitude: pos.coords.longitude }
        setUserPos(p)
        setCenter({ ...p, seq: Date.now() })
        setGeoNote('現在地を取得しました。位置情報は端末内でのみ使い、保存・送信しません。')
      },
      () => {
        setGeoNote('位置情報を取得できませんでした。ブラウザの許可設定を確認してください。')
        setMessage('位置情報を取得できませんでした。ブラウザの許可設定を確認してください。')
      },
      { timeout: 10000 },
    )
  }

  const startEdit = (spot: Spot | null) => {
    const form = spot ? { ...spot } : emptySpotForm()
    setEditing(form)
    const fac: Record<string, Availability> = {}
    if (spot) {
      for (const row of data.spot_facilities.filter((f) => f.spot_id === spot.spot_id)) fac[row.facility_type] = row.availability
    }
    setEditFacilities(fac)
    setEditSource(emptySourceInput())
  }

  const saveSpot = async () => {
    if (!editing) return
    const isNew = !editing.spot_id
    // 既存スポットでは、出典欄に何か入力された場合だけ出典を1件追加する
    const sourceTouched = !isNew && !!(editSource.source_url.trim() || editSource.external_id.trim() || editSource.source_updated_at)
    const entryError = validateSpotEntry(editing, isNew || sourceTouched ? editSource : undefined)
    if (entryError) {
      setMessage(entryError)
      return
    }
    const spot: Spot = {
      ...editing,
      spot_id: editing.spot_id || newId(),
      created_at: editing.created_at || nowIso(),
      updated_at: nowIso(),
      deleted_at: null,
    }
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
    const source: SpotSource | undefined = isNew || sourceTouched ? {
        source_id: newId(),
        spot_id: spot.spot_id,
        source_type: editSource.source_type,
        external_id: editSource.external_id.trim() || spot.spot_id,
        source_url: editSource.source_url.trim(),
        source_name: SOURCE_LABELS[editSource.source_type],
        source_rating: null,
        source_updated_at: editSource.source_updated_at || null,
        fetched_at: nowIso(),
        verified_at: spot.overnight_verified_at,
        attributes_json: '',
        notes: isNew ? 'アプリから登録（出典入力あり）' : 'アプリから出典を追加',
      } : undefined
    // 「記録しない」に戻した編集対象の設備は削除する（編集対象外の行は保持、設計書§64）
    const editable: FacilityType[] = ['TOILET', 'ONSEN', 'SHOWER', 'POWER', 'WATER', 'GARBAGE', 'WIFI', 'LAUNDRY', 'EV_CHARGER', 'MOBILE_SIGNAL']
    const deleteFacilityIds = data.spot_facilities
      .filter((f) => f.spot_id === spot.spot_id && editable.includes(f.facility_type) && !(f.facility_type in editFacilities))
      .map((f) => f.facility_id)
    await saveSpotRows(spot, facilityRows, source, deleteFacilityIds)
    setEditing(null)
    setSelectedId(spot.spot_id)
    await reload()
  }

  const softDeleteSpot = async (spot: Spot) => {
    if (!window.confirm(`「${spot.name}」を削除しますか？変更前データを端末内に退避してから削除します。`)) return
    await deleteSpot(spot.spot_id)
    setSelectedId(null)
    await reload()
  }

  const downloadJson = (json: string, filename: string) => {
    validateBackup(JSON.parse(json))
    const blob = new Blob([json], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    document.body.append(a)
    a.click()
    a.remove()
    // Safari がダウンロードを開始する前に URL を無効化しない。
    window.setTimeout(() => URL.revokeObjectURL(url), 60000)
  }

  const exportBackup = async () => {
    const current = await loadAll()
    downloadJson(makeBackup(current), `shachuhaku-map-backup-${new Date().toISOString().slice(0, 10)}.json`)
    setMessage('バックアップの書き出しを開始しました。ファイルが保存されたことを確認してください。')
  }

  const onImportFile = async (file: File) => {
    const text = await file.text()
    const incoming = validateBackup(JSON.parse(text))
    if (!window.confirm(`バックアップを復元しますか？\n施設 ${incoming.spots.length}件、個人設定・メモ ${incoming.my_spots.length}件。\n現在の全データを置き換えます。変更前データは端末内に退避します。`)) return
    const next = await importBackup(text)
    setData(next)
    setSelectedId(null)
    setEditing(null)
    setMessage('バックアップを復元しました。変更前のデータも書き出せます。')
  }

  const resetAll = async () => {
    if (!window.confirm('全データを初期データに戻しますか？お気に入り・メモも置き換わります。変更前データを端末内に退避してから実行します。')) return
    await resetToSeed()
    setSelectedId(null)
    setEditing(null)
    await reload()
    setMessage('初期データに戻しました。変更前のデータも書き出せます。')
  }

  const renderSpotRow = (spot: Spot) => {
    const sources = sourcesBySpot.get(spot.spot_id) ?? []
    const hasFacility = (type: string) => facilityYesBySpot.get(spot.spot_id)?.has(type) ?? false
    const isJrva = hasFacility('JRVA')
    const hasPower = hasFacility('POWER')
    const hasGarbage = hasFacility('GARBAGE')
    const isClosed = isClosedSpot(spot)
    const rank = sources.reduce<string | null>((found, src) => {
      if (found) return found
      try { return (JSON.parse(src.attributes_json || '{}') as { rank?: string }).rank ?? null } catch { return null }
    }, null)
    const warning = freshnessWarning(spot, sources)
    const style = pinStyle(spot.overnight_status)
    const distance = distanceById.get(spot.spot_id)
    return (
      <li
        key={spot.spot_id}
        className="card spot-row"
        role="button"
        tabIndex={0}
        aria-label={`${spot.name}の詳細を開く`}
        onClick={() => setSelectedId(spot.spot_id)}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSelectedId(spot.spot_id) } }}
      >
        <div className="spot-row-main">
          <div className="spot-title">
            <span className="pin-badge" style={{ background: style.color }}>
              {style.letter}
            </span>
            {spot.name}
          </div>
          <p className="meta">
            {CATEGORY_LABELS[spot.category]}／{OVERNIGHT_LABELS[spot.overnight_status]}／{spot.prefecture}
            {isJrva && <span className="jrva-badge">日本RV協会認定</span>}
          </p>
          <p className="meta">
            {priceLabel(spot)}／標高 {spot.elevation_m != null ? `${spot.elevation_m}m` : '不明'}
            {hasPower && '／電源あり'}
            {hasGarbage && '／ゴミ処理可'}
            {rank && `／${rank}ランク`}
            {isClosed && '／⚠ 休止・閉業'}
            {distance != null && `／現在地から ${formatDistance(distance)}`}
          </p>
          {tab === 'list' && spot.overnight_status === 'CONDITIONAL' && (
            <p className="meta spot-row-conditions">
              {spot.reservation_required && <strong>要予約　</strong>}
              {spot.business_status || (!spot.reservation_required && '利用条件は詳細で確認')}
            </p>
          )}
          {warning && <p className="warning">⚠ {warning}</p>}
        </div>
        <button
          className="star-button"
          aria-label={`${spot.name}をお気に入り${favoriteIds.has(spot.spot_id) ? 'から外す' : 'に追加'}`}
          aria-pressed={favoriteIds.has(spot.spot_id)}
          onClick={(e) => {
            e.stopPropagation()
            void runOperation(() => toggleFavorite(spot.spot_id))
          }}
        >
          {favoriteIds.has(spot.spot_id) ? '★' : '☆'}
        </button>
      </li>
    )
  }

  const detailSheet = selected && (
    <SpotDetailSheet
      key={selected.spot_id}
      spot={selected}
      data={data}
      onsenIds={onsenIds}
      mine={mySpotFor(selected.spot_id)}
      isTonight={tonightId === selected.spot_id}
      onClose={() => setSelectedId(null)}
      onToggleFavorite={() => void runOperation(() => toggleFavorite(selected.spot_id))}
      onToggleTonight={() => void runOperation(() => setTonight(tonightId === selected.spot_id ? null : selected.spot_id))}
      onSaveMySpot={(next) => void runOperation(() => saveMySpot(next))}
      onEdit={() => startEdit(selected)}
      onDelete={() => void runOperation(() => softDeleteSpot(selected))}
      operationMessage={message}
    />
  )

  return (
    <div className="app">
      <fieldset className="operation-fields" disabled={busy} aria-busy={busy}>
        <button
          className="settings-btn"
          onClick={() => setSettingsOpen((v) => !v)}
          aria-expanded={settingsOpen}
          aria-label={settingsOpen ? '設定を閉じる' : '設定'}
          title={settingsOpen ? '設定を閉じる' : '設定'}
        >
          {settingsOpen ? '×' : '⚙'}
        </button>

        <div role="status" aria-live="polite" className="notice-toast">{busy && <p className="notice">処理中です…</p>}{message && <p className="notice">{message}</p>}</div>
        {settingsOpen ? (
          <main className="settings-screen">
            <div className="settings-head">
              <h2>設定</h2>
              <span className="meta">車中泊マップ v{__APP_VERSION__}</span>
            </div>
            <div className="card">
              <h2>データ件数</h2>
              {STORE_NAMES.map((name) => (
                <p key={name} className="meta">
                  {name}：{data[name].length}件
                </p>
              ))}
              <p className="meta">スポットデータセット版数：{datasetVersion ?? '未取得'}</p>
              <p className="meta">準拠仕様：車中泊マップ設計書 v1.0（docs/carstay_design_v1.0.html）</p>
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
              <p className="meta">全データをJSONファイルに書き出せます。復元は全件検証と確認の後に行い、現在の全データを置き換えます。</p>
              <p className="meta">復元・初期化・削除の直前のデータは端末内に1件保持します。次の変更操作で更新されます。端末故障やブラウザのデータ消去に備え、ファイルにも保存してください。</p>
              {recovery && <div>
                <p className="meta">変更前バックアップ：{new Date(recovery.saved_at).toLocaleString('ja-JP')}</p>
                <button onClick={() => void runOperation(async () => {
                  const saved = await readRecoveryBackup()
                  if (!saved) throw new Error('変更前バックアップがありません')
                  downloadJson(saved.json, 'shachuhaku-map-before-change.json')
                  setMessage('変更前バックアップの書き出しを開始しました。保存後、このファイルを取り込むと復旧できます。')
                })}>変更前バックアップを書き出す</button>
              </div>}
              <div className="actions">
                <button className="primary" onClick={() => void runOperation(exportBackup)}>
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
                      if (f) void runOperation(() => onImportFile(f))
                      e.target.value = ''
                    }}
                  />
                </label>
              </div>

            </div>
            <div className="card">
              <h2>データの扱い</h2>
              <p className="meta">
                外部スポット情報と個人管理（お気に入り・個人メモ）は別の層です。スポット情報の更新で個人管理は上書き・削除されません。削除は deleted_at
                による論理削除です。宿泊記録・旅行管理は設計書 v1.0 で対象外となり、UIは撤去しましたが、既存のストアとデータはそのまま保持しています。
              </p>
              <button className="danger" onClick={() => void runOperation(resetAll)}>
                全データを消して初期データに戻す
              </button>
            </div>
          </main>
        ) : tab === 'map' ? (
          <main className="map-screen">
            {!online && (
              <p className="notice">オフラインです。地図タイルは表示できない場合があります。スポット情報は端末内に保存されている範囲で利用できます。</p>
            )}
            <div className="map-wrap">
              <MapView spots={visibleSpots} favoriteIds={favoriteIds} onsenIds={onsenIds} tonightId={tonightId} userPos={userPos} center={center} layerId={mapLayer} onSelect={setSelectedId} />
              <div className="map-layer-switch" role="group" aria-label="地図の種類">
                {MAP_LAYERS.map((l) => (
                  <button key={l.id} className={mapLayer === l.id ? 'active' : ''} onClick={() => changeMapLayer(l.id)}>{l.label}</button>
                ))}
              </div>
              <button className="locate-btn" onClick={recenterToUser} aria-label="現在地を中心に表示" title="現在地に戻る">
                ◎
              </button>
              <button className="map-legend-btn" aria-haspopup="dialog" onClick={() => legendDialog.current?.showModal()}>
                {mapIsFiltered ? '絞り込み中 · ' : ''}凡例 · {visibleSpots.length}件
              </button>
            </div>
            {tonightSpot && (
              <div className="tonight-card">
                <div className="tonight-card-main">
                  <span className="tonight-label">今夜の宿</span>
                  <strong>{tonightSpot.name}</strong>
                  {userPos && (
                    <span className="meta">
                      現在地から約{formatDistance(haversineMeters(userPos.latitude, userPos.longitude, tonightSpot.latitude, tonightSpot.longitude))}
                    </span>
                  )}
                </div>
                <div className="tonight-card-actions">
                  <button onClick={() => setSelectedId(tonightSpot.spot_id)}>詳細</button>
                  <a className="button-link" href={googleMapsDirectionsUrl(tonightSpot)} target="_blank" rel="noreferrer">
                    経路
                  </a>
                  <button onClick={() => void runOperation(() => setTonight(null))}>取り消す</button>
                </div>
              </div>
            )}
            <dialog className="map-dialog" ref={legendDialog} aria-label="地図の凡例">
              <div className="dialog-header">
                <h2>地図の凡例</h2>
                <button onClick={() => legendDialog.current?.close()}>閉じる</button>
              </div>
              <ul className="map-legend-items">
                {OVERNIGHT_STATUSES.map((status) => {
                  const style = pinStyle(status)
                  return (
                    <li key={status}>
                      <span className="pin-badge" style={{ background: style.color }} />
                      <span><strong>{OVERNIGHT_LABELS[status]}</strong><br /><span className="meta">{OVERNIGHT_DEFINITIONS[status]}</span></span>
                    </li>
                  )
                })}
                {(Object.keys(CATEGORY_LETTERS) as Category[]).map((category) => (
                  <li key={category}>
                    <span className="pin-badge" style={{ background: '#5b7a99' }}>{CATEGORY_LETTERS[category]}</span>
                    <span><strong>{CATEGORY_LABELS[category]}</strong><br /><span className="meta">ピンの文字「{CATEGORY_LETTERS[category]}」はこの種別を表します。色は車中泊可否です。</span></span>
                  </li>
                ))}
                <li>
                  <span className="cluster-pin" style={{ width: 26, height: 26, fontSize: 10 }}>12</span>
                  <span><strong>数字の丸</strong><br /><span className="meta">近くのピンをまとめたもの。タップすると拡大します。</span></span>
                </li>
                <li>
                  <img className="legend-lawson" src="/lawson-pin.png" alt="LAWSON" />
                  <span><strong>ローソン</strong><br /><span className="meta">コンビニRVパークのローソン店舗（要予約）。</span></span>
                </li>
                <li>
                  <img className="legend-lawson" src="/kaikatsu-pin.png" alt="快活CLUB" />
                  <span><strong>快活CLUB</strong><br /><span className="meta">ネットカフェ。シャワー・ランドリー・休憩の立ち寄り先です。</span></span>
                </li>
                <li>
                  <span className="legend-onsen">♨</span>
                  <span><strong>温泉あり</strong><br /><span className="meta">ピンの左上に付きます。温泉・入浴施設が記録されているスポットです。</span></span>
                </li>
                <li>
                  <span className="legend-star">★</span>
                  <span><strong>お気に入り</strong><br /><span className="meta">ピンの右上に付きます。</span></span>
                </li>
                <li>
                  <span className="legend-tonight">今夜</span>
                  <span><strong>今夜の宿</strong><br /><span className="meta">今日泊まると決めたスポットに付きます。</span></span>
                </li>
                <li>
                  <span className="legend-userpos" />
                  <span><strong>現在地</strong><br /><span className="meta">端末の位置情報で表示します。</span></span>
                </li>
              </ul>
              {mapIsFiltered && <button onClick={() => {
                legendDialog.current?.close()
                setTab('list')
              }}>一覧で検索条件を変更</button>}
            </dialog>
          </main>
        ) : tab === 'list' ? (
          <main className="list-screen">
            <FilterBar value={filters} onChange={setFilters} userPos={userPos} onLocate={locate} geoNote={geoNote} />
            <div className="list-quick-actions">
              <button aria-pressed={tonightCandidates} className={tonightCandidates ? 'primary' : ''}
                onClick={() => setTonightCandidates((active) => !active)}>今夜の候補</button>
              <button className="primary" onClick={() => startEdit(null)}>スポットを追加</button>
            </div>
            {tonightCandidates && <p className="meta" role="status">
              車中泊可・条件付き可のみ{userPos ? '／現在地から近い順' : '／現在地は未取得'}
              {filters.status && '（可否の絞り込みは一時的に上書き）'}
            </p>}
            {visibleSpots.length > 0 && <p className="meta">{pageSpots(visibleSpots, listLimit).length}件を表示中（全{visibleSpots.length}件）</p>}
            <ul className="spot-list">{pageSpots(visibleSpots, listLimit).map(renderSpotRow)}</ul>
            {visibleSpots.length > listLimit && (
              <button className="list-more" onClick={() => setListLimit((v) => v + LIST_PAGE_SIZE)}>
                もっと見る（残り{visibleSpots.length - listLimit}件）
              </button>
            )}
            {visibleSpots.length === 0 && <p className="meta">該当するスポットがありません</p>}
          </main>
        ) : (
          <main className="favorites-screen">
            <h2>お気に入り</h2>
            <ul className="spot-list">{favoriteSpots.map(renderSpotRow)}</ul>
            {favoriteSpots.length === 0 && <p className="meta">お気に入りはまだありません。スポットの☆を押すと追加されます。</p>}
          </main>
        )}

        {detailSheet}

        {editing && (
          <div className="sheet">
            <h2>{editing.spot_id ? 'スポット編集' : 'スポット追加'}</h2>
            {message && <p className="note">{message}</p>}
            <SpotForm
              spot={editing}
              facilities={editFacilities}
              source={editSource}
              onChange={setEditing}
              onFacilitiesChange={setEditFacilities}
              onSourceChange={setEditSource}
              onSave={() => void runOperation(saveSpot)}
              onCancel={() => setEditing(null)}
            />
          </div>
        )}

        <nav className="tabbar">
          {(
            [
              ['map', '地図'],
              ['list', '一覧'],
              ['favorites', 'お気に入り'],
            ] as [Tab, string][]
          ).map(([key, label]) => (
            <button
              key={key}
              className={!settingsOpen && tab === key ? 'active' : ''}
              onClick={() => {
                setSettingsOpen(false)
                setTab(key)
              }}
            >
              {label}
            </button>
          ))}
        </nav>
      </fieldset>
    </div>
  )
}

function SpotForm({
  spot,
  facilities,
  source,
  onChange,
  onFacilitiesChange,
  onSourceChange,
  onSave,
  onCancel,
}: {
  spot: Spot
  facilities: Record<string, Availability>
  source: SourceEntryInput
  onChange: (s: Spot) => void
  onFacilitiesChange: (f: Record<string, Availability>) => void
  onSourceChange: (s: SourceEntryInput) => void
  onSave: () => void
  onCancel: () => void
}) {
  const setSource = <K extends keyof SourceEntryInput>(key: K, value: SourceEntryInput[K]) => onSourceChange({ ...source, [key]: value })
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
      <div className="row">
        <label>
          可否の根拠（情報源種別）
          <select
            value={spot.overnight_status_source ?? ''}
            onChange={(e) => set('overnight_status_source', e.target.value === '' ? null : (e.target.value as SourceType))}
          >
            <option value="">未選択</option>
            {SOURCE_TYPES.map((t) => (
              <option key={t} value={t}>
                {SOURCE_LABELS[t]}
              </option>
            ))}
          </select>
        </label>
        <label>
          可否確認日
          <input type="date" value={spot.overnight_verified_at ?? ''} onChange={(e) => set('overnight_verified_at', e.target.value || null)} />
        </label>
      </div>
      <label>
        最終確認日
        <input type="date" value={spot.last_verified_at ?? ''} onChange={(e) => set('last_verified_at', e.target.value || null)} />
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
      <h3>出典{spot.spot_id ? '（追加する場合のみ入力）' : ''}</h3>
      <label>
        出典の種別
        <select value={source.source_type} onChange={(e) => setSource('source_type', e.target.value as SourceType)}>
          {SOURCE_TYPES.map((t) => (
            <option key={t} value={t}>
              {SOURCE_LABELS[t]}
            </option>
          ))}
        </select>
      </label>
      <label>
        出典URL
        <input value={source.source_url} onChange={(e) => setSource('source_url', e.target.value)} placeholder="https://…" />
      </label>
      <div className="row">
        <label>
          外部ID
          <input value={source.external_id} onChange={(e) => setSource('external_id', e.target.value)} />
        </label>
        <label>
          情報源の更新日
          <input type="date" value={source.source_updated_at} onChange={(e) => setSource('source_updated_at', e.target.value)} />
        </label>
      </div>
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

