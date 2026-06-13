import csv
from datetime import datetime
from pathlib import Path
from typing import Optional

from pydantic import BaseModel

# ============ Models ============


class CategoriseRequest(BaseModel):
    transaction_id: str
    description: str
    category: str
    amount: Optional[float] = None
    business_type: str  # self_employment or uk_property


class CategoriseResponse(BaseModel):
    status: str
    transaction_id: str
    category: str
    saved_to_corrections: bool
    reviewed_marked: bool


# ============ Constants ============

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = BASE_DIR / "data"

PENDING_REVIEW_PATH = DATA_DIR / "pending_review.csv"
CORRECTIONS_PATH = DATA_DIR / "user_corrections.csv"

DATA_DIR.mkdir(exist_ok=True)


# ============ Helper Functions ============


def append_to_corrections(
    transaction_id: str,
    description: str,
    category: str,
    amount: Optional[float],
    business_type: str,
) -> bool:
    """Append categorised transaction to user_corrections.csv for retraining."""
    try:
        file_exists = CORRECTIONS_PATH.exists()
        print(
            f"Appending to corrections file: {CORRECTIONS_PATH}, file exists: {file_exists}"
        )

        with open(CORRECTIONS_PATH, "a", newline="", encoding="utf-8") as f:
            writer = csv.writer(f)

            # Write header if file is new
            if not file_exists:
                writer.writerow(
                    [
                        "id",
                        "description",
                        "category",
                        "amount",
                        "business_type",
                        "timestamp",
                    ]
                )

            # Write the correction
            writer.writerow(
                [
                    transaction_id,
                    description,
                    category,
                    amount or "",
                    business_type,
                    datetime.now().isoformat(),
                ]
            )

        return True
    except Exception as e:
        print(f"Error writing to corrections: {e}")
        return False


def mark_as_reviewed(transaction_id: str, category: str) -> bool:
    """Mark a transaction as reviewed in pending_review.csv."""
    if not PENDING_REVIEW_PATH.exists():
        return False

    try:
        # Read all rows
        rows = []
        found = False

        with open(PENDING_REVIEW_PATH, "r", newline="", encoding="utf-8") as f:
            reader = csv.DictReader(f)
            fieldnames = reader.fieldnames

            # Add reviewed column if not present
            if "reviewed" not in (fieldnames or []):
                if fieldnames:
                    fieldnames = list(fieldnames) + [
                        "reviewed",
                        "reviewed_at",
                        "assigned_category",
                    ]
            else:
                fieldnames = (
                    list(fieldnames)
                    if fieldnames
                    else ["id", "description", "amount", "business_type"]
                )
                if "reviewed" not in fieldnames:
                    fieldnames.append("reviewed")
                if "reviewed_at" not in fieldnames:
                    fieldnames.append("reviewed_at")
                if "assigned_category" not in fieldnames:
                    fieldnames.append("assigned_category")

            for row in reader:
                if row.get("id") == transaction_id:
                    row["reviewed"] = "true"
                    row["reviewed_at"] = datetime.now().isoformat()
                    row["assigned_category"] = category  # Now using passed parameter
                    found = True
                rows.append(row)

        if not found:
            return False

        # Write back rows (rest of function remains the same)
        with open(PENDING_REVIEW_PATH, "w", newline="", encoding="utf-8") as f:
            writer = csv.DictWriter(f, fieldnames=fieldnames)
            writer.writeheader()
            writer.writerows(rows)

        return True

    except Exception as e:
        print(f"Error marking as reviewed: {e}")
        return False
