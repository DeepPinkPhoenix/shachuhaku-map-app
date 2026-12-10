#!/usr/bin/env python3
"""全国車中泊マップ（FXTEC）の地域データから候補スポットを取り込む。

設計書 §20（2026-12-10 所有者決定）に基づく。
- 取り込むのは事実情報のみ（名称・座標・標高・種別）。文章・写真・評価は取り込まない。
- 宿泊関連の種別のみ対象。閉鎖・車中泊禁止は除外する。
- 既存の確認済みスポットと重なる候補（120m以内で名称が一致）は除外する。
- 出力: scripts/fxtec-<region>-candidates.json（データセット生成が取り込む）

使い方: python3 scripts/import_fxtec.py kantou
"""
import json
import math
import re
import subprocess
import sys
import urllib.request
from datetime import datetime, timezone, timedelta

REGIONS = {
    'kantou': 'https://syachuhaku.fxtec.info/MAP/data/kantou-2026.js',
    'hokkaidou': 'https://syachuhaku.fxtec.info/MAP/data/hokkaidou-2026.js',
}
MAP_PAGE = 'https://syachuhaku.fxtec.info/MAP/kantou.htm'
NOW = datetime.now(timezone(timedelta(hours=9))).strftime('%Y-%m-%dT%H:%M:%S+09:00')

CATEGORY_MAP = {
    'stM': 'ROADSIDE_STATION',
    'stSAPA': 'SA',
    'st': 'PARKING',
    'sty': 'CAR_STAY',
    'stC': 'CAMPSITE',
    'styC': 'CAMPSITE',
    'hs': 'CAR_STAY',
    'hsS': 'CAR_STAY',
}
SKIP_TITLE_PATTERNS = ['車中泊禁止', '除外ランク', '【予定】', '閉鎖']

EMOJI_RE = re.compile('[\U0001F000-\U0001FAFF☀-➿⬀-⯿]')


def clean_title(title):
    t = re.sub(r'【[^】]*】', '', title)
    t = EMOJI_RE.sub('', t)
    t = re.sub(r'[★☆♪!！?？・/／]+$', '', t.strip())
    t = re.sub(r'\s+', ' ', t).strip()
    return t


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


def load_region(url):
    raw = urllib.request.urlopen(url, timeout=60).read().decode('utf-8', errors='ignore')
    js = (
        "const fs=require('fs');"
        "const src=fs.readFileSync(0,'utf8');"
        "const data=eval(src+'; spots');"
        "console.log(JSON.stringify(data.map(s=>({icon:s.icon,pos:s.pos,title:s.title,id:s.id,elev:(s.elev===undefined?null:s.elev)}))))"
    )
    out = subprocess.run(['node', '-e', js], input=raw.encode(), capture_output=True, timeout=120)
    if out.returncode != 0:
        raise RuntimeError(out.stderr.decode()[:500])
    return json.loads(out.stdout)


def main():
    region = sys.argv[1] if len(sys.argv) > 1 else 'kantou'
    entries = load_region(REGIONS[region])
    dataset = json.load(open('public/data/spots.json', encoding='utf-8'))
    existing = dataset['data']['spots']

    spots, sources = [], []
    skipped_kind = skipped_dup = skipped_title = 0
    for e in entries:
        category = CATEGORY_MAP.get(e.get('icon', ''))
        if category is None:
            skipped_kind += 1
            continue
        raw_title = e.get('title', '')
        if any(p in raw_title for p in SKIP_TITLE_PATTERNS):
            skipped_title += 1
            continue
        name = clean_title(raw_title)
        if not name or not e.get('pos') or not e.get('id'):
            skipped_title += 1
            continue
        lat, lng = float(e['pos'][0]), float(e['pos'][1])
        nname = normalize_name(name)
        dup = False
        for ex in existing:
            if haversine_m(lat, lng, ex['latitude'], ex['longitude']) <= 120:
                en = normalize_name(ex['name'])
                if en and (en in nname or nname in en):
                    dup = True
                    break
        if dup:
            skipped_dup += 1
            continue
        ext_id = str(e['id'])
        spot_id = 'fxtec-' + ext_id.lower()
        elev = e.get('elev')
        spots.append({
            'spot_id': spot_id, 'name': name, 'name_kana': '', 'category': category,
            'prefecture': '', 'city': '', 'address': '',
            'latitude': lat, 'longitude': lng,
            'elevation_m': float(elev) if isinstance(elev, (int, float)) else None,
            'overnight_status': 'UNKNOWN', 'overnight_status_source': None, 'overnight_verified_at': None,
            'business_status': '全国車中泊マップの候補（未確認）。所在地は座標のみで、住所は未登録。',
            'price_min': None, 'price_max': None, 'price_notes': '',
            'parking_capacity': None, 'check_in': '', 'check_out': '', 'reservation_required': False,
            'phone': '', 'official_url': MAP_PAGE, 'mapcode': '', 'last_verified_at': None,
            'created_at': NOW, 'updated_at': NOW, 'deleted_at': None,
        })
        sources.append({
            'source_id': 'fxtec-source-' + ext_id.lower(), 'spot_id': spot_id, 'source_type': 'FXTEC',
            'external_id': ext_id, 'source_url': MAP_PAGE,
            'source_name': '全国車中泊マップ（車中泊まとめWiki）',
            'source_rating': None, 'source_updated_at': None, 'fetched_at': NOW, 'verified_at': None,
            'attributes_json': '',
            'notes': '候補として一括取り込み（所有者決定 2026-12-10、設計書§20）。名称・座標・標高のみ取り込み、可否は未確認。現地レポートの文章は取り込んでいない。',
        })

    out_path = 'scripts/fxtec-' + region + '-candidates.json'
    with open(out_path, 'w', encoding='utf-8') as f:
        json.dump({'spots': spots, 'spot_sources': sources}, f, ensure_ascii=False, indent=1)
    print(region + ': 収録 ' + str(len(entries)) + ' 件 → 候補 ' + str(len(spots)) +
          ' 件（種別対象外 ' + str(skipped_kind) + '、閉鎖・禁止等 ' + str(skipped_title) +
          '、確認済みと重複 ' + str(skipped_dup) + '）')
    print('出力: ' + out_path)


if __name__ == '__main__':
    main()
