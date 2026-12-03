# %%
"""Compare the prevalence of selected word forms in the full intervention corpus."""

# %%
from __future__ import annotations

# %%
import re
from pathlib import Path

# %%
import pandas as pd

# %%
ROOT = Path(__file__).resolve().parent.parent
INPUT = ROOT / "data/interim/3_1_df_repu_proportion.csv"
CHUNK_SIZE = 50_000

# %%
TERMS = {
    "école(s)": re.compile(r"\bécoles?\b", re.IGNORECASE),
    "laïcité(s)": re.compile(r"\blaïcités?\b", re.IGNORECASE),
    "armée(s)": re.compile(r"\barmées?\b", re.IGNORECASE),
    "armé(s)": re.compile(r"\barmés?\b", re.IGNORECASE),
    "retraite(s)": re.compile(r"\bretraites?\b", re.IGNORECASE),
}


# %%
def main() -> None:
    counts = dict.fromkeys(TERMS, 0)
    n_interventions = 0
    n_republique = 0

    columns = ["texte", "repu_match_valide"]
    for chunk in pd.read_csv(INPUT, usecols=columns, chunksize=CHUNK_SIZE):
        for text, has_republique in zip(
            chunk["texte"], chunk["repu_match_valide"], strict=True
        ):
            n_interventions += 1
            if pd.isna(has_republique):
                raise ValueError("Column 'repu_match_valide' contains missing values.")
            n_republique += int(has_republique)

            if not isinstance(text, str):
                continue
            for label, pattern in TERMS.items():
                if pattern.search(text):
                    counts[label] += 1

    if n_interventions == 0:
        raise ValueError(f"No interventions found in {INPUT}.")

    results = {"République (mention validée)": n_republique, **counts}
    print(f"Corpus: {INPUT}")
    print(f"Interventions: {n_interventions:,}".replace(",", " "))
    print("Forme recherchée | Interventions | Part du corpus")
    for label, count in results.items():
        rate = count / n_interventions * 100
        print(f"{label} | {count:,} | {rate:.2f} %".replace(",", " "))


# %%
if __name__ == "__main__":
    main()
