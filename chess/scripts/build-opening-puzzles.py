# Bouwt public/data/opening-puzzles.json: echte openingspuzzels (de tegenstander speelt een foute zet,
# jij straft het) uit de open Lichess-puzzeldatabase (CC0), gegroepeerd per opening.
# Gebruik: python3 -I scripts/build-opening-puzzles.py <puzzles.csv>
import csv, json, random, sys, os, re
random.seed(11)
src = sys.argv[1]
PER = 40
fams = {}
with open(src, newline='') as f:
    for row in csv.DictReader(f):
        ot = (row.get('OpeningTags') or '').split()
        th = (row.get('Themes') or '').split()
        if not ot or 'opening' not in th: continue
        try:
            rt = int(row['Rating']); pop = int(row['Popularity']); nb = int(row['NbPlays']); rd = int(row['RatingDeviation'])
        except Exception:
            continue
        mv = row['Moves'].split()
        if not (900 <= rt <= 1700) or pop < 85 or nb < 200 or rd > 110 or not (2 <= len(mv) <= 6): continue
        if not ({'advantage', 'crushing', 'mate', 'mateIn1', 'mateIn2', 'mateIn3', 'equality'} & set(th)): continue
        fams.setdefault(ot[0], []).append([row['PuzzleId'], row['FEN'], row['Moves'], rt, ot[1] if len(ot) > 1 else ''])
out = {}
for fam, rows in fams.items():
    if len(rows) < 12: continue
    random.shuffle(rows)
    # spreid over rating en over varianten
    rows = sorted(rows[:400], key=lambda r: r[3])
    step = max(1, len(rows) // PER)
    out[fam] = rows[::step][:PER]
os.makedirs('public/data', exist_ok=True)
json.dump(out, open('public/data/opening-puzzles.json', 'w'), separators=(',', ':'))
print(len(out), 'openingen,', sum(len(v) for v in out.values()), 'puzzels,', os.path.getsize('public/data/opening-puzzles.json') // 1024, 'KB')
