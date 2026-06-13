from enum import Enum


class BusinessType(str, Enum):
    SELF_EMPLOYMENT = "self_employment"
    UK_PROPERTY = "uk_property"


SELF_EMPLOYMENT_CATEGORIES = [
    "turnover",
    "other",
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
]

UK_PROPERTY_CATEGORIES = [
    "periodAmount",
    "premiumsOfLeaseGrant",
    "reversePremiums",
    "rentARoomIncome",
    "otherIncome",
    "taxDeducted",
    "premisesRunningCosts",
    "repairsAndMaintenance",
    "residentialFinancialCosts",
    "professionalFees",
    "costOfServices",
    "travelCosts",
    "residentialFinancialCostsCarriedForward",
    "rentARoomExpenses",
    "otherExpenses",
]

CATEGORIES_BY_BUSINESS_TYPE = {
    "self_employment": SELF_EMPLOYMENT_CATEGORIES,
    "uk_property": UK_PROPERTY_CATEGORIES,
}