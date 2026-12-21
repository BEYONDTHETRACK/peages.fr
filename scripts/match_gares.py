"""Relie les gares des grilles tarifaires aux barrières de péage OpenStreetMap.

Entrées : app/public/data/tarifs/*.json (grilles) et le JSON OSM des barrier=toll_booth.
Sortie  : app/public/data/gares.json  [{id, nom, lat, lon, refs:[{r, i}], jonction}]
           + un rapport des gares non trouvées.
Données OSM © contributeurs OpenStreetMap, licence ODbL.
"""
import json, re, sys, unicodedata, math, collections

tar_dir, osm_path, out_path = sys.argv[1], sys.argv[2], sys.argv[3]
index = json.load(open(f"{tar_dir}/index.json"))

OPS = {  # réseau tarifaire -> opérateurs OSM compatibles
    'ASF': {'ASF', 'AUTOROUTES DU SUD DE LA FRANCE', 'VINCI', 'VINCI AUTOROUTES'},
    'Escota': {'ESCOTA', 'VINCI', 'VINCI AUTOROUTES'},
    'Cofiroute/Arcour': {'COFIROUTE', 'ARCOUR', 'VINCI', 'VINCI AUTOROUTES'},
    'APRR': {'APRR'},
    'AREA': {'AREA', 'APRR', 'AREA'},
    'Sanef': {'SANEF'},
    'SAPN': {'SAPN', 'SANEF'},
    'A28 Rouen-Alençon': {'ALIS'},
    'A40 Autoroute Blanche': {'ATMB'},
    'A43 Maurienne': {'SFTRF'},
    'Atlandes': {'ATLANDES'},
}
# Gares de grille dont le nom diffère de la barrière OSM (vérifié sur carte).
ALIAS = {
    'A40 Autoroute Blanche': {'SCIENTRIER': 'Péage de Nangy'},
    'ASF': {'BENESSE': 'Péage de Bénesse-Maremne'},
    'A79 flux libre': {k: k for k in ('Deux-Chaises', 'Le Montet', 'Montbeugny', 'Molinet')},
}
STOP = {'ENTREE', 'SORTIE', 'F', 'PEAGE', 'DE', 'DU', 'DES', 'LA', 'LE', 'LES', 'L', 'D', 'BARRIERE', 'GARE', 'ET', 'SUR', 'EN', 'A', 'AU', 'AUX', 'PV', 'BPV', 'ECHANGEUR'}
ABBR = {'ST': 'SAINT', 'STE': 'SAINTE', 'GD': 'GRAND', 'FAL': 'FALLAVIER', 'N': 'NORD', 'S': 'SUD', 'E': 'EST', 'O': 'OUEST', 'C': 'CENTRE', 'CTRE': 'CENTRE', 'LIM': 'LIMITE', 'CONC': 'CONCESSION'}

def norm(s):
    s = unicodedata.normalize('NFD', s or '').encode('ascii', 'ignore').decode().upper()
    s = re.sub(r'\(LIM[^)]*\)', ' ', s).replace('S/', 'SUR ')
    s = re.sub(r"[^A-Z0-9]+", ' ', s)
    toks = [ABBR.get(t, t) for t in s.split()]
    return [t for t in toks if t not in STOP]

def score(a, b):
    A, B = set(a), set(b)
    if not A or not B: return 0
    inter = len(A & B)
    if inter == 0:
        # préfixes (abréviations type "CHAMBERY" / "CHAMB")
        inter = sum(1 for x in A for y in B if len(x) >= 4 and len(y) >= 4 and (x.startswith(y) or y.startswith(x))) * 0.8
    return inter / max(len(A), len(B))

osm = [e for e in json.load(open(osm_path)) if e.get('lat') is not None]
junc_path = sys.argv[4] if len(sys.argv) > 4 else None
if junc_path:
    # Barrière sans nom : on emprunte le nom de l'échangeur OSM le plus proche (moins de 2,5 km).
    J = [j for j in json.load(open(junc_path)) if j.get('lat') is not None and j['t'].get('name')]
    grid = collections.defaultdict(list)
    for j in J: grid[(round(j['lat'], 1), round(j['lon'], 1))].append(j)
    for e in osm:
        if e['t'].get('name'): continue
        best, bd = None, 2.5
        for dy in (-0.1, 0, 0.1):
            for dx in (-0.1, 0, 0.1):
                for j in grid[(round(e['lat'] + dy, 1), round(e['lon'] + dx, 1))]:
                    d = math.hypot((j['lon'] - e['lon']) * 111 * math.cos(math.radians(e['lat'])), (j['lat'] - e['lat']) * 111)
                    if d < bd: best, bd = j, d
        if best: e['t'] = {**e['t'], 'name': best['t']['name']}
for e in osm:
    t = e['t']
    e['op'] = unicodedata.normalize('NFD', t.get('operator', '')).encode('ascii', 'ignore').decode().upper().strip()
    e['tok'] = norm(t.get('name') or t.get('operator:ref') or '')
    e['ref'] = (t.get('operator:ref') or '').strip()
    e['hw'] = re.sub(r'\s+', '', (t.get('highway:ref') or '').upper())

def variantes(name):
    """Formes d'un nom de gare de grille : sans « A8: », « N°12 », « / A131 », « (A29) », et le nom entre parenthèses."""
    base = re.sub(r'^A\d+\s*:', '', name)
    par = re.findall(r'\(([^)]*)\)', base)
    base = re.sub(r'\([^)]*\)', ' ', base)
    base = re.sub(r'N°\s*\d+', ' ', base)
    base = re.sub(r'/\s*A\d+\b', ' ', base)
    out = [base] + [re.sub(r"(?i)^p[ée]age\s+(de|d')\s*", '', p) for p in par if not re.fullmatch(r'\s*A\d+\s*', p)]
    out += [x for x in re.split(r'[/,]', base) if x.strip() and x.strip() != base.strip()]
    return [x for x in out if x.strip()]

def dist(a, b):
    return math.hypot((a['lon'] - b['lon']) * 111 * math.cos(math.radians(a['lat'])), (a['lat'] - b['lat']) * 111)

# Regroupe les barrières OSM d'une même gare (même nom, à moins de 3 km) en un point.
clusters = []
for e in osm:
    for c in clusters:
        if e['tok'] and c['tok'] == e['tok'] and dist(c['pts'][0], e) < 4:
            c['pts'].append(e); break
    else:
        if not e['tok']: continue
        clusters.append({'tok': e['tok'], 'op': e['op'], 'ref': e['ref'], 'name': e['t'].get('name') or e['ref'], 'pts': [e], 'refs': [], 'hw': e['hw']})

J2 = [j for j in json.load(open(junc_path))] if junc_path else []
for j in J2: j['tok'] = norm(j['t'].get('name') or '')

report = {}
for meta in index:
    r = meta['reseau']; t = json.load(open(f"{tar_dir}/{meta['fichier']}"))
    ok = miss = 0; missing = []
    for i, g in enumerate(t['gares']):
        name = g['n']; code = (g.get('c') or '').strip()
        toks = [norm(x) for x in variantes(name)]
        alias = ALIAS.get(r, {}).get(name)
        if alias:
            c = next((c for c in clusters if c['name'] == alias), None)
            if not c:  # portique de flux libre : position de l'échangeur OSM du même nom
                j = next((j for j in J2 if (j['t'].get('name') or '') == alias and j.get('lat') is not None), None)
                if j:
                    c = {'tok': norm(alias), 'op': '', 'ref': '', 'name': alias, 'pts': [j], 'refs': [], 'hw': ''}
                    clusters.append(c)
            if c:
                c['refs'].append({'r': meta['fichier'], 'i': i}); ok += 1; continue
        best, bs = None, 0
        for c in clusters:
            opok = r not in OPS or c['op'] in OPS[r] or c['op'] == ''
            if code and c['ref'] == code and opok and r == 'AREA':
                best, bs = c, 2; break
            s = max(score(tk, c['tok']) for tk in toks)
            if not opok: s *= 0.9
            if s > bs: best, bs = c, s
        if best and bs >= 0.67:
            best['refs'].append({'r': meta['fichier'], 'i': i}); ok += 1
        else:
            miss += 1; missing.append(name)
    report[r] = {'gares': len(t['gares']), 'trouvees': ok, 'manquantes': missing}

# 2e passe (gares non trouvées) : même autoroute, ressemblance plus souple ;
# 3e passe : nom d'échangeur OSM proche des gares déjà trouvées sur la même autoroute.
for meta in index:
    r = meta['reseau']; t = json.load(open(f"{tar_dir}/{meta['fichier']}"))
    found = {ref['i'] for c in clusters for ref in c['refs'] if ref['r'] == meta['fichier']}
    pos_by_a = collections.defaultdict(list)
    for c in clusters:
        for ref in c['refs']:
            if ref['r'] == meta['fichier']:
                a = re.sub(r'\s+', '', (t['gares'][ref['i']].get('a') or '').upper()).rstrip('N')
                if a: pos_by_a[a].append(c['pts'][0])
    added = 0
    for i, g in enumerate(t['gares']):
        if i in found or g['n'].upper().startswith(('LIMITE', 'ORIGINE')) or ':' in g['n'] or '/' in g['n']: continue
        a = re.sub(r'\s+', '', (g.get('a') or '').upper()).rstrip('N')
        tok = norm(g['n'])
        best, bs = None, 0
        for c in clusters:
            if not a or c['hw'] != a: continue
            sc = score(tok, c['tok'])
            if sc > bs: best, bs = c, sc
        if best and bs >= 0.5:
            best['refs'].append({'r': meta['fichier'], 'i': i}); added += 1; continue
        near = pos_by_a.get(a, [])
        if not near: continue
        bj, bs = None, 0
        for j in J2:
            if not j['tok'] or j.get('lat') is None: continue
            sc = score(tok, j['tok'])
            if sc >= 0.67 and sc > bs and min(dist(j, q) for q in near) < 60: bj, bs = j, sc
        if bj:
            clusters.append({'tok': bj['tok'], 'op': '', 'ref': '', 'name': bj['t']['name'], 'pts': [bj], 'refs': [{'r': meta['fichier'], 'i': i}], 'hw': a, 'approx': True})
            added += 1
    report[r]['trouvees'] += added
    report[r]['manquantes'] = [g['n'] for i, g in enumerate(t['gares']) if i not in {ref['i'] for c in clusters for ref in c['refs'] if ref['r'] == meta['fichier']}]

# 4e passe (grilles sans n° d'autoroute : Sanef, SAPN…) : échangeur OSM de même nom (et même n° de sortie
# si la grille le donne), à moins de 80 km d'une gare déjà trouvée sur le même réseau.
for meta in index:
    r = meta['reseau']; t = json.load(open(f"{tar_dir}/{meta['fichier']}"))
    found = {ref['i'] for c in clusters for ref in c['refs'] if ref['r'] == meta['fichier']}
    near = [c['pts'][0] for c in clusters for ref in c['refs'] if ref['r'] == meta['fichier']]
    if not near: continue
    added = 0
    for i, g in enumerate(t['gares']):
        if i in found or g['n'] == 'Système Ouvert' or g['n'].upper().startswith(('LIMITE', 'ORIGINE')): continue
        num = re.findall(r'N°\s*(\d+(?:\.\d+)?)', g['n'])
        toks = [norm(x) for x in variantes(g['n'])]
        bj, bs = None, 0
        for j in J2:
            if not j['tok'] or j.get('lat') is None: continue
            sc = max(score(tk, j['tok']) for tk in toks)
            if sc < 0.67: continue
            if num and (j['t'].get('ref') or '').strip() == num[0]: sc += 0.5
            if sc > bs and min(dist(j, q) for q in near) < 80: bj, bs = j, sc
        if bj:
            clusters.append({'tok': bj['tok'], 'op': '', 'ref': '', 'name': bj['t']['name'], 'pts': [bj], 'refs': [{'r': meta['fichier'], 'i': i}], 'hw': '', 'approx': True})
            added += 1
    report[r]['trouvees'] += added
    report[r]['manquantes'] = [g['n'] for i, g in enumerate(t['gares']) if i not in {ref['i'] for c in clusters for ref in c['refs'] if ref['r'] == meta['fichier']}]

out = []
for k, c in enumerate(clusters):
    if not c['refs']: continue
    lat = sum(p['lat'] for p in c['pts']) / len(c['pts']); lon = sum(p['lon'] for p in c['pts']) / len(c['pts'])
    out.append({'id': c['pts'][0]['id'], 'nom': c['name'], 'lat': round(lat, 6), 'lon': round(lon, 6),
                'pts': [[round(p['lon'], 6), round(p['lat'], 6)] for p in c['pts']], 'refs': c['refs'], **({'approx': True} if c.get('approx') else {})})
json.dump(out, open(out_path, 'w'), ensure_ascii=False, separators=(',', ':'))
for r, v in report.items():
    print(f"{r}: {v['trouvees']}/{v['gares']} trouvées. Manquantes (extrait) : {v['manquantes'][:25]}")
print('gares écrites', len(out))
