#!/usr/bin/env python3
"""official_url の是正（設計書 §66）を現在のデータセットへ適用する。

再生成時は scripts/gen-dataset.ts が同じ判定を適用する。冪等。
- 情報源サイトの地域ページが official_url に入っている場合は、
  出典レコードのスポット個別URLへ差し替える（表示は「情報源ページ」§53）。
- 日本RV協会認定の出典が認定施設一覧ページの場合は、その旨を出典メモに明記する。
"""
import json
from dataset_io import write_version_file
import re
from datetime import datetime, timezone, timedelta
from urllib.parse import urlparse

PATH = 'public/data/spots.json'
JST = timezone(timedelta(hours=9))
JRVA_LIST_URL = 'https://www.kurumatabi.com/rvpark/list.html'
JRVA_LIST_NOTE = 'リンク先は認定施設一覧ページ（個別の施設ページではない）。'


def bump(dataset, now):
    m = re.match(r'^(\d{8})-(\d+)$', dataset['dataset_version'])
    today = now.strftime('%Y%m%d')
    seq = int(m.group(2)) + 1 if m and m.group(1) == today else 1
    dataset['dataset_version'] = f'{today}-{seq:02d}'
    dataset['generated_at'] = now.isoformat(timespec='seconds')


def main():
    dataset = json.load(open(PATH, encoding='utf-8'))
    data = dataset['data']
    now = datetime.now(JST)
    now_iso = now.isoformat(timespec='seconds')
    sources_by_spot = {}
    for src in data['spot_sources']:
        sources_by_spot.setdefault(src['spot_id'], []).append(src)
    changed = {'official_url': 0, 'jrva_note': 0}
    for spot in data['spots']:
        if spot.get('deleted_at'):
            continue
        url = spot.get('official_url') or ''
        host = urlparse(url).netloc
        if host.endswith('fxtec.info') and '?' not in url:
            individual = next(
                (s['source_url'] for s in sources_by_spot.get(spot['spot_id'], [])
                 if s['source_type'] == 'FXTEC' and '?' in s['source_url']),
                None,
            )
            if individual:
                spot['official_url'] = individual
                spot['updated_at'] = now_iso
                changed['official_url'] += 1
    for src in data['spot_sources']:
        if src['source_url'] == JRVA_LIST_URL and JRVA_LIST_NOTE not in src['notes']:
            src['notes'] = f"{src['notes']} {JRVA_LIST_NOTE}" if src['notes'] else JRVA_LIST_NOTE
            changed['jrva_note'] += 1
    if any(changed.values()):
        bump(dataset, now)
        with open(PATH, 'w', encoding='utf-8') as f:
            json.dump(dataset, f, ensure_ascii=False, separators=(',', ':'))  # §63 コンパクト出力
            write_version_file(dataset)  # §68 版数の軽量ファイル
            f.write('\n')
    print(changed, 'version', dataset['dataset_version'])


if __name__ == '__main__':
    main()
