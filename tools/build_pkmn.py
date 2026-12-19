"""Baut data/pokemon_oracle.json (Texte, Typen, Legalität) passend zur Reihenfolge von data/pokemon.json.
Quelle: tcgdex/cards-database (nur als Daten gelesen)."""
import glob, json, os, re, sys
from multiprocessing import Pool
sys.path.insert(0, os.path.dirname(__file__))
from ts_parse import parse
SRC = '/home/claude/src/cards-database/'
D = SRC + 'data/'
APP = sys.argv[1]

leg = open(SRC + 'meta/legals.ts', encoding='utf8').read()
def block(name):
    i = leg.index('export const ' + name); return leg[i: leg.index('\n}', i)]
def arr(txt, key):
    m = re.search(key + r":\s*\[(.*?)\]", txt, re.S); return re.findall(r"'([^']+)'", m.group(1)) if m else []
STD, EXP = block('standard'), block('expanded')
STD_REG, STD_EXC = arr(STD, 'regulationMark'), set(arr(STD.split('excludes')[1], 'cards'))
EXP_SER, EXP_EXC = arr(EXP, 'series'), set(arr(EXP.split('excludes')[1], 'cards'))

series = {}
for f in glob.glob(D + '*.ts'):
    s = parse(open(f, encoding='utf8').read(), 'Serie')
    if s: series[os.path.basename(f)[:-3]] = s['id']
sets = {}
for f in glob.glob(D + '*/*.ts'):
    s = parse(open(f, encoding='utf8').read(), 'Set')
    if not s: continue
    serfolder = os.path.basename(os.path.dirname(f))
    sets[(serfolder, os.path.basename(f)[:-3])] = {'id': s['id'], 'serie': series.get(serfolder, '')}

T_EN = {'Grass': 'G', 'Fire': 'R', 'Water': 'W', 'Lightning': 'L', 'Psychic': 'P', 'Fighting': 'F', 'Darkness': 'D', 'Metal': 'M', 'Fairy': 'Y', 'Dragon': 'N', 'Colorless': 'C'}
def loc(x, l):
    if isinstance(x, dict): return x.get(l) or ''
    return x or ''
def text(c, l):
    out = []
    for a in c.get('abilities') or []:
        out.append(f"[{a.get('type','Ability')}] {loc(a.get('name'), l)}: {loc(a.get('effect'), l)}")
    for a in c.get('attacks') or []:
        cost = ''.join('{' + T_EN.get(t, '?') + '}' for t in a.get('cost') or [])
        dmg = a.get('damage'); dmg = ' ' + str(dmg) if dmg not in (None, '') else ''
        eff = loc(a.get('effect'), l)
        out.append(f"{cost} {loc(a.get('name'), l)}{dmg}" + (': ' + eff if eff else ''))
    e = loc(c.get('effect'), l)
    if e: out.append(e)
    return '\n'.join(x.strip() for x in out)
def one(f):
    try:
        c = parse(open(f, encoding='utf8').read(), 'Card')
    except Exception as e:
        return f, None
    setdir = os.path.dirname(f); serfolder = os.path.basename(os.path.dirname(setdir))
    st = sets.get((serfolder, os.path.basename(setdir)))
    if not st or not c: return f, None
    lid = os.path.basename(f)[:-3]
    types = c.get('types') or []
    key = st['id'] + '-' + lid
    std = (c.get('regulationMark') in STD_REG or c.get('energyType') == 'Normal') and 'Fairy' not in types and key not in STD_EXC
    exp = (st['serie'] in EXP_SER or c.get('energyType') == 'Normal') and key not in EXP_EXC
    ev = c.get('evolveFrom')
    w = (c.get('weaknesses') or [{}])[0].get('type', '') if c.get('weaknesses') else ''
    row = [{'Pokemon': 'P', 'Trainer': 'T', 'Energy': 'E'}.get(c.get('category'), '?'), c.get('hp') or 0,
           ''.join(T_EN.get(t, '') for t in types), c.get('stage') or '', c.get('trainerType') or '', c.get('energyType') or '',
           c.get('regulationMark') or '', (1 if std else 0) | (2 if exp else 0), c.get('retreat') if c.get('retreat') is not None else -1,
           T_EN.get(w, ''), text(c, 'en'), text(c, 'de'), loc(ev, 'en'), loc(ev, 'de'), c.get('suffix') or '']
    return (st['id'], lid), row
if __name__ == '__main__':
    files = glob.glob(D + '*/*/*.ts')
    with Pool(2) as p: res = p.map(one, files, chunksize=200)
    bykey = {k: r for k, r in res if r is not None and isinstance(k, tuple)}
    fails = [k for k, r in res if r is None]
    pj = json.load(open(APP + '/data/pokemon.json'))
    out, miss = [], 0
    for c in pj['cards']:
        st = pj['sets'][c[0]]
        r = bykey.get((st['id'], c[1]))
        if r is None: miss += 1
        out.append(r)
    serie_of = {s['id']: s['serie'] for s in sets.values()}
    json.dump({'serie': {s['id']: serie_of.get(s['id'], '') for s in pj['sets']}, 'o': out}, open(APP + '/data/pokemon_oracle.json', 'w'), ensure_ascii=False, separators=(',', ':'))
    print('files', len(files), 'parse fails', len(fails), 'missing for app cards', miss, 'size KB', os.path.getsize(APP + '/data/pokemon_oracle.json') // 1024)
    print(fails[:5])
