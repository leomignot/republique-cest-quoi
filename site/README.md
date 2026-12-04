# La République à l’Assemblée — site statique

Mini-site de démonstration pour explorer les mentions du mot « République »
dans les comptes rendus des débats de l’Assemblée nationale (15e et 16e
législatures, 2017 – juin 2024).

Un avertissement figure sur chaque page : les calculs de cette démonstration
ne sont pas fiables.

Le site est entièrement statique : HTML, CSS, JavaScript et Plotly.js. Aucun
serveur applicatif n’est nécessaire ; les données sont pré-calculées par
`site/export_site.py` et stockées dans `site/data/`.

Le site est un side project : son code et son générateur vivent dans `site/`,
séparés du pipeline d’analyse officiel de la publication (`scripts/`).

## Aperçu local

Depuis la racine du dépôt :

```bash
python -m http.server 8000 -d site
```

Puis ouvrir <http://localhost:8000>. Le double-clic sur `index.html` ne
fonctionne pas : les navigateurs bloquent la lecture des fichiers JSON locaux.

### Campagne punk / acidulée

Le site propose deux thèmes visuels :

- **Campagne sobre** (défaut en production) : typographie sobre, couleurs neutres
- **Campagne punk** (défaut en local) : esthétique acidulée avec couleurs vives
  (#f1ff3a jaune fluorescent, #c4006b magenta, #0037ff bleu électrique),
  typographie Impact en majuscules, éléments pivotés, ombres agressives

Le thème se change via le bouton **⚡ Campagne punk** en haut à droite. Le choix
est mémorisé dans `localStorage`. On peut forcer un thème via l'URL :

```bash
# Campagne punk
http://localhost:8000/index.html?theme=punk

# Campagne sobre
http://localhost:8000/index.html?theme=sobre
```

Les couleurs des graphiques Plotly s'adaptent automatiquement au thème.

## Mise en ligne (GitHub Pages)

Le workflow `.github/workflows/pages.yml` publie le site à chaque push sur
`main` modifiant `site/`. Avant le premier déploiement, un administrateur du
dépôt doit activer Pages dans **Settings → Pages** et sélectionner **GitHub
Actions** comme source. Le `GITHUB_TOKEN` du workflow ne peut pas activer Pages
automatiquement. Après cette configuration, relancer le workflow en échec ou le
lancer depuis l’onglet **Actions**. L’URL sera
`https://leomignot.github.io/republique-cest-quoi/`.

Les liens du site sont relatifs : il fonctionne donc sous ce sous-dossier.
L’artefact publié ne contient que les pages, `assets/` et `data/` ; le script
d’export et ce README ne sont pas déployés.

> Le dépôt est public : GitHub Pages le sera aussi. Ne pas publier tant que
> l’autorisation Datan n’est pas confirmée (voir « Données et publication »).

## Pages

| Fichier | Rôle |
| --- | --- |
| `index.html` | Récit en quatre sections : cadrage, groupes, orateurs, thèmes. |
| `explorer.html` | Table filtrable des 10 831 interventions, fiches orateurs, exports CSV/JSONL. |
| `methode.html` | Définitions, recodage des groupes, limites, sources, snapshot. |

## Régénérer les données

Depuis la racine du dépôt :

```bash
python site/export_site.py
```

Le script se trouve volontairement dans `site/` : il n’appartient pas au
pipeline d’analyse officiel.

Le script lit :

- `data/interim/3_1_df_repu_proportion.csv` (dénominateur : 517 023 interventions) ;
- `data/interim/3_1_df_repu.csv` (10 831 interventions avec mention) ;
- `models/bertopic/df_with_topics.csv` (thèmes ; fichier ignoré par Git) ;
- `models/bertopic/ref_topics.csv` (table des libellés de thèmes).

Il écrit :

- `site/data/meta.json` : totaux, période, version du snapshot ;
- `site/data/groupes.json` : agrégats par groupe et par législature ;
- `site/data/orateurs.json` : agrégats, thèmes dominants et chronologies ;
- `site/data/themes.json` : thèmes de niveau 1 et 2, matrice groupe × thème ;
- `site/data/chronologie.json` : séries mensuelles ;
- `site/data/labels.json` : libellés publics et étiquettes de recherche ;
- `site/data/interventions.jsonl` : une ligne par intervention avec extrait.

Le script valide les totaux avant d’écrire. Il copie aussi
`plotly.min.js` depuis l’environnement Python vers `site/assets/` si nécessaire.

> `models/bertopic/df_with_topics.csv` est produit par le pipeline de topic
> modeling et n’est pas suivi par Git. Le site reste autonome grâce aux JSON
> présents dans `site/data/` ; seuls les développeurs qui régénèrent le snapshot
> ont besoin de ce fichier.

## Conventions de calcul

- **Taux** = interventions avec mention ÷ interventions de l’acteur ou du
  groupe. **Occurrences** = nombre total d’apparitions de la famille
  « républi* ». Les deux ne sont jamais confondus.
- **Dénominateur** : 517 023 interventions, toutes affiliations confondues.
- **Orateurs** : identifiés par `id_acteur`. Les interventions collectives ou 
  (`PA0`, « un député du groupe… ») sont exclues des classements individuels.
- **Seuil des classements** : 50 interventions par défaut, réglable à 25 ou
  100 dans l’interface. Les intervalles affichés sont des intervalles de
  Wilson à 95 %.
- **Groupes** : `affiliation_et_gouv` harmonisé. Le Gouvernement (`GOUV`) est
  une catégorie distincte des groupes parlementaires. Les orateurs externes et
  les affiliations non renseignées sont traités à part.
- **Thèmes** : `niveau1` / `niveau2` issus de BERTopic. Les 2 279 mentions non
  classées (21 %) sont conservées et affichées comme « Non classés ».
- **Période** : la 16e législature s’arrête au 7 juin 2024 dans ce corpus.

## Données et publication

Le site ne publie que des agrégats et des extraits de débats publics. Certaines
variables d’affiliation proviennent de fichiers Datan dont la mise à disposition
est en attente d’autorisation (voir le `README.md` du dépôt principal) : vérifier
les permissions avant toute publication en ligne.

Plotly.js est embarqué dans `site/assets/plotly.min.js` pour permettre un
fonctionnement hors ligne. Il est distribué sous licence MIT.

## Structure

```text
site/
  export_site.py
  index.html
  explorer.html
  methode.html
  assets/
    app.js
    style.css
    plotly.min.js
  data/
    meta.json
    groupes.json
    orateurs.json
    themes.json
    chronologie.json
    labels.json
    interventions.jsonl
```

Le dossier `site/data/` est destiné à être versionné avec le site. En attendant
la vérification des autorisations Datan, le `.gitignore` contient une règle
`site/` qui maintient tout le mini-site en local. Pour le versionner plus tard,
ajouter une exception ciblée après cette règle (par exemple `!site/` puis
`!site/**`) ou utiliser `git add -f site/`.
