from typing import Literal, Optional

from pydantic import BaseModel

# FastAPI rejects any other value with a 422, so endpoints don't need to check.
BusinessType = Literal["self_employment", "uk_property"]


class TransactionInput(BaseModel):
    id: str
    description: str
    amount: Optional[float] = None
    business_type: BusinessType = "self_employment"

    model_config = {
        "json_schema_extra": {
            "example": {
                "id": "txn_001",
                "description": "SCREWFIX BRISTOL 0042",
                "amount": -43.20,
                "business_type": "self_employment",
            }
        }
    }


class Alternative(BaseModel):
    category: str
    confidence: float


class PredictionResult(BaseModel):
    id: str
    description: str
    category: str
    confidence: float
    alternatives: list[Alternative]
    source: str = "ml"


class BatchPredictRequest(BaseModel):
    transactions: list[TransactionInput]


class BatchPredictResponse(BaseModel):
    results: list[PredictionResult]
    classifier_version: str

    model_config = {"protected_namespaces": ()}


class CategoriseRequest(BaseModel):
    description: str
    category: str
    amount: Optional[float] = None
    business_type: BusinessType


class HealthResponse(BaseModel):
    status: str
    models_loaded: list[str]
    classifier_version: str

    model_config = {"protected_namespaces": ()}
