/* Adapted from Vercel AI Chatbot (Apache-2.0), components/chat/messages.tsx and message.tsx. */
import type { UIMessage } from "ai";
import {
  ArrowDown,
  Check,
  CloudSun,
  Copy,
  FileText,
  Pencil,
  RotateCcw,
  ThumbsDown,
  ThumbsUp,
  X,
} from "lucide-react";
import Image from "next/image";
import type { ReactNode } from "react";
import { useEffect, useId, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  resolveCitationSource,
  resolveFileUrl as defaultResolveFileUrl,
  sourceLabel,
  type ResolvedCropSource,
  type ResolvedSource,
} from "@/lib/api";

export type ChatTranscriptProps = {
  messages: UIMessage[];
  status: "submitted" | "streaming" | "ready" | "error";
  pendingLabel?: string;
  error?: string;
  readOnly?: boolean;
  votes?: Record<string, "up" | "down">;
  onEdit?: (message: UIMessage) => void;
  onRegenerate?: (id?: string) => void;
  onVote?: (id: string, vote: "up" | "down") => void;
  resolveFileUrl?: (url: string) => string | null;
  resolveSourceUrl?: (url: string, title?: string) => ResolvedSource | null;
  streamingSources?: ResolvedSource[];
  children?: ReactNode;
};

function uniqueSources(sources: ResolvedSource[]) {
  const seen = new Set<string>();
  return sources.filter((source) => {
    const key = source.kind === "crop" ? source.cropUrl : source.pdfUrl;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function SourceThumbnail({ src }: { src: string }) {
  const [failed, setFailed] = useState(false);
  if (failed)
    return (
      <span
        aria-hidden="true"
        className="grid h-16 w-12 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground"
      >
        <FileText size={16} />
      </span>
    );
  return (
    <Image
      src={src}
      alt=""
      width={48}
      height={64}
      unoptimized
      onError={() => setFailed(true)}
      className="h-16 w-12 shrink-0 rounded-lg bg-muted object-cover"
    />
  );
}

function SourceStrip({
  sources,
  onOpen,
}: {
  sources: ResolvedSource[];
  onOpen: (source: ResolvedCropSource) => void;
}) {
  if (!sources.length) return null;
  return (
    <div
      role="group"
      aria-label="Sources"
      className="flex w-full flex-wrap items-center gap-2"
    >
      {sources.map((source, index) =>
        source.kind === "crop" ? (
          <button
            key={`crop-${source.cropUrl}-${index}`}
            type="button"
            onClick={() => onOpen(source)}
            aria-label={`Open source image preview for ${sourceLabel(source)}`}
            className="flex max-w-full items-center gap-2 rounded-xl border bg-card p-1.5 pr-3 text-left text-xs font-medium transition-colors hover:bg-muted"
          >
            <SourceThumbnail src={source.cropUrl} />
            <span className="flex min-w-0 flex-col">
              <span className="truncate">{sourceLabel(source)}</span>
              <span className="text-[11px] font-normal text-muted-foreground">
                View source
              </span>
            </span>
          </button>
        ) : (
          <a
            key={`pdf-${source.pdfUrl}-${index}`}
            href={source.pdfUrl}
            target="_blank"
            rel="noreferrer"
            aria-label={`Open PDF for ${sourceLabel(source)} in a new tab`}
            className="inline-flex max-w-full rounded-full border bg-card px-2.5 py-1 text-xs font-medium underline-offset-2 hover:underline"
          >
            {sourceLabel(source)}
          </a>
        ),
      )}
    </div>
  );
}

export function ChatTranscript({
  messages,
  status,
  pendingLabel,
  error,
  readOnly = false,
  votes = {},
  onEdit,
  onRegenerate,
  onVote,
  resolveFileUrl,
  resolveSourceUrl,
  streamingSources,
  children,
}: ChatTranscriptProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const previewDialog = useRef<HTMLDialogElement>(null);
  const followBottom = useRef(true);
  const [showBottom, setShowBottom] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const [preview, setPreview] = useState<ResolvedCropSource | null>(null);
  const [previewError, setPreviewError] = useState(false);
  const previewTitleId = useId();
  const fileResolver = resolveFileUrl ?? defaultResolveFileUrl;
  const sourceResolver = resolveSourceUrl ?? resolveCitationSource;
  const openPreview = (source: ResolvedCropSource) => {
    setPreviewError(false);
    setPreview(source);
    if (!previewDialog.current?.open) previewDialog.current?.showModal();
  };
  useEffect(() => {
    const node = scrollRef.current;
    if (!node) return;
    const update = () => {
      followBottom.current =
        node.scrollHeight - node.scrollTop - node.clientHeight <= 80;
      setShowBottom(!followBottom.current);
    };
    node.addEventListener("scroll", update, { passive: true });
    return () => node.removeEventListener("scroll", update);
  }, []);
  useEffect(() => {
    const node = scrollRef.current;
    if (node && (followBottom.current || status === "submitted"))
      node.scrollTop = node.scrollHeight;
  }, [messages, status]);

  return (
    <section className="relative flex min-h-0 flex-1 bg-background">
      <div ref={scrollRef} className="absolute inset-0 overflow-y-auto">
        {messages.length === 0 ? (
          <div className="flex min-h-full items-center justify-center">
            {children}
          </div>
        ) : (
          <div className="mx-auto flex min-h-full w-full max-w-4xl flex-col gap-5 px-4 py-6 md:gap-7 md:px-6">
            {messages.map((message, index) => {
              const user = message.role === "user";
              const text = message.parts
                .filter((p) => p.type === "text")
                .map((p) => p.text)
                .join("\n");
              const streaming =
                status === "streaming" && index === messages.length - 1;
              const persistedSources = uniqueSources(
                message.parts.flatMap((part) => {
                  if (part.type !== "source-url") return [];
                  const source = sourceResolver(part.url, part.title);
                  return source ? [source] : [];
                }),
              );
              const showStreamingSources =
                (streaming ||
                  (status === "submitted" && index === messages.length - 1)) &&
                !persistedSources.length &&
                Boolean(streamingSources?.length);
              const sources = showStreamingSources
                ? uniqueSources(streamingSources ?? [])
                : persistedSources;
              return (
                <article
                  key={message.id}
                  className={`group/message flex w-full max-w-[95%] flex-col gap-2 ${user ? "ml-auto items-end" : "items-start"}`}
                >
                  <div
                    className={`flex w-full min-w-0 flex-col gap-3 ${user ? "items-end" : "items-start"}`}
                  >
                    {!user && sources.length > 0 && (
                      <SourceStrip sources={sources} onOpen={openPreview} />
                    )}
                    {message.parts.map((part, i) => {
                      if (part.type === "source-url") return null;
                      if (part.type === "text" && part.text.trim())
                        return user ? (
                          <div
                            key={i}
                            className="w-fit max-w-[min(85%,56ch)] whitespace-pre-wrap break-words rounded-2xl rounded-br-lg border border-border/30 bg-secondary px-3.5 py-2 text-[13px] leading-[1.65]"
                          >
                            {part.text}
                          </div>
                        ) : (
                          <div
                            key={i}
                            className="chat-markdown w-full min-w-0 break-words text-[14px] leading-[1.65]"
                          >
                            <ReactMarkdown
                              remarkPlugins={[remarkGfm]}
                              skipHtml
                              components={{
                                a: ({ href, children: content }) => (
                                  <a
                                    href={
                                      href?.startsWith("https://") ||
                                      href?.startsWith("http://")
                                        ? href
                                        : undefined
                                    }
                                    rel="noreferrer"
                                    target="_blank"
                                    className="underline"
                                  >
                                    {content}
                                  </a>
                                ),
                                img: () => null,
                              }}
                            >
                              {part.text}
                            </ReactMarkdown>
                          </div>
                        );
                      if (part.type === "reasoning" && part.text.trim())
                        return (
                          <details
                            key={i}
                            open={streaming}
                            className="text-sm text-muted-foreground"
                          >
                            <summary className="cursor-pointer">
                              {streaming ? "Thinking…" : "Thought process"}
                            </summary>
                            <div className="whitespace-pre-wrap pt-2">
                              {part.text}
                            </div>
                          </details>
                        );
                      if (
                        (part.type === "tool-getWeather" ||
                          part.type === "tool-weather") &&
                        "output" in part &&
                        part.output &&
                        typeof part.output === "object"
                      ) {
                        const forecast = part.output as {
                          available?: boolean;
                          city?: string;
                          temperature_2m?: number;
                        };
                        return (
                          <div
                            key={i}
                            className="flex items-center gap-3 rounded-xl border bg-card px-4 py-3 text-sm"
                          >
                            <CloudSun
                              size={22}
                              className="text-muted-foreground"
                            />
                            {forecast.available &&
                            typeof forecast.temperature_2m === "number" ? (
                              <div>
                                <p className="font-medium">{forecast.city}</p>
                                <p className="text-muted-foreground">
                                  {forecast.temperature_2m} °C
                                </p>
                              </div>
                            ) : (
                              "Weather unavailable"
                            )}
                          </div>
                        );
                      }
                      if (part.type.startsWith("tool-"))
                        return (
                          <details
                            key={i}
                            className="w-full rounded-xl border bg-card p-3 text-sm"
                          >
                            <summary className="cursor-pointer">
                              {part.type.replace("tool-", "Tool: ")}
                            </summary>
                            <pre className="overflow-auto whitespace-pre-wrap pt-2">
                              {"output" in part
                                ? JSON.stringify(part.output, null, 2)
                                : "Tool activity"}
                            </pre>
                          </details>
                        );
                      if (part.type === "file") {
                        const url = fileResolver(part.url);
                        return (
                          <div
                            key={i}
                            className="rounded-lg border px-3 py-2 text-sm"
                          >
                            {url ? (
                              <a
                                href={url}
                                className="underline"
                                download={part.filename}
                              >
                                {part.filename ?? "Attachment"}
                              </a>
                            ) : (
                              (part.filename ?? "Attachment")
                            )}
                          </div>
                        );
                      }
                      return null;
                    })}
                  </div>
                  {!streaming && (
                    <div
                      className={`flex items-center gap-1 opacity-0 transition-opacity group-hover/message:opacity-100 focus-within:opacity-100 ${user ? "justify-end" : ""}`}
                    >
                      <button
                        aria-label="Copy message"
                        title="Copy"
                        className="rounded p-1.5 text-muted-foreground hover:text-foreground focus-visible:opacity-100"
                        onClick={() => {
                          void navigator.clipboard.writeText(text).then(() => {
                            setCopied(message.id);
                            setTimeout(() => setCopied(null), 1200);
                          });
                        }}
                      >
                        {copied === message.id ? (
                          <Check size={15} />
                        ) : (
                          <Copy size={15} />
                        )}
                      </button>
                      {user && !readOnly && onEdit && (
                        <button
                          aria-label="Edit message"
                          title="Edit"
                          className="rounded p-1.5 text-muted-foreground hover:text-foreground"
                          onClick={() => onEdit(message)}
                        >
                          <Pencil size={15} />
                        </button>
                      )}
                      {!user && !readOnly && (
                        <>
                          <button
                            aria-label="Regenerate response"
                            title="Regenerate"
                            className="rounded p-1.5 text-muted-foreground hover:text-foreground"
                            onClick={() => onRegenerate?.(message.id)}
                          >
                            <RotateCcw size={15} />
                          </button>
                          <button
                            aria-label="Upvote"
                            aria-pressed={votes[message.id] === "up"}
                            className="rounded p-1.5 text-muted-foreground hover:text-foreground"
                            onClick={() => onVote?.(message.id, "up")}
                          >
                            <ThumbsUp size={15} />
                          </button>
                          <button
                            aria-label="Downvote"
                            aria-pressed={votes[message.id] === "down"}
                            className="rounded p-1.5 text-muted-foreground hover:text-foreground"
                            onClick={() => onVote?.(message.id, "down")}
                          >
                            <ThumbsDown size={15} />
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
            {status === "submitted" &&
              messages.at(-1)?.role !== "assistant" &&
              Boolean(streamingSources?.length) && (
                <div className="flex w-full max-w-[95%] flex-col items-start gap-2">
                  <SourceStrip
                    sources={uniqueSources(streamingSources ?? [])}
                    onOpen={openPreview}
                  />
                </div>
              )}
            {status === "submitted" && (
              <div className="animate-pulse text-sm text-muted-foreground">
                {pendingLabel ?? "Thinking…"}
              </div>
            )}
          </div>
        )}
      </div>
      {error && (
        <div className="absolute inset-x-2 bottom-1 z-10 mx-auto flex w-fit max-w-[calc(100%-1rem)] items-center gap-3 rounded-lg border bg-card px-3 py-2 shadow-sm">
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
          {status === "error" && !readOnly && onRegenerate && (
            <button
              onClick={() => onRegenerate()}
              className="shrink-0 text-xs font-medium underline"
            >
              Retry
            </button>
          )}
        </div>
      )}
      {showBottom && !error && (
        <button
          aria-label="Scroll to bottom"
          onClick={() =>
            scrollRef.current?.scrollTo({
              top: scrollRef.current.scrollHeight,
              behavior: "smooth",
            })
          }
          className="absolute bottom-4 left-1/2 -translate-x-1/2 rounded-full border bg-card px-3 py-2 shadow"
        >
          <ArrowDown size={16} />
        </button>
      )}
      <dialog
        ref={previewDialog}
        aria-labelledby={previewTitleId}
        onClose={() => {
          setPreview(null);
          setPreviewError(false);
        }}
        onClick={(event) => {
          if (event.target === event.currentTarget)
            previewDialog.current?.close();
        }}
        className="fixed inset-0 m-auto max-h-[90dvh] w-[min(720px,calc(100%-2rem))] overflow-hidden rounded-xl border bg-card p-0 text-foreground shadow-xl backdrop:bg-black/45"
      >
        {preview && (
          <div className="flex max-h-[90dvh] flex-col">
            <header className="flex min-h-12 items-center justify-between gap-3 border-b px-4 py-2">
              <h2 id={previewTitleId} className="text-sm font-semibold">
                {sourceLabel(preview)}
              </h2>
              <button
                type="button"
                onClick={() => previewDialog.current?.close()}
                aria-label="Close source preview"
                className="grid size-8 place-items-center rounded-md hover:bg-muted"
              >
                <X size={16} />
              </button>
            </header>
            <div className="min-h-0 flex-1 overflow-auto bg-muted/40 p-4">
              {previewError ? (
                <p role="alert" className="text-sm text-destructive">
                  Could not load this page image. Open the original PDF below.
                </p>
              ) : (
                <Image
                  src={preview.cropUrl}
                  alt={`Source image for ${sourceLabel(preview)}`}
                  width={1200}
                  height={1600}
                  unoptimized
                  onError={() => setPreviewError(true)}
                  className="mx-auto h-auto max-h-[65dvh] w-auto max-w-full rounded-lg border bg-card object-contain"
                />
              )}
            </div>
            <footer className="flex flex-wrap items-center justify-between gap-2 border-t px-4 py-3 text-xs">
              <span className="text-muted-foreground">
                {sourceLabel(preview)} source image
              </span>
              <a
                href={preview.pdfUrl}
                target="_blank"
                rel="noreferrer"
                className="font-medium underline underline-offset-2"
              >
                Open original PDF (page {preview.page})
              </a>
            </footer>
          </div>
        )}
      </dialog>
    </section>
  );
}
