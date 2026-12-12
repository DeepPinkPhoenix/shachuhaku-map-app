#!/usr/bin/env python3
"""標高の欠損を国土地理院の標高APIで補完する（設計書 §61）。

- 結果は scripts/elevation-cache.json にキャッシュする（再生成時は gen-dataset.ts が使う）。
- 標高がマイナスのスポットも検証のため取得するが、値は書き換えない（海抜下の低地がありうる）。
- 国土地理院コンテンツは公共データ利用規約（PDL1.0）。出典を出典レコードに記録する。
"""
import json
from dataset_io import write_version_file
import os
import re
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone, timedelta

CACHE_PATH = 'scripts/elevation-cache.json'
DATASET_PATH = 'public/data/spots.json'
UA = {'User-Agent': 'Mozilla/5.0'}
JST = timezone(timedelta(hours=9))
SOURCE_URL = 'https://cyberjapandata2.gsi.go.jp/general/dem/scripts/getelevation.php'


def fetch_elevation(lat, lon):
    url = f'{SOURCE_URL}?lon={lon}&lat={lat}&outtype=JSON'
    req = urllib.request.Request(url, headers=UA)
    data = json.loads(urllib.request.urlopen(req, timeout=30).read().decode('utf-8'))
    elev = data.get('elevation')
    return elev if isinstance(elev, (int, float)) else None


def main():
    cache = {}
    if os.path.exists(CACHE_PATH):
        cache = json.load(open(CACHE_PATH, encoding='utf-8'))
    dataset = json.load(open(DATASET_PATH, encoding='utf-8'))
    spots = dataset['data']['spots']
    targets = [s for s in spots if not s.get('deleted_at')
               and (s.get('elevation_m') is None or s['elevation_m'] < 0)]
    todo = [s for s in targets if s['spot_id'] not in cache]
    print(f'対象{len(targets)}件、問い合わせ{len(todo)}件', flush=True)

    def query(spot):
        time.sleep(0.25)
        return spot['spot_id'], fetch_elevation(spot['latitude'], spot['longitude'])

    with ThreadPoolExecutor(max_workers=4) as pool:
        futures = {pool.submit(query, s): s for s in todo}
        for fut in as_completed(futures):
            try:
                spot_id, elev = fut.result()
                cache[spot_id] = elev
            except Exception as e:
                print('標高API失敗:', futures[fut]['spot_id'], e, flush=True)
    json.dump(cache, open(CACHE_PATH, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)

    now = datetime.now(JST)
    now_iso = now.isoformat(timespec='seconds')
    today = now.strftime('%Y-%m-%d')
    sources = dataset['data']['spot_sources']
    src_ids = {s['source_id'] for s in sources}
    applied = 0
    for spot in spots:
        if spot.get('deleted_at') or spot.get('elevation_m') is not None:
            continue
        elev = cache.get(spot['spot_id'])
        if elev is None:
            continue
        spot['elevation_m'] = round(elev)
        spot['updated_at'] = now_iso
        applied += 1
        source_id = f"gsi-elev-{spot['spot_id']}"
        if source_id not in src_ids:
            sources.append({
                'source_id': source_id,
                'spot_id': spot['spot_id'],
                'source_type': 'OFFICIAL',
                'external_id': f"gsi-elevation-{spot['spot_id']}",
                'source_url': SOURCE_URL,
                'source_name': '国土地理院 標高API',
                'source_rating': None,
                'source_updated_at': None,
                'fetched_at': now_iso,
                'verified_at': today,
                'attributes_json': '',
                'notes': '座標から標高を補完（出典：国土地理院、公共データ利用規約PDL1.0）。',
            })
            src_ids.add(source_id)
    negatives = [(s['name'], s['elevation_m'], cache.get(s['spot_id']))
                 for s in spots if not s.get('deleted_at') and (s.get('elevation_m') or 0) < 0]
    print('マイナス標高の検証（記録値 / API値）:', negatives)
    if applied:
        m = re.match(r'^(\d{8})-(\d+)$', dataset['dataset_version'])
        today_key = now.strftime('%Y%m%d')
        seq = int(m.group(2)) + 1 if m and m.group(1) == today_key else 1
        dataset['dataset_version'] = f'{today_key}-{seq:02d}'
        dataset['generated_at'] = now_iso
        json.dump(dataset, open(DATASET_PATH, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))  # §63 コンパクト出力
        write_version_file(dataset)  # §68 版数の軽量ファイル
        with open(DATASET_PATH, 'a', encoding='utf-8') as f:
            f.write('\n')
    print(f'適用{applied}件、データセット{dataset["dataset_version"]}')


if __name__ == '__main__':
    main()
