# %% [markdown]
# # Export des données du site
#
# Produit un snapshot léger pour le site statique `site/`.
# Ce script fait partie du side project « site » : il est volontairement
# séparé du pipeline d'analyse officiel (`scripts/`).
#
# Entrées :
# - `data/interim/3_1_df_repu_proportion.csv` : toutes les interventions + indicateur de mention
# - `data/interim/3_1_df_repu.csv` : interventions avec au moins une mention
# - `models/bertopic/df_with_topics.csv` : mentions + thèmes (fichier ignoré par Git)
# - `models/bertopic/ref_topics.csv` : libellés des thèmes
#
# Sorties : `site/data/*.json` et `site/data/interventions.jsonl`.
#
# Le script est volontairement déterministe : mêmes entrées -> mêmes sorties
# (hors `generated_at`). Il valide les totaux avant d'écrire.

# %%
from __future__ import annotations

import json
import math
import re
import shutil
import subprocess
from datetime import datetime, timezone
from pathlib import Path

import pandas as pd

# Le script doit rester à la racine de `site/`.
SITE = Path(__file__).resolve().parent
ROOT = SITE.parent
DATA_OUT = SITE / "data"
ASSETS = SITE / "assets"

# TODO : se contenter du seul 3_1_df_repu_proportion.csv, et calculer mention avec filtre
PATH_PROPORTION = ROOT / "data/interim/3_1_df_repu_proportion.csv"
PATH_MENTIONS = ROOT / "data/interim/3_1_df_repu.csv"
PATH_TOPICS = ROOT / "models/bertopic/df_with_topics.csv"
PATH_TOPIC_LABELS = ROOT / "models/bertopic/ref_topics.csv"

DATE_FORMAT = "%Y%m%d%H%M%S%f"
SEUIL_DEFAUT = 50

# Libellés publics + regroupements indicatifs (à documenter dans methode.html).
GROUP_LABELS: dict[str, dict[str, str]] = {
    "LFI": {"public": "La France insoumise", "bloc": "Gauche"},
    "GDR": {"public": "Gauche démocrate et républicaine", "bloc": "Gauche"},
    "SOC-A": {"public": "Socialistes et apparentés", "bloc": "Gauche"},
    "ECO": {"public": "Écologistes", "bloc": "Gauche"},
    "EDS": {"public": "Écologie démocratie solidarité", "bloc": "Gauche"},
    "LAREM": {
        "public": "LREM / Renaissance (majorité présidentielle)",
        "bloc": "Centre",
    },
    "DEM": {"public": "Démocrates (MoDem)", "bloc": "Centre"},
    "HOR": {"public": "Horizons", "bloc": "Centre"},
    "AGIR-E": {"public": "Agir ensemble", "bloc": "Centre"},
    "UDI": {"public": "UDI", "bloc": "Centre"},
    "LIOT": {
        "public": "Libertés, indépendance, outre-mer et territoires",
        "bloc": "Centre",
    },
    "LR": {"public": "Les Républicains", "bloc": "Droite"},
    "RN": {"public": "Rassemblement national", "bloc": "Extrême droite"},
    "GOUV": {"public": "Gouvernement", "bloc": "Gouvernement"},
    "NI": {"public": "Non inscrits", "bloc": "Autres"},
    "Externe": {"public": "Orateurs externes", "bloc": "Autres"},
    "Non renseigné": {"public": "Non renseigné", "bloc": "Autres"},
}

THEME_LABELS: dict[str, dict[str, str]] = {
    "-1_Outliers": {
        "public": "Non classés",
        "research": "-1_Outliers",
    },
    "Démocratie parlementaire": {
        "public": "La vie parlementaire",
        "research": "Démocratie parlementaire",
    },
    "Budget/État-providence": {
        "public": "Budget et services publics",
        "research": "Budget/État-providence",
    },
    "Enjeux à dimension historique et culturelle": {
        "public": "Histoire, mémoire et valeurs",
        "research": "Enjeux à dimension historique et culturelle",
    },
    "Religion(s) (Islamophobie républicaine)": {
        "public": "Religions et laïcité",
        "research": "Religion(s) (Islamophobie républicaine)",
    },
    "Réponse judiciaire (répression)": {
        "public": "Justice et sécurité",
        "research": "Réponse judiciaire (répression)",
    },
    "Politique locale": {
        "public": "Politique locale",
        "research": "Politique locale",
    },
    "École": {
        "public": "École et éducation",
        "research": "École",
    },
    "Discriminations/inégalités": {
        "public": "Discriminations et inégalités",
        "research": "Discriminations/inégalités",
    },
    "Échelle (inter)nationale": {
        "public": "International, outre-mer et territoires",
        "research": "Échelle (inter)nationale",
    },
    "Police (répression policière)": {
        "public": "Police et maintien de l'ordre",
        "research": "Police (répression policière)",
    },
    "Sécurité civile": {
        "public": "Sécurité civile",
        "research": "Sécurité civile",
    },
}

THEME_FALLBACK = {"public": "Autres thèmes", "research": "Autres thèmes"}
GROUP_FALLBACK = {"public": "Non renseigné", "bloc": "Autres"}


# %%
def git_value(*args: str) -> str:
    """Retourne une information git, ou 'unknown' si indisponible."""
    try:
        out = subprocess.check_output(
            ["git", *args], cwd=ROOT, stderr=subprocess.DEVNULL, text=True
        )
        return out.strip()
    except Exception:
        return "unknown"


# TODO : aviser mais s'en tape un peu en population réelle complète
def wilson_ci(k: int, n: int, z: float = 1.96) -> tuple[float, float]:
    """Intervalle de confiance de Wilson (95 %) pour une proportion, en %."""
    if n <= 0:
        return (0.0, 0.0)
    p = k / n
    denom = 1 + z**2 / n
    centre = (p + z**2 / (2 * n)) / denom
    marge = z * math.sqrt((p * (1 - p) / n + z**2 / (4 * n**2))) / denom
    return (100 * max(0.0, centre - marge), 100 * min(1.0, centre + marge))


def gini(values: pd.Series) -> float:
    """Coefficient de Gini pour une distribution non négative (zéros conservés)."""
    x = pd.to_numeric(values, errors="coerce").dropna().to_numpy(dtype=float)
    if len(x) == 0 or x.sum() == 0:
        return 0.0
    x = x[x >= 0]
    x.sort()
    n = len(x)
    return float(
        (2 * (pd.Series(range(1, n + 1)) * x).sum()) / (n * x.sum()) - (n + 1) / n
    )


def arrondi(value: float, digits: int = 3) -> float:
    return round(float(value), digits)


def label_groupe(groupe: str) -> dict[str, str]:
    return GROUP_LABELS.get(groupe, GROUP_FALLBACK)


def label_theme(theme: str) -> dict[str, str]:
    return THEME_LABELS.get(theme, {**THEME_FALLBACK, "research": theme})


# TODO: le faire mais que sur match valide, et pas sur le texte entier (extrait)
# sinon on peut avoir des snippets hors contexte.


def make_snippet(text: object, width: int = 130) -> str:
    """Extrait ~2*width caractères autour de la première occurrence de 'républiqu*'."""
    if not isinstance(text, str):
        return ""
    t = re.sub(r"<[^>]+>", " ", text)
    t = re.sub(r"\s+", " ", t).strip()
    if not t:
        return ""
    m = re.search(r"r[ée]publiqu\w*", t, re.IGNORECASE)
    if not m:
        start, end = 0, min(len(t), 2 * width)
    else:
        start = max(0, m.start() - width)
        end = min(len(t), m.end() + width)
        if start > 0:
            start = t.rfind(" ", 0, start) + 1
        if end < len(t):
            nxt = t.find(" ", end)
            end = len(t) if nxt == -1 else nxt
    s = t[start:end].strip()
    if start > 0:
        s = "… " + s
    if end < len(t):
        s = s + " …"
    return s


def write_json(path: Path, payload: object) -> None:
    path.write_text(
        json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )


# %% [markdown]
# ## Chargement

# %%
print("Lecture des données…")
cols_prop = [
    "uid",
    "dateSeance",
    "legislature",
    "id_acteur",
    "nom_orateur",
    "nom_orateur_clean",
    "affiliation_et_gouv",
    "civ",
    "departementNom",
    "len_texte_brut",
    "nombre_mentions_repu",
    "repu_match_valide",
]
prop = pd.read_csv(PATH_PROPORTION, usecols=cols_prop, low_memory=False)
prop["dateSeance"] = pd.to_datetime(
    prop["dateSeance"], format=DATE_FORMAT, errors="coerce"
)
prop["legislature"] = prop["legislature"].astype("Int64")
prop["repu_match_valide"] = prop["repu_match_valide"].astype(bool)
prop["groupe"] = prop["affiliation_et_gouv"].fillna("Non renseigné").astype(str)
prop["mois"] = prop["dateSeance"].dt.to_period("M").astype(str)

print(f"  interventions : {len(prop):,}")
print(f"  avec mention  : {int(prop['repu_match_valide'].sum()):,}")

mentions = pd.read_csv(
    PATH_MENTIONS,
    usecols=[
        "uid",
        "id_syceron",
        "dateSeance",
        "legislature",
        "id_acteur",
        "nom_orateur_clean",
        "affiliation_et_gouv",
        "nombre_mentions_repu",
        "point_niveau_1",
        "texte",
    ],
    low_memory=False,
)
mentions["dateSeance"] = pd.to_datetime(
    mentions["dateSeance"], format=DATE_FORMAT, errors="coerce"
)
mentions["legislature"] = mentions["legislature"].astype("Int64")
mentions["groupe"] = mentions["affiliation_et_gouv"].fillna("Non renseigné").astype(str)

topics = pd.read_csv(
    PATH_TOPICS,
    usecols=[
        "uid",
        "id_syceron",
        "id_acteur",
        "legislature",
        "affiliation_et_gouv",
        "niveau1",
        "niveau2",
    ],
    low_memory=False,
)
topics["legislature"] = topics["legislature"].astype("Int64")
topics["niveau1"] = topics["niveau1"].fillna("-1_Outliers").astype(str)
topics["niveau2"] = topics["niveau2"].fillna("-1_Outliers").astype(str)
topics["groupe"] = topics["affiliation_et_gouv"].fillna("Non renseigné").astype(str)

ref_topics = pd.read_csv(PATH_TOPIC_LABELS, usecols=["niveau1", "niveau2"])
themes_ref = set(ref_topics["niveau1"].dropna().astype(str))
themes_observed = set(topics["niveau1"].dropna().astype(str))
assert themes_observed <= themes_ref, (
    "Certains thèmes observés ne figurent pas dans ref_topics.csv : "
    f"{sorted(themes_observed - themes_ref)}"
)
assert themes_ref <= set(THEME_LABELS), (
    "Certains thèmes de ref_topics.csv n'ont pas de libellé public : "
    f"{sorted(themes_ref - set(THEME_LABELS))}"
)

mentions = mentions.merge(
    topics[["id_syceron", "niveau1", "niveau2"]], on="id_syceron", how="left"
)
mentions["niveau1"] = mentions["niveau1"].fillna("-1_Outliers")
mentions["niveau2"] = mentions["niveau2"].fillna("-1_Outliers")

# Contrôles de base
assert len(mentions) == len(topics), (
    "Mentions et thèmes n'ont pas le même nombre de lignes."
)
assert int(prop["repu_match_valide"].sum()) == len(mentions), (
    "Le nombre de mentions du fichier proportion ne correspond pas au fichier 3_1."
)
assert set(mentions["id_syceron"]) == set(topics["id_syceron"]), (
    "Les identifiants d'intervention (id_syceron) sont incohérents entre mentions et thèmes."
)

print(f"  thèmes        : {len(topics):,}")
print(f"  outliers      : {int((topics['niveau1'] == '-1_Outliers').sum()):,}")

# %% [markdown]
# ## Agrégats par groupe

# %%
print("Agrégats groupes…")
prop_sans_pa0 = prop[prop["id_acteur"] != "PA0"].copy()

groupes: list[dict] = []
for groupe, sub in prop.groupby("groupe", sort=False):
    for leg in ["total", 15, 16]:
        part = sub if leg == "total" else sub[sub["legislature"] == leg]
        if len(part) == 0:
            continue
        n = len(part)
        k = int(part["repu_match_valide"].sum())
        speakers = (
            part[part["id_acteur"] != "PA0"]
            .groupby("id_acteur")["repu_match_valide"]
            .agg(["size", "sum"])
        )
        low, high = wilson_ci(k, n)
        label = label_groupe(groupe)
        groupes.append(
            {
                "groupe": groupe,
                "label_public": label["public"],
                "bloc": label["bloc"],
                "legislature": str(leg),
                "n_interv": int(n),
                "n_avec": int(k),
                "n_occ": int(part["nombre_mentions_repu"].sum()),
                "n_speakers": int(len(speakers)),
                "taux": arrondi(100 * k / n if n else 0),
                "taux_ci_low": arrondi(low),
                "taux_ci_high": arrondi(high),
                "diffusion": arrondi(
                    100 * (speakers["sum"] > 0).mean() if len(speakers) else 0
                ),
                "gini": arrondi(gini(speakers["sum"])),
                "top1_part": arrondi(
                    100 * speakers["sum"].max() / k if k and len(speakers) else 0
                ),
            }
        )

# Ligne "Tous" pratique pour les KPI et les comparaisons.
for leg in ["total", 15, 16]:
    part = prop if leg == "total" else prop[prop["legislature"] == leg]
    n = len(part)
    k = int(part["repu_match_valide"].sum())
    speakers = (
        part[part["id_acteur"] != "PA0"]
        .groupby("id_acteur")["repu_match_valide"]
        .agg(["size", "sum"])
    )
    low, high = wilson_ci(k, n)
    groupes.append(
        {
            "groupe": "TOUS",
            "label_public": "Tous",
            "bloc": "Tous",
            "legislature": str(leg),
            "n_interv": int(n),
            "n_avec": int(k),
            "n_occ": int(part["nombre_mentions_repu"].sum()),
            "n_speakers": int(len(speakers)),
            "taux": arrondi(100 * k / n if n else 0),
            "taux_ci_low": arrondi(low),
            "taux_ci_high": arrondi(high),
            "diffusion": arrondi(
                100 * (speakers["sum"] > 0).mean() if len(speakers) else 0
            ),
            "gini": arrondi(gini(speakers["sum"])),
            "top1_part": arrondi(
                100 * speakers["sum"].max() / k if k and len(speakers) else 0
            ),
        }
    )

# %% [markdown]
# ## Agrégats par orateur

# %%
print("Agrégats orateurs…")
themes_par_orateur = (
    mentions.groupby(["id_acteur", "niveau1"]).size().reset_index(name="n")
)


def top_themes(id_acteur: str, limit: int = 3) -> list[dict]:
    sub = themes_par_orateur[themes_par_orateur["id_acteur"] == id_acteur]
    sub = sub.sort_values("n", ascending=False).head(limit)
    return [
        {
            "theme": row.niveau1,
            "label_public": label_theme(row.niveau1)["public"],
            "n": int(row.n),
        }
        for row in sub.itertuples()
    ]


orateurs: list[dict] = []
for id_acteur, sub in prop_sans_pa0.groupby("id_acteur", sort=False):
    n = len(sub)
    k = int(sub["repu_match_valide"].sum())
    low, high = wilson_ci(k, n)
    noms = sub["nom_orateur_clean"].dropna()
    nom = noms.mode().iat[0] if not noms.empty else str(sub["nom_orateur"].iloc[0])
    grp_counts = sub["groupe"].value_counts()
    groupe = grp_counts.index[0] if len(grp_counts) else "Non renseigné"
    label = label_groupe(groupe)
    part_gouv = float((sub["groupe"] == "GOUV").mean())
    if part_gouv >= 0.5:
        categorie = "Gouvernement"
    elif groupe == "Externe":
        categorie = "Externe"
    else:
        categorie = "Parlementaire"
    deps = sub["departementNom"].dropna()
    civs = sub["civ"].dropna()
    timeline = (
        sub[sub["repu_match_valide"]]
        .groupby("mois")
        .size()
        .reset_index(name="n")
        .sort_values("mois")
    )
    orateurs.append(
        {
            "id": str(id_acteur),
            "nom": str(nom),
            "groupe": str(groupe),
            "label_groupe": label["public"],
            "bloc": label["bloc"],
            "categorie": categorie,
            "departement": str(deps.mode().iat[0]) if not deps.empty else "",
            "civ": str(civs.mode().iat[0]) if not civs.empty else "",
            "n_interv": int(n),
            "n_avec": int(k),
            "n_occ": int(sub["nombre_mentions_repu"].sum()),
            "taux": arrondi(100 * k / n if n else 0),
            "taux_ci_low": arrondi(low),
            "taux_ci_high": arrondi(high),
            # TODO = modifier pour texte clean et mots vs nb signes
            "mentions_10000_mots": arrondi(
                10000 * sub["nombre_mentions_repu"].sum() / sub["len_texte_brut"].sum()
                if sub["len_texte_brut"].sum()
                else 0
            ),
            "part_gouv": arrondi(100 * part_gouv),
            "n_leg15": int((sub["legislature"] == 15).sum()),
            "n_leg16": int((sub["legislature"] == 16).sum()),
            "first": sub["dateSeance"].min().strftime("%Y-%m-%d")
            if sub["dateSeance"].notna().any()
            else "",
            "last": sub["dateSeance"].max().strftime("%Y-%m-%d")
            if sub["dateSeance"].notna().any()
            else "",
            "top_themes": top_themes(id_acteur),
            "timeline": [
                {"mois": row.mois, "n": int(row.n)} for row in timeline.itertuples()
            ],
        }
    )

# Rangs indicatifs au seuil par défaut, recalculables côté client.
orateurs_50 = [o for o in orateurs if o["n_interv"] >= SEUIL_DEFAUT]
for i, o in enumerate(
    sorted(orateurs_50, key=lambda x: (x["n_avec"], x["n_occ"]), reverse=True), 1
):
    o["rank_volume_50"] = i
for i, o in enumerate(
    sorted(orateurs_50, key=lambda x: (x["taux"], x["n_avec"]), reverse=True), 1
):
    o["rank_taux_50"] = i

# %% [markdown]
# ## Agrégats par thème

# %%
print("Agrégats thèmes…")
niveau1_counts = topics["niveau1"].value_counts()
n_tot = len(topics)
themes_n1: list[dict] = []
for theme, n in niveau1_counts.items():
    sub = topics[topics["niveau1"] == theme]
    by_leg = {str(leg): int((sub["legislature"] == leg).sum()) for leg in [15, 16]}
    by_groupe = {
        str(g): int((sub["groupe"] == g).sum())
        for g in sub["groupe"].value_counts().index
    }
    label = label_theme(theme)
    themes_n1.append(
        {
            "id": str(theme),
            "label_public": label["public"],
            "label_research": label["research"],
            "n": int(n),
            "part": arrondi(100 * n / n_tot),
            "by_leg": by_leg,
            "by_groupe": by_groupe,
        }
    )

niveau2_counts = topics["niveau2"].value_counts().head(40)
themes_n2 = [
    {
        "id": str(theme),
        "parent": str(topics.loc[topics["niveau2"] == theme, "niveau1"].mode().iat[0]),
        "n": int(n),
        "part": arrondi(100 * n / n_tot),
    }
    for theme, n in niveau2_counts.items()
]

# Matrice groupe x thème pour la heatmap.
# On ne garde que les groupes avec au moins 50 mentions : en dessous, les
# profils thématiques sont trop instables pour être lus.
mentions_par_groupe = topics["groupe"].value_counts()
groupes_heatmap = [
    g
    for g in prop["groupe"].value_counts().index
    if g not in {"TOUS", "Non renseigné"} and mentions_par_groupe.get(g, 0) >= 50
]
themes_heatmap = [t["id"] for t in themes_n1]
matrice = []
for g in groupes_heatmap:
    row = []
    for t in themes_heatmap:
        row.append(int(len(topics[(topics["groupe"] == g) & (topics["niveau1"] == t)])))
    matrice.append(row)

# %% [markdown]
# ## Chronologie

# %%
print("Chronologie…")
chrono_global = (
    prop.groupby("mois")
    .agg(
        n=("uid", "size"),
        n_avec=("repu_match_valide", "sum"),
        n_occ=("nombre_mentions_repu", "sum"),
    )
    .reset_index()
)
chronologie = {
    "global": [
        {
            "mois": row.mois,
            "n": int(row.n),
            "n_avec": int(row.n_avec),
            "n_occ": int(row.n_occ),
            "taux": arrondi(100 * row.n_avec / row.n),
        }
        for row in chrono_global.itertuples()
    ],
    "by_leg": {},
}
for leg in [15, 16]:
    sub = (
        prop[prop["legislature"] == leg]
        .groupby("mois")
        .agg(n=("uid", "size"), n_avec=("repu_match_valide", "sum"))
        .reset_index()
    )
    chronologie["by_leg"][str(leg)] = [
        {
            "mois": row.mois,
            "n": int(row.n),
            "n_avec": int(row.n_avec),
            "taux": arrondi(100 * row.n_avec / row.n),
        }
        for row in sub.itertuples()
    ]

# %% [markdown]
# ## Interventions + extraits

# %%
print("Interventions + extraits…")
interventions = mentions[
    [
        "uid",
        "id_syceron",
        "dateSeance",
        "legislature",
        "id_acteur",
        "nom_orateur_clean",
        "groupe",
        "niveau1",
        "niveau2",
        "nombre_mentions_repu",
        "point_niveau_1",
        "texte",
    ]
].copy()
interventions["date"] = interventions["dateSeance"].dt.strftime("%Y-%m-%d")
interventions["point"] = (
    interventions["point_niveau_1"].fillna("").astype(str).str.slice(0, 160)
)
interventions["snippet"] = interventions["texte"].map(make_snippet)
interventions["theme_public"] = interventions["niveau1"].map(
    lambda x: label_theme(x)["public"]
)
interventions["theme_research"] = interventions["niveau1"].map(
    lambda x: label_theme(x)["research"]
)
interventions = interventions.sort_values(["dateSeance", "id_syceron"]).drop(
    columns=["dateSeance", "texte", "point_niveau_1"]
)

# %% [markdown]
# ## Écriture des fichiers

# %%
DATA_OUT.mkdir(parents=True, exist_ok=True)
ASSETS.mkdir(parents=True, exist_ok=True)

labels = {
    "groupes": GROUP_LABELS,
    "themes_niveau1": {
        k: {"public": v["public"], "research": v["research"]}
        for k, v in THEME_LABELS.items()
    },
    "themes_niveau2": {
        str(k): {"public": str(k), "research": str(k)}
        for k in sorted(topics["niveau2"].unique())
    },
}

meta = {
    "version": "v1-2017-2024",
    "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
    "source_commit": git_value("rev-parse", "--short", "HEAD"),
    "source_dirty": bool(git_value("status", "--porcelain")),
    "source_files": {
        "denominateur": str(PATH_PROPORTION.relative_to(ROOT)),
        "mentions": str(PATH_MENTIONS.relative_to(ROOT)),
        "themes": str(PATH_TOPICS.relative_to(ROOT)),
        "libelles_themes": str(PATH_TOPIC_LABELS.relative_to(ROOT)),
    },
    "date_min": prop["dateSeance"].min().strftime("%Y-%m-%d"),
    "date_max": prop["dateSeance"].max().strftime("%Y-%m-%d"),
    "legislatures": [15, 16],
    "n_interventions": int(len(prop)),
    "n_avec_mention": int(prop["repu_match_valide"].sum()),
    "n_occurrences": int(prop["nombre_mentions_repu"].sum()),
    "n_speakers": int(len(orateurs)),
    "n_speakers_avec_mention": int(sum(1 for o in orateurs if o["n_avec"] > 0)),
    "n_outliers": int((topics["niveau1"] == "-1_Outliers").sum()),
    "seuil_orateurs_defaut": SEUIL_DEFAUT,
    "notes": [
        "Mesure lexicale : présence de la famille « républi* », pas un jugement politique.",
        "Les interventions collectives (PA0) sont exclues des classements individuels.",
        "Le Gouvernement est une catégorie distincte des groupes parlementaires.",
        "La 16e législature s'arrête en juin 2024 dans ce corpus.",
        "Les thèmes sont exploratoires ; 21 % des mentions restent non classées.",
    ],
}

write_json(DATA_OUT / "meta.json", meta)
write_json(DATA_OUT / "labels.json", labels)
write_json(DATA_OUT / "groupes.json", groupes)
write_json(DATA_OUT / "orateurs.json", orateurs)
write_json(
    DATA_OUT / "themes.json",
    {
        "niveau1": themes_n1,
        "niveau2": themes_n2,
        "heatmap": {
            "groupes": groupes_heatmap,
            "themes": themes_heatmap,
            "values": matrice,
        },
        "n_total": int(n_tot),
    },
)
write_json(DATA_OUT / "chronologie.json", chronologie)

with (DATA_OUT / "interventions.jsonl").open("w", encoding="utf-8") as f:
    for row in interventions.itertuples():
        payload = {
            "id": str(row.id_syceron),
            "uid": str(row.uid),
            "date": str(row.date),
            "legislature": int(row.legislature),
            "orateur_id": str(row.id_acteur),
            "orateur": str(row.nom_orateur_clean),
            "groupe": str(row.groupe),
            "theme": str(row.niveau1),
            "theme_public": str(row.theme_public),
            "theme_research": str(row.theme_research),
            "n_occ": int(row.nombre_mentions_repu),
            "point": str(row.point),
            "snippet": str(row.snippet),
        }
        f.write(json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + "\n")

# Copie de Plotly.js pour un site autonome (même sans CDN).
try:
    import plotly

    src = Path(plotly.__file__).parent / "package_data" / "plotly.min.js"
    dst = ASSETS / "plotly.min.js"
    if src.exists() and (not dst.exists() or dst.stat().st_size != src.stat().st_size):
        shutil.copyfile(src, dst)
        print(f"  Plotly copié : {dst.relative_to(ROOT)}")
except Exception as exc:  # pragma: no cover
    print(f"  Plotly non copié ({exc}) ; le site utilisera le CDN.")

# %% [markdown]
# ## Validation finale

# %%
taille_mo = sum(p.stat().st_size for p in DATA_OUT.glob("*") if p.is_file()) / (1024**2)
print("\n=== Validation ===")
print(f"interventions totales : {meta['n_interventions']:,}")
print(f"avec mention          : {meta['n_avec_mention']:,}")
print(f"occurrences           : {meta['n_occurrences']:,}")
print(f"orateurs              : {meta['n_speakers']:,}")
print(f"outliers thèmes       : {meta['n_outliers']:,}")
print(f"lignes extraites      : {len(interventions):,}")
print(f"poids des données site: {taille_mo:.2f} Mo")
print("\nFichiers écrits :")
for p in sorted(DATA_OUT.glob("*")):
    print(f"  {p.relative_to(ROOT)}  ({p.stat().st_size / 1024:.0f} Ko)")
print("\nTerminé.")
