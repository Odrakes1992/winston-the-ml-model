"""
train.py

Reads seed_labels_{business_type}.csv (and optionally user_corrections.csv),
trains a TF-IDF + Logistic Regression pipeline, and saves two files to output/:

  pipeline_{business_type}.joblib   the trained sklearn pipeline
  meta_{business_type}.json         version, threshold, category list

The FastAPI service loads both at startup. scikit-learn is therefore a
runtime dependency of the service as well as the training script.

Usage:
    python scripts/train.py
    python scripts/train.py --business-type uk_property
    python scripts/train.py --include-corrections
"""

import argparse
import json
import logging
from datetime import datetime, timezone
from pathlib import Path

import joblib
import pandas as pd
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import Pipeline

logging.basicConfig(level=logging.INFO, format="%(levelname)s - %(message)s")
logger = logging.getLogger(__name__)

DATA_DIR = Path("data")
OUTPUT_DIR = Path("output")
OUTPUT_DIR.mkdir(exist_ok=True)


def load_data(business_type: str, include_corrections: bool) -> pd.DataFrame:
    seed_path = DATA_DIR / f"seed_labels_{business_type}.csv"

    if not seed_path.exists():
        raise FileNotFoundError(
            f"Seed labels not found at {seed_path}. "
            "Create the file with columns: description, category"
        )

    df = pd.read_csv(seed_path)
    logger.info("Loaded %d seed examples from %s", len(df), seed_path)

    if include_corrections:
        corrections_path = DATA_DIR / "user_corrections.csv"
        if corrections_path.exists():
            corrections = pd.read_csv(corrections_path)
            if "business_type" in corrections.columns:
                corrections = corrections[corrections["business_type"] == business_type]
            df = pd.concat([df, corrections], ignore_index=True)
            logger.info(
                "Added corrections -- total: %d examples", len(df)
            )
        else:
            logger.info("No user_corrections.csv found, skipping")

    df["description"] = df["description"].str.upper().str.strip()
    df = df.dropna(subset=["description", "category"])
    df = df[df["description"].str.len() > 0]

    logger.info(
        "Final dataset: %d examples across %d categories",
        len(df), df["category"].nunique(),
    )
    logger.info(
        "Category distribution:\n%s",
        df["category"].value_counts().to_string(),
    )
    return df


def build_and_train(df: pd.DataFrame) -> Pipeline:
    pipeline = Pipeline([
        ("tfidf", TfidfVectorizer(
            analyzer="char_wb",   # handles typos and abbreviations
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
    pipeline.fit(df["description"], df["category"])
    return pipeline


def save_outputs(
    pipeline: Pipeline,
    df: pd.DataFrame,
    business_type: str,
    version: str,
) -> None:
    pipeline_path = OUTPUT_DIR / f"pipeline_{business_type}.joblib"
    meta_path = OUTPUT_DIR / f"meta_{business_type}.json"

    joblib.dump(pipeline, pipeline_path)

    meta = {
        "version": version,
        "business_type": business_type,
        "trained_at": datetime.now(timezone.utc).isoformat(),
        "threshold": 0.6,
        "categories": sorted(df["category"].unique().tolist()),
        "training_examples": len(df),
    }
    with open(meta_path, "w") as f:
        json.dump(meta, f, indent=2)

    size_kb = pipeline_path.stat().st_size / 1024
    logger.info(
        "Saved pipeline_%s.joblib (%.1f KB) and meta_%s.json",
        business_type, size_kb, business_type,
    )


def main():
    parser = argparse.ArgumentParser(
        description="Train the Otis transaction classifier"
    )
    parser.add_argument(
        "--business-type",
        default="self_employment",
        choices=["self_employment", "uk_property"],
    )
    parser.add_argument(
        "--include-corrections",
        action="store_true",
        help="Include user_corrections.csv in training data",
    )
    parser.add_argument(
        "--version",
        default=f"v{datetime.now(timezone.utc).strftime('%Y%m%d')}",
        help="Version string to embed in meta.json",
    )
    args = parser.parse_args()

    logger.info("Training classifier for business_type=%s", args.business_type)

    df = load_data(args.business_type, args.include_corrections)
    pipeline = build_and_train(df)
    save_outputs(pipeline, df, args.business_type, args.version)

    logger.info(
        "Done. Copy output/pipeline_%s.joblib and output/meta_%s.json "
        "into your Node repo to deploy.",
        args.business_type, args.business_type,
    )


if __name__ == "__main__":
    main()