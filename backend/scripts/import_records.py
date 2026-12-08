"""
Import categorised transactions exported from the MTD app.

Expects JSON shaped like:
    [{"submissionId": "...", "formId": "self-employment-2027", "entries": [
        {"id": 1, "description": "...", "amount": -45.99, "suggestion": "...",
         "finalCategory": "...", "confidence": 1, "wasOverridden": false}, ...]}]

Rows are split by whether a person actually chose the category:
  - overridden, or confidence <= 0.7 (not auto-applied)  -> user_corrections.csv
  - auto-applied by the rules engine (confidence > 0.7)  -> review queue
With --trust everything goes straight to user_corrections.csv.

Everything is validated before anything is written, and re-importing the same
file adds nothing (rows are keyed on business_type + id + description).

Usage (from backend/):
    python scripts/import_records.py data/imports/dump.json [--trust] [--dry-run]
"""

import argparse
import json
import sys
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))  # import app.*

from app import data  # noqa: E402
from app.categories import normalise_label, valid_labels  # noqa: E402

AUTO_APPLY_THRESHOLD = 0.7  # the MTD app auto-applies suggestions above this

FORM_PREFIXES = {
    "self-employment": "self_employment",
    "uk-property": "uk_property",
    "foreign-property": None,  # no model yet
}


def business_type_for(form_id: str, fallback: str | None) -> str | None:
    for prefix, bt in FORM_PREFIXES.items():
        if form_id.startswith(prefix):
            return bt
    if fallback:
        return fallback
    raise ValueError(f"Unknown formId {form_id!r}: pass --business-type to use for it")


def load_submissions(path: Path) -> list[dict]:
    try:
        content = json.loads(path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as e:
        raise ValueError(f"{path.name} is not valid JSON: {e}") from e

    submissions = content if isinstance(content, list) else [content]
    for i, s in enumerate(submissions):
        if not isinstance(s, dict) or not isinstance(s.get("entries"), list):
            raise ValueError(f"Submission {i} has no 'entries' list")
        if "formId" not in s:
            raise ValueError(f"Submission {i} has no 'formId'")
    return submissions


def split_rows(submissions: list[dict], fallback_bt: str | None, trust: bool):
    corrections, queue = [], []
    skipped = Counter()
    overridden = total = 0

    for s in submissions:
        bt = business_type_for(s["formId"], fallback_bt)
        if bt is None:
            form = s["formId"].rsplit("-", 1)[0]
            skipped[f"no model for {form}"] += len(s["entries"])
            continue

        for e in s["entries"]:
            description = str(e.get("description") or "").strip()
            label = e.get("finalCategory")
            if not description or not label:
                skipped["missing description or finalCategory"] += 1
                continue
            category = normalise_label(bt, label)
            if category not in valid_labels(bt):
                skipped[f"unknown label {label!r}"] += 1
                continue

            total += 1
            overridden += bool(e.get("wasOverridden"))
            amount = e.get("amount")
            row = {
                "id": f"{str(s.get('submissionId', 'sub'))[:8]}-{e.get('id')}",
                "description": description,
                "amount": round(float(amount), 2) if amount is not None else "",
                "business_type": bt,
            }

            human_chosen = (
                e.get("wasOverridden")
                or float(e.get("confidence", 0)) <= AUTO_APPLY_THRESHOLD
            )
            if trust or human_chosen:
                corrections.append({**row, "category": category})
            else:
                queue.append(row)

    return corrections, queue, skipped, overridden, total


def main():
    parser = argparse.ArgumentParser(description="Import an MTD JSON dump")
    parser.add_argument("file", type=Path)
    parser.add_argument(
        "--business-type",
        choices=[bt for bt in FORM_PREFIXES.values() if bt],
        help="Use for submissions whose formId isn't recognised",
    )
    parser.add_argument(
        "--trust", action="store_true", help="Send every row to corrections"
    )
    parser.add_argument(
        "--dry-run", action="store_true", help="Show the summary, write nothing"
    )
    args = parser.parse_args()

    try:
        submissions = load_submissions(args.file)
        corrections, queue, skipped, overridden, total = split_rows(
            submissions, args.business_type, args.trust
        )
    except (OSError, ValueError) as e:
        print(f"Error: {e}", file=sys.stderr)
        sys.exit(1)

    entries = sum(len(s["entries"]) for s in submissions)
    print(f"Read {entries} entries from {len(submissions)} submissions")

    if args.dry_run:
        added_c, added_q = len(corrections), len(queue)
    else:
        added_c = data.save_corrections(corrections)
        added_q = data.add_pending(queue)

    already = (len(corrections) - added_c) + (len(queue) - added_q)
    label = "all rows (--trust)" if args.trust else "human-chosen"
    print(f"  -> corrections ({label}): {added_c}")
    print(f"  -> review queue (auto-applied):  {added_q}")
    for reason, n in skipped.items():
        print(f"  skipped: {n} ({reason})")
    if already:
        print(f"  skipped: {already} (already imported)")
    if total:
        pct = 100 * overridden / total
        print(f"Rules engine overridden on {overridden} of {total} rows ({pct:.1f}%)")
    if args.dry_run:
        print("Dry run: nothing written")
    elif added_q:
        print("Next: label the queue (make serve + make ui), then make train")
    else:
        print("Next: make report && make train")


if __name__ == "__main__":
    main()
