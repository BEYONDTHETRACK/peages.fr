"""Convertit le CSV fusionné des tarifs en JSON compact pour l'app (un fichier par réseau)."""
import csv, json, sys, os
src, outdir = sys.argv[1], sys.argv[2]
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
index = []
for name, n in nets.items():
    gares = sorted(n['gares'].items(), key=lambda x: x[1]['i'])
    slug = name.lower().replace('/', '-')
    out = {'reseau': name, 'date': n['date'], 'gares': [{'n': g, 'c': v['code'] or None, 'a': v['a'] or None} for g, v in gares], 'p': n['p']}
    json.dump(out, open(f"{outdir}/{slug}.json", 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    index.append({'reseau': name, 'fichier': f"{slug}.json", 'date': n['date'], 'gares': len(gares), 'trajets': len(n['p'])})
json.dump(index, open(f"{outdir}/index.json", 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print(json.dumps(index, ensure_ascii=False, indent=1))
