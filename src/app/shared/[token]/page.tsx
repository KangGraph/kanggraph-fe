"use client";

import type { UIMessage } from "ai";
import { Globe } from "lucide-react";
import { useEffect, useState } from "react";
import { ChatTranscript } from "@/components/chat/chat-transcript";
import { api, ApiError } from "@/lib/api";

type SharedChat = { chat: { title: string }; messages: UIMessage[] };

function sharedErrorText(failure: unknown) {
  if (failure instanceof ApiError) {
    if (failure.code === "private_document_chat" || failure.status === 403)
      return "This conversation can’t be shared because it uses private PDF documents.";
    if (failure.status === 404 || failure.status === 410)
      return "This shared link is no longer available.";
  }
  return failure instanceof Error
    ? failure.message
    : "Could not open this conversation.";
}

export default function SharedChatPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const [data, setData] = useState<SharedChat>();
  const [error, setError] = useState("");

  useEffect(() => {
    let current = true;
    void params
      .then(({ token }) =>
        api<SharedChat>(`/shared/${encodeURIComponent(token)}`),
      )
      .then((value) => {
        if (current) setData(value);
      })
      .catch((failure: unknown) => {
        if (current) setError(sharedErrorText(failure));
      });
    return () => {
      current = false;
    };
  }, [params]);

  return (
    <main className="flex h-dvh flex-col overflow-hidden bg-sidebar">
      <header className="flex min-h-14 items-center gap-2 px-4 text-sm md:px-6">
        <Globe size={15} className="text-muted-foreground" />
        <h1 className="truncate font-medium">
          {data?.chat.title ?? "Shared conversation"}
        </h1>
        <span className="ml-auto shrink-0 text-xs text-muted-foreground">
          Read-only shared chat
        </span>
      </header>
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden border-t bg-background md:rounded-t-xl">
        <ChatTranscript
          messages={data?.messages ?? []}
          status={error ? "error" : "ready"}
          error={error}
          readOnly
        >
          {!error && (
            <p className="text-sm text-muted-foreground" role="status">
              {data ? "No messages yet." : "Loading conversation…"}
            </p>
          )}
        </ChatTranscript>
      </div>
    </main>
  );
}
