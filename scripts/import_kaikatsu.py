#!/usr/bin/env python3
"""快活CLUB全店舗を公式店舗データから取り込む（設計書 §32、2026-12-11 所有者指示）。

- 公式サイトの店舗データ（/shop/data/shop.js）から名称・住所・電話・設備
  （駐車場／シャワー無料・有料／コインランドリー）を取り込む。
- 座標は国土地理院の住所検索APIで住所から求め、結果をキャッシュする。
- 車中泊可否は「未確認」。駐車場での車中泊は公式には認められていない。
- 出力: scripts/kaikatsu-candidates.json
"""
import json
import os
import re
import time
import urllib.parse
import urllib.request
from datetime import datetime, timezone, timedelta

NOW = datetime.now(timezone(timedelta(hours=9))).strftime('%Y-%m-%dT%H:%M:%S+09:00')
UA = {'User-Agent': 'Mozilla/5.0'}
CACHE_PATH = 'scripts/kaikatsu-geocode-cache.json'


def fetch(url):
    req = urllib.request.Request(url, headers=UA)
    return urllib.request.urlopen(req, timeout=60).read().decode('utf-8', errors='ignore')


def load_stores():
    src = fetch('https://www.kaikatsu.jp/shop/data/shop.js')
    m = re.search(r'var stores =\s*(\{.*?\});?\s*$', src, re.S)
    if not m:
        m = re.search(r'var stores =\s*(\{.*)', src, re.S)
    text = m.group(1).rstrip().rstrip(';')
    return json.loads(text)


def geocode(address, cache):
    if address in cache:
        return cache[address]
    url = 'https://msearch.gsi.go.jp/address-search/AddressSearch?q=' + urllib.parse.quote(address)
    try:
        req = urllib.request.Request(url, headers=UA)
        data = json.loads(urllib.request.urlopen(req, timeout=30).read().decode('utf-8'))
        if data:
            lng, lat = data[0]['geometry']['coordinates']
            cache[address] = [lat, lng]
        else:
            cache[address] = None
    except Exception as e:
        print('geocode失敗:', address, e)
        cache[address] = None
    time.sleep(0.3)
    return cache[address]


def main():
    stores = load_stores()
    dataset = json.load(open('public/data/spots.json', encoding='utf-8'))
    own_ids = set()
    try:
        own = json.load(open('scripts/kaikatsu-candidates.json', encoding='utf-8'))
        own_ids = {s['spot_id'] for s in own['spots']}
    except Exception:
        pass
    existing_names = {re.sub(r'[\s　]', '', s['name']) for s in dataset['data']['spots'] if s['spot_id'] not in own_ids}
    cache = {}
    if os.path.exists(CACHE_PATH):
        cache = json.load(open(CACHE_PATH, encoding='utf-8'))

    spots, sources, facilities = [], [], []
    skipped_dup = skipped_geo = 0
    for pref, lst in stores.items():
        for st in lst:
            name = '快活CLUB ' + st['store_name']
            if re.sub(r'[\s　]', '', name) in existing_names:
                skipped_dup += 1
                continue
            address = st['address']
            coords = geocode(address, cache)
            if not coords:
                skipped_geo += 1
                print('座標が取れず除外:', name, address)
                continue
            lat, lng = coords
            services = st.get('service', [])
            has_parking = '駐車場' in services
            shower_free = 'シャワー（無料）' in services
            shower_paid = 'シャワー（有料）' in services
            has_laundry = 'コインランドリー（有料）' in services
            code = st['store_code']
            spot_id = 'kaikatsu-' + code
            detail_url = 'https://www.kaikatsu.jp/shop/detail/' + code + '.html'
            parking_text = '駐車場あり（快活CLUB利用時間分は無料）' if has_parking else '駐車場なし'
            shower_text = 'シャワー無料' if shower_free else 'シャワー有料' if shower_paid else 'シャワーなし'
            laundry_text = 'コインランドリー（有料）あり' if has_laundry else 'コインランドリーなし'
            spots.append({
                'spot_id': spot_id, 'name': name, 'name_kana': '',
                'category': 'NET_CAFE', 'prefecture': pref, 'city': st.get('cf_store_city', ''),
                'address': address, 'latitude': lat, 'longitude': lng, 'elevation_m': None,
                'overnight_status': 'UNKNOWN', 'overnight_status_source': None, 'overnight_verified_at': None,
                'business_status': '24時間営業。' + parking_text + '。' + shower_text + '。' + laundry_text +
                    '。駐車場での車中泊は不可。',
                'price_min': None, 'price_max': None,
                'price_notes': '店内料金は公式の店舗別料金表を確認してください。',
                'parking_capacity': None, 'check_in': '', 'check_out': '',
                'reservation_required': False, 'phone': st.get('tel', ''),
                'official_url': detail_url, 'mapcode': '', 'last_verified_at': None,
                'created_at': NOW, 'updated_at': NOW, 'deleted_at': None,
            })
            sources.append({
                'source_id': 'kaikatsu-source-' + code, 'spot_id': spot_id,
                'source_type': 'OFFICIAL', 'external_id': code, 'source_url': detail_url,
                'source_name': '快活CLUB公式', 'source_rating': None, 'source_updated_at': None,
                'fetched_at': NOW, 'verified_at': None, 'attributes_json': '',
                'notes': '公式店舗データから取り込み（§32）。',
            })
            facilities.append({
                'facility_id': 'kaikatsu-facility-' + code + '-shower', 'spot_id': spot_id,
                'facility_type': 'SHOWER',
                'availability': 'YES' if (shower_free or shower_paid) else 'NO',
                'available_24h': True if (shower_free or shower_paid) else None,
                'fee': 0 if shower_free else None,
                'source_id': 'kaikatsu-source-' + code, 'verified_at': None,
                'notes': 'シャワー無料（店内利用料金は別途）。' if shower_free else
                         'シャワー有料。' if shower_paid else 'シャワー設備なし。',
            })
            if has_laundry:
                facilities.append({
                    'facility_id': 'kaikatsu-facility-' + code + '-laundry', 'spot_id': spot_id,
                    'facility_type': 'LAUNDRY', 'availability': 'YES', 'available_24h': True,
                    'fee': None, 'source_id': 'kaikatsu-source-' + code, 'verified_at': None,
                    'notes': 'コインランドリー（有料）。',
                })
    json.dump(cache, open(CACHE_PATH, 'w', encoding='utf-8'), ensure_ascii=False)
    with open('scripts/kaikatsu-candidates.json', 'w', encoding='utf-8') as f:
        json.dump({'spots': spots, 'spot_sources': sources, 'spot_facilities': facilities}, f, ensure_ascii=False, indent=1)
    print('候補', len(spots), '件（既存と重複', skipped_dup, '、座標なし', skipped_geo, '）')


if __name__ == '__main__':
    main()
