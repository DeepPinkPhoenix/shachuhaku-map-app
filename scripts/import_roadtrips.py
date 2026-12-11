#!/usr/bin/env python3
"""Roadtrips から候補スポットを取り込む（設計書 §26、2026-12-11 所有者指示）。

- 取り込むのは事実情報のみ（名称・住所・座標・標高・料金・駐車台数・設備）。
  口コミ・紹介文・写真は取り込まない。可否は「未確認」。
- 既存スポット（確認済み・候補）と重なるもの（120m以内で名称一致）は除外。
- 出力: scripts/roadtrips-candidates.json（データセット生成が取り込む）

使い方: python3 scripts/import_roadtrips.py [件数] [都道府県カンマ区切り] [出力先]
"""
import json
import math
import re
import sys
import time
import urllib.request
from datetime import datetime, timezone, timedelta

PREFECTURES = ['kanagawa', 'tokyo', 'chiba', 'saitama']
NOW = datetime.now(timezone(timedelta(hours=9))).strftime('%Y-%m-%dT%H:%M:%S+09:00')
UA = {'User-Agent': 'Mozilla/5.0'}

FACILITY_MAP = {
    'シャワー': 'SHOWER', '温泉': 'ONSEN', 'トイレ': 'TOILET', '無線LAN': 'WIFI',
    'ドッグラン': 'DOG_RUN', '飲食店': 'RESTAURANT', 'EV充電器': 'EV_CHARGER',
    '電源': 'POWER', 'ゴミ': 'GARBAGE', '給水': 'WATER',
}


def fetch(url):
    req = urllib.request.Request(url, headers=UA)
    return urllib.request.urlopen(req, timeout=60).read().decode('utf-8', errors='ignore')


def normalize_name(name):
    n = re.sub(r'[\s　]', '', name)
    for prefix in ['道の駅', 'RVパーク']:
        n = n.replace(prefix, '')
    return n


def haversine_m(lat1, lng1, lat2, lng2):
    r = 6371000
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lng2 - lng1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


def field(html, label):
    m = re.search(re.escape(label) + r'</th>\s*<td>(.*?)</td>', html, re.S)
    if not m:
        m = re.search(re.escape(label) + r'</dt>\s*<dd>(.*?)</dd>', html, re.S)
    if not m:
        return ''
    return re.sub(r'\s+', ' ', re.sub(r'<[^>]*>', '', m.group(1))).strip()


def parse_spot(url, html):
    m = re.search(r'<title>【車中泊マップ】([^｜<]+)', html)
    name = m.group(1).strip() if m else ''
    m = re.search(r'q=([0-9.]+),([0-9.]+)', html)
    if not name or not m:
        return None
    lat, lng = float(m.group(1)), float(m.group(2))
    address = field(html, '住所')
    phone = field(html, '電話番号')
    elev_m = re.search(r'海抜\s*([0-9,]+)\s*m', field(html, '標高'))
    elevation = float(elev_m.group(1).replace(',', '')) if elev_m else None
    hours = field(html, '営業時間')
    fee_text = field(html, '料金')
    parking = field(html, '駐車場')
    cap_m = re.search(r'普通車[:：]?\s*([0-9,]+)\s*台', parking)
    capacity = int(cap_m.group(1).replace(',', '')) if cap_m else None
    upd_m = re.search(r'更新日[：:]\s*(\d{4})年(\d{1,2})月(\d{1,2})日', html)
    updated = '%04d-%02d-%02d' % tuple(int(x) for x in upd_m.groups()) if upd_m else None

    price_min = price_max = None
    price_notes = ''
    amounts = [int(a.replace(',', '')) for a in re.findall(r'([0-9][0-9,]*)\s*円', fee_text)]
    amounts = [a for a in amounts if 100 <= a <= 20000]
    if amounts:
        price_min, price_max = min(amounts), max(amounts)
        price_notes = '料金はRoadtripsの掲載情報より（未確認）。'
    elif '無料' in fee_text:
        price_min = price_max = 0
        price_notes = '無料（Roadtripsの掲載情報より、未確認）。'

    pref_m = re.match(r'(.{2,3}[都道府県])', address)
    prefecture = pref_m.group(1) if pref_m else ''
    city = ''
    if prefecture:
        rest = address[len(prefecture):]
        city_m = re.match(r'(.+?[市区町村])', rest)
        city = city_m.group(1) if city_m else ''

    if '道の駅' in name:
        category = 'ROADSIDE_STATION'
    elif 'RVパーク' in name or 'くるま旅パーク' in name:
        category = 'RV_PARK'
    elif re.search(r'(SA|PA|サービスエリア|パーキングエリア)$', name):
        category = 'SA'
    elif 'キャンプ' in name:
        category = 'CAMPSITE'
    else:
        category = 'PARKING'

    facilities = []
    for spec, label in re.findall(r'<li class="(spec[12])">([^<]+)</li>', html):
        if spec == 'spec1' and label.strip() in FACILITY_MAP:
            facilities.append(FACILITY_MAP[label.strip()])

    # メモ・口コミから事実だけを抜き出す（文章は取り込まない、設計書§24と同じ扱い）
    # 対象はそのスポット自身の紹介文だけ（他スポットの口コミ欄を拾わない）
    seg_start = html.find('</ul>', html.find('spec1'))
    seg_end = html.find('住所', seg_start)
    segment = html[seg_start:seg_end] if seg_start >= 0 and seg_end > seg_start else ''
    text = re.sub(r'\s+', '', re.sub(r'<[^>]*>', '', segment)) + hours
    toilet_24h = bool(re.search(r'(屋外)?トイレは24時間|24時間.{0,10}トイレ|トイレ.{0,10}24時間', text))
    memo_flags = []
    possible = '車中泊可能' in text
    recent = bool(updated) and int(updated[:4]) >= 2025
    conditional = possible and recent
    if re.search(r'車中泊(は|が)?(禁止|不可|できない|難し)', text):
        memo_flags.append('メモに車中泊が難しい・禁止の記述あり（未確認）')
    elif conditional:
        memo_flags.append('メモに車中泊可能の記述あり（公式の許可ではなく現地実績の報告）')
    elif possible:
        memo_flags.append('メモに車中泊可能の記述あり（古い情報、未確認）')
    if re.search(r'傾斜(が|も)?(あり|ある|きつい|強い)', text):
        memo_flags.append('メモに傾斜ありの記述')
    if re.search(r'夜間(は)?(閉鎖|施錠|閉門)', text):
        memo_flags.append('メモに夜間閉鎖の記述あり（未確認）')

    ext_id = url.rstrip('/').rsplit('/', 1)[-1]
    spot_id = 'roadtrips-' + ext_id
    business = 'Roadtripsの候補（未確認）。'
    if hours:
        business += '営業時間：' + hours + '。'
    for flag in memo_flags:
        business += flag + '。'
    spot = {
        'spot_id': spot_id, 'name': name, 'name_kana': '', 'category': category,
        'prefecture': prefecture, 'city': city, 'address': address,
        'latitude': lat, 'longitude': lng, 'elevation_m': elevation,
        'overnight_status': 'CONDITIONAL' if conditional else 'UNKNOWN',
        'overnight_status_source': 'ROADTRIPS' if conditional else None,
        'overnight_verified_at': updated if conditional else None,
        'business_status': business,
        'price_min': price_min, 'price_max': price_max, 'price_notes': price_notes,
        'parking_capacity': capacity, 'check_in': '', 'check_out': '', 'reservation_required': False,
        'phone': phone if re.match(r'^[0-9-]+$', phone or '') else '',
        'official_url': url, 'mapcode': '', 'last_verified_at': None,
        'created_at': NOW, 'updated_at': NOW, 'deleted_at': None,
    }
    source = {
        'source_id': 'roadtrips-source-' + ext_id, 'spot_id': spot_id, 'source_type': 'ROADTRIPS',
        'external_id': ext_id, 'source_url': url, 'source_name': 'Roadtrips（車中泊マップ）',
        'source_rating': None, 'source_updated_at': updated, 'fetched_at': NOW, 'verified_at': None,
        'attributes_json': '',
        'notes': '候補として取り込み（所有者指示 2026-12-11、設計書§26）。事実情報のみ取り込み、可否は未確認。口コミ・紹介文は取り込んでいない。',
    }
    fac_rows = [{
        'facility_id': 'roadtrips-facility-' + ext_id + '-' + f.lower(),
        'spot_id': spot_id, 'facility_type': f, 'availability': 'YES',
        'available_24h': True if (f == 'TOILET' and toilet_24h) else None, 'fee': None,
        'source_id': 'roadtrips-source-' + ext_id, 'verified_at': None,
        'notes': 'Roadtripsの掲載情報より（未確認）。',
    } for f in dict.fromkeys(facilities)]
    return spot, source, fac_rows


def main():
    limit = int(sys.argv[1]) if len(sys.argv) > 1 else 20
    prefs = sys.argv[2].split(',') if len(sys.argv) > 2 else PREFECTURES
    out_path = sys.argv[3] if len(sys.argv) > 3 else 'scripts/roadtrips-candidates.json'
    dataset = json.load(open('public/data/spots.json', encoding='utf-8'))
    own_ids = set()
    try:
        own = json.load(open(out_path, encoding='utf-8'))
        own_ids = {s['spot_id'] for s in own['spots']}
    except Exception:
        pass
    existing = [s for s in dataset['data']['spots'] if s['spot_id'] not in own_ids]

    urls = []
    for pref in prefs:
        html = fetch('https://roadtrips.jp/spot/' + pref + '/')
        found = sorted(set(re.findall(r'https://roadtrips\.jp/spot/d/' + pref + r'/\d+/', html)))
        print(pref, len(found), '件の掲載')
        urls.extend(found)
        time.sleep(0.5)

    spots, sources, facilities = [], [], []
    skipped_dup = 0
    for url in urls:
        if len(spots) >= limit:
            break
        html = fetch(url)
        time.sleep(0.5)
        parsed = parse_spot(url, html)
        if not parsed:
            continue
        spot, source, fac_rows = parsed
        if any(k in spot['name'] for k in ['閉鎖', '一般車両不可', '利用不可', '営業終了']):
            skipped_dup += 1
            continue
        nname = normalize_name(spot['name'])
        dup = False
        for ex in existing:
            en = normalize_name(ex['name'])
            if en and en == nname:
                dup = True
                break
            if haversine_m(spot['latitude'], spot['longitude'], ex['latitude'], ex['longitude']) <= 120:
                if en and (en in nname or nname in en):
                    dup = True
                    break
        if dup:
            skipped_dup += 1
            continue
        spots.append(spot)
        sources.append(source)
        facilities.extend(fac_rows)
        print('取得:', spot['name'], spot['prefecture'], spot['category'])

    with open(out_path, 'w', encoding='utf-8') as f:
        json.dump({'spots': spots, 'spot_sources': sources, 'spot_facilities': facilities}, f, ensure_ascii=False, indent=1)
    print('候補', len(spots), '件（重複で除外', skipped_dup, '件）→', out_path)


if __name__ == '__main__':
    main()
