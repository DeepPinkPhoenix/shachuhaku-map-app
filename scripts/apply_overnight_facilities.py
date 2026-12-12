#!/usr/bin/env python3
"""車中泊可否（設計書 §57）と設備記録（§58）の拡充を現在のデータセットへ適用する。

使い方: python3 scripts/apply_overnight_facilities.py overnight|facilities
再生成時は scripts/gen-dataset.ts が同じ判定を適用する。冪等。
"""
import json
from dataset_io import write_version_file
import re
import sys
from datetime import datetime, timezone, timedelta

PATH = 'public/data/spots.json'
VERIFIED_PATH = 'scripts/jrva-verified.json'
JST = timezone(timedelta(hours=9))
VERIFIED_AT = '2026-12-12'
# 認定条件が緩和される種別（トイレのみ記録する）
RELAXED = ('smart', 'ライト', 'コンビニ', 'くるま旅パーク', 'yypark', '湯YOU')


def bump(dataset, now):
    m = re.match(r'^(\d{8})-(\d+)$', dataset['dataset_version'])
    today = now.strftime('%Y%m%d')
    seq = int(m.group(2)) + 1 if m and m.group(1) == today else 1
    dataset['dataset_version'] = f'{today}-{seq:02d}'
    dataset['generated_at'] = now.isoformat(timespec='seconds')


def main():
    mode = sys.argv[1] if len(sys.argv) > 1 else ''
    if mode not in ('overnight', 'facilities'):
        raise SystemExit('使い方: apply_overnight_facilities.py overnight|facilities')
    dataset = json.load(open(PATH, encoding='utf-8'))
    data = dataset['data']
    now = datetime.now(JST)
    now_iso = now.isoformat(timespec='seconds')
    jrva = {f['spot_id']: f for f in data['spot_facilities']
            if f['facility_type'] == 'JRVA' and f['availability'] == 'YES'}
    changed = {}

    if mode == 'overnight':
        for spot in data['spots']:
            if spot.get('deleted_at') or spot['overnight_status'] != 'UNKNOWN':
                continue
            new = None
            if spot['spot_id'] in jrva:
                new = 'CONDITIONAL'
            elif spot['category'] == 'SA':
                new = 'REST_ONLY'
                note = '高速道路の休憩施設。宿泊目的の利用は認められていない。'
                if note not in (spot.get('business_status') or ''):
                    spot['business_status'] = (
                        f"{spot['business_status']} {note}" if spot.get('business_status') else note)
            elif spot['category'] == 'NET_CAFE':
                new = 'REST_ONLY'
                note = '店内滞在（車中泊ではない）。'
                if note not in (spot.get('business_status') or ''):
                    spot['business_status'] = (
                        f"{spot['business_status']} {note}" if spot.get('business_status') else note)
            if new:
                spot['overnight_status'] = new
                spot['overnight_status_source'] = 'OFFICIAL'
                spot['overnight_verified_at'] = VERIFIED_AT
                spot['updated_at'] = now_iso
                key = f"{spot['category']}->{new}"
                changed[key] = changed.get(key, 0) + 1
    else:
        verified = {r['spot_id']: r for r in json.load(open(VERIFIED_PATH, encoding='utf-8'))}
        existing = {(f['spot_id'], f['facility_type']) for f in data['spot_facilities']}
        for spot in data['spots']:
            if spot.get('deleted_at'):
                continue
            types = []
            source_id = None
            note = ''
            if spot['spot_id'] in jrva:
                row = verified.get(spot['spot_id'], {})
                text = f"{row.get('facility_name', '')} {spot['name']} {row.get('source_url', '')}"
                if any(k in text for k in RELAXED):
                    types = ['TOILET']
                    note = f'日本RV協会認定施設（種別により認定条件が緩和されるためトイレのみ記録、確認日{VERIFIED_AT}）'
                else:
                    types = ['TOILET', 'POWER', 'GARBAGE']
                    note = f'日本RV協会RVパーク認定条件による（確認日{VERIFIED_AT}）'
                source_id = jrva[spot['spot_id']].get('source_id')
            elif spot['category'] == 'SA':
                types = ['TOILET']
                note = f'高速道路SA・PAの休憩施設（確認日{VERIFIED_AT}）'
            for t in types:
                if (spot['spot_id'], t) in existing:
                    continue
                data['spot_facilities'].append({
                    'facility_id': f"fac-{t.lower()}-{spot['spot_id']}",
                    'spot_id': spot['spot_id'],
                    'facility_type': t,
                    'availability': 'YES',
                    'available_24h': True if t == 'TOILET' and spot['spot_id'] in jrva else None,
                    'fee': None,
                    'source_id': source_id,
                    'verified_at': VERIFIED_AT,
                    'notes': note,
                })
                existing.add((spot['spot_id'], t))
                key = f"{spot['category']}:{t}"
                changed[key] = changed.get(key, 0) + 1

    if changed:
        bump(dataset, now)
        json.dump(dataset, open(PATH, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))  # §63 コンパクト出力
        write_version_file(dataset)  # §68 版数の軽量ファイル
        with open(PATH, 'a', encoding='utf-8') as f:
            f.write('\n')
    print(mode, changed, 'version', dataset['dataset_version'])


if __name__ == '__main__':
    main()
