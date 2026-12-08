import type { BusinessType } from "@/lib/categories";

export interface QueueRow {
  id: string;
  description: string;
  amount: number | null;
  business_type: BusinessType;
}

/** Minimal CSV parser: handles quoted fields, escaped quotes ("") and CRLF. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((cell) => cell.trim() !== ""));
}

function findColumn(headers: string[], names: string[]): number {
  return headers.findIndex((h) => names.includes(h.trim().toLowerCase()));
}

/** "£1,250.00" -> 1250, "(50.00)" -> -50, "" -> null */
function parseAmount(raw: string | undefined): number | null {
  if (!raw?.trim()) return null;
  const negative = /^\(.*\)$/.test(raw.trim());
  const n = Number.parseFloat(raw.replace(/[^0-9.-]/g, ""));
  if (Number.isNaN(n)) return null;
  return negative ? -Math.abs(n) : n;
}

/**
 * Turn a CSV into queue rows. Needs a header row with a description column
 * and an amount column. id and business_type columns are optional: missing ids
 * are generated, missing/invalid business types use `defaultType`.
 */
export function csvToQueueRows(
  text: string,
  defaultType: BusinessType
): QueueRow[] {
  const [headers, ...rows] = parseCsv(text);
  if (!headers) throw new Error("The file is empty");

  const col = {
    description: findColumn(headers, ["description", "desc", "details", "narrative"]),
    amount: findColumn(headers, ["amount", "value"]),
    id: findColumn(headers, ["id", "reference", "ref", "transaction id"]),
    businessType: findColumn(headers, ["business_type", "business type"]),
  };
  if (col.description < 0 || col.amount < 0) {
    throw new Error(
      `Need "description" and "amount" columns. Found: ${headers.join(", ")}`
    );
  }

  const batch = Date.now().toString(36).toUpperCase();
  return rows
    .map((r, i): QueueRow => {
      const type = r[col.businessType]?.trim();
      return {
        id: r[col.id]?.trim() || `UP-${batch}-${i + 1}`,
        description: (r[col.description] ?? "").trim(),
        amount: parseAmount(r[col.amount]),
        business_type:
          type === "self_employment" || type === "uk_property"
            ? type
            : defaultType,
      };
    })
    .filter((r) => r.description !== "");
}
