import csv
import logging
from contextlib import asynccontextmanager
from datetime import datetime
from typing import Optional

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from app.classifier import get_classifier, reload_classifier
from app.helpers import PENDING_REVIEW_PATH, append_to_corrections, mark_as_reviewed
from app.schemas import (
    BatchPredictRequest,
    BatchPredictResponse,
    HealthResponse,
    TransactionInput,
)

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s %(name)s - %(message)s",
)
logger = logging.getLogger(__name__)

BUSINESS_TYPES = ["self_employment", "uk_property"]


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


@asynccontextmanager
async def lifespan(app: FastAPI):
    logger.info("Loading classifiers...")
    for bt in BUSINESS_TYPES:
        try:
            get_classifier(bt)
        except FileNotFoundError as e:
            logger.warning(str(e))
    yield
    logger.info("Shutting down")


app = FastAPI(
    title="Otis Transaction Classifier",
    description=(
        "Categorises bank transaction descriptions into HMRC categories "
        "for self-employment and UK property tax returns."
    ),
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health", response_model=HealthResponse, tags=["Meta"])
def health():
    loaded = []
    version = "none"
    for bt in BUSINESS_TYPES:
        try:
            clf = get_classifier(bt)
            loaded.append(bt)
            version = clf.version
        except FileNotFoundError:
            pass

    return HealthResponse(
        status="ok" if loaded else "degraded -- no models loaded",
        models_loaded=loaded,
        classifier_version=version,
    )


####
####// ============ TODO: Import Screen ============
####// When the model has 200+ labelled examples per category and confidence scores
# // are reliable, add an import view (AppView = "import" | "annotate") that lets
# // the user upload a CSV of raw transactions before the annotation queue loads.
# //
# // Flow:
# //   1. Parse CSV client-side with papaparse (columns: id, description, amount)
# //   2. Preview table with column mapping confirmation
# //   3a. "Run model + queue low confidence" → POST /categorise?save_approved=true&auto_approve_threshold=0.85
# //       Auto-approves confident predictions, sends uncertain ones to pending queue
# //   3b. "Queue all for review" → POST /transactions/pending/batch
# //       Skips the model entirely, useful for early-stage manual labelling
# //   4. Show summary: "142 auto-approved, 58 sent to review" → "Start reviewing" button
# //
# // Not worth building until the model is producing confidence ≥0.85 reliably.
# // Check evaluate.py F1 scores before enabling auto-approve in production.


@app.post("/categorise", response_model=BatchPredictResponse, tags=["Categorisation"])
def categorise(request: BatchPredictRequest):
    if not request.transactions:
        raise HTTPException(status_code=400, detail="No transactions provided")

    results = []
    version = "unknown"

    for txn in request.transactions:
        try:
            clf = get_classifier(txn.business_type)
            version = clf.version
        except FileNotFoundError:
            raise HTTPException(
                status_code=503,
                detail=f"No model loaded for business_type: {txn.business_type}. Run train.py first.",
            )
        results.append(clf.predict(txn))

    return BatchPredictResponse(results=results, classifier_version=version)


@app.post("/reload", tags=["Meta"])
def reload_models():
    """
    Hot-reload rules files without restarting the service.
    Call this after copying a newly trained rules file into output/.
    """
    reloaded = []
    errors = []

    for bt in BUSINESS_TYPES:
        try:
            reload_classifier(bt)
            reloaded.append(bt)
        except FileNotFoundError as e:
            errors.append(str(e))

    return {
        "reloaded": reloaded,
        "errors": errors,
    }


@app.get("/transactions/pending")
async def get_pending_transactions(business_type: str, limit: int = 50):
    """Fetch uncategorised transactions from pending_review.csv."""
    if business_type not in ["self_employment", "uk_property"]:
        raise HTTPException(status_code=400, detail="Invalid business_type")

    if not PENDING_REVIEW_PATH.exists():
        logger.warning(f"Pending review file not found: {PENDING_REVIEW_PATH}")
        return []  # No pending transactions

    logger.info(
        f"Fetching pending transactions for business_type: {business_type}, limit: {limit}"
    )
    transactions = []

    logger.info(f"Pending review file path: {PENDING_REVIEW_PATH}")

    with open(PENDING_REVIEW_PATH, "r", newline="", encoding="utf-8") as f:
        reader = csv.DictReader(f)
        for row in reader:
            # Skip if reviewed or wrong business type
            if row.get("reviewed") == "true":
                continue
            if row.get("business_type") != business_type:
                continue

            transactions.append(
                {
                    "id": row.get("id"),
                    "description": row.get("description"),
                    "amount": float(row.get("amount", 0))
                    if row.get("amount")
                    else None,
                    "business_type": row.get("business_type"),
                }
            )

            if len(transactions) >= limit:
                break

        logger.info(
            f"Fetched {len(transactions)} pending transactions for {business_type}"
        )

    return transactions


@app.post("/transactions/pending/batch")
async def add_pending_transactions(transactions: list[dict]):
    """Add multiple transactions to pending_review.csv for manual categorisation."""
    file_exists = PENDING_REVIEW_PATH.exists()

    with open(PENDING_REVIEW_PATH, "a", newline="", encoding="utf-8") as f:
        writer = csv.writer(f)

        if not file_exists:
            writer.writerow(
                [
                    "id",
                    "description",
                    "amount",
                    "business_type",
                    "reviewed",
                    "created_at",
                ]
            )

        for tx in transactions:
            writer.writerow(
                [
                    tx.get("id"),
                    tx.get("description"),
                    tx.get("amount", ""),
                    tx.get("business_type"),
                    "false",
                    datetime.now().isoformat(),
                ]
            )

    return {"status": "success", "added": len(transactions)}


@app.post(
    "/transactions/{transaction_id}/categorise", response_model=CategoriseResponse
)
async def categorise_transaction(transaction_id: str, request: CategoriseRequest):
    """
    Save user categorisation and mark transaction as reviewed.
    Appends to user_corrections.csv for future retraining.
    """
    # Validate business_type
    if request.business_type not in ["self_employment", "uk_property"]:
        raise HTTPException(
            status_code=400,
            detail="Invalid business_type. Must be 'self_employment' or 'uk_property'",
        )

    # Save to corrections file
    corrections_saved = append_to_corrections(
        transaction_id=transaction_id,
        description=request.description,
        category=request.category,
        amount=request.amount,
        business_type=request.business_type,
    )

    if not corrections_saved:
        raise HTTPException(
            status_code=500, detail="Failed to save categorisation to corrections file"
        )

    # Mark as reviewed in pending_review.csv
    reviewed_marked = mark_as_reviewed(transaction_id, request.category)

    # Note: reviewed_marked can be False if transaction not found in pending_review
    # This is not an error - the transaction might have come from elsewhere

    return CategoriseResponse(
        status="success",
        transaction_id=transaction_id,
        category=request.category,
        saved_to_corrections=True,
        reviewed_marked=reviewed_marked,
    )


class PredictRequest(BaseModel):
    id: str
    description: str
    amount: Optional[float] = None
    business_type: str = "self_employment"


class MLSuggestion(BaseModel):
    category: str
    confidence: float
    alternatives: list[dict]
    source: str

    model_config = {"protected_namespaces": ()}


@app.post("/predict", response_model=MLSuggestion, tags=["Categorisation"])
def predict(request: PredictRequest):
    """
    Single-transaction prediction endpoint for the annotation UI.
    Returns a suggestion the frontend can pre-highlight.
    Returns 204 if no model is loaded rather than erroring,
    so the frontend can silently degrade.
    """
    try:
        clf = get_classifier(request.business_type)
    except FileNotFoundError:
        # No model loaded yet -- frontend handles this silently
        from fastapi.responses import Response

        return Response(status_code=204)

    txn = TransactionInput(
        id=request.id,
        description=request.description,
        amount=request.amount,
        business_type=request.business_type,
    )
    result = clf.predict(txn)

    return MLSuggestion(
        category=result.category,
        confidence=result.confidence,
        alternatives=[a.model_dump() for a in result.alternatives],
        source=result.source,
    )
