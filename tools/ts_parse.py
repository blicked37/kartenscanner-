"""Liest TCGdex-TS-Dateien als Daten (nicht ausführen): Objektliteral herausschneiden und mit json5 parsen."""
import re, json5
def obj_literal(src, marker):
    m = re.search(r'const\s+\w+\s*:\s*' + marker + r'\s*=\s*\{', src)
    if not m: return None
    i = m.end() - 1
    depth = 0; j = i; instr = None; esc = False
    while j < len(src):
        ch = src[j]
        if instr:
            if esc: esc = False
            elif ch == '\\': esc = True
            elif ch == instr: instr = None
        else:
            if ch in '"\'`': instr = ch
            elif ch == '{': depth += 1
            elif ch == '}':
                depth -= 1
                if depth == 0: return src[i:j + 1]
        j += 1
    return None
IDENT_VAL = re.compile(r'(:\s*)([A-Za-z_][A-Za-z0-9_]*)(\s*[,\n}])')
def parse(src, marker):
    lit = obj_literal(src, marker)
    if lit is None: return None
    lit = re.sub(r'`([^`]*)`', lambda m: json5.dumps(m.group(1)), lit)
    # Bezeichner als Werte (z. B. set: Set, serie: serie) -> String-Platzhalter
    lit = IDENT_VAL.sub(lambda m: m.group(1) + ('"@' + m.group(2) + '"' if m.group(2) not in ('true', 'false', 'null', 'undefined') else m.group(2)) + m.group(3), lit)
    lit = re.sub(r'\bundefined\b', 'null', lit)
    return json5.loads(lit)
