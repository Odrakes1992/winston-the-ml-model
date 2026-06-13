"""

Runs stratified cross-validation and prints a classification report.
Run this before copying trained files into your Node repo.

Usage:
    python scripts/evaluate.py
    python scripts/evaluate.py --business-type uk_property
"""

import argparse
import logging
from pathlib import Path

import pandas as pd
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import classification_report
from sklearn.model_selection import StratifiedKFold, cross_val_predict
from sklearn.pipeline import Pipeline

logging.basicConfig(level=logging.INFO, format="%(levelname)s - %(message)s")
logger = logging.getLogger(__name__)

DATA_DIR = Path("data")


def load_data(business_type: str) -> pd.DataFrame:
    seed_path = DATA_DIR / f"seed_labels_{business_type}.csv"
    corrections_path = DATA_DIR / "user_corrections.csv"

    df = pd.read_csv(seed_path)

    if corrections_path.exists():
        corrections = pd.read_csv(corrections_path)
        if "business_type" in corrections.columns:
            corrections = corrections[corrections["business_type"] == business_type]
        df = pd.concat([df, corrections], ignore_index=True)

    df["description"] = df["description"].str.upper().str.strip()
    df = df.dropna(subset=["description", "category"])
    return df


def build_pipeline() -> Pipeline:
    return Pipeline([
        ("tfidf", TfidfVectorizer(
            analyzer="char_wb",
            ngram_range=(2, 4),
            max_features=10_000,
            sublinear_tf=True,
        )),
        ("clf", LogisticRegression(
            max_iter=1000,
            C=5.0,
            class_weight="balanced",
            random_state=42,
        )),
    ])


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--business-type",
        default="self_employment",
        choices=["self_employment", "uk_property"],
    )
    parser.add_argument(
        "--folds",
        type=int,
        default=5,
        help="Number of cross-validation folds",
    )
    args = parser.parse_args()

    df = load_data(args.business_type)
    logger.info("Evaluating on %d examples for %s", len(df), args.business_type)

    min_count = df["category"].value_counts().min()
    folds = min(args.folds, min_count)
    if folds < args.folds:
        logger.warning(
            "Some categories have fewer than %d examples -- reducing to %d folds",
            args.folds, folds,
        )

    pipeline = build_pipeline()
    cv = StratifiedKFold(n_splits=folds, shuffle=True, random_state=42)
    y_pred = cross_val_predict(
        pipeline, df["description"], df["category"], cv=cv
    )

    print("\n--- Classification Report ---\n")
    print(classification_report(df["category"], y_pred))
    print(
        "Note: scores will be low with small datasets. "
        "Aim for 30+ examples per category before reading too much into this."
    )


if __name__ == "__main__":
    main()