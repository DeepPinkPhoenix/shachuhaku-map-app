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
    'touhoku': 'https://syachuhaku.fxtec.info/MAP/data/touhoku-2026.js',
    # 北陸3県は関西ファイルに含まれるため、座標範囲で絞る（設計書 §31）
    'hokuriku': 'https://syachuhaku.fxtec.info/MAP/data/kansai-2026.js',
    'kyusyu': 'https://syachuhaku.fxtec.info/MAP/data/kyusyu-2026.js',
    'shin-etsu': 'https://syachuhaku.fxtec.info/MAP/data/shin-etsu-2026.js',
    # 関西は北陸3県（取り込み済み、§31）の範囲を除く（設計書 §47）
    'kansai': 'https://syachuhaku.fxtec.info/MAP/data/kansai-2026.js',
    'tyugokusikoku': 'https://syachuhaku.fxtec.info/MAP/data/tyugokusikoku-2026.js',
}
MAP_PAGES = {
    'kantou': 'https://syachuhaku.fxtec.info/MAP/kantou.htm',
    'hokkaidou': 'https://syachuhaku.fxtec.info/MAP/hokkaidou.htm',
    'touhoku': 'https://syachuhaku.fxtec.info/MAP/touhoku.htm',
    'hokuriku': 'https://syachuhaku.fxtec.info/MAP/kansai.htm',
    'kyusyu': 'https://syachuhaku.fxtec.info/MAP/kyusyu.htm',
    'shin-etsu': 'https://syachuhaku.fxtec.info/MAP/shin-etsu.htm',
    'kansai': 'https://syachuhaku.fxtec.info/MAP/kansai.htm',
    'tyugokusikoku': 'https://syachuhaku.fxtec.info/MAP/tyugokusikoku.htm',
}


def in_hokuriku(lat, lng):
    if 36.35 <= lat <= 37.0 and 136.8 <= lng <= 137.8:
        return True  # 富山
    if 36.05 <= lat <= 37.55 and 136.2 <= lng <= 137.4 and not (lat < 36.4 and lng > 137.0):
        return True  # 石川
    if 35.35 <= lat <= 36.3 and 135.45 <= lng <= 136.9 and not (lat < 35.85 and lng > 136.15) and not (lat < 36.05 and lng > 136.75):
        return True  # 福井
    return False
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
    t = EMOJI_RE.sub('', t).replace('\ufe0f', '')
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
        "const vm=require('vm');const data=vm.runInNewContext(src+'; spots',Object.create(null),{timeout:10000});"
        "console.log(JSON.stringify(data.map(s=>({icon:s.icon,pos:s.pos,title:s.title,id:s.id,elev:(s.elev===undefined?null:s.elev),desc:s.desc||''}))))"
    )
    out = subprocess.run(['node', '-e', js], input=raw.encode(), capture_output=True, timeout=120)
    if out.returncode != 0:
        raise RuntimeError(out.stderr.decode()[:500])
    return json.loads(out.stdout)

def strip_html(text):
    return re.sub(r'<[^>]*>', '', text or '')


def extract_facts(title, desc):
    """メモ（desc）から事実だけを抜き出す。文章そのものは取り込まない（設計書§24）。"""
    d = strip_html(desc)
    facilities = []  # (facility_type, available_24h or None)
    if 'トイレ' in d and not re.search(r'トイレ(は|が)?(なし|無い|無し|ありません|ない)', d):
        h24 = bool(re.search(r'24時間.{0,15}トイレ|トイレ.{0,15}24時間', d))
        facilities.append(('TOILET', True if h24 else None))
    if '電源' in d and not re.search(r'電源(は|が)?(なし|無い|無し|ありません|ない|不可)', d):
        facilities.append(('POWER', None))
    if re.search(r'給水|水場|水道', d):
        facilities.append(('WATER', None))
    if re.search(r'ゴミ.{0,10}(捨て|処理|回収|処分)', d) and not re.search(r'ゴミ.{0,10}(捨てられない|不可|持ち帰り)', d):
        facilities.append(('GARBAGE', None))

    # 料金: 駐車・宿泊の文脈にある金額だけを拾う（入浴料などを除く）
    amounts = []
    for m in re.finditer(r'(?:一回|1回|一泊|1泊|駐車料金|利用料金|料金は|有料)\D{0,6}?(\d[\d,]*)\s*円', d):
        amounts.append(int(m.group(1).replace(',', '')))
    for m in re.finditer(r'(\d[\d,]*)\s*円\D{0,6}?(?:一泊|1泊|で車中泊|でOK)', d):
        amounts.append(int(m.group(1).replace(',', '')))
    for m in re.finditer(r'有料\s*(\d[\d,]*)\s*円', title or ''):
        amounts.append(int(m.group(1).replace(',', '')))
    amounts = [a for a in amounts if 100 <= a <= 20000]
    free = bool(re.search(r'無料駐車場|駐車場は無料|無料で車中泊|無料開放|駐車場無料', d))
    price_min = price_max = None
    price_notes = ''
    if amounts:
        price_min, price_max = min(amounts), max(amounts)
        price_notes = '料金はメモより。'
        if free:
            price_notes += '無料の期間・条件もある模様。'
    elif free:
        price_min = price_max = 0
        price_notes = '無料（メモより）。'

    # メモの最新年（情報源の更新日として記録）
    updated = None
    years = []
    for m in re.finditer(r'(\d{4})年(\d{1,2})?月?', d):
        y, mo = int(m.group(1)), int(m.group(2)) if m.group(2) else 1
        if 2000 <= y <= 2026 and 1 <= mo <= 12:
            years.append((y, mo))
    if years:
        y, mo = max(years)
        updated = '%04d-%02d-01' % (y, mo)
    # 車中泊可否のメモ記述（設計書§27）
    possible = '車中泊可能' in d
    prohibited = bool(re.search(r'車中泊(は|が)?(禁止|不可)', d))
    recent = bool(years) and max(years)[0] >= 2025
    return facilities, price_min, price_max, price_notes, updated, possible, prohibited, recent


def main():
    region = sys.argv[1] if len(sys.argv) > 1 else 'kantou'
    entries = load_region(REGIONS[region])
    dataset = json.load(open('public/data/spots.json', encoding='utf-8'))
    own_ids = set()
    try:
        own = json.load(open('scripts/fxtec-' + region + '-candidates.json', encoding='utf-8'))
        own_ids = {s['spot_id'] for s in own['spots']}
    except Exception:
        pass
    existing = [s for s in dataset['data']['spots'] if s['spot_id'] not in own_ids]

    spots, sources, facilities = [], [], []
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
        if region == 'hokuriku' and not in_hokuriku(lat, lng):
            skipped_kind += 1
            continue
        if region == 'kansai' and in_hokuriku(lat, lng):
            skipped_kind += 1
            continue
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
        deep_link = MAP_PAGES[region] + '?%.5f,%.5f&pop=1' % (lat, lng)
        facts, price_min, price_max, price_notes, updated, possible, prohibited, recent = extract_facts(raw_title, e.get('desc', ''))
        for ftype, h24 in facts:
            facilities.append({
                'facility_id': 'fxtec-facility-' + ext_id.lower() + '-' + ftype.lower(),
                'spot_id': spot_id, 'facility_type': ftype, 'availability': 'YES',
                'available_24h': h24, 'fee': None,
                'source_id': 'fxtec-source-' + ext_id.lower(), 'verified_at': None,
                'notes': 'メモより。',
            })
        spots.append({
            'spot_id': spot_id, 'name': name, 'name_kana': '', 'category': category,
            'prefecture': '', 'city': '', 'address': '',
            'latitude': lat, 'longitude': lng,
            'elevation_m': float(elev) if isinstance(elev, (int, float)) else None,
            'overnight_status': 'CONDITIONAL' if (possible and recent) else 'UNKNOWN',
            'overnight_status_source': 'FXTEC' if (possible and recent) else None,
            'overnight_verified_at': updated if (possible and recent) else None,
            'business_status': '住所未登録。' + (
                'メモに車中泊可能の記述あり（現地実績）。' if (possible and recent)
                else 'メモに車中泊可能の記述あり（古い情報）。' if possible
                else 'メモに車中泊禁止・不可の記述あり。' if prohibited else ''),
            'price_min': price_min, 'price_max': price_max, 'price_notes': price_notes,
            'parking_capacity': None, 'check_in': '', 'check_out': '', 'reservation_required': False,
            'phone': '', 'official_url': MAP_PAGES[region], 'mapcode': '', 'last_verified_at': None,
            'created_at': NOW, 'updated_at': NOW, 'deleted_at': None,
        })
        sources.append({
            'source_id': 'fxtec-source-' + ext_id.lower(), 'spot_id': spot_id, 'source_type': 'FXTEC',
            'external_id': ext_id, 'source_url': deep_link,
            'source_name': '全国車中泊マップ（車中泊まとめWiki）',
            'source_rating': None, 'source_updated_at': updated, 'fetched_at': NOW, 'verified_at': None,
            'attributes_json': '',
            'notes': '候補として取り込み（§20）。事実情報のみ。',
        })

    out_path = 'scripts/fxtec-' + region + '-candidates.json'
    with open(out_path, 'w', encoding='utf-8') as f:
        json.dump({'spots': spots, 'spot_sources': sources, 'spot_facilities': facilities}, f, ensure_ascii=False, indent=1)
    print(region + ': 収録 ' + str(len(entries)) + ' 件 → 候補 ' + str(len(spots)) +
          ' 件（種別対象外 ' + str(skipped_kind) + '、閉鎖・禁止等 ' + str(skipped_title) +
          '、確認済みと重複 ' + str(skipped_dup) + '）')
    print('出力: ' + out_path)


if __name__ == '__main__':
    main()
