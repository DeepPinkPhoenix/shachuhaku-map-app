# 全国車中泊マップでSランクと評価されている既存スポットに、
# 出典行として属性 rank=S を記録する（設計書§41）。外部評価として出典を明記する。
import json, math, re, subprocess, urllib.request
from datetime import datetime, timezone, timedelta

REGIONS = {
    'kantou': 'https://syachuhaku.fxtec.info/MAP/data/kantou-2026.js',
    'hokkaidou': 'https://syachuhaku.fxtec.info/MAP/data/hokkaidou-2026.js',
    'touhoku': 'https://syachuhaku.fxtec.info/MAP/data/touhoku-2026.js',
    'shin-etsu': 'https://syachuhaku.fxtec.info/MAP/data/shin-etsu-2026.js',
    'kansai': 'https://syachuhaku.fxtec.info/MAP/data/kansai-2026.js',
    'tyugokusikoku': 'https://syachuhaku.fxtec.info/MAP/data/tyugokusikoku-2026.js',
    'kyusyu': 'https://syachuhaku.fxtec.info/MAP/data/kyusyu-2026.js',
}
NOW = datetime.now(timezone(timedelta(hours=9))).strftime('%Y-%m-%dT%H:%M:%S+09:00')
EMOJI_RE = re.compile('[\U0001F000-\U0001FAFF☀-➿⬀-⯿]')


def load_entries(url):
    raw = urllib.request.urlopen(url, timeout=60).read().decode('utf-8', errors='ignore')
    js = ("const fs=require('fs');const src=fs.readFileSync(0,'utf8');"
          "const vm=require('vm');const data=vm.runInNewContext(src+'; spots',Object.create(null),{timeout:10000});"
          "console.log(JSON.stringify(data.map(s=>({icon:s.icon,pos:s.pos,title:s.title,id:s.id}))))")
    out = subprocess.run(['node', '-e', js], input=raw.encode(), capture_output=True, timeout=120)
    if out.returncode != 0:
        raise RuntimeError(out.stderr.decode()[:500])
    return json.loads(out.stdout)


def clean_title(title):
    t = re.sub(r'【[^】]*】', '', title)
    t = EMOJI_RE.sub('', t)
    t = re.sub(r'[★☆♪!！?？・/／]+$', '', t.strip())
    return re.sub(r'\s+', ' ', t).strip()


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


def main():
    dataset = json.load(open('public/data/spots.json', encoding='utf-8'))['data']
    spots = dataset['spots']
    by_id = {s['spot_id']: s for s in spots}
    sources = []
    seen_spots = set()
    total_s = matched = 0
    for region, url in REGIONS.items():
        try:
            entries = load_entries(url)
        except Exception as ex:
            print(region, '取得失敗', ex)
            continue
        for e in entries:
            title = e.get('title') or ''
            rank = 'S' if 'Sランク' in title else 'A' if 'Aランク' in title else None
            if rank is None or not e.get('pos') or not e.get('id'):
                continue
            total_s += 1
            spot = by_id.get('fxtec-' + str(e['id']).lower())
            if spot is None:
                lat, lng = float(e['pos'][0]), float(e['pos'][1])
                nname = normalize_name(clean_title(e['title']))
                for ex in spots:
                    if haversine_m(lat, lng, ex['latitude'], ex['longitude']) <= 200:
                        en = normalize_name(ex['name'])
                        if en and (en in nname or nname in en):
                            spot = ex
                            break
            if spot is None or spot['spot_id'] in seen_spots:
                continue
            seen_spots.add(spot['spot_id'])
            matched += 1
            sources.append({
                'source_id': 'fxtec-rank-' + spot['spot_id'],
                'spot_id': spot['spot_id'], 'source_type': 'FXTEC',
                'external_id': 'rank:' + str(e['id']),
                'source_url': 'https://syachuhaku.fxtec.info/MAP/' + region + '.htm'
                              + '?%.5f,%.5f&pop=1' % (float(e['pos'][0]), float(e['pos'][1])),
                'source_name': '全国車中泊マップ（車中泊まとめWiki）',
                'source_rating': None, 'source_updated_at': None,
                'fetched_at': NOW, 'verified_at': None,
                'attributes_json': json.dumps({'rank': rank}, ensure_ascii=False),
                'notes': rank + 'ランク（全国車中泊マップの評価）。',
            })
    with open('scripts/rank-candidates.json', 'w', encoding='utf-8') as f:
        json.dump({'spots': [], 'spot_sources': sources, 'spot_facilities': []},
                  f, ensure_ascii=False, indent=1)
    print('S/Aランク', total_s, '件、既存スポットと一致', matched, '件')


if __name__ == '__main__':
    main()
