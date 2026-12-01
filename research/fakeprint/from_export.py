"""Turn the investigator's training export into a .npz that train.py reads.

The service's `node src/cli.mjs export-training` prints one JSON object per line: an audio-model
run (source 'preview', a Deezer preview) or a development-copy recording (source 'player'), each
with the artist's verdict from the other checks. AI verdicts become label 'ai', made-by-people
verdicts label 'human'; the export already leaves out unsure verdicts and the model's own calls.

Usage: .venv/bin/python from_export.py training.jsonl out.npz [--source preview|player]
Then:  .venv/bin/python train.py data/ai-full.npz data/human-full.npz out.npz [--save candidate.json]
A candidate model replaces model.json only when its sweep flags no more people than the current
one at the threshold in use, and after the owner has seen the numbers.
"""
import argparse
import json
import sys

import numpy as np


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('export'); ap.add_argument('out'); ap.add_argument('--source', choices=['preview', 'player'])
    a = ap.parse_args()
    names, labels, prints = [], [], []
    skipped = 0
    with open(a.export) as f:
        for line in f:
            line = line.strip()
            if not line:
                continue
            r = json.loads(line)
            if a.source and r.get('source') != a.source:
                continue
            p = r.get('print')
            if r.get('verdict') not in ('ai', 'human') or not isinstance(p, list) or len(p) != 510:
                skipped += 1
                continue
            names.append(r['name']); labels.append('ai' if r['verdict'] == 'ai' else 'human'); prints.append(p)
    if not prints:
        sys.exit('no usable rows')
    np.savez(a.out, names=np.array(names, dtype=object), labels=np.array(labels, dtype=object), prints=np.array(prints, dtype=np.float32))
    ai = labels.count('ai')
    print(f'wrote {a.out}: {len(prints)} prints ({ai} ai, {len(prints) - ai} human) from {len(set(names))} artists; skipped {skipped}')


if __name__ == '__main__':
    main()
