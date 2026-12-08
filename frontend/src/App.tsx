import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  CheckCircle2Icon,
  CircleAlertIcon,
  UploadIcon,
} from "lucide-react";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";

import { BUSINESS_TYPE_LABELS } from "@/lib/categories";
import { Button } from "@/components/ui/button";
import { CategoriserHeader } from "@/components/categoriser-header";
import { CategoryGrid } from "@/components/category-grid";
import { Hero } from "./components/hero";
import { Progress } from "@/components/ui/progress";
import { Spinner } from "@/components/ui/spinner";
import { TransactionCard } from "@/components/transaction-card";
import { useCategoriser } from "@/hooks/use-categoriser";

export default function App() {
  const {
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
    uploadCsv,
    syncingId,
    mlSuggestion,
    isComplete,
    connect,
    changeBusinessType,
    applyCategory,
    skipTransaction,
    goBack,
  } = useCategoriser();

  return (
    <main className="min-h-screen bg-background text-foreground">
      <CategoriserHeader
        apiUrl={apiUrl}
        businessType={businessType}
        uploading={uploading}
        onConnect={connect}
        onUpload={uploadCsv}
        onBusinessTypeChange={changeBusinessType}
      />

      <div className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-8">
        {error && (
          <Alert variant="destructive">
            <CircleAlertIcon />
            <AlertTitle>Something went wrong</AlertTitle>
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        {notice && !error && (
          <Alert>
            <UploadIcon />
            <AlertTitle>Upload complete</AlertTitle>
            <AlertDescription>{notice}</AlertDescription>
          </Alert>
        )}

        <Hero />

        {loading && transactions.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-3 py-24 text-muted-foreground">
            <Spinner className="size-6" />
            <p className="text-sm">Loading transactions...</p>
          </div>
        ) : isComplete && transactions.length === 0 ? (
          <Empty className="py-16">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <CheckCircle2Icon />
              </EmptyMedia>
              <EmptyTitle>All done</EmptyTitle>
              <EmptyDescription>
                No more uncategorised transactions for{" "}
                {BUSINESS_TYPE_LABELS[businessType]}.
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : currentTransaction ? (
          <>
            <div className="flex flex-col gap-2">
              <div className="flex justify-between text-sm text-muted-foreground">
                <span>Progress</span>
                <span className="tabular-nums">
                  {currentIndex + 1} of {totalCount}
                </span>
              </div>
              <Progress value={progress} />
            </div>

            <TransactionCard
              transaction={currentTransaction}
              currentLabel={currentLabel}
              labels={currentLabels}
              mlSuggestion={mlSuggestion}
            />

            <CategoryGrid
              categoryKeys={currentCategoryKeys}
              labels={currentLabels}
              currentLabel={currentLabel}
              mlSuggestion={mlSuggestion}
              disabled={syncingId !== null}
              onSelect={applyCategory}
            />

            <div className="flex items-center justify-between gap-3">
              <Button
                variant="outline"
                onClick={goBack}
                disabled={currentIndex === 0 || syncingId !== null}
              >
                <ArrowLeftIcon data-icon="inline-start" />
                Previous
              </Button>
              <span
                className="text-xs text-muted-foreground"
                aria-hidden="true"
              >
                {syncingId ? (
                  <span className="flex items-center gap-1.5">
                    <Spinner className="size-3" />
                    Syncing
                  </span>
                ) : (
                  "Use keys 1-9, 0 to label"
                )}
              </span>
              <Button
                variant="secondary"
                onClick={skipTransaction}
                disabled={syncingId !== null}
              >
                Skip
                <ArrowRightIcon data-icon="inline-end" />
              </Button>
            </div>
          </>
        ) : (
          <Empty className="py-16">
            <EmptyHeader>
              <EmptyTitle>
                {!apiUrl ? "Not connected" : "No transactions"}
              </EmptyTitle>
              <EmptyDescription>
                {!apiUrl
                  ? "Enter an API URL and click Connect to begin."
                  : "No transactions available to categorise."}
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        )}
      </div>
    </main>
  );
}
