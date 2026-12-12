#!/usr/bin/env python3
"""区分の名称統一と日本RV協会認定の記録を現在のデータセットへ適用する（設計書 §55）。

- 区分判定は src/model.ts の categoryByName と同じ規則。
- 認定の確認結果は scripts/jrva-verified.json（くるま旅公式一覧・施設ページとの照合）。
- 再生成時は scripts/gen-dataset.ts が同じ処理を行う。冪等。
"""
import json
from dataset_io import write_version_file
import re
from datetime import datetime, timezone, timedelta

PATH = 'public/data/spots.json'
VERIFIED_PATH = 'scripts/jrva-verified.json'
JST = timezone(timedelta(hours=9))


def category_by_name(name, current):
    if 'RVパーク' in name:
        return 'RV_PARK'
    body = re.sub(r'[（(][^）)]*[）)]', '', name)
    if 'キャンプ' in body and '道の駅' not in body:
        return 'CAMPSITE'
    return current


def main():
    with open(PATH, encoding='utf-8') as f:
        dataset = json.load(f)
    data = dataset['data']
    now = datetime.now(JST)
    now_iso = now.isoformat(timespec='seconds')

    changed = {}
    for spot in data['spots']:
        new = category_by_name(spot['name'], spot['category'])
        if new != spot['category']:
            if not spot.get('deleted_at'):
                key = f"{spot['category']}->{new}"
                changed[key] = changed.get(key, 0) + 1
            spot['category'] = new
            spot['updated_at'] = now_iso

    with open(VERIFIED_PATH, encoding='utf-8') as f:
        verified = json.load(f)
    sources = data['spot_sources']
    facilities = data['spot_facilities']
    src_by_id = {s['source_id']: s for s in sources}
    fac_keys = {(f['spot_id'], f['facility_type']) for f in facilities}
    added_src = added_fac = 0
    for row in verified:
        spot_id = row['spot_id']
        source_id = f"jrva-{spot_id}"
        existing = next(
            (s for s in sources if s['spot_id'] == spot_id and s['source_url'] == row['source_url']),
            None,
        )
        if existing:
            source_id = existing['source_id']
        elif source_id not in src_by_id:
            sources.append({
                'source_id': source_id,
                'spot_id': spot_id,
                'source_type': 'OFFICIAL',
                'external_id': f"jrva-{spot_id}",
                'source_url': row['source_url'],
                'source_name': row['facility_name'],
                'source_rating': None,
                'source_updated_at': None,
                'fetched_at': now_iso,
                'verified_at': row['verified_at'],
                'attributes_json': '',
                'notes': f"日本RV協会認定施設。{row['basis']}（確認日{row['verified_at']}）。",
            })
            added_src += 1
        if (spot_id, 'JRVA') not in fac_keys:
            facilities.append({
                'facility_id': f"jrva-fac-{spot_id}",
                'spot_id': spot_id,
                'facility_type': 'JRVA',
                'availability': 'YES',
                'available_24h': None,
                'fee': None,
                'source_id': source_id,
                'verified_at': row['verified_at'],
                'notes': row['facility_name'],
            })
            fac_keys.add((spot_id, 'JRVA'))
            added_fac += 1

    m = re.match(r'^(\d{8})-(\d+)$', dataset['dataset_version'])
    today = now.strftime('%Y%m%d')
    seq = int(m.group(2)) + 1 if m and m.group(1) == today else 1
    if changed or added_src or added_fac:
        dataset['dataset_version'] = f'{today}-{seq:02d}'
        dataset['generated_at'] = now_iso
    with open(PATH, 'w', encoding='utf-8') as f:
        json.dump(dataset, f, ensure_ascii=False, separators=(',', ':'))  # §63 コンパクト出力
        write_version_file(dataset)  # §68 版数の軽量ファイル
        f.write('\n')
    print(f"category changes (visible): {changed}")
    print(f"jrva sources added={added_src} facilities added={added_fac} version={dataset['dataset_version']}")


if __name__ == '__main__':
    main()
