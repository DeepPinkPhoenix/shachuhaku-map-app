#!/usr/bin/env python3
"""座標から都道府県・市区町村・住所を補完する（設計書 §56）。

- 国土地理院の逆ジオコーダで市区町村コードと町字名を求め、
  市区町村コード対応表（muni.js）で都道府県・市区町村に直す。
- 結果は scripts/reverse-geocode-cache.json にキャッシュする（再実行時は再問い合わせしない）。
- 現在のデータセットへの適用と、再生成時の gen-dataset.ts の補完は同じキャッシュを使う。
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

CACHE_PATH = 'scripts/reverse-geocode-cache.json'
DATASET_PATH = 'public/data/spots.json'
UA = {'User-Agent': 'Mozilla/5.0'}
JST = timezone(timedelta(hours=9))
SOURCE_URL = 'https://mreversegeocoder.gsi.go.jp/reverse-geocoder/LonLatToAddress'


def fetch(url):
    req = urllib.request.Request(url, headers=UA)
    return urllib.request.urlopen(req, timeout=30).read().decode('utf-8', errors='ignore')


def load_muni():
    """市区町村コード → (都道府県, 市区町村) の対応表。"""
    js = fetch('https://maps.gsi.go.jp/js/muni.js')
    table = {}
    for m in re.finditer(r"""GSI\.MUNI_ARRAY\[["']?(\d+)["']?\]\s*=\s*['"]([^'"]+)['"]""", js):
        code, value = m.group(1), m.group(2)
        parts = value.split(',')
        # 形式: 都道府県コード,都道府県名,市区町村コード,市区町村名（市区町村名に郡名を含む場合あり）
        if len(parts) >= 4:
            table[code.zfill(5)] = (parts[1], parts[3].replace('　', ''))
    return table


def reverse(lat, lon):
    url = f'{SOURCE_URL}?lat={lat}&lon={lon}'
    data = json.loads(fetch(url))
    results = data.get('results') or {}
    return results.get('muniCd'), results.get('lv01Nm') or ''


def main():
    cache = {}
    if os.path.exists(CACHE_PATH):
        cache = json.load(open(CACHE_PATH, encoding='utf-8'))
    dataset = json.load(open(DATASET_PATH, encoding='utf-8'))
    spots = dataset['data']['spots']
    missing = [s for s in spots if not s.get('deleted_at') and not s.get('prefecture')]
    print(f'欠損 {len(missing)}件、キャッシュ済み {sum(1 for s in missing if s["spot_id"] in cache)}件')
    todo = [s for s in missing if s['spot_id'] not in cache]
    muni = load_muni() if todo else {}
    if todo:
        print(f'市区町村コード対応表 {len(muni)}件、問い合わせ対象{len(todo)}件', flush=True)

    def query(spot):
        time.sleep(0.25)
        code, town = reverse(spot['latitude'], spot['longitude'])
        if code and str(code).zfill(5) in muni:
            pref, city = muni[str(code).zfill(5)]
            return spot['spot_id'], {'prefecture': pref, 'city': city, 'town': town}
        return spot['spot_id'], None

    queried = 0
    # サーバ負荷を抑えるため並列は4本まで。各問い合わせ前に0.25秒空ける。
    with ThreadPoolExecutor(max_workers=4) as pool:
        futures = {pool.submit(query, s): s for s in todo}
        for fut in as_completed(futures):
            spot = futures[fut]
            try:
                spot_id, row = fut.result()
            except Exception as e:
                print('逆ジオコーダ失敗:', spot['spot_id'], e, flush=True)
                continue
            cache[spot_id] = row
            queried += 1
            if queried % 200 == 0:
                json.dump(cache, open(CACHE_PATH, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
                print(f'問い合わせ{queried}/{len(todo)}件', flush=True)
    json.dump(cache, open(CACHE_PATH, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    filled = sum(1 for s in missing if cache.get(s['spot_id']))
    print(f'問い合わせ{queried}件、補完可能{filled}件、該当なし{len(missing) - filled}件')

    # 現在のデータセットへ適用
    now = datetime.now(JST)
    now_iso = now.isoformat(timespec='seconds')
    today = now.strftime('%Y-%m-%d')
    sources = dataset['data']['spot_sources']
    src_ids = {s['source_id'] for s in sources}
    applied = 0
    for spot in spots:
        if spot.get('deleted_at') or spot.get('prefecture'):
            continue
        row = cache.get(spot['spot_id'])
        if not row:
            continue
        spot['prefecture'] = row['prefecture']
        spot['city'] = row['city']
        spot['address'] = row['prefecture'] + row['city'] + (row.get('town') or '')
        spot['business_status'] = re.sub(r'^住所未登録。\s*', '', spot.get('business_status') or '')
        spot['updated_at'] = now_iso
        applied += 1
        source_id = f"gsi-{spot['spot_id']}"
        if source_id not in src_ids:
            sources.append({
                'source_id': source_id,
                'spot_id': spot['spot_id'],
                'source_type': 'OFFICIAL',
                'external_id': f"gsi-reverse-{spot['spot_id']}",
                'source_url': SOURCE_URL,
                'source_name': '国土地理院 逆ジオコーダ',
                'source_rating': None,
                'source_updated_at': None,
                'fetched_at': now_iso,
                'verified_at': today,
                'attributes_json': '',
                'notes': '座標から都道府県・市区町村・町字を補完（出典：国土地理院、公共データ利用規約PDL1.0）。住所は町字までで番地を含まない。',
            })
            src_ids.add(source_id)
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
