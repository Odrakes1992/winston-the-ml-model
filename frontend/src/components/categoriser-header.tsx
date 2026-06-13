"use client";

import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

import type { BusinessType } from "@/lib/categories";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PlugIcon } from "lucide-react";
import { useState } from "react";

interface CategoriserHeaderProps {
  apiUrl: string;
  businessType: BusinessType;
  onConnect: (url: string) => void;
  onBusinessTypeChange: (type: BusinessType) => void;
}

export function CategoriserHeader({
  apiUrl,
  businessType,
  onConnect,
  onBusinessTypeChange,
}: CategoriserHeaderProps) {
  const [urlInput, setUrlInput] = useState(apiUrl);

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
