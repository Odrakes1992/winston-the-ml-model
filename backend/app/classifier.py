import json
import logging
from pathlib import Path

import joblib
import numpy as np

from app.schemas import Alternative, PredictionResult, TransactionInput

logger = logging.getLogger(__name__)

CONFIDENCE_THRESHOLD = 0.6
OUTPUT_DIR = Path("output")


class TransactionClassifier:
    """
    Wraps the trained sklearn pipeline produced by scripts/train.py.
    Loaded once at startup; predict() is a fast in-memory operation.
    """

    def __init__(self, business_type: str = "self_employment"):
        self.business_type = business_type
        self.version: str = "unknown"
        self.threshold: float = CONFIDENCE_THRESHOLD
        self.categories: list[str] = []
        self._load()

    def _load(self) -> None:
        pipeline_path = OUTPUT_DIR / f"pipeline_{self.business_type}.joblib"
        meta_path = OUTPUT_DIR / f"meta_{self.business_type}.json"

        if not pipeline_path.exists():
            raise FileNotFoundError(
                f"{pipeline_path} not found. "
                f"Run: python scripts/train.py --business-type {self.business_type}"
            )

        self.pipeline = joblib.load(pipeline_path)

        if meta_path.exists():
            with open(meta_path) as f:
                meta = json.load(f)
            self.version = meta.get("version", "unknown")
            self.threshold = meta.get("threshold", CONFIDENCE_THRESHOLD)
            self.categories = meta.get("categories", [])

        logger.info(
            "Loaded pipeline_%s.joblib version=%s",
            self.business_type, self.version,
        )

    def reload(self) -> None:
        """Hot-reload the pipeline without restarting the service."""
        self._load()

    def predict(self, transaction: TransactionInput) -> PredictionResult:
        description = transaction.description.upper().strip()

        probabilities = self.pipeline.predict_proba([description])[0]
        classes = self.pipeline.classes_
        top_indices = np.argsort(probabilities)[::-1]

        top_category = classes[top_indices[0]]
        top_confidence = float(probabilities[top_indices[0]])

        alternatives = [
            Alternative(
                category=classes[i],
                confidence=round(float(probabilities[i]), 3),
            )
            for i in top_indices[1:4]
        ]

        return PredictionResult(
            id=transaction.id,
            description=transaction.description,
            category=(
                top_category
                if top_confidence >= self.threshold
                else "notCategorised"
            ),
            confidence=round(top_confidence, 3),
            alternatives=alternatives,
            source="ml",
        )


_classifiers: dict[str, TransactionClassifier] = {}


def get_classifier(business_type: str = "self_employment") -> TransactionClassifier:
    if business_type not in _classifiers:
        _classifiers[business_type] = TransactionClassifier(business_type)
    return _classifiers[business_type]


def reload_classifier(business_type: str = "self_employment") -> None:
    if business_type in _classifiers:
        _classifiers[business_type].reload()
    else:
        _classifiers[business_type] = TransactionClassifier(business_type)