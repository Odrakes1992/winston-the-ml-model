"""
Evaluate and train the transaction classifier.

For each business type this:
  1. loads seed labels + user corrections (labels checked against app/categories.py)
  2. prints a cross-validation report
  3. trains on everything and writes output/pipeline_{bt}.joblib + output/meta_{bt}.json

Usage (from backend/):
    python scripts/train.py                              # both business types
    python scripts/train.py --business-type uk_property
    python scripts/train.py --no-save                    # report only
"""

import argparse
import json
import logging
import sys
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))  # import app.*

import joblib  # noqa: E402
import pandas as pd  # noqa: E402
from sklearn.feature_extraction.text import TfidfVectorizer  # noqa: E402
from sklearn.linear_model import LogisticRegression  # noqa: E402
from sklearn.metrics import classification_report  # noqa: E402
from sklearn.model_selection import StratifiedKFold, cross_val_predict  # noqa: E402
from sklearn.pipeline import Pipeline  # noqa: E402

from app.categories import BUSINESS_TYPES  # noqa: E402
from app.classifier import DEFAULT_THRESHOLD  # noqa: E402
from app.data import OUTPUT_DIR, load_training_data  # noqa: E402

logging.basicConfig(level=logging.INFO, format="%(levelname)s - %(message)s")
logger = logging.getLogger(__name__)


def build_pipeline() -> Pipeline:
    return Pipeline(
        [
            (
                "tfidf",
                TfidfVectorizer(
                    analyzer="char_wb",  # char fragments: robust to typos
                    ngram_range=(2, 4),
                    max_features=10_000,
                    sublinear_tf=True,
                ),
            ),
            (
                "clf",
                LogisticRegression(
                    max_iter=1000,
                    C=5.0,
                    class_weight="balanced",
                    random_state=42,
                ),
            ),
        ]
    )


def evaluate(df: pd.DataFrame) -> None:
    counts = df["category"].value_counts()
    too_few = counts[counts < 2].index.tolist()
    if too_few:
        logger.warning("Skipped in evaluation (fewer than 2 examples): %s", too_few)
    df = df[~df["category"].isin(too_few)]

    folds = min(5, int(df["category"].value_counts().min()))
    if folds < 2:
        logger.warning("Not enough data to cross-validate")
        return

    cv = StratifiedKFold(n_splits=folds, shuffle=True, random_state=42)
    y_pred = cross_val_predict(
        build_pipeline(), df["description"], df["category"], cv=cv
    )
    print(f"\n--- Classification report ({folds}-fold CV) ---\n")
    print(classification_report(df["category"], y_pred, zero_division=0))


def train_and_save(df: pd.DataFrame, business_type: str, version: str) -> None:
    pipeline = build_pipeline().fit(df["description"], df["category"])

    OUTPUT_DIR.mkdir(exist_ok=True)
    pipeline_path = OUTPUT_DIR / f"pipeline_{business_type}.joblib"
    joblib.dump(pipeline, pipeline_path)
    meta = {
        "version": version,
        "business_type": business_type,
        "trained_at": datetime.now(timezone.utc).isoformat(),
        "threshold": DEFAULT_THRESHOLD,
        "categories": sorted(df["category"].unique().tolist()),
        "training_examples": len(df),
    }
    (OUTPUT_DIR / f"meta_{business_type}.json").write_text(json.dumps(meta, indent=2))
    logger.info(
        "Saved %s (%.1f KB)", pipeline_path.name, pipeline_path.stat().st_size / 1024
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[1])
    parser.add_argument("--business-type", choices=BUSINESS_TYPES)
    parser.add_argument("--no-save", action="store_true", help="Report only")
    parser.add_argument(
        "--version",
        default=f"v{datetime.now(timezone.utc).strftime('%Y%m%d')}",
        help="Version string written to meta.json",
    )
    args = parser.parse_args()

    for bt in [args.business_type] if args.business_type else BUSINESS_TYPES:
        print(f"\n========== {bt} ==========")
        df = load_training_data(bt)
        logger.info(
            "%d examples across %d categories:\n%s",
            len(df),
            df["category"].nunique(),
            df["category"].value_counts().to_string(),
        )
        evaluate(df)
        if not args.no_save:
            train_and_save(df, bt, args.version)


if __name__ == "__main__":
    main()
