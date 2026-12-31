'use strict';
{
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const norm = s => String(s).toLowerCase().replace(/ß/g, 'ss').normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '');
const keyOf = c => [c.setcode || c.edition, c.nummer, c.variante, c.sprache]
  .map(v => String(v || '-').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || '-').join('_');

/* ================= Spiele ================= */
const GAMES = {
  pkmn: {
    langs: ['Deutsch', 'Englisch', 'Japanisch', 'Französisch', 'Sonstige'],
    vars: ['Normal', 'Holo', 'Reverse Holo', '1. Edition'],
    ocrLangs: 'eng',
    store: 'kb_pkmn',
    zones: [[0, .845, .67, .155, 'code'], [.33, .845, .67, .155, 'code'], [.03, .01, .72, .1, 'title']],
    hint: 'Nummer unten auf der Karte muss im Rahmen gut lesbar sein.'
  },
  mtg: {
    langs: ['Deutsch', 'Englisch', 'Französisch', 'Italienisch', 'Spanisch', 'Japanisch', 'Sonstige'],
    vars: ['Normal', 'Foil', 'Etched Foil'],
    ocrLangs: ['deu', 'eng'],
    store: 'kb_mtg',
    zones: [[.03, .02, .94, .2, 'title'], [.02, .78, .78, .2, 'code']],
    fastZones: [[.02, .74, .82, .24, 'code']],
    hint: 'Name oben und Set-Kürzel/Nummer unten in die Kästen halten.'
  },
  op: {
    langs: ['Englisch', 'Japanisch', 'Sonstige'],
    vars: ['Normal', 'Parallel', 'Foil'],
    ocrLangs: 'eng',
    store: 'kb_op',
    zones: [[.32, .835, .68, .165, 'code'], [.12, .78, .88, .22, 'code']],
    hint: 'Kartennummer unten rechts (z. B. OP01-001) muss im Rahmen gut lesbar sein.'
  },
  ygo: {
    langs: ['Deutsch', 'Englisch', 'Sonstige'],
    vars: ['Normal', '1. Auflage', 'Limitierte Auflage'],
    ocrLangs: 'eng',
    store: 'kb_ygo',
    zones: [[.03, .6, .95, .22, 'code', 'Set-Nummer (über dem Textkasten)'], [.0, .84, .62, .16, 'pw', 'Passcode']],
    fastZones: [[.03, .6, .95, .22, 'code', 'Set-Nummer (über dem Textkasten)']],
    hint: 'Karte ganz in den Rahmen, die Set-Nummer über dem Textkasten muss im oberen Kasten liegen.'
  }
};
let game = 'pkmn';
const G = () => GAMES[game];
const LANGCODE = { DE: 'Deutsch', EN: 'Englisch', FR: 'Französisch', IT: 'Italienisch', SP: 'Spanisch', ES: 'Spanisch', JP: 'Japanisch', JA: 'Japanisch' };

/* ================= Datenbanken ================= */
const DB = {};
const RAR_P = { 'Common': 'Häufig', 'Uncommon': 'Nicht so häufig', 'Rare': 'Selten', 'Rare Holo': 'Holo-Selten', 'Double rare': 'Doppelselten', 'Ultra Rare': 'Ultra-Selten', 'Hyper rare': 'Hyper Rare', 'Secret Rare': 'Geheim-Selten', 'None': '' };
const RAR_M = { c: 'Common', u: 'Uncommon', r: 'Rare', m: 'Mythic', s: 'Special', b: 'Bonus' };

async function loadDB(g) {
  if (DB[g]) return DB[g];
  const d = await (await fetch('data/' + ({ pkmn: 'pokemon', mtg: 'magic', op: 'onepiece', ygo: 'yugioh' })[g] + '.json')).json();
  if (g === 'ygo') {
    const sets = d.sets.map(([en, de, code, date], i) => ({ id: String(i), en, de: de || en, code, date: date || '' }));
    const cards = d.cards.map((r, i) => ({ i, en: r[0], de: r[1] || '', kind: r[2], sub: r[3], cls: r[4], attr: r[5], race: r[6], lvl: r[7], atk: r[8], def: r[9], scale: r[10], tcg: r[11], goat: r[12], edi: r[13], pw: r[14], first: r[15], arrows: r[16], sets: new Set() }));
    for (const c of cards) { c.extra = c.kind === 'M' && /fusion|synchro|xyz|link/.test(c.sub); c.nameHay = norm(c.en) + ' ' + norm(c.de); }
    const prints = d.prints.map(([code, ci, si, rar, lang]) => ({ code, card: cards[ci], set: sets[si], rar, lang }));
    const byCode = new Map(), byPw = new Map(), byEn = new Map(cards.map(c => [c.en, c])), bySet = new Map(), byCard = new Map();
    for (const p of prints) {
      p.card.sets.add(p.set.id);
      if (!byCode.has(p.code)) byCode.set(p.code, []); byCode.get(p.code).push(p);
      if (!bySet.has(p.set.id)) bySet.set(p.set.id, []); bySet.get(p.set.id).push(p);
      if (!byCard.has(p.card.i)) byCard.set(p.card.i, []); byCard.get(p.card.i).push(p);
    }
    for (const c of cards) if (c.pw) byPw.set(c.pw, c);
    DB.ygo = { sets, cards, prints, byCode, byPw, byEn, bySet, byCard, codes: new Set(sets.map(s => s.code)), count: prints.length, baseCodes: new Set(sets.map(s => s.code)), baseDate: sets.reduce((m, s) => s.date > m ? s.date : m, '') };
    await ygoApplyCache(); ygoFetchNew();
  } else if (g === 'op') {
    const sets = d.sets.map(([code, en, jp]) => ({ id: code, code, en, jp, de: en || jp, date: '' }));
    const cards = d.cards.map(r => ({ id: r[0], cat: r[1], col: r[2], cost: r[3], pow: r[4], ctr: r[5], attr: r[6], en: r[7], jp: r[8], tyEn: r[9], tyJp: r[10], fxEn: r[11], fxJp: r[12], trEn: r[13], trJp: r[14], blk: r[15], sets: new Set() }));
    for (const c of cards) { c.nameHay = norm(c.en) + ' ' + String(c.jp || '').toLowerCase() + ' ' + norm(c.id); c.hay = (c.fxEn + ' ' + c.fxJp + ' ' + (c.trEn ? '[trigger] ' + c.trEn : '') + ' ' + c.trJp).toLowerCase(); }
    const prints = d.prints.map(([fid, ci, si, rar, img]) => ({ fid, card: cards[ci], set: sets[si], rar, img, base: cards[ci].id }));
    const byBase = new Map(cards.map(c => [c.id, c])), byBaseP = new Map(), bySet = new Map();
    for (const p of prints) {
      p.card.sets.add(p.set.code);
      if (!byBaseP.has(p.base)) byBaseP.set(p.base, []); byBaseP.get(p.base).push(p);
      if (!bySet.has(p.set.code)) bySet.set(p.set.code, []); bySet.get(p.set.code).push(p);
    }
    DB.op = { sets, cards, prints, byBase, byBaseP, bySet, codes: new Set(sets.map(s => s.code)), count: prints.length };
  } else if (g === 'pkmn') {
    const sets = d.sets;
    const digits = s => { const m = String(s).match(/\d+/); return m ? +m[0] : NaN; };
    const cards = d.cards.map(c => ({ set: sets[c[0]], id: c[1], de: c[2], en: c[3], rar: c[4], var: c[5] ? c[5].split('|') : [], num: digits(c[1]), pre: (String(c[1]).match(/^[A-Za-z]*/) || [''])[0].toUpperCase() }));
    const byTotal = new Map(), codes = new Set();
    for (const s of sets) if (s.code) codes.add(s.code.toUpperCase());
    for (const c of cards) { if (!byTotal.has(c.set.n)) byTotal.set(c.set.n, []); byTotal.get(c.set.n).push(c); }
    DB.pkmn = { sets, cards, byTotal, codes, count: cards.length };
  } else {
    const sets = d.sets.map(s => ({ code: s[0], en: s[1], de: s[2] || s[1], date: s[3] }));
    const names = d.names.map(n => ({ en: n[0], de: n[1] || '', ne: norm(n[0]), nd: norm(n[1] || '') }));
    const prints = d.prints.map(p => ({ set: sets[p[0]], name: names[p[1]], ni: p[1], nr: p[2], num: parseInt(p[2], 10), rar: p[3], fin: p[4] || 'n' }));
    const byName = new Map(), bySet = new Map(), codes = new Set(sets.map(s => s.code)), tri = new Map();
    for (const p of prints) {
      if (!byName.has(p.ni)) byName.set(p.ni, []); byName.get(p.ni).push(p);
      if (!bySet.has(p.set.code)) bySet.set(p.set.code, []); bySet.get(p.set.code).push(p);
    }
    const addTri = (s, i) => { const t = '  ' + s + ' '; for (let k = 0; k < t.length - 2; k++) { const g3 = t.slice(k, k + 3); let a = tri.get(g3); if (!a) tri.set(g3, a = []); if (a[a.length - 1] !== i) a.push(i); } };
    names.forEach((n, i) => { addTri(n.ne, i); if (n.nd && n.nd !== n.ne) addTri(n.nd, i); });
    DB.mtg = { sets, names, prints, byName, bySet, codes, tri, count: prints.length };
  }
  return DB[g];
}

/* ---- einheitliche Treffer-Objekte ---- */
function hitFromP(c) { // Pokémon
  const nr = /^\d+$/.test(c.id) && c.set.n ? c.id + '/' + String(c.set.n).padStart(c.id.length, '0') : c.id;
  const vmap = { normal: 'Normal', holo: 'Holo', reverse: 'Reverse Holo', firstEdition: '1. Edition' };
  return { uid: c.set.id + ':' + c.id, de: c.de, en: c.en, edition: c.set.de || c.set.en, edition_en: c.set.en, setcode: c.set.code || '', serie: c.set.serie || '', nummer: nr, seltenheit: RAR_P[c.rar] ?? c.rar, year: (c.set.date || '').slice(0, 4), date: c.set.date || '', vars: c.var.map(v => vmap[v]).filter(Boolean) };
}
function hitFromM(p) { // Magic
  const FIN = { n: 'Normal', f: 'Foil', e: 'Etched Foil' };
  return { uid: p.set.code + ':' + p.nr, de: p.name.de, en: p.name.en, edition: p.set.de || p.set.en, edition_en: p.set.en, setcode: p.set.code, serie: '', nummer: p.nr, seltenheit: RAR_M[p.rar] || '', year: (p.set.date || '').slice(0, 4), date: p.set.date || '', vars: ['n', 'f', 'e'].filter(c => p.fin.includes(c)).map(c => FIN[c]) };
}
function hitFromO(p) { // One Piece
  const RAR = { Common: 'C', Uncommon: 'UC', Rare: 'R', SuperRare: 'SR', SecretRare: 'SEC', Leader: 'L', Special: 'SP', TreasureRare: 'TR', Promo: 'P' };
  const alt = /_p\d/.test(p.fid);
  return { uid: p.fid, de: '', en: p.card.en || p.card.jp, jp: p.card.jp, edition: p.set.en || p.set.jp, edition_en: p.set.en || p.set.jp, setcode: p.set.code, serie: '', nummer: p.base, seltenheit: (RAR[p.rar] || p.rar) + (alt ? ' · Parallel' : ''), year: '', date: '', vars: alt ? ['Parallel'] : ['Normal', 'Foil'], alt };
}
const RAR_Y = { C: 'Common', R: 'Rare', SR: 'Super Rare', UR: 'Ultra Rare', ScR: 'Secret Rare', UtR: 'Ultimate Rare', GR: 'Ghost Rare', GUR: 'Gold Rare', GScR: 'Gold Secret', PScR: 'Prismatic Secret', PlScR: 'Platinum Secret', StR: 'Starlight Rare', CR: "Collector's Rare", QCScR: 'Quarter Century Secret', SP: 'Short Print', SFR: 'Starfoil', MSR: 'Mosaic', SHR: 'Shatterfoil', CPR: 'Common Parallel', PGR: 'Premium Gold', PlR: 'Platinum Rare', EScR: 'Extra Secret', MLR: 'Millennium', '20ScR': '20th Secret', UPR: 'Ultra Parallel', SPR: 'Super Parallel', ScPR: 'Secret Parallel' };
const YRANK = ['C', 'CPR', 'SP', 'R', 'SR', 'SPR', 'UR', 'UPR', 'ScR', 'ScPR', 'UtR', 'GUR', 'GR', 'PScR', 'PlR', 'PlScR', 'GScR', 'PGR', 'MSR', 'SFR', 'SHR', 'CR', 'StR', 'QCScR', 'EScR', '20ScR', 'MLR'];
const yRank = r => { const i = YRANK.indexOf(r); return i < 0 ? 50 : i; };
function hitFromY(p) { // Yu-Gi-Oh!
  return { uid: p.code + '|' + p.rar, de: p.card.de, en: p.card.en, edition: p.set.de || p.set.en, edition_en: p.set.en, setcode: p.code.split('-')[0], serie: '', nummer: p.code, seltenheit: RAR_Y[p.rar] || p.rar, year: (p.set.date || '').slice(0, 4), date: p.set.date || '', vars: GAMES.ygo.vars, plang: p.lang === 'D' ? 'Deutsch' : 'Englisch' };
}

/* ---- Yu-Gi-Oh!: Sets, die nach dem Datenstand erschienen sind, von YGOPRODeck nachladen.
   Höchstens einmal pro Woche, nur neue Sets, auf dem Gerät gespeichert (YGOPRODeck bittet um sparsame Abrufe). ---- */
const YUPD_CACHE = 'kupd-ygo', YUPD_KEY = './_ygo-neue-sets.json', YAPI = 'https://db.ygoprodeck.com/api/v7/';
let ySup = null, yFetching = false;
const YRAR_N = {}; for (const [k, v] of Object.entries(RAR_Y)) YRAR_N[v.toLowerCase().replace(/ rare$/, '')] = k;
const yRar = cs => { const n = (cs.set_rarity || '').toLowerCase().replace(/ rare$/, ''); return YRAR_N[n] || (cs.set_rarity_code || '').replace(/[()]/g, '') || 'C'; };
const YARROW = { Top: 'topcenter', Bottom: 'bottomcenter', Left: 'middleleft', Right: 'middleright', 'Top-Left': 'topleft', 'Top-Right': 'topright', 'Bottom-Left': 'bottomleft', 'Bottom-Right': 'bottomright' };
const YLEG = { Banned: 3, Limited: 2, 'Semi-Limited': 1 };
function ygoRow(c, de, setName) {
  const ft = c.frameType || '', kind = /spell/.test(ft) ? 'S' : /trap/.test(ft) ? 'T' : 'M';
  const tl = (c.typeline || []).map(x => x.toLowerCase());
  const sub = kind === 'M' ? ft.split('_').filter(x => ['fusion', 'synchro', 'xyz', 'link', 'ritual', 'pendulum'].includes(x)).join('|') : (c.race || '').toLowerCase().replace(/-/g, '');
  const cls = kind === 'M' ? tl.filter(x => ['normal', 'effect', 'tuner', 'flip', 'spirit', 'union', 'gemini', 'toon'].includes(x)).join('|') : '';
  const race = kind === 'M' ? (c.race || '').toLowerCase().replace('creator-god', 'creator god') : '';
  const lvl = c.linkval ?? c.level ?? -1, txt = x => (x?.pend_desc ? x.pend_desc + '\n— ' : '') + (x?.monster_desc || x?.desc || '');
  const pr = (c.card_sets || []).filter(x => x.set_name === setName && /-/.test(x.set_code || '')).map(x => [x.set_code, yRar(x)]);
  return [c.id, c.name, de?.name || '', kind, sub, cls, (c.attribute || '').toUpperCase(), race, lvl, c.atk ?? -1, c.def ?? -1, c.scale ?? -1,
    YLEG[c.banlist_info?.ban_tcg] || 0, (c.linkmarkers || []).map(m => YARROW[m] || m.toLowerCase()).join('|'), txt(c), de ? txt(de) : '', pr];
}
function ygoMerge(sup) {
  const D = DB.ygo; if (!D || !sup?.sets) return 0;
  D.supSets ||= new Set(); let n = 0;
  for (const [code, st] of Object.entries(sup.sets)) {
    if (D.baseCodes.has(code) || D.supSets.has(code)) continue;
    D.supSets.add(code); n++;
    const set = { id: String(D.sets.length), en: st.name, de: st.name, code, date: st.date || '' };
    D.sets.push(set); D.codes.add(code);
    for (const r of st.cards) {
      let c = D.byPw.get(r[0]);
      if (c) c.tcg = r[12]; // Bannliste von YGOPRODeck ist neuer als die Grunddaten
      else {
        c = { i: D.cards.length, en: r[1], de: r[2], kind: r[3], sub: r[4], cls: r[5], attr: r[6], race: r[7], lvl: r[8], atk: r[9], def: r[10], scale: r[11], tcg: r[12], goat: 4, edi: 4, pw: r[0], first: st.date || '', arrows: r[13], sets: new Set(), txEn: r[14], txDe: r[15], neu: true };
        c.extra = c.kind === 'M' && /fusion|synchro|xyz|link/.test(c.sub); c.nameHay = norm(c.en) + ' ' + norm(c.de); c.hay = (c.txEn + ' ' + c.txDe).toLowerCase();
        D.cards.push(c); D.byPw.set(c.pw, c); D.byEn.set(c.en, c);
      }
      for (const [pc, rar] of r[16]) for (const lang of ['E', 'D']) {
        const pcode = lang === 'D' ? pc.replace(/-EN/, '-DE') : pc;
        if (lang === 'D' && pcode === pc) continue;
        const p = { code: pcode, card: c, set, rar, lang };
        D.prints.push(p); c.sets.add(set.id);
        if (!D.byCode.has(pcode)) D.byCode.set(pcode, []); D.byCode.get(pcode).push(p);
        if (!D.bySet.has(set.id)) D.bySet.set(set.id, []); D.bySet.get(set.id).push(p);
        if (!D.byCard.has(c.i)) D.byCard.set(c.i, []); D.byCard.get(c.i).push(p);
      }
    }
  }
  D.count = D.prints.length; if (n) yCodes = null;
  return n;
}
async function ygoApplyCache() {
  try { const r = await (await caches.open(YUPD_CACHE)).match(YUPD_KEY); ySup = r ? await r.json() : null; } catch { ySup = null; }
  ySup ||= { checked: 0, sets: {} };
  ygoMerge(ySup);
}
async function ygoFetchNew(force) {
  if (yFetching || !DB.ygo || !navigator.onLine || (!force && Date.now() - (ySup.checked || 0) < 7 * 864e5)) return false;
  yFetching = true; let got = 0;
  try {
    const all = await getJSON(YAPI + 'cardsets.php'), today = new Date().toISOString().slice(0, 10), D = DB.ygo;
    const todo = all.filter(s => s.set_code && s.tcg_date && s.tcg_date > D.baseDate && s.tcg_date <= today && !D.baseCodes.has(s.set_code))
      .filter(s => { const o = ySup.sets[s.set_code]; return !o || o.cards.length < (s.num_of_cards || 0) * .9 && Date.now() - new Date(s.tcg_date) < 120 * 864e5; })
      .sort((a, b) => b.tcg_date.localeCompare(a.tcg_date)).slice(0, 30);
    for (const s of todo) {
      const q = 'cardinfo.php?cardset=' + encodeURIComponent(s.set_name);
      const en = await getJSON(YAPI + q).catch(() => null); await sleep(300);
      if (!en?.data?.length) continue;
      const de = await getJSON(YAPI + q + '&language=de').catch(() => null); await sleep(300);
      const deById = new Map((de?.data || []).map(c => [c.id, c]));
      ySup.sets[s.set_code] = { name: s.set_name, date: s.tcg_date, cards: en.data.map(c => ygoRow(c, deById.get(c.id), s.set_name)).filter(r => r[16].length) };
      got++;
    }
    ySup.checked = Date.now();
    await (await caches.open(YUPD_CACHE)).put(YUPD_KEY, new Response(JSON.stringify(ySup), { headers: { 'Content-Type': 'application/json' } }));
    const n = ygoMerge(ySup);
    if (n) { msg('Yu-Gi-Oh!: ' + n + ' neue Sets geladen (bis ' + Object.values(ySup.sets).reduce((m, x) => x.date > m ? x.date : m, '').split('-').reverse().join('.') + ').'); }
  } catch (e) { console.warn('YGO-Aktualisierung', e); }
  yFetching = false; return got;
}
/* ---- Yu-Gi-Oh!: Set-Nummer (z. B. LOB-DE005, SDK-G001, MP19-EN050) oder 8-stelliger Passcode ---- */
const yFix = s => s.replace(/O/g, '0').replace(/[IL|]/g, '1').replace(/S/g, '5').replace(/B/g, '8').replace(/Z/g, '2');
function yParse(text) {
  const D = DB.ygo, T = text.toUpperCase().replace(/[–—_~]/g, '-').replace(/[|\\]/g, ' ');
  const found = new Map(); let m, lang = '';
  const add = (code, mid) => { const ps = D.byCode.get(code); if (!ps) return false; for (const p of ps) found.set(p.code + '|' + p.rar + '|' + p.set.id, p); if (/^(DE|G)/.test(mid)) lang = 'Deutsch'; else if (!lang) lang = 'Englisch'; return true; };
  // Set-Kürzel - [Sprachbuchstaben] Nummer; O/0, I/1 usw. werden in der Nummer verziehen, alle Aufteilungen werden probiert
  const re = /\b([A-Z0-9]{2,5})\s?-\s?([A-Z0-9]{2,8})\b/g;
  while ((m = re.exec(T))) {
    const pres = [m[1]]; if (/[0O]/.test(m[1])) pres.push(m[1].replace(/0/g, 'O'), m[1].replace(/O/g, '0'));
    const tok = m[2]; let ok = false;
    for (const pre of pres) {
      for (let k = Math.min(4, tok.length - 2); k >= 0 && !ok; k--) {
        const mid = tok.slice(0, k); if (!/^[A-Z]*$/.test(mid)) continue;
        const tail = tok.slice(k);
        for (const t of [yFix(tail), tail.length > 3 ? yFix(tail.slice(0, 3)) + tail.slice(3) : null]) if (t && /^[A-Z]?\d{2,3}[A-Z]?$/.test(t) && add(pre + '-' + mid + t, mid)) { ok = true; break; }
      }
      if (ok) break;
    }
  }
  // Passcode (8 Ziffern unten links) grenzt die Karte ein oder ersetzt die Set-Nummer
  const pws = (T.replace(/O/g, '0').match(/\b\d{7,8}\b/g) || []).map(Number).filter(n => D.byPw.has(n));
  let ps = [...found.values()];
  if (ps.length && pws.length) {
    const cs = new Set(pws.map(n => D.byPw.get(n).i)), f = ps.filter(p => cs.has(p.card.i));
    if (f.length) ps = f;
    else { // Nummer und Passcode widersprechen sich: dem Passcode glauben, möglichst im selben Set
      const pre = new Set(ps.map(p => p.code.replace(/\d+[A-Z]?$/, ''))), all = [...cs].flatMap(i => D.byCard.get(i) || []), same = all.filter(p => pre.has(p.code.replace(/\d+[A-Z]?$/, '')));
      ps = same.length ? same : [];
    }
  }
  let list = ps.map(hitFromY);
  if (!list.length) for (const n of pws) list.push(...(D.byCard.get(D.byPw.get(n).i) || []).map(hitFromY).sort(byDate));
  return { list, sure: list.length === 1 ? list[0] : null, lang };
}
const byDate = (a, b) => (b.date || '').localeCompare(a.date || '');
/* ---- One Piece: Kartennummer lesen (z. B. OP01-001, ST10-005, EB02-010, P-042) ---- */
function oParse(text) {
  const D = DB.op;
  let T = text.toUpperCase().replace(/[|\\]/g, ' ').replace(/[–—_]/g, '-').replace(/\b0P(?=[\dO])/g, 'OP').replace(/\b5T(?=[\dO])/g, 'ST').replace(/\bE8(?=[\dO])/g, 'EB');
  for (let k = 0; k < 3; k++) T = T.replace(/(?<=(?:OP|ST|EB|PRB|P|-|\d))O(?=[\dO-])|(?<=\d)O/g, '0');
  const bases = new Set(); let m;
  const re = /\b(OP|ST|EB|PRB)\s?-?\s?(\d{2})\s?-\s?(\d{3})\b/g;
  while ((m = re.exec(T))) bases.add(m[1] + m[2] + '-' + m[3]);
  const re2 = /\bP\s?-\s?(\d{3})\b/g; while ((m = re2.exec(T))) bases.add('P-' + m[1]);
  if (!bases.size) { const re3 = /\b(OP|ST|EB|PRB)\s?(\d{2})\s?(\d{3})\b/g; while ((m = re3.exec(T))) bases.add(m[1] + m[2] + '-' + m[3]); }
  let list = []; for (const b of bases) list.push(...(D.byBaseP.get(b) || []).map(hitFromO));
  list.sort((a, b) => (a.alt - b.alt) || a.uid.localeCompare(b.uid));
  return { list, sure: list.length === 1 ? list[0] : null, lang: '' };
}

/* ---- Pokémon: Nummer lesen ---- */
function pMatch(pre, n, total, code) {
  const D = DB.pkmn;
  let list = (D.byTotal.get(total) || []).filter(c => c.num === n && (pre ? c.pre === pre : !c.pre));
  if (!list.length && !pre) list = (D.byTotal.get(total) || []).filter(c => c.num === n);
  let hits = list.map(hitFromP).sort(byDate);
  if (code) { const best = hits.filter(h => h.setcode.toUpperCase() === code); if (best.length) hits = best; }
  return hits;
}
function pParse(text) {
  const D = DB.pkmn;
  const T = text.toUpperCase().replace(/[|\\]/g, '/').replace(/O(?=\d)|(?<=\d)O/g, '0');
  const tokens = T.match(/\b[A-Z0-9]{2,4}\b/g) || [];
  const code = tokens.find(t => /^[A-Z][A-Z0-9]{1,3}$/.test(t) && D.codes.has(t)) || '';
  const lang = tokens.map(t => LANGCODE[t]).find(Boolean) || '';
  let found = [];
  const re = /([A-Z]{0,3})\s?(\d{1,3})\s?\/\s?(?:[A-Z]{0,3})\s?(\d{2,3})/g; let m;
  while ((m = re.exec(T))) found.push(...pMatch(['TG', 'GG', 'SV', 'RC', 'H'].includes(m[1]) ? m[1] : '', +m[2], +m[3], code));
  if (!found.length) for (const run of T.match(/\d{5,7}/g) || []) for (let i = 1; i < run.length - 1; i++) {
    if (!'17'.includes(run[i])) continue;
    const a = +run.slice(0, i), b = +run.slice(i + 1);
    if (b >= 20 && a >= 1 && a <= b + 120 && D.byTotal.has(b)) found.push(...pMatch('', a, b, code));
  }
  const seen = new Set(); found = found.filter(h => !seen.has(h.uid) && seen.add(h.uid));
  return { list: found, sure: found.length === 1 ? found[0] : null, lang };
}
/* Sprache aus dem gelesenen Namen: ähnelt er eher dem deutschen oder dem englischen Namen? */
function langFromTitle(title, h) {
  const t = norm(title); if (t.length < 3 || !h || !h.de || !h.en || norm(h.de) === norm(h.en)) return '';
  const sim = s2 => { const b = norm(s2); let best = 0; for (const line of title.split('\n')) { const a = norm(line); if (a.length >= 3) best = Math.max(best, 1 - lev(a, b) / Math.max(a.length, b.length)); } return best; };
  const de = sim(h.de), en = sim(h.en);
  if (Math.max(de, en) < 0.55 || Math.abs(de - en) < 0.1) return '';
  return de > en ? 'Deutsch' : 'Englisch';
}

/* ---- Magic: Name + Set-Kürzel lesen ---- */
function lev(a, b) {
  if (a === b) return 0; const m = a.length, n = b.length; if (!m || !n) return m || n;
  let prev = Array.from({ length: n + 1 }, (_, j) => j), cur = new Array(n + 1);
  for (let i = 1; i <= m; i++) { cur[0] = i; for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); [prev, cur] = [cur, prev]; }
  return prev[n];
}
function fuzzyName(line) {
  const D = DB.mtg, q = norm(line); if (q.length < 3) return null;
  const t = '  ' + q + ' ', cnt = new Map();
  for (let k = 0; k < t.length - 2; k++) { const a = D.tri.get(t.slice(k, k + 3)); if (a) for (const i of a) cnt.set(i, (cnt.get(i) || 0) + 1); }
  let best = null;
  for (const [i] of [...cnt].sort((a, b) => b[1] - a[1]).slice(0, 40)) {
    const n = D.names[i];
    for (const [s, lang] of [[n.ne, 'en'], [n.nd, 'de']]) {
      if (!s) continue;
      const score = 1 - lev(q, s) / Math.max(q.length, s.length);
      if (!best || score > best.score) best = { i, score, lang };
    }
  }
  return best && best.score >= 0.72 ? best : null;
}
function mParse(title, bottom) {
  const D = DB.mtg;
  const T = (bottom + '\n' + title).toUpperCase().replace(/[•·*.]/g, ' ');
  const tokens = T.match(/\b[A-Z0-9]{2,5}\b/g) || [];
  const code = tokens.find(t => /[A-Z]/.test(t) && t.length >= 3 && D.codes.has(t)) || '';
  let lang = tokens.map(t => LANGCODE[t]).find(Boolean) || '';
  const nums = [...T.matchAll(/\b(\d{1,4})(?:\s*\/\s*\d{1,4})?\b/g)].map(m => parseInt(m[1], 10)).filter(n => n > 0 && n < 2000);
  let name = null;
  for (const line of title.split('\n')) { const f = fuzzyName(line.replace(/[0-9{}()]/g, ' ').trim()); if (f && (!name || f.score > name.score)) name = f; }
  let list = [], sure = null;
  if (code) {
    const inSet = D.bySet.get(code) || [], byNum = inSet.filter(p => nums.includes(p.num));
    if (name) { const both = byNum.filter(p => p.ni === name.i); list = both.length ? both : inSet.filter(p => p.ni === name.i); }
    if (!list.length && byNum.length && (!name || byNum.length === 1)) list = byNum;
    if (list.length === 1) sure = list[0];
  }
  if (!list.length && name) {
    list = (D.byName.get(name.i) || []).slice();
    if (list.length === 1) sure = list[0];
  }
  if (name && !lang) { const n = D.names[name.i]; if (name.lang === 'de') lang = 'Deutsch'; else if (n.de && norm(n.de) !== n.ne) lang = 'Englisch'; }
  const hits = list.map(hitFromM).sort(byDate);
  if (code) hits.sort((a, b) => (b.setcode === code) - (a.setcode === code));
  return { list: hits, sure: sure ? hitFromM(sure) : null, lang, name: name ? { i: name.i, label: (lang === 'Englisch' ? D.names[name.i].en : (D.names[name.i].de || D.names[name.i].en)) } : null, code };
}

/* ================= Sammlung (auf dem Gerät) ================= */
const COLL = {};
function coll(g = game) {
  if (!COLL[g]) { try { COLL[g] = JSON.parse(localStorage.getItem(GAMES[g].store) || '{}'); } catch { COLL[g] = {}; } }
  return COLL[g];
}
function persist(g = game) { try { localStorage.setItem(GAMES[g].store, JSON.stringify(coll(g))); } catch { msg('Speichern auf dem Gerät ging nicht (Speicher voll?).', true); } }
/* Decks: je Spiel eine Liste {id, name, cards:{key:{anzahl, name, setcode, nummer, name_en}}} */
const DECKS = {};
function decks(g = game) {
  if (!DECKS[g]) { try { DECKS[g] = JSON.parse(localStorage.getItem('kb_decks_' + g) || '[]'); } catch { DECKS[g] = []; } }
  return DECKS[g];
}
function persistDecks(g = game) { if (g === 'mtg') tokSyncAll(); try { localStorage.setItem('kb_decks_' + g, JSON.stringify(decks(g))); } catch { msg('Speichern auf dem Gerät ging nicht.', true); } }
/* ---------- Magic-Token: eigene Gruppe je Deck, zählt nicht mit; wird aus den Karten automatisch ergänzt ---------- */
let TOK = null, tokLoading = null;
function loadTok() {
  if (TOK) return Promise.resolve(TOK);
  return tokLoading ||= fetch('data/magic_tokens.json?v=1').then(r => r.json()).then(j => { TOK = j; return j; }).catch(() => { tokLoading = null; return null; });
}
const tokKey = t => [t[0], t[3], t[4], t[1]].join('|');
function tokSync(d) {
  if (!TOK) return false;
  const need = new Map();
  for (const [, c] of allEntries(d)) {
    const nm = String(c.name_en || c.name || '').split(' // ')[0];
    for (const i of TOK.c[nm] || []) { const t = TOK.t[i], k = tokKey(t); if (!need.has(k)) need.set(k, { t, src: new Set() }); need.get(k).src.add(c.name || nm); }
  }
  d.tok ||= {}; const off = new Set(d.tokOff || []); let ch = false;
  for (const [k, { t, src }] of need) {
    const e = d.tok[k];
    if (e) { const s2 = [...src].sort(); if (e.auto && String(e.src) !== String(s2)) { e.src = s2; ch = true; } continue; }
    if (off.has(k)) continue;
    d.tok[k] = { name: t[0], typ: t[1], txt: t[2], pt: t[3], col: t[4], sid: t[5], set: t[6], anzahl: 1, auto: true, src: [...src].sort() }; ch = true;
  }
  for (const [k, e] of Object.entries(d.tok)) if (e.auto && !need.has(k)) { delete d.tok[k]; ch = true; }
  if (d.tokOff) d.tokOff = d.tokOff.filter(k => need.has(k)); // Ausgeblendete vergessen, wenn die Karte weg ist
  return ch;
}
function tokSyncAll() { if (!TOK) return false; let ch = false; for (const d of decks('mtg')) ch = tokSync(d) || ch; return ch; }
const tokN = d => Object.values(d.tok || {}).reduce((s, t) => s + t.anzahl, 0);
const tokTyp = t => String(t).replace(/^Token Artifact Creature/, 'Artefaktkreatur-Token').replace(/^Token Enchantment Creature/, 'Verzauberungskreatur-Token').replace(/^Token Legendary Creature/, 'Legendärer Kreatur-Token').replace(/^Token Creature/, 'Kreatur-Token').replace(/^Token Artifact/, 'Artefakt-Token').replace(/^Token Enchantment/, 'Verzauberungs-Token').replace(/^Token Legendary Artifact/, 'Legendärer Artefakt-Token').replace(/^Token/, 'Token').replace(/^Emblem/, 'Emblem');
const activeDeck = () => decks().find(d => d.id === $('optDeck').value) || null;
function deckAdd(d, k, c, n = 1) {
  const e = d.cards[k] || { anzahl: 0, name: c.name, name_en: c.name_en, setcode: c.setcode, nummer: c.nummer, edition: c.edition, ...(c.uid ? { uid: c.uid } : {}), ...(c.sprache ? { sprache: c.sprache } : {}) };
  e.anzahl += n; d.cards[k] = e;
}
let lastAdd = null, lastLang = '';
const langPref = () => $('optLang').value === 'auto' ? (lastLang || 'Deutsch') : $('optLang').value;
function addCard(h, opts = {}) {
  const lang = opts.lang || (game === 'ygo' && h.plang && $('optLang').value === 'auto' ? h.plang : langPref());
  const variante = opts.variante || (game === 'op' && h.alt ? 'Parallel' : (game === 'op' && $('optVar').value === 'Parallel' ? 'Normal' : $('optVar').value));
  const name = (lang === 'Deutsch' && h.de) ? h.de : (h.en || h.de);
  const c = { uid: h.uid, name, name_en: h.en, name_de: h.de, edition: h.edition, edition_en: h.edition_en, setcode: h.setcode, serie: h.serie, nummer: h.nummer, seltenheit: h.seltenheit, variante, sprache: lang };
  const k = keyOf(c), C = coll(), old = C[k]?.anzahl || 0;
  C[k] = { ...c, anzahl: old + 1, geaendert: Date.now() };
  persist();
  let d = activeDeck(), blocked = '';
  if (d && (blocked = ruleBlock(d, c))) d = null;
  if (d) { deckAdd(d, k, c); persistDecks(); }
  lastAdd = { g: game, k, old, deck: d?.id || null };
  $('toastTxt').textContent = '✓ ' + name + ' (' + (h.setcode && !String(h.nummer).startsWith(h.setcode) ? h.setcode + ' ' : '') + h.nummer + ')' + (old ? ' – jetzt ' + (old + 1) + '×' : ' eingetragen') + (d ? ' · auch in „' + d.name + '“' : '') + (blocked ? ' · nicht ins Deck: ' + blocked : '');
  $('toast').hidden = false; $('btnUndo').disabled = false;
  if ($('optSound').checked) feedback();
  renderColl(); renderDecks();
  if ($('optPrice').checked && navigator.onLine) {
    const g0 = game, txt = $('toastTxt').textContent;
    fetchPrice(g0, C[k]).then(pr => {
      if (!pr) return; const C2 = coll(g0); if (!C2[k]) return;
      Object.assign(C2[k], pr); persist(g0); if (g0 === game) { renderColl(); renderDecks(); }
      if (pr.preis != null && $('toastTxt').textContent === txt) $('toastTxt').textContent = txt + ' · ' + eur(pr.preis);
    });
  }
}
$('btnUndo').addEventListener('click', () => {
  if (!lastAdd) return;
  const C = coll(lastAdd.g);
  if (lastAdd.old) C[lastAdd.k].anzahl = lastAdd.old; else delete C[lastAdd.k];
  persist(lastAdd.g);
  const d = decks(lastAdd.g).find(x => x.id === lastAdd.deck);
  if (d && d.cards[lastAdd.k]) { if (--d.cards[lastAdd.k].anzahl < 1) delete d.cards[lastAdd.k]; persistDecks(lastAdd.g); }
  lastAdd = null;
  $('toastTxt').textContent = 'Rückgängig gemacht.'; $('btnUndo').disabled = true; renderColl(); renderDecks();
});
let actx;
function feedback() {
  try { navigator.vibrate?.(70); } catch {}
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    const o = actx.createOscillator(), g = actx.createGain();
    o.frequency.value = 880; g.gain.setValueAtTime(.15, actx.currentTime); g.gain.exponentialRampToValueAtTime(.001, actx.currentTime + .15);
    o.connect(g).connect(actx.destination); o.start(); o.stop(actx.currentTime + .16);
  } catch {}
}

/* ================= Preise (Cardmarket über TCGdex bzw. Scryfall) ================= */
const eur = v => v == null ? '–' : v.toLocaleString('de-DE', { style: 'currency', currency: 'EUR' });
function uidOf(g, c) {
  if (c.uid) return c.uid;
  const D = DB[g]; if (!D) return '';
  if (g === 'mtg') return c.setcode && c.nummer ? c.setcode + ':' + c.nummer : '';
  if (g === 'op') return c.nummer || '';
  if (g === 'ygo') return c.nummer || '';
  const hit = D.cards.find(x => (x.set.de || x.set.en) === c.edition && hitFromP(x).nummer === c.nummer);
  return hit ? hit.set.id + ':' + hit.id : '';
}
/* schlichter Such-Link ohne Werbe- und Weiterleitungsanhängsel */
function cmLink(g, c) {
  const name = String(c.name_en || c.name || '').replace(/\s+/g, ' ').trim();
  return 'https://www.cardmarket.com/de/' + ({ mtg: 'Magic', pkmn: 'Pokemon', op: 'OnePiece', ygo: 'YuGiOh' })[g] + '/Products/Search?searchString=' + encodeURIComponent(g === 'op' ? (c.nummer || name) : name);
}
async function getJSON(url) { const r = await fetch(url, { headers: { Accept: 'application/json' } }); if (!r.ok) throw new Error(r.status); return r.json(); }
async function fetchPrice(g, c) {
  try {
    if (g === 'op') return null;
    if (g === 'ygo') {
      const x = ygoCardOf(c); if (!x?.pw) return null;
      const j = await getJSON('https://db.ygoprodeck.com/api/v7/cardinfo.php?id=' + x.pw);
      const v = parseFloat(j?.data?.[0]?.card_prices?.[0]?.cardmarket_price);
      return { uid: c.uid || '', preis: v > 0 ? v : null, preis_datum: Date.now(), preis_link: cmLink('ygo', c) };
    }
    const uid = uidOf(g, c); if (!uid) return null;
    const [a, b] = uid.split(':');
    if (g === 'pkmn') {
      let j; try { j = await getJSON('https://api.tcgdex.net/v2/' + (c.sprache === 'Englisch' ? 'en' : 'de') + '/cards/' + encodeURIComponent(a + '-' + b)); }
      catch { j = await getJSON('https://api.tcgdex.net/v2/en/cards/' + encodeURIComponent(a + '-' + b)); }
      const cm = j?.pricing?.cardmarket || {}, holo = /Holo/.test(c.variante || '');
      const pick = (...ks) => { for (const key of ks) if (typeof cm[key] === 'number' && cm[key] > 0) return cm[key]; return null; };
      const preis = holo ? pick('trend-holo', 'avg30-holo', 'avg-holo', 'trend', 'avg30') : pick('trend', 'avg30', 'avg', 'trend-holo', 'avg30-holo');
      return { uid, preis, preis_datum: Date.now(), preis_link: cmLink('pkmn', c) };
    }
    const j = await getJSON('https://api.scryfall.com/cards/' + encodeURIComponent(a.toLowerCase()) + '/' + encodeURIComponent(b));
    const pr = j.prices || {}, num = v => (v == null ? null : parseFloat(v));
    const preis = c.variante === 'Etched Foil' ? num(pr.eur_etched ?? pr.eur_foil) : c.variante === 'Foil' ? num(pr.eur_foil ?? pr.eur) : num(pr.eur ?? pr.eur_foil);
    return { uid, preis, preis_datum: Date.now(), preis_link: cmLink('mtg', c) };
  } catch { return null; }
}
let priceRun = false;
$('btnPrices').addEventListener('click', async () => {
  if (priceRun) { priceRun = false; return; }
  if (game === 'op') { $('priceMsg').textContent = 'Für One Piece gibt es leider noch keine kostenlose Preisquelle.'; return; }
  if (!navigator.onLine) { $('priceMsg').textContent = 'Keine Internetverbindung.'; return; }
  const g = game; await loadDB(g);
  const C = coll(g), keys = Object.keys(C);
  priceRun = true; $('btnPrices').textContent = 'Stopp';
  let ok = 0;
  for (let i = 0; i < keys.length && priceRun; i++) {
    $('priceMsg').textContent = 'Lade Preise … ' + (i + 1) + ' von ' + keys.length;
    const pr = await fetchPrice(g, C[keys[i]]);
    if (pr) { Object.assign(C[keys[i]], pr); ok++; }
    if (i % 10 === 9) { persist(g); renderColl(); }
    await sleep(g === 'mtg' ? 110 : 60);
  }
  persist(g); renderColl(); renderDecks();
  priceRun = false; $('btnPrices').textContent = 'Preise aktualisieren';
  $('priceMsg').textContent = ok + ' Preise geladen (' + new Date().toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' }) + ').';
});

/* ================= Anzeige ================= */
function msg(t, err) { $('msg').textContent = t; $('msg').style.color = err ? 'var(--hot)' : ''; }
function status(t) { $('status').textContent = t; }
function hitHTML(h, i) {
  const lang = langPref(), show = (lang === 'Deutsch' && h.de) ? h.de : (h.en || h.de);
  const other = show !== h.en && h.en ? ' <small style="display:inline">(' + esc(h.en) + ')</small>' : '';
  return `<button class="hit" data-h="${i}"><span class="nr">${h.setcode && !String(h.nummer).startsWith(h.setcode) ? esc(h.setcode) + '<br>' : ''}${esc(h.nummer)}</span>
    <span>${esc(show)}${other}<small>${esc([h.edition, h.year, h.seltenheit].filter(Boolean).join(' · '))}</small></span><span class="plus" aria-hidden="true">+</span></button>`;
}
let hitList = [], foundList = [];
let swapHits = false;
function showHits(list, note) {
  if (!list.length) swapHits = false;
  hitList = list;
  $('hits').innerHTML = (note ? `<div class="muted">${esc(note)}</div>` : '') + list.slice(0, 20).map(hitHTML).join('') + (list.length && !swapHits ? '<button id="btnNone">Keine davon – weiter scannen</button>' : '');
}
$('hits').addEventListener('click', e => {
  if (e.target.id === 'btnNone') { resetScan(); return; }
  const b = e.target.closest('[data-h]'); if (!b) return;
  const h = hitList[+b.dataset.h];
  if (swapHits) { swapHits = false; if (lastAdd) $('btnUndo').click(); addCard(h); addedUid = h?.uid || addedUid; addedEn = h?.en || addedEn; showHits([]); return; } // Seltenheit tauschen, Scan läuft weiter
  addCard(h); addedUid = h?.uid || addedUid; resetScan(true); $('cam').scrollIntoView({ behavior: 'smooth' });
});
$('found').addEventListener('click', e => { const b = e.target.closest('[data-h]'); if (b) addCard(foundList[+b.dataset.h]); });

/* Suche */
let ft;
$('find').addEventListener('input', () => { clearTimeout(ft); ft = setTimeout(doFind, 220); });
function doFind() {
  const raw = $('find').value.trim(), D = DB[game];
  if (!D || raw.length < 2) { $('found').innerHTML = ''; foundList = []; return; }
  let res = [];
  if (game === 'pkmn') {
    const m = raw.toLowerCase().match(/^([a-z]{0,3})\s*(\d{1,3})\s*\/\s*(\d{1,3})$/);
    if (m) res = pMatch(m[1].toUpperCase(), +m[2], +m[3], m[1].toUpperCase());
    else { const w = raw.toLowerCase().split(/\s+/); res = D.cards.filter(c => { const s = (c.de + ' ' + c.en + ' ' + c.set.de + ' ' + c.set.en + ' ' + c.set.code + ' ' + c.id).toLowerCase(); return w.every(x => s.includes(x)); }).map(hitFromP).sort(byDate); }
  } else if (game === 'ygo') {
    const U = raw.toUpperCase().replace(/\s+/g, '');
    if (D.byCode.has(U)) res = D.byCode.get(U).map(hitFromY);
    else if (/^\d{7,8}$/.test(U) && D.byPw.has(+U)) res = (D.byCard.get(D.byPw.get(+U).i) || []).map(hitFromY).sort(byDate);
    else if (D.codes.has(U)) { const sts = D.sets.filter(st => st.code === U); for (const st of sts) res.push(...(D.bySet.get(st.id) || []).map(hitFromY)); res.sort((a, b) => a.nummer.localeCompare(b.nummer)); }
    else {
      const w = raw.split(/\s+/).map(norm).filter(Boolean);
      const cs = D.cards.filter(c => w.every(x => c.nameHay.includes(x))).sort((a, b) => Math.min(a.en.length, (a.de || a.en).length) - Math.min(b.en.length, (b.de || b.en).length)).slice(0, 12);
      const de = langPref() === 'Deutsch';
      for (const c of cs) res.push(...(D.byCard.get(c.i) || []).filter(p => (p.lang === 'D') === de).map(hitFromY).sort(byDate), ...(D.byCard.get(c.i) || []).filter(p => (p.lang === 'D') !== de).map(hitFromY).sort(byDate));
    }
  } else if (game === 'op') {
    const U = raw.toUpperCase().replace(/\s+/g, ''), m = U.match(/^(OP|ST|EB|PRB|P)(\d{2})?-?(\d{3})$/);
    if (m) res = (D.byBaseP.get(m[1] + (m[2] || '') + '-' + m[3]) || []).map(hitFromO);
    else if (D.codes.has(U)) res = (D.bySet.get(U) || []).slice().sort((a, b) => a.fid.localeCompare(b.fid)).map(hitFromO);
    else { const w = raw.toLowerCase().split(/\s+/); res = D.prints.filter(p => { const s = (p.card.en + ' ' + p.card.jp + ' ' + p.set.en + ' ' + p.set.jp + ' ' + p.fid).toLowerCase(); return w.every(x => s.includes(x)); }).map(hitFromO); }
  } else {
    const U = raw.toUpperCase(), m = U.match(/^([A-Z0-9]{2,5})\s+(\d{1,4}[A-Z]?)$/);
    if (m && D.codes.has(m[1])) res = (D.bySet.get(m[1]) || []).filter(p => p.num === parseInt(m[2], 10)).map(hitFromM);
    else if (/^[A-Z0-9]{3,5}$/.test(U) && D.codes.has(U)) res = (D.bySet.get(U) || []).slice().sort((a, b) => a.num - b.num).map(hitFromM);
    else {
      const q = norm(raw), ids = [];
      D.names.forEach((n, i) => { if (n.ne.includes(q) || (n.nd && n.nd.includes(q))) ids.push(i); });
      if (!ids.length) { const f = fuzzyName(raw); if (f) ids.push(f.i); }
      ids.sort((a, b) => Math.min(D.names[a].ne.length, D.names[a].nd.length || 99) - Math.min(D.names[b].ne.length, D.names[b].nd.length || 99));
      for (const i of ids.slice(0, 15)) res.push(...(D.byName.get(i) || []).map(hitFromM).sort(byDate));
    }
  }
  foundList = res.slice(0, 50);
  $('found').innerHTML = foundList.length ? foundList.map(hitHTML).join('') + (res.length > 50 ? `<div class="muted">${res.length - 50} weitere – genauer suchen.</div>` : '') : '<div class="muted">Nichts gefunden.</div>';
}

/* Sammlung anzeigen */
function priceHTML(c) {
  if (c.preis == null) return '';
  const url = cmLink(game, c);
  const link = ` · <a href="${esc(url)}" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer">Cardmarket ↗</a> · <button class="linkcopy" data-url="${esc(url)}">Link kopieren</button>`;
  return `<br><span class="price">${eur(c.preis)}${c.anzahl > 1 ? ' · zus. ' + eur(c.preis * c.anzahl) : ''}${link}</span>`;
}
const nrVal = s => { const m = String(s).match(/\d+/); return m ? +m[0] : 1e9; };
function renderColl() {
  const C = coll(), all = Object.entries(C).map(([id, d]) => ({ id, ...d })), adeck = activeDeck();
  const groups = new Map();
  for (const c of all) { const g = c.edition || c.edition_en || 'Unbekannte Edition'; if (!groups.has(g)) groups.set(g, []); groups.get(g).push(c); }
  const tot = all.reduce((s, c) => s + (+c.anzahl || 0), 0);
  const val = all.reduce((s, c) => s + (c.preis != null ? c.preis * (+c.anzahl || 0) : 0), 0), priced = all.filter(c => c.preis != null).length;
  $('sValue').textContent = priced ? eur(val) + ' (Cardmarket-Trend, ' + priced + ' von ' + all.length + ' Karten mit Preis)' : 'noch keine Preise geladen'; $('navColl').textContent = tot ? '(' + tot + ')' : '';
  $('sTotal').textContent = tot; $('sUnique').textContent = all.length; $('sSets').textContent = groups.size;
  const q = $('q').value.trim().toLowerCase(), so = $('sort').value;
  const match = c => !q || [c.name, c.name_en, c.name_de, c.edition, c.nummer, c.setcode].join(' ').toLowerCase().includes(q);
  const sorter = { nr: (a, b) => nrVal(a.nummer) - nrVal(b.nummer), name: (a, b) => String(a.name).localeCompare(String(b.name), 'de'), qty: (a, b) => b.anzahl - a.anzahl }[so];
  const html = [...groups].sort((a, b) => a[0].localeCompare(b[0], 'de')).map(([g, cs]) => {
    const shown = cs.filter(match).sort(sorter); if (!shown.length) return '';
    return `<div class="set"><h3><span>${esc(g)}</span><small>${cs.length} verschiedene · ${cs.reduce((s, c) => s + (+c.anzahl || 0), 0)} Karten</small></h3>
      ${shown.map(c => `<div class="card" data-id="${esc(c.id)}"><span class="nr">${esc(c.nummer || '–')}</span>
        <span><span class="nm">${esc(c.name)}</span><br><span class="muted">${esc([c.variante, c.sprache, c.seltenheit].filter(Boolean).join(' · '))}</span>${priceHTML(c)}</span>
        <span class="step"><button data-a="-1" aria-label="eine weniger">−</button><output>${esc(c.anzahl)}</output><button data-a="1" aria-label="eine mehr">+</button><button class="del" data-a="del" aria-label="löschen">✕</button>${adeck ? '<button class="toDeck" data-a="deck" aria-label="ins Deck">→ Deck</button>' : ''}</span></div>`).join('')}</div>`;
  }).join('');
  if (!$('viewSet').hidden) renderSetView();
  $('list').innerHTML = html || `<p class="muted">${all.length ? 'Nichts gefunden.' : 'Noch keine Karten. Kamera starten und die erste Karte in den Rahmen halten.'}</p>`;
}
$('list').addEventListener('click', async e => {
  const b = e.target.closest('.linkcopy'); if (!b) return;
  try { await navigator.clipboard.writeText(b.dataset.url); b.textContent = 'kopiert ✓'; } catch { b.textContent = 'ging nicht'; }
  setTimeout(() => b.textContent = 'Link kopieren', 1500);
});
$('q').addEventListener('input', renderColl);
$('collReset').addEventListener('click', () => { $('q').value = ''; $('sort').value = 'nr'; $('onlyMissing').checked = false; renderColl(); if (!$('viewSet').hidden) renderSetView(); });
$('sort').addEventListener('change', renderColl);
$('list').addEventListener('click', e => {
  const b = e.target.closest('button[data-a]'); if (!b) return;
  const id = b.closest('.card').dataset.id, C = coll(); if (!C[id]) return;
  if (b.dataset.a === 'deck') { const d = activeDeck(); if (d) { deckAdd(d, id, C[id]); persistDecks(); if (C[id].anzahl < deckNeed(id)) { C[id].anzahl = deckNeed(id); persist(); renderColl(); } renderDecks(); b.textContent = '✓'; setTimeout(() => b.textContent = '→ Deck', 900); } return; }
  if (b.dataset.a === 'del') {
    if (!b.classList.contains('sure')) { b.classList.add('sure'); b.textContent = 'Löschen?'; setTimeout(() => { b.classList.remove('sure'); b.textContent = '✕'; }, 3000); return; }
    delete C[id];
  } else {
    const n = (+C[id].anzahl || 0) + +b.dataset.a;
    if (n < 1) { const d = b.parentElement.querySelector('.del'); d.classList.add('sure'); d.textContent = 'Löschen?'; return; }
    C[id].anzahl = n;
  }
  persist(); renderColl();
});

/* Edition prüfen: alle Karten einer Edition, vorhandene und fehlende */
function setsOf(g = game) {
  const D = DB[g]; if (!D) return [];
  if (g === 'op') return D.sets.map(st => ({ id: st.code, label: st.en || st.jp, alt: st.jp, code: st.code, date: '' }));
  if (g === 'ygo') return D.sets.map(st => ({ id: st.id, label: langPref() === 'Englisch' ? st.en : st.de, alt: st.en, code: st.code, date: st.date || '' }));
  return g === 'pkmn' ? D.sets.map(st => ({ id: st.id, label: st.de || st.en, alt: st.en, code: st.code || '', date: st.date || '', n: st.n }))
    : D.sets.map(st => ({ id: st.code, label: st.de || st.en, alt: st.en, code: st.code, date: st.date || '' }));
}
function fillSetPick() {
  const all = setsOf(), C = Object.values(coll()), keep = $('setPick').value;
  const owned = new Set(C.map(c => (c.setcode || '') + '|' + (c.edition || '')));
  const mine = all.filter(st => owned.has(st.code + '|' + st.label) || C.some(c => c.setcode && c.setcode === st.code && game !== 'pkmn') || C.some(c => c.edition === st.label));
  const rest = all.filter(st => !mine.includes(st)).sort((a, b) => b.date.localeCompare(a.date));
  const opt = st => `<option value="${esc(st.id)}">${esc(st.label)}${st.code ? ' (' + esc(st.code) + ')' : ''}${st.date ? ' · ' + esc(st.date.slice(0, 4)) : ''}</option>`;
  $('setPick').innerHTML = (mine.length ? '<optgroup label="Aus meiner Sammlung">' + mine.sort((a, b) => a.label.localeCompare(b.label, 'de')).map(opt).join('') + '</optgroup>' : '') + '<optgroup label="Alle Editionen">' + rest.map(opt).join('') + '</optgroup>';
  if (keep && all.some(st => st.id === keep)) $('setPick').value = keep;
}
function renderSetView() {
  const D = DB[game], id = $('setPick').value; if (!D || !id) { $('setView').innerHTML = ''; return; }
  const hits = game === 'pkmn' ? D.cards.filter(c => c.set.id === id).map(hitFromP) : game === 'op' ? (D.bySet.get(id) || []).map(hitFromO) : game === 'ygo' ? (D.bySet.get(id) || []).filter(p => (p.lang === 'D') === (langPref() !== 'Englisch')).map(hitFromY) : (D.bySet.get(id) || []).map(hitFromM);
  hits.sort((a, b) => nrVal(a.nummer) - nrVal(b.nummer) || String(a.nummer).localeCompare(String(b.nummer)));
  const have = new Map();
  for (const c of Object.values(coll())) {
    const k = (game !== 'pkmn' ? c.setcode : c.edition) + '|' + c.nummer + (game === 'op' && c.variante === 'Parallel' ? '|p' : '');
    have.set(k, (have.get(k) || 0) + (+c.anzahl || 0));
  }
  const onlyMiss = $('onlyMissing').checked, lang = langPref();
  let got = 0;
  const rows = hits.map((h, i) => {
    const n = have.get((game !== 'pkmn' ? h.setcode : h.edition) + '|' + h.nummer + (h.alt ? '|p' : '')) || 0; if (n) got++;
    if (onlyMiss && n) return '';
    const name = (lang === 'Deutsch' && h.de) ? h.de : (h.en || h.de);
    return `<div class="card${n ? '' : ' miss'}"><span class="nr">${esc(h.nummer)}</span><span><span class="nm">${esc(name)}</span><br><span class="muted">${esc(h.seltenheit)}</span></span>
      <span>${n ? `<b class="own">${n}×</b>` : `<button class="toDeck" data-s="${i}">+ habe ich</button>`}</span></div>`;
  }).join('');
  setHits = hits;
  const pct = hits.length ? Math.round(got / hits.length * 100) : 0;
  $('setView').innerHTML = `<div class="prog2"><div><b>${got} von ${hits.length}</b> Karten dieser Edition · ${pct} %</div><div class="pbar"><i style="width:${pct}%"></i></div></div>` + (rows || '<p class="muted">Alle Karten dieser Edition vorhanden. 🎉</p>');
}
let setHits = [];
$('setView').addEventListener('click', e => { const b = e.target.closest('[data-s]'); if (b) { addCard(setHits[+b.dataset.s]); renderSetView(); } });
$('setPick').addEventListener('change', renderSetView);
$('onlyMissing').addEventListener('change', renderSetView);
for (const b of document.querySelectorAll('#viewTabs button')) b.addEventListener('click', () => setView(b.dataset.v));
function setView(v) {
  for (const b of document.querySelectorAll('#viewTabs button')) b.setAttribute('aria-pressed', b.dataset.v === v);
  $('viewList').hidden = v !== 'list'; $('viewSet').hidden = v !== 'set';
  if (v === 'set') { fillSetPick(); renderSetView(); }
}

/* Decks anzeigen */
function fillDeckPick(keep) {
  const v = keep ?? $('optDeck').value;
  $('optDeck').innerHTML = '<option value="">nur Sammlung</option>' + decks().map(d => `<option value="${esc(d.id)}">Sammlung + Deck „${esc(d.name)}“</option>`).join('') + '<option value="__new">+ Neues Deck anlegen …</option>';
  $('optDeck').value = decks().some(d => d.id === v) ? v : '';
  lastDeckPick = $('optDeck').value;
  document.body.classList.toggle('deckon', !!$('optDeck').value);
  $('navDecks').textContent = decks().length ? '(' + decks().length + ')' : '';
}
let lastDeckPick = '';
$('optDeck').addEventListener('change', () => {
  if ($('optDeck').value === '__new') { $('optDeck').value = lastDeckPick; $('quickDeck').hidden = false; $('quickDeckName').focus(); return; }
  lastDeckPick = $('optDeck').value; $('quickDeck').hidden = true;
  document.body.classList.toggle('deckon', !!lastDeckPick);
  renderDecks(); renderColl(); try { localStorage.setItem('kb_deck_' + game, lastDeckPick); } catch {}
});
function createDeck(name) {
  const d = { id: 'd' + Date.now().toString(36), name, cards: {}, format: ({ pkmn: 'standard', op: 'std', ygo: 'tcg' })[game] || '' };
  decks().push(d); persistDecks();
  fillDeckPick(d.id); try { localStorage.setItem('kb_deck_' + game, d.id); } catch {}
  renderDecks(); renderColl();
  return d;
}
$('btnQuickDeck').addEventListener('click', () => {
  const name = $('quickDeckName').value.trim(); if (!name) { $('quickDeckName').focus(); return; }
  createDeck(name); $('quickDeckName').value = ''; $('quickDeck').hidden = true;
  msg('Deck „' + name + '“ angelegt – gescannte Karten landen jetzt dort und in der Sammlung.');
});
$('quickDeckName').addEventListener('keydown', e => { if (e.key === 'Enter') $('btnQuickDeck').click(); });
$('btnNewDeck').addEventListener('click', () => {
  const name = $('newDeck').value.trim(); if (!name) { $('newDeck').focus(); return; }
  createDeck(name); $('newDeck').value = '';
});
$('newDeck').addEventListener('keydown', e => { if (e.key === 'Enter') $('btnNewDeck').click(); });
/* ================= Karteninfos je Spiel (für Decks und Deckbau) ================= */
const FORMATS_G = {
  mtg: { '': 'freies Deck', constructed: 'Konstruiert (60 Karten, max. 4 gleiche)', commander: 'Commander (100 Karten, je 1×, Farbidentität)' },
  pkmn: { '': 'freies Deck', standard: 'Standard (60 Karten, max. 4 gleiche, aktuelle Regulation-Zeichen)', expanded: 'Erweitert (60 Karten, ab Schwarz & Weiß)' },
  op: { '': 'freies Deck', std: 'Standard (1 Leader + 50 Karten, max. 4 gleiche, Leader-Farben)' },
  ygo: { '': 'freies Deck', basis: 'Ohne Bannliste (40–60 Main, max. 15 Extra und 15 Side, max. 3 gleiche)', tcg: 'TCG Advanced (aktuelle Bannliste)', goat: 'Goat (April 2005, Karten bis Sommer 2005)', edison: 'Edison (März 2010, Karten bis April 2010)' }
};
const FORMATS = FORMATS_G.mtg;
const oraFor = c => (ORA && c?.name_en) ? ORA.byEn.get(c.name_en) || null : null;
const isBasic = o => !!o && (/\bBasic\b/.test(o.tEn) || /A deck can have any number of cards named/i.test(o.xEn));
/* Pokémon-Texte (Typen, Attacken, Legalität) */
let PKO = null, pkLoading = null;
async function loadPkText() {
  if (PKO) return PKO;
  if (!pkLoading) pkLoading = (async () => {
    await loadDB('pkmn');
    if ($('bCount')) $('bCount').textContent = 'Lade Kartentexte (nur beim ersten Mal) …';
    const j = await (await fetch('data/pokemon_oracle.json')).json(), D = DB.pkmn, byUid = new Map();
    D.cards.forEach((c, i) => {
      byUid.set(c.set.id + ':' + c.id, i);
      const r = j.o[i]; if (!r) return;
      c.o = { cat: r[0], hp: r[1], types: r[2], stage: r[3], tt: r[4], et: r[5], reg: r[6], leg: r[7], ret: r[8], weak: r[9], xEn: r[10], xDe: r[11], evEn: r[12], evDe: r[13], sfx: r[14], serie: j.serie[c.set.id] || '' };
      c.hay = (r[10] + ' ' + r[11]).toLowerCase(); c.nameHay = norm(c.en) + ' ' + norm(c.de || '');
    });
    PKO = { byUid }; return PKO;
  })();
  try { return await pkLoading; } catch (e) { pkLoading = null; throw e; }
}
/* Yu-Gi-Oh!-Kartentexte (deutsch + englisch) */
let YGT = null, ygtLoading = null;
async function loadYgoText() {
  if (YGT) return YGT;
  if (!ygtLoading) ygtLoading = (async () => {
    await loadDB('ygo');
    if ($('bCount')) $('bCount').textContent = 'Lade Kartentexte (ca. 10 MB, nur beim ersten Mal) …';
    const j = await (await fetch('data/yugioh_text.json')).json();
    DB.ygo.cards.forEach((c, i) => { if (c.neu) return; const t = j.t[i] || ['', '']; c.txEn = t[0]; c.txDe = t[1]; c.hay = (t[0] + ' ' + t[1]).toLowerCase(); });
    YGT = true; return YGT;
  })();
  try { return await ygtLoading; } catch (e) { ygtLoading = null; throw e; }
}
async function loadText(g = game) { if (g === 'mtg') return loadOracle(); if (g === 'pkmn') return loadPkText(); if (g === 'ygo') return loadYgoText(); return loadDB('op'); }
const textReady = (g = game) => g === 'mtg' ? !!ORA : g === 'pkmn' ? !!PKO : g === 'ygo' ? !!YGT : !!DB.op;
const PT = { G: 'Pflanze', R: 'Feuer', W: 'Wasser', L: 'Elektro', P: 'Psycho', F: 'Kampf', D: 'Finsternis', M: 'Metall', Y: 'Fee', N: 'Drache', C: 'Farblos' };
const PT_EN = { Grass: 'G', Fire: 'R', Water: 'W', Lightning: 'L', Psychic: 'P', Fighting: 'F', Darkness: 'D', Metal: 'M', Fairy: 'Y', Dragon: 'N' };
const PSTAGE = { Basic: 'Basis', Stage1: 'Phase 1', Stage2: 'Phase 2', VMAX: 'VMAX', VSTAR: 'VSTAR', MEGA: 'Mega', BREAK: 'TURBO', 'LEVEL-UP': 'LV.X', 'V-UNION': 'V-UNION', RESTORED: 'Fossil', Baby: 'Baby' };
const PTT = { Supporter: 'Unterstützer', Item: 'Item', Tool: 'Ausrüstung', Stadium: 'Stadion' };
const OPC = { R: 'Rot', G: 'Grün', U: 'Blau', P: 'Lila', K: 'Schwarz', Y: 'Gelb' };
const OPCAT = { L: 'Leader', C: 'Charakter', E: 'Event', S: 'Stage' };
function pkCardOf(c) {
  if (!DB.pkmn) return null;
  const uid = c.uid || uidOf('pkmn', c); if (!uid) return null;
  const i = PKO?.byUid.get(uid); if (i != null) return DB.pkmn.cards[i];
  const [s, id] = uid.split(':'); return DB.pkmn.cards.find(x => x.set.id === s && x.id === id) || null;
}
/* Serie je Pokémon-Set (für Bild-Adressen, auch ohne geladene Kartentexte) */
const PKSERIE = {"base4":"base","base1":"base","base3":"base","base2":"base","base5":"base","wp":"base","basep":"base","bwp":"bw","bw1":"bw","bw7":"bw","bw5":"bw","dv1":"bw","bw6":"bw","bw2":"bw","bw11":"bw","bw4":"bw","bw3":"bw","bw10":"bw","bw9":"bw","bw8":"bw","rc":"bw","col1":"col","dpp":"dp","dp1":"dp","dp4":"dp","dp6":"dp","dp5":"dp","dp2":"dp","dp3":"dp","dp7":"dp","ecard2":"ecard","bog":"ecard","ecard1":"ecard","sp":"ecard","ecard3":"ecard","ex14":"ex","ex11":"ex","ex8":"ex","ex15":"ex","ex3":"ex","ex9":"ex","ex6":"ex","ex5":"ex","ex13":"ex","ex12":"ex","ex5.5":"ex","ex16":"ex","ex1":"ex","ex2":"ex","ex4":"ex","ex7":"ex","exu":"ex","ex10":"ex","gym2":"gym","gym1":"gym","hgssp":"hgss","hgss1":"hgss","hgss4":"hgss","hgss3":"hgss","hgss2":"hgss","lc":"lc","2013bw":"mc","2018sm-fr":"mc","2019sm-fr":"mc","2011bw":"mc","2012bw":"mc","2014xy":"mc","2015xy":"mc","2016xy":"mc","2017sm":"mc","2018sm":"mc","2019sm":"","2021swsh":"mc","2022swsh":"mc","2023sv":"mc","2024sv":"mc","30th":"me","30th-c":"me","me02.5":"me","me04":"me","me06":"me","mep":"me","mee":"me","me01":"me","me03":"me","me02":"me","me05":"me","jumbo":"misc","miscp":"misc","neo4":"neo","neo2":"neo","neo1":"neo","neo3":"neo","si1":"neo","np":"pop","pop1":"pop","pop2":"pop","pop3":"pop","pop4":"pop","pop5":"pop","pop6":"pop","pop7":"pop","pop8":"pop","pop9":"pop","pl4":"pl","pl1":"pl","ru1":"pl","pl2":"pl","pl3":"pl","A3":"tcgp","B1a":"tcgp","A3b":"tcgp","A3a":"tcgp","B2":"tcgp","A1":"tcgp","B1":"tcgp","A1a":"tcgp","B2a":"tcgp","P-A":"tcgp","A4a":"tcgp","A2b":"tcgp","A2":"tcgp","A2a":"tcgp","A4":"tcgp","sv03.5":"sv","sv10.5b":"sv","sv10":"sv","sv09":"sv","mfb":"sv","sv03":"sv","sv02":"sv","sv04.5":"sv","sv04":"sv","sv08.5":"sv","svp":"sv","sve":"sv","sv01":"sv","sv06.5":"sv","sv07":"sv","sv08":"sv","sv05":"sv","sv06":"sv","sv10.5w":"sv","sm3":"sm","sm7":"sm","sm12":"sm","sm4":"sm","det1":"sm","sm7.5":"sm","sm6":"sm","sm2":"sm","sma":"sm","sm115":"sm","sm8":"sm","smp":"sm","sm3.5":"sm","sm1":"sm","sm9":"sm","sm5":"sm","sm10":"sm","sm11":"sm","swsh10tg":"swsh","swsh10":"swsh","swsh5":"swsh","swsh9tg":"swsh","swsh9":"swsh","cel25cc":"swsh","cel25":"swsh","swsh3.5":"swsh","swsh6":"swsh","swsh12.5gg":"swsh","swsh12.5":"swsh","swsh3":"swsh","swsh7":"swsh","swsh8":"swsh","swsh11tg":"swsh","swsh11":"swsh","fut2020":"swsh","swsh10.5":"swsh","swsh2":"swsh","swshp":"swsh","swsh4.5sv":"swsh","swsh4.5":"swsh","swsh12tg":"swsh","swsh12":"swsh","swsh1":"swsh","swsh4":"swsh","tk-bw-e":"tk","tk-bw-z":"tk","tk-dp-l":"tk","tk-dp-m":"tk","tk-ex-latia":"tk","tk-ex-latio":"tk","tk-ex-m":"tk","tk-ex-p":"tk","tk-hs-g":"tk","tk-hs-r":"tk","tk-sm-r":"tk","tk-sm-l":"tk","tk-xy-b":"tk","tk-xy-latia":"tk","tk-xy-latio":"tk","tk-xy-n":"tk","tk-xy-p":"tk","tk-xy-su":"tk","tk-xy-sy":"tk","tk-xy-w":"tk","xy7":"xy","xy9":"xy","xy8":"xy","dc1":"xy","xy12":"xy","xy10":"xy","xy2":"xy","xy3":"xy","g1":"xy","xy0":"xy","xy4":"xy","xy5":"xy","xy6":"xy","xy11":"xy","xyp":"xy","xy1":"xy","xya":"xy"};
/* Kartenrücken-Platzhalter von pokemontcg.io erkennen */
const isBackImg = im => im.currentSrc.includes('images.pokemontcg.io') && im.naturalWidth === 640 && im.naturalHeight === 892;
/* nächste Ersatzquelle eines Bildes laden; false = keine mehr */
function nextImg(im) {
  const alts = (im.dataset.alt || '').split(' ').filter(Boolean), i = +(im.dataset.ai || 0);
  if (!im.dataset.first) im.dataset.first = im.getAttribute('src') || '';
  if (i >= alts.length) return false;
  im.dataset.ai = i + 1; im.src = alts[i]; return true;
}
/* Bildquellen: erste Adresse in src, Ersatzquellen (Leerzeichen-getrennt) in alt */
const ptcgSet = id => { const m = /^(sv|swsh|sm|xy|me)0*(\d+)(?:\.(5))?([a-z]?)$/.exec(id); if (!m) return id; const n = m[2]; return m[1] + n + (m[3] ? ((m[1] === 'sv' || (m[1] === 'swsh' && +n >= 10)) ? 'pt5' : '5') : '') + m[4]; };
const pkImg = (x, size = 'high') => {
  if (!x) return { src: '', alt: '' };
  const se = x.o?.serie || PKSERIE[x.set.id] || '', base = l => `https://assets.tcgdex.net/${l}/${se}/${x.set.id}/${x.id}/${size}.webp`;
  const nr = String(x.id).replace(/^0+(?=\d)/, ''), pt = `https://images.pokemontcg.io/${ptcgSet(x.set.id)}/${encodeURIComponent(nr)}${size === 'high' ? '_hires' : ''}.png`;
  // TCGdex zuerst (meldet fehlende Bilder als Fehler). pokemontcg.io nur als Notlösung: liefert für unbekannte Karten einen Kartenrücken (640×892, Status 404) – wird in isBackImg erkannt.
  const list = [...new Set(se ? [langPref() === 'Deutsch' ? base('de') : base('en'), base('en'), pt] : [pt])];
  return { src: list[0] || '', alt: list.slice(1).join(' ') };
};
const opBase = c => String(c.nummer || c.uid || '').replace(/_.*$/, '');
const opCardOf = c => DB.op?.byBase.get(opBase(c)) || null;
// Bandai sperrt das Einbinden seiner Bilder (Cross-Origin-Resource-Policy: same-site) → Limitless-CDN, Ordner = Kürzel vor dem Bindestrich
const opImg = (fid, jp) => {
  if (!fid) return { src: '', alt: '' };
  const L = l => `https://limitlesstcg.nyc3.cdn.digitaloceanspaces.com/one-piece/${fid.split('-')[0]}/${fid}_${l}.webp`;
  const list = [jp ? L('JP') : L('EN'), jp ? L('EN') : L('JP'), `https://optcgapi.com/media/static/Card_Images/${fid.replace(/_p\d+$/, '')}.jpg`];
  return { src: list[0], alt: list.slice(1).join(' ') };
};
function opImgFor(c) {
  const card = opCardOf(c); if (!card) return { src: '', alt: '' };
  const fid = /_p\d/.test(c.uid || '') ? c.uid : card.id;
  const pr = DB.op.prints.find(p => p.fid === fid);
  const jp = c.sprache === 'Japanisch' || (pr && !(pr.img & 1));
  return opImg(fid, jp);
}
function ygoCardOf(c) {
  const D = DB.ygo; if (!D) return null;
  const x = c.name_en && D.byEn.get(c.name_en); if (x) return x;
  const code = String(c.uid || c.nummer || '').split('|')[0]; const ps = D.byCode.get(code); return ps ? ps[0].card : null;
}
/* YGOPRODeck möchte nicht dauerhaft direkt verlinkt werden: der Service Worker speichert jedes Bild einmal (Cache „kimg-ygo“) */
const ygoImg = (x, small) => x?.pw ? { src: `https://images.ygoprodeck.com/images/${small ? 'cards_small' : 'cards'}/${x.pw}.jpg`, alt: small ? `https://images.ygoprodeck.com/images/cards/${x.pw}.jpg` : '' } : { src: '', alt: '' };
const YATTR = { DARK: 'Finsternis', LIGHT: 'Licht', EARTH: 'Erde', WATER: 'Wasser', FIRE: 'Feuer', WIND: 'Wind', DIVINE: 'Göttlich' };
const YRACE = { warrior: 'Krieger', machine: 'Maschine', fiend: 'Unterweltler', dragon: 'Drache', spellcaster: 'Hexer', fairy: 'Fee', beast: 'Ungeheuer', 'winged beast': 'Geflügeltes Ungeheuer', cyberse: 'Cyberse', aqua: 'Aqua', rock: 'Fels', insect: 'Insekt', plant: 'Pflanze', zombie: 'Zombie', 'beast-warrior': 'Ungeheuer-Krieger', psychic: 'Psi', reptile: 'Reptil', pyro: 'Pyro', fish: 'Fisch', dinosaur: 'Dinosaurier', thunder: 'Donner', wyrm: 'Wyrm', 'sea serpent': 'Seeschlange', illusion: 'Illusion', 'divine-beast': 'Göttliches Ungeheuer', 'creator god': 'Schöpfergott' };
const YSUB = { normal: 'Normal', quickplay: 'Schnell', continuous: 'Permanent', equip: 'Ausrüstung', field: 'Spielfeld', ritual: 'Ritual', counter: 'Konter' };
const YFRAME = { fusion: 'Fusion', synchro: 'Synchro', xyz: 'Xyz', link: 'Link', ritual: 'Ritual', pendulum: 'Pendel' };
function ygoTypeLine(x, de = true) {
  if (x.kind === 'S') return (de ? 'Zauberkarte' : 'Spell') + (x.sub && x.sub !== 'normal' ? ' · ' + (de ? YSUB[x.sub] : x.sub) : '');
  if (x.kind === 'T') return (de ? 'Fallenkarte' : 'Trap') + (x.sub && x.sub !== 'normal' ? ' · ' + (de ? YSUB[x.sub] : x.sub) : '');
  const fr = x.sub.split('|').filter(Boolean).map(f => YFRAME[f] || f), cl = x.cls.split('|').filter(Boolean).map(c => ({ normal: 'Normal', effect: 'Effekt', tuner: 'Empfänger', flip: 'Flipp', spirit: 'Spirit', union: 'Union', gemini: 'Zwilling', toon: 'Toon' })[c] || c);
  const lv = x.lvl < 0 ? '' : /link/.test(x.sub) ? 'LINK-' + x.lvl : (/xyz/.test(x.sub) ? 'Rang ' : 'Stufe ') + x.lvl;
  const ad = (x.atk === -2 ? '?' : x.atk) + (/link/.test(x.sub) ? '' : ' / ' + (x.def === -2 ? '?' : x.def));
  return [(YRACE[x.race] || x.race), [...fr, ...cl].join('/'), YATTR[x.attr] || x.attr, lv, x.atk >= -2 && x.atk !== -1 ? 'ATK ' + ad : ''].filter(Boolean).join(' · ');
}
/* Besitz zählt je Spiel nach Name (Magic, Pokémon, Yu-Gi-Oh!) bzw. Kartennummer (One Piece) */
const ownKey = (c, g = game) => g === 'op' ? opBase(c) : (c.name_en || c.name || '');
/* Gruppe einer Deckkarte */
const GROUPS = {
  mtg: [['cmd', 'Commander'], ['crea', 'Kreaturen'], ['art', 'Artefakte'], ['ench', 'Verzauberungen'], ['pw', 'Planeswalker'], ['inst', 'Spontanzauber'], ['sorc', 'Hexereien'], ['battle', 'Kämpfe'], ['land', 'Länder'], ['other', 'Sonstige'], ['side', 'Sideboard']],
  pkmn: [['poke', 'Pokémon'], ['trainer', 'Trainer', [['sup', 'Unterstützer'], ['item', 'Items'], ['tool', 'Ausrüstung'], ['stad', 'Stadien'], ['tro', 'Sonstige Trainer']]], ['energy', 'Energie'], ['other', 'Sonstige']],
  op: [['leader', 'Leader'], ['char', 'Charaktere'], ['event', 'Events'], ['stage', 'Stages'], ['other', 'Sonstige']],
  ygo: [['mon', 'Monster', [['mnorm', 'Normale Monster'], ['meff', 'Effektmonster'], ['mrit', 'Ritualmonster'], ['mpend', 'Pendelmonster']]], ['spell', 'Zauber'], ['trap', 'Fallen'],
    ['extra', 'Extra-Deck', [['xfus', 'Fusion'], ['xsyn', 'Synchro'], ['xxyz', 'Xyz'], ['xlink', 'Link']]], ['other', 'Sonstige'], ['side', 'Side-Deck']]
};
function grpOf(c, g = game, d) {
  if (g === 'mtg') {
    const o = oraFor(c); if (!o) return 'other';
    const t = o.tEn.split('—')[0];
    for (const [re, id] of [[/\bCreature\b/, 'crea'], [/\bPlaneswalker\b/, 'pw'], [/\bBattle\b/, 'battle'], [/\bLand\b/, 'land'], [/\bArtifact\b/, 'art'], [/\bEnchantment\b/, 'ench'], [/\bInstant\b/, 'inst'], [/\bSorcery\b/, 'sorc']]) if (re.test(t)) return id;
    return 'other';
  }
  if (g === 'pkmn') {
    const x = pkCardOf(c), o = x?.o; if (!o) return 'other';
    if (o.cat === 'P') return 'poke'; if (o.cat === 'E') return 'energy';
    return { Supporter: 'sup', Item: 'item', Tool: 'tool', Stadium: 'stad' }[o.tt] || 'tro';
  }
  if (g === 'ygo') {
    const x = ygoCardOf(c); if (!x) return 'other';
    if (x.kind === 'S') return 'spell'; if (x.kind === 'T') return 'trap';
    if (x.extra) return /link/.test(x.sub) ? 'xlink' : /xyz/.test(x.sub) ? 'xxyz' : /synchro/.test(x.sub) ? 'xsyn' : 'xfus';
    return /ritual/.test(x.sub) ? 'mrit' : /pendulum/.test(x.sub) ? 'mpend' : /normal/.test(x.cls) && !/effect/.test(x.cls) ? 'mnorm' : 'meff';
  }
  const x = opCardOf(c); if (!x) return 'other';
  return { L: 'leader', C: 'char', E: 'event', S: 'stage' }[x.cat] || 'other';
}
function imgFor(c, g = game) {
  if (g === 'mtg') {
    const o = oraFor(c), alt = o ? cardImg(o) : { src: '', alt: '' };
    if (c.setcode && c.nummer) {
      const u = `https://api.scryfall.com/cards/${encodeURIComponent(c.setcode.toLowerCase())}/${encodeURIComponent(c.nummer)}`;
      return { src: u + (c.sprache === 'Deutsch' ? '/de' : '') + '?format=image&version=normal', alt: alt.src || u + '?format=image&version=normal' };
    }
    return alt;
  }
  if (g === 'pkmn') return pkImg(pkCardOf(c));
  if (g === 'ygo') return ygoImg(ygoCardOf(c));
  return opImgFor(c);
}
const mainN = d => Object.values(d.cards).reduce((s, c) => s + c.anzahl, 0);
const sideN = d => Object.values(d.side || {}).reduce((s, c) => s + c.anzahl, 0);
const allEntries = d => [...Object.entries(d.cards).map(([k, c]) => [k, c, false]), ...Object.entries(d.side || {}).map(([k, c]) => [k, c, true])];

/* ---------- Regeln ---------- */
function deckIdentity(d) {
  const ks = d.commander || []; if (!ks.length) return null;
  const set = new Set(); for (const k of ks) { const o = oraFor(d.cards[k]); if (o) for (const x of o.id) set.add(x); }
  return set;
}
function opLeader(d) { for (const c of Object.values(d.cards)) { const x = opCardOf(c); if (x && x.cat === 'L') return x; } return null; }
const pkBasicEnergy = x => x?.o?.cat === 'E' && x.o.et === 'Normal';
/* darf diese Karte (noch einmal) ins Deck? liefert Begründung oder '' */
function ruleBlock(d, c, add = 1) {
  if (!d?.format) return '';
  if (game === 'mtg') {
    const o = oraFor(c); if (!o) return '';
    const have = allEntries(d).filter(([, x]) => x.name_en === c.name_en).reduce((s, [, x]) => s + x.anzahl, 0);
    if (!isBasic(o)) {
      if (d.format === 'constructed' && have + add > 4) return 'Höchstens 4 gleiche Karten (Playset) – ' + (c.name || c.name_en) + ' ist schon 4× drin.';
      if (d.format === 'commander' && have + add > 1) return 'Im Commander ist jede Karte nur 1× erlaubt.';
    }
    if (d.format === 'commander') { const idn = deckIdentity(d); if (idn && ![...o.id].every(x => idn.has(x))) return (c.name || c.name_en) + ' passt nicht zur Farbidentität des Commanders.'; }
    return '';
  }
  if (game === 'pkmn') {
    const x = pkCardOf(c); if (!x?.o) return '';
    if (d.format === 'standard' && !(x.o.leg & 1)) return (c.name || x.en) + ' ist im Standard-Format nicht erlaubt.';
    if (d.format === 'expanded' && !(x.o.leg & 2)) return (c.name || x.en) + ' ist im Format Erweitert nicht erlaubt.';
    if (pkBasicEnergy(x)) return '';
    const have = Object.values(d.cards).filter(y => y.name_en === x.en).reduce((s, y) => s + y.anzahl, 0);
    if (have + add > 4) return 'Höchstens 4 Karten mit dem Namen „' + (c.name || x.en) + '“.';
    if (/ACE SPEC/i.test(x.rar) && Object.values(d.cards).some(y => /ACE SPEC/i.test(pkCardOf(y)?.rar || '') && y.name_en !== x.en)) return 'Nur 1 ASS-KLASSE-Karte (ACE SPEC) pro Deck.';
    return '';
  }
  if (game === 'ygo') {
    const x = ygoCardOf(c); if (!x) return '';
    const nm = c.name || x.de || x.en, lim = ygoLimit(d, x);
    if (lim === 0) return nm + (ygoLeg(d, x) === 4 ? ' ist in diesem Format nicht erlaubt (noch nicht erschienen bzw. nicht im TCG).' : ' ist in diesem Format verboten.');
    const have = allEntries(d).filter(([, y]) => y.name_en === x.en).reduce((s, [, y]) => s + y.anzahl, 0);
    if (have + add > lim) return lim < 3 ? nm + ' ist ' + (lim === 1 ? 'limitiert (höchstens 1×).' : 'semi-limitiert (höchstens 2×).') : 'Höchstens 3 Karten mit dem Namen „' + nm + '“.';
    return '';
  }
  const x = opCardOf(c); if (!x) return '';
  const L = opLeader(d);
  if (x.cat === 'L') return L && L.id !== x.id ? 'Ein Deck hat genau 1 Leader – erst „' + (L.en || L.jp) + '“ entfernen.' : (L ? 'Der Leader ist schon im Deck.' : '');
  const have = Object.values(d.cards).filter(y => opBase(y) === x.id).reduce((s, y) => s + y.anzahl, 0);
  if (have + add > 4) return 'Höchstens 4 Karten mit der Nummer ' + x.id + '.';
  if (L && L.col && ![...x.col].some(k => L.col.includes(k))) return (x.en || x.jp) + ' hat keine Farbe des Leaders.';
  return '';
}
const ygoLeg = (d, x) => d.format === 'goat' ? x.goat : d.format === 'edison' ? x.edi : d.format === 'tcg' ? x.tcg : 0;
const ygoLimit = (d, x) => [3, 2, 1, 0, 0][ygoLeg(d, x)] ?? 3;
function deckIssues(d) {
  if (!d.format || !textReady()) return [];
  const out = [], n = mainN(d);
  if (game === 'mtg') {
    const byName = new Map(); for (const [, c] of allEntries(d)) byName.set(c.name_en, (byName.get(c.name_en) || 0) + c.anzahl);
    const max = d.format === 'commander' ? 1 : 4;
    for (const [nm, cnt] of byName) { const o = ORA.byEn.get(nm); if (o && !isBasic(o) && cnt > max) out.push(`${cnt}× ${o.de || nm} (erlaubt: ${max})`); }
    if (d.format === 'commander') {
      const idn = deckIdentity(d);
      if (!idn) out.push('Noch kein Commander gewählt – tippe bei einer legendären Kreatur auf ★.');
      else for (const c of Object.values(d.cards)) { const o = oraFor(c); if (o && ![...o.id].every(x => idn.has(x))) out.push((o.de || o.en) + ' passt nicht zur Farbidentität'); }
      if (n !== 100) out.push(n + ' von 100 Karten');
    } else { if (n < 60) out.push(n + ' von mindestens 60 Karten'); if (sideN(d) > 15) out.push('Sideboard: ' + sideN(d) + ' von höchstens 15 Karten'); }
    return out;
  }
  if (game === 'pkmn') {
    if (n !== 60) out.push(n + ' von 60 Karten');
    const byName = new Map(); let basic = 0, ace = 0, radiant = 0;
    for (const c of Object.values(d.cards)) {
      const x = pkCardOf(c); if (!x?.o) continue;
      if (!pkBasicEnergy(x)) byName.set(x.en, (byName.get(x.en) || 0) + c.anzahl);
      if (x.o.cat === 'P' && x.o.stage === 'Basic') basic += c.anzahl;
      if (/ACE SPEC/i.test(x.rar)) ace += c.anzahl;
      if (/^Radiant /.test(x.en)) radiant += c.anzahl;
      if (d.format === 'standard' && !(x.o.leg & 1)) out.push((c.name || x.en) + ' ist nicht Standard-legal');
      if (d.format === 'expanded' && !(x.o.leg & 2)) out.push((c.name || x.en) + ' ist im Format Erweitert nicht erlaubt');
    }
    for (const [nm, cnt] of byName) if (cnt > 4) out.push(`${cnt}× ${nm} (erlaubt: 4)`);
    if (!basic) out.push('Kein Basis-Pokémon im Deck');
    if (ace > 1) out.push(ace + ' ASS-KLASSE-Karten (erlaubt: 1)');
    if (radiant > 1) out.push(radiant + ' Strahlende Pokémon (erlaubt: 1)');
    return out;
  }
  if (game === 'ygo') {
    let main = 0, extra = 0; const byName = new Map();
    for (const c of Object.values(d.cards)) { const x = ygoCardOf(c); if (x?.extra) extra += c.anzahl; else main += c.anzahl; }
    for (const [, c] of allEntries(d)) byName.set(c.name_en, (byName.get(c.name_en) || 0) + c.anzahl);
    if (main < 40) out.push('Main-Deck: ' + main + ' von mindestens 40 Karten'); else if (main > 60) out.push('Main-Deck: ' + main + ' von höchstens 60 Karten');
    if (extra > 15) out.push('Extra-Deck: ' + extra + ' von höchstens 15 Karten');
    if (sideN(d) > 15) out.push('Side-Deck: ' + sideN(d) + ' von höchstens 15 Karten');
    for (const [nm, cnt] of byName) {
      const x = DB.ygo.byEn.get(nm); if (!x) continue; const lim = ygoLimit(d, x), de = x.de || x.en;
      if (lim === 0 && cnt) out.push(de + (ygoLeg(d, x) === 4 ? ' ist in diesem Format nicht erlaubt' : ' ist verboten'));
      else if (cnt > lim) out.push(`${cnt}× ${de} (erlaubt: ${lim}${lim < 3 ? (lim === 1 ? ', limitiert' : ', semi-limitiert') : ''})`);
    }
    return out;
  }
  const leaders = Object.values(d.cards).filter(c => opCardOf(c)?.cat === 'L'), L = opLeader(d);
  const nl = Object.values(d.cards).filter(c => opCardOf(c)?.cat !== 'L').reduce((s, c) => s + c.anzahl, 0);
  if (!leaders.length) out.push('Noch kein Leader im Deck'); else if (leaders.length > 1 || leaders[0].anzahl > 1) out.push('Mehr als 1 Leader im Deck');
  if (nl !== 50) out.push(nl + ' von 50 Karten (ohne Leader)');
  const byNr = new Map(); for (const c of Object.values(d.cards)) { const x = opCardOf(c); if (x && x.cat !== 'L') byNr.set(x.id, (byNr.get(x.id) || 0) + c.anzahl); }
  for (const [nr, cnt] of byNr) if (cnt > 4) out.push(`${cnt}× ${nr} (erlaubt: 4)`);
  if (L) for (const c of Object.values(d.cards)) { const x = opCardOf(c); if (x && x.cat !== 'L' && ![...x.col].some(k => L.col.includes(k))) out.push((x.en || x.jp) + ' hat keine Farbe des Leaders'); }
  return out;
}

/* ---------- Statistik (Blöcke einzeln aufklappbar) ---------- */
const FUNCS = [
  ['Karten ziehen', /\bdraws? (a|an|one|two|three|four|five|x|that many|cards?)\b|draw (a|two|three) cards?/],
  ['Kreaturen entfernen', /(destroy|exile) (up to \w+ )?(another )?target[^.]*creature/],
  ['Artefakte zerstören', /(destroy|exile) (up to \w+ )?target[^.]*artifact/],
  ['Verzauberungen zerstören', /(destroy|exile) (up to \w+ )?target[^.]*enchantment/],
  ['Planeswalker entfernen', /(destroy|exile) (up to \w+ )?target[^.]*planeswalker/],
  ['Länder zerstören', /destroy target[^.]*\bland\b/],
  ['Beliebige bleibende Karte entfernen', /(destroy|exile) target (nonland )?permanent/],
  ['Konter (Zauber neutralisieren)', /counter target[^.]*(spell|ability)/],
  ['Schaden an Kreaturen/Spielern', /deals? [^.]*damage to (any target|target creature|target player|target opponent|each creature|each opponent)/],
  ['Massenvernichtung', /(destroy|exile) all (creatures|nonland permanents|artifacts|enchantments|permanents)|all creatures get -|deals? [^.]*damage to each creature/],
  ['Zurück auf die Hand', /return (up to \w+ )?target[^.]* to (its|their) owner'?s?'? hand/],
  ['Mana-Beschleunigung', /search your library for [^.]*\bland card|\badd \{[wubrgc]\}|\badd (one|two|three) mana/],
  ['Karten suchen (Tutor)', /search your library for (a|an|up to \w+) (?![^.]*\bland\b)[^.]*card/],
  ['Spielsteine erzeugen', /create[^.]* tokens?/],
  ['Lebenspunkte gewinnen', /(you|target player) gains? \w+ life/],
  ['Aus dem Friedhof zurückholen', /return[^.]* from (your|a) graveyard/],
  ['Abwerfen lassen', /(target|each) (player|opponent)[^.]* discards?/]
];
const PFUNCS = [
  ['Karten ziehen', /\bdraw (a|\d+|cards?|until)/],
  ['Deck durchsuchen', /search your deck/],
  ['Energie beschleunigen', /attach [^.]*energy[^.]*(from your (deck|discard pile|hand))/],
  ['Gegnerisches Pokémon tauschen', /switch (in )?(1 of )?your opponent'?s benched/],
  ['Eigenes Pokémon tauschen', /switch your active pokémon/],
  ['Heilen', /heal \d+ damage/],
  ['Aus dem Ablagestapel zurückholen', /from your discard pile[^.]*(into your hand|onto your bench)/],
  ['Gegner Karten abwerfen lassen / Energie entfernen', /discard (an|\d+) energy from (1 of )?your opponent|opponent discards/],
  ['Schadensmarken setzen', /damage counters? on/],
  ['Fähigkeiten blockieren', /(have no abilities|can'?t use abilities)/]
];
const OFUNCS = [
  ['[Blocker]', /\[Blocker\]/], ['[Eile / Rush]', /\[Rush\]/], ['[Doppelangriff]', /\[Double Attack\]/], ['[Verbannen / Banish]', /\[Banish\]/],
  ['[Beim Spielen]', /\[On Play\]/], ['[Beim Angreifen]', /\[When Attacking\]/], ['[Konter]-Events', /\[Counter\]/], ['[Trigger]', /\[Trigger\]/],
  ['K.O. von Charakteren', /\bK\.?O\.?\b/], ['Karten ziehen', /\bdraw \d+ cards?/i], ['Ruhen lassen (rest)', /\brest up to/i], ['Zurück auf die Hand / unter das Deck', /return[^.]*(to the owner's hand|hand)|place[^.]*at the bottom of the owner's deck/i], ['DON!! hinzufügen', /add up to \d+ DON!!/i]
];
const YFUNCS = [
  ['Karten ziehen', /\bdraw (1|2|3|a|\d+) cards?|\bdraw cards? equal/],
  ['Karten aus dem Deck suchen', /add (1|one|up to \d+) [^.]*from your deck to your hand|search your deck/],
  ['Karten zerstören', /destroy (1|one|up to \d+|all|that|those|it|target|as many)/],
  ['Karten verbannen', /\bbanish (1|one|up to \d+|all|that|those|it|target|cards?)/],
  ['Annullieren (negate)', /\bnegate\b/],
  ['Beschwörung aus dem Friedhof', /special summon[^.]*from (your|either player's|the) (gy|graveyard)/],
  ['Spezialbeschwörung aus dem Deck', /special summon[^.]*from your deck/],
  ['Auf den Friedhof legen (Deck)', /send (1|up to \d+|cards?|\w+)[^.]*from your deck to the (gy|graveyard)/],
  ['Zurück auf die Hand', /return [^.]* to the hand/],
  ['Schaden zufügen (Burn)', /inflict \d+ damage|inflict damage to your opponent/],
  ['Lebenspunkte gewinnen', /gain \d+ lp|gain lp equal|gain life points/],
  ['Spielmarken (Token)', /token/],
  ['Kontrolle übernehmen', /take control of/],
  ['Handkarten abwerfen lassen', /opponent (discards|sends? \d+ cards? from their hand)/]
];
const TYPES_DE = [['Creature', 'Kreaturen'], ['Instant', 'Spontanzauber'], ['Sorcery', 'Hexereien'], ['Artifact', 'Artefakte'], ['Enchantment', 'Verzauberungen'], ['Planeswalker', 'Planeswalker'], ['Battle', 'Kämpfe'], ['Land', 'Länder']];
const COLOR_DE = { W: 'Weiß', U: 'Blau', B: 'Schwarz', R: 'Rot', G: 'Grün' };
const sbar = (lab, v, max, cls = '') => `<div class="sbar"><span>${lab}</span><i class="${cls}" style="width:${Math.max(v ? 4 : 0, v / max * 100)}%"></i><b>${v}</b></div>`;
const bars = (obj, label = k => k, cls = () => '') => { const e = Object.entries(obj).filter(([, v]) => v); const m = Math.max(1, ...e.map(([, v]) => v)); return e.map(([k, v]) => sbar(label(k), v, m, cls(k))).join('') || '<p class="muted">–</p>'; };
const curveHTML = (arr, labels) => { const m = Math.max(1, ...arr); return `<div class="curve" style="grid-template-columns:repeat(${arr.length},minmax(0,1fr))">${arr.map((v, i) => `<div><b>${v || ''}</b><i style="height:${v / m * 100}%"></i><span>${labels[i]}</span></div>`).join('')}</div>`; };
function funcBlock(rows, list) {
  const f = list.map(([label]) => ({ label, n: 0, names: [] }));
  for (const [n, txt, nm] of rows) list.forEach(([, re], i) => { if (re.test(txt)) { f[i].n += n; f[i].names.push((n > 1 ? n + '× ' : '') + nm); } });
  const fl = f.filter(x => x.n); if (!fl.length) return '';
  return fl.map(x => `<details class="fn"><summary><b>${x.n}</b> ${esc(x.label)}</summary><p class="muted">${esc(x.names.join(', '))}</p></details>`).join('');
}
function deckStats(d) {
  const ent = Object.values(d.cards); if (!ent.length || !textReady()) return [];
  const B = [];
  if (game === 'mtg') {
    const rows = ent.map(c => [c, oraFor(c)]).filter(([, o]) => o); if (!rows.length) return [];
    const curve = new Array(8).fill(0), colors = { W: 0, U: 0, B: 0, R: 0, G: 0, C: 0, M: 0 }, pips = { W: 0, U: 0, B: 0, R: 0, G: 0, C: 0 }, types = {}, fr = [];
    let mvSum = 0, mvN = 0;
    for (const [c, o] of rows) {
      const n = c.anzahl, land = /\bLand\b/.test(o.tEn);
      if (!land) { curve[Math.min(7, Math.floor(o.cmc))] += n; mvSum += o.cmc * n; mvN += n; if (!o.col) colors.C += n; else if (o.col.length > 1) colors.M += n; for (const x of o.col) colors[x] += n; }
      for (const m of (o.cost.match(/\{[^}]+\}/g) || [])) { const t = m.slice(1, -1); for (const x of 'WUBRG') if (t.includes(x)) pips[x] += n; if (t === 'C') pips.C += n; }
      for (const [en, de] of TYPES_DE) if (new RegExp('\\b' + en + '\\b').test(o.tEn.split('—')[0])) types[de] = (types[de] || 0) + n;
      fr.push([n, land ? o.xEn.toLowerCase().replace(/\badd \{[wubrgc]\}/g, '') : o.xEn.toLowerCase(), o.de || o.en]);
    }
    B.push({ id: 'curve', t: `Manakurve <small>Ø ${mvN ? (mvSum / mvN).toFixed(2).replace('.', ',') : '–'} (ohne Länder)</small>`, h: curveHTML(curve, ['0', '1', '2', '3', '4', '5', '6', '7+']) });
    B.push({ id: 'colors', t: 'Farben der Karten', h: bars(colors, k => k === 'C' ? 'Farblos' : k === 'M' ? 'Mehrfarbig' : COLOR_DE[k], k => 'c' + k) });
    B.push({ id: 'pips', t: 'Manasymbole in den Kosten', h: bars(pips, k => `<span class="sym s${k}">${k === 'C' ? '◇' : k}</span>`, k => 'c' + k) });
    B.push({ id: 'types', t: 'Kartentypen', h: bars(types) });
    const fb = funcBlock(fr, FUNCS); if (fb) B.push({ id: 'func', t: 'Was das Deck kann', h: fb, wide: 1 });
    return B;
  }
  if (game === 'pkmn') {
    const cats = { Pokémon: 0, Trainer: 0, Energie: 0 }, ptypes = {}, stages = {}, tt = {}, en = {}, fr = []; let hp = 0, hpN = 0;
    for (const c of ent) {
      const x = pkCardOf(c), o = x?.o; if (!o) continue; const n = c.anzahl;
      if (o.cat === 'P') {
        cats['Pokémon'] += n; for (const t of o.types) ptypes[t] = (ptypes[t] || 0) + n;
        const st = (PSTAGE[o.stage] || o.stage || 'ohne Stufe') + (o.sfx ? ' (' + o.sfx + ')' : ''); stages[st] = (stages[st] || 0) + n;
        if (o.hp) { hp += o.hp * n; hpN += n; }
      } else if (o.cat === 'T') { cats.Trainer += n; const k = PTT[o.tt] || 'Sonstige'; tt[k] = (tt[k] || 0) + n; }
      else { cats.Energie += n; const t = o.et === 'Normal' ? (PT[Object.entries(PT_EN).find(([e]) => x.en.startsWith(e))?.[1]] || 'Basis') + '-Energie' : 'Spezial-Energie'; en[t] = (en[t] || 0) + n; }
      fr.push([n, o.xEn.toLowerCase(), c.name || x.en]);
    }
    B.push({ id: 'cats', t: 'Kartenarten', h: bars(cats) });
    B.push({ id: 'ptypes', t: `Pokémon nach Typ <small>Ø ${hpN ? Math.round(hp / hpN) : '–'} KP</small>`, h: bars(ptypes, k => `<span class="ptype t${k}">${k}</span> ${PT[k] || k}`, k => 't' + k) });
    B.push({ id: 'stages', t: 'Entwicklungsstufen', h: bars(stages) });
    B.push({ id: 'tt', t: 'Trainerkarten', h: bars(tt) });
    B.push({ id: 'energy', t: 'Energie', h: bars(en) });
    const fb = funcBlock(fr, PFUNCS); if (fb) B.push({ id: 'func', t: 'Was das Deck kann', h: fb, wide: 1 });
    return B;
  }
  if (game === 'ygo') {
    const cats = { Monster: 0, Zauber: 0, Fallen: 0 }, lv = new Array(13).fill(0), attrs = {}, races = {}, sp = {}, tr = {}, ex = {}, atk = {}, fr = []; let atkS = 0, atkN = 0;
    for (const c of ent) {
      const x = ygoCardOf(c); if (!x) continue; const n = c.anzahl;
      fr.push([n, (x.txEn || '').toLowerCase(), c.name || x.de || x.en]);
      if (x.extra) { const k = /link/.test(x.sub) ? 'Link' : /xyz/.test(x.sub) ? 'Xyz' : /synchro/.test(x.sub) ? 'Synchro' : 'Fusion'; ex[k] = (ex[k] || 0) + n; continue; }
      if (x.kind === 'S') { cats.Zauber += n; const k = YSUB[x.sub] || 'Normal'; sp[k] = (sp[k] || 0) + n; continue; }
      if (x.kind === 'T') { cats.Fallen += n; const k = YSUB[x.sub] || 'Normal'; tr[k] = (tr[k] || 0) + n; continue; }
      cats.Monster += n; if (x.lvl > 0) lv[Math.min(12, x.lvl)] += n;
      attrs[x.attr] = (attrs[x.attr] || 0) + n; const r = YRACE[x.race] || x.race; races[r] = (races[r] || 0) + n;
      if (x.atk >= 0) { atkS += x.atk * n; atkN += n; const b = x.atk >= 3000 ? '3000+' : x.atk >= 2000 ? '2000–2999' : x.atk >= 1000 ? '1000–1999' : '0–999'; atk[b] = (atk[b] || 0) + n; }
    }
    const topR = Object.fromEntries(Object.entries(races).sort((a, b) => b[1] - a[1]).slice(0, 8));
    B.push({ id: 'cats', t: 'Main-Deck', h: bars(cats) });
    B.push({ id: 'lv', t: 'Monster nach Stufe <small>(Main-Deck)</small>', h: curveHTML(lv.slice(1), ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12']) });
    B.push({ id: 'attr', t: 'Attribute', h: bars(attrs, k => YATTR[k] || k, k => 'ya' + k) });
    B.push({ id: 'race', t: 'Häufigste Monstertypen', h: bars(topR) });
    B.push({ id: 'atk', t: `Angriff der Monster <small>Ø ${atkN ? Math.round(atkS / atkN) : '–'} ATK</small>`, h: bars(Object.fromEntries(['0–999', '1000–1999', '2000–2999', '3000+'].map(k => [k, atk[k] || 0]))) });
    B.push({ id: 'sp', t: 'Zauberkarten', h: bars(sp) });
    B.push({ id: 'tr', t: 'Fallenkarten', h: bars(tr) });
    B.push({ id: 'ex', t: 'Extra-Deck', h: bars(ex) });
    const fb = funcBlock(fr, YFUNCS); if (fb) B.push({ id: 'func', t: 'Was das Deck kann', h: fb, wide: 1 });
    return B;
  }
  const curve = new Array(11).fill(0), colors = {}, ctr = { 'ohne Konter': 0, '+1000': 0, '+2000': 0 }, pow = {}, types = {}, cats = {}, fr = [];
  for (const c of ent) {
    const x = opCardOf(c); if (!x) continue; const n = c.anzahl;
    if (x.cat === 'L') continue;
    cats[OPCAT[x.cat]] = (cats[OPCAT[x.cat]] || 0) + n;
    curve[Math.min(10, x.cost || 0)] += n;
    for (const k of x.col) colors[k] = (colors[k] || 0) + n;
    if (x.cat === 'C') { ctr[x.ctr ? '+' + x.ctr : 'ohne Konter'] = (ctr[x.ctr ? '+' + x.ctr : 'ohne Konter'] || 0) + n; const p = x.pow == null ? '–' : (x.pow >= 8000 ? '8000+' : String(x.pow)); pow[p] = (pow[p] || 0) + n; }
    for (const t of (x.tyEn || x.tyJp || '').split('|').filter(Boolean)) types[t] = (types[t] || 0) + n;
    fr.push([n, x.fxEn + ' ' + (x.trEn ? '[Trigger]' : ''), x.en || x.jp]);
  }
  const top = Object.fromEntries(Object.entries(types).sort((a, b) => b[1] - a[1]).slice(0, 8));
  B.push({ id: 'curve', t: 'Kostenkurve <small>(ohne Leader)</small>', h: curveHTML(curve, ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10+']) });
  B.push({ id: 'cats', t: 'Kartenarten', h: bars(cats) });
  B.push({ id: 'colors', t: 'Farben', h: bars(colors, k => OPC[k] || k, k => 'o' + k) });
  B.push({ id: 'ctr', t: 'Konterwerte der Charaktere', h: bars(ctr) });
  B.push({ id: 'pow', t: 'Power der Charaktere', h: bars(Object.fromEntries(Object.entries(pow).sort((a, b) => (parseInt(a[0]) || 0) - (parseInt(b[0]) || 0)))) });
  B.push({ id: 'types', t: 'Häufigste Merkmale', h: bars(top) });
  const fb = funcBlock(fr, OFUNCS); if (fb) B.push({ id: 'func', t: 'Was das Deck kann', h: fb, wide: 1 });
  return B;
}

/* ---------- Preise in der Deckansicht ---------- */
function priceFor(k, c) {
  const C = coll(); if (C[k]?.preis != null) return C[k].preis;
  if (c.preis != null) return c.preis;
  const ok = ownKey(c); let best = null;
  for (const x of Object.values(C)) if (x.preis != null && ownKey(x) === ok && (best == null || x.preis < best)) best = x.preis;
  return best;
}
async function fetchDeckPrice(g, c) {
  try {
    if (g === 'mtg') {
      if (c.setcode && c.nummer) { const p = await fetchPrice('mtg', c); if (p?.preis != null) return p.preis; }
      const j = await getJSON('https://api.scryfall.com/cards/named?exact=' + encodeURIComponent(c.name_en || c.name));
      const v = j.prices?.eur ?? j.prices?.eur_foil; return v == null ? null : parseFloat(v);
    }
    if (g === 'pkmn') { const x = pkCardOf(c); if (!x) return null; const p = await fetchPrice('pkmn', { ...c, uid: x.set.id + ':' + x.id }); return p?.preis ?? null; }
    if (g === 'ygo') { const p = await fetchPrice('ygo', c); return p?.preis ?? null; }
  } catch {}
  return null;
}

/* ---------- Deckansicht ---------- */
const openDecks = new Set(), openStats = new Set(), closedBlk = new Set(), closedGrp = new Set();
const dPrice = () => $('dPrice').checked;
function deckText(d) {
  const line = (c, n) => game === 'mtg' ? (c.setcode ? `${n} ${c.name_en || c.name} (${c.setcode}) ${c.nummer}` : `${n} ${c.name_en || c.name}`)
    : game === 'op' ? `${n}x${opBase(c)}` : game === 'ygo' ? `${n} ${c.name || c.name_en}${c.nummer ? ' (' + c.nummer + ')' : ''}` : `${n} ${c.name_en || c.name} ${c.setcode || ''} ${String(c.nummer || '').replace(/\/.*/, '')}`.replace(/\s+/g, ' ').trim();
  const out = [];
  for (const [gid, lab, sub] of GROUPS[game]) {
    if (gid === 'side') continue;
    const ids = sub ? sub.map(s => s[0]) : [gid];
    const cs = Object.values(d.cards).filter(c => ids.includes(gid === 'cmd' ? 'cmd' : grpOf(c)) && !(game === 'mtg' && gid !== 'cmd' && (d.commander || []).some(k => d.cards[k] === c)));
    const list = gid === 'cmd' ? (d.commander || []).map(k => d.cards[k]).filter(Boolean) : cs;
    if (!list.length) continue;
    if (game !== 'op' || true) out.push((game === 'mtg' && gid === 'cmd' ? 'Commander' : lab) + ': ' + list.reduce((s, c) => s + c.anzahl, 0));
    out.push(...list.sort((a, b) => String(a.name).localeCompare(String(b.name), 'de')).map(c => line(c, c.anzahl)));
    out.push('');
  }
  const side = Object.values(d.side || {});
  if (side.length) { out.push((game === 'ygo' ? 'Side-Deck: ' : 'Sideboard: ') + sideN(d)); out.push(...side.map(c => line(c, c.anzahl))); }
  if (game === 'mtg' && tokN(d)) { out.push('', 'Token: ' + tokN(d)); out.push(...Object.values(d.tok).sort((a, b) => a.name.localeCompare(b.name)).map(t => `${t.anzahl} ${t.name}${t.pt ? ' ' + t.pt : ''} (Token)`)); }
  return out.join('\n').trim();
}
function cardRowHTML(d, k, c, side, cmd) {
  const pr = dPrice() ? priceFor(k, c) : null, isOp = game === 'op', x = isOp ? opCardOf(c) : null;
  const yx = game === 'ygo' ? ygoCardOf(c) : null;
  const sub = game === 'ygo' ? [c.nummer, yx ? ygoTypeLine(yx).split(' · ').slice(0, 2).join(' · ') : ''].filter(Boolean).join(' · ') : game === 'mtg' ? [c.setcode, c.nummer].filter(Boolean).join(' ')
    : game === 'pkmn' ? [c.setcode || c.edition, c.nummer].filter(Boolean).join(' ')
    : [opBase(c), x ? (x.cost != null ? 'Kosten ' + x.cost : '') : '', x ? [...x.col].map(k2 => OPC[k2]).join('/') : ''].filter(Boolean).join(' · ');
  return `<div class="card" data-k="${esc(k)}"${side ? ' data-side="1"' : ''}><span class="nr">${esc(c.anzahl)}×</span>
    <span><button class="nm linkish" data-x="view">${cmd ? '★ ' : ''}${esc(c.name)}</button><br><span class="muted">${esc(sub)}</span> ${ownTag(k, c)}${dPrice() ? `<br><span class="price">${pr != null ? eur(pr) + (c.anzahl > 1 ? ' · zus. ' + eur(pr * c.anzahl) : '') : 'kein Preis'}</span>` : ''}</span>
    <span class="step">${game === 'mtg' && d.format === 'commander' && !side ? `<button data-x="cmd" class="toDeck" aria-label="als Commander markieren" title="Commander">${cmd ? '★' : '☆'}</button>` : ''}${game === 'mtg' || game === 'ygo' ? `<button data-x="side" class="toDeck" title="${side ? 'zurück ins Deck' : game === 'ygo' ? 'ins Side-Deck' : 'ins Sideboard'}" aria-label="${side ? 'zurück ins Deck' : game === 'ygo' ? 'ins Side-Deck' : 'ins Sideboard'}">${side ? '↑ Deck' : game === 'ygo' ? 'Side' : 'SB'}</button>` : ''}<button data-x="-1" aria-label="eine weniger">−</button><button data-x="1" aria-label="eine mehr">+</button></span></div>`;
}
function deckOrder(d) {
  /* Reihenfolge wie in der Ansicht – auch für die Großansicht */
  const cmd = new Set(d.commander || []), out = [];
  const sortN = (a, b) => String(a[1].name).localeCompare(String(b[1].name), 'de');
  const groups = [];
  for (const [gid, lab, sub] of GROUPS[game]) {
    if (gid === 'side') { const s = Object.entries(d.side || {}).sort(sortN).map(([k, c]) => ({ k, c, side: true })); groups.push({ gid, lab, items: s }); out.push(...s); continue; }
    if (gid === 'cmd') { const s = Object.entries(d.cards).filter(([k]) => cmd.has(k)).sort(sortN).map(([k, c]) => ({ k, c })); groups.push({ gid, lab, items: s }); out.push(...s); continue; }
    if (sub) {
      const subs = sub.map(([sid, slab]) => ({ gid: sid, lab: slab, items: Object.entries(d.cards).filter(([k, c]) => !cmd.has(k) && grpOf(c) === sid).sort(sortN).map(([k, c]) => ({ k, c })) }));
      groups.push({ gid, lab, subs }); for (const s of subs) out.push(...s.items); continue;
    }
    const s = Object.entries(d.cards).filter(([k, c]) => !cmd.has(k) && grpOf(c) === gid).sort(sortN).map(([k, c]) => ({ k, c }));
    groups.push({ gid, lab, items: s }); out.push(...s);
  }
  return { groups, flat: out };
}
function ygoCounts(d) {
  let m = 0, x = 0; for (const c of Object.values(d.cards)) { if (ygoCardOf(c)?.extra) x += c.anzahl; else m += c.anzahl; }
  return m + ' Main' + (x ? ' · ' + x + ' Extra' : '') + (sideN(d) ? ' · ' + sideN(d) + ' Side' : '');
}
function tokHTML(d) {
  const ts = Object.entries(d.tok || {}).sort((a, b) => a[1].name.localeCompare(b[1].name)), key = d.id + ':tok';
  if (!ts.length && !(d.tokOff || []).length) return '';
  return `<details class="dgrp tok" data-g="${esc(key)}"${closedGrp.has(key) ? '' : ' open'}><summary>Token <b>${tokN(d)}</b> <span class="muted" style="font-weight:400">· zählen nicht zum Deck</span></summary>
    ${ts.map(([k, t]) => `<div class="card tokrow" data-t="${esc(k)}"><span class="nr">${t.anzahl}×</span>
      <span class="tokline">${t.sid ? `<a href="${sfImg(t.sid, 'large')}" target="_blank" rel="noreferrer"><img class="tokimg" loading="lazy" alt="" src="${sfImg(t.sid, 'small')}"></a>` : ''}<span><a class="nm linkish" href="${t.sid ? sfImg(t.sid, 'large') : '#'}" target="_blank" rel="noreferrer">${esc(t.name)}${t.pt ? ' ' + esc(t.pt) : ''}</a><br><span class="muted">${esc(tokTyp(t.typ))}${t.txt ? ' · ' + esc(t.txt.length > 70 ? t.txt.slice(0, 68) + '…' : t.txt) : ''}</span>${t.src?.length ? `<br><span class="muted">von ${esc(t.src.slice(0, 3).join(', '))}${t.src.length > 3 ? ' +' + (t.src.length - 3) : ''}</span>` : ''}</span></span>
      <span class="step"><button data-x="t-1" aria-label="einen Token weniger">−</button><button data-x="t1" aria-label="einen Token mehr">+</button></span></div>`).join('')}
    ${(d.tokOff || []).length ? `<div class="row"><button class="toDeck" data-x="tokreset">${d.tokOff.length} entfernte${d.tokOff.length > 1 ? '' : 'n'} Token wieder anzeigen</button></div>` : ''}</details>`;
}
function renderDecks() {
  if (game === 'mtg' && !TOK) loadTok().then(j => { if (j && tokSyncAll()) persistDecks('mtg'); if (j && game === 'mtg') renderDecks(); });
  const act = $('optDeck').value, q = ($('deckQ')?.value || '').trim().toLowerCase(), flt = $('deckF')?.value || '';
  if (!textReady() && decks().length) loadText(game).then(() => { renderDecks(); }).catch(() => {});
  const list = decks().filter(d => {
    if (q && !(d.name.toLowerCase().includes(q) || allEntries(d).some(([, c]) => String(c.name).toLowerCase().includes(q) || String(c.name_en || '').toLowerCase().includes(q)))) return false;
    if (flt === 'commander' && d.format !== 'commander') return false;
    if (flt === 'constructed' && d.format !== 'constructed') return false;
    if (flt === 'missing' && !allEntries(d).some(([k, c]) => ownedFor(k, c) < c.anzahl)) return false;
    return true;
  });
  const sum = (items) => items.reduce((s, it) => s + it.c.anzahl, 0);
  $('decks').innerHTML = list.map(d => {
    const n = mainN(d), sn = sideN(d), ent = allEntries(d);
    let dv = 0, priced = 0, missV = 0;
    if (dPrice()) for (const [k, c] of ent) { const p = priceFor(k, c); if (p != null) { dv += p * c.anzahl; priced++; const miss = Math.max(0, c.anzahl - ownedFor(k, c)); missV += p * miss; } }
    const issues = deckIssues(d), isOpen = openDecks.has(d.id) || (q && ent.length);
    const idn = game === 'mtg' && d.format === 'commander' ? deckIdentity(d) : null, L = game === 'op' ? opLeader(d) : null;
    const cmd = new Set(d.commander || []), { groups } = deckOrder(d), st = deckStats(d);
    const grpHTML = g => {
      if (g.subs) { const tot = g.subs.reduce((s, x) => s + sum(x.items), 0); if (!tot) return ''; const key = d.id + ':' + g.gid;
        return `<details class="dgrp" data-g="${esc(key)}"${closedGrp.has(key) ? '' : ' open'}><summary>${esc(g.lab)} <b>${tot}</b></summary>${g.subs.map(grpHTML).join('')}</details>`; }
      if (!g.items.length) return ''; const key = d.id + ':' + g.gid;
      return `<details class="dgrp${g.gid === 'side' ? ' side' : ''}" data-g="${esc(key)}"${closedGrp.has(key) ? '' : ' open'}><summary>${esc(g.lab)} <b>${sum(g.items)}</b></summary>${g.items.map(it => cardRowHTML(d, it.k, it.c, !!it.side, cmd.has(it.k))).join('')}</details>`;
    };
    return `<details class="deck${d.id === act ? ' active' : ''}" data-d="${esc(d.id)}"${isOpen ? ' open' : ''}>
      <summary><span class="dname">${esc(d.name)}${d.id === act ? '<span class="tag">wird befüllt</span>' : ''}${issues.length ? '<span class="tag warn">' + issues.length + ' Hinweis' + (issues.length > 1 ? 'e' : '') + '</span>' : ''}</span>
        <small>${game === 'ygo' ? ygoCounts(d) : n + ' Karten' + (sn ? ' + ' + sn + ' Sideboard' : '')}${d.format ? ' · ' + esc((FORMATS_G[game][d.format] || '').split(' (')[0]) : ''}${idn ? ' · ' + [...idn].map(x => `<span class="sym s${x}">${x}</span>`).join('') : ''}${L ? ' · ' + esc(L.en || L.jp) + ' ' + [...L.col].map(k => `<span class="opc o${k}" title="${OPC[k]}"></span>`).join('') : ''}${dPrice() && priced ? ' · ' + eur(dv) : ''}</small></summary>
      <label class="deckpick">Format / Regeln<select data-fmt="1">${Object.entries(FORMATS_G[game]).map(([k, v]) => `<option value="${k}"${(d.format || '') === k ? ' selected' : ''}>${v}</option>`).join('')}</select></label>
      ${issues.length ? `<ul class="issues">${issues.slice(0, 12).map(t => `<li>${esc(t)}</li>`).join('')}${issues.length > 12 ? `<li>… und ${issues.length - 12} weitere</li>` : ''}</ul>` : ''}
      ${dPrice() ? `<div class="dval"><b>Deckwert:</b> ${priced ? eur(dv) : '–'} <span class="muted">(${priced} von ${ent.length} Karten mit Preis${missV ? ' · fehlende Karten: ' + eur(missV) : ''})</span>${game !== 'op' && priced < ent.length ? ' <button data-x="prices" class="toDeck">Fehlende Preise laden</button>' : ''}${game === 'op' ? '<br><span class="muted">Für One Piece gibt es noch keine Preisquelle – Preise kommen nur aus der Sammlung.</span>' : ''}</div>` : ''}
      ${st.length ? `<details class="statbox" data-st="${esc(d.id)}"${openStats.has(d.id) ? ' open' : ''}><summary>Statistik <span class="muted">(${st.length} Bereiche)</span></summary>
        <div class="row" style="margin-top:6px"><button class="toDeck" data-x="stall">alle Bereiche auf</button><button class="toDeck" data-x="stnone">alle zu</button></div>
        <div class="stats2">${st.map(b => `<details class="sblk${b.wide ? ' wide' : ''}" data-b="${esc(d.id + ':' + b.id)}"${closedBlk.has(d.id + ':' + b.id) ? '' : ' open'}><summary><h4>${b.t}</h4></summary>${b.h}</details>`).join('')}</div></details>` : ''}
      <h4 style="margin-top:14px">Karten <span class="muted" style="font-weight:400">· Name antippen = Kartenbild</span></h4>
      ${groups.map(grpHTML).join('') || '<p class="muted">Noch leer. Im Deckbau Karten suchen oder beim Scannen dieses Deck wählen.</p>'}${game === 'mtg' ? tokHTML(d) : ''}
      <div class="row">${d.id === act ? '' : '<button data-x="use">Dieses Deck befüllen</button>'}<button data-x="copy">Deckliste kopieren</button><button data-x="miss">Fehlende kopieren</button><button data-x="ren">Umbenennen</button><button class="del" data-x="del">Deck löschen</button></div>
    </details>`;
  }).join('') || `<p class="muted">${decks().length ? 'Kein Deck passt zur Suche.' : 'Noch keine Decks.'}</p>`;
}
$('decks').addEventListener('toggle', e => {
  const t = e.target; if (!t.matches?.('details')) return;
  if (t.matches('details.deck')) { if (t.open) openDecks.add(t.dataset.d); else openDecks.delete(t.dataset.d); }
  else if (t.matches('details.statbox')) { if (t.open) openStats.add(t.dataset.st); else openStats.delete(t.dataset.st); }
  else if (t.matches('details.sblk')) { if (t.open) closedBlk.delete(t.dataset.b); else closedBlk.add(t.dataset.b); }
  else if (t.matches('details.dgrp')) { if (t.open) closedGrp.delete(t.dataset.g); else closedGrp.add(t.dataset.g); }
}, true);
$('decks').addEventListener('change', e => {
  if (!e.target.dataset.fmt) return;
  const d = decks().find(x => x.id === e.target.closest('.deck').dataset.d); if (!d) return;
  d.format = e.target.value; persistDecks(); openDecks.add(d.id); renderDecks();
});
for (const id of ['deckQ', 'deckF']) $(id).addEventListener(id === 'deckQ' ? 'input' : 'change', renderDecks);
$('deckReset').addEventListener('click', () => { $('deckQ').value = ''; $('deckF').value = ''; renderDecks(); });
try { $('dPrice').checked = localStorage.getItem('kb_dprice') === '1'; } catch {}
$('dPrice').addEventListener('change', () => { try { localStorage.setItem('kb_dprice', $('dPrice').checked ? '1' : '0'); } catch {} renderDecks(); });
$('decks').addEventListener('click', async e => {
  const b = e.target.closest('button[data-x]'); if (!b) return;
  const box = b.closest('.deck'), d = decks().find(x => x.id === box.dataset.d); if (!d) return;
  const x = b.dataset.x, row = b.closest('.card');
  if (x === 'stall' || x === 'stnone') { e.preventDefault(); for (const s of box.querySelectorAll('details.sblk')) s.open = x === 'stall'; return; }
  if (x === 'tokreset') { d.tokOff = []; persistDecks(); renderDecks(); return; }
  const trow = b.closest('.tokrow');
  if (trow) {
    const k = trow.dataset.t, t = d.tok?.[k]; if (!t) return;
    if (x === 't1') t.anzahl++;
    else if (x === 't-1') { if (--t.anzahl < 1) { delete d.tok[k]; (d.tokOff ||= []).push(k); } }
    persistDecks(); renderDecks(); return;
  }
  if (row) {
    const k = row.dataset.k, side = !!row.dataset.side, box2 = side ? (d.side = d.side || {}) : d.cards, c = box2[k]; if (!c) return;
    if (x === 'view') { const { flat } = deckOrder(d); openZoomDeck(d, Math.max(0, flat.findIndex(it => it.k === k && !!it.side === side))); return; }
    if (x === 'cmd') {
      d.commander = d.commander || [];
      d.commander = d.commander.includes(k) ? d.commander.filter(y => y !== k) : [...d.commander, k];
      persistDecks(); renderDecks(); return;
    }
    if (x === 'side') {
      const to = side ? d.cards : (d.side = d.side || {});
      to[k] = to[k] || { ...c, anzahl: 0 }; to[k].anzahl++;
      if (--c.anzahl < 1) { delete box2[k]; if (!side && d.commander) d.commander = d.commander.filter(y => y !== k); }
      persistDecks(); renderDecks(); return;
    }
    if (x === '1') {
      const why = side ? '' : ruleBlock(d, c); if (why) { box.querySelector('.issues')?.remove(); msgDeck(b, why); return; }
      c.anzahl++;
      const C = coll(); if (C[k]) { C[k].anzahl = Math.max(C[k].anzahl, deckNeed(k)); persist(); renderColl(); }
    } else if (--c.anzahl < 1) { delete box2[k]; if (!side && d.commander) d.commander = d.commander.filter(y => y !== k); }
    persistDecks(); renderDecks(); return;
  }
  if (x === 'prices') {
    if (!navigator.onLine) { b.textContent = 'Kein Internet'; return; }
    const ent = allEntries(d).filter(([k, c]) => priceFor(k, c) == null); let ok = 0;
    for (let i = 0; i < ent.length; i++) { b.textContent = 'Lade ' + (i + 1) + ' / ' + ent.length + ' …'; const p = await fetchDeckPrice(game, ent[i][1]); if (p != null) { ent[i][1].preis = p; ent[i][1].preis_datum = Date.now(); ok++; } await sleep(game === 'mtg' ? 110 : 60); }
    persistDecks(); renderDecks(); return;
  }
  if (x === 'use') { $('optDeck').value = d.id; $('optDeck').dispatchEvent(new Event('change')); showPage('scan'); }
  if (x === 'miss') {
    const txt = allEntries(d).map(([k, c]) => [c, c.anzahl - ownedFor(k, c)]).filter(([, n]) => n > 0).map(([c, n]) => game === 'op' ? n + 'x' + opBase(c) : n + ' ' + (game === 'mtg' ? (c.name_en || c.name) : c.name)).join('\n');
    try { await navigator.clipboard.writeText(txt || '(nichts fehlt)'); b.textContent = txt ? 'Kopiert ✓' : 'Nichts fehlt 🎉'; } catch { b.textContent = 'Kopieren blockiert'; }
    setTimeout(() => b.textContent = 'Fehlende kopieren', 1800); return;
  }
  if (x === 'copy') { try { await navigator.clipboard.writeText(deckText(d)); b.textContent = 'Kopiert ✓'; } catch { b.textContent = 'Kopieren blockiert'; } setTimeout(() => b.textContent = 'Deckliste kopieren', 1500); }
  if (x === 'ren') {
    const inp = document.createElement('input'); inp.value = d.name; inp.setAttribute('aria-label', 'Neuer Deckname');
    b.replaceWith(inp); inp.focus(); inp.select();
    const done = () => { const v = inp.value.trim(); if (v) d.name = v; persistDecks(); fillDeckPick(); renderDecks(); };
    inp.addEventListener('keydown', ev => { if (ev.key === 'Enter') done(); }); inp.addEventListener('blur', done, { once: true });
  }
  if (x === 'del') {
    if (!b.classList.contains('sure')) { b.classList.add('sure'); b.textContent = 'Wirklich löschen? (Sammlung bleibt)'; setTimeout(() => { b.classList.remove('sure'); b.textContent = 'Deck löschen'; }, 4000); return; }
    DECKS[game] = decks().filter(y => y !== d); persistDecks(); fillDeckPick(); renderDecks(); renderColl();
  }
});
function msgDeck(b, t) { const r = b.closest('.card'); const p = document.createElement('div'); p.className = 'rulemsg'; p.textContent = t; r.after(p); setTimeout(() => p.remove(), 3500); }
/* Besitz einer Deckkarte: bei gescannten Karten genau dieser Druck, sonst jede Ausgabe derselben Karte */
function ownedFor(k, c) {
  const C = coll(); if (C[k]) return C[k].anzahl || 0;
  const ok = ownKey(c); if (!ok) return 0;
  return Object.values(C).filter(x => ownKey(x) === ok).reduce((s, x) => s + (+x.anzahl || 0), 0);
}
function ownTag(k, c) {
  const n = ownedFor(k, c);
  return n >= c.anzahl ? `<span class="own2">✓ ${n}× in der Sammlung</span>` : `<span class="miss2">fehlt${n ? ' (' + n + ' von ' + c.anzahl + ' da)' : ''}</span>`;
}
/* wie viele Exemplare einer Karte stecken mindestens in einem Deck (Deck + Sideboard) */
function deckNeed(k) { return Math.max(0, ...decks().map(d => (d.cards[k]?.anzahl || 0) + (d.side?.[k]?.anzahl || 0))); }

/* ================= Deckbuilder (Magic, Pokémon, One Piece) ================= */
let ORA = null, oraLoading = null, bOpen = 20;
/* Sonderkarten, die man nicht in normale Decks spielt (Vanguard, Schemes, Planes, Conspiracies, Dungeons …) */
const NOT_PLAYABLE = /^(Vanguard|Scheme|Ongoing Scheme|Plane|Phenomenon|Conspiracy|Dungeon|Emblem|Hero|Stickers|Card|Token|Bounty|Attraction)\b/;
const FMT_DE = { standard: 'Standard', pioneer: 'Pioneer', modern: 'Modern', legacy: 'Legacy', vintage: 'Vintage', commander: 'Commander', pauper: 'Pauper', brawl: 'Brawl' };
async function loadOracle() {
  if (ORA) return ORA;
  if (!oraLoading) oraLoading = (async () => {
    await loadDB('mtg');
    $('bCount').textContent = 'Lade Regeltexte (ca. 5 MB, nur beim ersten Mal) …';
    const j = await (await fetch('data/magic_oracle.json')).json();
    const N = DB.mtg.names;
    ORA = { fmt: j.fmt, byEn: null, list: j.o.map((o, i) => ({ i, en: N[i].en, de: N[i].de, cost: o[0], cmc: o[1], col: o[2], id: o[3], tEn: o[4], tDe: o[5], xEn: o[6], xDe: o[7], pt: o[8], leg: o[9], img: o[10] || '', imgDe: o[11] || '',
      nameHay: norm(N[i].en) + ' ' + norm(N[i].de), hay: (o[6] + ' ' + o[7]).toLowerCase() })).filter(c => c.tEn && !NOT_PLAYABLE.test(c.tEn)) };
    ORA.byEn = new Map(ORA.list.map(c => [c.en, c]));
    for (const c of ORA.list) c.sets = new Set((DB.mtg.byName.get(c.i) || []).map(p => p.set.code));
    $('bFmts').innerHTML = ORA.fmt.map((f, b) => `<button data-f="${b}" aria-pressed="false">${FMT_DE[f] || f}</button>`).join('');
    for (const btn of $('bFmts').querySelectorAll('button')) btn.addEventListener('click', () => { btn.setAttribute('aria-pressed', btn.getAttribute('aria-pressed') !== 'true'); bOpen = 20; runBuild(); });
    return ORA;
  })();
  try { return await oraLoading; } catch (e) { oraLoading = null; throw e; }
}
const sfImg = (id, size) => id ? `https://cards.scryfall.io/${size}/front/${id[0]}/${id[1]}/${id}.jpg` : '';
function cardImg(c) { const de = langPref() === 'Deutsch' && c.imgDe; return { src: sfImg(de ? c.imgDe : c.img, 'normal'), alt: sfImg(c.img, 'normal') }; }
function symHTML(cost) {
  return String(cost || '').replace(/\{([^}]+)\}/g, (_, t) => {
    const k = t.replace('/', '');
    const cls = /^[WUBRGC]$/.test(t) ? 's' + t : /[WUBRG]/.test(t) ? 's' + t.match(/[WUBRG]/)[0] : 'sC';
    return `<span class="sym ${cls}" title="${esc(t)}">${esc(k.length > 2 ? k.slice(0, 2) : k)}</span>`;
  });
}
const ptypeHTML = types => [...(types || '')].map(t => `<span class="ptype t${t}" title="${PT[t] || t}">${t}</span>`).join('');
const pcostHTML = txt => String(txt || '').replace(/\{([A-Z])\}/g, (_, t) => `<span class="ptype t${t}" title="${PT[t] || t}">${t}</span>`);
const opcHTML = col => [...(col || '')].map(k => `<span class="opc o${k}" title="${OPC[k] || k}"></span>`).join('');
function fillBDeck() {
  const v = $('bDeck').value;
  $('bDeck').innerHTML = decks().length ? decks().map(d => `<option value="${esc(d.id)}">Deck „${esc(d.name)}“</option>`).join('') : '<option value="">– erst im Reiter Decks ein Deck anlegen –</option>';
  if (decks().some(d => d.id === v)) $('bDeck').value = v; else if (activeDeck()) $('bDeck').value = activeDeck().id;
}
const BNOTE = {
  mtg: 'Karten nach Stichworten, Typ, Manawert, Farben und Editionen suchen und in ein Deck legen. Karten, die du nicht besitzt, werden im Deck als „fehlt“ markiert.',
  pkmn: 'Pokémon-, Trainer- und Energiekarten nach Typ, Stufe, Format und Editionen suchen und in ein Deck legen.',
  op: 'One-Piece-Karten nach Farbe, Kosten, Konter, Merkmal und Editionen suchen. Mit „passt zum Leader“ siehst du nur Karten, die ins gewählte Deck dürfen.',
  ygo: 'Yu-Gi-Oh!-Karten nach Art, Attribut, Typ, Stufe, Format und Editionen suchen. Mit „passt zum Format des Decks“ siehst du nur Karten, die (noch) ins gewählte Deck dürfen.'
};
async function openBuilder() {
  for (const [g, id] of [['mtg', 'bForm'], ['pkmn', 'bFormP'], ['op', 'bFormO'], ['ygo', 'bFormY']]) $(id).hidden = g !== game;
  $('bShared').hidden = false; $('bList').hidden = false;
  $('bNote').textContent = BNOTE[game];
  fillBDeck();
  if (bSetsGame !== game) { bSets.clear(); bSetsGame = game; $('bSetQ').value = ''; }
  if (!textReady()) $('bList').innerHTML = '';
  try { await loadText(game); if (!$('bSets').dataset.g || $('bSets').dataset.g !== game) fillBSets(); runBuild(); }
  catch { $('bCount').textContent = 'Kartentexte konnten nicht geladen werden (Internet beim ersten Mal nötig).'; }
}
const selC = () => [...document.querySelectorAll('#bColors [aria-pressed=true]')].map(b => b.dataset.c);
const selM = () => [...document.querySelectorAll('#bCmc [aria-pressed=true]')].map(b => +b.dataset.v);
const selP = id => [...document.querySelectorAll('#' + id + ' [aria-pressed=true]')].map(b => b.dataset.v);
for (const b of document.querySelectorAll('#bColors button, #bCmc button, #bpTypes button, #bpFmt button, #boColors button, #boCost button, #byAttr button, #byLv button, #byFmt button')) b.addEventListener('click', () => { b.setAttribute('aria-pressed', b.getAttribute('aria-pressed') !== 'true'); bOpen = 20; runBuild(); });
let bt;
for (const id of ['bName', 'bText', 'bSub', 'bpName', 'bpText', 'boName', 'boText', 'boType', 'byName', 'byText', 'byArch']) $(id).addEventListener('input', () => { clearTimeout(bt); bt = setTimeout(() => { bOpen = 20; runBuild(); }, 250); });
for (const id of ['bType', 'bCMode', 'bSort', 'bOwned', 'bFit', 'bpCat', 'bpTT', 'bpStage', 'bpSort', 'bpOne', 'boCat', 'boCtr', 'boSort', 'boFit', 'boTrig', 'byKind', 'byFrame', 'bySub', 'byRace', 'bySort', 'byFit']) $(id).addEventListener('change', () => { bOpen = 20; runBuild(); });
$('bReset2').addEventListener('click', () => $('bReset').click());
$('bReset').addEventListener('click', () => {
  $('zoom').hidden = true; document.body.style.overflow = '';
  for (const id of ['bName', 'bText', 'bSub', 'bpName', 'bpText', 'boName', 'boText', 'boType', 'bSetQ', 'byName', 'byText', 'byArch']) $(id).value = '';
  for (const id of ['bType', 'bpCat', 'bpTT', 'bpStage', 'boCat', 'boCtr', 'byKind', 'byFrame', 'bySub', 'byRace']) $(id).value = '';
  for (const b of document.querySelectorAll('#bFmts button, #bColors button, #bCmc button, #bpTypes button, #bpFmt button, #boColors button, #boCost button, #byAttr button, #byLv button, #byFmt button')) b.setAttribute('aria-pressed', 'false');
  $('bOwned').checked = false; $('bCMode').value = 'any'; $('boTrig').checked = false;
  bSets.clear(); if (textReady()) fillBSets();
  bOpen = 20; runBuild();
});
/* Editionen-Filter (mehrere wählbar) – gilt fürs gerade gewählte Spiel */
const bSets = new Set(); let bSetsGame = '';
function fillBSets() {
  const q = norm($('bSetQ').value || ''), C = Object.values(coll());
  const all = setsOf().filter(st => game !== 'mtg' || DB.mtg.bySet.has(st.id));
  const mine = new Set(); for (const c of C) for (const st of all) if ((game !== 'pkmn' && c.setcode && c.setcode === st.code) || (game === 'pkmn' && c.edition === st.label)) mine.add(st.id);
  const hit = st => !q || norm(st.label + ' ' + (st.alt || '') + ' ' + st.code).includes(q);
  const row = st => `<label><input type="checkbox" data-set="${esc(st.id)}" ${bSets.has(st.id) ? 'checked' : ''}><span>${esc(st.label)} ${st.code ? `<span class="muted">(${esc(st.code)})</span>` : ''}</span><span class="yr">${esc((st.date || '').slice(0, 4))}</span></label>`;
  const byDateDesc = (a, b) => (b.date || '').localeCompare(a.date || '') || (game === 'op' ? b.id.localeCompare(a.id) : 0);
  const m = all.filter(st => mine.has(st.id) && hit(st)).sort(byDateDesc), rest = all.filter(st => !mine.has(st.id) && hit(st)).sort(byDateDesc);
  $('bSets').innerHTML = (m.length ? '<div class="sh">Aus meiner Sammlung</div>' + m.map(row).join('') : '') + `<div class="sh">Alle Editionen${game === 'op' ? '' : ' (neueste zuerst)'}</div>` + (rest.map(row).join('') || '<p class="muted" style="padding:8px 10px">Keine Edition gefunden.</p>');
  $('bSets').dataset.g = game;
  fillBSetSel();
}
function fillBSetSel() {
  const byId = new Map(setsOf().map(st => [st.id, st]));
  $('bSetSel').innerHTML = [...bSets].map(id => `<button data-unset="${esc(id)}" aria-label="Edition entfernen">${esc(byId.get(id)?.label || id)} ✕</button>`).join('') + (bSets.size > 1 ? '<button data-unset="*" style="background:none;color:inherit">alle entfernen</button>' : '');
}
$('bSets').addEventListener('change', e => {
  const id = e.target.dataset?.set; if (!id) return;
  if (e.target.checked) bSets.add(id); else bSets.delete(id);
  fillBSetSel(); bOpen = 20; runBuild();
});
$('bSetSel').addEventListener('click', e => {
  const id = e.target.closest('[data-unset]')?.dataset.unset; if (!id) return;
  if (id === '*') bSets.clear(); else bSets.delete(id);
  fillBSets(); bOpen = 20; runBuild();
});
let bst; $('bSetQ').addEventListener('input', () => { clearTimeout(bst); bst = setTimeout(() => { if (textReady()) fillBSets(); }, 200); });
/* Stichworte: ";" trennt mehrere Begriffe (alle müssen vorkommen), "…" = genaue Wortfolge */
const kwWords = raw => raw.split(';').flatMap(t => {
  const phr = [...t.matchAll(/["„“”]([^"„“”]+)["„“”]/g)].map(m => m[1].trim().toLowerCase()).filter(Boolean);
  const rest = t.replace(/["„“”][^"„“”]*["„“”]?/g, ' ').toLowerCase().split(/\s+/).filter(Boolean);
  return [...phr, ...rest];
});
/* Einheitliche Ansicht eines Deckbau-Treffers */
function bView(x) {
  if (game === 'mtg') return { key: 'n:' + x.en, nm: x.de || x.en, alt: x.de && x.de !== x.en ? x.en : '', costH: symHTML(x.cost), sub: (x.tDe || x.tEn) + (x.pt ? ' · ' + x.pt : ''), text: x.xDe || x.xEn, img: cardImg(x), own: x.en,
    entry: { name: x.de || x.en, name_en: x.en, setcode: '', nummer: '', edition: '' } };
  if (game === 'pkmn') {
    const o = x.o, de = langPref() === 'Deutsch', nm = (de && x.de) ? x.de : x.en, h = hitFromP(x);
    const sub = o.cat === 'P' ? ['Pokémon', PSTAGE[o.stage] || o.stage, o.sfx, o.hp ? o.hp + ' KP' : ''].filter(Boolean).join(' · ') : o.cat === 'T' ? 'Trainer · ' + (PTT[o.tt] || o.tt || '') : (o.et === 'Normal' ? 'Basis-Energie' : 'Spezial-Energie');
    return { key: 'p:' + x.set.id + ':' + x.id, nm, alt: nm !== x.en ? x.en : '', costH: ptypeHTML(o.types), sub: sub + ' · ' + (x.set.de || x.set.en) + ' ' + h.nummer + (o.reg ? ' · ' + o.reg : ''), text: pcostHTML(esc(de && o.xDe ? o.xDe : o.xEn)), textIsHTML: 1, img: pkImg(x, 'low'), imgBig: pkImg(x), own: x.en,
      entry: { name: nm, name_en: x.en, setcode: x.set.code || '', nummer: h.nummer, edition: x.set.de || x.set.en, uid: x.set.id + ':' + x.id } };
  }
  if (game === 'ygo') {
    const de = langPref() !== 'Englisch', nm = (de && x.de) ? x.de : x.en, ps = DB.ygo.byCard.get(x.i) || [];
    const lim = ['', ' · semi-limitiert', ' · limitiert', ' · verboten', ''][x.tcg] || '';
    return { key: 'y:' + x.en, nm, alt: nm !== x.en ? x.en : '', costH: x.kind === 'M' ? `<span class="yat ya${x.attr}" title="${YATTR[x.attr] || ''}">${esc((YATTR[x.attr] || x.attr || '').slice(0, 3))}</span>` : `<span class="yat ya${x.kind}">${x.kind === 'S' ? 'Zau' : 'Fal'}</span>`,
      sub: ygoTypeLine(x, true) + lim + (x.tcg === 4 ? ' · nicht im TCG' : ''), text: de && x.txDe ? x.txDe : x.txEn, img: ygoImg(x, true), imgBig: ygoImg(x), own: x.en,
      entry: { name: nm, name_en: x.en, setcode: '', nummer: '', edition: '' } };
  }
  const jp = langPref() === 'Japanisch', nm = (jp && x.jp) ? x.jp : (x.en || x.jp);
  const sub = [OPCAT[x.cat], x.cost != null ? (x.cat === 'L' ? 'Leben ' : 'Kosten ') + x.cost : '', x.pow != null ? x.pow + ' Power' : '', x.ctr ? 'Konter +' + x.ctr : '', (jp ? x.tyJp : x.tyEn || x.tyJp).replace(/\|/g, ' / ')].filter(Boolean).join(' · ');
  const fx = (jp && x.fxJp ? x.fxJp : x.fxEn || x.fxJp) + ((jp ? x.trJp : x.trEn) ? '\n[Trigger] ' + (jp ? x.trJp : x.trEn) : '');
  const pr = DB.op.byBaseP.get(x.id) || [], first = pr.find(p => p.fid === x.id) || pr[0];
  return { key: 'o:' + x.id, nm, alt: x.id + (nm !== x.en && x.en ? ' · ' + x.en : ''), costH: opcHTML(x.col), sub, text: fx, img: opImg(first?.fid || x.id, jp || (first && !(first.img & 1))), own: x.id,
    entry: { name: x.en || x.jp, name_en: x.en || x.jp, setcode: x.id.split('-')[0], nummer: x.id, edition: '', uid: x.id } };
}
let bRes = [];
function runBuild() {
  if (!textReady() || curPage !== 'build') return;
  const C = Object.values(coll()), d = decks().find(x => x.id === $('bDeck').value), owned = $('bOwned').checked;
  if (game === 'mtg') {
    const words = kwWords($('bText').value);
    const nameQ = $('bName').value.trim().split(/\s+/).map(norm).filter(Boolean);
    const sub = $('bSub').value.trim().toLowerCase(), type = $('bType').value, cols = selC(), mode = $('bCMode').value, cm = selM();
    const fmtMask = [...document.querySelectorAll('#bFmts [aria-pressed=true]')].reduce((m, b) => m | (1 << +b.dataset.f), 0);
    const own = owned ? new Set(C.map(c => c.name_en)) : null;
    const typeParts = type ? type.split(' ') : [];
    const fitId = $('bFit').checked && d?.format === 'commander' ? deckIdentity(d) : null;
    bRes = ORA.list.filter(c => {
      if (nameQ.length && !nameQ.every(w => c.nameHay.includes(w))) return false;
      if (words.length && !words.every(w => c.hay.includes(w))) return false;
      if (typeParts.length && !typeParts.every(t => c.tEn.includes(t))) return false;
      if (sub && !(c.tEn.toLowerCase().includes(sub) || c.tDe.toLowerCase().includes(sub))) return false;
      if (cm.length && !cm.some(v => v === 7 ? c.cmc >= 7 : Math.floor(c.cmc) === v)) return false;
      if (fmtMask && !(c.leg & fmtMask)) return false;
      if (bSets.size && ![...bSets].some(s => c.sets.has(s))) return false;
      if (own && !own.has(c.en)) return false;
      if (fitId && ![...c.id].every(x => fitId.has(x))) return false;
      if (cols.length) {
        const want = cols.filter(x => x !== 'C'), colorless = cols.includes('C');
        const cc = mode === 'id' ? c.id : c.col;
        if (mode === 'any') { if (!(want.some(x => cc.includes(x)) || (colorless && !cc))) return false; }
        else if (mode === 'all') { if (!want.every(x => cc.includes(x)) || (colorless && cc)) return false; }
        else if (mode === 'exact') { if (cc.length !== want.length || !want.every(x => cc.includes(x))) return false; }
        else if (mode === 'id') { if (![...cc].every(x => want.includes(x))) return false; }
      }
      return true;
    });
    const base = $('bSort').value === 'name' ? (a, b) => (a.de || a.en).localeCompare(b.de || b.en, 'de') : (a, b) => a.cmc - b.cmc || (a.de || a.en).localeCompare(b.de || b.en, 'de');
    const q = nameQ.join('');
    const rank = c => { if (!q) return 0; const de = norm(c.de), en = norm(c.en); return de === q || en === q ? 0 : de.startsWith(q) || en.startsWith(q) ? 1 : 2; };
    bRes.sort((a, b) => rank(a) - rank(b) || base(a, b));
  } else if (game === 'pkmn') {
    const words = kwWords($('bpText').value), nameQ = $('bpName').value.trim().split(/\s+/).map(norm).filter(Boolean);
    const cat = $('bpCat').value, tt = $('bpTT').value, stage = $('bpStage').value, types = selP('bpTypes'), fm = selP('bpFmt').reduce((m, v) => m | +v, 0);
    const own = owned ? new Set(C.map(c => c.name_en)) : null;
    let res = DB.pkmn.cards.filter(c => {
      const o = c.o; if (!o || o.serie === 'tcgp') return false;
      if (nameQ.length && !nameQ.every(w => c.nameHay.includes(w))) return false;
      if (words.length && !words.every(w => c.hay.includes(w))) return false;
      if (cat && o.cat !== cat) return false;
      if (tt && !(o.cat === 'T' && o.tt === tt)) return false;
      if (stage && !(stage.startsWith('s:') ? o.sfx === stage.slice(2) : o.stage === stage)) return false;
      if (types.length && !types.some(t => o.types.includes(t))) return false;
      if (fm && !(o.leg & fm)) return false;
      if (bSets.size && !bSets.has(c.set.id)) return false;
      if (own && !own.has(c.en)) return false;
      return true;
    });
    if ($('bpOne').checked) { const seen = new Map(); for (const c of res) { const k = c.en + '|' + c.o.xEn; const old = seen.get(k); if (!old || (c.set.date || '') > (old.set.date || '')) seen.set(k, c); } res = [...seen.values()]; }
    const so = $('bpSort').value, de = langPref() === 'Deutsch', nmOf = c => (de && c.de) ? c.de : c.en;
    const q = nameQ.join(''), rank = c => { if (!q) return 0; const a = norm(c.de || ''), b = norm(c.en); return a === q || b === q ? 0 : a.startsWith(q) || b.startsWith(q) ? 1 : 2; };
    res.sort((a, b) => rank(a) - rank(b) || (so === 'hp' ? (b.o.hp - a.o.hp) : so === 'new' ? (b.set.date || '').localeCompare(a.set.date || '') : 0) || nmOf(a).localeCompare(nmOf(b), 'de'));
    bRes = res;
  } else if (game === 'ygo') {
    const words = kwWords($('byText').value), nameQ = $('byName').value.trim().split(/\s+/).map(norm).filter(Boolean), arch = norm($('byArch').value || '');
    const kind = $('byKind').value, frame = $('byFrame').value, sub = $('bySub').value, race = $('byRace').value, attrs = selP('byAttr'), lvs = selP('byLv').map(Number), fmts = selP('byFmt');
    const own = owned ? new Set(C.map(c => c.name_en)) : null, fitD = $('byFit').checked && d && ['tcg', 'goat', 'edison'].includes(d.format) ? d : null;
    bRes = DB.ygo.cards.filter(c => {
      if (nameQ.length && !nameQ.every(w => c.nameHay.includes(w))) return false;
      if (arch && !c.nameHay.includes(arch) && !(c.hay || '').includes($('byArch').value.trim().toLowerCase())) return false;
      if (words.length && !words.every(w => c.hay.includes(w))) return false;
      if (kind === 'X' ? !c.extra : kind === 'M' ? (c.kind !== 'M' || c.extra) : kind && c.kind !== kind) return false;
      if (frame && !(frame === 'normal' ? /normal/.test(c.cls) && !/effect/.test(c.cls) : frame === 'effect' ? /effect/.test(c.cls) : frame === 'tuner' ? /tuner/.test(c.cls) : c.sub.split('|').includes(frame))) return false;
      if (sub && !(c.kind !== 'M' && c.sub === sub)) return false;
      if (race && c.race !== race) return false;
      if (attrs.length && !attrs.includes(c.attr)) return false;
      if (lvs.length && !lvs.some(v => v === 10 ? c.lvl >= 10 : c.lvl === v)) return false;
      if (fmts.length && !fmts.some(f => (f === 'tcg' ? c.tcg : f === 'goat' ? c.goat : c.edi) < 3)) return false;
      if (bSets.size && ![...bSets].some(s => c.sets.has(s))) return false;
      if (own && !own.has(c.en)) return false;
      if (fitD && ygoLimit(fitD, c) === 0) return false;
      return true;
    });
    const so = $('bySort').value, de = langPref() !== 'Englisch', nmOf = c => (de && c.de) ? c.de : c.en;
    const q = nameQ.join(''), rank = c => { if (!q) return 0; const a = norm(c.de || ''), b = norm(c.en); return a === q || b === q ? 0 : a.startsWith(q) || b.startsWith(q) ? 1 : 2; };
    bRes.sort((a, b) => rank(a) - rank(b) || (so === 'lvl' ? (b.lvl - a.lvl) : so === 'atk' ? (b.atk - a.atk) : so === 'new' ? (b.first || '').localeCompare(a.first || '') : 0) || nmOf(a).localeCompare(nmOf(b), 'de'));
  } else {
    const words = kwWords($('boText').value), nameQ = $('boName').value.trim().split(/\s+/).map(norm).filter(Boolean), ty = $('boType').value.trim().toLowerCase();
    const cat = $('boCat').value, ctr = $('boCtr').value, cols = selP('boColors'), costs = selP('boCost').map(Number);
    const own = owned ? new Set(C.map(c => opBase(c))) : null, L = $('boFit').checked && d ? opLeader(d) : null;
    bRes = DB.op.cards.filter(c => {
      if (nameQ.length && !nameQ.every(w => c.nameHay.includes(w))) return false;
      if (words.length && !words.every(w => c.hay.includes(w))) return false;
      if (ty && !(c.tyEn + '|' + c.tyJp).toLowerCase().includes(ty)) return false;
      if (cat && c.cat !== cat) return false;
      if (ctr && String(c.ctr || 0) !== ctr) return false;
      if (cols.length && !cols.some(k => c.col.includes(k))) return false;
      if (costs.length && !costs.some(v => v === 10 ? (c.cost || 0) >= 10 : (c.cost || 0) === v)) return false;
      if ($('boTrig').checked && !c.trEn && !c.trJp) return false;
      if (bSets.size && ![...bSets].some(s => c.sets.has(s))) return false;
      if (own && !own.has(c.id)) return false;
      if (L && (c.cat === 'L' || ![...c.col].some(k => L.col.includes(k)))) return false;
      return true;
    });
    const so = $('boSort').value, q = nameQ.join(''), rank = c => { if (!q) return 0; const a = norm(c.en || ''), b = norm(c.jp || ''); return a === q || b === q ? 0 : a.startsWith(q) || b.startsWith(q) ? 1 : 2; };
    bRes.sort((a, b) => rank(a) - rank(b) || (so === 'name' ? 0 : so === 'power' ? (b.pow || 0) - (a.pow || 0) : so === 'id' ? a.id.localeCompare(b.id) : ((a.cost ?? 99) - (b.cost ?? 99))) || (a.en || a.jp).localeCompare(b.en || b.jp));
  }
  $('bCount').textContent = bRes.length.toLocaleString('de-DE') + ' Karten gefunden';
  $('bCountTop').textContent = $('bCount').textContent;
  const ownCount = new Map(); for (const c of C) { const k = ownKey(c); ownCount.set(k, (ownCount.get(k) || 0) + (+c.anzahl || 0)); }
  $('bList').innerHTML = bRes.slice(0, bOpen).map((x, i) => {
    const v = bView(x), have = ownCount.get(v.own) || 0, inDeck = d?.cards[v.key]?.anzahl || 0;
    const im = $('bImg').checked ? v.img : null;
    return `<div class="bcard${im && im.src ? ' withimg' : ''}">${im && im.src ? `<img class="cimg" loading="lazy" src="${esc(im.src)}" data-alt="${esc(im.alt)}" alt="${esc(v.nm)}" data-z="${i}">` : ''}<div class="binfo"><div class="top"><span><span class="nm" data-z="${i}" style="cursor:zoom-in">${esc(v.nm)}</span>${v.alt ? ' <span class="muted">(' + esc(v.alt) + ')</span>' : ''}</span><span>${v.costH}</span></div>
      <div class="tl">${esc(v.sub)}</div>
      ${v.text ? `<div class="tx">${v.textIsHTML ? v.text : esc(v.text)}</div>` : ''}
      <div class="acts">${have ? `<span class="own2">${have}× in der Sammlung</span>` : '<span class="muted">nicht in der Sammlung</span>'}
        ${d ? `<button class="go" data-b="${i}">+ ins Deck${inDeck ? ' (' + inDeck + ')' : ''}</button>` : ''}</div></div></div>`;
  }).join('') + (bRes.length > bOpen ? `<button id="bMore">Weitere ${Math.min(40, bRes.length - bOpen)} zeigen</button>` : '');
}
/* Bild fehlt in der gewählten Sprache -> andere nehmen */
const bFail = im => { if (!nextImg(im)) { im.closest('.bcard')?.classList.remove('withimg'); im.remove(); } };
$('bList').addEventListener('error', e => { if (e.target.tagName === 'IMG') bFail(e.target); }, true);
$('bList').addEventListener('load', e => { if (e.target.tagName === 'IMG' && isBackImg(e.target)) bFail(e.target); }, true);
$('bImg').addEventListener('change', () => { try { localStorage.setItem('kb_bimg', $('bImg').checked ? '1' : '0'); } catch {} runBuild(); });
try { if (localStorage.getItem('kb_bimg') === '0') $('bImg').checked = false; } catch {}
/* große Ansicht: wischen, direkt ins Deck legen – für Deckbau-Treffer und für Karten eines Decks */
let zList = [], zMode = 'build', zDeckId = '';
function zDeck() { return zMode === 'deck' ? decks().find(x => x.id === zDeckId) : decks().find(x => x.id === $('bDeck').value); }
function zItem(i) {
  if (zMode === 'build') return bView(zList[i]);
  const it = zList[i]; return { key: it.k, nm: it.c.name, sub: it.side ? 'Sideboard' : '', img: imgFor(it.c), side: it.side, c: it.c };
}
function zSlide(_, i) {
  const v = zItem(i), d = zDeck(), im = v.imgBig || v.img;
  return `<div class="zs" data-i="${i}">${im.src ? `<img loading="lazy" src="${esc(im.src)}" data-alt="${esc(im.alt)}" alt="${esc(v.nm)}">` : '<div class="noimg">kein Bild</div>'}
    <div class="zinfo"><div><b>${esc(v.nm)}</b> ${v.costH || ''}</div>${v.sub ? `<div class="tl">${esc(v.sub)}</div>` : ''}
      <div class="zown" data-own="${i}">${zOwn(v, d)}</div>
      ${d ? `<div class="row"><button class="zminus" data-zm="${i}" aria-label="eine aus dem Deck nehmen">−</button><button class="go zplus" data-zb="${i}">${zBtn(v, d)}</button></div>` : '<div class="muted">Zum Hinzufügen erst im Reiter Decks ein Deck anlegen.</div>'}</div></div>`;
}
function zOwn(v, d) {
  const C = coll(), c = zMode === 'deck' ? v.c : v.entry;
  const have = zMode === 'deck' ? ownedFor(v.key, c) : Object.values(C).filter(x => ownKey(x) === v.own).reduce((s, x) => s + (+x.anzahl || 0), 0);
  const box = v.side ? (d?.side || {}) : (d?.cards || {}), inDeck = box[v.key]?.anzahl || 0;
  return (have ? `<span class="own2">${have}× in der Sammlung</span>` : '<span class="muted">nicht in der Sammlung</span>') + (inDeck ? ` · <span class="own2">${inDeck}× ${v.side ? 'im Sideboard' : 'im Deck'}</span>` : '');
}
const zBtn = (v, d) => zMode === 'deck' ? '+ eine mehr' : '+ ins Deck „' + esc(d.name) + '“';
function openZoom(i) {
  if ($('zoom').hidden) try { history.pushState({ pg: curPage, zoom: 1 }, ''); } catch {}
  zMode = 'build';
  zList = bRes.slice(0, Math.max(bOpen, i + 1));
  $('zRail').innerHTML = zList.map(zSlide).join('') + (bRes.length > zList.length ? '<div class="zs"><button class="go" id="zMore">Weitere Karten laden</button></div>' : '');
  showZoom(i);
}
function openZoomDeck(d, i) {
  if ($('zoom').hidden) try { history.pushState({ pg: curPage, zoom: 1 }, ''); } catch {}
  zMode = 'deck'; zDeckId = d.id; zList = deckOrder(d).flat;
  $('zRail').innerHTML = zList.map(zSlide).join('');
  showZoom(i);
}
function showZoom(i) { $('zoom').hidden = false; document.body.style.overflow = 'hidden'; requestAnimationFrame(() => { $('zRail').scrollLeft = i * $('zRail').clientWidth; zPos(); }); }
function closeZoom(fromHistory) { if (!fromHistory && history.state?.zoom) { history.back(); return; } $('zoom').hidden = true; document.body.style.overflow = ''; if (zMode === 'deck') renderDecks(); else runBuild(); }
const zIdx = () => Math.round($('zRail').scrollLeft / Math.max(1, $('zRail').clientWidth));
function zPos() { $('zPos').textContent = Math.min(zIdx() + 1, zList.length) + ' / ' + (zMode === 'deck' ? zList.length : bRes.length); }
function zGo(dir) { const r = $('zRail'); r.scrollTo({ left: (zIdx() + dir) * r.clientWidth, behavior: 'smooth' }); }
let zt; $('zRail').addEventListener('scroll', () => { clearTimeout(zt); zt = setTimeout(zPos, 80); });
$('zClose').addEventListener('click', () => closeZoom());
$('zPrev').addEventListener('click', () => zGo(-1));
$('zNext').addEventListener('click', () => zGo(1));
document.addEventListener('keydown', e => {
  if ($('zoom').hidden) return;
  if (e.key === 'Escape') closeZoom(); else if (e.key === 'ArrowRight') zGo(1); else if (e.key === 'ArrowLeft') zGo(-1);
});
const zFail = im => { if (!nextImg(im)) { const first = im.dataset.first || im.src, d = document.createElement('div'); d.className = 'noimg'; d.innerHTML = 'Bild nicht geladen<br><a href="' + esc(first) + '" target="_blank" rel="noopener noreferrer">Bild direkt öffnen ↗</a>'; im.replaceWith(d); } };
$('zRail').addEventListener('error', e => { if (e.target.tagName === 'IMG') zFail(e.target); }, true);
$('zRail').addEventListener('load', e => { if (e.target.tagName === 'IMG' && isBackImg(e.target)) zFail(e.target); }, true);
$('zRail').addEventListener('click', e => {
  if (e.target.id === 'zMore') { const i = zList.length; bOpen += 40; openZoom(i); return; }
  const b = e.target.closest('[data-zb],[data-zm]'); if (!b) return;
  const i = +(b.dataset.zb ?? b.dataset.zm), v = zItem(i), d = zDeck(); if (!v || !d) return;
  const plus = b.dataset.zb != null;
  if (zMode === 'deck') {
    const box = v.side ? (d.side = d.side || {}) : d.cards, c = box[v.key];
    if (plus) { const why = v.side ? '' : ruleBlock(d, v.c); if (why) { b.textContent = why; setTimeout(() => { b.innerHTML = zBtn(v, d); }, 2200); return; } if (c) c.anzahl++; else box[v.key] = { ...v.c, anzahl: 1 }; }
    else if (c && --c.anzahl < 1) delete box[v.key];
  } else {
    if (plus) { const why = ruleBlock(d, v.entry); if (why) { b.textContent = why; setTimeout(() => { b.innerHTML = zBtn(v, d); }, 2200); return; } deckAdd(d, v.key, v.entry); }
    else if (d.cards[v.key] && --d.cards[v.key].anzahl < 1) delete d.cards[v.key];
  }
  persistDecks(); fillDeckPick();
  const o = $('zRail').querySelector(`[data-own="${i}"]`); if (o) o.innerHTML = zOwn(v, d);
  if (plus) { b.textContent = '✓'; setTimeout(() => { b.innerHTML = zBtn(v, d); }, 600); if ($('optSound').checked) try { navigator.vibrate?.(30); } catch {} }
});
$('bList').addEventListener('click', e => {
  if (e.target.id === 'bMore') { bOpen += 40; runBuild(); return; }
  if (e.target.dataset.z != null) { openZoom(+e.target.dataset.z); return; }
  const t = e.target.closest('.tx'); if (t) { t.classList.toggle('open'); return; }
  const b = e.target.closest('[data-b]'); if (!b) return;
  const x = bRes[+b.dataset.b], d = decks().find(y => y.id === $('bDeck').value); if (!x || !d) return;
  const v = bView(x), why = ruleBlock(d, v.entry);
  if (why) { b.textContent = '✕ nicht erlaubt'; $('bCount').textContent = why; setTimeout(() => runBuild(), 2200); return; }
  deckAdd(d, v.key, v.entry);
  persistDecks(); renderDecks(); fillDeckPick();
  b.textContent = '+ ins Deck (' + d.cards[v.key].anzahl + ')';
});
$('bDeck').addEventListener('change', runBuild);

/* Sichern / Laden / Tabelle */
$('btnExport').addEventListener('click', () => {
  const data = { app: 'kartenscanner', version: 2, datum: new Date().toISOString(), pkmn: coll('pkmn'), mtg: coll('mtg'), op: coll('op'), ygo: coll('ygo'), decks: { pkmn: decks('pkmn'), mtg: decks('mtg'), op: decks('op'), ygo: decks('ygo') } };
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' }));
  a.download = 'kartensammlung-' + new Date().toLocaleDateString('sv') + '.json';
  document.body.append(a); a.click(); a.remove();
  $('ioMsg').textContent = 'Sicherung gespeichert (Ordner „Downloads“).';
});
$('fileImport').addEventListener('change', async e => {
  const f = e.target.files[0]; if (!f) return;
  try {
    const d = JSON.parse(await f.text()); let n = 0;
    for (const g of ['pkmn', 'mtg', 'op', 'ygo']) for (const [k, c] of Object.entries(d[g] || {})) { const C = coll(g); if (!C[k] || (C[k].anzahl || 0) < (c.anzahl || 0)) { C[k] = c; n++; } persist(g); }
    for (const g of ['pkmn', 'mtg', 'op', 'ygo']) for (const dk of d.decks?.[g] || []) { if (!decks(g).some(x => x.id === dk.id)) { decks(g).push(dk); n++; } persistDecks(g); }
    $('ioMsg').textContent = n + ' Einträge übernommen.'; fillDeckPick(); renderDecks(); renderColl();
  } catch { $('ioMsg').textContent = 'Die Datei konnte nicht gelesen werden.'; }
  e.target.value = '';
});
$('btnCsv').addEventListener('click', async () => {
  const head = ['Edition', 'Set-Kürzel', 'Nummer', 'Name', 'Name (englisch)', 'Variante', 'Sprache', 'Seltenheit', 'Anzahl'];
  const rows = Object.values(coll()).sort((a, b) => String(a.edition).localeCompare(String(b.edition), 'de') || nrVal(a.nummer) - nrVal(b.nummer)).map(c => [c.edition, c.setcode, c.nummer, c.name, c.name_en, c.variante, c.sprache, c.seltenheit, c.anzahl]);
  const tsv = [head, ...rows].map(r => r.map(v => String(v ?? '').replace(/[\t\n]/g, ' ')).join('\t')).join('\n');
  try { await navigator.clipboard.writeText(tsv); $('ioMsg').textContent = 'Kopiert – in Excel oder Sheets einfügen.'; } catch { $('ioMsg').textContent = 'Kopieren wurde blockiert.'; }
});
$('btnTsv').addEventListener('click', () => {
  const lines = $('tsv').value.trim().split(/\r?\n/).map(l => l.split('\t'));
  if (lines.length < 2) { $('ioMsg').textContent = 'Keine Tabelle gefunden.'; return; }
  const H = lines[0].map(h => h.trim().toLowerCase()), col = (...names) => H.findIndex(h => names.includes(h));
  const ix = { ed: col('edition'), code: col('set-kürzel'), nr: col('nummer'), name: col('name'), en: col('name (englisch)'), v: col('variante', 'ausführung'), l: col('sprache'), r: col('seltenheit'), n: col('anzahl') };
  if (ix.name < 0 || ix.n < 0) { $('ioMsg').textContent = 'Spalten „Name“ und „Anzahl“ fehlen.'; return; }
  const C = coll(); let n = 0;
  for (const r of lines.slice(1)) {
    const g = i => (i >= 0 ? (r[i] || '').trim() : '');
    const c = { name: g(ix.name), name_en: g(ix.en) || g(ix.name), edition: g(ix.ed), setcode: g(ix.code), nummer: g(ix.nr), variante: g(ix.v) || 'Normal', sprache: g(ix.l) || 'Deutsch', seltenheit: g(ix.r) };
    const k = keyOf(c), add = parseInt(g(ix.n), 10) || 1;
    C[k] = { ...c, ...(C[k] || {}), anzahl: (C[k]?.anzahl || 0) + add, geaendert: Date.now() }; n += add;
  }
  persist(); renderColl(); $('tsv').value = ''; $('ioMsg').textContent = n + ' Karten übernommen.';
});

/* ================= Texterkennung ================= */
const OCR = {};
async function getOCR(g) {
  if (OCR[g]) return OCR[g];
  const base = new URL('tess/', location.href).href;
  OCR[g] = Tesseract.createWorker(g === 'code' ? 'eng' : GAMES[g].ocrLangs, 1, { workerPath: base + 'worker.min.js', corePath: base + 'core/', langPath: base + 'lang', workerBlobURL: false, gzip: true });
  try { return await OCR[g]; } catch (e) { delete OCR[g]; throw e; }
}
/* Bild für die Texterkennung aufbereiten.
   mode 'stretch': Kontrast strecken (gut bei normalem Licht)
   mode 'adaptive': lokale Schwelle (hilft bei Schatten, Spiegelung, wenig Licht) */
function prep(canvas, mayInvert = true, mode = 'stretch') {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const W = canvas.width, H = canvas.height;
  const id = ctx.getImageData(0, 0, W, H), d = id.data, hist = new Uint32Array(256), Y = new Uint8ClampedArray(W * H);
  let sum = 0;
  for (let i = 0, p = 0; i < d.length; i += 4, p++) { const y = (d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000 | 0; Y[p] = y; hist[y]++; sum += y; }
  const n = W * H, mean = sum / n, inv = mayInvert && mean < 110;
  canvas.mean = mean;
  let lo = 0, hi = 255, acc = 0;
  for (; lo < 255 && (acc += hist[lo]) < n * .02; lo++);
  acc = 0; for (; hi > 0 && (acc += hist[hi]) < n * .02; hi--);
  if (hi - lo < 25) { lo = 0; hi = 255; }
  const k = 255 / Math.max(1, hi - lo);
  for (let p = 0; p < n; p++) Y[p] = (Y[p] - lo) * k;
  if (mode === 'stretch' && !spar()) {
    /* leicht schärfen (hilft bei weiter entfernten oder leicht unscharfen Karten) */
    const S = new Uint8ClampedArray(n);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const p = y * W + x;
      if (x === 0 || y === 0 || x === W - 1 || y === H - 1) { S[p] = Y[p]; continue; }
      S[p] = Y[p] * 5 - Y[p - 1] - Y[p + 1] - Y[p - W] - Y[p + W];
    }
    Y.set(S);
  }
  if (mode === 'adaptive') {
    /* Rauschen glätten (3x3) */
    const B = new Uint8ClampedArray(n);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let t = 0, c = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const yy = y + dy, xx = x + dx; if (yy >= 0 && yy < H && xx >= 0 && xx < W) { t += Y[yy * W + xx]; c++; } }
      B[y * W + x] = t / c;
    }
    Y.set(B);
    /* lokaler Mittelwert über ein Integralbild */
    const I = new Float64Array((W + 1) * (H + 1));
    for (let y = 0; y < H; y++) { let row = 0; for (let x = 0; x < W; x++) { row += Y[y * W + x]; I[(y + 1) * (W + 1) + x + 1] = I[y * (W + 1) + x + 1] + row; } }
    const r = Math.max(8, Math.round(Math.min(W, H) * .35));
    for (let y = 0; y < H; y++) {
      const y0 = Math.max(0, y - r), y1 = Math.min(H, y + r + 1);
      for (let x = 0; x < W; x++) {
        const x0 = Math.max(0, x - r), x1 = Math.min(W, x + r + 1);
        const m = (I[y1 * (W + 1) + x1] - I[y0 * (W + 1) + x1] - I[y1 * (W + 1) + x0] + I[y0 * (W + 1) + x0]) / ((x1 - x0) * (y1 - y0));
        const v = Y[y * W + x], dark = inv ? v > m + 18 : v < m - 18;
        Y[y * W + x] = dark ? 0 : 255;
      }
    }
  } else if (inv) for (let p = 0; p < n; p++) Y[p] = 255 - Y[p];
  for (let i = 0, p = 0; i < d.length; i += 4, p++) d[i] = d[i + 1] = d[i + 2] = Y[p];
  ctx.putImageData(id, 0, 0);
  return canvas;
}
/* Zoom: nutzt den echten Kamera-Zoom, wenn das Handy ihn anbietet, sonst digital (Bildausschnitt) */
let digiZoom = 1, hwZoom = null;
function setupZoom(track, caps) {
  hwZoom = caps.zoom && caps.zoom.max > caps.zoom.min ? { track, min: caps.zoom.min, max: Math.min(caps.zoom.max, 10), step: caps.zoom.step || 0.1 } : null;
  const r = $('zoomR');
  r.min = hwZoom ? hwZoom.min : 1; r.max = hwZoom ? hwZoom.max : 3; r.step = hwZoom ? hwZoom.step : 0.1;
  let saved = 1; try { saved = parseFloat(localStorage.getItem('kb_zoom')) || 1; } catch {}
  r.value = Math.min(Math.max(saved, +r.min), +r.max);
  $('zoomBar').hidden = false; $('zoomHint').hidden = false;
  $('zoomHint').textContent = hwZoom ? 'Kamera-Zoom · auch mit zwei Fingern im Kamerabild zoomen' : 'Digital-Zoom · auch mit zwei Fingern im Kamerabild zoomen';
  applyZoom();
}
function stepZoom(dir) {
  const r = $('zoomR'), st = Math.max(+r.step || .1, (r.max - r.min) / 20);
  r.value = Math.min(+r.max, Math.max(+r.min, +r.value + dir * st)); applyZoom();
}
$('zoomMinus').addEventListener('click', () => stepZoom(-1));
$('zoomPlus').addEventListener('click', () => stepZoom(1));
/* Zwei-Finger-Zoom im Kamerabild */
let pinch = null;
const dist = t => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
$('cam').addEventListener('touchstart', e => { if (e.touches.length === 2 && !$('zoomBar').hidden) pinch = { d: dist(e.touches), z: +$('zoomR').value }; }, { passive: true });
$('cam').addEventListener('touchmove', e => {
  if (!pinch || e.touches.length !== 2) return;
  e.preventDefault();
  const r = $('zoomR'); r.value = Math.min(+r.max, Math.max(+r.min, pinch.z * dist(e.touches) / pinch.d)); applyZoom();
}, { passive: false });
$('cam').addEventListener('touchend', e => { if (e.touches.length < 2) pinch = null; });
async function applyZoom() {
  const z = +$('zoomR').value;
  $('zoomV').textContent = z.toFixed(1).replace('.', ',') + '×';
  if (hwZoom) {
    digiZoom = 1; $('video').style.transform = '';
    try { await hwZoom.track.applyConstraints({ advanced: [{ zoom: z }] }); }
    catch {
      /* Kamera-Zoom geht doch nicht: auf digital umschalten */
      hwZoom = null; const r = $('zoomR'); r.min = 1; r.max = 3; r.step = .1; r.value = Math.min(3, Math.max(1, z));
      $('zoomHint').textContent = 'Digital-Zoom · auch mit zwei Fingern im Kamerabild zoomen'; return applyZoom();
    }
  }
  else { digiZoom = z; $('video').style.transform = z > 1 ? `scale(${z})` : ''; }
  prevKey = ''; same = 0;
  try { localStorage.setItem('kb_zoom', String(z)); } catch {}
}
$('zoomR').addEventListener('input', applyZoom);

/* Rahmen (Guide) in Videokoordinaten umrechnen */
function guideInVideo() {
  const v = $('video'), cam = $('cam').getBoundingClientRect(), gr = $('guide').getBoundingClientRect();
  const s = Math.max(cam.width / v.videoWidth, cam.height / v.videoHeight) * digiZoom;
  const ox = (cam.width - v.videoWidth * s) / 2, oy = (cam.height - v.videoHeight * s) / 2;
  return { x: (gr.left - cam.left - ox) / s, y: (gr.top - cam.top - oy) / s, w: gr.width / s, h: gr.height / s };
}
/* mehrere Kamerabilder mitteln: weniger Rauschen bei wenig Licht */
let cycle = 0;
/* Sparmodus für ältere Handys: 1 Bild statt 3, kleinere Ausschnitte, kein Schärfen, weniger Lesefelder */
let avgMs = 0, sparAuto = false;
const spar = () => $('optSpeed').value === 'spar' || ($('optSpeed').value === 'auto' && sparAuto);
let still = null;
async function grab(zone, frames = spar() ? 1 : 3, raw = false) {
  if (still) frames = 1;
  const v = still || $('video'), g = guideInVideo();
  const sx = g.x + zone[0] * g.w, sy = g.y + zone[1] * g.h, sw = zone[2] * g.w, sh = zone[3] * g.h;
  const c = document.createElement('canvas'), k = Math.max(1, Math.min(spar() ? 3 : 4, (spar() ? 900 : 1400) / sw));
  c.width = Math.round(sw * k); c.height = Math.round(sh * k);
  const x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high';
  let accu = null;
  for (let f = 0; f < frames; f++) {
    if (f) await sleep(40);
    x.drawImage(v, sx, sy, sw, sh, 0, 0, c.width, c.height);
    if (frames === 1) break;
    const d = x.getImageData(0, 0, c.width, c.height).data;
    if (!accu) accu = new Uint16Array(d.length);
    for (let i = 0; i < d.length; i++) accu[i] += d[i];
  }
  if (accu) { const id = x.getImageData(0, 0, c.width, c.height); for (let i = 0; i < accu.length; i++) id.data[i] = accu[i] / frames; x.putImageData(id, 0, 0); }
  if (raw) return c;
  return prep(c, zone[4] !== 'title', cycle % 2 ? 'adaptive' : 'stretch');
}
/* leere Liste setzt Tesseract NICHT zurück – darum alle erlaubten Zeichen ausdrücklich */
const TEXT_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyzÄÖÜäöüßÉéÈèÊêÀàÂâÇçÑñÓóÚúÍíÆæ0123456789 ,.\'’-:!?&/';
const ZLABEL = { title: 'Name', code: 'Nummer / Set' };
const hint = () => fastOn() ? 'Set-Kürzel und Nummer unten links müssen im Rahmen gut lesbar sein.' : G().hint;
const fastOn = () => game === 'mtg' && $('optFast').checked;
/* Schnellmodus gibt es für Magic und Yu-Gi-Oh! – je Spiel gemerkt */
const activeZones = (g = game) => (GAMES[g].fastZones && $('optFast').checked) ? GAMES[g].fastZones : GAMES[g].zones;
const FAST_TXT = { mtg: 'Schnellmodus Magic: nur Set-Kürzel + Nummer lesen <span class="muted">(für Karten ab 2014, etwa doppelt so schnell)</span>', ygo: 'Schnellmodus Yu-Gi-Oh!: nur die Set-Nummer lesen <span class="muted">(ohne Passcode-Kontrolle, etwa doppelt bis dreimal so schnell)</span>' };
function drawZones() {
  if (lock) { const z = LOCKZONE; $('zones').innerHTML = `<div class="zone big" style="left:${z[0] * 100}%;top:${z[1] * 100}%;width:${z[2] * 100}%;height:${z[3] * 100}%"><span>Schritt 2: Set-Kürzel + Nummer hier hinein</span></div>`; return; }
  $('zones').innerHTML = activeZones().map((z, i) => `<div class="zone" id="z${i}" style="left:${z[0] * 100}%;top:${z[1] * 100}%;width:${z[2] * 100}%;height:${z[3] * 100}%"><span${z[5] === '' ? ' hidden' : ''}>${z[5] || (game === 'mtg' ? (z[4] === 'title' ? 'Name' : 'Set-Kürzel + Nummer') : game === 'op' ? 'Kartennummer' : ZLABEL[z[4]])}</span></div>`).join('');
}

/* ===== Yu-Gi-Oh!: Textzeilen im Ausschnitt suchen, nur diese lesen, unscharf mit allen Set-Nummern vergleichen
   und die Lesungen mehrerer Kamerabilder zusammenzählen ===== */
function grayOf(c) {
  const d = c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, c.width, c.height).data, Y = new Uint8Array(c.width * c.height);
  for (let i = 0, p = 0; i < d.length; i += 4, p++) Y[p] = (d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000;
  return Y;
}
function localMean(Y, W, H, r) {
  const I = new Float64Array((W + 1) * (H + 1)), M = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) { let row = 0; for (let x = 0; x < W; x++) { row += Y[y * W + x]; I[(y + 1) * (W + 1) + x + 1] = I[y * (W + 1) + x + 1] + row; } }
  for (let y = 0; y < H; y++) {
    const y0 = Math.max(0, y - r), y1 = Math.min(H, y + r + 1);
    for (let x = 0; x < W; x++) {
      const x0 = Math.max(0, x - r), x1 = Math.min(W, x + r + 1);
      M[y * W + x] = (I[y1 * (W + 1) + x1] - I[y0 * (W + 1) + x1] - I[y1 * (W + 1) + x0] + I[y0 * (W + 1) + x0]) / ((x1 - x0) * (y1 - y0));
    }
  }
  return M;
}
/* findet Reihen gleich hoher Zeichen – dunkle Schrift auf hellem Grund und helle auf dunklem */
function findLines(Y, W, H) {
  const M = localMean(Y, W, H, Math.max(7, Math.round(H * .12))), out = [];
  for (const pol of [1, -1]) {
    const L = new Int32Array(W * H), par = [0], B = new Uint8Array(W * H);
    const find = a => { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; };
    for (let p = 0; p < W * H; p++) B[p] = pol > 0 ? Y[p] < M[p] - 12 : Y[p] > M[p] + 12;
    // lange Linien (Rahmen, Kante des Textkastens) entfernen – sonst kleben die Ziffern daran fest
    const lh = Math.max(15, Math.round(H * .35)), lv = Math.max(15, Math.round(H * .5)), K = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x <= W; x++) { if (x < W && B[y * W + x]) continue; let s0 = x - 1; while (s0 >= 0 && B[y * W + s0]) s0--; if (x - s0 - 1 >= lh) for (let q = s0 + 1; q < x; q++) K[y * W + q] = 1; }
    for (let x = 0; x < W; x++) for (let y = 0; y <= H; y++) { if (y < H && B[y * W + x]) continue; let s0 = y - 1; while (s0 >= 0 && B[s0 * W + x]) s0--; if (y - s0 - 1 >= lv) for (let q = s0 + 1; q < y; q++) K[q * W + x] = 1; }
    for (let p = 0; p < W * H; p++) if (K[p]) B[p] = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const p = y * W + x;
      if (!B[p]) continue;
      const nb = [x ? L[p - 1] : 0, y ? L[p - W] : 0, x && y ? L[p - W - 1] : 0, y && x < W - 1 ? L[p - W + 1] : 0];
      let m = 0; for (const v of nb) if (v) { const rv = find(v); if (!m || rv < m) m = rv; }
      if (!m) { m = par.length; par.push(m); } else for (const v of nb) if (v) { const rv = find(v); if (rv !== m) par[rv] = m; }
      L[p] = m;
    }
    const bb = new Map();
    for (let p = 0; p < W * H; p++) {
      if (!L[p]) continue; const k = find(L[p]), x = p % W, y = (p - x) / W; let o = bb.get(k);
      if (!o) bb.set(k, o = [x, y, x, y, 0]);
      if (x < o[0]) o[0] = x; if (y < o[1]) o[1] = y; if (x > o[2]) o[2] = x; if (y > o[3]) o[3] = y; o[4]++;
    }
    const comps = [];
    for (const [x0, y0, x1, y1, a] of bb.values()) { const w = x1 - x0 + 1, h = y1 - y0 + 1; if (h > H * .03 && h < H * .4 && w < h * 4 && a > w * h * .12) comps.push([x0, y0, w, h]); } // auch zusammengewachsene Buchstaben
    comps.sort((a, b) => a[0] - b[0]);
    const used = new Uint8Array(comps.length);
    for (let i = 0; i < comps.length; i++) {
      if (used[i]) continue; const ch = [comps[i]]; used[i] = 1;
      for (let j = i + 1; j < comps.length; j++) {
        if (used[j]) continue; const d = comps[j], l = ch[ch.length - 1], gap = d[0] - (l[0] + l[2]);
        if (gap > l[3] * 4) break;
        if (gap > l[3] * 1.8) continue;
        if (Math.abs((l[1] + l[3] / 2) - (d[1] + d[3] / 2)) < l[3] * .35 && d[3] / l[3] > .65 && d[3] / l[3] < 1.5) { ch.push(d); used[j] = 1; }
      }
      const est = ch.reduce((t, c) => t + Math.max(1, Math.round(c[2] / (c[3] * .7))), 0); // geschätzte Zeichenzahl
      const hs = ch.map(c => c[3]), hm = hs.reduce((a, b) => a + b, 0) / hs.length, cv = Math.sqrt(hs.reduce((a, b) => a + (b - hm) ** 2, 0) / hs.length) / hm;
      const bs = ch.map(c => c[1] + c[3]), bm = bs.reduce((a, b) => a + b, 0) / bs.length, bdev = Math.sqrt(bs.reduce((a, b) => a + (b - bm) ** 2, 0) / bs.length) / hm; // Grundlinie
      const bx0 = Math.min(...ch.map(c => c[0])), bx1 = Math.max(...ch.map(c => c[0] + c[2])), by0 = Math.min(...ch.map(c => c[1])), by1 = Math.max(...ch.map(c => c[1] + c[3]));
      let bsum = 0, bn = 0; for (let y = by0; y < by1; y += 2) for (let x = bx0; x < bx1; x += 2) { bsum += Y[y * W + x]; bn++; }
      const bmean = bsum / Math.max(1, bn);
      if (pol < 0 ? bmean > 150 : bmean < 70) continue; // helle Schrift nur auf dunklem Grund, dunkle nur auf hellem
      if (est >= 5) out.push({ pol, cv, bdev, n: est, x0: Math.min(...ch.map(c => c[0])), y0: Math.min(...ch.map(c => c[1])), x1: Math.max(...ch.map(c => c[0] + c[2])), y1: Math.max(...ch.map(c => c[1] + c[3])) });
    }
  }
  return out;
}
/* schneidet eine Zeile aus, vergrößert sie und macht schwarze Schrift auf Weiß */
function lineStrip(src, l, glyph) {
  const h = l.y1 - l.y0, p = Math.round(h * .4), sx = Math.max(0, l.x0 - p), sy = Math.max(0, l.y0 - p);
  const sw = Math.min(src.width, l.x1 + p) - sx, sh = Math.min(src.height, l.y1 + p) - sy, k = Math.min(4, glyph / h);
  const c = document.createElement('canvas'); c.width = Math.round(sw * k); c.height = Math.round(sh * k);
  const x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.filter = 'blur(0.6px)';
  x.drawImage(src, sx, sy, sw, sh, 0, 0, c.width, c.height);
  const W = c.width, H = c.height, Y = grayOf(c);
  if (l.pol < 0) for (let i = 0; i < Y.length; i++) Y[i] = 255 - Y[i];
  const M = localMean(Y, W, H, Math.round(glyph * .65)), id = x.getImageData(0, 0, W, H), d = id.data;
  for (let i = 0, q = 0; q < Y.length; i += 4, q++) d[i] = d[i + 1] = d[i + 2] = Y[q] < M[q] - 14 ? 0 : 255;
  x.putImageData(id, 0, 0);
  return c;
}
/* unscharfer Vergleich: ähnlich aussehende Zeichen (0/O/D/U, 1/I/L/T, 5/S …) kosten wenig */
const YSIM = {}; for (const g of ['O0DQU', '1ILTJ!', '5S3', 'EL', '2Z', '8B3', '6GC', 'EF', 'VY', 'MN', 'HN', '4A']) for (const a of g) for (const b of g) if (a !== b) YSIM[a + b] = 1;
let yCodes = null;
function yFuzzy(raw) {
  const r = raw.toUpperCase().replace(/[^A-Z0-9]/g, ''), n = r.length;
  if (n < 5 || n > 16) return [];
  if (!yCodes) yCodes = [...DB.ygo.byCode.keys()].map(c => [c, c.replace(/-/g, '')]);
  const prev = new Float32Array(n + 1), cur = new Float32Array(n + 1), res = [];
  for (const [code, c] of yCodes) {
    if (Math.abs(c.length - n) > 3) continue;
    for (let j = 0; j <= n; j++) prev[j] = j * .4; // Zeichen vor der Nummer (Bildrand) kosten wenig
    let ok = true;
    for (let i = 1; i <= c.length; i++) {
      const ci = c[i - 1]; cur[0] = i * .7; let mn = cur[0];
      for (let j = 1; j <= n; j++) {
        const rj = r[j - 1], s = ci === rj ? 0 : YSIM[ci + rj] ? .3 : 1;
        const v = Math.min(prev[j - 1] + s, prev[j] + .7, cur[j - 1] + .6); cur[j] = v; if (v < mn) mn = v;
      }
      if (mn > 1.8) { ok = false; break; }
      prev.set(cur);
    }
    if (!ok) continue;
    let d = Infinity; for (let j = 0; j <= n; j++) d = Math.min(d, prev[j] + (n - j) * .4);
    if (d <= 1.8) res.push([code, d]);
  }
  return res.sort((a, b) => a[1] - b[1]).slice(0, 8);
}
/* Abstimmung über die letzten Kamerabilder */
let yVotes = [];
const yVoteReset = () => { yVotes = []; };
function yTally() {
  const now = performance.now(); yVotes = yVotes.filter(v => now - v.t < 9000).slice(-6);
  const sum = new Map(); for (const v of yVotes) for (const [code, w] of v.m) sum.set(code, (sum.get(code) || 0) + w);
  return [...sum].sort((a, b) => b[1] - a[1]);
}
/* Passcode unscharf: 8 Ziffern mit höchstens einer falschen, oder 7 zusammenhängende, die nur in einen Passcode passen */
let yPwList = null, yPwSize = 0;
function yPwFuzzy(text) {
  const D = DB.ygo, runs = (yFix(String(text).toUpperCase().replace(/\s/g, '')).match(/\d{7,9}/g) || []);
  if (!yPwList || yPwSize !== D.byPw.size) { yPwList = [...D.byPw.keys()].map(k => String(k).padStart(8, '0')); yPwSize = D.byPw.size; }
  for (const r of runs) {
    for (const s8 of r.length === 9 ? [r.slice(0, 8), r.slice(1)] : r.length === 8 ? [r] : []) { if (D.byPw.has(+s8)) return { i: D.byPw.get(+s8).i, exact: true }; }
    const hit = new Set();
    for (const pw of yPwList) {
      if (r.length === 7) { if (pw.includes(r)) hit.add(pw); }
      else { const s8 = r.slice(0, 8); let d = 0; for (let k = 0; k < 8 && d < 2; k++) if (pw[k] !== s8[k]) d++; if (d < 2) hit.add(pw); }
      if (hit.size > 1) break;
    }
    if (hit.size === 1) return { i: D.byPw.get(+[...hit][0]).i, exact: r.length === 7 }; // 7 zusammenhängende Ziffern, die nur in einen Passcode passen, sind fast sicher
  }
  return null;
}
/* Set-Kürzel bekannt? Verwechsler (I/L/1, O/D/0, S/5, B/8, Z/2, G/6) gelten als gleich, 3 und 5 nicht */
let yPreCanon = null, yPreSize = 0;
const yCanon = t => t.replace(/[IL]/g, '1').replace(/[ODQU]/g, '0').replace(/S/g, '5').replace(/B/g, '8').replace(/Z/g, '2').replace(/G/g, '6');
function yKnownPre(pre) {
  const D = DB.ygo; if (!yPreCanon || yPreSize !== D.codes.size) { yPreCanon = new Set([...D.codes].map(yCanon)); yPreSize = D.codes.size; }
  return yPreCanon.has(yCanon(pre));
}
/* grobe Set-Nummer aus einer Lesung (auch für Sets, die noch nicht in den Daten sind): RA0S-DEO24 -> RA05-DE024 */
function yLoose(t) {
  const m = String(t).toUpperCase().replace(/\s/g, '').match(/([A-Z0-9]{2,5})-?(DE|EN|G|E|D)([0-9OISBZQ]{3})/);
  if (!m) return '';
  let pre = m[1]; const k = pre.search(/\d/); if (k > 0) pre = pre.slice(0, k) + yFix(pre.slice(k)); // nach der ersten Ziffer nur Ziffern
  if (!/^[A-Z]{1,4}\d{0,3}$/.test(pre)) return '';
  return pre + '-' + m[2] + yFix(m[3]);
}
async function ygoFrame() {
  const D = DB.ygo, t0 = performance.now(), shots = [], frameM = new Map(), readings = [];
  const glyph = cycle % 2 ? 56 : 44; // abwechselnd zwei Größen – so unterscheiden sich die Lesungen der Bilder
  let mean = 255, pw = null, pwExact = false, unknownSet = '';
  for (const z of activeZones('ygo')) {
    const src = await grab(z, spar() ? 1 : 2, true), W = src.width, H = src.height, Y = grayOf(src);
    let s = 0; for (let i = 0; i < Y.length; i += 7) s += Y[i]; mean = Math.min(mean, s / (Y.length / 7));
    const isPw = z[4] === 'pw';
    let ls = findLines(Y, W, H).filter(l => isPw ? l.x0 < W * .5 : l.n >= 6 && l.n <= 16);
    // echte Schrift: gleich hohe Zeichen auf einer Grundlinie; Holo-Glitzer ergibt wilde Höhen
    ls.forEach(l => { const rh = (l.y1 - l.y0) / H; l.score = -Math.max(0, Math.abs(l.n - (isPw ? 8 : 10)) - 4) * .5 + (isPw ? -l.x0 / W * 4 + l.y1 / H * 2 : l.x1 / W * 2) - l.cv * 6 - l.bdev * 6 - Math.max(0, rh - .14) * 25 - Math.max(0, .055 - rh) * 60; });
    ls = ls.sort((a, b) => b.score - a.score).slice(0, isPw ? 2 : spar() ? 2 : 3);
    const w = await getOCR('code');
    await w.setParameters({ tessedit_char_whitelist: isPw ? '0123456789OILSB' : 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-', tessedit_pageseg_mode: '7', user_defined_dpi: '300' });
    for (const l of ls) {
      const cv = lineStrip(src, l, glyph);
      const { data } = await w.recognize(cv);
      const text = data.text.trim(); cv.mean = mean;
      shots.push({ cv, label: isPw ? 'Passcode' : 'Set-Nummer?', text, conf: Math.round(data.confidence || 0) });
      if (isPw) { const c = yPwFuzzy(text); if (c && (pw == null || c.exact)) { pw = c.i; pwExact = c.exact; } continue; }
      readings.push(text);
      const sm = text.toUpperCase().replace(/\s/g, '').match(/([A-Z]{1,4}[0-9OS]{0,2})-(DE|EN)[0-9O]{3}/), lc = sm ? yLoose(sm[0]) : ''; // nur saubere Lesungen
      if (lc && !yKnownPre(lc.split('-')[0])) { unknownSet = lc.split('-')[0]; continue; } // unbekanntes Set: nicht bei ähnlichen Sets raten
      for (const [code, d] of yFuzzy(text)) { const wgt = 1 - d / 2.4; if ((frameM.get(code) || 0) < wgt) frameM.set(code, wgt); }
    }
    if (!ls.length) { const cv = src; cv.mean = mean; shots.push({ cv, label: isPw ? 'Passcode' : 'Set-Nummer', text: '', conf: 0 }); }
  }
  cycle++;
  // Passcode: nur ein exakter Treffer darf fremde Karten verdrängen; ein unscharfer hilft nur mit
  if (pw != null) for (const [code, wgt] of frameM) { if ((D.byCode.get(code) || []).some(p => p.card.i === pw)) frameM.set(code, wgt + (pwExact ? .4 : .2)); else if (pwExact) frameM.delete(code); }
  // Passcode erkannt, aber keine passende Set-Nummer (z. B. neue Ausgabe einer alten Karte): die Karte selbst bekommt eine Stimme
  if (pw != null && (pwExact || !frameM.size) && ![...frameM].some(([code, wgt]) => wgt >= .5 && (D.byCode.get(code) || []).some(p => p.card.i === pw))) frameM.set('pw:' + pw, pwExact ? .7 : .45);
  const loose = readings.map(yLoose).filter(Boolean);
  const r = { list: [], sure: null, lang: '', shots, dark: mean < 60, ms: performance.now() - t0, readings, seen: frameM.size > 0, unknownSet };
  const pick = code => {
    if (code.startsWith('pw:')) { // Karte über den Passcode, Set-Nummer evtl. noch unbekannt
      const card = D.cards[+code.slice(3)], cnt = {};
      for (const v of (still ? [{ codes: loose }] : yVotes)) for (const c of v.codes || []) cnt[c] = (cnt[c] || 0) + 1;
      const best = Object.entries(cnt).sort((a, b) => b[1] - a[1] || b[0].length - a[0].length)[0]?.[0] || '';
      if (best && D.byCode.get(best)?.some(p => p.card === card)) return pick(best);
      const pre = best.split('-')[0];
      r.sure = { uid: (best || 'pw' + card.pw) + '|neu', de: card.de, en: card.en, edition: pre ? pre + ' (neue Ausgabe)' : 'Ausgabe unbekannt', edition_en: pre, setcode: pre, serie: '', nummer: best, seltenheit: '', year: '', date: '', vars: GAMES.ygo.vars, plang: /-(DE|G)/.test(best) ? 'Deutsch' : 'Englisch' };
      r.alts = (D.byCard.get(card.i) || []).slice(0, 8).map(hitFromY); // bekannte Ausgaben zum Tauschen
      r.list = [r.sure]; r.lang = r.sure.plang; r.code = best;
      return;
    }
    const raw = D.byCode.get(code) || [], seen = new Set();
    const ps = raw.filter(p => !seen.has(p.rar) && seen.add(p.rar)).sort((a, b) => yRank(a.rar) - yRank(b.rar)).map(hitFromY); // doppelte Einträge weg, normale Seltenheit zuerst
    r.list = ps; r.lang = /-(DE|G)/.test(code) ? 'Deutsch' : 'Englisch'; r.code = code;
    // gleiche Karte in mehreren Seltenheiten: die normale eintragen, die anderen zum Tauschen anbieten
    r.sure = ps.length && new Set(raw.map(p => p.card.i)).size === 1 ? ps[0] : null; r.alts = r.sure ? ps.slice(1) : [];
  };
  if (still) { // Foto: nur dieses eine Bild
    const best = [...frameM].sort((a, b) => b[1] - a[1]);
    if (best.length && best[0][1] >= .5 && (!best[1] || best[0][1] - best[1][1] >= .2)) pick(best[0][0]);
    else if (best.length) { r.list = best.slice(0, 3).flatMap(([c]) => (D.byCode.get(c) || []).map(hitFromY)); }
    r.votes = best.slice(0, 3);
    return r;
  }
  if (frameM.size || loose.length) yVotes.push({ t: performance.now(), m: frameM, codes: loose });
  const tally = yTally(); r.votes = tally.slice(0, 3);
  if (tally.length && tally[0][1] >= 1.4 && (!tally[1] || tally[0][1] - tally[1][1] >= .6)) { pick(tally[0][0]); r.voted = true; }
  return r;
}
async function recognizeFrame() {
  if (game === 'ygo') { const r = await ygoFrame(); avgMs = avgMs ? avgMs * .6 + r.ms * .4 : r.ms; return r; }
  const g = game, t0 = performance.now(), texts = { title: '', code: '' }, shots = [];
  const zones = activeZones(g).filter(z => !(spar() && g === 'pkmn' && z[4] === 'title'));
  for (const z of zones) {
    const w = await getOCR(z[4] === 'code' ? 'code' : g);
    await w.setParameters(z[4] === 'code'
      ? { tessedit_char_whitelist: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789/•·- ', tessedit_pageseg_mode: g === 'ygo' ? (cycle % 2 ? '7' : '11') : cycle % 2 ? '6' : '11', user_defined_dpi: '300' }
      : { tessedit_char_whitelist: TEXT_CHARS, tessedit_pageseg_mode: z[3] > .15 ? '6' : '7', user_defined_dpi: '300' });
    const cv = await grab(z);
    const { data } = await w.recognize(cv);
    texts[z[4]] += '\n' + data.text;
    shots.push({ cv, label: ZLABEL[z[4]] + (cycle % 2 ? ' (Schwellwert)' : ''), text: data.text.trim(), conf: Math.round(data.confidence || 0) });
  }
  if (g !== game) return null;
  const r = g === 'pkmn' ? pParse(texts.code) : g === 'op' ? oParse(texts.code) : g === 'ygo' ? yParse(texts.code) : mParse(texts.title, texts.code);
  if (g === 'pkmn' && !r.lang && r.sure) r.lang = langFromTitle(texts.title, r.sure);
  r.shots = shots;
  r.dark = Math.min(...shots.map(x => x.cv.mean)) < 60;
  const ms = performance.now() - t0; avgMs = avgMs ? avgMs * .6 + ms * .4 : ms;
  if ($('optSpeed').value === 'auto' && !sparAuto && avgMs > 4000) { sparAuto = true; msg('Dieses Handy ist etwas langsamer – Sparmodus eingeschaltet.'); }
  r.ms = ms;
  return r;
}
function showLive(r) {
  if (!$('optLive').checked) { $('live').hidden = true; return; }
  $('live').hidden = false;
  const box = $('liveZones'); box.innerHTML = '';
  r.shots.forEach((s, i) => {
    const d = document.createElement('div'); d.className = 'lz';
    const lab = document.createElement('small'); lab.textContent = s.label + (s.text ? ' – Sicherheit ' + s.conf + ' %' : '');
    const code = document.createElement('code'); code.textContent = s.text ? '„' + s.text.replace(/\s+/g, ' ') + '“' : '(nichts gelesen)';
    d.append(lab, s.cv, code); box.append(d);
    const z = $('z' + i); if (z) z.classList.toggle('ok', !!s.text && s.conf > 50);
  });
  const res = $('liveResult');
  if (r.sure) { res.textContent = '→ Erkannt: ' + ((r.sure.de && langPref() === 'Deutsch') ? r.sure.de : r.sure.en) + ' · ' + r.sure.edition + ' · ' + r.sure.nummer + (r.lang ? ' · ' + r.lang : ''); res.className = 'liveRes good'; }
  else if (r.list.length) { res.textContent = '→ ' + r.list.length + ' mögliche Karten – noch nicht eindeutig'; res.className = 'liveRes'; }
  else if (r.unknownSet && !r.votes?.length) { res.textContent = '→ Set „' + r.unknownSet + '“ ist noch nicht in den Daten. Halte die Karte so, dass auch der Passcode unten links (8 Ziffern) im unteren Kasten liegt – dann erkennt die App sie daran.'; res.className = 'liveRes'; }
  else if (r.votes?.length) { res.textContent = '→ Sammle Lesungen: ' + r.votes.map(([c, w]) => c + ' (' + w.toFixed(1).replace('.', ',') + ')').join(' · ') + ' – kurz ruhig halten'; res.className = 'liveRes'; }
  else { res.textContent = '→ Noch keine Karte erkannt. ' + hint(); res.className = 'liveRes bad'; }
  $('liveAge').textContent = (r.ms ? (r.ms / 1000).toFixed(1).replace('.', ',') + ' s pro Leseversuch' + (spar() ? ' · Sparmodus' : '') + ' · ' : '') + new Date().toLocaleTimeString('de-DE');
}

/* ================= Kamera + Scan-Schleife ================= */
let torchOK = false, darkCount = 0, lock = null, stream = null, scanning = false, paused = false, choosing = false, addedUid = null, addedEn = '', torch = false, wake = null;
let prevKey = '', same = 0, empty = 0;
$('btnStart').addEventListener('click', startCam);
async function startCam() {
  $('camErr').textContent = '';
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 2560 }, height: { ideal: 1440 } }, audio: false });
  } catch (e) { $('camErr').textContent = 'Kein Kamerazugriff. Bitte im Browser erlauben (Schloss-Symbol in der Adresszeile).'; return; }
  const v = $('video'); v.srcObject = stream; await v.play();
  $('startBox').hidden = true; $('over').hidden = false;
  const track = stream.getVideoTracks()[0], caps = track.getCapabilities?.() || {};
  $('btnTorch').hidden = !caps.torch; torchOK = !!caps.torch; torch = false;
  setupZoom(track, caps);
  try { await track.applyConstraints({ advanced: [{ focusMode: 'continuous' }, { exposureMode: 'continuous' }, { whiteBalanceMode: 'continuous' }] }); } catch {}
  try { wake = await navigator.wakeLock?.request('screen'); } catch {}
  status('Texterkennung wird geladen …');
  try { await loadDB(game); await getOCR(game); await getOCR('code'); } catch { status('Texterkennung konnte nicht geladen werden.'); return; }
  scanning = true; paused = false; loop();
}
function stopCam() {
  $('zoomBar').hidden = true; $('zoomHint').hidden = true; $('video').style.transform = ''; digiZoom = 1;
  $('live').hidden = true;
  scanning = false; stream?.getTracks().forEach(t => t.stop()); stream = null;
  $('startBox').hidden = false; $('over').hidden = true; status('');
  try { wake?.release(); } catch {}
}
$('btnStop').addEventListener('click', stopCam);
$('btnPause').addEventListener('click', () => { paused = !paused; $('btnPause').textContent = paused ? 'Weiter' : 'Pause'; status(paused ? 'Pausiert' : ''); });
async function setTorch(on) { torch = on; $('btnTorch').textContent = on ? 'Licht aus' : 'Licht'; $('btnTorch').classList.remove('warn'); try { await stream.getVideoTracks()[0].applyConstraints({ advanced: [{ torch: on }] }); } catch {} }
$('btnTorch').addEventListener('click', () => setTorch(!torch));
const fastKey = () => game === 'mtg' ? 'kb_fast' : 'kb_fast_' + game;
try { const v = localStorage.getItem('kb_speed'); if (v) $('optSpeed').value = v; } catch {}
$('optSpeed').addEventListener('change', () => { sparAuto = false; avgMs = 0; try { localStorage.setItem('kb_speed', $('optSpeed').value); } catch {} });
for (const [id, key] of [['optAutoLight', 'kb_autolight'], ['optPrice', 'kb_price']]) {
  try { const v = localStorage.getItem(key); if (v != null) $(id).checked = v === '1'; } catch {}
  $(id).addEventListener('change', () => { try { localStorage.setItem(key, $(id).checked ? '1' : '0'); } catch {} });
}
$('optFast').addEventListener('change', () => { drawZones(); prevKey = ''; same = 0; try { localStorage.setItem(fastKey(), $('optFast').checked ? '1' : '0'); } catch {} });
$('optLive').addEventListener('change', () => { if (!$('optLive').checked) $('live').hidden = true; });
document.addEventListener('visibilitychange', () => { if (document.hidden && scanning) stopCam(); });

async function loop() {
  while (scanning) {
    if (paused || choosing || photoBusy || !$('optLiveScan').checked || curPage !== 'scan' || !$('video').videoWidth) { if (!$('optLiveScan').checked && !photoBusy && curPage === 'scan' && !choosing) status('Live-Lesen aus – Karte ausrichten und auf „Foto“ tippen.'); await sleep(300); continue; }
    if (lock) { await lockStep(); continue; }
    status('Suche Karte … ' + hint());
    let r;
    try { r = await recognizeFrame(); } catch { await sleep(500); continue; }
    if (!r || !scanning) continue;
    showLive(r);
    if (r.dark) {
      if (++darkCount >= 2 && torchOK && !torch && $('optAutoLight').checked) { setTorch(true); status('Zu dunkel – Licht eingeschaltet.'); }
      else if (!torch) { status('Zu dunkel – mehr Licht oder „Licht“ antippen.'); $('btnTorch').classList.add('warn'); }
    } else darkCount = 0;
    if (r.lang) lastLang = r.lang;
    const key = r.sure ? r.sure.uid : (r.list.length ? 'multi:' + r.list.slice(0, 3).map(h => h.uid).join(',') : '');
    if (!key) { if (game !== 'ygo') cycle++; if (!r.seen && ++empty >= 3) { addedUid = null; addedEn = ''; prevKey = ''; same = 0; } continue; }
    empty = 0; same = key === prevKey ? same + 1 : 1; prevKey = key;
    if (same < 2 && !r.voted) { status('Erkannt? Kurz ruhig halten …'); continue; }
    if (r.voted) yVoteReset();
    act(r);
  }
}
/* was mit einem Ergebnis passiert (live nach zweimal gleich, beim Foto sofort) */
function act(r, photo) {
  if (r.sure) {
    if ((r.sure.uid === addedUid || (game === 'ygo' && addedUid && (addedUid.split('|')[0] === r.sure.uid.split('|')[0] || (addedEn && addedEn === r.sure.en)))) && !photo) { status('Schon eingetragen – nächste Karte.'); return; } // bei Yu-Gi-Oh! zählt die Set-Nummer, egal welche Seltenheit
    if ($('optAuto').checked) {
      addCard(r.sure); addedUid = r.sure.uid; addedEn = r.sure.en || ''; flash();
      status('Eingetragen! Nächste Karte – oder dieselbe kurz rausnehmen, um sie nochmal zu zählen.');
      swapHits = !!r.alts?.length;
      showHits(r.alts || [], r.alts?.length ? (r.sure.seltenheit ? 'Eingetragen als ' + r.sure.seltenheit + '. Ist es eine andere Seltenheit? Antippen tauscht sie aus:' : 'Eingetragen als neue Ausgabe ' + (r.sure.nummer || '') + ' (über den Passcode erkannt). Oder ist es eine dieser bekannten Ausgaben? Antippen tauscht sie aus:') : '');
    } else { choosing = true; showHits([r.sure, ...(r.alts || [])], 'Erkannt – antippen zum Eintragen.'); }
  } else if (game === 'mtg' && r.name && !fastOn()) {
    lock = { name: r.name, list: r.list, tries: 0 };
    drawZones();
    showHits(r.list, 'Name erkannt: ' + r.name.label + ' (' + r.list.length + ' Editionen). Jetzt Schritt 2: mit der Kamera nah an Set-Kürzel und Nummer unten links, bis sie im grünen Kasten liegen – oder hier die Edition antippen.');
    status('Schritt 2 von 2: „' + r.name.label + '“ – jetzt Set-Kürzel + Nummer in den Kasten halten');
    if ($('optSound').checked) try { navigator.vibrate?.(40); } catch {}
  } else {
    choosing = true;
    showHits(r.list, game === 'ygo' ? 'Diese Karte gibt es mehrfach (Seltenheit bzw. Ausgabe) – welche ist es?' : game === 'mtg' ? 'Welche Edition? Das Set-Symbol steht rechts in der Kartenmitte.' : game === 'op' ? 'Diese Nummer gibt es normal und als Parallel-Karte (andere Grafik) – welche ist es?' : 'Mehrere Editionen haben diese Nummer – welche ist es?');
    status('Bitte unten auswählen.');
    $('hits').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}
/* Name steht fest: nur noch Set-Kürzel + Nummer im Kasten lesen und den passenden Druck auswählen */
const LOCKZONE = [.04, .36, .92, .28, 'code'];
async function lockStep() {
  const L = lock, w = await getOCR('code');
  await w.setParameters({ tessedit_char_whitelist: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789/•· ', tessedit_pageseg_mode: '11' });
  const cv = await grab(LOCKZONE);
  const { data } = await w.recognize(cv);
  if (lock !== L || !scanning) return;
  const T = data.text.toUpperCase().replace(/[•·*.]/g, ' ');
  const tokens = T.match(/\b[A-Z0-9]{2,5}\b/g) || [];
  const nums = [...T.matchAll(/\b(\d{1,4})\b/g)].map(m => parseInt(m[1], 10));
  const codes = new Set(L.list.map(h => h.setcode));
  const code = tokens.find(t => codes.has(t)) || '';
  let m = L.list.filter(h => (!code || h.setcode === code) && (!nums.length || nums.includes(parseInt(h.nummer, 10))));
  if (!code && !nums.length) m = [];
  if (!code && m.length > 1) m = [];
  const lng = tokens.map(t => LANGCODE[t]).find(Boolean); if (lng) lastLang = lng;
  showLive({ shots: [{ cv, label: 'Set-Kürzel + Nummer', text: data.text.trim(), conf: Math.round(data.confidence || 0) }], sure: m.length === 1 ? m[0] : null, list: m.length > 1 ? m : [], lang: lng || '' });
  if (m.length === 1) {
    const h = m[0]; lock = null; drawZones(); showHits([]);
    if ($('optAuto').checked) { addCard(h); addedUid = h.uid; flash(); status('Eingetragen! Nächste Karte.'); }
    else { choosing = true; showHits([h], 'Gefunden – antippen zum Eintragen.'); $('hits').scrollIntoView({ behavior: 'smooth', block: 'start' }); }
    prevKey = h.uid; same = 2;
  } else { cycle++; } if (m.length !== 1) status('Schritt 2 von 2: ' + (code ? 'Set ' + code + ' erkannt – Nummer noch nicht lesbar' : '„' + L.name.label + '“ – Set-Kürzel + Nummer in den Kasten halten'));
}
/* Foto: aktuelles Bild einfrieren und gründlich auswerten (beide Aufbereitungen) */
let photoBusy = false;
async function takePhoto() {
  if (!scanning || photoBusy) return;
  const v = $('video'); if (!v.videoWidth) return;
  photoBusy = true; choosing = false; showHits([]);
  const c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight; c.getContext('2d').drawImage(v, 0, 0);
  const fz = $('freeze'); fz.width = c.width; fz.height = c.height; fz.getContext('2d').drawImage(c, 0, 0); fz.style.transform = v.style.transform; fz.hidden = false;
  if ($('optSound').checked) try { navigator.vibrate?.(30); } catch {}
  status('Foto wird ausgewertet …');
  still = c;
  try {
    if (lock) { await lockStep(); if (lock) { const keep = cycle; cycle = keep + 1; await lockStep(); } }
    else {
      let r = null;
      for (const m of [0, 1]) { cycle = m; r = await recognizeFrame(); if (!r) break; showLive(r); if (r.sure || r.list.length) break; }
      if (r) { if (r.lang) lastLang = r.lang; if (r.sure || r.list.length) act(r, true); else status('Auf dem Foto nichts erkannt – näher ran, Licht an oder anders halten.'); }
    }
  } catch { status('Foto konnte nicht ausgewertet werden.'); }
  finally { still = null; photoBusy = false; prevKey = ''; same = 0; setTimeout(() => { $('freeze').hidden = true; }, 700); }
}
$('btnPhoto').addEventListener('click', takePhoto);
try { if (localStorage.getItem('kb_livescan') === '0') $('optLiveScan').checked = false; } catch {}
$('optLiveScan').addEventListener('change', () => { try { localStorage.setItem('kb_livescan', $('optLiveScan').checked ? '1' : '0'); } catch {} });
function resetScan(quiet) {
  yVoteReset();
  lock = null; choosing = false; prevKey = ''; same = 0; empty = 0;
  if (!quiet) { addedUid = null; addedEn = ''; }
  showHits([]); drawZones(); $('live').hidden = true;
  if (!quiet) { msg(''); status(scanning ? 'Bereit – Karte in den Rahmen halten.' : ''); }
}
$('btnReset').addEventListener('click', () => resetScan());
if (location.hash === '#debug') window.KSD = { grab, guideInVideo, getOCR, zones: () => activeZones(), setCycle: n => { cycle = n; }, yFuzzy, db: () => DB, yLines: async i => { const z = activeZones('ygo')[i], src = await grab(z, 1, true), Y = grayOf(src); return { W: src.width, H: src.height, ls: findLines(Y, src.width, src.height) }; } };
function flash() { $('guide').classList.add('hit'); setTimeout(() => $('guide').classList.remove('hit'), 700); }

/* ================= Reiter ================= */
let curPage = 'scan';
function showPage(pg, fromHistory) {
  if (pg !== 'scan' && torch) setTorch(false);
  if (!fromHistory && pg !== curPage) try { history.pushState({ pg }, ''); } catch {}
  curPage = pg;
  for (const id of ['scan', 'coll', 'decks', 'build']) $('pg-' + id).hidden = id !== pg;
  for (const b of document.querySelectorAll('nav.bottom button')) b.setAttribute('aria-pressed', b.dataset.pg === pg);
  if (pg === 'coll') renderColl();
  if (pg === 'decks') renderDecks();
  if (pg === 'build') openBuilder();
  window.scrollTo(0, 0);
}
for (const b of document.querySelectorAll('nav.bottom button')) b.addEventListener('click', () => showPage(b.dataset.pg));

/* ================= Spiel wechseln ================= */
function fillOpts() {
  $('optLang').innerHTML = (game === 'op' ? '' : '<option value="auto">Automatisch (Deutsch/Englisch)</option>') + G().langs.map(l => `<option>${esc(l)}</option>`).join('');
  $('optVar').innerHTML = G().vars.map(l => `<option>${esc(l)}</option>`).join('');
}
async function setGame(g) {
  game = g; document.body.dataset.game = g;
  try { localStorage.setItem('kb_game', g); } catch {}
  for (const b of document.querySelectorAll('.tabs button')) b.setAttribute('aria-pressed', b.dataset.game === g);
  $('fastRow').hidden = !GAMES[g].fastZones;
  if (GAMES[g].fastZones) { $('fastTxt').innerHTML = FAST_TXT[g]; try { $('optFast').checked = localStorage.getItem(fastKey()) === '1'; } catch { $('optFast').checked = false; } } else $('optFast').checked = false;
  lock = null; fillOpts(); let dk = ''; try { dk = localStorage.getItem('kb_deck_' + g) || ''; } catch {} fillDeckPick(dk); renderDecks(); drawZones(); showHits([]); choosing = false; addedUid = null; prevKey = ''; $('found').innerHTML = ''; $('find').value = '';
  $('find').disabled = true; $('dbInfo').textContent = 'Datenbank wird geladen …';
  renderColl();
  try {
    const D = await loadDB(g); if (g !== game) return;
    $('find').disabled = false;
    $('dbInfo').textContent = 'Datenbank: ' + D.count.toLocaleString('de-DE') + (g !== 'pkmn' ? ' Drucke' : ' Karten') + ' aus ' + D.sets.length + ' Editionen.';
    if (!$('viewSet').hidden) { fillSetPick(); renderSetView(); }
    if (curPage === 'build') openBuilder();
    if (scanning) { status('Texterkennung wird geladen …'); await getOCR(g); }
  } catch { $('dbInfo').textContent = 'Datenbank konnte nicht geladen werden.'; }
}
for (const b of document.querySelectorAll('.tabs button')) b.addEventListener('click', () => setGame(b.dataset.game));
let startGame = 'pkmn'; try { startGame = localStorage.getItem('kb_game') || 'pkmn'; } catch {}
setGame(GAMES[startGame] ? startGame : 'pkmn');

const VERSION = '34 (31.12.2026)';
$('ver').textContent = 'Version ' + VERSION;
/* Zurück-Wischen: erst Großansicht schließen, dann Reiter zurück, App erst beim zweiten Mal auf der Startseite verlassen */
let backAt = 0;
try { history.replaceState({ root: 1 }, ''); history.pushState({ pg: 'scan' }, ''); } catch {}
window.addEventListener('popstate', e => {
  const st = e.state || {};
  if (!$('zoom').hidden && !st.zoom) { closeZoom(true); return; }
  if (st.root) {
    if (Date.now() - backAt < 2000) { history.back(); return; }
    backAt = Date.now();
    try { history.pushState({ pg: curPage }, ''); } catch {}
    $('toastTxt').textContent = 'Zum Schließen nochmal zurückwischen.'; $('btnUndo').disabled = true; $('toast').hidden = false;
    setTimeout(() => { if ($('toastTxt').textContent.startsWith('Zum Schließen')) $('toast').hidden = true; }, 2000);
    return;
  }
  if (st.pg) showPage(st.pg, true);
});
if ('serviceWorker' in navigator) {
  const had = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(r => r.update()).catch(() => {});
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && !reloaded && !scanning) { reloaded = true; location.reload(); } });
}
}
