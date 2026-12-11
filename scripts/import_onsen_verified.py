# 公式情報で個別確認した入浴可否（scripts/onsen-verified.json、設計書§50）から、
# YES のスポットに温泉（ONSEN）設備と出典（OFFICIAL）を記録する候補ファイルを生成する。
# 基準: 入浴施設がスポット自体・同一施設内・併設（敷地内または隣接で一体運営）。
# 近隣の別施設・足湯のみ・休館中は NO として記録しない。事実情報のみ。
import json

VERIFIED_AT = '2026-12-12'


def main():
    results = json.load(open('scripts/onsen-verified.json', encoding='utf-8'))
    sources = []
    facilities = []
    for r in results:
        if r['verdict'] != 'YES':
            continue
        source_id = 'onsen-verified-source-' + r['spot_id']
        sources.append({
            'source_id': source_id,
            'spot_id': r['spot_id'],
            'source_type': 'OFFICIAL',
            'external_id': 'onsen-verified:' + r['spot_id'],
            'source_url': r['source_url'],
            'source_name': r['facility_name'],
            'source_rating': None,
            'source_updated_at': None,
            'fetched_at': VERIFIED_AT + 'T00:00:00+09:00',
            'verified_at': VERIFIED_AT,
            'attributes_json': '',
            'notes': '入浴施設の併設を公式情報で確認。' + (r.get('note') or ''),
        })
        facilities.append({
            'facility_id': 'onsen-verified-facility-' + r['spot_id'],
            'spot_id': r['spot_id'],
            'facility_type': 'ONSEN',
            'availability': 'YES',
            'available_24h': None,
            'fee': None,
            'source_id': source_id,
            'verified_at': VERIFIED_AT,
            'notes': '入浴施設「' + r['facility_name'] + '」を公式情報で確認（' + VERIFIED_AT + '）。',
        })
    with open('scripts/onsen-verified-candidates.json', 'w', encoding='utf-8') as f:
        json.dump({'spots': [], 'spot_sources': sources, 'spot_facilities': facilities},
                  f, ensure_ascii=False, indent=1)
    print('確認', len(results), '件、温泉として記録', len(facilities), '件')


if __name__ == '__main__':
    main()
