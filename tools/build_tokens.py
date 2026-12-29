"""Baut data/magic_tokens.json aus MTGJSON AllPrintings.json.xz.
Aufruf: python3 tools/build_tokens.py <AllPrintings.json.xz>
Ergebnis: {"t": [[Name, Typzeile, Text, "S/W", Farben, Scryfall-ID, Set]], "c": {Kartenname (Vorderseite): [Token-Index, …]}}"""
import ijson, lzma, json, sys, collections, re
norm = lambda x: re.sub(r'\s*\([^)]*\)', '', x).strip()
toks = {}      # Schlüssel -> Index
T = []         # Token-Zeilen
tokdate = []   # Datum der gewählten Abbildung
uuid2tok = {}
rel = collections.defaultdict(set)
pending = []   # (Kartenname, Token-UUID)
with lzma.open(sys.argv[1], 'rb') as f:
    for code, s in ijson.kvitems(f, 'data'):
        date = s.get('releaseDate', '') or ''
        if s.get('isOnlineOnly'): continue
        for t in s.get('tokens', []):
            ty0 = t.get('type') or ''
            if t.get('layout') == 'art_series' or not ('Token' in ty0 or 'Emblem' in ty0): continue
            name = t.get('faceName') or t['name']
            typ = t.get('type', ''); txt = norm(t.get('text', '') or '')
            pt = (t.get('power', '') + '/' + t.get('toughness', '')) if t.get('power') is not None and t.get('toughness') is not None else ''
            col = ''.join(t.get('colors', []))
            key = (name, typ, txt, pt, col)
            sid = (t.get('identifiers') or {}).get('scryfallId', '')
            promo = 'promo' in (t.get('promoTypes') or []) or (t.get('isPromo'))
            if key not in toks:
                toks[key] = len(T); T.append([name, typ, txt, pt, col, sid, code]); tokdate.append(date)
            else:
                i = toks[key]
                if sid and date >= tokdate[i] and not promo and len(code) <= 4: T[i][5] = sid; T[i][6] = code; tokdate[i] = date
            i = toks[key]; uuid2tok[t['uuid']] = i
            for n in ((t.get('relatedCards') or {}).get('reverseRelated') or []): rel[n.split(' // ')[0]].add(i)
        for c in s.get('cards', []):
            for u in ((c.get('relatedCards') or {}).get('tokens') or []): pending.append((c['name'].split(' // ')[0], u))
for n, u in pending:
    if u in uuid2tok: rel[n].add(uuid2tok[u])
# nur Token behalten, die von irgendeiner Karte erzeugt werden; neu nummerieren
used = sorted({i for v in rel.values() for i in v})
newi = {o: k for k, o in enumerate(used)}
out = {'t': [T[i] for i in used], 'c': {n: sorted(newi[i] for i in v) for n, v in sorted(rel.items()) if v}}
json.dump(out, open('data/magic_tokens.json', 'w'), ensure_ascii=False, separators=(',', ':'))
print(len(out['t']), 'Token,', len(out['c']), 'Karten mit Token')
