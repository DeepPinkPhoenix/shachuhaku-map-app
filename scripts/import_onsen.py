# 全国車中泊マップ「温泉・お風呂・シャワーがある道の駅」一覧から、
# 既存スポットに温泉（ONSEN）／シャワー（SHOWER）の有無を記録する（設計書§40）。
# 事実情報のみ。ランク・点数・文章は取り込まない。アプリに無いスポットは追加しない。
import json, math, re, subprocess, urllib.request
from datetime import datetime, timezone, timedelta

URL = 'https://syachuhaku.fxtec.info/MAP/data/z-hasei-onsenaru-mitinoeki-2026.js'
TODAY = datetime.now(timezone(timedelta(hours=9))).strftime('%Y-%m-%d')
EMOJI_RE = re.compile('[\U0001F000-\U0001FAFF☀-➿⬀-⯿]')


def load_entries():
    raw = urllib.request.urlopen(URL, timeout=60).read().decode('utf-8', errors='ignore')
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
    entries = load_entries()
    dataset = json.load(open('public/data/spots.json', encoding='utf-8'))['data']
    spots = dataset['spots']
    by_id = {s['spot_id']: s for s in spots}
    have = {(f['spot_id'], f['facility_type']) for f in dataset['spot_facilities']
            if f['availability'] == 'YES'}
    facilities = []
    matched = unmatched = already = 0
    for e in entries:
        if not e.get('pos') or not e.get('id'):
            continue
        ftype = 'SHOWER' if e.get('icon') == 'hs-M-sw' else 'ONSEN'
        spot = by_id.get('fxtec-' + str(e['id']).lower())
        if spot is None:
            lat, lng = float(e['pos'][0]), float(e['pos'][1])
            nname = normalize_name(clean_title(e.get('title', '')))
            for ex in spots:
                if haversine_m(lat, lng, ex['latitude'], ex['longitude']) <= 200:
                    en = normalize_name(ex['name'])
                    if en and (en in nname or nname in en):
                        spot = ex
                        break
        if spot is None:
            unmatched += 1
            continue
        matched += 1
        if (spot['spot_id'], ftype) in have:
            already += 1
            continue
        have.add((spot['spot_id'], ftype))
        facilities.append({
            'facility_id': 'onsen-facility-' + spot['spot_id'] + '-' + ftype.lower(),
            'spot_id': spot['spot_id'], 'facility_type': ftype, 'availability': 'YES',
            'available_24h': None, 'fee': None, 'source_id': None, 'verified_at': None,
            'notes': '温泉・シャワーがある道の駅一覧より（未確認）。' if ftype == 'ONSEN'
                     else 'シャワーがある道の駅一覧より（未確認）。',
        })
    with open('scripts/onsen-candidates.json', 'w', encoding='utf-8') as f:
        json.dump({'spots': [], 'spot_sources': [], 'spot_facilities': facilities},
                  f, ensure_ascii=False, indent=1)
    print('一覧', len(entries), '件、既存スポットと一致', matched,
          '件（うち記録済み', already, '）、未収録', unmatched, '、追加記録', len(facilities), '件')


if __name__ == '__main__':
    main()
