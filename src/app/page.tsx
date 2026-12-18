"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, type UIMessage } from "ai";
import { useEffect, useId, useState } from "react";
import { ChatArtifacts } from "@/components/chat/chat-artifacts";
import { ChatAuth } from "@/components/chat/chat-auth";
import {
  ChatComposer,
  ChatGreeting,
  PdfSuggestedActions,
  SuggestedActions,
} from "@/components/chat/chat-composer";
import { ChatShell } from "@/components/chat/chat-shell";
import { ChatTranscript } from "@/components/chat/chat-transcript";
import {
  API_BASE,
  api,
  ApiError,
  parseRetrievalSources,
  resolveCitationSource,
  resolveFileUrl,
  type ResolvedSource,
  type RetrievalSource,
} from "@/lib/api";
import {
  buildRagSelectionBody,
  commonDocumentStrategies,
  documentErrorMessage,
  documentFailureMessage,
  documentLimitMessage,
  effectiveDocumentLimits,
  effectiveDocumentStrategies,
  isDocumentExpired,
  maxSelectedDocuments,
  maxUploadBatchSize,
  normalizeDocumentSelection,
  selectedReadyDocuments,
  upsertDocument,
  withUploadedDocument,
  type DocumentConfig,
  type DocumentSelection,
  type DocumentUploadItem,
  type IndexedDocument,
  type RetrievalStrategy,
} from "@/lib/documents";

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
type ArtifactDraft = {
  id?: string;
  kind: string;
  title: string;
  content: string;
};
type Artifact = ArtifactDraft & { id: string };
type Version = { id: string; content: string; createdAt?: string };
type Vote = "up" | "down";
type ChatMessage = UIMessage<
  unknown,
  { retrieval: { sources: RetrievalSource[] } }
>;

const blankArtifact = { kind: "text", title: "Untitled", content: "" };
const quotaMessage =
  "Chat limit reached. Wait a few minutes and then try again.";
const chatFetch: typeof fetch = async (input, init) => {
  const response = await fetch(input, init);
  if (response.status === 429) {
    void response.body?.cancel();
    throw new Error(quotaMessage);
  }
  return response;
};
const chatTransport = new DefaultChatTransport<ChatMessage>({
  credentials: "include",
  fetch: chatFetch,
  prepareSendMessagesRequest: ({ messages, body }) => ({
    api: `${API_BASE}/chats/${body?.chatId}/stream`,
    body: {
      messages,
      modelId: body?.modelId,
      ragDocumentIds: body?.ragDocumentIds,
      ragStrategy: body?.ragStrategy,
      acceptProcessing: body?.acceptProcessing,
    },
  }),
});
const privateDocumentChatMessage =
  "Chats that use PDF documents stay private. They can’t be shared or made public.";
const errorText = (error: unknown) => {
  if (error instanceof ApiError) {
    if (error.code === "private_document_chat")
      return privateDocumentChatMessage;
    if (error.status === 429) return quotaMessage;
  }
  return error instanceof Error
    ? error.message
    : "Something went wrong. Try again.";
};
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
    return await api<DocumentConfig>("/documents/config", {
      cache: "no-store",
    });
  } catch {
    return null;
  }
}

async function loadDocuments() {
  try {
    return {
      documents: await api<IndexedDocument[]>("/documents", {
        cache: "no-store",
      }),
      error: "",
    };
  } catch (error) {
    return { documents: null, error: documentErrorMessage(error) };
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
  const [documents, setDocuments] = useState<IndexedDocument[] | null>(null);
  const [documentsError, setDocumentsError] = useState("");
  const [ragSelection, setRagSelection] = useState<DocumentSelection>({
    selected: [],
    pending: [],
  });
  const [ragUploadQueue, setRagUploadQueue] = useState<DocumentUploadItem[]>([]);
  const [deletingDocumentId, setDeletingDocumentId] = useState("");
  const [ragConsentAccepted, setRagConsentAccepted] = useState(false);
  const [ragUploading, setRagUploading] = useState(false);
  const [ragError, setRagError] = useState("");
  const [ragStrategy, setRagStrategy] = useState<RetrievalStrategy>("kg");
  const [streamingSources, setStreamingSources] = useState<ResolvedSource[]>([]);
  const [now, setNow] = useState(0);
  const [votes, setVotes] = useState<Record<string, Vote>>({});
  const [artifacts, setArtifacts] = useState<Artifact[]>([]);
  const [showArtifacts, setShowArtifacts] = useState(false);
  const [draft, setDraft] = useState<ArtifactDraft>(blankArtifact);
  const [versions, setVersions] = useState<Version[]>([]);
  const [saving, setSaving] = useState(false);
  const transportId = useId();
  const chat = useChat<ChatMessage>({
    id: transportId,
    transport: chatTransport,
    onData: (part) => {
      if (part.type === "data-retrieval")
        setStreamingSources(parseRetrievalSources(part.data));
    },
    onFinish: () => setStreamingSources([]),
    onError: () => setStreamingSources([]),
  });
  const busy = chat.status === "submitted" || chat.status === "streaming";
  const locked =
    busy ||
    preparing ||
    opening ||
    uploading ||
    ragUploading ||
    Boolean(deletingDocumentId) ||
    saving;
  const effectiveSelection = normalizeDocumentSelection(
    ragSelection,
    documents,
    now,
  );
  const selectedDocuments = selectedReadyDocuments(
    documents,
    effectiveSelection.selected,
    now,
  );
  const readyStrategies = commonDocumentStrategies(selectedDocuments);
  const activeRagStrategy = effectiveDocumentStrategies(
    selectedDocuments,
    ragStrategy,
  );
  const ragReady = Boolean(
    ragEnabled && selectedDocuments.length && activeRagStrategy,
  );
  const hasPendingDocuments = (documents ?? []).some(
    (document) =>
      document.status === "queued" || document.status === "indexing",
  );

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
        const [workspace, config, library] = await Promise.all([
          loadWorkspace(),
          loadDocumentConfig(),
          loadDocuments(),
        ]);
        if (!active) return;
        setUser(session.user);
        setDocumentConfig(config);
        setDocuments(library.documents);
        setDocumentsError(library.error);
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

  useEffect(() => {
    if (!user) return;
    const update = () => setNow(Date.now());
    const initial = setTimeout(update, 0);
    const timer = setInterval(update, 15_000);
    return () => {
      clearTimeout(initial);
      clearInterval(timer);
    };
  }, [user]);

  useEffect(() => {
    if (!user || !hasPendingDocuments) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    const controller = new AbortController();
    async function poll() {
      let delay = 1500;
      try {
        const list = await api<IndexedDocument[]>("/documents", {
          cache: "no-store",
          signal: controller.signal,
        });
        if (!active) return;
        setDocuments(list);
        setRagSelection((current) =>
          normalizeDocumentSelection(current, list, Date.now()),
        );
        setDocumentsError("");
      } catch (failure) {
        if (!active) return;
        if (failure instanceof DOMException && failure.name === "AbortError")
          return;
        setDocumentsError(documentErrorMessage(failure));
        delay = 5000;
      }
      if (active) timer = setTimeout(() => void poll(), delay);
    }
    timer = setTimeout(() => void poll(), 750);
    return () => {
      active = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [user, hasPendingDocuments]);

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
    setRagSelection({ selected: [], pending: [] });
    setRagUploadQueue([]);
    setRagUploading(false);
    setRagError("");
    setRagStrategy("kg");
    setStreamingSources([]);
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
      const [saved, savedArtifacts] = await Promise.all([
        api<{ chat: Chat; messages: ChatMessage[] }>(`/chats/${id}`),
        api<{ artifacts: Artifact[] }>(`/chats/${id}/artifacts`),
      ]);
      resetChat();
      setActiveId(id);
      chat.setMessages(saved.messages);
      setModelId(saved.chat.modelId);
      setVisibility(saved.chat.visibility);
      setArtifacts(savedArtifacts.artifacts);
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
    setError("");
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
    setError("");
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

  async function refreshChatMetadata(
    id: string,
    previousVisibility: Visibility,
    documentRequest: boolean,
  ) {
    try {
      const { chat: refreshed } = await api<{ chat: Chat }>(`/chats/${id}`);
      setChats((current) =>
        current.map((item) =>
          item.id === id ? { ...item, title: refreshed.title } : item,
        ),
      );
      if (
        documentRequest &&
        previousVisibility === "public" &&
        refreshed.visibility === "private"
      ) {
        setVisibility("private");
        setNotice(
          "Document chats stay private, so the public link was removed.",
        );
      }
    } catch {
      // Keep the current metadata when the refresh fails.
    }
  }

  async function send(text = prompt) {
    const ragBody =
      buildRagSelectionBody(
        ragEnabled,
        ragConsentAccepted,
        documents,
        ragSelection,
        ragStrategy,
        Date.now(),
      ) ?? undefined;
    if (
      (!text.trim() && (ragEnabled || !attachments.length)) ||
      locked ||
      !modelId ||
      (ragEnabled && (!ragBody || !ragConsentAccepted))
    )
      return;
    const isFirstMessage = !chat.messages.some(
      (message) => message.role === "user",
    );
    const previousVisibility = visibility;
    setPreparing(true);
    setError("");
    setNotice("");
    setStreamingSources([]);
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
            ...(ragBody ?? {}),
          },
        },
      );
      setPreparing(false);
      await response;
      if (isFirstMessage || ragBody) {
        await refreshChatMetadata(id, previousVisibility, Boolean(ragBody));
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
    const ragBody =
      buildRagSelectionBody(
        ragEnabled,
        ragConsentAccepted,
        documents,
        ragSelection,
        ragStrategy,
        Date.now(),
      ) ?? undefined;
    if (
      locked ||
      !activeId ||
      !modelId ||
      (ragEnabled && (!ragBody || !ragConsentAccepted))
    )
      return;
    const previousVisibility = visibility;
    setError("");
    setStreamingSources([]);
    try {
      await chat.regenerate({
        messageId: id,
        body: {
          chatId: activeId,
          modelId,
          ...(ragBody ?? {}),
        },
      });
      if (ragBody) {
        await refreshChatMetadata(activeId, previousVisibility, true);
      }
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

  async function uploadRagDocuments(files: File[]) {
    if (locked || !files.length) return;
    if (!documentConfig?.enabled) {
      setRagError("Document chat is unavailable. Regular chat and file uploads still work.");
      return;
    }
    if (!ragConsentAccepted) {
      setRagError("Consent to document processing before uploading a PDF.");
      return;
    }
    setRagError("");
    const batchStartedAt = Date.now();
    const rows = files.map((file, index) => ({
      file,
      item: {
        id: `${batchStartedAt}-${index}`,
        name: file.name,
        status: (index >= maxUploadBatchSize ? "failed" : "waiting") as
          | "waiting"
          | "failed",
        message:
          index >= maxUploadBatchSize
            ? `Choose up to ${maxUploadBatchSize} PDFs at once.`
            : "",
      },
    }));
    setRagUploadQueue(rows.map((row) => row.item));
    setRagUploading(true);
    let currentConfig = (await loadDocumentConfig()) ?? documentConfig;
    setDocumentConfig(currentConfig);
    let limits = effectiveDocumentLimits(currentConfig);
    let currentDocuments = documents ? [...documents] : null;
    const activeIds = new Set(
      (currentDocuments ?? [])
        .filter((document) => !isDocumentExpired(document, Date.now()))
        .map((document) => document.id),
    );
    let remainingUploads = limits.remainingUploadsToday;
    let remainingPages = limits.remainingPagesToday;
    let slotsFull = false;
    const patchItem = (id: string, patch: Partial<DocumentUploadItem>) => {
      setRagUploadQueue((current) =>
        current.map((item) => (item.id === id ? { ...item, ...patch } : item)),
      );
    };
    try {
      for (const [index, row] of rows.entries()) {
        if (index >= maxUploadBatchSize) continue;
        const { file } = row;
        const itemId = row.item.id;
        if (!file.name.toLowerCase().endsWith(".pdf")) {
          patchItem(itemId, { status: "failed", message: "Choose a PDF file." });
          continue;
        }
        if (file.size > limits.maxUploadBytes) {
          patchItem(itemId, {
            status: "failed",
            message:
              documentLimitMessage("pdf_too_large", currentConfig) ??
              "This PDF exceeds the upload size limit.",
          });
          continue;
        }
        if (remainingPages !== null && remainingPages <= 0) {
          patchItem(itemId, {
            status: "failed",
            message:
              documentLimitMessage("daily_page_limit", currentConfig) ??
              "Daily page limit reached.",
          });
          continue;
        }
        if (slotsFull || activeIds.size >= limits.maxActiveDocuments) {
          patchItem(itemId, {
            status: "failed",
            message:
              documentLimitMessage("active_document_limit", currentConfig) ??
              "Active PDF limit reached.",
          });
          continue;
        }
        if (remainingUploads !== null && remainingUploads <= 0) {
          patchItem(itemId, {
            status: "failed",
            message:
              documentLimitMessage("daily_upload_limit", currentConfig) ??
              "Daily upload limit reached.",
          });
          continue;
        }
        patchItem(itemId, {
          status: "uploading",
          message: `Uploading ${index + 1} of ${Math.min(rows.length, maxUploadBatchSize)}…`,
        });
        try {
          const form = new FormData();
          form.append("file", file);
          form.append("acceptProcessing", "true");
          const created = await api<IndexedDocument>("/documents", {
            method: "POST",
            body: form,
          });
          const existed =
            currentDocuments?.some(
              (document) => document.id === created.id,
            ) ?? false;
          const nowMs = Date.now();
          const expired = isDocumentExpired(created, nowMs);
          const nextDocuments = upsertDocument(currentDocuments, created);
          currentDocuments = nextDocuments;
          setDocuments(nextDocuments);
          setDocumentsError("");
          const nextLimits = effectiveDocumentLimits(currentConfig);
          setRagSelection((current) => {
            const synced = normalizeDocumentSelection(
              current,
              nextDocuments,
              nowMs,
            );
            return expired || created.status === "failed"
              ? synced
              : withUploadedDocument(
                  synced,
                  created,
                  nextDocuments,
                  nowMs,
                );
          });
          if (!expired) activeIds.add(created.id);
          if (!existed && remainingUploads !== null)
            remainingUploads = Math.max(0, remainingUploads - 1);
          if (expired) {
            patchItem(itemId, {
              status: "failed",
              message:
                "This PDF has expired. Upload it again to use document chat.",
            });
          } else if (created.status === "failed") {
            patchItem(itemId, {
              status: "failed",
              message: documentFailureMessage(
                created,
                nextLimits.maxPages,
                nextLimits.maxUploadBytes,
              ),
              documentId: created.id,
            });
          } else {
            patchItem(itemId, {
              status: existed ? "duplicate" : "uploaded",
              message: existed ? "Already in your PDFs." : "Uploaded",
              documentId: created.id,
            });
          }
          const refreshedConfig = await loadDocumentConfig();
          if (refreshedConfig) {
            currentConfig = refreshedConfig;
            setDocumentConfig(refreshedConfig);
            limits = effectiveDocumentLimits(refreshedConfig);
            remainingUploads = limits.remainingUploadsToday;
            remainingPages = limits.remainingPagesToday;
          }
        } catch (failure) {
          const message = documentErrorMessage(failure, currentConfig);
          patchItem(itemId, { status: "failed", message });
          if (failure instanceof ApiError) {
            if (failure.code === "daily_upload_limit") remainingUploads = 0;
            // A smaller PDF can still fit after a page-budget rejection.
            else if (failure.code === "active_document_limit")
              slotsFull = true;
          }
        }
      }
    } finally {
      setRagUploading(false);
    }
  }

  async function refreshDocuments() {
    try {
      const list = await api<IndexedDocument[]>("/documents", {
        cache: "no-store",
      });
      setDocuments(list);
      setRagSelection((current) =>
        normalizeDocumentSelection(current, list, Date.now()),
      );
      setDocumentsError("");
    } catch (error) {
      setDocumentsError(documentErrorMessage(error, documentConfig));
    }
  }

  function selectRagDocument(id: string) {
    if (locked) return;
    const nowMs = Date.now();
    const normalized = normalizeDocumentSelection(
      ragSelection,
      documents,
      nowMs,
    );
    const found = (documents ?? []).find((document) => document.id === id);
    if (
      !found ||
      found.status !== "ready" ||
      isDocumentExpired(found, nowMs)
    ) {
      setRagSelection(normalized);
      return;
    }
    if (normalized.selected.includes(id)) {
      setRagSelection({
        ...normalized,
        selected: normalized.selected.filter((item) => item !== id),
      });
      setRagError("");
      return;
    }
    if (normalized.selected.length >= maxSelectedDocuments) {
      setRagSelection(normalized);
      setRagError(
        `You can select up to ${maxSelectedDocuments} PDFs for one chat.`,
      );
      return;
    }
    setRagSelection({
      ...normalized,
      selected: [...normalized.selected, id],
    });
    setRagError("");
  }

  async function deleteRagDocument(id: string) {
    if (locked || deletingDocumentId) return;
    setDeletingDocumentId(id);
    setRagError("");
    try {
      await api(`/documents/${encodeURIComponent(id)}`, { method: "DELETE" });
      const nextDocuments = (documents ?? []).filter(
        (document) => document.id !== id,
      );
      setDocuments(nextDocuments);
      const wasSelected =
        ragSelection.selected.includes(id) ||
        ragSelection.pending.includes(id);
      if (wasSelected) setRagStrategy("kg");
      setRagSelection((current) =>
        normalizeDocumentSelection(current, nextDocuments, Date.now()),
      );
      setRagUploadQueue((current) =>
        current.filter((item) => item.documentId !== id),
      );
      setDocumentsError("");
      setNotice("PDF deleted.");
    } catch (failure) {
      setRagError(documentErrorMessage(failure, documentConfig));
    } finally {
      setDeletingDocumentId("");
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
      const [workspace, config, library] = await Promise.all([
        loadWorkspace(),
        loadDocumentConfig(),
        loadDocuments(),
      ]);
      setUser(session.user);
      setDocumentConfig(config);
      setDocuments(library.documents);
      setDocumentsError(library.error);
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
      setDocuments(null);
      setDocumentsError("");
      setDeletingDocumentId("");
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
          pendingLabel={
            ragEnabled
              ? selectedDocuments.length > 1
                ? "Reading the PDFs and preparing an answer…"
                : "Reading the PDF and preparing an answer…"
              : undefined
          }
          error={error || chat.error?.message}
          votes={votes}
          resolveFileUrl={resolveFileUrl}
          resolveSourceUrl={resolveCitationSource}
          streamingSources={streamingSources}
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
        {!opening && !editing &&
          (ragReady ? (
            <PdfSuggestedActions
              onSuggest={(text) => void send(text)}
              disabled={locked || !modelId || !ragConsentAccepted}
            />
          ) : !ragEnabled && !chat.messages.length ? (
            <SuggestedActions
              onSuggest={(text) => void send(text)}
              disabled={locked || !modelId}
            />
          ) : null)}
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
            setRagError("");
            setRagStrategy("kg");
            setStreamingSources([]);
            if (!enabled) setRagUploadQueue([]);
            if (enabled) void refreshDocuments();
          }}
          documentConfig={documentConfig}
          ragConsentAccepted={ragConsentAccepted}
          onRagConsentChange={(accepted) => {
            setRagConsentAccepted(accepted);
            if (accepted) setRagError("");
          }}
          ragSelectedDocuments={selectedDocuments}
          ragDocuments={documents}
          ragUploadQueue={ragUploadQueue}
          ragDocumentsError={documentsError}
          ragNow={now}
          ragDeletingId={deletingDocumentId}
          ragStrategy={activeRagStrategy ?? ragStrategy}
          onRagStrategyChange={(strategy) => {
            if (readyStrategies.includes(strategy)) setRagStrategy(strategy);
          }}
          onRagRetry={() => void refreshDocuments()}
          onRagSelect={selectRagDocument}
          onRagDelete={(id) => void deleteRagDocument(id)}
          ragUploading={ragUploading}
          ragError={ragError}
          onRagUpload={uploadRagDocuments}
          onClearRagDocument={() => {
            setRagSelection({ selected: [], pending: [] });
            setRagConsentAccepted(false);
            setRagError("");
            setRagStrategy("kg");
          }}
        />
      </div>
    </ChatShell>
  );
}
