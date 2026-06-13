"use client";

import { CornerDownLeftIcon, SparklesIcon } from "lucide-react";
import {
  type CategoryLabels,
  formatAmount,
  type MLSuggestion,
  type Transaction,
} from "@/lib/categories";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";

interface TransactionCardProps {
  transaction: Transaction;
  currentLabel: string | null;
  labels: CategoryLabels;
  mlSuggestion: MLSuggestion | null;
}

export function TransactionCard({
  transaction,
  currentLabel,
  labels,
  mlSuggestion,
}: TransactionCardProps) {
  const amount = transaction.amount;
  const hasAmount = amount !== undefined && amount !== null;
  const isExpense = (amount || 0) < 0;

  return (
    <Card className="rounded-lg">
      <CardContent className="flex flex-col gap-4 p-4">
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm text-muted-foreground">Transaction</span>
          {currentLabel && (
            <Badge variant="secondary">Labelled: {labels[currentLabel]}</Badge>
          )}
        </div>

        <p className="text-balance font-mono text-xl font-semibold leading-snug md:text-2xl">
          {transaction.description || "No description"}
        </p>

        {hasAmount && (
          <div className="flex items-center gap-3">
            <span className="text-3xl font-bold tabular-nums">
              {formatAmount(amount)}
            </span>
            <Badge variant={isExpense ? "destructive" : "income"}>
              {isExpense ? "Expense" : "Income"}
            </Badge>
          </div>
        )}

        {mlSuggestion && !currentLabel && (
          <div className="flex items-center gap-2 rounded-md border bg-muted/50 px-3 py-2 text-sm text-muted-foreground">
            <SparklesIcon className="size-4 shrink-0" />
            <span className="text-pretty">
              Suggested{" "}
              <span className="font-medium text-foreground">
                {labels[mlSuggestion.category]}
              </span>{" "}
              ({(mlSuggestion.confidence * 100).toFixed(0)}%)
            </span>
            <span className="ml-auto flex shrink-0 items-center gap-1 text-xs">
              <CornerDownLeftIcon className="size-3" />
              Enter
            </span>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
