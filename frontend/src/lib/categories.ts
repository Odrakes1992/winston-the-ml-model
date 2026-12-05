export type BusinessType = "self_employment" | "uk_property";

export interface Transaction {
  id: string;
  description: string;
  amount?: number | null;
}

export interface MLSuggestion {
  category: string;
  confidence: number;
}

export interface CategoryLabels {
  [key: string]: string;
}

export interface CategorySet {
  keys: string[];
  labels: CategoryLabels;
}

const SELF_EMPLOYMENT_LABELS: CategoryLabels = {
  turnover: "Turnover",
  other: "Other Income",
  costOfGoods: "Cost of Goods",
  paymentsToSubcontractors: "Payments to Subcontractors",
  wagesAndStaffCosts: "Wages & Staff Costs",
  carVanTravelExpenses: "Car, Van & Travel Expenses",
  premisesRunningCosts: "Premises Running Costs",
  maintenanceCosts: "Maintenance Costs",
  adminCosts: "Admin Costs",
  businessEntertainmentCosts: "Business Entertainment",
  advertisingCosts: "Advertising Costs",
  interestOnBankOtherLoans: "Interest on Bank/Loans",
  financeCharges: "Finance Charges",
  irrecoverableDebts: "Irrecoverable Debts",
  professionalFees: "Professional Fees",
  depreciation: "Depreciation",
  otherExpenses: "Other Expenses",
  taxTakenOffTradingIncome: "Tax Taken Off Trading Income",
};

// Keys must match backend/app/categories.py (and the MTD form field names).
const UK_PROPERTY_LABELS: CategoryLabels = {
  periodAmount: "Rental Income (Period Amount)",
  premiumsOfLeaseGrant: "Premiums of Lease Grant",
  reversePremiums: "Reverse Premiums",
  otherIncome: "Other Property Income",
  taxDeducted: "Tax Deducted",
  rentARoomIncome: "Rent a Room Income",
  premisesRunningCosts: "Premises Running Costs",
  repairsAndMaintenance: "Repairs & Maintenance",
  financialCosts: "Financial Costs",
  professionalFees: "Professional Fees",
  costOfServices: "Cost of Services",
  travelCosts: "Travel Costs",
  residentialFinancialCost: "Residential Finance Costs (Mortgage Interest)",
  residentialFinancialCostsCarriedForward:
    "Residential Fin. Costs (Carried Forward)",
  rentARoomExpenses: "Rent a Room Expenses",
  other: "Other Property Expenses",
};

export const CATEGORY_SETS: Record<BusinessType, CategorySet> = {
  self_employment: {
    keys: Object.keys(SELF_EMPLOYMENT_LABELS),
    labels: SELF_EMPLOYMENT_LABELS,
  },
  uk_property: {
    keys: Object.keys(UK_PROPERTY_LABELS),
    labels: UK_PROPERTY_LABELS,
  },
};

export const BUSINESS_TYPE_LABELS: Record<BusinessType, string> = {
  self_employment: "Self Employment",
  uk_property: "UK Property",
};

export function formatAmount(amount: number | null | undefined): string {
  if (amount === undefined || amount === null) return "";
  const num =
    typeof amount === "number" ? amount : Number.parseFloat(String(amount));
  if (Number.isNaN(num)) return "";
  return new Intl.NumberFormat("en-GB", {
    style: "currency",
    currency: "GBP",
  }).format(Math.abs(num));
}
