"""Baut data/onepiece.json aus buhbbl/punk-records (englisch + japanisch)."""
import json, glob, os, re, sys
SRC = '/home/claude/src/punk-records/'
APP = sys.argv[1]
JP_TITLE = {}
sets, setidx = [], {}
names, nameidx = [], {}
cards = {}   # base id -> oracle
prints = {}  # full id -> print
def setkey(lang, pk, packs):
    p = packs[pk]; lab = (p['title_parts'].get('label') or '')
    if not lab:
        m = re.search(r'([A-Z]{2,3})-(\d{2})', p['raw_title']); lab = m.group(0) if m else ''
    m = re.match(r'([A-Z]{2,3})-?(\d{2})', lab); lab = (m.group(1) + m.group(2)) if m else lab.replace('-', '')
    return lab or ('P' if p['raw_title'].lower().startswith(('promotion', 'プロモーション')) else ('X' + pk[-3:]))
for lang in ['english', 'japanese']:
    packs = json.load(open(SRC + lang + '/packs.json'))
    for f in sorted(glob.glob(SRC + lang + '/data/*.json')):
        pk = os.path.basename(f)[:-5]
        if pk not in packs: continue
        sk = setkey(lang, pk, packs)
        if sk not in setidx:
            setidx[sk] = len(sets); sets.append({'code': sk, 'en': '', 'jp': '', 'order': pk[-3:]})
        s = sets[setidx[sk]]
        t = packs[pk]['title_parts']; title = (t.get('title') or packs[pk]['raw_title']).strip()
        if lang == 'english' and not s['en']: s['en'] = title + (f" [{t['label']}]" if t.get('label') else '')
        if lang == 'japanese' and not s['jp']: s['jp'] = re.sub(r'\s*[【\[][A-Z]{2,3}-\d{2}[】\]]', '', title) + (f" [{sk[:-2]}-{sk[-2:]}]" if re.match(r'[A-Z]+\d\d$', sk) else '')
        for c in json.load(open(f)):
            fid = c['id']; base = re.sub(r'_[a-z]\d*$', '', fid)
            L = 'en' if lang == 'english' else 'jp'
            o = cards.setdefault(base, {'cat': c['category'], 'col': c.get('colors') or [], 'cost': c.get('cost'), 'pow': c.get('power'), 'ctr': c.get('counter'),
                                        'attr': c.get('attributes') or [], 'n': {}, 'ty': {}, 'fx': {}, 'tr': {}, 'blk': c.get('block_number')})
            o['n'][L] = c['name']; o['ty'][L] = c.get('types') or []; o['fx'][L] = c.get('effect') or ''; o['tr'][L] = c.get('trigger') or ''
            p = prints.setdefault(fid, {'base': base, 'set': setidx[sk], 'rar': c['rarity'], 'img': 0})
            p['img'] |= 1 if L == 'en' else 2
# Sets sortieren: Booster/Starter nach Code
def sortkey(s):
    m = re.match(r'([A-Z]+)(\d+)', s['code']); return (m.group(1), int(m.group(2))) if m else ('ZZ', 0)
order = sorted(range(len(sets)), key=lambda i: sortkey(sets[i]))
remap = {old: new for new, old in enumerate(order)}
sets = [sets[i] for i in order]
for p in prints.values(): p['set'] = remap[p['set']]
bases = sorted(cards)
bidx = {b: i for i, b in enumerate(bases)}
out = {
    'sets': [[s['code'], s['en'], s['jp']] for s in sets],
    'cards': [[b, c['cat'][0], ''.join({'Red':'R','Green':'G','Blue':'U','Purple':'P','Black':'K','Yellow':'Y'}.get(x,'?') for x in c['col']) if c['col'] else '', c['cost'], c['pow'], c['ctr'], '|'.join(c['attr']),
               c['n'].get('en', ''), c['n'].get('jp', ''), '|'.join(c['ty'].get('en') or []), '|'.join(c['ty'].get('jp') or []),
               c['fx'].get('en', ''), c['fx'].get('jp', ''), c['tr'].get('en', ''), c['tr'].get('jp', ''), c['blk'] or 0] for b, c in ((b, cards[b]) for b in bases)],
    'prints': [[fid, bidx[p['base']], p['set'], p['rar'], p['img']] for fid, p in sorted(prints.items())]
}
json.dump(out, open(APP + '/data/onepiece.json', 'w'), ensure_ascii=False, separators=(',', ':'))
print(len(sets), 'sets', len(bases), 'cards', len(prints), 'prints', os.path.getsize(APP + '/data/onepiece.json') // 1024, 'KB')
print(out['sets'][:5], out['sets'][-4:]); print(out['cards'][0]); print([p for p in out['prints'] if p[0].startswith('OP01-001')])
import collections; print(collections.Counter(c[2] for c in out['cards']).most_common(12))
