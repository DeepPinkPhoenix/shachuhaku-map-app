#!/usr/bin/env python3
"""車中泊可否の誤表示方向の是正（設計書 §65）を現在のデータセットへ適用する。

再生成時は scripts/gen-dataset.ts が同じ判定を適用する。冪等。
- SA・PAの「条件付き可」（現地実績メモ由来）を「休憩・仮眠のみ」に統一する。
- 道の駅本体の併設RVパーク認定由来「条件付き可」に、区画のみである旨を明記する。
- 認定施設で禁止メモと矛盾するものに、区画のみである旨を明記する。
"""
import json
from dataset_io import write_version_file
import re
from datetime import datetime, timezone, timedelta

PATH = 'public/data/spots.json'
JST = timezone(timedelta(hours=9))
VERIFIED_AT = '2026-12-12'
SA_NOTE = '高速道路の休憩施設。宿泊目的の利用は認められていない。'
PROHIBITION = 'メモに車中泊禁止・不可の記述あり'


def bump(dataset, now):
    m = re.match(r'^(\d{8})-(\d+)$', dataset['dataset_version'])
    today = now.strftime('%Y%m%d')
    seq = int(m.group(2)) + 1 if m and m.group(1) == today else 1
    dataset['dataset_version'] = f'{today}-{seq:02d}'
    dataset['generated_at'] = now.isoformat(timespec='seconds')


def append_note(spot, note):
    if note in spot['business_status']:
        return False
    spot['business_status'] = f"{spot['business_status']} {note}" if spot['business_status'] else note
    return True


def main():
    dataset = json.load(open(PATH, encoding='utf-8'))
    data = dataset['data']
    now = datetime.now(JST)
    now_iso = now.isoformat(timespec='seconds')
    jrva = {f['spot_id']: f for f in data['spot_facilities']
            if f['facility_type'] == 'JRVA' and f['availability'] == 'YES'}
    changed = {'sa_rest_only': 0, 'roadside_note': 0, 'prohibition_note': 0}
    for spot in data['spots']:
        if spot.get('deleted_at'):
            continue
        if spot['category'] == 'SA' and spot['overnight_status'] == 'CONDITIONAL':
            spot['overnight_status'] = 'REST_ONLY'
            spot['overnight_status_source'] = 'OFFICIAL'
            spot['overnight_verified_at'] = VERIFIED_AT
            spot['business_status'] = SA_NOTE
            spot['updated_at'] = now_iso
            changed['sa_rest_only'] += 1
            continue
        fac = jrva.get(spot['spot_id'])
        if not fac or spot['overnight_status'] != 'CONDITIONAL':
            continue
        facility_name = fac.get('notes') or '併設RVパーク'
        if spot['category'] == 'ROADSIDE_STATION':
            note = f'車中泊は併設RVパーク区画（{facility_name}）のみ。一般駐車場での車中泊可否は未確認。'
            if append_note(spot, note):
                spot['updated_at'] = now_iso
                changed['roadside_note'] += 1
        elif PROHIBITION in spot['business_status']:
            note = f'車中泊はRVパーク区画（{facility_name}）のみ。一般駐車場は車中泊禁止のメモあり。'
            if append_note(spot, note):
                spot['updated_at'] = now_iso
                changed['prohibition_note'] += 1
    if any(changed.values()):
        bump(dataset, now)
        with open(PATH, 'w', encoding='utf-8') as f:
            json.dump(dataset, f, ensure_ascii=False, separators=(',', ':'))  # §63 コンパクト出力
            write_version_file(dataset)  # §68 版数の軽量ファイル
            f.write('\n')
    print(changed, 'version', dataset['dataset_version'])


if __name__ == '__main__':
    main()
