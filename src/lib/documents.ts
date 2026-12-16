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
};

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
) {
  if (document.errorCode === "provider_quota_exceeded") {
    return "PDF processing is temporarily unavailable because the service quota is exhausted. Try again later.";
  }
  if (document.errorCode === "too_many_pages") {
    return maxPages
      ? `This PDF exceeds the ${maxPages}-page limit.`
      : "This PDF exceeds the page limit.";
  }
  return "Could not process this PDF. Delete it and choose another PDF.";
}

export function documentErrorMessage(error: unknown) {
  if (error instanceof ApiError) {
    if (error.status === 401)
      return "Your session has expired. Sign in again.";
    if (error.status === 429)
      return "PDF limit reached. Delete an active PDF or wait before uploading another.";
    if (error.status === 413)
      return "This PDF is too large or exceeds the page limit.";
    if (error.status === 404) return "This PDF is no longer available.";
    if (error.status === 400 || error.status === 422)
      return "The PDF could not be accepted. Choose a single PDF within the limits and try again.";
    return "The PDF request failed. Try again.";
  }
  return "Could not reach the PDF service. Try again.";
}
