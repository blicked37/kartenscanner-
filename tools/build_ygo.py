#!/usr/bin/env python3
"""Baut data/yugioh.json und data/yugioh_text.json aus YGOJSON (github.com/iconmaster5326/YGOJSON, Zweig v1/aggregate).
Aufruf: python3 -I tools/build_ygo.py <Ordner mit cards.json und sets.json> <Ausgabeordner data/>
Die Dateien werden nur als Daten gelesen, kein fremder Code wird ausgeführt."""
import json, sys, os

src, out = sys.argv[1], sys.argv[2]
cards = json.load(open(os.path.join(src, 'cards.json'), encoding='utf-8'))
sets = json.load(open(os.path.join(src, 'sets.json'), encoding='utf-8'))

LEG = {'unlimited': 0, 'limit3': 0, 'semilimited': 1, 'limit2': 1, 'limited': 2, 'limit1': 2, 'forbidden': 3}
GOAT_LIST, GOAT_POOL = '2005-04-01', '2005-08-15'      # April-2005-Liste, Karten bis vor Cybernetic Revolution (NA)
EDISON_LIST, EDISON_POOL = '2010-03-01', '2010-04-25'  # März-2010-Liste, Karten bis SJC Edison
EN_LOC = {'en', 'na', 'eu', 'oc'}
RAR = {'common': 'C', 'rare': 'R', 'super': 'SR', 'ultra': 'UR', 'secret': 'ScR', 'ultimate': 'UtR', 'ghost': 'GR', 'gold': 'GUR', 'goldsecret': 'GScR',
       'prismaticsecret': 'PScR', 'platinumsecret': 'PlScR', 'starlight': 'StR', 'collectors': 'CR', 'quartercentury': 'QCScR', '25thsecret': 'QCScR',
       'shortprint': 'SP', 'starfoil': 'SFR', 'mosaic': 'MSR', 'shatterfoil': 'SHR', 'commonparallel': 'CPR', 'premiumgold': 'PGR', 'platinum': 'PlR',
       'extrasecret': 'EScR', 'millenium': 'MLR', '20thsecret': '20ScR', 'ultraparallel': 'UPR', 'superparallel': 'SPR', 'secretparallel': 'ScPR'}

def leg_at(card, date):
    h = card.get('legality', {}).get('tcg', {}).get('history', [])
    cur = 0
    for e in sorted(h, key=lambda x: x['date']):
        if e['date'] <= date: cur = LEG.get(e['legality'], 0)
    return cur

# erste TCG-Veröffentlichung (englisch) je Karte + Drucke (nur englisch/deutsch)
first = {}
set_rows, prints = [], []
card_index = {}
keep = [k for k in cards if k['cardType'] in ('monster', 'spell', 'trap') and (k.get('text', {}).get('en', {}).get('name'))]
keep.sort(key=lambda k: k['text']['en']['name'].lower())
for i, k in enumerate(keep): card_index[k['id']] = i

for st in sets:
    locs = st.get('locales', {})
    if not locs: continue
    use = {lk: l for lk, l in locs.items() if l.get('language') in ('en', 'de') and l.get('prefix')}
    if not use: continue
    dates = [l.get('date') or st.get('date') for l in use.values()]
    dates = [d for d in dates if d]
    prefixes = sorted({l['prefix'].split('-')[0] for l in use.values()})
    si = len(set_rows)
    name = st.get('name', {})
    set_rows.append([name.get('en') or name.get('de') or prefixes[0], name.get('de') or '', prefixes[0], min(dates) if dates else ''])
    seen = set()
    for ct in st.get('contents', []):
        if 'tcg' not in ct.get('formats', ['tcg']): continue
        for lk in ct.get('locales', []):
            l = use.get(lk)
            if not l: continue
            lang = 'D' if l['language'] == 'de' else 'E'
            date = l.get('date') or st.get('date') or ''
            for p in ct.get('cards', []):
                ci = card_index.get(p.get('card'))
                if ci is None or p.get('suffix') is None: continue
                code = l['prefix'] + p['suffix']
                r = RAR.get(p.get('rarity') or '', (p.get('rarity') or '')[:6])
                key = (code, r)
                if key not in seen:
                    seen.add(key); prints.append([code, ci, si, r, lang])
                if lk in EN_LOC and date:
                    if ci not in first or date < first[ci]: first[ci] = date

TYPES = {'wingedbeast': 'winged beast', 'beastwarrior': 'beast-warrior', 'seaserpent': 'sea serpent', 'divinebeast': 'divine-beast', 'creatorgod': 'creator god'}
rows, texts = [], []
for i, k in enumerate(keep):
    t = k['text']; en = t['en']; de = t.get('de', {})
    kind = {'monster': 'M', 'spell': 'S', 'trap': 'T'}[k['cardType']]
    mct = '|'.join(k.get('monsterCardTypes', []))
    cls = '|'.join(x for x in k.get('classifications', []) if x != 'pendulum')
    sub = k.get('subcategory') or ''
    lvl = k.get('rank') if k.get('rank') is not None else (len(k.get('linkArrows', [])) if 'link' in k.get('monsterCardTypes', []) else k.get('level'))
    pw = 0
    for im in k.get('images', []):
        if im.get('password', '').isdigit(): pw = int(im['password']); break
    if not pw:
        for x in k.get('passwords', []):
            if x.isdigit(): pw = int(x); break
    cur = k.get('legality', {}).get('tcg', {}).get('current')
    tcg = LEG.get(cur, 4) if cur else (0 if i in first else 4)
    f = first.get(i, '')
    goat = leg_at(k, GOAT_LIST) if f and f <= GOAT_POOL else 4
    edi = leg_at(k, EDISON_LIST) if f and f <= EDISON_POOL else 4
    rows.append([en['name'], de.get('name', ''), kind, mct if kind == 'M' else sub, cls, (k.get('attribute') or '').upper(), TYPES.get(k.get('type') or '', k.get('type') or ''),
                 lvl if lvl is not None else -1, k.get('atk', -1) if k.get('atk') != '?' else -2, k.get('def', -1) if k.get('def') != '?' else -2,
                 k.get('scale', -1), tcg, goat, edi, pw, f, '|'.join(k.get('linkArrows', []))])
    eff = lambda d: ((d.get('pendulumEffect') + '\n— ') if d.get('pendulumEffect') else '') + (d.get('effect') or '')
    texts.append([eff(en), eff(de)])

json.dump({'sets': set_rows, 'cards': rows, 'prints': prints}, open(os.path.join(out, 'yugioh.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
json.dump({'t': texts}, open(os.path.join(out, 'yugioh_text.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print(len(rows), 'Karten,', len(prints), 'Drucke,', len(set_rows), 'Sets,', sum(1 for r in rows if r[12] < 4), 'Goat,', sum(1 for r in rows if r[13] < 4), 'Edison')
