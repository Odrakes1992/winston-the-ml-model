"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  type BusinessType,
  CATEGORY_SETS,
  type MLSuggestion,
  type Transaction,
} from "@/lib/categories";
import { csvToQueueRows } from "@/lib/csv";

export function useCategoriser() {
  const [apiUrl, setApiUrl] = useState<string>("http://localhost:8000");
  const [businessType, setBusinessType] =
    useState<BusinessType>("self_employment");

  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [currentIndex, setCurrentIndex] = useState<number>(0);
  const [localCategories, setLocalCategories] = useState<
    Record<string, string>
  >({});

  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [uploading, setUploading] = useState<boolean>(false);
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [mlSuggestion, setMlSuggestion] = useState<MLSuggestion | null>(null);
  const [isComplete, setIsComplete] = useState<boolean>(false);
  const [fetchingMore, setFetchingMore] = useState<boolean>(false);

  const abortControllerRef = useRef<AbortController | null>(null);

  const currentTransaction = transactions[currentIndex];
  const currentId = currentTransaction?.id;
  const currentLabel = currentId ? localCategories[currentId] : null;
  const totalCount = transactions.length;
  const progress = totalCount > 0 ? ((currentIndex + 1) / totalCount) * 100 : 0;

  const currentLabels = CATEGORY_SETS[businessType].labels;
  const currentCategoryKeys = CATEGORY_SETS[businessType].keys;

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
            amount: amount ?? null,
            business_type: businessType,
          }),
        });
        // 204 = no model trained yet. The backend applies the confidence
        // threshold and returns notCategorised below it.
        if (response.status === 200) {
          const suggestion = (await response.json()) as MLSuggestion;
          if (suggestion?.category && suggestion.category !== "notCategorised") {
            setMlSuggestion({
              category: suggestion.category,
              confidence: suggestion.confidence,
            });
            return;
          }
        }
        setMlSuggestion(null);
      } catch {
        // Silent fail - ML optional
        setMlSuggestion(null);
      }
    },
    [businessType]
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
              description,
              category: categoryKey,
              amount,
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
    async (baseUrl: string, type: BusinessType, replaceQueue = true) => {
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
        } else if (data.length === 0) {
          setIsComplete(true);
        } else {
          setTransactions((prev) => [...prev, ...data]);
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

  const advance = useCallback(() => {
    setMlSuggestion(null);
    if (currentIndex + 1 < transactions.length) {
      setCurrentIndex((prev) => prev + 1);
      const nextTx = transactions[currentIndex + 1];
      if (nextTx?.description) {
        fetchMlSuggestion(apiUrl, nextTx.id, nextTx.description, nextTx.amount);
      }
    } else if (!fetchingMore && !loading) {
      setFetchingMore(true);
      fetchTransactions(apiUrl, businessType, false);
      setCurrentIndex(transactions.length);
    } else if (!loading && transactions.length > 0) {
      setIsComplete(true);
    }
  }, [
    currentIndex,
    transactions,
    fetchingMore,
    loading,
    apiUrl,
    businessType,
    fetchTransactions,
    fetchMlSuggestion,
  ]);

  const applyCategory = useCallback(
    async (categoryKey: string) => {
      if (!currentTransaction || syncingId) return;
      const txId = currentTransaction.id;
      const previousCategory = localCategories[txId];

      setLocalCategories((prev) => ({ ...prev, [txId]: categoryKey }));
      setMlSuggestion(null);

      const success = await sendCategorisation(
        txId,
        currentTransaction.description,
        currentTransaction.amount,
        categoryKey
      );

      if (!success) {
        setLocalCategories((prev) => {
          if (previousCategory) return { ...prev, [txId]: previousCategory };
          const newMap = { ...prev };
          delete newMap[txId];
          return newMap;
        });
        return;
      }

      setTimeout(advance, 150);
    },
    [
      currentTransaction,
      syncingId,
      localCategories,
      sendCategorisation,
      advance,
    ]
  );

  const skipTransaction = useCallback(() => {
    if (syncingId) return;
    advance();
  }, [syncingId, advance]);

  const goBack = useCallback(() => {
    if (syncingId || currentIndex === 0) return;
    setMlSuggestion(null);
    setCurrentIndex((prev) => prev - 1);
    const prevTx = transactions[currentIndex - 1];
    if (prevTx?.description && !localCategories[prevTx.id]) {
      fetchMlSuggestion(apiUrl, prevTx.id, prevTx.description, prevTx.amount);
    }
  }, [
    syncingId,
    currentIndex,
    transactions,
    localCategories,
    apiUrl,
    fetchMlSuggestion,
  ]);

  const changeBusinessType = useCallback(
    (newType: BusinessType) => {
      if (syncingId || loading || newType === businessType) return;
      setBusinessType(newType);
      setTransactions([]);
      setCurrentIndex(0);
      setLocalCategories({});
      setMlSuggestion(null);
      setIsComplete(false);
      setError(null);
    },
    [syncingId, loading, businessType]
  );

  const connect = useCallback((url: string) => setApiUrl(url), []);

  // Add a CSV of transactions to the review queue, then reload the queue.
  const uploadCsv = useCallback(
    async (file: File) => {
      setError(null);
      setNotice(null);
      setUploading(true);
      try {
        const rows = csvToQueueRows(await file.text(), businessType);
        if (rows.length === 0) throw new Error("No rows with a description");

        const response = await fetch(`${apiUrl}/transactions/pending/batch`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(rows),
        });
        if (!response.ok) {
          const body = await response.json().catch(() => ({}));
          throw new Error(
            typeof body.detail === "string"
              ? body.detail
              : `Upload failed: ${response.status}`
          );
        }

        const forThisType = rows.filter(
          (r) => r.business_type === businessType
        ).length;
        const other = rows.length - forThisType;
        setNotice(
          `Added ${rows.length} transactions from ${file.name}` +
            (other ? ` (${other} for the other business type)` : "")
        );
        fetchTransactions(apiUrl, businessType, true);
      } catch (err) {
        setError(
          `Upload error: ${err instanceof Error ? err.message : "Unknown error"}`
        );
      } finally {
        setUploading(false);
      }
    },
    [apiUrl, businessType, fetchTransactions]
  );

  useEffect(() => {
    if (apiUrl) fetchTransactions(apiUrl, businessType, true);
  }, [apiUrl, businessType, fetchTransactions]);

  useEffect(() => {
    const handleKeyPress = (e: KeyboardEvent) => {
      if (syncingId || loading || !currentTransaction) return;
      const key = e.key;

      if (/^[0-9]$/.test(key)) {
        let idx = Number.parseInt(key, 10);
        idx = idx === 0 ? 9 : idx - 1;
        if (idx < currentCategoryKeys.length) {
          e.preventDefault();
          applyCategory(currentCategoryKeys[idx]);
        }
      }
      if (key === "Enter" && mlSuggestion?.category) {
        e.preventDefault();
        applyCategory(mlSuggestion.category);
      }
      if (key === "ArrowLeft") {
        e.preventDefault();
        goBack();
      }
      if (key === "ArrowRight" || key === " ") {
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

  return {
    apiUrl,
    businessType,
    transactions,
    currentIndex,
    currentTransaction,
    currentLabel,
    totalCount,
    progress,
    currentLabels,
    currentCategoryKeys,
    loading,
    error,
    notice,
    uploading,
    syncingId,
    mlSuggestion,
    isComplete,
    connect,
    uploadCsv,
    changeBusinessType,
    applyCategory,
    skipTransaction,
    goBack,
  };
}
