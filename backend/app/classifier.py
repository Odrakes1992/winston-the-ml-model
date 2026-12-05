import json
import logging

import joblib
import numpy as np

from app.categories import NOT_CATEGORISED, income_labels
from app.data import OUTPUT_DIR
from app.schemas import Alternative, PredictionResult, TransactionInput

logger = logging.getLogger(__name__)

DEFAULT_THRESHOLD = 0.6


class TransactionClassifier:
    """
    Wraps the trained sklearn pipeline produced by scripts/train.py.
    Loaded once at startup; predict() is a fast in-memory operation.
    """

    def __init__(self, business_type: str):
        pipeline_path = OUTPUT_DIR / f"pipeline_{business_type}.joblib"
        meta_path = OUTPUT_DIR / f"meta_{business_type}.json"

        if not pipeline_path.exists():
            raise FileNotFoundError(
                f"{pipeline_path.name} not found. "
                f"Run: python scripts/train.py --business-type {business_type}"
            )

        self.pipeline = joblib.load(pipeline_path)
        meta = json.loads(meta_path.read_text()) if meta_path.exists() else {}
        self.version: str = meta.get("version", "unknown")
        self.threshold: float = meta.get("threshold", DEFAULT_THRESHOLD)

        # Which model outputs are allowed for money in vs money out.
        # notCategorised is allowed in both directions.
        classes = self.pipeline.classes_
        income = income_labels(business_type)
        self._income_mask = np.array([c in income for c in classes])
        self._expense_mask = np.array([c not in income for c in classes])
        self._expense_mask |= classes == NOT_CATEGORISED
        self._income_mask |= classes == NOT_CATEGORISED

        logger.info("Loaded %s version=%s", pipeline_path.name, self.version)

    def predict(self, transaction: TransactionInput) -> PredictionResult:
        description = transaction.description.upper().strip()
        classes = self.pipeline.classes_
        probabilities = self.pipeline.predict_proba([description])[0]

        # The sign of the amount decides income vs expense (0 counts as
        # expense, matching the MTD upload). No amount = no filtering.
        if transaction.amount is not None:
            mask = self._income_mask if transaction.amount > 0 else self._expense_mask
            probabilities = np.where(mask, probabilities, 0.0)
            total = probabilities.sum()
            if total > 0:
                probabilities = probabilities / total

        ranked = np.argsort(probabilities)[::-1]
        top_category = classes[ranked[0]]
        top_confidence = float(probabilities[ranked[0]])

        return PredictionResult(
            id=transaction.id,
            description=transaction.description,
            category=(
                top_category if top_confidence >= self.threshold else NOT_CATEGORISED
            ),
            confidence=round(top_confidence, 3),
            alternatives=[
                Alternative(
                    category=classes[i], confidence=round(float(probabilities[i]), 3)
                )
                for i in ranked[1:4]
                if probabilities[i] > 0
            ],
        )


_classifiers: dict[str, TransactionClassifier] = {}


def get_classifier(business_type: str) -> TransactionClassifier:
    if business_type not in _classifiers:
        _classifiers[business_type] = TransactionClassifier(business_type)
    return _classifiers[business_type]


def reload_classifier(business_type: str) -> None:
    _classifiers.pop(business_type, None)
    get_classifier(business_type)
