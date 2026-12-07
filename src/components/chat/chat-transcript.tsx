/* Adapted from Vercel AI Chatbot (Apache-2.0), components/chat/messages.tsx and message.tsx. */
import type { UIMessage } from "ai";
import {
  ArrowDown,
  Check,
  CloudSun,
  Copy,
  Pencil,
  RotateCcw,
  ThumbsDown,
  ThumbsUp,
} from "lucide-react";
import type { ReactNode } from "react";
import { useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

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
  resolveSourceUrl?: (url: string) => string | null;
  children?: ReactNode;
};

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
  children,
}: ChatTranscriptProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const followBottom = useRef(true);
  const [showBottom, setShowBottom] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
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
              return (
                <article
                  key={message.id}
                  className={`group/message flex w-full max-w-[95%] flex-col gap-2 ${user ? "ml-auto items-end" : "items-start"}`}
                >
                  <div
                    className={`flex w-full min-w-0 flex-col gap-3 ${user ? "items-end" : "items-start"}`}
                  >
                    {message.parts.map((part, i) => {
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
                      if (part.type === "source-url") {
                        const url = resolveSourceUrl?.(part.url);
                        const page = url?.match(/#page=([1-9]\d{0,5})$/)?.[1];
                        if (!url || !page) return null;
                        return (
                          <a
                            key={i}
                            href={url}
                            target="_blank"
                            rel="noreferrer"
                            aria-label={`Open PDF page ${page} in a new tab`}
                            className="inline-flex max-w-full rounded-full border bg-card px-2.5 py-1 text-xs font-medium underline-offset-2 hover:underline"
                          >
                            Page {page}
                          </a>
                        );
                      }
                      if (part.type === "file") {
                        const url = resolveFileUrl?.(part.url);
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
    </section>
  );
}
