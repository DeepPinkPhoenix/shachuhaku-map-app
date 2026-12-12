#!/usr/bin/env python3
"""スポット名称の機械的クリーニング（設計書§52）。

- [標高○○m] 接頭辞を除去し、値を elevation_m へ移す
- HTMLタグと、その中身の注意書きを名称から外して営業状況欄へ移す
- ※注記を営業状況欄へ移す
- 絵文字・異体字セレクタ、ランク表記を除去する（ランク注記は営業状況欄へ）
- 元の名称は出典レコードのメモに「旧名称」として残す
冪等。再生成時は gen-dataset.ts が同じ処理を行う。
"""
import json
from dataset_io import write_version_file
import re
import sys
from datetime import datetime, timezone, timedelta

PATH = 'public/data/spots.json'
JST = timezone(timedelta(hours=9))

ELEV_RE = re.compile(r'\[標高(-?\d+)[mｍ]\]\s*')
# HTMLタグで囲まれた注意書き（前後の括弧ごと）
HTML_NOTE_RE = re.compile(r'[（(]?\s*(?:<[^>]+>)+\s*([^<]*?)\s*(?:</[^>]+>)+\s*[）)]?')
TAG_RE = re.compile(r'<[^>]+>')
# ※注記: （※...）形式と、末尾の ※... 形式
PAREN_NOTE_RE = re.compile(r'[（(](※[^）)]*)[）)]')
TAIL_NOTE_RE = re.compile(r'\s*(※.+)$')
RANK_RE = re.compile(r'[（(]([SA]ランク[^）)]*(?:[（(][^）)]*[）)])?[^）)]*)[）)]')
EMOJI_RE = re.compile(r'[️♨☆★♡\U0001F000-\U0001FAFF\U000E0100-\U000E01EF☀-➿]')


def clean_name(name):
    """(新しい名称, 営業状況へ移す注記リスト, 標高 or None) を返す。"""
    notes = []
    elev = None
    m = ELEV_RE.search(name)
    if m:
        elev = int(m.group(1))
        name = ELEV_RE.sub('', name)
    # 括弧の中にHTMLタグがある注記を先に平らにする（（※<font>携帯通信不可</font>）等）
    name = re.sub(r'（※(?:<[^>]+>)+([^<]+)(?:</[^>]+>)+）', r'（※\1）', name)
    name = re.sub(r'（(?:<[^>]+>)+([^<]+)(?:</[^>]+>)+）', r'（\1）', name)
    # ランク表記（括弧が入れ子の場合を含む）
    name = re.sub(r'^（([SA]ランクは[^）]*（[^）]*）[^）]*)）', lambda m: notes.append(m.group(1)) or '', name)
    m = RANK_RE.search(name)
    if m:
        notes.append(m.group(1))
        name = RANK_RE.sub('', name)
    # HTML注意書き
    def html_sub(m):
        text = m.group(1).strip().strip('（）()').lstrip('※').strip()
        if text:
            notes.append(text)
        return ''
    name = HTML_NOTE_RE.sub(html_sub, name)
    name = TAG_RE.sub('', name)
    # ※注記（括弧形式）
    def paren_sub(m):
        notes.append(m.group(1).lstrip('※').strip())
        return ''
    name = PAREN_NOTE_RE.sub(paren_sub, name)
    # ※注記（末尾形式）
    m = TAIL_NOTE_RE.search(name)
    if m:
        notes.append(m.group(1).lstrip('※').strip())
        name = TAIL_NOTE_RE.sub('', name)
    # 絵文字・異体字セレクタ
    name = EMOJI_RE.sub('', name)
    # 空になった括弧と余分な空白を掃除
    name = re.sub(r'[（(]\s*[）)]', '', name)
    name = re.sub(r'（※?$', '', name)
    name = re.sub(r'\s+', ' ', name).strip()
    name = name.strip('・･')
    notes = [n for n in notes if n]
    return name, notes, elev


def apply_cleaning(data, now):
    stats = {'renamed': 0, 'elev': 0, 'notes': 0}
    sources_by_spot = {}
    for s in data['spot_sources']:
        sources_by_spot.setdefault(s['spot_id'], []).append(s)
    for spot in data['spots']:
        new_name, notes, elev = clean_name(spot['name'])
        if elev is not None and spot['elevation_m'] != elev:
            spot['elevation_m'] = elev
            stats['elev'] += 1
        if new_name == spot['name'] and not notes:
            continue
        if not new_name:
            print(f"skip (empty after clean): {spot['spot_id']} {spot['name']}", file=sys.stderr)
            continue
        old_name = spot['name']
        spot['name'] = new_name
        spot['updated_at'] = now
        stats['renamed'] += 1
        if notes:
            stats['notes'] += len(notes)
            addition = '。'.join(notes)
            biz = spot['business_status']
            if addition not in biz:
                spot['business_status'] = f'{biz} {addition}。'.strip() if biz else f'{addition}。'
        # 元名称を出典メモに残す
        for src in sources_by_spot.get(spot['spot_id'], [])[:1]:
            marker = f'旧名称: {old_name}'
            if marker not in src['notes']:
                src['notes'] = f"{src['notes']} {marker}".strip() if src['notes'] else marker
    return stats


def main():
    with open(PATH) as f:
        dataset = json.load(f)
    now = datetime.now(JST).isoformat(timespec='seconds')
    stats = apply_cleaning(dataset['data'], now)
    if stats['renamed'] or stats['elev']:
        today = datetime.now(JST).strftime('%Y%m%d')
        ver = dataset['dataset_version']
        seq = int(ver.split('-')[1]) + 1 if ver.startswith(today + '-') else 1
        dataset['dataset_version'] = f'{today}-{seq:02d}'
        dataset['generated_at'] = now
    with open(PATH, 'w') as f:
        json.dump(dataset, f, ensure_ascii=False, separators=(',', ':'))  # §63 コンパクト出力
        write_version_file(dataset)  # §68 版数の軽量ファイル
        f.write('\n')
    print(f"renamed={stats['renamed']} elev_updated={stats['elev']} notes_moved={stats['notes']} version={dataset['dataset_version']}")


if __name__ == '__main__':
    main()
