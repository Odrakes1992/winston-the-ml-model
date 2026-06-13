from typing import Optional

from pydantic import BaseModel, Field


class TransactionInput(BaseModel):
    id: str
    description: str
    amount: Optional[float] = None
    business_type: str = "self_employment"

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
    source: str = Field(description="ml | fallback")


class BatchPredictRequest(BaseModel):
    transactions: list[TransactionInput]

    model_config = {
        "json_schema_extra": {
            "example": {
                "transactions": [
                    {
                        "id": "txn_001",
                        "description": "SCREWFIX BRISTOL 0042",
                        "amount": -43.20,
                        "business_type": "self_employment",
                    },
                    {
                        "id": "txn_002",
                        "description": "STRIPE PAYOUT MAY",
                        "amount": 1250.00,
                        "business_type": "self_employment",
                    },
                ]
            }
        }
    }


class BatchPredictResponse(BaseModel):
    results: list[PredictionResult]
    classifier_version: str

    model_config = {"protected_namespaces": ()}


class HealthResponse(BaseModel):
    status: str
    models_loaded: list[str]
    classifier_version: str

    model_config = {"protected_namespaces": ()}


class TrainingExample(BaseModel):
    description: str
    category: str
    business_type: str = "self_employment"
    source: str = "user_correction"
