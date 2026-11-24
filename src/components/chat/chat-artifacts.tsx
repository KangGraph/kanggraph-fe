// Adapted from Vercel chatbot (Apache-2.0), components/chat/artifact.tsx and version-footer.tsx.
import { Code2, FileText, ImageIcon, Plus, Table2, X } from "lucide-react";
import Image from "next/image";
import { useState } from "react";

type Draft = { id?: string; kind: string; title: string; content: string };
type Version = { id: string; content: string; createdAt?: string };
type Artifact = Draft & { id: string };
const kinds = [
  { id: "text", label: "Text", Icon: FileText },
  { id: "code", label: "Code", Icon: Code2 },
  { id: "image", label: "Image", Icon: ImageIcon },
  { id: "sheet", label: "Sheet", Icon: Table2 },
];

function codeDocument(code: string) {
  // Insert as script text rather than HTML or eval, so code cannot alter the outer document.
  const serialized = JSON.stringify(code).replace(/</g, "\\u003c");
  return `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; connect-src 'none'; base-uri 'none'; form-action 'none'"><body><pre id="output"></pre><script>
    const output = document.getElementById('output');
    window.addEventListener('error', event => { output.textContent += event.message + '\\n'; });
    console.log = (...args) => { output.textContent += args.map(String).join(' ') + '\\n'; };
    const script = document.createElement('script');
    script.textContent = ${serialized};
    document.body.append(script);
  </script>`;
}

export function ChatArtifacts({
  artifacts,
  draft,
  versions,
  onChange,
  onSelect,
  onSave,
  onClose,
  saving = false,
}: {
  artifacts: Artifact[];
  draft: Draft;
  versions: Version[];
  onChange: (draft: Draft) => void;
  onSelect: (id: string) => void;
  onSave: () => void;
  onClose: () => void;
  saving?: boolean;
}) {
  const [preview, setPreview] = useState(false);
  const [run, setRun] = useState<{ content: string; number: number }>();
  const isSafeImage =
    /^data:image\/(png|jpeg|gif|webp);base64,[a-z0-9+/=\s]+$/i.test(
      draft.content,
    );
  const viewButton =
    "rounded-md border px-3 py-1.5 text-xs font-medium hover:bg-muted disabled:opacity-50";
  return (
    <section
      className="flex h-full min-h-0 flex-col border-l bg-background text-foreground"
      aria-label="Artifact editor"
    >
      <header className="flex min-h-14 items-center gap-2 border-b bg-card px-3">
        <button
          onClick={onClose}
          aria-label="Close artifacts"
          className="grid size-8 shrink-0 place-items-center rounded-md hover:bg-muted"
        >
          <X size={16} />
        </button>
        <div className="min-w-0 flex-1">
          {draft.id ? (
            <h2 className="truncate text-sm font-semibold">{draft.title}</h2>
          ) : (
            <input
              aria-label="Artifact title"
              maxLength={200}
              className="w-full rounded-sm bg-transparent text-sm font-semibold"
              value={draft.title}
              onChange={(event) =>
                onChange({ ...draft, title: event.target.value })
              }
            />
          )}
          <p className="text-[11px] text-muted-foreground">
            {versions.length
              ? `Version ${versions.length}`
              : "Unsaved artifact"}
          </p>
        </div>
        <button
          onClick={() => {
            setPreview(!preview);
            setRun(undefined);
          }}
          className={viewButton}
        >
          {preview ? "Editor" : "Preview"}
        </button>
        <button
          disabled={saving || !draft.title.trim()}
          onClick={onSave}
          className="rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground disabled:opacity-50"
        >
          {saving ? "Saving…" : "Save"}
        </button>
      </header>
      <div className="flex flex-wrap items-center gap-2 border-b px-3 py-2">
        <select
          aria-label="Saved artifact"
          disabled={saving}
          value={draft.id ?? ""}
          onChange={(event) => {
            setRun(undefined);
            setPreview(false);
            onSelect(event.target.value);
          }}
          className="min-w-0 rounded-md bg-background px-1 py-1 text-xs"
        >
          <option value="">New artifact</option>
          {artifacts.map((item) => (
            <option key={item.id} value={item.id}>
              {item.title}
            </option>
          ))}
        </select>
        <button
          aria-label="New artifact"
          title="New artifact"
          onClick={() => {
            setPreview(false);
            setRun(undefined);
            onSelect("");
          }}
          disabled={saving}
          className="grid size-7 place-items-center rounded-md hover:bg-muted"
        >
          <Plus size={14} />
        </button>
        {!draft.id && (
          <div className="flex flex-wrap gap-0.5" aria-label="Artifact type">
            {kinds.map(({ id, label, Icon }) => (
              <button
                key={id}
                aria-pressed={draft.kind === id}
                onClick={() => {
                  setRun(undefined);
                  onChange({ ...draft, kind: id });
                }}
                className="flex items-center gap-1 rounded-md px-2 py-1 text-xs hover:bg-muted aria-pressed:bg-muted"
              >
                <Icon size={13} />
                {label}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="min-h-0 flex-1 overflow-auto p-3 md:p-5">
        {!preview ? (
          <textarea
            aria-label="Artifact content"
            maxLength={100000}
            className="h-full w-full resize-none rounded-lg border bg-card/50 p-4 font-mono text-sm"
            value={draft.content}
            placeholder="Start writing…"
            onChange={(event) =>
              onChange({ ...draft, content: event.target.value })
            }
          />
        ) : draft.kind === "code" ? (
          <div className="flex h-full flex-col gap-2">
            <button
              onClick={() =>
                setRun({
                  content: draft.content,
                  number: (run?.number ?? 0) + 1,
                })
              }
              className={`${viewButton} self-start`}
            >
              Run code
            </button>
            {run && (
              <iframe
                key={run.number}
                title="Code preview"
                sandbox="allow-scripts"
                referrerPolicy="no-referrer"
                srcDoc={codeDocument(run.content)}
                className="h-full w-full rounded-lg border bg-white"
              />
            )}
          </div>
        ) : draft.kind === "image" ? (
          <div className="grid h-full place-items-center">
            {isSafeImage ? (
              <Image
                unoptimized
                src={draft.content}
                alt={draft.title || "Artifact preview"}
                width={640}
                height={480}
                className="h-auto max-h-full max-w-full object-contain"
              />
            ) : (
              <p className="text-sm text-muted-foreground">
                Paste a PNG, JPEG, GIF, or WebP data URL to preview it.
              </p>
            )}
          </div>
        ) : draft.kind === "sheet" ? (
          <table className="w-full border-collapse text-sm">
            <tbody>
              {draft.content.split("\n").map((row, index) => (
                <tr key={index}>
                  {row.split("\t").map((cell, column) => (
                    <td key={column} className="border p-2">
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <div className="whitespace-pre-wrap rounded-lg border bg-card p-4 text-sm">
            {draft.content}
          </div>
        )}
      </div>
      {versions.length > 0 && (
        <footer
          className="flex items-center gap-2 overflow-x-auto border-t px-3 py-2"
          aria-label="Versions"
        >
          <span className="text-xs text-muted-foreground">Versions</span>
          {versions.map((version, index) => (
            <button
              key={version.id}
              aria-pressed={draft.content === version.content}
              onClick={() => {
                setRun(undefined);
                onChange({ ...draft, content: version.content });
              }}
              className="shrink-0 rounded-md border px-3 py-1.5 text-xs hover:bg-muted aria-pressed:bg-muted"
            >
              {versions.length - index}
              {version.createdAt
                ? ` · ${new Date(version.createdAt).toLocaleDateString()}`
                : ""}
            </button>
          ))}
        </footer>
      )}
    </section>
  );
}
