# PEAGES.fr

Application mobile pour aider les usagers des autoroutes françaises, particuliers comme professionnels, à réduire leurs coûts de péage.

## Objectif

- Comparer le coût d'un trajet avec et sans péage, ou en sortant et rentrant à des gares stratégiques.
- Estimer le prix exact selon la classe du véhicule.
- Aider à choisir le badge et l'abonnement les plus avantageux.

## État du projet

Projet en phase de cadrage : analyse concurrentielle, collecte des tarifs péage par société d'autoroute et définition du MVP.

## Données

Les grilles tarifaires viennent des sociétés d'autoroutes et de data.gouv.fr. Un fichier fusionné des tarifs sera ajouté dans `data/`.

## L'application (dossier `app/`)

Web app mobile installable (PWA) : départ et arrivée, véhicule (marque et modèle → classe), itinéraire, prix direct et plans multi-tickets (Équilibré, Économique), comparaison sans péage, export vers Google Maps.

```bash
cd app
npm install
npm run dev     # développement
npm test        # tests du moteur d'optimisation
npm run build   # version de production dans app/dist
```

- Itinéraire : BRouter (`VITE_BROUTER_URL` pour pointer vers notre propre serveur). Adresses : IGN Géoplateforme. Carte : MapLibre + OpenFreeMap.
- Tarifs : `scripts/build_tarifs.py` convertit le CSV fusionné en `app/public/data/tarifs/*.json`.
- Gares : `scripts/match_gares.py` relie les gares des grilles aux barrières de péage OpenStreetMap (© contributeurs OpenStreetMap, ODbL) → `app/public/data/gares.json`.
- Déploiement : `.github/workflows/pages.yml` publie sur GitHub Pages à chaque push sur `main` à l'adresse https://beyondthetrack.github.io/peages.fr/ (pour un domaine personnalisé : ajouter `app/public/CNAME` et retirer `BASE_PATH` du workflow).
