"""
Local annotation + inference service. Not deployed: run it with
`uvicorn app.main:app --reload --port 8000` and point the annotation UI at it.
"""

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Response
from fastapi.middleware.cors import CORSMiddleware

from app import data
from app.categories import BUSINESS_TYPES, normalise_label, valid_labels
from app.classifier import get_classifier, reload_classifier
from app.schemas import (
    BatchPredictRequest,
    BatchPredictResponse,
    BusinessType,
    CategoriseRequest,
    HealthResponse,
    PredictionResult,
    TransactionInput,
)

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s %(name)s - %(message)s",
)
logger = logging.getLogger(__name__)


def _loaded_classifiers() -> dict:
    loaded = {}
    for bt in BUSINESS_TYPES:
        try:
            loaded[bt] = get_classifier(bt)
        except FileNotFoundError as e:
            logger.warning(str(e))
    return loaded


@asynccontextmanager
async def lifespan(app: FastAPI):
    _loaded_classifiers()
    yield


app = FastAPI(
    title="Winston Transaction Classifier",
    description="Categorises bank transaction descriptions into HMRC MTD categories.",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


# ============ Meta ============


@app.get("/health", response_model=HealthResponse, tags=["Meta"])
def health():
    loaded = _loaded_classifiers()
    return HealthResponse(
        status="ok" if loaded else "degraded -- no models loaded",
        models_loaded=list(loaded),
        classifier_version=next(iter(loaded.values())).version if loaded else "none",
    )


@app.post("/reload", tags=["Meta"])
def reload_models():
    """Pick up newly trained files in output/ without restarting."""
    reloaded, errors = [], []
    for bt in BUSINESS_TYPES:
        try:
            reload_classifier(bt)
            reloaded.append(bt)
        except FileNotFoundError as e:
            errors.append(str(e))
    return {"reloaded": reloaded, "errors": errors}


# ============ Categorisation ============


@app.post("/categorise", response_model=BatchPredictResponse, tags=["Categorisation"])
def categorise(request: BatchPredictRequest):
    if not request.transactions:
        raise HTTPException(status_code=400, detail="No transactions provided")

    results, version = [], "unknown"
    for txn in request.transactions:
        try:
            clf = get_classifier(txn.business_type)
        except FileNotFoundError as e:
            raise HTTPException(status_code=503, detail=str(e))
        version = clf.version
        results.append(clf.predict(txn))

    return BatchPredictResponse(results=results, classifier_version=version)


@app.post("/predict", response_model=PredictionResult, tags=["Categorisation"])
def predict(txn: TransactionInput):
    """
    Single suggestion for the annotation UI.
    204 when no model is trained yet, so the UI can quietly skip suggestions.
    """
    try:
        clf = get_classifier(txn.business_type)
    except FileNotFoundError:
        return Response(status_code=204)
    return clf.predict(txn)


# ============ Annotation queue ============


@app.get("/transactions/pending", tags=["Annotation"])
def get_pending_transactions(business_type: BusinessType, limit: int = 50):
    return data.get_pending(business_type, limit)


@app.post("/transactions/pending/batch", tags=["Annotation"])
def add_pending_transactions(transactions: list[TransactionInput]):
    data.add_pending([t.model_dump() for t in transactions])
    return {"status": "success", "added": len(transactions)}


@app.post("/transactions/{transaction_id}/categorise", tags=["Annotation"])
def categorise_transaction(transaction_id: str, request: CategoriseRequest):
    """Save a label to user_corrections.csv (which also marks it reviewed)."""
    category = normalise_label(request.business_type, request.category)
    if category not in valid_labels(request.business_type):
        raise HTTPException(
            status_code=400,
            detail=f"Unknown category {request.category!r} for {request.business_type}",
        )

    data.save_correction(
        transaction_id=transaction_id,
        description=request.description,
        category=category,
        amount=request.amount,
        business_type=request.business_type,
    )
    return {"status": "success", "transaction_id": transaction_id, "category": category}
