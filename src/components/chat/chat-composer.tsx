import {
  ArrowUp,
  Check,
  ChevronDown,
  Paperclip,
  Search,
  Sparkles,
  Square,
  X,
} from "lucide-react";
import Image from "next/image";
import { useRef, useState } from "react";
import {
  commonDocumentStrategies,
  documentFailureMessage,
  effectiveDocumentLimits,
  formatMiB,
  isDocumentExpired,
  maxSelectedDocuments,
  retrievalStrategies,
  type DocumentConfig,
  type IndexedDocument,
  type DocumentUploadItem,
  type RetrievalStrategy,
} from "@/lib/documents";

const documentStatusLabels: Record<IndexedDocument["status"], string> = {
  queued: "Queued",
  indexing: "Indexing",
  ready: "Ready",
  failed: "Failed",
};

function expiryLabel(expiresAt: string, now: number) {
  const timestamp = Date.parse(expiresAt);
  if (!Number.isFinite(timestamp)) return "Expiry unavailable";
  const formatted = new Date(timestamp).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
  if (now > 0 && timestamp <= now) return `Expired ${formatted}`;
  if (now <= 0) return `Expires ${formatted}`;
  const totalMinutes = Math.max(1, Math.ceil((timestamp - now) / 60_000));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `Expires ${formatted} (${hours > 0 ? `${hours}h ${minutes}m` : `${minutes}m`} left)`;
}

// Adapted from Vercel chatbot (Apache-2.0), components/chat/{greeting,suggested-actions,multimodal-input}.tsx.
export type ChatComposerProps = {
  value: string;
  onChange: (value: string) => void;
  onSend: () => void;
  onStop: () => void;
  busy: boolean;
  disabled?: boolean;
  editing?: boolean;
  onCancelEdit?: () => void;
  models: { id: string; name: string }[];
  modelId: string;
  onModelChange: (id: string) => void;
  attachments: {
    id: string;
    name: string;
    contentType: string;
    size: number;
    url: string;
  }[];
  uploading?: boolean;
  onUpload: (files: File[]) => void;
  onRemoveAttachment: (id: string) => void;
  ragEnabled: boolean;
  onRagEnabledChange: (enabled: boolean) => void;
  documentConfig: DocumentConfig | null;
  ragConsentAccepted: boolean;
  onRagConsentChange: (accepted: boolean) => void;
  ragSelectedDocuments: IndexedDocument[];
  ragDocuments: IndexedDocument[] | null;
  ragUploadQueue: DocumentUploadItem[];
  ragDocumentsError: string;
  ragNow: number;
  ragDeletingId: string;
  ragStrategy: RetrievalStrategy;
  onRagStrategyChange: (strategy: RetrievalStrategy) => void;
  onRagRetry: () => void;
  onRagSelect: (id: string) => void;
  onRagDelete: (id: string) => void;
  ragUploading: boolean;
  ragError: string;
  onRagUpload: (files: File[]) => void;
  onClearRagDocument: () => void;
};

export function ChatComposer(props: ChatComposerProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const ragFileRef = useRef<HTMLInputElement>(null);
  const config = props.documentConfig;
  const limits = effectiveDocumentLimits(config);
  const uploadLimit =
    config?.enabled
      ? `${formatMiB(limits.maxUploadBytes)} and ${limits.maxPages} pages`
      : "";
  const pagesLeftToday =
    limits.remainingPagesToday !== null
      ? ` (${limits.remainingPagesToday} left today)`
      : "";
  const uploadsLeftToday =
    limits.remainingUploadsToday !== null
      ? ` (${limits.remainingUploadsToday} left today)`
      : "";
  const pageBudget = config?.maxPagesPerDay
    ? ` ${limits.maxPagesPerDay} pages per day${pagesLeftToday};`
    : "";
  const documentLimits =
    config?.enabled
      ? `PDFs up to ${uploadLimit};${pageBudget} ${limits.maxActiveDocuments} active PDFs; ${limits.maxUploadsPerDay} uploads per day${uploadsLeftToday}; stored ${limits.retentionHours} hours. Daily limits reset at 00:00 UTC.`
      : "";
  const ragDescription = props.ragEnabled
    ? `Document chat is on. Pick up to ${maxSelectedDocuments} ready PDFs and a shared strategy below.`
    : !props.documentConfig
      ? "Document chat status is unavailable. Regular chat and file uploads stay available."
      : !props.documentConfig.enabled
        ? "Document chat is unavailable. Regular chat and file uploads stay available."
        : props.attachments.length || props.uploading
          ? "Remove regular attachments before enabling document chat."
          : "Off by default. Regular chat and file uploads stay unchanged.";
  const selectedDocuments = props.ragSelectedDocuments;
  const selectionReady =
    selectedDocuments.length > 0 &&
    selectedDocuments.every(
      (document) =>
        document.status === "ready" &&
        !isDocumentExpired(document, props.ragNow),
    );
  const strategies = commonDocumentStrategies(selectedDocuments);
  const strategyReady =
    selectionReady && strategies.includes(props.ragStrategy);
  const selectedTitle = selectedDocuments.length
    ? selectedDocuments.map((document) => document.name).join(", ")
    : undefined;
  const selectedLabel =
    selectedDocuments.length === 0
      ? "No PDFs selected"
      : selectedDocuments.length === 1
        ? selectedDocuments[0]!.name
        : `${selectedDocuments.length} PDFs selected: ${selectedDocuments
            .map((document) => document.name)
            .join(", ")}`;
  const ragStatusError = props.ragError;
  const ragStatus = props.ragUploading
    ? "Uploading PDFs…"
    : !selectedDocuments.length
      ? props.ragConsentAccepted
        ? `Choose PDFs to upload, or select ready PDFs below (up to ${maxSelectedDocuments} selected; ${uploadLimit} max each).`
        : "Read the notice and consent before uploading or sending a PDF."
      : !selectionReady
        ? "Selected PDFs must all be ready and unexpired."
        : !strategies.length
          ? "These PDFs have no common ready retrieval strategy."
          : !strategyReady
            ? "Choose a strategy available on every selected PDF."
            : selectedDocuments.length === 1
              ? "Ready to answer questions from this PDF."
              : `Ready to answer questions from ${selectedDocuments.length} PDFs.`;
  const canSend = Boolean(
    (props.value.trim() || (!props.ragEnabled && props.attachments.length)) &&
    props.modelId &&
    !props.disabled &&
    !props.uploading &&
    !props.ragUploading &&
    !props.ragDeletingId &&
    (!props.ragEnabled ||
      (strategyReady && props.ragConsentAccepted)),
  );

  return (
    <form
      className="rounded-2xl border border-border/30 bg-card/70 shadow-[var(--shadow-composer)] transition-shadow duration-300 focus-within:shadow-[var(--shadow-composer-focus)]"
      onSubmit={(event) => {
        event.preventDefault();
        if (!props.busy && canSend) props.onSend();
      }}
    >
      <div className="flex min-h-11 items-center justify-between gap-3 border-b border-border/50 px-4 py-2">
        <div className="min-w-0">
          <label
            htmlFor="document-rag-toggle"
            className="cursor-pointer text-xs font-medium"
          >
            Use document RAG
          </label>
          <p
            id="document-rag-description"
            className="text-xs text-muted-foreground"
          >
            {ragDescription}
          </p>
          {config?.enabled && (
            <p
              id="document-rag-limits"
              className="text-xs text-muted-foreground"
            >
              Limits: {documentLimits}
            </p>
          )}
        </div>
        <input
          id="document-rag-toggle"
          type="checkbox"
          role="switch"
          checked={props.ragEnabled}
          onChange={(event) => props.onRagEnabledChange(event.target.checked)}
          disabled={
            props.disabled ||
            props.busy ||
            props.ragUploading ||
            Boolean(props.ragDeletingId) ||
            !props.documentConfig?.enabled ||
            (!props.ragEnabled &&
              Boolean(props.attachments.length || props.uploading))
          }
          aria-describedby={
            config?.enabled
              ? "document-rag-description document-rag-limits"
              : "document-rag-description"
          }
          className="relative h-6 w-11 shrink-0 cursor-pointer appearance-none rounded-full border border-border bg-muted transition-colors checked:border-foreground checked:bg-foreground before:absolute before:left-0.5 before:top-0.5 before:size-5 before:rounded-full before:bg-foreground before:content-[''] before:transition-transform checked:before:translate-x-5 checked:before:bg-background disabled:cursor-not-allowed"
        />
      </div>
      {props.ragEnabled && (
        <div className="flex max-h-[min(34dvh,20rem)] flex-col gap-2.5 overflow-y-auto overscroll-contain border-b border-border/50 px-3 py-2.5">
          <section
            aria-labelledby="document-rag-notice-heading"
            className="shrink-0"
          >
            <h2
              id="document-rag-notice-heading"
              className="text-xs font-medium"
            >
              Before using document chat
            </h2>
            <p
              id="document-rag-notice"
              className="mt-1 text-xs leading-relaxed text-muted-foreground"
            >
              Full PDFs are sent to LlamaParse for parsing. LlamaParse reports
              48-hour retention for uploaded source and cache files; KangGraph
              cannot guarantee deletion of provider copies. Extracted content,
              page crops, and your questions go to the configured LLM. Vector
              text and questions go to Cloudflare. KangGraph keeps stored PDFs,
              vectors, crops, and index for{" "}
              {limits.retentionHours} hours after upload, then cleans them up.
            </p>
          </section>
          <label
            htmlFor="document-rag-consent"
            className="flex shrink-0 items-start gap-2 text-xs"
          >
            <input
              id="document-rag-consent"
              type="checkbox"
              checked={props.ragConsentAccepted}
              onChange={(event) =>
                props.onRagConsentChange(event.currentTarget.checked)
              }
              disabled={
                props.disabled ||
                props.busy ||
                props.ragUploading ||
                Boolean(props.ragDeletingId)
              }
              aria-describedby="document-rag-notice"
              className="mt-0.5 size-4 shrink-0 accent-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
            />
            <span>
              I consent to sending this PDF to LlamaParse, its content and page
              crops and my questions to the configured LLM, and text vectors and
              questions to Cloudflare.
            </span>
          </label>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <div className="min-w-0 flex-1">
              <p
                className="truncate text-xs font-medium"
                title={selectedTitle}
              >
                {selectedLabel}
              </p>
              <p
                role={ragStatusError ? "alert" : "status"}
                aria-live={ragStatusError ? "assertive" : "polite"}
                className={`text-xs ${ragStatusError ? "text-destructive" : "text-muted-foreground"}`}
              >
                {ragStatusError || ragStatus}
              </p>
            </div>
            <button
              type="button"
              onClick={() => ragFileRef.current?.click()}
              disabled={
                props.disabled ||
                props.busy ||
                props.ragUploading ||
                !config?.enabled ||
                Boolean(props.ragDeletingId) ||
                !props.ragConsentAccepted
              }
              className="min-h-10 rounded-lg border border-border/60 px-3 text-xs font-medium hover:bg-muted disabled:opacity-50"
            >
              {props.ragUploading ? "Uploading…" : "Upload PDFs"}
            </button>
            {selectedDocuments.length > 0 && (
              <button
                type="button"
                onClick={props.onClearRagDocument}
                disabled={
                  props.disabled ||
                  props.busy ||
                  props.ragUploading ||
                  Boolean(props.ragDeletingId)
                }
                aria-label={
                  selectedDocuments.length === 1
                    ? `Deselect ${selectedDocuments[0]!.name}`
                    : "Deselect all selected PDFs"
                }
                className="min-h-10 rounded-lg px-3 text-xs text-muted-foreground hover:bg-muted disabled:opacity-50"
              >
                Deselect
              </button>
            )}
            <input
              ref={ragFileRef}
              type="file"
              multiple
              accept=".pdf,application/pdf"
              className="hidden"
              disabled={!props.ragConsentAccepted || !config?.enabled}
              onChange={(event) => {
                if (event.target.files?.length)
                  props.onRagUpload(Array.from(event.target.files));
                event.currentTarget.value = "";
              }}
            />
          </div>
          {props.ragUploadQueue.length > 0 && (
            <UploadQueue
              items={props.ragUploadQueue}
              documents={props.ragDocuments}
              now={props.ragNow}
              maxPages={limits.maxPages}
              maxUploadBytes={limits.maxUploadBytes}
            />
          )}
          <fieldset
            disabled={
              !selectionReady ||
              props.disabled ||
              props.busy ||
              props.ragUploading ||
              Boolean(props.ragDeletingId)
            }
            aria-describedby="document-rag-strategy-help"
            className={`shrink-0 rounded-lg border border-border/50 px-2.5 py-2 ${!selectionReady ? "opacity-75" : ""}`}
          >
            <legend className="text-xs font-medium">
              Retrieval strategy
            </legend>
            <div className="mt-1 flex flex-wrap gap-2">
              {retrievalStrategies.map((strategy) => {
                const available = strategies.includes(strategy);
                if (strategy === "hybrid" && !available) return null;
                return (
                  <label
                    key={strategy}
                    className={`flex min-h-9 items-center gap-1.5 rounded-lg border px-2.5 text-xs ${props.ragStrategy === strategy && available ? "border-foreground/60 bg-muted/60" : "border-border/50"} ${available ? "cursor-pointer" : "cursor-not-allowed opacity-50"}`}
                  >
                    <input
                      type="radio"
                      name="document-rag-strategy"
                      value={strategy}
                      checked={props.ragStrategy === strategy && available}
                      onChange={() => {
                        if (available) props.onRagStrategyChange(strategy);
                      }}
                      disabled={!selectionReady || !available}
                      className="size-3.5 accent-foreground"
                    />
                    <span>
                      {strategy === "kg"
                        ? "KG (default)"
                        : strategy === "vector"
                          ? "Vector"
                          : "Hybrid"}
                    </span>
                  </label>
                );
              })}
            </div>
            <p
              id="document-rag-strategy-help"
              className="mt-1 text-[11px] text-muted-foreground"
            >
              {!selectedDocuments.length
                ? "Select one or more ready PDFs to see strategies available on all of them."
                : !selectionReady
                  ? "Choose a strategy once every selected PDF is ready and unexpired."
                  : !strategies.length
                    ? "These PDFs have no common ready retrieval strategy."
                    : "KG is the default. Only strategies ready on every selected PDF can run."}
            </p>
          </fieldset>
          <DocumentLibrary
            documents={props.ragDocuments}
            error={props.ragDocumentsError}
            selectedIds={selectedDocuments.map((document) => document.id)}
            now={props.ragNow}
            maxPages={limits.maxPages}
            maxUploadBytes={limits.maxUploadBytes}
            disabled={Boolean(
              props.disabled ||
                props.busy ||
                props.ragUploading ||
                props.ragDeletingId,
            )}
            deletingId={props.ragDeletingId}
            onRetry={props.onRagRetry}
            onSelect={props.onRagSelect}
            onDelete={props.onRagDelete}
          />
        </div>
      )}
      {Boolean(!props.ragEnabled && (props.attachments.length || props.uploading)) && (
        <div className="flex flex-wrap gap-2 px-3 pt-3">
          {props.attachments.map((file) => (
            <div
              key={file.id}
              className="group relative h-20 w-20 overflow-hidden rounded-xl border bg-muted"
            >
              {file.contentType.startsWith("image/") ? (
                <Image
                  src={file.url}
                  alt={file.name}
                  width={80}
                  height={80}
                  unoptimized
                  className="size-full object-cover"
                />
              ) : (
                <span className="flex size-full items-center justify-center break-all p-2 text-xs">
                  {file.name}
                </span>
              )}
              <button
                type="button"
                aria-label={`Remove ${file.name}`}
                onClick={() => props.onRemoveAttachment(file.id)}
                className="absolute right-1 top-1 rounded-full bg-background p-1"
              >
                <X size={12} />
              </button>
            </div>
          ))}
          {props.uploading && (
            <span
              role="status"
              className="self-center text-xs text-muted-foreground"
            >
              Uploading…
            </span>
          )}
        </div>
      )}
      {props.editing && (
        <div className="flex items-center justify-between px-4 pt-2 text-xs text-muted-foreground">
          <span>Editing message</span>
          <button
            type="button"
            onClick={props.onCancelEdit}
            className="rounded-md px-2 py-1 hover:bg-muted"
          >
            Cancel
          </button>
        </div>
      )}
      <textarea
        aria-label="Message"
        value={props.value}
        onChange={(event) => props.onChange(event.target.value)}
        placeholder={props.editing ? "Edit your message…" : "Send a message..."}
        disabled={props.disabled}
        rows={2}
        className="block min-h-16 w-full resize-none bg-transparent px-4 pt-2.5 pb-1.5 text-[13px] leading-relaxed outline-none placeholder:text-muted-foreground/70 sm:min-h-20"
        onPaste={(event) => {
          const files = Array.from(event.clipboardData.files);
          if (!files.length) return;
          event.preventDefault();
          if (
            props.disabled ||
            props.busy ||
            props.uploading ||
            props.ragUploading
          )
            return;
          if (props.ragEnabled) props.onRagUpload(files);
          else props.onUpload(files);
        }}
        onKeyDown={(event) => {
          if (
            event.key === "Enter" &&
            !event.shiftKey &&
            !event.nativeEvent.isComposing
          ) {
            event.preventDefault();
            event.currentTarget.form?.requestSubmit();
          }
        }}
      />
      <div className="flex items-center justify-between gap-2 px-2 pb-2">
        <div className="flex min-w-0 items-center gap-1">
          {!props.ragEnabled && (
            <>
              <button
                type="button"
                aria-label="Attach files"
                title="Attach files"
                onClick={() => fileRef.current?.click()}
                disabled={props.disabled || props.busy || props.uploading}
                className="grid size-7 shrink-0 place-items-center rounded-lg border border-border/60 text-muted-foreground hover:bg-muted disabled:opacity-50"
              >
                <Paperclip size={14} />
              </button>
              <input
                ref={fileRef}
                type="file"
                multiple
                accept="image/png,image/jpeg,image/gif,image/webp,text/plain,application/pdf"
                className="hidden"
                onChange={(event) => {
                  if (event.target.files)
                    props.onUpload(Array.from(event.target.files));
                  event.currentTarget.value = "";
                }}
              />
            </>
          )}
          <ModelPicker
            models={props.models}
            modelId={props.modelId}
            onModelChange={props.onModelChange}
            disabled={props.disabled || props.busy || !props.models.length}
          />
        </div>
        {props.busy ? (
          <button
            type="button"
            onClick={props.onStop}
            aria-label="Stop generating"
            className="grid size-7 place-items-center rounded-xl bg-foreground text-background hover:opacity-85"
          >
            <Square size={13} fill="currentColor" />
          </button>
        ) : (
          <button
            type="submit"
            disabled={!canSend}
            aria-label="Send message"
            className="grid size-7 place-items-center rounded-xl bg-foreground text-background hover:opacity-85 disabled:bg-muted disabled:text-muted-foreground/70"
          >
            <ArrowUp size={16} />
          </button>
        )}
      </div>
    </form>
  );
}

function UploadQueue({
  items,
  documents,
  now,
  maxPages,
  maxUploadBytes,
}: {
  items: DocumentUploadItem[];
  documents: IndexedDocument[] | null;
  now: number;
  maxPages?: number;
  maxUploadBytes?: number;
}) {
  const completed = items.filter(
    (item) =>
      item.status === "uploaded" ||
      item.status === "duplicate" ||
      item.status === "failed",
  ).length;
  return (
    <section aria-labelledby="upload-queue-heading" className="shrink-0">
      <div className="flex items-center justify-between gap-2">
        <h3 id="upload-queue-heading" className="text-xs font-medium">
          Upload queue
        </h3>
        <span className="text-[11px] text-muted-foreground">
          {completed} of {items.length} done
        </span>
      </div>
      <ul
        aria-label="PDF upload queue"
        className="mt-1.5 flex max-h-32 flex-col gap-1 overflow-y-auto pr-1"
      >
        {items.map((item) => {
          const document = item.documentId
            ? (documents ?? []).find(
                (candidate) => candidate.id === item.documentId,
              )
            : undefined;
          const expired = document
            ? isDocumentExpired(document, now)
            : false;
          let failed = item.status === "failed";
          let statusText = item.message;
          if (item.status === "waiting") statusText = "Waiting";
          else if (item.status === "uploading")
            statusText = item.message || "Uploading…";
          else if (item.status === "duplicate")
            statusText = item.message || "Already in your PDFs.";
          else if (item.status === "uploaded") {
            if (document) {
              if (expired) statusText = "Expired";
              else if (document.status === "failed") {
                failed = true;
                statusText = documentFailureMessage(
                  document,
                  maxPages,
                  maxUploadBytes,
                );
              } else if (document.status === "ready") {
                statusText =
                  item.message === "Already in your PDFs."
                    ? item.message
                    : "Ready";
              } else {
                const label = documentStatusLabels[document.status];
                const detail = document.stage
                  ? `${label} · Stage: ${document.stage}`
                  : label;
                statusText =
                  item.message === "Already in your PDFs."
                    ? `${item.message} (${detail})`
                    : detail;
              }
            } else statusText = item.message || "Uploaded";
          } else if (!statusText) statusText = "Upload failed.";
          const progress =
            document &&
            !expired &&
            document.status !== "failed" &&
            document.status !== "ready" &&
            document.processedPages !== null &&
            document.totalPages !== null &&
            document.totalPages > 0
              ? Math.min(
                  Math.max(document.processedPages, 0),
                  document.totalPages,
                )
              : null;
          return (
            <li
              key={item.id}
              className="rounded-md border border-border/50 px-2 py-1.5"
            >
              <div className="flex items-start justify-between gap-2">
                <p
                  className="min-w-0 flex-1 truncate text-xs font-medium"
                  title={item.name}
                >
                  {item.name}
                </p>
                <p
                  role={failed ? "alert" : "status"}
                  className={`max-w-[65%] text-right text-[11px] ${failed ? "text-destructive" : "text-muted-foreground"}`}
                >
                  {statusText}
                </p>
              </div>
              {document && progress !== null && document.totalPages !== null && (
                <div className="mt-1">
                  <p className="text-[11px] text-muted-foreground">
                    Processed {document.processedPages} of {document.totalPages}{" "}
                    pages
                  </p>
                  <progress
                    aria-label={`${item.name} upload processing progress`}
                    value={progress}
                    max={document.totalPages ?? undefined}
                    className="mt-1 block h-1 w-full"
                  />
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function DocumentLibrary({
  documents,
  error,
  selectedIds,
  now,
  maxPages,
  maxUploadBytes,
  disabled,
  deletingId,
  onRetry,
  onSelect,
  onDelete,
}: {
  documents: IndexedDocument[] | null;
  error: string;
  selectedIds: string[];
  now: number;
  maxPages?: number;
  maxUploadBytes?: number;
  disabled: boolean;
  deletingId: string;
  onRetry: () => void;
  onSelect: (id: string) => void;
  onDelete: (id: string) => void;
}) {
  return (
    <section aria-labelledby="document-library-heading">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h3 id="document-library-heading" className="text-xs font-medium">
            Your PDFs
          </h3>
          <span className="text-[11px] text-muted-foreground">
            {selectedIds.length}/{maxSelectedDocuments} selected
          </span>
        </div>
        <button
          type="button"
          onClick={onRetry}
          disabled={disabled}
          className="min-h-8 rounded-md px-2 text-[11px] text-muted-foreground underline-offset-2 hover:bg-muted hover:underline disabled:opacity-50"
        >
          Refresh
        </button>
      </div>
      {error && (
        <p role="alert" className="mt-1 text-xs text-destructive">
          {error}
        </p>
      )}
      {documents === null ? (
        !error && (
          <p role="status" className="mt-1 text-xs text-muted-foreground">
            Loading your PDFs…
          </p>
        )
      ) : documents.length === 0 ? (
        <p className="mt-1 text-xs text-muted-foreground">
          No PDFs yet. Upload PDFs to start document chat.
        </p>
      ) : (
        <ul
          aria-label="Your PDFs"
          className="mt-1.5 flex max-h-36 flex-col gap-1.5 overflow-y-auto pr-1"
        >
          {documents.map((document) => {
            const expired = isDocumentExpired(document, now);
            const selected = selectedIds.includes(document.id);
            const progress =
              document.status !== "failed" &&
              document.status !== "ready" &&
              document.processedPages !== null &&
              document.totalPages !== null &&
              document.totalPages > 0
                ? Math.min(
                    Math.max(document.processedPages, 0),
                    document.totalPages,
                  )
                : null;
            const failure =
              !expired && document.status === "failed"
                ? documentFailureMessage(document, maxPages, maxUploadBytes)
                : "";
            return (
              <li
                key={document.id}
                className={`rounded-lg border px-2.5 py-2 ${
                  selected
                    ? "border-foreground/60 bg-muted/60"
                    : "border-border/50"
                }`}
              >
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <p
                      className="truncate text-xs font-medium"
                      title={document.name}
                    >
                      {document.name}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {expired
                        ? "Expired"
                        : documentStatusLabels[document.status]}
                      {!expired && document.stage
                        ? ` · Stage: ${document.stage}`
                        : ""}
                    </p>
                    {progress !== null && (
                      <div className="mt-1">
                        <p className="text-xs text-muted-foreground">
                          Processed {document.processedPages} of{" "}
                          {document.totalPages} pages
                        </p>
                        <progress
                          aria-label={`${document.name} processing progress`}
                          value={progress}
                          max={document.totalPages ?? undefined}
                          className="mt-1 block h-1 w-full"
                        />
                      </div>
                    )}
                    {failure && (
                      <p
                        role="alert"
                        className="mt-1 text-xs text-destructive"
                      >
                        {failure}
                      </p>
                    )}
                    <p className="mt-1 text-[11px] text-muted-foreground">
                      {expiryLabel(document.expiresAt, now)}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    {!expired && document.status === "ready" && (
                      <button
                        type="button"
                        aria-pressed={selected}
                        title={
                          selected
                            ? `Deselect ${document.name}`
                            : `Select ${document.name}`
                        }
                        onClick={() => onSelect(document.id)}
                        disabled={disabled}
                        className="min-h-8 rounded-md border border-border/60 px-2 text-[11px] font-medium hover:bg-muted disabled:opacity-60"
                      >
                        {selected ? "Selected" : "Use for chat"}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onDelete(document.id)}
                      disabled={disabled || deletingId === document.id}
                      aria-label={`Delete ${document.name}`}
                      className="min-h-8 rounded-md px-2 text-[11px] text-muted-foreground hover:bg-muted hover:text-destructive disabled:opacity-50"
                    >
                      {deletingId === document.id ? "Deleting…" : "Delete"}
                    </button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export function ChatGreeting() {
  return (
    <section className="flex flex-col items-center px-4 text-center">
      <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">
        What can I help with?
      </h1>
      <p className="mt-3 text-sm text-muted-foreground">
        Ask a question, write code, or explore ideas.
      </p>
    </section>
  );
}

function ModelPicker({
  models,
  modelId,
  onModelChange,
  disabled,
}: Pick<
  ChatComposerProps,
  "models" | "modelId" | "onModelChange" | "disabled"
>) {
  const dialog = useRef<HTMLDialogElement>(null);
  const searchField = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const selected = models.find((model) => model.id === modelId);
  const matching = models.filter((model) =>
    `${model.name} ${model.id}`
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  const choose = (id: string) => {
    onModelChange(id);
    dialog.current?.close();
  };
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-label="Select model"
        disabled={disabled}
        onClick={() => {
          setQuery("");
          dialog.current?.showModal();
          searchField.current?.focus();
        }}
        className="flex h-7 min-w-0 max-w-[200px] items-center gap-1.5 rounded-lg px-2 text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
      >
        <Sparkles size={13} className="shrink-0" />
        <span className="truncate">
          {selected?.name ?? "No models available"}
        </span>
        <ChevronDown size={12} className="shrink-0" />
      </button>
      <dialog
        ref={dialog}
        aria-label="Model picker"
        onClick={(event) => {
          if (event.target === event.currentTarget) dialog.current?.close();
        }}
        className="fixed inset-0 m-auto w-[min(450px,calc(100%-2rem))] overflow-hidden rounded-xl border bg-card p-0 text-foreground shadow-xl backdrop:bg-black/35"
      >
        <div>
          <div className="flex items-center gap-2 border-b px-3">
            <Search size={16} className="text-muted-foreground" />
            <input
              ref={searchField}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              aria-label="Search models"
              placeholder="Search models..."
              className="min-w-0 flex-1 bg-transparent px-1 py-3 text-sm outline-none"
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  if (matching.length === 1) choose(matching[0].id);
                }
              }}
            />
            <button
              type="button"
              aria-label="Close model picker"
              className="rounded p-1 text-muted-foreground hover:bg-muted"
              onClick={() => dialog.current?.close()}
            >
              <X size={16} />
            </button>
          </div>
          <div className="max-h-[min(320px,50vh)] overflow-auto p-1.5">
            <p className="px-2 py-1 text-xs text-muted-foreground">Google</p>
            {matching.map((model) => (
              <button
                key={model.id}
                type="button"
                aria-current={model.id === modelId ? "true" : undefined}
                onClick={() => choose(model.id)}
                className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-sm hover:bg-muted focus-visible:bg-muted"
              >
                <Sparkles
                  size={14}
                  className="shrink-0 text-muted-foreground"
                />
                <span className="min-w-0 flex-1 truncate">{model.name}</span>
                {model.id === modelId && <Check size={14} />}
              </button>
            ))}
            {!matching.length && (
              <p className="p-3 text-sm text-muted-foreground">
                No models found.
              </p>
            )}
          </div>
        </div>
      </dialog>
    </>
  );
}

const suggestions = [
  "What are the advantages of using Next.js?",
  "Write code to demonstrate Dijkstra's algorithm",
  "Help me write an essay about Silicon Valley",
  "What is the weather in San Francisco?",
];

const pdfSuggestions = [
  "Summarize this PDF",
  "What are the key takeaways?",
  "Explain the main concepts in this document",
  "List the important facts and figures",
];

function SuggestionButtons({
  items,
  label,
  onSuggest,
  disabled,
}: {
  items: string[];
  label: string;
  onSuggest: (text: string) => void;
  disabled: boolean;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="mb-2 flex gap-2 overflow-x-auto pb-1 sm:grid sm:grid-cols-2 sm:overflow-visible"
    >
      {items.map((item) => (
        <button
          key={item}
          type="button"
          disabled={disabled}
          onClick={() => onSuggest(item)}
          className="shrink-0 rounded-xl border border-border/50 bg-card/30 px-3.5 py-2.5 text-left text-xs text-muted-foreground transition-colors hover:bg-card hover:text-foreground disabled:opacity-50 sm:p-3.5 sm:text-[13px]"
        >
          {item}
        </button>
      ))}
    </div>
  );
}

export function SuggestedActions({
  onSuggest,
  disabled,
}: {
  onSuggest: (text: string) => void;
  disabled: boolean;
}) {
  return (
    <SuggestionButtons
      items={suggestions}
      label="Suggested questions"
      onSuggest={onSuggest}
      disabled={disabled}
    />
  );
}

export function PdfSuggestedActions({
  onSuggest,
  disabled,
}: {
  onSuggest: (text: string) => void;
  disabled: boolean;
}) {
  return (
    <SuggestionButtons
      items={pdfSuggestions}
      label="Suggested PDF questions"
      onSuggest={onSuggest}
      disabled={disabled}
    />
  );
}
