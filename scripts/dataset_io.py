"""データセット書き込み時の共通処理（設計書 §68）。"""
import json

VERSION_PATH = 'public/data/spots-version.json'


def write_version_file(dataset):
    """版数だけの軽量ファイルをデータセットと揃えて書く。"""
    payload = {
        'app': 'shachuhaku-map-dataset-version',
        'dataset_version': dataset['dataset_version'],
        'generated_at': dataset.get('generated_at'),
    }
    with open(VERSION_PATH, 'w', encoding='utf-8') as f:
        json.dump(payload, f, ensure_ascii=False, separators=(',', ':'))
        f.write('\n')
