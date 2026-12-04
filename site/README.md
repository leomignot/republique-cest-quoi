# La République à l’Assemblée — site statique

Mini-site de démonstration pour explorer les mentions du mot « République »
dans les comptes rendus des débats de l’Assemblée nationale (15e et 16e
législatures, 2017 – juin 2024).

Un avertissement figure sur chaque page : les calculs de cette démonstration
ne sont pas finalisés.

Le site est entièrement statique : HTML, CSS, JavaScript et Plotly.js. Aucun
serveur applicatif n’est nécessaire ; les données sont pré-calculées par
`site/export_site.py` et stockées dans `site/data/`.

Le site est un side project : son code et son générateur vivent dans `site/`,
séparés du pipeline d’analyse officiel de la publication (`scripts/`).

## Pages

| Fichier | Rôle |
| --- | --- |
| `index.html` | Récit en quatre sections : cadrage, groupes, orateurs, thèmes. |
| `explorer.html` | Table filtrable des interventions, fiches orateurs, exports CSV/JSONL. |
| `methode.html` | Définitions, recodage des groupes, limites, sources, snapshot. |

## Régénérer les données

Depuis la racine du dépôt :

```bash
python site/export_site.py
```

Le script se trouve volontairement dans `site/` : il n’appartient pas au
pipeline d’analyse officiel.

Le script lit :
<!-- #TODO : se passer du fichier mention -->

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

Plotly.js est embarqué dans `site/assets/plotly.min.js` pour permettre un
fonctionnement hors ligne.

NOTE : certains commentaires/données sont écrits en dur dans le html, attention si regénération complète des données qui changeraient des éléments (X % mentions par top X orateurs, etc.)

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

## TODO
- se passer du fichier mention
- calculer comme il faut ocurence par mots ou supprimer
- ajouter le niv 2 du TM
- etc.
