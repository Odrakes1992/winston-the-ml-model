import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware

from app.classifier import get_classifier, reload_classifier
from app.schemas import (
    BatchPredictRequest,
    BatchPredictResponse,
    HealthResponse,
)

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s %(name)s - %(message)s",
)
logger = logging.getLogger(__name__)

BUSINESS_TYPES = ["self_employment", "uk_property"]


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