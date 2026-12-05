"""
Single source of truth for category labels.

Every label here must match the field name in the MTD quarterly form, because
the model's output is written straight into that form.
"""

NOT_CATEGORISED = "notCategorised"

CATEGORIES: dict[str, dict[str, list[str]]] = {
    "self_employment": {
        "income": ["turnover", "other"],
        "expense": [
            "costOfGoods",
            "paymentsToSubcontractors",
            "wagesAndStaffCosts",
            "carVanTravelExpenses",
            "premisesRunningCosts",
            "maintenanceCosts",
            "adminCosts",
            "businessEntertainmentCosts",
            "advertisingCosts",
            "interestOnBankOtherLoans",
            "financeCharges",
            "irrecoverableDebts",
            "professionalFees",
            "depreciation",
            "otherExpenses",
            "taxTakenOffTradingIncome",
        ],
    },
    "uk_property": {
        "income": [
            "periodAmount",
            "premiumsOfLeaseGrant",
            "reversePremiums",
            "otherIncome",
            "taxDeducted",
            "rentARoomIncome",
        ],
        "expense": [
            "premisesRunningCosts",
            "repairsAndMaintenance",
            "financialCosts",
            "professionalFees",
            "costOfServices",
            "travelCosts",
            "residentialFinancialCost",
            "residentialFinancialCostsCarriedForward",
            "rentARoomExpenses",
            "other",
        ],
    },
}

BUSINESS_TYPES = list(CATEGORIES)

# Old or alternative names -> the form field name. Applied whenever a label is
# read (training data) or received (API), so either spelling works.
LABEL_ALIASES: dict[str, dict[str, str]] = {
    "self_employment": {},
    "uk_property": {
        "rentalIncome": "periodAmount",
        "residentialFinancialCosts": "residentialFinancialCost",
        "otherExpenses": "other",
    },
}


def normalise_label(business_type: str, label: str) -> str:
    return LABEL_ALIASES[business_type].get(label, label)


def valid_labels(business_type: str) -> set[str]:
    groups = CATEGORIES[business_type]
    return {*groups["income"], *groups["expense"], NOT_CATEGORISED}


def income_labels(business_type: str) -> set[str]:
    return set(CATEGORIES[business_type]["income"])
