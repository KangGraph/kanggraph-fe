"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";

type Shared = { chat: { title: string }; messages: { id: string; role: string; parts?: { type: string; text?: string }[] }[] };

export default function SharedChat({ params }: { params: Promise<{ token: string }> }) {
  const [data, setData] = useState<Shared | null>(null);
  const [error, setError] = useState("");
  useEffect(() => { void params.then(({ token }) => api<Shared>(`/shared/${token}`)).then(setData).catch((e) => setError((e as Error).message)); }, [params]);
  return <main className="mx-auto min-h-screen max-w-3xl px-6 py-10"><h1 className="text-2xl font-semibold">{data?.chat.title ?? "Shared conversation"}</h1><p className="mb-8 mt-2 text-sm text-zinc-500">Read-only shared chat</p>{error && <p role="alert">{error}</p>}{data?.messages.map((message) => <article key={message.id} className="my-6"><strong>{message.role === "user" ? "You" : "KangGraph"}</strong>{message.parts?.map((part, i) => part.type === "text" ? <p key={i} className="whitespace-pre-wrap">{part.text}</p> : null)}</article>)}</main>;
}
