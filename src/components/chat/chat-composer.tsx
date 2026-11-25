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
};

export function ChatComposer(props: ChatComposerProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const canSend = Boolean(
    (props.value.trim() || props.attachments.length) &&
    props.modelId &&
    !props.disabled &&
    !props.uploading,
  );

  return (
    <form
      className="rounded-2xl border border-border/30 bg-card/70 shadow-[var(--shadow-composer)] transition-shadow duration-300 focus-within:shadow-[var(--shadow-composer-focus)]"
      onSubmit={(event) => {
        event.preventDefault();
        if (!props.busy && canSend) props.onSend();
      }}
    >
      {Boolean(props.attachments.length || props.uploading) && (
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
        rows={3}
        className="block min-h-24 w-full resize-none bg-transparent px-4 pt-3.5 pb-1.5 text-[13px] leading-relaxed outline-none placeholder:text-muted-foreground/70"
        onPaste={(event) => {
          const files = Array.from(event.clipboardData.files);
          if (!files.length) return;
          event.preventDefault();
          if (!props.disabled && !props.busy && !props.uploading)
            props.onUpload(files);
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

export function SuggestedActions({
  onSuggest,
  disabled,
}: {
  onSuggest: (text: string) => void;
  disabled: boolean;
}) {
  return (
    <div className="mb-2 flex gap-2.5 overflow-x-auto pb-1 sm:grid sm:grid-cols-2 sm:overflow-visible">
      {suggestions.map((item) => (
        <button
          key={item}
          disabled={disabled}
          onClick={() => onSuggest(item)}
          className="shrink-0 rounded-xl border border-border/50 bg-card/30 px-4 py-3 text-left text-xs text-muted-foreground transition-colors hover:bg-card hover:text-foreground disabled:opacity-50 sm:p-4 sm:text-[13px]"
        >
          {item}
        </button>
      ))}
    </div>
  );
}
