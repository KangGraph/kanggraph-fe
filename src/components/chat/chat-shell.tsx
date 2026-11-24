// Adapted from Vercel chatbot (Apache-2.0), components/chat/{shell,app-sidebar,chat-header,sidebar-history,sidebar-user-nav,visibility-selector}.tsx.
import {
  FileText,
  Globe,
  Lock,
  LogOut,
  MessageSquare,
  PanelLeft,
  PenSquare,
  Share2,
  Sun,
  Trash2,
} from "lucide-react";
import { useSyncExternalStore, type ReactNode } from "react";
import { useState } from "react";

type Chat = { id: string; title: string; createdAt?: string };
type Visibility = "private" | "public";
type Theme = "system" | "light" | "dark";

type Props = {
  children: ReactNode;
  artifact?: ReactNode;
  email: string;
  chats: Chat[];
  activeId: string;
  visibility: Visibility;
  onNewChat: () => void;
  onOpenChat: (id: string) => void;
  onDeleteChat: (id: string) => void;
  onSignOut: () => void;
  onVisibilityChange: (visibility: Visibility) => void;
  onShare: () => void;
  onOpenArtifacts: () => void;
  busy?: boolean;
};

function getTheme(): Theme {
  const saved = localStorage.getItem("theme");
  return saved === "dark" || saved === "light" ? saved : "system";
}

function subscribeTheme(notify: () => void) {
  const media = matchMedia("(prefers-color-scheme: dark)");
  const apply = () => {
    const theme = getTheme();
    document.documentElement.classList.toggle(
      "dark",
      theme === "dark" || (theme === "system" && media.matches),
    );
    notify();
  };
  apply();
  media.addEventListener("change", apply);
  window.addEventListener("storage", apply);
  window.addEventListener("chat-theme", apply);
  return () => {
    media.removeEventListener("change", apply);
    window.removeEventListener("storage", apply);
    window.removeEventListener("chat-theme", apply);
  };
}

function historyGroup(timestamp?: string) {
  const today = new Date();
  const date = new Date(timestamp ?? "");
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return "Today";
  if (date.toDateString() === yesterday.toDateString()) return "Yesterday";
  const age = today.getTime() - date.getTime();
  if (age < 7 * 86_400_000) return "Last 7 days";
  if (age < 30 * 86_400_000) return "Last 30 days";
  return "Older";
}

export function ChatShell(props: Props) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const theme = useSyncExternalStore(subscribeTheme, getTheme, () => "system");
  const groups = new Map<string, Chat[]>();
  for (const chat of props.chats) {
    const label = historyGroup(chat.createdAt);
    const group = groups.get(label);
    if (group) group.push(chat);
    else groups.set(label, [chat]);
  }

  return (
    <div
      className="chat-shell"
      onKeyDown={(event) => {
        if (event.key === "Escape") setMobileOpen(false);
      }}
    >
      {mobileOpen && (
        <button
          className="chat-scrim"
          aria-label="Close navigation"
          onClick={() => setMobileOpen(false)}
        />
      )}
      <aside
        id="chat-sidebar"
        className={`chat-sidebar ${collapsed ? "is-collapsed" : ""} ${mobileOpen ? "is-mobile-open" : ""}`}
        aria-label="Chat navigation"
      >
        <div className="sidebar-brand">
          {!collapsed && (
            <>
              <MessageSquare size={16} aria-hidden />
              <strong>KangGraph</strong>
            </>
          )}
          <button
            className="icon-action"
            aria-label={
              mobileOpen
                ? "Close sidebar"
                : collapsed
                  ? "Expand sidebar"
                  : "Collapse sidebar"
            }
            onClick={() =>
              mobileOpen ? setMobileOpen(false) : setCollapsed(!collapsed)
            }
          >
            <PanelLeft size={16} />
          </button>
        </div>
        <button
          className="new-chat"
          disabled={props.busy}
          onClick={() => {
            props.onNewChat();
            setMobileOpen(false);
          }}
          aria-label="New chat"
        >
          <PenSquare size={16} />
          {!collapsed && "New chat"}
        </button>
        {!collapsed && (
          <div className="chat-history">
            {[...groups].map(([label, chats]) => (
              <section key={label}>
                <h2>{label}</h2>
                {chats.map((chat) => (
                  <div
                    className={`history-row ${chat.id === props.activeId ? "active" : ""}`}
                    key={chat.id}
                  >
                    <button
                      className="history-title"
                      aria-current={
                        chat.id === props.activeId ? "page" : undefined
                      }
                      disabled={props.busy}
                      onClick={() => {
                        props.onOpenChat(chat.id);
                        setMobileOpen(false);
                      }}
                      title={chat.title}
                    >
                      {chat.title}
                    </button>
                    <button
                      className="history-delete"
                      disabled={props.busy}
                      aria-label={`Delete ${chat.title}`}
                      onClick={() => props.onDeleteChat(chat.id)}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
              </section>
            ))}
          </div>
        )}
        <div className="sidebar-bottom">
          {!collapsed && (
            <label className="theme-picker">
              <Sun size={16} />
              <select
                aria-label="Theme"
                value={theme}
                onChange={(event) => {
                  localStorage.setItem("theme", event.target.value);
                  window.dispatchEvent(new Event("chat-theme"));
                }}
              >
                <option value="system">System theme</option>
                <option value="light">Light theme</option>
                <option value="dark">Dark theme</option>
              </select>
            </label>
          )}
          <button
            onClick={props.onSignOut}
            disabled={props.busy}
            aria-label="Sign out"
            title="Sign out"
          >
            <LogOut size={16} />
            {!collapsed && <span>{props.email}</span>}
          </button>
        </div>
      </aside>
      <div className="chat-main">
        <header className="chat-topbar">
          <button
            className="mobile-menu"
            aria-label="Open navigation"
            aria-controls="chat-sidebar"
            aria-expanded={mobileOpen}
            onClick={() => {
              setCollapsed(false);
              setMobileOpen(true);
            }}
          >
            <PanelLeft size={16} />
          </button>
          <label className="visibility flex items-center gap-1.5">
            {props.visibility === "public" ? (
              <Globe size={14} aria-hidden />
            ) : (
              <Lock size={14} aria-hidden />
            )}
            <select
              aria-label="Chat visibility"
              disabled={props.busy}
              value={props.visibility}
              onChange={(event) =>
                props.onVisibilityChange(event.target.value as Visibility)
              }
            >
              <option value="private">Private</option>
              <option value="public">Public</option>
            </select>
          </label>
          <span className="topbar-spacer" />
          <button
            className="icon-action"
            onClick={props.onShare}
            disabled={!props.activeId || props.busy}
            aria-label="Share chat"
            title="Share chat"
          >
            <Share2 size={16} />
          </button>
          <button
            className="icon-action"
            onClick={props.onOpenArtifacts}
            disabled={!props.activeId}
            aria-label="Open artifacts"
            title="Artifacts"
          >
            <FileText size={16} />
          </button>
        </header>
        <div className="conversation-canvas">
          <main>{props.children}</main>
        </div>
      </div>
      {props.artifact && (
        <aside className="artifact-panel">{props.artifact}</aside>
      )}
    </div>
  );
}
