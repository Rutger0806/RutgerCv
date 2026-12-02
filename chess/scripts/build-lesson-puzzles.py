# Bouwt public/data/lesson-puzzles.json uit de open Lichess-puzzeldatabase (CC0).
# Gebruik: python3 -I scripts/build-lesson-puzzles.py <puzzles.csv>
import csv, json, random, sys
src = sys.argv[1]
random.seed(7)
# les-id -> (thema's, ratingbereik)
LESSONS = {
 'vorken': (['fork'], 1100, 1500), 'pennen': (['pin'], 1100, 1500), 'spiesen': (['skewer'], 1100, 1500),
 'ontdekt': (['discoveredAttack', 'doubleCheck'], 1100, 1500), 'weglokken': (['deflection', 'attraction'], 1150, 1550),
 'verdediger': (['capturingDefender', 'clearance'], 1150, 1550), 'gevangen': (['trappedPiece'], 1100, 1500),
 'loshangend': (['hangingPiece'], 1050, 1450), 'tussenzet': (['intermezzo'], 1150, 1550), 'offers': (['sacrifice'], 1200, 1600),
 'mat1': (['mateIn1'], 1050, 1350), 'mat2': (['mateIn2'], 1100, 1500), 'achterste-rij': (['backRankMate'], 1100, 1500),
 'mat3': (['mateIn3'], 1200, 1600), 'koningsaanval': (['kingsideAttack', 'exposedKing'], 1150, 1550), 'gesmoord': (['smotheredMate'], 1000, 1650),
 'routine': (['defensiveMove'], 1100, 1500),
 'pionneneindspel': (['pawnEndgame'], 1100, 1550), 'torens': (['rookEndgame'], 1100, 1550), 'promotie': (['promotion', 'advancedPawn'], 1100, 1500),
 'lopers-paarden': (['bishopEndgame', 'knightEndgame'], 1100, 1550),
 'omzetten': (['advantage'], 1150, 1500), 'stille-zetten': (['quietMove'], 1150, 1550), 'zugzwang': (['zugzwang'], 1100, 1600),
}
EX = (800, 1050)  # voorbeeldpuzzel: makkelijker
pools = {k: [] for k in LESSONS}
exs = {k: [] for k in LESSONS}
with open(src, newline='') as f:
    for row in csv.DictReader(f):
        try:
            rt = int(row['Rating']); pop = int(row['Popularity']); nb = int(row['NbPlays']); rd = int(row['RatingDeviation'])
        except Exception:
            continue
        if pop < 88 or nb < 300 or rd > 100: continue
        mv = row['Moves'].split()
        if len(mv) > 8 or len(mv) < 2: continue
        th = set(row['Themes'].split())
        for k, (ts, lo, hi) in LESSONS.items():
            if th & set(ts):
                if lo <= rt <= hi: pools[k].append((rt, row['PuzzleId'], row['FEN'], row['Moves']))
                elif EX[0] <= rt <= EX[1] and len(mv) <= 4: exs[k].append((rt, row['PuzzleId'], row['FEN'], row['Moves']))
used = set(); out = {}
for k in LESSONS:
    pool = [p for p in pools[k] if p[1] not in used]
    random.shuffle(pool)
    pool = sorted(pool[:600], key=lambda p: p[0])
    step = max(1, len(pool) // 24)
    pick = pool[::step][:24]
    ex = [p for p in exs[k] if p[1] not in used]
    random.shuffle(ex)
    ex = ex[:1]
    for p in pick + ex: used.add(p[1])
    out[k] = {'ex': [[p[1], p[2], p[3], p[0]] for p in ex], 'pz': [[p[1], p[2], p[3], p[0]] for p in pick]}
    print(f"{k:16} oefeningen {len(pick):3} voorbeeld {len(ex)}  rating {pick[0][0] if pick else '-'}-{pick[-1][0] if pick else '-'}")
import os
os.makedirs('public/data', exist_ok=True)
json.dump(out, open('public/data/lesson-puzzles.json', 'w'), separators=(',', ':'))
print('bytes', os.path.getsize('public/data/lesson-puzzles.json'))
