"""
All CSV reading/writing lives here.

  data/seed_labels_{business_type}.csv  hand-written examples: description,category
  data/user_corrections.csv             labels saved from the annotation UI
  data/pending_review.csv               queue of transactions waiting to be labelled

A pending transaction counts as reviewed once a correction exists for it, so
the queue file is append-only and never rewritten. Transactions are matched on
(business_type, id, description) because ids get reused between batches.
"""

import csv
import logging
from datetime import datetime
from pathlib import Path

import pandas as pd

from app.categories import normalise_label, valid_labels

logger = logging.getLogger(__name__)

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = BASE_DIR / "data"
OUTPUT_DIR = BASE_DIR / "output"

CORRECTIONS_PATH = DATA_DIR / "user_corrections.csv"
PENDING_REVIEW_PATH = DATA_DIR / "pending_review.csv"

CORRECTIONS_COLUMNS = [
    "id",
    "description",
    "category",
    "amount",
    "business_type",
    "timestamp",
]
PENDING_COLUMNS = ["id", "description", "amount", "business_type"]


def _append_rows(path: Path, columns: list[str], rows: list[dict]) -> None:
    is_new = not path.exists()
    with open(path, "a", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=columns, extrasaction="ignore")
        if is_new:
            writer.writeheader()
        writer.writerows(rows)


def _read_rows(path: Path) -> list[dict]:
    if not path.exists():
        return []
    with open(path, newline="", encoding="utf-8") as f:
        return list(csv.DictReader(f))


def _key(row: dict) -> tuple[str, str, str]:
    return (row["business_type"], str(row["id"]), row["description"])


def _append_new(path: Path, columns: list[str], rows: list[dict]) -> int:
    """Append rows whose (business_type, id, description) isn't already in
    the file. Returns how many were added."""
    seen = {_key(r) for r in _read_rows(path)}
    new = []
    for r in rows:
        if _key(r) not in seen:
            seen.add(_key(r))
            new.append(r)
    if new:
        _append_rows(path, columns, new)
    return len(new)


# ============ Annotation queue ============


def add_pending(transactions: list[dict]) -> int:
    """Add transactions to the queue, skipping ones already queued."""
    return _append_new(PENDING_REVIEW_PATH, PENDING_COLUMNS, transactions)


def get_pending(business_type: str, limit: int) -> list[dict]:
    reviewed = {
        (r["business_type"], r["id"], r["description"])
        for r in _read_rows(CORRECTIONS_PATH)
    }
    pending = []
    for row in _read_rows(PENDING_REVIEW_PATH):
        key = (row["business_type"], row["id"], row["description"])
        if row["business_type"] != business_type or key in reviewed:
            continue
        amount = row.get("amount")
        pending.append({**row, "amount": float(amount) if amount else None})
        if len(pending) >= limit:
            break
    return pending


def save_correction(
    transaction_id: str,
    description: str,
    category: str,
    amount: float | None,
    business_type: str,
) -> None:
    _append_rows(
        CORRECTIONS_PATH,
        CORRECTIONS_COLUMNS,
        [
            {
                "id": transaction_id,
                "description": description,
                "category": category,
                "amount": "" if amount is None else amount,
                "business_type": business_type,
                "timestamp": datetime.now().isoformat(),
            }
        ],
    )


def save_corrections(rows: list[dict]) -> int:
    """Add many labelled rows, skipping ones already saved."""
    now = datetime.now().isoformat()
    rows = [{**r, "timestamp": now} for r in rows]
    return _append_new(CORRECTIONS_PATH, CORRECTIONS_COLUMNS, rows)


# ============ Training data ============


def load_training_data(business_type: str) -> pd.DataFrame:
    """
    Seed labels + user corrections for one business type, with labels
    normalised to form field names. Raises if any label is unknown.
    """
    seed_path = DATA_DIR / f"seed_labels_{business_type}.csv"
    frames = [pd.read_csv(seed_path, usecols=["description", "category"])]

    if CORRECTIONS_PATH.exists():
        corrections = pd.read_csv(CORRECTIONS_PATH)
        missing = {"description", "category", "business_type"} - set(corrections)
        if missing:
            raise ValueError(
                f"{CORRECTIONS_PATH.name} is missing columns {missing}. "
                f"Expected header: {','.join(CORRECTIONS_COLUMNS)}"
            )
        corrections = corrections[corrections["business_type"] == business_type]
        frames.append(corrections[["description", "category"]])

    df = pd.concat(frames, ignore_index=True).dropna()
    df["description"] = df["description"].str.upper().str.strip()
    df["category"] = df["category"].map(lambda c: normalise_label(business_type, c))
    df = df[df["description"].str.len() > 0]

    unknown = set(df["category"]) - valid_labels(business_type)
    if unknown:
        raise ValueError(
            f"Unknown {business_type} labels: {sorted(unknown)}. "
            "Fix the CSV or add an alias in app/categories.py"
        )

    conflicts = df.groupby("description")["category"].unique()
    conflicts = conflicts[conflicts.map(len) > 1]
    for description, labels in conflicts.items():
        logger.warning("Conflicting labels for %r: %s", description, sorted(labels))

    return df
