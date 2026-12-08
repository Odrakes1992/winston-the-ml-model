"use client";

import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

import type { BusinessType } from "@/lib/categories";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { InfoIcon, PlugIcon, UploadIcon } from "lucide-react";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { useRef, useState } from "react";
import { Spinner } from "@/components/ui/spinner";

const CSV_COLUMNS = [
  { name: "description", required: true, note: "Bank text, e.g. CASS ART LONDON" },
  { name: "amount", required: true, note: "Negative = money out. £1,250.00 and (45.50) work" },
  { name: "id", required: false, note: "Generated if missing" },
  { name: "business_type", required: false, note: "self_employment or uk_property. Defaults to the toggle" },
];

function CsvHelp() {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button type="button" variant="ghost" size="icon" aria-label="CSV format help">
          <InfoIcon />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 text-sm">
        <p className="mb-2 font-medium">CSV columns</p>
        <ul className="flex flex-col gap-2">
          {CSV_COLUMNS.map((c) => (
            <li key={c.name}>
              <code className="font-mono font-semibold">{c.name}</code>{" "}
              <span className="text-xs text-muted-foreground">
                {c.required ? "required" : "optional"}
              </span>
              <p className="text-muted-foreground">{c.note}</p>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-muted-foreground">
          The first row must be the headers (any case). Other columns, like
          date, are ignored.
        </p>
        <pre className="mt-3 rounded bg-muted p-2 font-mono text-xs">
          {"description,amount\nETSY PAYOUT,412.60\nCASS ART LONDON,-64.20"}
        </pre>
      </PopoverContent>
    </Popover>
  );
}

interface CategoriserHeaderProps {
  apiUrl: string;
  businessType: BusinessType;
  uploading: boolean;
  onConnect: (url: string) => void;
  onUpload: (file: File) => void;
  onBusinessTypeChange: (type: BusinessType) => void;
}

export function CategoriserHeader({
  apiUrl,
  businessType,
  uploading,
  onConnect,
  onUpload,
  onBusinessTypeChange,
}: CategoriserHeaderProps) {
  const [urlInput, setUrlInput] = useState(apiUrl);
  const fileInput = useRef<HTMLInputElement>(null);

  return (
    <header className="sticky top-0 z-10 border-b bg-background/80 backdrop-blur">
      <div className="mx-auto flex max-w-3xl flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <form
          className="flex w-full items-center gap-2 sm:w-auto"
          onSubmit={(e) => {
            e.preventDefault();
            onConnect(urlInput);
          }}
        >
          <Input
            type="text"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            placeholder="http://localhost:8000"
            className="font-mono text-sm"
            aria-label="API URL"
          />
          <Button type="submit" variant="outline">
            <PlugIcon data-icon="inline-start" />
            Connect
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={!apiUrl || uploading}
            onClick={() => fileInput.current?.click()}
            title="Add a CSV (description, amount; optional id, business_type) to the queue"
          >
            {uploading ? (
              <Spinner data-icon="inline-start" />
            ) : (
              <UploadIcon data-icon="inline-start" />
            )}
            Upload CSV
          </Button>
          <CsvHelp />
          <input
            ref={fileInput}
            type="file"
            accept=".csv,text/csv"
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onUpload(file);
              e.target.value = ""; // allow re-uploading the same file
            }}
          />
        </form>

        <ToggleGroup
          type="single"
          value={businessType}
          onValueChange={(value: string) => {
            if (value) onBusinessTypeChange(value as BusinessType);
          }}
          variant="outline"
          className="w-full sm:w-auto"
        >
          <ToggleGroupItem value="self_employment" className="flex-2 p-4">
            Self Employment
          </ToggleGroupItem>
          <ToggleGroupItem value="uk_property" className="flex-1">
            UK Property
          </ToggleGroupItem>
        </ToggleGroup>
      </div>
    </header>
  );
}
