"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { DefaultChatTransport, type UIMessage } from "ai";
import { useChat } from "@ai-sdk/react";
import { API_BASE, api } from "@/lib/api";

type Chat = { id: string; title: string; modelId?: string; visibility?: string };
type Model = { id: string; name: string; capabilities?: string[] };
type Message = { id?: string; role: string; content?: string; parts?: { type: string; text?: string; url?: string; filename?: string }[] };
const fileUrl = (url: string) => new URL(url, API_BASE).toString();



export default function Home() {
  const [user, setUser] = useState<{ email: string } | null>(null);
  const [chats, setChats] = useState<Chat[]>([]);
  const [chatId, setChatId] = useState("");
  const chatIdRef = useRef("");
  const [uploads, setUploads] = useState<{ id: string; name: string; contentType: string; size: number; url: string }[]>([]);
  const [artifacts, setArtifacts] = useState<{ id: string; kind: string; title: string; content: string }[]>([]);
  const [versions, setVersions] = useState<{ id: string; content: string; createdAt?: string }[]>([]);
  const [models, setModels] = useState<Model[]>([]);
  const [modelId, setModelId] = useState("");
  // SDK invokes prepareSendMessagesRequest only at send time, after the ref update.
  // eslint-disable-next-line react-hooks/refs
  const chat = useChat({ id: chatId || "kanggraph-chat", transport: new DefaultChatTransport({ api: `${API_BASE}/chats/pending/stream`, credentials: "include", prepareSendMessagesRequest: ({ messages }) => {
    return { api: `${API_BASE}/chats/${chatIdRef.current || "pending"}/stream`, body: { messages, modelId } };
  } }) });
  const messages = chat.messages;
  const [prompt, setPrompt] = useState("");
  const [search, setSearch] = useState("");
  const [auth, setAuth] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [visibility, setVisibility] = useState("private");
  const [artifactDraft, setArtifactDraft] = useState<{ id?: string; kind: string; title: string; content: string }>({ kind: "text", title: "Untitled", content: "" });

  async function refresh() {
    try {
      const [session, history, available] = await Promise.all([
        api<{ user: { email: string } }>("/auth/session"),
        api<{ chats: Chat[] }>("/chats"),
        api<{ models: Model[]; defaultModelId: string }>("/models"),
      ]);
      setUser(session.user); setChats(history.chats); setModels(available.models); setModelId((current) => current || available.defaultModelId);
    } catch { setUser(null); }
  }
  useEffect(() => { void Promise.resolve().then(refresh); }, []);

  async function openChat(id: string) {
    chatIdRef.current = id;
    setChatId(id);
    try { const data = await api<{ chat: Chat; messages: Message[] }>(`/chats/${id}`); chat.setMessages(data.messages as UIMessage[]); setModelId(data.chat.modelId ?? modelId); setVisibility(data.chat.visibility ?? "private"); const saved = await api<{ artifacts: { id: string; kind: string; title: string; content: string }[] }>(`/chats/${id}/artifacts`); setArtifacts(saved.artifacts); }
    catch (e) { setError((e as Error).message); }
  }
  async function newChat() {
    try { const result = await api<{ chat: Chat }>("/chats", { method: "POST", body: JSON.stringify({ modelId }) }); await refresh(); await openChat(result.chat.id); }
    catch (e) { setError((e as Error).message); }
  }
  async function send(text = prompt) {
    if (!text.trim() || busy) return;
    let id = chatId;
    if (!id) { const created = await api<{ chat: Chat }>("/chats", { method: "POST", body: JSON.stringify({ modelId }) }); id = created.chat.id; chatIdRef.current = id; setChatId(id); }
    if (id !== chatId) { chatIdRef.current = id; setChatId(id); }
    setPrompt(""); setBusy(true); setError("");
    try { await chat.sendMessage({ text, files: uploads.map((file) => ({ type: "file" as const, url: fileUrl(file.url), mediaType: file.contentType, filename: file.name })) }); setUploads([]); await refresh(); }
    catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  async function signIn(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = new FormData(event.currentTarget);
    try { await api(auth ? "/auth/register" : "/auth/login", { method: "POST", body: JSON.stringify({ email: form.get("email"), password: form.get("password") }) }); setAuth(false); await refresh(); }
    catch (e) { setError((e as Error).message); }
  }
  if (!user) return <main className="grid min-h-screen place-items-center bg-[#f7f7f5] p-6 text-zinc-900"><form onSubmit={signIn} className="w-full max-w-sm rounded-2xl border bg-white p-8 shadow-sm"><h1 className="text-2xl font-semibold">KangGraph</h1><p className="mt-2 text-sm text-zinc-500">A clear space to think with AI.</p><label className="mt-7 block text-sm">Email<input required name="email" type="email" className="mt-2 w-full rounded-lg border p-3" /></label><label className="mt-4 block text-sm">Password<input required name="password" type="password" className="mt-2 w-full rounded-lg border p-3" /></label><button className="mt-6 w-full rounded-lg bg-zinc-900 p-3 text-white">{auth ? "Create account" : "Sign in"}</button><button type="button" onClick={() => setAuth(!auth)} className="mt-4 w-full text-sm text-zinc-600">{auth ? "Already have an account? Sign in" : "Create an account"}</button>{error && <p role="alert" className="mt-3 text-sm text-red-600">{error}</p>}</form></main>;
  return <main className="flex h-dvh bg-white text-zinc-900"><aside className="hidden w-72 shrink-0 flex-col border-r bg-[#fafaf9] p-4 sm:flex"><div className="mb-8 flex items-center justify-between"><strong className="text-lg">KangGraph</strong><button onClick={() => void api("/auth/logout", { method: "POST" }).then(() => setUser(null))} aria-label="Sign out" className="text-xs text-zinc-500">Sign out</button></div><button onClick={() => void newChat()} className="rounded-lg bg-zinc-900 px-4 py-3 text-left text-sm text-white">＋ New chat</button><input aria-label="Search chats" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search conversations" className="my-4 rounded-lg border bg-white px-3 py-2 text-sm"/><div className="flex-1 overflow-y-auto">{chats.filter((c) => c.title.toLowerCase().includes(search.toLowerCase())).map((item) => <div key={item.id} className="flex items-center"><button onClick={() => void openChat(item.id)} className={`min-w-0 flex-1 truncate rounded-md px-3 py-2 text-left text-sm hover:bg-zinc-100 ${item.id === chatId ? "bg-zinc-100" : ""}`}>{item.title}</button><button aria-label={`Delete ${item.title}`} onClick={async () => { await api(`/chats/${item.id}`, { method: "DELETE" }); setChats((current) => current.filter((c) => c.id !== item.id)); if (chatId === item.id) { setChatId(""); chat.setMessages([]); } }}>×</button></div>)}</div><p className="truncate border-t pt-3 text-xs text-zinc-500">{user.email}</p></aside><section className="flex min-w-0 flex-1 flex-col"><header className="flex h-14 items-center justify-between border-b px-5"><span className="font-medium">{chatId ? chats.find((c) => c.id === chatId)?.title ?? "Chat" : "New conversation"}</span><select aria-label="Model" value={modelId} onChange={(e) => { setModelId(e.target.value); if (chatId) void api(`/chats/${chatId}`, { method: "PATCH", body: JSON.stringify({ modelId: e.target.value }) }); }} className="rounded-md border bg-white px-3 py-2 text-sm">{models.map((model) => <option key={model.id} value={model.id}>{model.name}</option>)}</select><select aria-label="Visibility" value={visibility} onChange={(e) => { setVisibility(e.target.value); if (chatId) void api(`/chats/${chatId}`, { method: "PATCH", body: JSON.stringify({ visibility: e.target.value }) }); }}><option value="private">Private</option><option value="public">Public</option></select><button onClick={async () => { if (!chatId) return; const result = await api<{ shareId: string; url: string }>(`/chats/${chatId}/share`, { method: "POST" }); await navigator.clipboard.writeText(`${window.location.origin}/shared/${result.shareId}`); }}>Share</button><button onClick={() => { setArtifactDraft({ kind: "text", title: "Untitled", content: "" }); }}>Artifacts</button></header><div className="flex-1 overflow-y-auto px-5 py-8"><div className="mx-auto flex max-w-3xl flex-col gap-7">{messages.length === 0 ? <div className="py-[16vh]"><h1 className="text-center text-3xl font-medium tracking-tight">What are we thinking through?</h1><p className="mt-3 text-center text-zinc-500">Ask a question, explore an idea, or start with a prompt.</p><div className="mt-8 grid gap-3 sm:grid-cols-2">{["Help me understand a complex idea", "Draft a thoughtful project plan", "Explore a new perspective", "Turn these notes into a summary"].map((item) => <button key={item} onClick={() => void send(item)} className="rounded-xl border p-4 text-left text-sm hover:bg-zinc-50">{item}</button>)}</div></div> : messages.map((message, index) => <article key={message.id ?? index} className={message.role === "user" ? "ml-auto max-w-[85%] rounded-2xl bg-zinc-100 px-5 py-3" : "max-w-full py-2 leading-7"}><div className="mb-1 text-xs font-medium text-zinc-500">{message.role === "user" ? "You" : "KangGraph"}</div><div className="whitespace-pre-wrap">{message.parts.map((part) => part.type === "text" ? part.text : part.type === "reasoning" ? part.text : part.type === "file" ? <a key={part.url} href={part.url ? fileUrl(part.url) : "#"}>{part.filename ?? "Attachment"}</a> : null)}</div>{message.role === "assistant" && <div className="flex gap-2"><button onClick={() => void api(`/chats/${chatId}/vote`, { method: "POST", body: JSON.stringify({ messageId: message.id, vote: "up" }) })}>Helpful</button><button onClick={() => void api(`/chats/${chatId}/vote`, { method: "POST", body: JSON.stringify({ messageId: message.id, vote: "down" }) })}>Not helpful</button><button onClick={() => void chat.regenerate()}>Regenerate</button>{chat.status === "error" && <button onClick={() => void chat.regenerate()}>Retry response</button>}</div>}{message.role === "user" && <button onClick={() => { const text = message.parts.map((p) => p.type === "text" ? p.text : "").join(""); chat.setMessages(messages.slice(0, index)); void send(text); }}>Edit & resend</button>}</article>)}</div>{error && <p role="alert" className="mx-auto mt-4 max-w-3xl text-sm text-red-600">{error}</p>}</div>{chatId && <aside className="hidden w-80 border-l p-3 lg:block"><h2>Artifacts</h2><div className="flex gap-1">{["text", "code", "image", "sheet"].map((kind) => <button key={kind} onClick={() => setArtifactDraft({ kind, title: "Untitled", content: "" })}>{kind}</button>)}</div><select aria-label="Saved artifact" onChange={(e) => { const item = artifacts.find((a) => a.id === e.target.value); if (item) { setArtifactDraft(item); void api<{ versions: { id: string; content: string; createdAt?: string }[] }>(`/chats/${chatId}/artifacts/${item.id}/versions`).then((result) => setVersions(result.versions)).catch((error) => setError((error as Error).message)); } else setVersions([]); }}><option value="">New artifact</option>{artifacts.map((a) => <option key={a.id} value={a.id}>{a.title}</option>)}</select><input value={artifactDraft.title} onChange={(e) => setArtifactDraft({ ...artifactDraft, title: e.target.value })} aria-label="Artifact title"/><select aria-label="Artifact version" value="" onChange={(e) => { const version = versions.find((v) => v.id === e.target.value); if (version) setArtifactDraft((draft) => ({ ...draft, content: version.content })); }}><option value="">Versions ({versions.length})</option>{versions.map((version) => <option key={version.id} value={version.id}>{version.createdAt ?? version.id}</option>)}</select><textarea value={artifactDraft.content} onChange={(e) => setArtifactDraft({ ...artifactDraft, content: e.target.value })} aria-label="Artifact content"/><button onClick={async () => { if (!chatId) return; const path = artifactDraft.id ? `/chats/${chatId}/artifacts/${artifactDraft.id}` : `/chats/${chatId}/artifacts`; const result = await api<{ artifact: typeof artifactDraft }>(path, { method: artifactDraft.id ? "PATCH" : "POST", body: JSON.stringify(artifactDraft.id ? { content: artifactDraft.content } : artifactDraft) }); setArtifactDraft(result.artifact); setArtifacts((current) => [...current.filter((a) => a.id !== result.artifact.id), result.artifact as { id: string; kind: string; title: string; content: string }]); void api<{ versions: { id: string; content: string; createdAt?: string }[] }>(`/chats/${chatId}/artifacts/${result.artifact.id}/versions`).then((saved) => setVersions(saved.versions)).catch((e) => setError((e as Error).message)); }}>Save artifact</button>{artifactDraft.kind === "code" && <iframe title="Sandboxed code preview" sandbox="allow-scripts" srcDoc={`<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; connect-src 'none'"><script>${artifactDraft.content}</script>`} />}</aside>}<form onSubmit={(e) => { e.preventDefault(); void send(); }} className="mx-auto mb-5 w-full max-w-3xl px-4"><div className="rounded-2xl border bg-white p-3 shadow-sm focus-within:ring-2 focus-within:ring-zinc-300"><input id="files" type="file" multiple className="hidden" onChange={async (e) => { for (const file of Array.from(e.target.files ?? [])) { const form = new FormData(); form.append("file", file); const result = await api<{ attachment: { id: string; name: string; contentType: string; size: number; url: string } }>("/files/upload", { method: "POST", body: form }); setUploads((items) => [...items, result.attachment]); } e.currentTarget.value = ""; }} /><label htmlFor="files" className="cursor-pointer text-sm">Attach</label>{uploads.map((file) => <span key={file.id} className="mr-2 inline-flex items-center gap-2 rounded bg-zinc-100 px-2 py-1">{file.contentType.startsWith("image/") ? <Image src={fileUrl(file.url)} alt={file.name} width={40} height={40} unoptimized className="size-10 rounded object-cover" /> : <span className="text-xs">{file.name} · {file.contentType || "file"}</span>}<button type="button" aria-label={`Remove ${file.name}`} onClick={() => setUploads((items) => items.filter((item) => item.id !== file.id))}>×</button></span>)}<textarea aria-label="Message" value={prompt} onChange={(e) => setPrompt(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(); } }} placeholder="Message KangGraph…" className="max-h-40 min-h-12 w-full resize-y bg-transparent p-2 outline-none"/><div className="flex justify-end"><button disabled={busy} className="rounded-lg bg-zinc-900 px-4 py-2 text-sm text-white disabled:opacity-50">{busy ? "Thinking…" : "Send"}</button>{busy && <button type="button" onClick={() => chat.stop()}>Stop</button>}</div></div><p className="mt-2 text-center text-xs text-zinc-400">AI can make mistakes. Check important information.</p></form></section></main>;
}
