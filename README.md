# winston-ml

Transaction categorisation model for Otis. Assigns HMRC categories to bank transaction descriptions for self-employment and UK property tax returns.

This repo is **never deployed**. It runs locally. The output files get copied into the main Otis Node backend and committed there.

---

## How it works

Training happens offline in this repo using scikit-learn. The trained pipeline is saved as a `.joblib` file alongside a small metadata JSON. These two files are the only things that cross into the Node repo.

```
winston-ml (this repo, never deployed)
  data/seed_labels.csv  -->  scripts/train.py  -->  output/pipeline.joblib
                                                     output/meta.json
                                                          |
                                                          v
                             otis-backend/src/categorisation/
                               pipeline_self_employment.joblib
                               meta_self_employment.json
                               matcher.ts   <-- calls the FastAPI service
```

The FastAPI service in `app/` loads the pipeline at startup and handles inference. It is the thing your Node backend calls over HTTP.

---

## Repo structure

```
otis-ml/
  app/
    __init__.py
    categories.py       HMRC category label definitions
    classifier.py       Loads pipeline and scores transactions
    main.py             FastAPI service
    schemas.py          Pydantic request / response types
  data/
    seed_labels_self_employment.csv   Manually labelled training examples
    seed_labels_uk_property.csv       Manually labelled training examples
    user_corrections.csv              Exported from Firestore before retraining (gitignored)
  scripts/
    train.py            Reads CSVs, trains model, writes output/
    evaluate.py         Cross-validation report -- run before deploying
  output/               Generated files -- gitignored, copy to Node repo manually
    pipeline_self_employment.joblib
    meta_self_employment.json
    pipeline_uk_property.joblib
    meta_uk_property.json
  requirements.txt
  README.md
```

---

## Setup

```bash
git clone https://github.com/your-org/otis-ml
cd otis-ml

python -m venv venv
source venv/bin/activate       # Windows: venv\Scripts\activate

pip install -r requirements.txt
```

---

## Workflow

### 1. Add training examples

Open `data/seed_labels_self_employment.csv` and add rows:

```csv
description,category
SCREWFIX BRISTOL 0042,costOfGoods
STRIPE PAYOUT MAY,turnover
EE MONTHLY BILL,phoneAndInternet
```

Descriptions should be uppercase, exactly as they appear in bank feeds. Aim for at least 30 examples per category before your first training run.

**Self-employment categories:**

| Category                | What it covers                                           |
| ----------------------- | -------------------------------------------------------- |
| `turnover`              | Income, sales, payouts from Stripe / PayPal / GoCardless |
| `costOfGoods`           | Materials, stock, supplies                               |
| `premisesRunningCosts`  | Rent, utilities, office costs                            |
| `repairsAndMaintenance` | Repairs to business premises or equipment                |
| `travelCosts`           | Rail, fuel, parking, flights                             |
| `advertising`           | Ads, marketing, design tools                             |
| `phoneAndInternet`      | Mobile, broadband, SaaS subscriptions                    |
| `staffCosts`            | Wages, payroll, pension contributions                    |
| `financialCosts`        | Bank charges, interest, payment processing fees          |
| `professionalFees`      | Accountant, legal, accounting software                   |
| `otherAllowable`        | Anything else HMRC allows as a deduction                 |
| `notCategorised`        | Personal transactions or cannot determine                |

**UK property categories:**

| Category                | What it covers                            |
| ----------------------- | ----------------------------------------- |
| `rentalIncome`          | Rent received from tenants                |
| `mortgageInterest`      | Mortgage interest payments                |
| `repairsAndMaintenance` | Repairs to rental property                |
| `insurance`             | Buildings and landlord insurance          |
| `managementFees`        | Letting agent fees                        |
| `otherAllowable`        | Ground rent, council tax, legal fees      |
| `notCategorised`        | Personal transactions or cannot determine |

### 2. Train the model

```bash
# Self-employment (default)
python scripts/train.py

# UK property
python scripts/train.py --business-type uk_property

# Include user corrections exported from Firestore
python scripts/train.py --include-corrections
```

This writes two files per business type into `output/`:

- `pipeline_{business_type}.joblib` -- the trained sklearn pipeline
- `meta_{business_type}.json` -- version, threshold, category list

### 3. Evaluate before deploying

```bash
python scripts/evaluate.py
python scripts/evaluate.py --business-type uk_property
```

Runs stratified cross-validation and prints a classification report. Check this before copying files across. Rough benchmarks:

- F1 below 0.70 on a category -- add more training examples for it
- F1 above 0.85 overall -- good to deploy
- Low scores with a small dataset are normal and expected; they improve as you add more examples

### 4. Copy output files into the Node repo

```bash
cp output/pipeline_self_employment.joblib  ../otis-backend/src/categorisation/
cp output/meta_self_employment.json        ../otis-backend/src/categorisation/
cp output/pipeline_uk_property.joblib      ../otis-backend/src/categorisation/
cp output/meta_uk_property.json            ../otis-backend/src/categorisation/
```

Commit and push. Render redeploys automatically.

---

## Retraining cadence

Retrain quarterly, before each self-assessment deadline:

1. Export user corrections from Firestore to `data/user_corrections.csv`
2. Run `python scripts/train.py --include-corrections` for each business type
3. Run `python scripts/evaluate.py` and check the report looks reasonable
4. Copy the output files into the Node repo
5. Commit and push

---

## Running the FastAPI service locally

The `app/` directory is the service your Node backend calls over HTTP. Run it locally to test end-to-end before deploying.

```bash
# Train first so output files exist
python scripts/train.py
python scripts/train.py --business-type uk_property

# Start the service
uvicorn app.main:app --reload --port 8000
```

Visit `http://localhost:8000/docs` for the interactive API explorer.

**Example request:**

```bash
curl -X POST http://localhost:8000/categorise \
  -H "Content-Type: application/json" \
  -d '{
    "transactions": [
      {
        "id": "txn_001",
        "description": "SCREWFIX BRISTOL 0042",
        "amount": -43.20,
        "business_type": "self_employment"
      },
      {
        "id": "txn_002",
        "description": "STRIPE PAYOUT MAY",
        "amount": 1250.00,
        "business_type": "self_employment"
      }
    ]
  }'
```

**Example response:**

```json
{
  "results": [
    {
      "id": "txn_001",
      "description": "SCREWFIX BRISTOL 0042",
      "category": "costOfGoods",
      "confidence": 0.82,
      "alternatives": [
        { "category": "premisesRunningCosts", "confidence": 0.11 },
        { "category": "repairsAndMaintenance", "confidence": 0.04 }
      ],
      "source": "ml"
    },
    {
      "id": "txn_002",
      "description": "STRIPE PAYOUT MAY",
      "category": "turnover",
      "confidence": 0.74,
      "alternatives": [{ "category": "financialCosts", "confidence": 0.12 }],
      "source": "ml"
    }
  ],
  "classifier_version": "v20260612"
}
```

**Confidence below 0.6** returns `notCategorised` -- the transaction is surfaced to the user for manual review rather than being auto-assigned.

**Hot-reload after copying new pipeline files** without restarting the service:

```bash
curl -X POST http://localhost:8000/reload
```

---

## Privacy

- Train on transaction descriptions and categories only -- no account numbers, sort codes, or full names
- `user_corrections.csv` is gitignored -- it contains real user data and must never be committed
- Seed label CSVs contain no PII and are safe to commit
