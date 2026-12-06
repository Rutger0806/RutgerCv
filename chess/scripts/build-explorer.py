# Bouwt public/data/explorer.json: een eigen openingsverkenner uit echte partijen (open Lichess-database, CC0).
# Per zettenreeks: aantal partijen, winst wit, remise. Zo zie je ook voor zijlijnen zonder naam wat er echt gespeeld wordt.
# Gebruik: python3 -I scripts/build-explorer.py <deel-van-lichess_db_standard_rated_*.pgn.zst> [min_elo]
import io, json, re, sys, os, zstandard

src = sys.argv[1]
MIN_ELO = int(sys.argv[2]) if len(sys.argv) > 2 else 1400
DEPTH = 14
tag = re.compile(r'^\[(\w+) "(.*)"\]')
cmt = re.compile(r'\{[^}]*\}')
skip = re.compile(r'^(\d+\.+|1-0|0-1|1/2-1/2|\*|\$\d+)$')

counts = {}
games = used = 0

def add(moves, res):
    global used
    used += 1
    for d in range(1, min(DEPTH, len(moves)) + 1):
        k = ' '.join(moves[:d])
        c = counts.get(k)
        if c is None:
            c = counts[k] = [0, 0, 0]
        c[0] += 1
        if res == 1: c[1] += 1
        elif res == 0.5: c[2] += 1

with open(src, 'rb') as f:
    rd = zstandard.ZstdDecompressor().stream_reader(f)
    text = io.TextIOWrapper(rd, encoding='utf-8', errors='ignore')
    tags = {}
    try:
        for line in text:
            m = tag.match(line)
            if m:
                tags[m.group(1)] = m.group(2)
                continue
            if line.startswith('1.'):
                games += 1
                try:
                    ok = ('Bullet' not in tags.get('Event', '') and int(tags.get('WhiteElo', 0)) >= MIN_ELO and int(tags.get('BlackElo', 0)) >= MIN_ELO
                          and tags.get('Result') in ('1-0', '0-1', '1/2-1/2') and tags.get('Termination') != 'Abandoned')
                except ValueError:
                    ok = False
                if ok:
                    toks = [t for t in cmt.sub(' ', line).split() if not skip.match(t)]
                    r = {'1-0': 1, '0-1': 0, '1/2-1/2': 0.5}[tags['Result']]
                    if len(toks) >= 4: add(toks[:DEPTH], r)
                tags = {}
    except zstandard.ZstdError:
        pass  # afgekapt bestand: dat is de bedoeling

print('partijen gelezen', games, 'gebruikt', used, 'zettenreeksen', len(counts))

def thr(d):  # hoe vaak een reeks minstens voorkomt om bewaard te worden
    return 4 if d <= 6 else 5 if d <= 10 else 6
keep = {k: v for k, v in counts.items() if v[0] >= thr(k.count(' ') + 1)}
print('bewaard', len(keep))
nodes = {'': {}}
for k in sorted(keep, key=lambda s: s.count(' ')):
    parts = k.split(' ')
    parent = nodes[' '.join(parts[:-1])]
    node = [keep[k][0], keep[k][1], keep[k][2]]
    nodes[k] = {}
    parent[parts[-1]] = (node, nodes[k])
def conv(ch):
    out = {}
    for san, (node, kids) in ch.items():
        out[san] = node + ([conv(kids)] if kids else [])
    return out
tree = conv(nodes[''])
os.makedirs('public/data', exist_ok=True)
json.dump({'games': used, 'minElo': MIN_ELO, 't': tree}, open('public/data/explorer.json', 'w'), separators=(',', ':'))
print('explorer.json', os.path.getsize('public/data/explorer.json') // 1024, 'KB')
