# winston-ml

Transaction categorisation model for Otis. Assigns HMRC MTD categories to bank transaction descriptions for self-employment and UK property.

This repo is **never deployed**. You label data and train here, on your machine. Only the trained model files leave this repo.

```text
backend/data/*.csv  -->  scripts/train.py  -->  backend/output/pipeline_*.joblib + meta_*.json
     ^                                                   |
     |                                                   v
 annotation UI (frontend/) <--- FastAPI (backend/app/) loads the model and suggests labels
```

Getting the model into the Otis app is the next phase. The plan is to export the model to JSON and run inference in TypeScript, so nothing needs hosting.

---

## Repo structure

```text
backend/
  app/
    categories.py   The category list (= MTD form field names) and label aliases
    classifier.py   Loads a trained pipeline and scores transactions
    data.py         All CSV reading/writing + training data loader
    main.py         FastAPI endpoints
    schemas.py      Request/response models
  data/
    seed_labels_self_employment.csv   Hand-written examples (description,category)
    seed_labels_uk_property.csv       Hand-written examples (description,category)
    user_corrections.csv              Labels saved from the annotation UI
    pending_review.csv                Queue of transactions waiting to be labelled
  output/           Trained model files (committed)
  scripts/
    train.py        Validates data, prints a CV report, trains, saves to output/
frontend/           Annotation UI (Vite + React)
```

---

## Setup

Everything runs from `backend/` through `make` (run `make help` to list the commands):

```bash
cd backend
make install   # creates .venv, installs Python + frontend deps
```

| Command        | What it does                                                         |
| -------------- | -------------------------------------------------------------------- |
| `make serve`   | Start the API on `localhost:8000` (docs at `/docs`)                   |
| `make ui`      | Start the annotation UI (in a second terminal)                       |
| `make train`   | Check labels, print CV report, train and save both models            |
| `make report`  | Same checks and report, but saves nothing                            |
| `make import FILE=…` | Import a JSON dump from the MTD app (see below)                |
| `make reload`  | Load newly trained models into a running API                         |
| `make lint`    | Lint with ruff (`make format` to auto-format)                        |

Add `BT=uk_property` or `BT=self_employment` to `train`/`report` to run one business type.

---

## Categories

`backend/app/categories.py` is the source of truth. Every label **must** match the field name in the MTD quarterly form, because the model's output goes straight into that form. `frontend/src/lib/categories.ts` holds the display names and must use the same keys.

**Aliases.** Old or alternative label names are accepted and converted automatically, both in training CSVs and in the API. For UK property:

| You can write               | Stored / predicted as      |
| --------------------------- | -------------------------- |
| `rentalIncome`              | `periodAmount`             |
| `residentialFinancialCosts` | `residentialFinancialCost` |
| `otherExpenses`             | `other`                    |

To add another, add it to `LABEL_ALIASES`.

**Income vs expense.** Each category is either income or expense. At prediction time the amount's sign filters the options: a positive amount can only get an income category, and zero or negative can only get an expense category. `notCategorised` is allowed either way.

**`notCategorised`** is a valid training label for personal or unidentifiable transactions. It is also what the classifier returns when its confidence is below the threshold (0.6, stored in `meta_*.json`).

Self-employment categories: `turnover`, `other` (income), `costOfGoods`, `paymentsToSubcontractors`, `wagesAndStaffCosts`, `carVanTravelExpenses`, `premisesRunningCosts`, `maintenanceCosts`, `adminCosts`, `businessEntertainmentCosts`, `advertisingCosts`, `interestOnBankOtherLoans`, `financeCharges`, `irrecoverableDebts`, `professionalFees`, `depreciation`, `otherExpenses`, `taxTakenOffTradingIncome`.

UK property categories: `periodAmount`, `premiumsOfLeaseGrant`, `reversePremiums`, `otherIncome`, `taxDeducted`, `rentARoomIncome` (income), `premisesRunningCosts`, `repairsAndMaintenance`, `financialCosts`, `professionalFees`, `costOfServices`, `travelCosts`, `residentialFinancialCost`, `residentialFinancialCostsCarriedForward`, `rentARoomExpenses`, `other`.

---

## Workflow

### 1. Add training data

Either add rows to a seed file:

```csv
description,category
SCREWFIX BRISTOL 0042,costOfGoods
STRIPE PAYOUT MAY,turnover
```

or label transactions in the annotation UI (step 3), which appends to `user_corrections.csv`.

Seed descriptions should look like real bank feed text. Aim for at least 30 examples per category.

### 2. Train

```bash
cd backend
make train                  # both business types
make train BT=uk_property   # just one
make report                 # report only, does not overwrite output/
```

For each business type this:

- loads the seed labels **and** `user_corrections.csv`
- fails if any label isn't in `categories.py`
- **warns about conflicting labels**, where the same description has different categories. Fix these in the CSV, because they confuse the model.
- prints a cross-validation report
- writes `output/pipeline_{bt}.joblib` and `output/meta_{bt}.json`

Reading the report: F1 below 0.70 on a category means it needs more examples. Above 0.85 overall is good. Low scores with small data are expected.

### 3. Label with the annotation UI

```bash
make serve   # terminal 1
make ui      # terminal 2
```

Load transactions into the queue with the **Upload CSV** button in the UI header. The CSV needs a header row with `description` and `amount` columns. `id` and `business_type` are optional: missing ids are generated, and a missing `business_type` uses the one selected in the UI. Amounts like `£1,250.00` and `(45.50)` are understood.

You can also add rows directly to `data/pending_review.csv`, or use the API:

```bash
curl -X POST http://localhost:8000/transactions/pending/batch \
  -H "Content-Type: application/json" \
  -d '[{"id": "TXN001", "description": "SCREWFIX BRISTOL", "amount": -43.2, "business_type": "self_employment"}]'
```

The UI shows each queued transaction with the model's suggestion. Picking a category appends it to `user_corrections.csv`. A queued transaction counts as reviewed once a correction exists with the same business type, id **and** description, so reusing ids across batches is fine.

After labelling, run `make train` and then `make reload` to load the new model without restarting.

API docs: `http://localhost:8000/docs`.

### 4. Import real submissions from the MTD app

Export the categorised submissions from the database as JSON, put the file in `backend/data/imports/` (gitignored, because raw dumps can contain user hashes and references), then:

```bash
make import FILE=data/imports/dump.json DRY=1   # preview, writes nothing
make import FILE=data/imports/dump.json
```

The expected shape:

```json
[{ "submissionId": "…", "formId": "self-employment-2027", "entries": [
  { "id": 1, "description": "British Gas", "amount": -59.99, "suggestion": "premisesRunningCosts",
    "finalCategory": "premisesRunningCosts", "confidence": 1, "wasOverridden": false } ] }]
```

The business type comes from `formId` (`self-employment-*`, `uk-property-*`). Foreign property is skipped for now. Rows are split by whether a person actually chose the category:

| Row                                                                 | Goes to                                |
| ------------------------------------------------------------------- | -------------------------------------- |
| Overridden, or confidence ≤ 0.7 (the app didn't auto-apply it)      | `user_corrections.csv`                 |
| Auto-applied by the rules engine (confidence > 0.7, not overridden) | Review queue: confirm in the UI        |

Auto-applied rows go through the queue because the user may never have checked them. Training on them directly would teach the model to copy the rules engine, mistakes included. Add `TRUST=1` to send everything straight to corrections.

Importing the same file twice adds nothing. Everything is validated before anything is written, so on an error nothing changes.

---

## Retraining cadence

Retrain quarterly, before each MTD deadline:

1. Export from the MTD app and `make import FILE=…`
2. Confirm the queued rows in the UI (`make serve` + `make ui`)
3. `make train`, resolve any conflict warnings, and check the report
4. Commit `data/` and `output/`

---

## Privacy

- Train on descriptions and categories only: no account numbers, sort codes or names
- `user_corrections.csv` is committed. It must only contain scrubbed descriptions that can't be tied to a person.

---

## Later

- **Import screen** in the annotation UI: upload a CSV, auto-approve confident predictions and queue the rest. Worth building once confidence is reliably ≥ 0.85.
