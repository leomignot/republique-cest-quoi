# La République à l’Assemblée — site statique

Mini-site de démonstration pour explorer les mentions du mot « République »
dans les comptes rendus des débats de l’Assemblée nationale (15e et 16e
législatures, 2017 – juin 2024).

Un avertissement figure sur chaque page : les calculs de cette démonstration
ne sont pas finalisés.

Le site est un side project : son code et son générateur (`site/export_site.py`) vivent dans `site/`, séparés du pipeline d’analyse officiel de la publication (`scripts/`).

## Pages

Fichiers :

- `index.html` : Récit en quatre sections : cadrage, groupes, orateurs, thèmes.
- `explorer.html` : Table filtrable des interventions, fiches orateurs, exports CSV/JSONL.
- `methode.html` : Définitions, recodage des groupes, limites, sources, snapshot.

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
- `models/bertopic/df_with_topics.csv` (thèmes) ;
- `models/bertopic/ref_topics.csv` (table des libellés de thèmes).

Il écrit :

- `site/data/meta.json` : totaux, période, version du snapshot ;
- `site/data/groupes.json` : agrégats par groupe et par législature ;
- `site/data/orateurs.json` : agrégats, thèmes dominants et chronologies ;
- `site/data/themes.json` : thèmes de niveau 1 et 2, matrice groupe × thème ;
- `site/data/chronologie.json` : séries mensuelles ;
- `site/data/labels.json` : libellés publics et étiquettes de recherche ;
- `site/data/interventions.jsonl` : une ligne par intervention avec extrait.

NOTE : certains commentaires/données sont écrits en dur dans le html, attention si regénération complète des données qui changeraient des éléments (X % mentions par top X orateurs, etc.)

## TODO

- se passer du fichier mention
- calculer comme il faut ocurence par mots ou supprimer
- aviser si seuil minimal pour intervention et/ou pour mention répu, etc.
- ajouter le niv 2 du TM
- etc.
