from enum import Enum


class BusinessType(str, Enum):
    SELF_EMPLOYMENT = "self_employment"
    UK_PROPERTY = "uk_property"


SELF_EMPLOYMENT_CATEGORIES = [
    "turnover",
    "costOfGoods",
    "premisesRunningCosts",
    "repairsAndMaintenance",
    "travelCosts",
    "advertising",
    "phoneAndInternet",
    "staffCosts",
    "financialCosts",
    "professionalFees",
    "otherAllowable",
    "notCategorised",
]

UK_PROPERTY_CATEGORIES = [
    "rentalIncome",
    "mortgageInterest",
    "repairsAndMaintenance",
    "insurance",
    "managementFees",
    "otherAllowable",
    "notCategorised",
]

CATEGORIES_BY_BUSINESS_TYPE = {
    "self_employment": SELF_EMPLOYMENT_CATEGORIES,
    "uk_property": UK_PROPERTY_CATEGORIES,
}