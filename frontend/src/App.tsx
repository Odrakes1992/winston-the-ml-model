// src/App.tsx
import React, { useCallback, useEffect, useRef, useState } from "react";

// ============ Types ============
type BusinessType = "self_employment" | "uk_property";

interface Transaction {
  id: string;
  description: string;
  amount?: number | null;
}

interface MLSuggestion {
  category: string;
  confidence: number;
}

interface CategoryLabels {
  [key: string]: string;
}

interface CategorySet {
  keys: string[];
  labels: CategoryLabels;
}

// ============ Category Data ============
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

const UK_PROPERTY_LABELS: CategoryLabels = {
  periodAmount: "Period Amount",
  premiumsOfLeaseGrant: "Premiums of Lease Grant",
  reversePremiums: "Reverse Premiums",
  rentARoomIncome: "Rent a Room Income",
  otherIncome: "Other Property Income",
  taxDeducted: "Tax Deducted",
  premisesRunningCosts: "Premises Running Costs",
  repairsAndMaintenance: "Repairs & Maintenance",
  residentialFinancialCosts: "Residential Financial Costs",
  professionalFees: "Professional Fees",
  costOfServices: "Cost of Services",
  travelCosts: "Travel Costs",
  residentialFinancialCostsCarriedForward:
    "Residential Fin. Costs (Carried Forward)",
  rentARoomExpenses: "Rent a Room Expenses",
  otherExpenses: "Other Property Expenses",
};

const CATEGORY_SETS: Record<BusinessType, CategorySet> = {
  self_employment: {
    keys: Object.keys(SELF_EMPLOYMENT_LABELS),
    labels: SELF_EMPLOYMENT_LABELS,
  },
  uk_property: {
    keys: Object.keys(UK_PROPERTY_LABELS),
    labels: UK_PROPERTY_LABELS,
  },
};

// ============ Helper Functions ============
const formatAmount = (amount: number | null | undefined): string => {
  if (amount === undefined || amount === null) return "";
  const num = typeof amount === "number" ? amount : parseFloat(String(amount));
  if (isNaN(num)) return "";
  const absAmount = Math.abs(num);
  return new Intl.NumberFormat("en-GB", {
    style: "currency",
    currency: "GBP",
  }).format(absAmount);
};

// ============ Main App Component ============
function App() {
  // API State
  const [apiUrl, setApiUrl] = useState<string>("http://localhost:8000");
  const [apiUrlInput, setApiUrlInput] = useState<string>(
    "http://localhost:8000"
  );
  const [businessType, setBusinessType] =
    useState<BusinessType>("self_employment");

  // Data State
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [currentIndex, setCurrentIndex] = useState<number>(0);
  const [localCategories, setLocalCategories] = useState<
    Record<string, string>
  >({});

  // UI State
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [mlSuggestion, setMlSuggestion] = useState<MLSuggestion | null>(null);
  const [isComplete, setIsComplete] = useState<boolean>(false);
  const [fetchingMore, setFetchingMore] = useState<boolean>(false);

  const abortControllerRef = useRef<AbortController | null>(null);

  // Derived state
  const currentTransaction = transactions[currentIndex];
  const currentId = currentTransaction?.id;
  const currentLabel = currentId ? localCategories[currentId] : null;
  const totalCount = transactions.length;
  const progress = totalCount > 0 ? ((currentIndex + 1) / totalCount) * 100 : 0;

  const currentLabels = CATEGORY_SETS[businessType].labels;
  const currentCategoryKeys = CATEGORY_SETS[businessType].keys;

  // ============ API Calls ============
  const fetchMlSuggestion = useCallback(
    async (
      baseUrl: string,
      txId: string,
      description: string,
      amount?: number | null
    ) => {
      if (!baseUrl) return;
      try {
        const response = await fetch(`${baseUrl}/predict`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            id: txId,
            description,
            amount: amount || 0,
            businessType: businessType,
          }),
        });
        if (response.ok) {
          const suggestion = (await response.json()) as MLSuggestion;
          if (
            suggestion &&
            suggestion.category &&
            suggestion.confidence > 0.6 &&
            suggestion.category !== "notCategorised"
          ) {
            setMlSuggestion({
              category: suggestion.category,
              confidence: suggestion.confidence,
            });
            return;
          }
        }
        setMlSuggestion(null);
      } catch (err) {
        // Silent fail - ML optional
        setMlSuggestion(null);
      }
    },
    []
  );

  const sendCategorisation = useCallback(
    async (
      txId: string,
      description: string,
      amount: number | null | undefined,
      categoryKey: string
    ): Promise<boolean> => {
      if (!apiUrl || !txId) return true;
      setSyncingId(txId);
      setError(null);
      try {
        const response = await fetch(
          `${apiUrl}/transactions/${txId}/categorise`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              transaction_id: txId,
              description: description,
              category: categoryKey,
              amount: amount,
              business_type: businessType,
            }),
          }
        );
        if (!response.ok) {
          const errorData = await response.json().catch(() => ({}));
          throw new Error(
            errorData.detail || `Failed to save: ${response.status}`
          );
        }
        return true;
      } catch (err) {
        setError(
          `Sync error: ${
            err instanceof Error ? err.message : "Unknown error"
          }. Please check backend.`
        );
        return false;
      } finally {
        setSyncingId(null);
      }
    },
    [apiUrl, businessType]
  );

  const fetchTransactions = useCallback(
    async (
      baseUrl: string,
      type: BusinessType,
      replaceQueue: boolean = true
    ) => {
      if (!baseUrl) return;
      setError(null);
      setLoading(true);
      if (abortControllerRef.current) abortControllerRef.current.abort();
      abortControllerRef.current = new AbortController();

      try {
        const url = `${baseUrl}/transactions/pending?business_type=${type}&limit=50`;
        const response = await fetch(url, {
          signal: abortControllerRef.current.signal,
        });
        if (!response.ok)
          throw new Error(`HTTP ${response.status}: ${response.statusText}`);
        const data = (await response.json()) as Transaction[];
        if (!Array.isArray(data))
          throw new Error("Expected array of transactions");

        if (replaceQueue) {
          setTransactions(data);
          setCurrentIndex(0);
          setLocalCategories({});
          setIsComplete(data.length === 0);
          setMlSuggestion(null);
          if (data.length > 0 && data[0]?.description) {
            fetchMlSuggestion(
              baseUrl,
              data[0].id,
              data[0].description,
              data[0].amount
            );
          }
        } else {
          if (data.length === 0) {
            setIsComplete(true);
          } else {
            setTransactions((prev) => [...prev, ...data]);
          }
        }
      } catch (err) {
        if (err instanceof Error && err.name !== "AbortError") {
          setError(`Failed to fetch transactions: ${err.message}`);
          if (replaceQueue) setTransactions([]);
        }
      } finally {
        setLoading(false);
        setFetchingMore(false);
      }
    },
    [fetchMlSuggestion]
  );

  // ============ Actions ============
  const applyCategory = useCallback(
    async (categoryKey: string) => {
      if (!currentTransaction || syncingId) return;

      const txId = currentTransaction.id;
      const previousCategory = localCategories[txId];

      // Optimistic update
      setLocalCategories((prev) => ({ ...prev, [txId]: categoryKey }));
      setMlSuggestion(null);

      const success = await sendCategorisation(
        txId,
        currentTransaction.description,
        currentTransaction.amount,
        categoryKey
      );

      if (!success) {
        // Revert on error
        setLocalCategories((prev) => {
          if (previousCategory) return { ...prev, [txId]: previousCategory };
          const newMap = { ...prev };
          delete newMap[txId];
          return newMap;
        });
        return;
      }

      // Advance to next transaction
      setTimeout(() => {
        if (currentIndex + 1 < transactions.length) {
          setCurrentIndex((prev) => prev + 1);
          const nextTx = transactions[currentIndex + 1];
          if (nextTx?.description) {
            fetchMlSuggestion(
              apiUrl,
              nextTx.id,
              nextTx.description,
              nextTx.amount
            );
          } else {
            setMlSuggestion(null);
          }
        } else {
          if (!fetchingMore && !loading) {
            setFetchingMore(true);
            fetchTransactions(apiUrl, businessType, false);
            setCurrentIndex(transactions.length);
          } else if (!loading && transactions.length > 0) {
            setIsComplete(true);
          }
        }
      }, 150);
    },
    [
      currentTransaction,
      syncingId,
      localCategories,
      sendCategorisation,
      currentIndex,
      transactions,
      fetchingMore,
      loading,
      apiUrl,
      businessType,
      fetchTransactions,
      fetchMlSuggestion,
    ]
  );

  const skipTransaction = useCallback(() => {
    if (syncingId) return;
    setMlSuggestion(null);
    if (currentIndex + 1 < transactions.length) {
      setCurrentIndex((prev) => prev + 1);
      const nextTx = transactions[currentIndex + 1];
      if (nextTx?.description) {
        fetchMlSuggestion(apiUrl, nextTx.id, nextTx.description, nextTx.amount);
      } else {
        setMlSuggestion(null);
      }
    } else {
      if (!fetchingMore && !loading) {
        setFetchingMore(true);
        fetchTransactions(apiUrl, businessType, false);
      } else if (!loading && transactions.length > 0) {
        setIsComplete(true);
      }
    }
  }, [
    syncingId,
    currentIndex,
    transactions,
    fetchingMore,
    loading,
    apiUrl,
    businessType,
    fetchTransactions,
    fetchMlSuggestion,
  ]);

  const goBack = useCallback(() => {
    if (syncingId || currentIndex === 0) return;
    setMlSuggestion(null);
    setCurrentIndex((prev) => prev - 1);
    const prevTx = transactions[currentIndex - 1];
    if (prevTx?.description && !localCategories[prevTx.id]) {
      fetchMlSuggestion(apiUrl, prevTx.id, prevTx.description, prevTx.amount);
    } else {
      setMlSuggestion(null);
    }
  }, [
    syncingId,
    currentIndex,
    transactions,
    localCategories,
    apiUrl,
    fetchMlSuggestion,
  ]);

  const handleBusinessTypeChange = useCallback(
    (newType: BusinessType) => {
      if (syncingId || loading) return;
      setBusinessType(newType);
      setTransactions([]);
      setCurrentIndex(0);
      setLocalCategories({});
      setMlSuggestion(null);
      setIsComplete(false);
      setError(null);
      fetchTransactions(apiUrl, newType, true);
    },
    [syncingId, loading, apiUrl, fetchTransactions]
  );

  const handleConnect = useCallback(() => {
    setApiUrl(apiUrlInput);
  }, [apiUrlInput]);

  // ============ Effects ============
  useEffect(() => {
    if (apiUrl) {
      fetchTransactions(apiUrl, businessType, true);
    }
  }, [apiUrl, businessType, fetchTransactions]);

  // Keyboard shortcuts
  useEffect(() => {
    const handleKeyPress = (e: KeyboardEvent) => {
      if (syncingId || loading || !currentTransaction) return;
      const key = e.key;

      // Number keys 1-9 and 0 for first 10 categories
      if (/^[0-9]$/.test(key)) {
        let idx = parseInt(key, 10);
        if (idx === 0) idx = 9;
        else idx = idx - 1;
        if (idx < currentCategoryKeys.length) {
          e.preventDefault();
          applyCategory(currentCategoryKeys[idx]);
        }
      }
      // Enter key accepts ML suggestion
      if (key === "Enter" && mlSuggestion?.category) {
        e.preventDefault();
        applyCategory(mlSuggestion.category);
      }
      // Arrow keys navigation
      if (key === "ArrowLeft") {
        e.preventDefault();
        goBack();
      }
      if (key === "ArrowRight" || key === " " || key === "Space") {
        e.preventDefault();
        skipTransaction();
      }
    };

    window.addEventListener("keydown", handleKeyPress);
    return () => window.removeEventListener("keydown", handleKeyPress);
  }, [
    currentTransaction,
    syncingId,
    loading,
    currentCategoryKeys,
    mlSuggestion,
    applyCategory,
    goBack,
    skipTransaction,
  ]);

  // ============ Helpers for UI ============
  const isSuggested = (categoryKey: string): boolean => {
    return (
      !!mlSuggestion && mlSuggestion.category === categoryKey && !currentLabel
    );
  };

  const isSelected = (categoryKey: string): boolean => {
    return currentLabel === categoryKey;
  };

  // ============ Render ============
  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900">
      {/* Header */}
      <div className="bg-white dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700 sticky top-0 z-10 shadow-sm">
        <div className="max-w-6xl mx-auto px-4 py-3">
          <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center justify-between">
            <div className="flex gap-2 w-full sm:w-auto">
              <input
                type="text"
                value={apiUrlInput}
                onChange={(e) => setApiUrlInput(e.target.value)}
                placeholder="API URL (e.g., http://localhost:8000)"
                className="flex-1 px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-md bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 text-sm font-mono"
              />
              <button
                onClick={handleConnect}
                className="px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700 transition text-sm font-medium"
              >
                Connect
              </button>
            </div>

            <div className="flex gap-2 w-full sm:w-auto">
              <button
                onClick={() => handleBusinessTypeChange("self_employment")}
                className={`px-4 py-2 rounded-md font-medium transition ${
                  businessType === "self_employment"
                    ? "bg-blue-600 text-white"
                    : "bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-300 hover:bg-gray-300 dark:hover:bg-gray-600"
                }`}
              >
                Self Employment
              </button>
              <button
                onClick={() => handleBusinessTypeChange("uk_property")}
                className={`px-4 py-2 rounded-md font-medium transition ${
                  businessType === "uk_property"
                    ? "bg-blue-600 text-white"
                    : "bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-300 hover:bg-gray-300 dark:hover:bg-gray-600"
                }`}
              >
                UK Property
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Error Banner */}
      {error && (
        <div className="error-banner bg-red-50 dark:bg-red-900/30 border-l-4 border-red-500 p-4 mx-4 mt-4 rounded">
          <div className="flex items-center">
            <div className="flex-shrink-0">
              <svg
                className="h-5 w-5 text-red-500"
                fill="currentColor"
                viewBox="0 0 20 20"
              >
                <path
                  fillRule="evenodd"
                  d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z"
                  clipRule="evenodd"
                />
              </svg>
            </div>
            <div className="ml-3">
              <p className="text-sm text-red-700 dark:text-red-400">{error}</p>
            </div>
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="max-w-5xl mx-auto px-4 py-8">
        {loading && transactions.length === 0 ? (
          <div className="flex items-center justify-center h-64">
            <div className="text-center">
              <div className="inline-block animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
              <p className="mt-4 text-gray-600 dark:text-gray-400">
                Loading transactions...
              </p>
            </div>
          </div>
        ) : isComplete && transactions.length === 0 ? (
          <div className="bg-white dark:bg-gray-800 rounded-lg shadow-lg p-12 text-center">
            <svg
              className="mx-auto h-16 w-16 text-green-500"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"
              />
            </svg>
            <h3 className="mt-4 text-xl font-semibold text-gray-900 dark:text-gray-100">
              All Done! 🎉
            </h3>
            <p className="mt-2 text-gray-600 dark:text-gray-400">
              No more uncategorised transactions for{" "}
              {businessType === "self_employment"
                ? "Self Employment"
                : "UK Property"}
              .
            </p>
          </div>
        ) : currentTransaction ? (
          <>
            {/* Progress Bar */}
            <div className="mb-6">
              <div className="flex justify-between text-sm text-gray-600 dark:text-gray-400 mb-2">
                <span>Progress</span>
                <span>
                  {currentIndex + 1} of {totalCount}
                </span>
              </div>
              <div className="w-full bg-gray-200 dark:bg-gray-700 rounded-full h-2 overflow-hidden">
                <div
                  className="progress-bar-fill bg-blue-600 h-2 rounded-full"
                  style={{ width: `${progress}%` }}
                ></div>
              </div>
            </div>

            {/* Transaction Card */}
            <div className="bg-white dark:bg-gray-800 rounded-lg shadow-xl border border-gray-200 dark:border-gray-700 overflow-hidden mb-6">
              <div className="p-6">
                <div className="mb-4 text-sm text-gray-500 dark:text-gray-400">
                  Transaction {currentIndex + 1} of {totalCount}
                  {currentLabel && (
                    <span className="ml-3 inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200">
                      Labelled: {currentLabels[currentLabel]}
                    </span>
                  )}
                </div>
                <div className="font-mono text-xl md:text-2xl lg:text-3xl font-bold text-gray-900 dark:text-gray-100 mb-4 break-words">
                  {currentTransaction.description || "No description"}
                </div>
                {currentTransaction.amount !== undefined &&
                  currentTransaction.amount !== null && (
                    <div className="flex items-center gap-3 mb-2">
                      <div
                        className={`text-3xl font-bold ${
                          (currentTransaction.amount || 0) < 0
                            ? "text-red-600 dark:text-red-400"
                            : "text-green-600 dark:text-green-400"
                        }`}
                      >
                        {formatAmount(currentTransaction.amount)}
                      </div>
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${
                          (currentTransaction.amount || 0) < 0
                            ? "bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300"
                            : "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300"
                        }`}
                      >
                        {(currentTransaction.amount || 0) < 0
                          ? "Expense"
                          : "Income"}
                      </span>
                    </div>
                  )}
                {mlSuggestion && !currentLabel && (
                  <div className="mt-4 p-3 bg-yellow-50 dark:bg-yellow-900/20 border border-yellow-200 dark:border-yellow-800 rounded-md">
                    <p className="text-sm text-yellow-800 dark:text-yellow-200">
                      💡 Suggested:{" "}
                      <strong>{currentLabels[mlSuggestion.category]}</strong>{" "}
                      (confidence: {(mlSuggestion.confidence * 100).toFixed(0)}
                      %) — Press{" "}
                      <kbd className="px-1 py-0.5 bg-yellow-100 rounded">
                        Enter
                      </kbd>{" "}
                      to accept
                    </p>
                  </div>
                )}
              </div>
            </div>

            {/* Category Buttons Grid */}
            <div className="bg-white dark:bg-gray-800 rounded-lg shadow-lg p-6">
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                {currentCategoryKeys.map((key, idx) => {
                  const isSuggestedNow = isSuggested(key);
                  const isSelectedNow = isSelected(key);
                  let buttonClass =
                    "btn-category px-4 py-3 rounded-lg border-2 font-medium text-left transition-all ";
                  if (isSelectedNow) {
                    buttonClass +=
                      "selected-highlight bg-blue-600 text-white border-blue-600";
                  } else if (isSuggestedNow) {
                    buttonClass +=
                      "suggested-highlight bg-yellow-100 border-yellow-400 hover:bg-yellow-200";
                  } else {
                    buttonClass +=
                      "bg-gray-50 dark:bg-gray-700 border-gray-300 dark:border-gray-600 text-gray-900 dark:text-gray-100 hover:bg-gray-100 dark:hover:bg-gray-600";
                  }
                  const shortcut =
                    idx < 9 ? (idx + 1).toString() : idx === 9 ? "0" : "";
                  return (
                    <button
                      key={key}
                      onClick={() => applyCategory(key)}
                      disabled={syncingId !== null}
                      className={buttonClass}
                      title={shortcut ? `Shortcut: ${shortcut}` : ""}
                    >
                      <span className="block text-sm md:text-base">
                        {currentLabels[key]}
                      </span>
                      {shortcut && (
                        <span className="text-xs opacity-60 mt-1 block">
                          [{shortcut}]
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Navigation Buttons */}
            <div className="flex gap-4 mt-6 justify-between">
              <button
                onClick={goBack}
                disabled={currentIndex === 0 || syncingId !== null}
                className="px-6 py-3 bg-gray-200 dark:bg-gray-700 text-gray-800 dark:text-gray-200 rounded-lg font-medium disabled:opacity-50 disabled:cursor-not-allowed hover:bg-gray-300 dark:hover:bg-gray-600 transition"
              >
                ← Previous (←)
              </button>
              <button
                onClick={skipTransaction}
                disabled={syncingId !== null}
                className="px-6 py-3 bg-yellow-500 text-white rounded-lg font-medium hover:bg-yellow-600 transition disabled:opacity-50"
              >
                Skip (→ / Space)
              </button>
            </div>

            {/* Sync indicator */}
            {syncingId && (
              <div className="fixed bottom-4 right-4 bg-gray-800 text-white px-3 py-1 rounded-full text-sm shadow-lg">
                Syncing...
              </div>
            )}
          </>
        ) : (
          <div className="text-center text-gray-500 dark:text-gray-400 py-12">
            {!apiUrl
              ? "Enter API URL and click Connect"
              : "No transactions available"}
          </div>
        )}
      </div>
    </div>
  );
}

export default App;
