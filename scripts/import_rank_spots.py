# 車中泊まとめWiki管理人ブログのSランク・Aランク記事のスポットを取り込む（設計書§42）。
# 記事一覧からスポット名を取得し、全国車中泊マップの地域データと照合して
# 座標・種別・標高などの事実情報のみを取り込む。本文・写真・評価文は取り込まない。
import html as htmlmod
import json, re, subprocess, sys, time, urllib.parse, urllib.request
from datetime import datetime, timezone, timedelta

sys.path.insert(0, 'scripts')
from import_fxtec import (CATEGORY_MAP, clean_title, extract_facts, haversine_m,
                          normalize_name)

BLOG = 'https://syachuhaku-blog.fxtec.info/category/'
CATEGORIES = [('S', '【sランク】', 6), ('A', '【aランク】', 10)]
REGIONS = {
    'kantou': 'https://syachuhaku.fxtec.info/MAP/data/kantou-2026.js',
    'hokkaidou': 'https://syachuhaku.fxtec.info/MAP/data/hokkaidou-2026.js',
    'touhoku': 'https://syachuhaku.fxtec.info/MAP/data/touhoku-2026.js',
    'shin-etsu': 'https://syachuhaku.fxtec.info/MAP/data/shin-etsu-2026.js',
    'kansai': 'https://syachuhaku.fxtec.info/MAP/data/kansai-2026.js',
    'tyugokusikoku': 'https://syachuhaku.fxtec.info/MAP/data/tyugokusikoku-2026.js',
    'kyusyu': 'https://syachuhaku.fxtec.info/MAP/data/kyusyu-2026.js',
}
ONSEN_URL = 'https://syachuhaku.fxtec.info/MAP/data/z-hasei-onsenaru-mitinoeki-2026.js'
NOW = datetime.now(timezone(timedelta(hours=9))).strftime('%Y-%m-%dT%H:%M:%S+09:00')
UA = {'User-Agent': 'Mozilla/5.0'}


def fetch(url):
    req = urllib.request.Request(url, headers=UA)
    return urllib.request.urlopen(req, timeout=60).read().decode('utf-8', errors='ignore')


def load_entries(url):
    raw = fetch(url)
    js = ("const fs=require('fs');const src=fs.readFileSync(0,'utf8');"
          "const vm=require('vm');const data=vm.runInNewContext(src+'; spots',Object.create(null),{timeout:10000});"
          "console.log(JSON.stringify(data.map(s=>({icon:s.icon,pos:s.pos,title:s.title,id:s.id,"
          "elev:(s.elev===undefined?null:s.elev),desc:s.desc||''}))))")
    out = subprocess.run(['node', '-e', js], input=raw.encode(), capture_output=True, timeout=120)
    if out.returncode != 0:
        raise RuntimeError(out.stderr.decode()[:500])
    return json.loads(out.stdout)


def blog_titles(rank, slug, pages):
    titles = []
    for page in range(1, pages + 1):
        url = BLOG + urllib.parse.quote(slug) + '/'
        if page > 1:
            url += 'page/%d/' % page
        text = fetch(url)
        for h in re.findall(r'<h2[^>]*>(.*?)</h2>', text, re.S):
            t = htmlmod.unescape(re.sub(r'<[^>]+>', '', h)).strip()
            if t:
                titles.append(t)
        time.sleep(0.5)
    return titles


def blog_spot_name(title):
    # 例: 【Sランク🤩】道の駅 奥久慈だいご♨️ EAST＆WEST（茨城県久慈郡大子町）車中泊は可能？…
    t = re.sub(r'【[^】]*】', '', title)
    t = re.split(r'（[^）]*[都道府県][^）]*）', t)[0]
    t = re.split(r'車中泊は可能|徹底レビュー|TOP50', t)[0]
    t = re.sub(r'\[[^\]]*\]', '', t)
    t = t.replace('\ufe0f', '')
    t = re.split(r'[、,]', t)[0]
    t = re.sub(r'（[^）]*）', '', t)
    return clean_title(t)


def main():
    # ブログ記事のスポット名
    blog = []  # (rank, name)
    for rank, slug, pages in CATEGORIES:
        titles = blog_titles(rank, slug, pages)
        names = [blog_spot_name(t) for t in titles]
        names = [n for n in names if n and 'TOP' not in n]
        print(rank, 'ランク記事', len(titles), '件、スポット名', len(names), '件')
        blog.extend((rank, n) for n in names)

    # 全国車中泊マップ全地域データ
    entries = []
    for region, url in REGIONS.items():
        for e in load_entries(url):
            e['_region'] = region
            entries.append(e)
    print('地域データ', len(entries), '件')
    onsen_ids = {str(e['id']).lower() for e in load_entries(ONSEN_URL) if e.get('icon') != 'hs-M-sw'}
    shower_ids = {str(e['id']).lower() for e in load_entries(ONSEN_URL) if e.get('icon') == 'hs-M-sw'}

    dataset = json.load(open('public/data/spots.json', encoding='utf-8'))['data']
    existing = dataset['spots']
    existing_ids = {s['spot_id'] for s in existing}

    # 既存の候補ファイルを保持し、新規分だけ追加する
    try:
        prev = json.load(open('scripts/rank-spots-candidates.json', encoding='utf-8'))
        spots, sources, facilities = prev['spots'], prev['spot_sources'], prev['spot_facilities']
    except Exception:
        spots, sources, facilities = [], [], []
    added_ids = {s['spot_id'] for s in spots}
    matched = unmatched = already = 0
    unmatched_names = []
    for rank, name in blog:
        nname = normalize_name(name)
        if not nname:
            continue
        # 名称照合: 完全一致を優先し、次に包含
        cands = []
        for e in entries:
            if not e.get('pos') or not e.get('id'):
                continue
            en = normalize_name(clean_title(e.get('title', '')))
            if not en:
                continue
            if en == nname:
                cands.append((0, e))
            elif en in nname or nname in en:
                cands.append((1, e))
        if not cands:
            unmatched += 1
            unmatched_names.append(name)
            continue
        cands.sort(key=lambda x: x[0])
        e = cands[0][1]
        matched += 1
        ext_id = str(e['id'])
        spot_id = 'fxtec-' + ext_id.lower()
        if spot_id in existing_ids or spot_id in added_ids:
            already += 1
            continue
        lat, lng = float(e['pos'][0]), float(e['pos'][1])
        dup = False
        for ex in existing:
            if haversine_m(lat, lng, ex['latitude'], ex['longitude']) <= 120:
                en = normalize_name(ex['name'])
                if en and (en in nname or nname in en):
                    dup = True
                    break
        if dup:
            already += 1
            continue
        added_ids.add(spot_id)
        category = CATEGORY_MAP.get(e.get('icon', ''), 'OTHER')
        clean_name = clean_title(e.get('title', '')) or name
        facts, price_min, price_max, price_notes, updated, possible, prohibited, recent = \
            extract_facts(e.get('title', ''), e.get('desc', ''))
        fac_types = {f for f, _ in facts}
        if ext_id.lower() in onsen_ids or e.get('icon') in ('hs', 'hsS') or '♨' in (e.get('title') or ''):
            if 'ONSEN' not in fac_types:
                facts.append(('ONSEN', None))
        elif ext_id.lower() in shower_ids and 'SHOWER' not in fac_types:
            facts.append(('SHOWER', None))
        for ftype, h24 in facts:
            facilities.append({
                'facility_id': 'fxtec-facility-' + ext_id.lower() + '-' + ftype.lower(),
                'spot_id': spot_id, 'facility_type': ftype, 'availability': 'YES',
                'available_24h': h24, 'fee': None,
                'source_id': 'fxtec-source-' + ext_id.lower(), 'verified_at': None,
                'notes': 'メモより。' if ftype not in ('ONSEN', 'SHOWER')
                         else '温泉・シャワーがある道の駅一覧より（未確認）。',
            })
        elev = e.get('elev')
        spots.append({
            'spot_id': spot_id, 'name': clean_name, 'name_kana': '', 'category': category,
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
            'phone': '', 'official_url': 'https://syachuhaku.fxtec.info/MAP/' + e['_region'] + '.htm',
            'mapcode': '', 'last_verified_at': None,
            'created_at': NOW, 'updated_at': NOW, 'deleted_at': None,
        })
        sources.append({
            'source_id': 'fxtec-source-' + ext_id.lower(), 'spot_id': spot_id,
            'source_type': 'FXTEC', 'external_id': ext_id,
            'source_url': 'https://syachuhaku.fxtec.info/MAP/' + e['_region'] + '.htm'
                          + '?%.5f,%.5f&pop=1' % (lat, lng),
            'source_name': '全国車中泊マップ（車中泊まとめWiki）',
            'source_rating': None, 'source_updated_at': updated, 'fetched_at': NOW,
            'verified_at': None, 'attributes_json': '',
            'notes': '候補として取り込み（§42）。事実情報のみ。',
        })
        sources.append({
            'source_id': 'fxtec-rank-' + spot_id, 'spot_id': spot_id,
            'source_type': 'FXTEC', 'external_id': 'rank:' + ext_id,
            'source_url': 'https://syachuhaku.fxtec.info/MAP/' + e['_region'] + '.htm'
                          + '?%.5f,%.5f&pop=1' % (lat, lng),
            'source_name': '全国車中泊マップ（車中泊まとめWiki）',
            'source_rating': None, 'source_updated_at': None, 'fetched_at': NOW,
            'verified_at': None,
            'attributes_json': json.dumps({'rank': rank}, ensure_ascii=False),
            'notes': rank + 'ランク（全国車中泊マップの評価）。',
        })
    with open('scripts/rank-spots-candidates.json', 'w', encoding='utf-8') as f:
        json.dump({'spots': spots, 'spot_sources': sources, 'spot_facilities': facilities},
                  f, ensure_ascii=False, indent=1)
    print('照合', matched, '件、新規追加', len(spots), '件、既存と重複', already,
          '件、照合できず', unmatched, '件')
    print('照合できなかったもの:'); [print('-', n) for n in unmatched_names]


if __name__ == '__main__':
    main()
