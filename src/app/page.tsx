"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, type UIMessage } from "ai";
import { useEffect, useId, useState } from "react";
import { ChatArtifacts } from "@/components/chat/chat-artifacts";
import { ChatAuth } from "@/components/chat/chat-auth";
import {
  ChatComposer,
  ChatGreeting,
  SuggestedActions,
} from "@/components/chat/chat-composer";
import { ChatShell } from "@/components/chat/chat-shell";
import { ChatTranscript } from "@/components/chat/chat-transcript";
import {
  API_BASE,
  api,
  ApiError,
  resolveCitationUrl,
  resolveFileUrl,
} from "@/lib/api";

type Visibility = "private" | "public";
type Chat = {
  id: string;
  title: string;
  modelId: string;
  visibility: Visibility;
  createdAt?: string;
};
type Model = { id: string; name: string };
type Attachment = {
  id: string;
  name: string;
  contentType: string;
  size: number;
  url: string;
};
type DocumentConfig = {
  enabled: boolean;
  maxUploadBytes: number;
  maxPages: number;
  ttlHours: number;
};
type DocumentStatus = {
  id: string;
  name: string;
  status: "queued" | "indexing" | "ready" | "failed";
  stage: string;
  page: number | null;
  totalPages: number | null;
  error: string | null;
  expiresAt: string;
};
type ArtifactDraft = {
  id?: string;
  kind: string;
  title: string;
  content: string;
};
type Artifact = ArtifactDraft & { id: string };
type Version = { id: string; content: string; createdAt?: string };
type Vote = "up" | "down";

const blankArtifact = { kind: "text", title: "Untitled", content: "" };
const chatTransport = new DefaultChatTransport({
  credentials: "include",
  prepareSendMessagesRequest: ({ messages, body }) => ({
    api: `${API_BASE}/chats/${body?.chatId}/stream`,
    body: {
      messages,
      modelId: body?.modelId,
      ragDocumentId: body?.ragDocumentId,
    },
  }),
});
const errorText = (error: unknown) =>
  error instanceof Error ? error.message : "Something went wrong. Try again.";
const messageText = (message: UIMessage) =>
  message.parts
    .flatMap((part) => (part.type === "text" ? [part.text] : []))
    .join("");

async function loadWorkspace() {
  return Promise.allSettled([
    api<{ chats: Chat[] }>("/chats"),
    api<{ models: Model[]; defaultModelId: string }>("/models"),
  ]);
}

async function loadDocumentConfig() {
  try {
    return await api<DocumentConfig>("/documents/config");
  } catch {
    return null;
  }
}

export default function Home() {
  const [user, setUser] = useState<{ email: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [authPending, setAuthPending] = useState(false);
  const [register, setRegister] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [chats, setChats] = useState<Chat[]>([]);
  const [activeId, setActiveId] = useState("");
  const [visibility, setVisibility] = useState<Visibility>("private");
  const [opening, setOpening] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [models, setModels] = useState<Model[]>([]);
  const [modelId, setModelId] = useState("");
  const [prompt, setPrompt] = useState("");
  const [editing, setEditing] = useState<string>();
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [uploading, setUploading] = useState(false);
  const [ragEnabled, setRagEnabled] = useState(false);
  const [documentConfig, setDocumentConfig] = useState<DocumentConfig | null>(null);
  const [ragConsentAccepted, setRagConsentAccepted] = useState(false);
  const [ragDocument, setRagDocument] = useState<DocumentStatus | null>(null);
  const [ragUploading, setRagUploading] = useState(false);
  const [ragError, setRagError] = useState("");
  const [votes, setVotes] = useState<Record<string, Vote>>({});
  const [artifacts, setArtifacts] = useState<Artifact[]>([]);
  const [showArtifacts, setShowArtifacts] = useState(false);
  const [draft, setDraft] = useState<ArtifactDraft>(blankArtifact);
  const [versions, setVersions] = useState<Version[]>([]);
  const [saving, setSaving] = useState(false);
  const transportId = useId();
  const chat = useChat({ id: transportId, transport: chatTransport });
  const busy = chat.status === "submitted" || chat.status === "streaming";
  const locked =
    busy || preparing || opening || uploading || ragUploading || saving;

  function applyWorkspace([history, catalog]: Awaited<
    ReturnType<typeof loadWorkspace>
  >) {
    if (history.status === "fulfilled") setChats(history.value.chats);
    if (catalog.status === "fulfilled") {
      setModels(catalog.value.models);
      setModelId(catalog.value.defaultModelId);
    }
    const failure = [history, catalog].find(
      (result) => result.status === "rejected",
    );
    if (failure?.status === "rejected") setError(errorText(failure.reason));
  }

  useEffect(() => {
    let active = true;
    async function init() {
      try {
        const session = await api<{ user: { email: string } }>("/auth/session");
        const [workspace, config] = await Promise.all([
          loadWorkspace(),
          loadDocumentConfig(),
        ]);
        if (!active) return;
        setUser(session.user);
        setDocumentConfig(config);
        applyWorkspace(workspace);
      } catch (error) {
        if (active && !(error instanceof ApiError && error.status === 401))
          setError(errorText(error));
      } finally {
        if (active) setLoading(false);
      }
    }
    void init();
    return () => {
      active = false;
    };
  }, []);

  const ragDocumentId = ragDocument?.id;
  const ragDocumentStatus = ragDocument?.status;
  useEffect(() => {
    const documentId = ragDocumentId ?? "";
    if (
      !ragEnabled ||
      !documentId ||
      ragDocumentStatus === "ready" ||
      ragDocumentStatus === "failed"
    )
      return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    const controller = new AbortController();
    async function poll() {
      try {
        const status = await api<DocumentStatus>(
          `/documents/${encodeURIComponent(documentId)}`,
          { cache: "no-store", signal: controller.signal },
        );
        if (!active) return;
        setRagDocument((current) =>
          current?.id === status.id ? status : current,
        );
        if (status.status === "queued" || status.status === "indexing")
          timer = setTimeout(() => void poll(), 1500);
      } catch (failure) {
        if (!active) return;
        const message = `Could not check PDF processing status: ${errorText(failure)} Choose the PDF again to retry.`;
        setRagDocument((current) =>
          current && current.id === documentId
            ? { ...current, status: "failed", error: message }
            : current,
        );
      }
    }
    timer = setTimeout(() => void poll(), 500);
    return () => {
      active = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [ragEnabled, ragDocumentId, ragDocumentStatus]);

  function resetChat() {
    chat.setMessages([]);
    chat.clearError();
    setActiveId("");
    setVisibility("private");
    setPrompt("");
    setEditing(undefined);
    setAttachments([]);
    setRagEnabled(false);
    setRagConsentAccepted(false);
    setRagDocument(null);
    setRagUploading(false);
    setRagError("");
    setArtifacts([]);
    setShowArtifacts(false);
    setDraft(blankArtifact);
    setVersions([]);
    setError("");
    setNotice("");
  }

  async function openChat(id: string) {
    if (locked || id === activeId) return;
    setOpening(true);
    try {
      const [saved, documents] = await Promise.all([
        api<{ chat: Chat; messages: UIMessage[] }>(`/chats/${id}`),
        api<{ artifacts: Artifact[] }>(`/chats/${id}/artifacts`),
      ]);
      resetChat();
      setActiveId(id);
      chat.setMessages(saved.messages);
      setModelId(saved.chat.modelId);
      setVisibility(saved.chat.visibility);
      setArtifacts(documents.artifacts);
    } catch (error) {
      setError(errorText(error));
    } finally {
      setOpening(false);
    }
  }

  async function deleteChat(id: string) {
    if (locked) return;
    try {
      await api(`/chats/${id}`, { method: "DELETE" });
      setChats((current) => current.filter((item) => item.id !== id));
      if (activeId === id) resetChat();
    } catch (error) {
      setError(errorText(error));
    }
  }

  async function patchChat(
    change: Partial<Pick<Chat, "visibility" | "modelId">>,
  ) {
    if (locked) return;
    if (!activeId) {
      if (change.modelId) setModelId(change.modelId);
      if (change.visibility) setVisibility(change.visibility);
      return;
    }
    const oldVisibility = visibility;
    const oldModel = modelId;
    if (change.modelId) setModelId(change.modelId);
    if (change.visibility) setVisibility(change.visibility);
    try {
      await api(`/chats/${activeId}`, {
        method: "PATCH",
        body: JSON.stringify(change),
      });
    } catch (error) {
      if (change.modelId)
        setModelId((current) =>
          current === change.modelId ? oldModel : current,
        );
      if (change.visibility)
        setVisibility((current) =>
          current === change.visibility ? oldVisibility : current,
        );
      setError(errorText(error));
    }
  }

  async function shareChat() {
    if (!activeId) return;
    try {
      const result = await api<{ shareId: string }>(
        `/chats/${activeId}/share`,
        { method: "POST" },
      );
      setVisibility("public");
      await navigator.clipboard.writeText(
        `${window.location.origin}/shared/${result.shareId}`,
      );
      setNotice("Share link copied.");
    } catch (error) {
      setError(errorText(error));
    }
  }

  async function send(text = prompt) {
    const ragDocumentId =
      ragEnabled && ragDocument?.status === "ready" ? ragDocument.id : undefined;
    if (
      (!text.trim() && (ragEnabled || !attachments.length)) ||
      locked ||
      !modelId ||
      (ragEnabled && !ragDocumentId)
    )
      return;
    const isFirstMessage = !chat.messages.some(
      (message) => message.role === "user",
    );
    setPreparing(true);
    setError("");
    setNotice("");
    try {
      let id = activeId;
      if (!id) {
        const { chat: created } = await api<{ chat: Chat }>("/chats", {
          method: "POST",
          body: JSON.stringify({ modelId }),
        });
        id = created.id;
        setActiveId(id);
        setChats((current) => [created, ...current]);
        if (visibility !== created.visibility) {
          await api(`/chats/${id}`, {
            method: "PATCH",
            body: JSON.stringify({ visibility }),
          });
        }
      }
      const files = ragEnabled
        ? []
        : attachments.map((file) => ({
            type: "file" as const,
            url: file.url,
            mediaType: file.contentType,
            filename: file.name,
          }));
      setPrompt("");
      setAttachments([]);
      setEditing(undefined);
      const response = chat.sendMessage(
        { text, files, messageId: editing },
        {
          body: {
            chatId: id,
            modelId,
            ...(ragDocumentId ? { ragDocumentId } : {}),
          },
        },
      );
      setPreparing(false);
      await response;
      if (isFirstMessage) {
        const { chat: refreshed } = await api<{ chat: Chat }>(`/chats/${id}`);
        setChats((current) =>
          current.map((item) =>
            item.id === id ? { ...item, title: refreshed.title } : item,
          ),
        );
      }
    } catch (error) {
      setError(errorText(error));
    } finally {
      setPreparing(false);
    }
  }

  function editMessage(message: UIMessage) {
    if (locked) return;
    setEditing(message.id);
    setPrompt(messageText(message));
    setAttachments(
      ragEnabled
        ? []
        : message.parts.flatMap((part) => {
          if (part.type !== "file") return [];
          const url = resolveFileUrl(part.url);
          return url
            ? [
                {
                  id: url,
                  url,
                  name: part.filename ?? "Attachment",
                  contentType: part.mediaType,
                  size: 0,
                },
              ]
            : [];
        }),
    );
  }

  async function regenerate(id?: string) {
    const ragDocumentId =
      ragEnabled && ragDocument?.status === "ready" ? ragDocument.id : undefined;
    if (locked || !activeId || !modelId || (ragEnabled && !ragDocumentId))
      return;
    setError("");
    try {
      await chat.regenerate({
        messageId: id,
        body: {
          chatId: activeId,
          modelId,
          ...(ragDocumentId ? { ragDocumentId } : {}),
        },
      });
    } catch (error) {
      setError(errorText(error));
    }
  }

  async function vote(id: string, value: Vote) {
    if (locked || !activeId) return;
    try {
      let messageId = id;
      if (!/^[0-9a-f-]{36}$/.test(id)) {
        // The API assigns persisted message IDs independently of the stream.
        const { messages } = await api<{ messages: UIMessage[] }>(
          `/chats/${activeId}`,
        );
        const streamed = chat.messages.find((message) => message.id === id);
        const saved =
          streamed &&
          messages.findLast(
            (message) =>
              message.role === "assistant" &&
              messageText(message) === messageText(streamed),
          );
        if (!saved)
          throw new Error("This response isn’t saved yet. Try again shortly.");
        messageId = saved.id;
      }
      await api(`/chats/${activeId}/vote`, {
        method: "POST",
        body: JSON.stringify({ messageId, vote: value }),
      });
      setVotes((current) => ({ ...current, [id]: value, [messageId]: value }));
    } catch (error) {
      setError(errorText(error));
    }
  }

  async function upload(files: File[]) {
    if (locked || !files.length) return;
    setUploading(true);
    setError("");
    try {
      for (const file of files) {
        const form = new FormData();
        form.append("file", file);
        const { attachment } = await api<{ attachment: Attachment }>(
          "/files/upload",
          { method: "POST", body: form },
        );
        const url = resolveFileUrl(attachment.url);
        if (!url) throw new Error("The upload returned an invalid link.");
        setAttachments((current) => [...current, { ...attachment, url }]);
      }
    } catch (error) {
      setError(errorText(error));
    } finally {
      setUploading(false);
    }
  }

  async function uploadRagDocument(files: File[]) {
    if (locked || !files.length) return;
    if (!documentConfig?.enabled) {
      setRagError("Document chat is unavailable. Regular chat and file uploads still work.");
      return;
    }
    if (!ragConsentAccepted) {
      setRagError("Consent to document processing before uploading a PDF.");
      return;
    }
    if (files.length !== 1 || !files[0].name.toLowerCase().endsWith(".pdf")) {
      setRagError("Choose one PDF file to use document chat.");
      return;
    }
    if (files[0].size > documentConfig.maxUploadBytes) {
      const maxUploadMiB = (
        documentConfig.maxUploadBytes / 1_048_576
      ).toLocaleString(undefined, { maximumFractionDigits: 2 });
      setRagError(`This PDF exceeds the ${maxUploadMiB} MiB upload limit.`);
      return;
    }
    setRagDocument(null);
    setRagError("");
    setRagUploading(true);
    try {
      const form = new FormData();
      form.append("file", files[0]);
      form.append("acceptProcessing", "true");
      setRagDocument(
        await api<DocumentStatus>("/documents", {
          method: "POST",
          body: form,
        }),
      );
    } catch (failure) {
      setRagError(errorText(failure));
    } finally {
      setRagUploading(false);
      setRagConsentAccepted(false);
    }
  }

  async function selectArtifact(id: string) {
    const selected = artifacts.find((item) => item.id === id);
    setDraft(selected ?? blankArtifact);
    setVersions([]);
    if (!selected) return;
    setSaving(true);
    try {
      const result = await api<{ versions: Version[] }>(
        `/chats/${activeId}/artifacts/${id}/versions`,
      );
      setVersions(result.versions);
    } catch (error) {
      setError(errorText(error));
    } finally {
      setSaving(false);
    }
  }

  async function saveArtifact() {
    if (!activeId || saving) return;
    setSaving(true);
    try {
      const path = `/chats/${activeId}/artifacts`;
      const result = await api<{ artifact: Artifact }>(
        draft.id ? `${path}/${draft.id}` : path,
        {
          method: draft.id ? "PATCH" : "POST",
          body: JSON.stringify(draft.id ? { content: draft.content } : draft),
        },
      );
      setDraft(result.artifact);
      setArtifacts((current) => [
        ...current.filter((item) => item.id !== result.artifact.id),
        result.artifact,
      ]);
      setVersions(
        (
          await api<{ versions: Version[] }>(
            `${path}/${result.artifact.id}/versions`,
          )
        ).versions,
      );
    } catch (error) {
      setError(errorText(error));
    } finally {
      setSaving(false);
    }
  }

  async function signIn(email: string, password: string) {
    setAuthPending(true);
    setError("");
    try {
      const session = await api<{ user: { email: string } }>(
        register ? "/auth/register" : "/auth/login",
        {
          method: "POST",
          body: JSON.stringify({ email, password }),
        },
      );
      const [workspace, config] = await Promise.all([
        loadWorkspace(),
        loadDocumentConfig(),
      ]);
      setUser(session.user);
      setDocumentConfig(config);
      applyWorkspace(workspace);
    } catch (error) {
      setError(errorText(error));
    } finally {
      setAuthPending(false);
    }
  }

  async function signOut() {
    if (locked) return;
    try {
      await api("/auth/logout", { method: "POST" });
      resetChat();
      setChats([]);
      setVotes({});
      setUser(null);
      setDocumentConfig(null);
      setRegister(false);
    } catch (error) {
      setError(errorText(error));
    }
  }

  if (loading)
    return (
      <main
        className="grid min-h-dvh place-items-center bg-background text-sm text-muted-foreground"
        role="status"
      >
        Loading KangGraph…
      </main>
    );
  if (!user)
    return (
      <ChatAuth
        register={register}
        onToggle={() => {
          setRegister(!register);
          setError("");
        }}
        onSubmit={signIn}
        error={error}
        busy={authPending}
      />
    );

  return (
    <ChatShell
      email={user.email}
      chats={chats}
      activeId={activeId}
      visibility={visibility}
      busy={locked}
      onNewChat={resetChat}
      onOpenChat={openChat}
      onDeleteChat={deleteChat}
      onSignOut={signOut}
      onVisibilityChange={(next) => void patchChat({ visibility: next })}
      onShare={shareChat}
      onOpenArtifacts={() => setShowArtifacts((show) => !show)}
      artifact={
        activeId && showArtifacts ? (
          <ChatArtifacts
            artifacts={artifacts}
            draft={draft}
            versions={versions}
            onChange={setDraft}
            onSelect={selectArtifact}
            onSave={saveArtifact}
            onClose={() => setShowArtifacts(false)}
            saving={saving}
          />
        ) : undefined
      }
    >
      {opening ? (
        <div
          className="grid min-h-0 flex-1 place-items-center text-sm text-muted-foreground"
          role="status"
        >
          Loading conversation…
        </div>
      ) : (
        <ChatTranscript
          key={activeId}
          messages={chat.messages}
          status={chat.status}
          error={error || chat.error?.message}
          votes={votes}
          resolveFileUrl={resolveFileUrl}
          resolveSourceUrl={resolveCitationUrl}
          onEdit={editMessage}
          onRegenerate={regenerate}
          onVote={vote}
        >
          <ChatGreeting />
        </ChatTranscript>
      )}
      {notice && (
        <p
          className="px-4 pb-2 text-center text-xs text-muted-foreground"
          role="status"
        >
          {notice}
        </p>
      )}
      <div className="mx-auto w-full max-w-4xl shrink-0 px-2 pb-3 md:px-4 md:pb-4">
        {!chat.messages.length && !opening && (
          <SuggestedActions onSuggest={send} disabled={locked || !modelId} />
        )}
        <ChatComposer
          value={prompt}
          onChange={setPrompt}
          onSend={() => void send()}
          onStop={() => void chat.stop()}
          busy={busy}
          disabled={opening || preparing || saving}
          editing={Boolean(editing)}
          models={models}
          modelId={modelId}
          onCancelEdit={() => {
            setEditing(undefined);
            setPrompt("");
            setAttachments([]);
          }}
          onModelChange={(next) => void patchChat({ modelId: next })}
          attachments={attachments}
          uploading={uploading}
          onUpload={upload}
          onRemoveAttachment={(id) =>
            setAttachments((current) =>
              current.filter((item) => item.id !== id),
            )
          }
          ragEnabled={ragEnabled}
          onRagEnabledChange={(enabled) => {
            setRagEnabled(enabled);
            setRagConsentAccepted(false);
            setRagDocument(null);
            setRagError("");
          }}
          documentConfig={documentConfig}
          ragConsentAccepted={ragConsentAccepted}
          onRagConsentChange={(accepted) => {
            setRagConsentAccepted(accepted);
            if (accepted) setRagError("");
          }}
          ragDocument={ragDocument}
          ragUploading={ragUploading}
          ragError={ragError}
          onRagUpload={uploadRagDocument}
          onClearRagDocument={() => {
            setRagDocument(null);
            setRagConsentAccepted(false);
            setRagError("");
          }}
        />
      </div>
    </ChatShell>
  );
}
