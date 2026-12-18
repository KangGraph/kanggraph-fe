import { ApiError } from "@/lib/api";

export type DocumentStatus = "queued" | "indexing" | "ready" | "failed";
export type RetrievalStrategy = "kg" | "vector" | "hybrid";

export const retrievalStrategies: readonly RetrievalStrategy[] = [
  "kg",
  "vector",
  "hybrid",
];

export type DocumentConfig = {
  enabled: boolean;
  maxUploadBytes: number;
  maxPages: number;
  maxActiveDocuments: number;
  maxUploadsPerDay: number;
  retentionHours: number;
  maxPagesPerDay?: number;
  remainingPagesToday?: number;
  remainingUploadsToday?: number;
};

export const defaultDocumentLimits = {
  maxUploadBytes: 5_242_880,
  maxPages: 50,
  maxActiveDocuments: 5,
  maxUploadsPerDay: 10,
  maxPagesPerDay: 100,
  retentionHours: 24,
} as const;

// Older API deployments omit the daily page budget and remaining counters.
export function effectiveDocumentLimits(config: DocumentConfig | null) {
  const remaining = (value: number | undefined) =>
    typeof value === "number" && Number.isFinite(value) ? value : null;
  return {
    maxUploadBytes:
      config?.maxUploadBytes ?? defaultDocumentLimits.maxUploadBytes,
    maxPages: config?.maxPages ?? defaultDocumentLimits.maxPages,
    maxActiveDocuments:
      config?.maxActiveDocuments ?? defaultDocumentLimits.maxActiveDocuments,
    maxUploadsPerDay:
      config?.maxUploadsPerDay ?? defaultDocumentLimits.maxUploadsPerDay,
    maxPagesPerDay: config?.maxPagesPerDay ?? defaultDocumentLimits.maxPagesPerDay,
    retentionHours: config?.retentionHours ?? defaultDocumentLimits.retentionHours,
    remainingPagesToday: remaining(config?.remainingPagesToday),
    remainingUploadsToday: remaining(config?.remainingUploadsToday),
  };
}

export function formatMiB(bytes: number) {
  return `${(bytes / 1_048_576).toLocaleString(undefined, {
    maximumFractionDigits: 2,
  })} MiB`;
}

export function dailyResetMessage(now = Date.now()) {
  const dayMs = 86_400_000;
  const reset = Math.floor(now / dayMs) * dayMs + dayMs;
  const totalMinutes = Math.max(1, Math.ceil((reset - now) / 60_000));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  const wait = hours > 0 ? `${hours}h ${minutes}m` : `${minutes}m`;
  return `Daily limits reset at 00:00 UTC; try again in ${wait}.`;
}

export type IndexedDocument = {
  id: string;
  name: string;
  status: DocumentStatus;
  expiresAt: string;
  stage: string | null;
  processedPages: number | null;
  totalPages: number | null;
  errorCode: string | null;
  readyStrategies: RetrievalStrategy[];
};

export function documentStrategies(
  document: Pick<IndexedDocument, "readyStrategies">,
): RetrievalStrategy[] {
  if (!Array.isArray(document.readyStrategies)) return [];
  return retrievalStrategies.filter(
    (strategy) =>
      document.readyStrategies.includes(strategy) &&
      (strategy !== "hybrid" ||
        (document.readyStrategies.includes("kg") &&
          document.readyStrategies.includes("vector"))),
  );
}

export function effectiveDocumentStrategy(
  document: Pick<IndexedDocument, "readyStrategies"> | null,
  preferred: RetrievalStrategy,
): RetrievalStrategy | null {
  const strategies = document ? documentStrategies(document) : [];
  if (!strategies.length) return null;
  if (strategies.includes(preferred)) return preferred;
  return strategies.includes("kg") ? "kg" : strategies[0]!;
}

export function isDocumentExpired(
  document: Pick<IndexedDocument, "expiresAt">,
  now = Date.now(),
) {
  const expiresAt = Date.parse(document.expiresAt);
  return Number.isFinite(expiresAt) && expiresAt <= now;
}

export function documentFailureMessage(
  document: Pick<IndexedDocument, "errorCode">,
  maxPages?: number,
  maxUploadBytes?: number,
) {
  if (document.errorCode === "provider_quota_exceeded") {
    return "PDF processing is temporarily unavailable because the service quota is exhausted. Try again later.";
  }
  if (document.errorCode === "too_many_pages") {
    return maxPages
      ? `This PDF exceeds the ${maxPages}-page limit.`
      : "This PDF exceeds the page limit.";
  }
  if (document.errorCode === "pdf_too_large") {
    return maxUploadBytes
      ? `This PDF exceeds the ${formatMiB(maxUploadBytes)} upload limit.`
      : "This PDF exceeds the upload size limit.";
  }
  if (document.errorCode === "invalid_pdf") {
    return "This PDF could not be read. Choose a single valid PDF file.";
  }
  return "Could not process this PDF. Delete it and choose another PDF.";
}

export function documentErrorMessage(
  error: unknown,
  config: DocumentConfig | null = null,
  now = Date.now(),
) {
  if (error instanceof ApiError) {
    const limits = effectiveDocumentLimits(config);
    if (error.code === "daily_page_limit")
      return `Daily page limit reached (${limits.maxPagesPerDay} pages per day). ${dailyResetMessage(now)}`;
    if (error.code === "daily_upload_limit")
      return `Daily upload limit reached (${limits.maxUploadsPerDay} uploads per day). ${dailyResetMessage(now)}`;
    if (error.code === "active_document_limit")
      return `You can keep ${limits.maxActiveDocuments} active PDFs at a time. Delete one, then try again.`;
    if (error.code === "too_many_pages")
      return `This PDF exceeds the ${limits.maxPages}-page limit. Choose a PDF with ${limits.maxPages} pages or fewer.`;
    if (error.code === "pdf_too_large")
      return `This PDF exceeds the ${formatMiB(limits.maxUploadBytes)} upload limit.`;
    if (error.code === "invalid_pdf")
      return "This file isn't a valid PDF. Choose a single PDF file and try again.";
    if (error.status === 401)
      return "Your session has expired. Sign in again.";
    if (error.status === 429)
      return "PDF limit reached. Delete an active PDF or wait for the daily reset at 00:00 UTC.";
    if (error.status === 413)
      return `This PDF is too large or exceeds the ${limits.maxPages}-page limit (${formatMiB(limits.maxUploadBytes)} max).`;
    if (error.status === 404) return "This PDF is no longer available.";
    if (error.status === 400 || error.status === 422)
      return "The PDF could not be accepted. Choose a single PDF within the limits and try again.";
    return "The PDF request failed. Try again.";
  }
  return "Could not reach the PDF service. Try again.";
}
