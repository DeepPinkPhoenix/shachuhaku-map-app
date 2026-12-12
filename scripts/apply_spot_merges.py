#!/usr/bin/env python3
"""重複スポット統合を public/data/spots.json に適用する（設計書§51）。

対応表 scripts/spot-merges.json の from を論理削除し、設備・出典を to へマージする。
空欄の項目は from 側の値で補う。冪等（適用済みなら何もしない）。
データセット再生成（npm run dataset）時も gen-dataset.ts が同じ対応表を適用する。
"""
import json
from dataset_io import write_version_file
import sys
from datetime import datetime, timezone, timedelta

PATH = 'public/data/spots.json'
MERGES_PATH = 'scripts/spot-merges.json'
JST = timezone(timedelta(hours=9))

FILL_FIELDS = [
    'name_kana', 'prefecture', 'city', 'address', 'elevation_m', 'price_min', 'price_max',
    'price_notes', 'parking_capacity', 'check_in', 'check_out', 'phone', 'official_url',
    'mapcode', 'last_verified_at',
]


def is_empty(v):
    return v is None or v == ''


def apply_merges(data, merges, now):
    spots = {s['spot_id']: s for s in data['spots']}
    applied = []
    for m in merges:
        frm, to = spots.get(m['from_spot_id']), spots.get(m['to_spot_id'])
        if frm is None or to is None:
            print(f"skip (missing): {m['from_spot_id']} -> {m['to_spot_id']}", file=sys.stderr)
            continue
        if frm['deleted_at'] is not None:
            continue  # 適用済み
        # 空欄補完
        for f in FILL_FIELDS:
            # SA・PAは休憩施設のため、統合相手の料金（0円等）を車中泊料金として補わない（§65・§67）
            if to['category'] == 'SA' and f in ('price_min', 'price_max'):
                continue
            if is_empty(to.get(f)) and not is_empty(frm.get(f)):
                to[f] = frm[f]
        if to['category'] == 'OTHER' and frm['category'] != 'OTHER':
            to['category'] = frm['category']
        if to['overnight_status'] == 'UNKNOWN' and frm['overnight_status'] != 'UNKNOWN':
            to['overnight_status'] = frm['overnight_status']
            to['overnight_status_source'] = frm['overnight_status_source']
            to['overnight_verified_at'] = frm['overnight_verified_at']
        if (not to['business_status'] or to['business_status'].startswith('住所未登録')) \
                and frm['business_status'] and not frm['business_status'].startswith('住所未登録'):
            to['business_status'] = frm['business_status']
        to['reservation_required'] = to['reservation_required'] or frm['reservation_required']
        to['updated_at'] = now
        # 出典を移す（同一の出典は重複させない）
        existing_ext = {(s['source_type'], s['external_id']) for s in data['spot_sources'] if s['spot_id'] == to['spot_id']}
        for s in data['spot_sources']:
            if s['spot_id'] != frm['spot_id']:
                continue
            if (s['source_type'], s['external_id']) in existing_ext:
                s['spot_id'] = frm['spot_id']  # 重複出典は消える側に残す
            else:
                s['spot_id'] = to['spot_id']
                existing_ext.add((s['source_type'], s['external_id']))
        # 設備を移す（同じ設備種別は残る側を優先し、不明なら消える側の値で補う）
        to_fac = {f['facility_type']: f for f in data['spot_facilities'] if f['spot_id'] == to['spot_id']}
        keep_fac = []
        for f in data['spot_facilities']:
            if f['spot_id'] != frm['spot_id']:
                keep_fac.append(f)
                continue
            cur = to_fac.get(f['facility_type'])
            if cur is None:
                f['spot_id'] = to['spot_id']
                to_fac[f['facility_type']] = f
                keep_fac.append(f)
            elif cur['availability'] == 'UNKNOWN' and f['availability'] != 'UNKNOWN':
                cur['availability'] = f['availability']
                cur['available_24h'] = f['available_24h']
                cur['fee'] = f['fee']
                cur['source_id'] = f['source_id']
                cur['verified_at'] = f['verified_at']
                if f['notes']:
                    cur['notes'] = f['notes']
                # 重複設備行は落とす
            # それ以外は残る側を優先して落とす
        data['spot_facilities'] = keep_fac
        frm['deleted_at'] = now
        frm['updated_at'] = now
        applied.append(m)
    return applied


def main():
    with open(PATH) as f:
        dataset = json.load(f)
    with open(MERGES_PATH) as f:
        merges = json.load(f)['merges']
    now = datetime.now(JST).isoformat(timespec='seconds')
    applied = apply_merges(dataset['data'], merges, now)
    dataset['spot_merges'] = [
        {'from_spot_id': m['from_spot_id'], 'to_spot_id': m['to_spot_id']} for m in merges
    ]
    if applied:
        today = datetime.now(JST).strftime('%Y%m%d')
        ver = dataset['dataset_version']
        seq = int(ver.split('-')[1]) + 1 if ver.startswith(today + '-') else 1
        dataset['dataset_version'] = f'{today}-{seq:02d}'
        dataset['generated_at'] = now
    with open(PATH, 'w') as f:
        json.dump(dataset, f, ensure_ascii=False, separators=(',', ':'))  # §63 コンパクト出力
        write_version_file(dataset)  # §68 版数の軽量ファイル
        f.write('\n')
    visible = sum(1 for s in dataset['data']['spots'] if not s['deleted_at'])
    print(f"applied={len(applied)} version={dataset['dataset_version']} spots={len(dataset['data']['spots'])} visible={visible}")


if __name__ == '__main__':
    main()
