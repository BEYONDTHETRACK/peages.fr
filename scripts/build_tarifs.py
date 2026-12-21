"""Convertit le CSV fusionné des tarifs en JSON compact pour l'app (un fichier par réseau)."""
import csv, json, sys, os, re, unicodedata
src, outdir = sys.argv[1], sys.argv[2]
barrieres = sys.argv[3] if len(sys.argv) > 3 else None  # tarifs_barrieres_2026.csv (prix fixe par passage)

def slugify(name):
    s = unicodedata.normalize('NFD', name).encode('ascii', 'ignore').decode().lower()
    return re.sub(r'[^a-z0-9]+', '-', s).strip('-')
os.makedirs(outdir, exist_ok=True)
nets = {}
for r in csv.DictReader(open(src, encoding='utf-8')):
    n = nets.setdefault(r['reseau'], {'gares': {}, 'p': {}, 'date': r['date_vigueur']})
    def gid(name, code, aut):
        key = name.strip()
        if key not in n['gares']:
            n['gares'][key] = {'i': len(n['gares']), 'code': code, 'a': aut}
        return n['gares'][key]['i']
    a = gid(r['gare_entree'], r['code_entree'], r['autoroute_entree'])
    b = gid(r['gare_sortie'], r['code_sortie'], r['autoroute_sortie'])
    k = f"{a},{b}"
    arr = n['p'].setdefault(k, [None]*5)
    arr[int(r['classe'])-1] = round(float(r['prix_ttc_eur']), 2)
# Barrières à prix fixe : paire (barrière, « Système Ouvert ») dans le réseau, comme pour l'APRR.
# Ouvrages et flux libre : un réseau par ouvrage, gare nommée comme la barrière OSM.
# (motif dans le nom de la grille, réseau, gare, prix « été » éventuel)
SPECIAL = [
    ('Viaduc de Millau – hors été', 'Viaduc de Millau', 'Péage viaduc de Millau', 'Système Ouvert'),
    ('Viaduc de Millau – été', 'Viaduc de Millau', 'Péage viaduc de Millau', 'Système Ouvert (été)'),
    ('Tunnel Maurice-Lemaire', 'Tunnel Maurice-Lemaire', 'Péage du Tunnel Maurice-Lemaire', 'Système Ouvert'),
    ('Tunnel du Fréjus – aller simple', 'Tunnel du Fréjus', 'Tunnel de Fréjus', 'Système Ouvert'),
    ('Mont-Blanc France → Italie – aller simple', 'Tunnel du Mont-Blanc', 'Péage tunnel du mont blanc', 'Système Ouvert'),
    ('Pont de Normandie', 'Pont de Normandie', 'Pont de Normandie', 'Système Ouvert'),
    ('Pont de Tancarville', 'Pont de Tancarville', 'Gare de Péage du Pont de Tancarville', 'Système Ouvert'),
]
A79 = {'Deux-Chaises': 'Deux-Chaises', 'Le Montet': 'Le Montet', 'Montbeugny': 'Montbeugny', 'Molinet': 'Molinet'}

def ajoute(reseau, date, gare, so, classe, prix):
    n = nets.setdefault(reseau, {'gares': {}, 'p': {}, 'date': date})
    for key in (gare, so):
        if key not in n['gares']: n['gares'][key] = {'i': len(n['gares']), 'code': '', 'a': ''}
    k = f"{n['gares'][gare]['i']},{n['gares'][so]['i']}"
    arr = n['p'].setdefault(k, [None]*5)
    if arr[classe-1] is None or prix > arr[classe-1]: arr[classe-1] = prix

if barrieres:
    ATLANDES = ['CASTETS', 'SAUGNAC ET MURET']  # A63 : même prix à chaque barrière pleine voie
    for r in csv.DictReader(open(barrieres, encoding='utf-8')):
        nom, reseau, date = r['barriere'], r['reseau'], r['date_vigueur']
        c, prix = int(r['classe']), round(float(r['prix_ttc_eur']), 2)
        sp = next((x for x in SPECIAL if x[0] in nom), None)
        if sp:
            ajoute(sp[1], date, sp[2], sp[3], c, prix); continue
        if reseau.startswith('A79'):
            # Flux libre : un portique par section ; on garde le plus cher des sens (Ouest/Est/Transit).
            g = next((v for k, v in A79.items() if k in nom), None)
            if g: ajoute('A79 flux libre', date, g, 'Système Ouvert', c, prix)
            continue
        if 'réduit' in nom or reseau.startswith(('A150', 'Tunnel', 'A75', 'Pont', 'Périphérique'))  # hors autoroute ou sans position OSM : plus tard: continue
        if r['groupe_euro'] and r['groupe_euro'] != 'NON MODULÉ': continue
        if reseau == 'A63 Landes':
            for g in ATLANDES: ajoute('Atlandes', date, g, 'Système Ouvert', c, prix)
        else:
            ajoute(reseau, date, re.sub(r'\s*N°\s*\d+$', '', nom).strip(), 'Système Ouvert', c, prix)

# A63 : la barrière de Bénesse-Maremne apparaît dans la grille ASF comme un trajet BENESSE ↔ ST GEOURS DE MAREMNE.
if 'ASF' in nets:
    n = nets['ASF']; g = n['gares']
    if 'BENESSE' in g and 'ST GEOURS DE MAREMNE' in g:
        v = n['p'].get(f"{g['BENESSE']['i']},{g['ST GEOURS DE MAREMNE']['i']}")
        if v:
            for c, x in enumerate(v):
                if x is not None: ajoute('ASF', n['date'], 'BENESSE', 'Système Ouvert', c + 1, x)

index = []
for name, n in nets.items():
    gares = sorted(n['gares'].items(), key=lambda x: x[1]['i'])
    slug = slugify(name)
    out = {'reseau': name, 'date': n['date'], 'gares': [{'n': g, 'c': v['code'] or None, 'a': v['a'] or None} for g, v in gares], 'p': n['p']}
    json.dump(out, open(f"{outdir}/{slug}.json", 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    index.append({'reseau': name, 'fichier': f"{slug}.json", 'date': n['date'], 'gares': len(gares), 'trajets': len(n['p'])})
json.dump(index, open(f"{outdir}/index.json", 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print(json.dumps(index, ensure_ascii=False, indent=1))
