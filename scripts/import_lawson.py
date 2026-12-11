#!/usr/bin/env python3
"""コンビニRVパークのローソン全店舗をRV-Park.jpから取り込む（設計書 §33）。

- 公式一覧ページから店舗ページのIDを集め、各店舗ページの名称・住所・料金を取り込む。
- 座標は国土地理院の住所検索APIで住所から求め、結果をキャッシュする。
- 可否は「条件付き可」（事前WEB予約制）。予約URLは店舗ページ。
- 出力: scripts/lawson-candidates.json
"""
import json
import os
import re
import time
import urllib.parse
import urllib.request
from datetime import datetime, timezone, timedelta

NOW = datetime.now(timezone(timedelta(hours=9))).strftime('%Y-%m-%dT%H:%M:%S+09:00')
TODAY = datetime.now(timezone(timedelta(hours=9))).strftime('%Y-%m-%d')
UA = {'User-Agent': 'Mozilla/5.0'}
CACHE_PATH = 'scripts/lawson-geocode-cache.json'
PREFS = ['北海道','青森県','岩手県','宮城県','秋田県','山形県','福島県','茨城県','栃木県','群馬県',
         '埼玉県','千葉県','東京都','神奈川県','新潟県','富山県','石川県','福井県','山梨県','長野県',
         '岐阜県','静岡県','愛知県','三重県','滋賀県','京都府','大阪府','兵庫県','奈良県','和歌山県',
         '鳥取県','島根県','岡山県','広島県','山口県','徳島県','香川県','愛媛県','高知県','福岡県',
         '佐賀県','長崎県','熊本県','大分県','宮崎県','鹿児島県','沖縄県']


def fetch(url):
    req = urllib.request.Request(url, headers=UA)
    return urllib.request.urlopen(req, timeout=60).read().decode('utf-8', errors='ignore')


def text_of(html):
    t = re.sub(r'<script.*?</script>', '', html, flags=re.S)
    t = re.sub(r'<style.*?</style>', '', t, flags=re.S)
    t = re.sub(r'<[^>]+>', ' ', t)
    return re.sub(r'\s+', ' ', t)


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
    list_html = fetch('https://rv-park.jp/information/article03114/')
    ids = sorted(set(re.findall(r'web\.rv-park\.jp/spaces/detail/(\d+)', list_html)), key=int)
    print('一覧の店舗数:', len(ids))
    dataset = json.load(open('public/data/spots.json', encoding='utf-8'))
    own_ids = set()
    try:
        own = json.load(open('scripts/lawson-candidates.json', encoding='utf-8'))
        own_ids = {s['spot_id'] for s in own['spots']}
    except Exception:
        pass
    existing_names = {re.sub(r'[\s　]', '', s['name']) for s in dataset['data']['spots'] if s['spot_id'] not in own_ids}
    cache = {}
    if os.path.exists(CACHE_PATH):
        cache = json.load(open(CACHE_PATH, encoding='utf-8'))

    spots, sources, facilities = [], [], []
    skipped_dup = skipped_geo = 0
    for detail_id in ids:
        url = 'https://web.rv-park.jp/spaces/detail/' + detail_id
        t = text_of(fetch(url)).replace('ＲＶ', 'RV')
        time.sleep(0.5)
        m = re.search(r'店 WEB予約可能 1泊 ([\d,]+) 円', t)
        if not m:
            print('解析できず:', url)
            continue
        segment = t[:m.start() + 1]
        raw_name = segment[segment.rfind('コンビニ'):]
        store = re.sub(r'（[^）]*）', '', raw_name)
        store = re.sub(r'^コンビニRVパーク\s*ローソン\s*', '', store).strip()
        if store.endswith('店'):
            store = store[:-1].strip()
        name = 'コンビニRVパーク ローソン' + store + '店'
        price = int(m.group(1).replace(',', ''))
        if re.sub(r'[\s　]', '', name) in existing_names:
            skipped_dup += 1
            continue
        am = re.search(r'〒\d{3}-?\d{4} (.+?) (?:キャンセル規定|基本情報)', t)
        if not am:
            print('住所が取れず:', name)
            skipped_geo += 1
            continue
        address = am.group(1).strip()
        # 住所の後ろにアクセス説明が続く場合は切り取る
        address = re.split(r' (?:\S+IC|\S+駅|\S+から|車で|徒歩)', address)[0].strip()
        pref = next((p for p in PREFS if address.startswith(p)), '')
        city_m = re.match(re.escape(pref) + r'(.+?[市区町村])', address)
        city = city_m.group(1) if city_m else ''
        coords = geocode(address, cache)
        if not coords:
            skipped_geo += 1
            print('座標が取れず除外:', name, address)
            continue
        lat, lng = coords
        spot_id = 'spot-lawson-rv-' + detail_id
        spots.append({
            'spot_id': spot_id, 'name': name, 'name_kana': '',
            'category': 'RV_PARK', 'prefecture': pref, 'city': city,
            'address': address, 'latitude': lat, 'longitude': lng, 'elevation_m': None,
            'overnight_status': 'CONDITIONAL', 'overnight_status_source': 'OFFICIAL',
            'overnight_verified_at': TODAY,
            'business_status': '事前にWEBで予約した車中泊専用区画を利用。店舗への直接の問い合わせは不可。',
            'price_min': price, 'price_max': price,
            'price_notes': '1泊1台あたり。空き状況と最新料金は予約ページを確認。',
            'parking_capacity': 1, 'check_in': '15:00〜22:00', 'check_out': '〜10:00',
            'reservation_required': True, 'phone': '',
            'official_url': url, 'mapcode': '', 'last_verified_at': TODAY,
            'created_at': NOW, 'updated_at': NOW, 'deleted_at': None,
        })
        sources.append({
            'source_id': 'official-rvpark-' + detail_id, 'spot_id': spot_id,
            'source_type': 'OFFICIAL', 'external_id': 'rvpark-' + detail_id, 'source_url': url,
            'source_name': name, 'source_rating': None, 'source_updated_at': None,
            'fetched_at': NOW, 'verified_at': NOW, 'attributes_json': '',
            'notes': 'RV-Park.jpから取り込み（§33）。',
        })
        for ftype, notes in [('TOILET', '店舗のトイレ（24時間営業）。'), ('SHOP', 'ローソン店舗。'), ('POWER', '電源および電源ドラム（公式予約ページ）。')]:
            facilities.append({
                'facility_id': 'lawson-facility-' + detail_id + '-' + ftype.lower(), 'spot_id': spot_id,
                'facility_type': ftype, 'availability': 'YES', 'available_24h': True,
                'fee': 0, 'source_id': 'official-rvpark-' + detail_id, 'verified_at': TODAY,
                'notes': notes,
            })
        print('取得:', name, pref, price)
    json.dump(cache, open(CACHE_PATH, 'w', encoding='utf-8'), ensure_ascii=False)
    with open('scripts/lawson-candidates.json', 'w', encoding='utf-8') as f:
        json.dump({'spots': spots, 'spot_sources': sources, 'spot_facilities': facilities}, f, ensure_ascii=False, indent=1)
    print('候補', len(spots), '件（既存と重複', skipped_dup, '、座標なし', skipped_geo, '）')


if __name__ == '__main__':
    main()
