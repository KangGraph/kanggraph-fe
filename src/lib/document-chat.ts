export type DocumentStatus = "queued" | "indexing" | "ready" | "failed";
export type RetrievalStrategy = "kg" | "vector" | "hybrid";

export const retrievalStrategies: readonly RetrievalStrategy[] = [
  "kg",
  "vector",
  "hybrid",
];

export const maxSelectedDocuments = 5;
export const maxUploadBatchSize = 5;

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
    maxPagesPerDay:
      config?.maxPagesPerDay ?? defaultDocumentLimits.maxPagesPerDay,
    retentionHours:
      config?.retentionHours ?? defaultDocumentLimits.retentionHours,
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

export type DocumentSelection = {
  selected: string[];
  pending: string[];
};

export type DocumentUploadStatus =
  | "waiting"
  | "uploading"
  | "uploaded"
  | "duplicate"
  | "failed";

export type DocumentUploadItem = {
  id: string;
  name: string;
  status: DocumentUploadStatus;
  message: string;
  documentId?: string;
};

export type RagSelectionBody = {
  ragDocumentIds: string[];
  ragStrategy: RetrievalStrategy;
  acceptProcessing: true;
};

export function documentStrategies(
  document: Pick<IndexedDocument, "readyStrategies">,
): RetrievalStrategy[] {
  if (!Array.isArray(document.readyStrategies)) return [];
  const hasKg = document.readyStrategies.includes("kg");
  const hasVector = document.readyStrategies.includes("vector");
  return retrievalStrategies.filter((strategy) =>
    strategy === "hybrid"
      ? hasKg && hasVector
      : document.readyStrategies.includes(strategy),
  );
}

export function commonDocumentStrategies(
  documents: readonly Pick<IndexedDocument, "readyStrategies">[],
): RetrievalStrategy[] {
  if (!documents.length) return [];
  return retrievalStrategies.filter((strategy) =>
    documents.every((document) =>
      documentStrategies(document).includes(strategy),
    ),
  );
}

export function effectiveDocumentStrategies(
  documents: readonly Pick<IndexedDocument, "readyStrategies">[],
  preferred: RetrievalStrategy,
): RetrievalStrategy | null {
  const strategies = commonDocumentStrategies(documents);
  if (!strategies.length) return null;
  if (strategies.includes(preferred)) return preferred;
  return strategies.includes("kg") ? "kg" : strategies[0]!;
}

export function effectiveDocumentStrategy(
  document: Pick<IndexedDocument, "readyStrategies"> | null,
  preferred: RetrievalStrategy,
): RetrievalStrategy | null {
  return effectiveDocumentStrategies(document ? [document] : [], preferred);
}

export function isDocumentExpired(
  document: Pick<IndexedDocument, "expiresAt">,
  now = Date.now(),
) {
  const expiresAt = Date.parse(document.expiresAt);
  return Number.isFinite(expiresAt) && expiresAt <= now;
}

export function selectedReadyDocuments(
  documents: IndexedDocument[] | null,
  ids: readonly string[],
  now = Date.now(),
  limit = maxSelectedDocuments,
): IndexedDocument[] {
  if (!documents || !ids.length) return [];
  const byId = new Map<string, IndexedDocument>();
  for (const document of documents) {
    if (!byId.has(document.id)) byId.set(document.id, document);
  }
  const result: IndexedDocument[] = [];
  const seen = new Set<string>();
  for (const id of ids) {
    if (result.length >= limit) break;
    if (seen.has(id)) continue;
    const document = byId.get(id);
    if (!document || document.status !== "ready" || isDocumentExpired(document, now))
      continue;
    seen.add(id);
    result.push(document);
  }
  return result;
}

export function normalizeDocumentSelection(
  selection: DocumentSelection,
  documents: IndexedDocument[] | null,
  now = Date.now(),
  limit = maxSelectedDocuments,
): DocumentSelection {
  if (!documents) return { selected: [], pending: [] };
  const byId = new Map<string, IndexedDocument>();
  for (const document of documents) {
    if (!byId.has(document.id)) byId.set(document.id, document);
  }
  const selected: string[] = [];
  const pending: string[] = [];
  const addSelected = (id: string) => {
    if (selected.length >= limit || selected.includes(id)) return;
    selected.push(id);
  };
  for (const id of selection.selected) {
    if (selected.length >= limit) break;
    const document = byId.get(id);
    if (!document || document.status !== "ready" || isDocumentExpired(document, now))
      continue;
    addSelected(id);
  }
  for (const id of selection.pending) {
    if (selected.includes(id) || pending.includes(id)) continue;
    const document = byId.get(id);
    if (!document || isDocumentExpired(document, now)) continue;
    if (document.status === "ready") addSelected(id);
    else if (document.status === "queued" || document.status === "indexing") {
      if (selected.length + pending.length >= limit) continue;
      pending.push(id);
    }
  }
  return { selected, pending };
}

export function withUploadedDocument(
  selection: DocumentSelection,
  uploaded: IndexedDocument | null,
  documents: IndexedDocument[] | null,
  now = Date.now(),
  limit = maxSelectedDocuments,
): DocumentSelection {
  const normalized = normalizeDocumentSelection(selection, documents, now, limit);
  if (!uploaded || isDocumentExpired(uploaded, now)) return normalized;
  if (normalized.selected.includes(uploaded.id) || normalized.pending.includes(uploaded.id))
    return normalized;
  if (uploaded.status === "ready") {
    if (normalized.selected.length >= limit) return normalized;
    return { ...normalized, selected: [...normalized.selected, uploaded.id] };
  }
  if (uploaded.status === "queued" || uploaded.status === "indexing") {
    if (normalized.selected.length + normalized.pending.length >= limit)
      return normalized;
    return { ...normalized, pending: [...normalized.pending, uploaded.id] };
  }
  return normalized;
}

export function upsertDocument(
  documents: IndexedDocument[] | null,
  document: IndexedDocument,
): IndexedDocument[] {
  const current = documents ?? [];
  const index = current.findIndex((item) => item.id === document.id);
  if (index === -1) return [document, ...current];
  const next = current.slice();
  next[index] = document;
  return next;
}

export function remainingActiveSlots(
  documents: Pick<IndexedDocument, "expiresAt">[] | null,
  config: DocumentConfig | null,
  now = Date.now(),
) {
  const limits = effectiveDocumentLimits(config);
  const active = (documents ?? []).filter(
    (document) => !isDocumentExpired(document, now),
  ).length;
  return Math.max(0, limits.maxActiveDocuments - active);
}

export function buildRagSelectionBody(
  enabled: boolean,
  consent: boolean,
  documents: IndexedDocument[] | null,
  selection: DocumentSelection,
  preferredStrategy: RetrievalStrategy,
  now = Date.now(),
): RagSelectionBody | null {
  if (!enabled || !consent || !documents) return null;
  const normalized = normalizeDocumentSelection(selection, documents, now);
  const selected = selectedReadyDocuments(documents, normalized.selected, now);
  if (!selected.length) return null;
  const strategy = effectiveDocumentStrategies(selected, preferredStrategy);
  if (!strategy) return null;
  return {
    ragDocumentIds: selected.map((document) => document.id),
    ragStrategy: strategy,
    acceptProcessing: true,
  };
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

export function documentLimitMessage(
  code: string | undefined,
  config: DocumentConfig | null = null,
  now = Date.now(),
): string | null {
  const limits = effectiveDocumentLimits(config);
  if (code === "daily_page_limit")
    return `Daily page limit reached (${limits.maxPagesPerDay} pages per day). ${dailyResetMessage(now)}`;
  if (code === "daily_upload_limit")
    return `Daily upload limit reached (${limits.maxUploadsPerDay} uploads per day). ${dailyResetMessage(now)}`;
  if (code === "active_document_limit")
    return `You can keep ${limits.maxActiveDocuments} active PDFs at a time. Delete one, then try again.`;
  if (code === "too_many_pages")
    return `This PDF exceeds the ${limits.maxPages}-page limit. Choose a PDF with ${limits.maxPages} pages or fewer.`;
  if (code === "pdf_too_large")
    return `This PDF exceeds the ${formatMiB(limits.maxUploadBytes)} upload limit.`;
  if (code === "invalid_pdf")
    return "This file isn't a valid PDF. Choose a single PDF file and try again.";
  return null;
}
