import React, { useCallback, useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import { useNavigate } from "react-router-dom";
import api, { getToken, getCsrfToken } from "../../lib/apiClient";
import { useAuth } from "../../contexts/AuthContext";

export interface CopilotMessage {
  role: "user" | "assistant";
  content: string;
  timestamp?: number;
}

interface ConversationSession {
  id: string;
  title: string;
  messages: CopilotMessage[];
  createdAt: number;
  updatedAt: number;
  entityType?: string;
  entityId?: string;
  entityLabel?: string;
}

export interface CopilotPanelProps {
  isOpen: boolean;
  onClose: () => void;
  entityType?: string;
  entityId?: string;
  entityLabel?: string;
}

// ── Salesforce Lightning design tokens ───────────────────────────────────────
const C = {
  brand:   "var(--op-accent)",
  brandDk: "var(--op-info)",
  navy:    "var(--op-text)",
  surface: "var(--op-surface, #fff)",
  bg:      "var(--op-bg, var(--op-bg))",
  border:  "var(--op-border, var(--op-border))",
  text:    "var(--op-text, var(--op-brand-dk))",
  textSub: "var(--op-secondary, #514F4D)",
  muted:   "var(--op-muted, var(--op-muted))" };

const STORAGE_KEY = "copilot_sessions_v2";
const MAX_SESSIONS = 50;

function loadSessions(): ConversationSession[] {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]") as ConversationSession[]; }
  catch { return []; }
}
function saveSessions(s: ConversationSession[]) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(s.slice(-MAX_SESSIONS))); } catch { /* quota */ }
}
function generateId() { return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`; }
function deriveTitle(msgs: CopilotMessage[]) {
  const t = msgs.find(m => m.role === "user")?.content.trim() ?? "";
  return t.length > 48 ? t.slice(0, 48) + "…" : t || "New conversation";
}
function resolveHref(href: string | undefined): { to: string | null; external: boolean } {
  if (!href) return { to: null, external: false };
  try {
    const u = new URL(href);
    if (u.hostname === "localhost" || u.hostname === window.location.hostname)
      return { to: u.pathname + u.search + u.hash, external: false };
  } catch { /* relative */ }
  if (href.startsWith("/")) return { to: href, external: false };
  return { to: null, external: true };
}

const SUGGESTIONS = [
  "Create a new lead",
  "Create a new account",
  "Create a contact",
  "Create a deal",
  "Open a ticket",
  "Summarize this record",
  "What are the next best actions?",
  "Draft a follow-up email",
  "Search for records",
];
const WORKFLOW_SUGGESTIONS = ["Create a workflow: notify owner when a lead is created", "Build a workflow: send email when deal stage changes to Closed Won", "Make a workflow: add contact to campaign when lead score exceeds 80", "List my workflows", "Build a workflow: create a task when a ticket is opened"];

// ── TypingDots ────────────────────────────────────────────────────────────────
function TypingDots() {
  return (
    <span aria-label="Generating" style={{ display: "inline-flex", gap: 4, alignItems: "center", padding: "4px 0" }}>
      {[0, 1, 2].map(i => (
        <span key={i} style={{ width: 6, height: 6, borderRadius: "50%", background: C.muted, display: "inline-block", animation: `cp-bounce 1.2s ease-in-out ${i * 0.18}s infinite` }} />
      ))}
      <style>{`
        @keyframes cp-bounce { 0%,60%,100%{transform:translateY(0);opacity:.35} 30%{transform:translateY(-4px);opacity:1} }
        @keyframes cp-slide  { from{opacity:0;transform:translateY(6px)} to{opacity:1;transform:translateY(0)} }
        @keyframes cp-in     { from{opacity:0;transform:translateX(20px) scale(.97)} to{opacity:1;transform:translateX(0) scale(1)} }
      `}</style>
    </span>
  );
}

// ── MessageBubble ─────────────────────────────────────────────────────────────
const FILE_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function MessageBubble({ message, isLatest, userInitials, userAvatar }: { message: CopilotMessage; isLatest?: boolean; userInitials?: string; userAvatar?: string | null }) {
  const isUser = message.role === "user";
  const [avatarError, setAvatarError] = useState(false);
  useEffect(() => { setAvatarError(false); /* eslint-disable-line react-hooks/set-state-in-effect */ }, [userAvatar]);
  const navigate = useNavigate();
  return (
    <div style={{ display: "flex", gap: 8, alignItems: "flex-end", flexDirection: isUser ? "row-reverse" : "row", animation: isLatest ? "cp-slide 0.2s ease-out" : "none" }}>
      {/* Avatar */}
      <div style={{ width: 28, height: 28, borderRadius: "50%", flexShrink: 0, background: isUser ? C.brand : C.navy, display: "flex", alignItems: "center", justifyContent: "center", fontSize: "0.6rem", fontWeight: 700, color: "#fff", overflow: "hidden", border: `1.5px solid ${isUser ? C.brandDk : "var(--op-brand)"}` }}>
        {isUser
          ? userAvatar && !avatarError
            ? <img src={userAvatar} alt={userInitials ?? "U"} style={{ width: "100%", height: "100%", objectFit: "cover" }} onError={() => setAvatarError(true)} />
            : <span>{userInitials ?? "U"}</span>
          : <img src="/chatbot/chatbot.png" alt="AI" style={{ width: "100%", height: "100%", objectFit: "cover" }} onError={e => { (e.currentTarget as HTMLImageElement).style.display = "none"; }} />
        }
      </div>
      {/* Bubble */}
      <div style={{ maxWidth: "78%", padding: "0.625rem 0.875rem", borderRadius: isUser ? "12px 12px 2px 12px" : "2px 12px 12px 12px", background: isUser ? C.brand : C.surface, color: isUser ? "#fff" : C.text, border: isUser ? "none" : `1px solid ${C.border}`, boxShadow: isUser ? "0 1px 4px rgba(1,118,211,0.2)" : "0 1px 3px rgba(0,0,0,0.06)", fontSize: "0.875rem", lineHeight: 1.55, wordBreak: "break-word" }}>
        {!message.content && !isUser ? <TypingDots /> : isUser ? (
          <span style={{ whiteSpace: "pre-wrap" }}>{message.content}</span>
        ) : (
          <div className="copilot-md">
            <ReactMarkdown components={{
              p: ({ children }) => <p style={{ margin: "0 0 0.4rem" }}>{children}</p>,
              a: ({ href, children }) => {
                const { to, external } = resolveHref(href);
                if (to && !external) return <button type="button" onClick={() => navigate(to)} style={{ background: "none", border: "none", padding: 0, color: C.brand, fontWeight: 500, cursor: "pointer", fontSize: "inherit", fontFamily: "inherit", textDecoration: "underline" }}>{children}</button>;
                return <a href={href} target="_blank" rel="noreferrer" style={{ color: C.brand, fontWeight: 500 }}>{children}</a>;
              },
              ul: ({ children }) => <ul style={{ margin: "0.2rem 0 0.4rem", paddingLeft: "1.2rem" }}>{children}</ul>,
              ol: ({ children }) => <ol style={{ margin: "0.2rem 0 0.4rem", paddingLeft: "1.2rem" }}>{children}</ol>,
              li: ({ children }) => <li style={{ marginBottom: "0.15rem" }}>{children}</li>,
              h1: ({ children }) => <h1 style={{ margin: "0.4rem 0 0.2rem", fontSize: "1rem", fontWeight: 700 }}>{children}</h1>,
              h2: ({ children }) => <h2 style={{ margin: "0.4rem 0 0.2rem", fontSize: "0.9375rem", fontWeight: 700 }}>{children}</h2>,
              h3: ({ children }) => <h3 style={{ margin: "0.3rem 0 0.15rem", fontSize: "0.875rem", fontWeight: 600 }}>{children}</h3>,
              strong: ({ children }) => <strong style={{ fontWeight: 600 }}>{children}</strong>,
              blockquote: ({ children }) => <blockquote style={{ margin: "0.4rem 0", padding: "0.4rem 0.75rem", borderLeft: `3px solid ${C.brand}`, background: "var(--op-badge-blue-bg)", borderRadius: "0 6px 6px 0" }}>{children}</blockquote>,
              code: ({ className, children, ...props }: React.HTMLAttributes<HTMLElement> & { className?: string }) => {
                const isBlock = className?.startsWith("language-");
                return isBlock
                  ? <pre style={{ background: "var(--op-brand-lt)", color: "var(--op-gray-200)", padding: "0.625rem 0.875rem", borderRadius: 6, overflowX: "auto", fontSize: "0.78rem", margin: "0.4rem 0" }}><code className={className} {...props}>{children}</code></pre>
                  : <code style={{ background: "var(--op-gray-100)", padding: "0.1rem 0.3rem", borderRadius: 4, fontSize: "0.78rem", color: "var(--op-chart-6)" }} {...props}>{children}</code>;
              } }}>{message.content}</ReactMarkdown>
          </div>
        )}
        {message.timestamp && (
          <div style={{ fontSize: "0.6rem", color: isUser ? "rgba(255,255,255,0.5)" : C.muted, marginTop: 3, textAlign: "right" }}>
            {new Date(message.timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
          </div>
        )}
      </div>
    </div>
  );
}

// ── HistoryPanel ──────────────────────────────────────────────────────────────
function HistoryPanel({ sessions, activeId, onSelect, onDelete, onNew, onClose }: {
  sessions: ConversationSession[]; activeId: string | null;
  onSelect: (id: string) => void; onDelete: (id: string) => void; onNew: () => void; onClose: () => void;
}) {
  const sorted = [...sessions].sort((a, b) => b.updatedAt - a.updatedAt);
  return (
    <div style={{ position: "absolute", inset: 0, zIndex: 10, background: C.surface, display: "flex", flexDirection: "column", animation: "cp-slide 0.18s ease-out" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "0 12px", height: 52, background: C.navy, flexShrink: 0 }}>
        <button type="button" onClick={onClose} style={{ background: "rgba(255,255,255,0.1)", border: "none", borderRadius: 6, width: 28, height: 28, color: "#fff", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}>
          <svg width="14" height="14" viewBox="0 0 14 14" fill="none"><path d="M9 1L3 7l6 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg>
        </button>
        <span style={{ color: "#fff", fontWeight: 700, fontSize: "0.875rem", flex: 1 }}>Conversation History</span>
        <button type="button" onClick={onNew} style={{ background: C.brand, border: "none", borderRadius: 6, padding: "4px 12px", color: "#fff", cursor: "pointer", fontSize: "0.75rem", fontWeight: 600, display: "flex", alignItems: "center", gap: 4 }}>
          <svg width="10" height="10" viewBox="0 0 10 10" fill="none"><path d="M5 1v8M1 5h8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/></svg>
          New
        </button>
      </div>
      <div style={{ flex: 1, overflowY: "auto" }}>
        {sorted.length === 0
          ? <div style={{ padding: "3rem 1rem", textAlign: "center", color: C.muted, fontSize: "0.875rem" }}>No conversations yet</div>
          : sorted.map(s => (
            <div key={s.id} onClick={() => onSelect(s.id)}
              style={{ display: "flex", alignItems: "center", gap: 10, padding: "0.75rem 1rem", background: s.id === activeId ? "var(--op-badge-blue-bg)" : "transparent", borderLeft: `3px solid ${s.id === activeId ? C.brand : "transparent"}`, borderBottom: `1px solid ${C.border}`, cursor: "pointer" }}
              onMouseEnter={e => { if (s.id !== activeId) e.currentTarget.style.background = C.bg; }}
              onMouseLeave={e => { if (s.id !== activeId) e.currentTarget.style.background = "transparent"; }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: "0.8125rem", fontWeight: s.id === activeId ? 600 : 400, color: s.id === activeId ? C.brand : C.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{s.title}</div>
                <div style={{ fontSize: "0.6875rem", color: C.muted, marginTop: 2 }}>
                  {s.messages.length} msg · {new Date(s.updatedAt).toLocaleDateString([], { month: "short", day: "numeric" })}
                  {s.entityLabel && ` · ${s.entityLabel}`}
                </div>
              </div>
              <button type="button" onClick={e => { e.stopPropagation(); onDelete(s.id); }}
                style={{ background: "none", border: "none", cursor: "pointer", color: C.border, padding: "2px 4px", borderRadius: 4, fontSize: "1rem", lineHeight: 1, flexShrink: 0 }}
                onMouseEnter={e => (e.currentTarget.style.color = "var(--op-badge-red)")}
                onMouseLeave={e => (e.currentTarget.style.color = C.border)}>×</button>
            </div>
          ))
        }
      </div>
    </div>
  );
}

// ── CopilotPanel ─────────────────────────────────────────────────────────────
export function CopilotPanel({ isOpen, onClose, entityType, entityId, entityLabel }: CopilotPanelProps) {
  const [sessions, setSessions] = useState<ConversationSession[]>(() => loadSessions());
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  const { user } = useAuth();
  const userInitials = user ? `${user.firstName?.[0] ?? ""}${user.lastName?.[0] ?? ""}`.toUpperCase() || "U" : "U";
  const [userAvatar, setUserAvatar] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function loadAvatar() {
      try {
        const { data } = await api.get("/api/users/me");
        const raw: string | null = (data as { avatarUrl?: string | null }).avatarUrl ?? null;
        if (!raw) { if (!cancelled) setUserAvatar(null); return; }
        const resolved = FILE_ID_RE.test(raw)
          ? (await api.get(`/api/files/${raw}/download`)).data?.downloadUrl ?? null
          : raw;
        if (!cancelled) setUserAvatar(resolved);
      } catch { if (!cancelled) setUserAvatar(null); }
    }
    void loadAvatar();
    return () => { cancelled = true; };
  }, []);

  const activeSession = sessions.find(s => s.id === activeSessionId) ?? null;
  const messages = React.useMemo(() => activeSession?.messages ?? [], [activeSession]);

  useEffect(() => { messagesEndRef.current?.scrollIntoView({ behavior: "smooth" }); }, [messages]);
  useEffect(() => { if (isOpen) setTimeout(() => inputRef.current?.focus(), 120); }, [isOpen]);
  useEffect(() => {
    if (!isOpen) return;
    const h = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", h);
    return () => document.removeEventListener("keydown", h);
  }, [isOpen, onClose]);
  useEffect(() => { saveSessions(sessions); }, [sessions]);

  const createSession = useCallback((): ConversationSession => {
    const s: ConversationSession = { id: generateId(), title: "New conversation", messages: [], createdAt: Date.now(), updatedAt: Date.now(), entityType, entityId, entityLabel };
    setSessions(prev => [...prev, s]);
    setActiveSessionId(s.id);
    return s;
  }, [entityType, entityId, entityLabel]);

  useEffect(() => {
    if (!isOpen) return;
    if (!activeSessionId) {
      const existing = sessions.filter(s => s.entityId === entityId || (!s.entityId && !entityId)).sort((a, b) => b.updatedAt - a.updatedAt)[0];
      if (existing) setActiveSessionId(existing.id);
      else createSession();
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  const updateSession = useCallback((id: string, updater: (s: ConversationSession) => ConversationSession) => {
    setSessions(prev => prev.map(s => s.id === id ? updater(s) : s));
  }, []);

  const sendMessage = useCallback(async (text?: string) => {
    const msgText = (text ?? input).trim();
    if (!msgText || isStreaming) return;
    setInput(""); setError(null);
    let sessionId = activeSessionId;
    if (!sessionId) { const s = createSession(); sessionId = s.id; }
    const userMsg: CopilotMessage = { role: "user", content: msgText, timestamp: Date.now() };
    updateSession(sessionId, s => ({ ...s, messages: [...s.messages, userMsg, { role: "assistant", content: "", timestamp: Date.now() }], title: s.messages.length === 0 ? deriveTitle([userMsg]) : s.title, updatedAt: Date.now() }));
    setIsStreaming(true);
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const token = getToken();
      const csrf = getCsrfToken();
      const currentMessages = [...(sessions.find(s => s.id === sessionId)?.messages ?? []), userMsg].filter(m => m.content.trim().length > 0);
      const response = await fetch("/api/copilot/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(csrf ? { "X-CSRF-Token": csrf } : {}) },
        body: JSON.stringify({ messages: currentMessages, entityType, entityId, sessionId }),
        signal: controller.signal });
      if (!response.ok || !response.body) throw new Error(`HTTP ${response.status}`);
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n"); buffer = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.startsWith("data: ")) continue;
          const raw = line.slice(6).trim(); if (!raw) continue;
          try {
            const parsed = JSON.parse(raw) as { content?: string; done?: boolean; error?: string };
            if (parsed.error) { setError(parsed.error); }
            else if (parsed.content) {
              updateSession(sessionId!, s => {
                const msgs = [...s.messages]; const last = msgs[msgs.length - 1];
                if (last?.role === "assistant") msgs[msgs.length - 1] = { ...last, content: last.content + parsed.content };
                return { ...s, messages: msgs, updatedAt: Date.now() };
              });
            }
          } catch { /* ignore */ }
        }
      }
    } catch (err) {
      if ((err as Error).name !== "AbortError") {
        setError("Failed to connect to AI assistant. Please try again.");
        updateSession(sessionId!, s => { const msgs = [...s.messages]; if (msgs[msgs.length - 1]?.role === "assistant" && !msgs[msgs.length - 1]?.content) msgs.pop(); return { ...s, messages: msgs }; });
      }
    } finally { setIsStreaming(false); abortRef.current = null; }
  }, [input, isStreaming, activeSessionId, sessions, entityType, entityId, createSession, updateSession]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void sendMessage(); } };
  const handleStop = () => { abortRef.current?.abort(); setIsStreaming(false); };
  const handleNewChat = () => { createSession(); setShowHistory(false); setError(null); };
  const handleSelectSession = (id: string) => { setActiveSessionId(id); setShowHistory(false); setError(null); };
  const handleDeleteSession = (id: string) => {
    setSessions(prev => prev.filter(s => s.id !== id));
    if (activeSessionId === id) {
      const remaining = sessions.filter(s => s.id !== id);
      if (remaining.length > 0) setActiveSessionId(remaining[remaining.length - 1]!.id);
      else createSession();
    }
  };

  if (!isOpen) return null;

  return (
    <>
      <div onClick={onClose} style={{ position: "fixed", inset: 0, zIndex: 9998, background: "rgba(0,0,0,0.2)" }} aria-hidden="true" />
      <div role="dialog" aria-label="AI Copilot" aria-modal="true" style={{ position: "fixed", top: 84, right: 16, bottom: 16, width: 420, maxWidth: "calc(100vw - 32px)", zIndex: 9999, display: "flex", flexDirection: "column", background: C.surface, borderRadius: 8, boxShadow: "0 8px 32px rgba(0,0,0,0.18)", overflow: "hidden", border: `1px solid ${C.border}`, animation: "cp-in 0.2s ease-out", fontFamily: '"Salesforce Sans","Inter",system-ui,sans-serif' }}>

        {/* ── Header — Salesforce navy ── */}
        <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "0 12px", height: 52, background: C.navy, flexShrink: 0 }}>
          <div style={{ width: 30, height: 30, borderRadius: "50%", overflow: "hidden", flexShrink: 0, border: "1.5px solid rgba(255,255,255,0.25)", background: "rgba(255,255,255,0.1)" }}>
            <img src="/chatbot/chatbot.png" alt="AI Copilot" style={{ width: "100%", height: "100%", objectFit: "cover" }} onError={e => { (e.currentTarget as HTMLImageElement).style.display = "none"; }} />
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ color: "#fff", fontWeight: 700, fontSize: "0.875rem", lineHeight: 1.2 }}>AI Copilot</div>
            <div style={{ color: "rgba(255,255,255,0.55)", fontSize: "0.6875rem", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {entityLabel ?? `${sessions.length} conversation${sessions.length !== 1 ? "s" : ""}`}
            </div>
          </div>
          {[
            { title: "History", active: showHistory, onClick: () => setShowHistory(h => !h), d: "M12 8v4l3 3M3.05 11a9 9 0 1 0 .5-3M3 4v4h4" },
            { title: "New chat", active: false, onClick: handleNewChat, d: "M6.5 1v11M1 6.5h11" },
            { title: "Close", active: false, onClick: onClose, d: "M1 1l10 10M11 1L1 11" },
          ].map(btn => (
            <button key={btn.title} type="button" title={btn.title} onClick={btn.onClick}
              style={{ background: btn.active ? "rgba(255,255,255,0.22)" : "rgba(255,255,255,0.08)", border: "none", borderRadius: 6, width: 28, height: 28, color: "#fff", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}
              onMouseEnter={e => (e.currentTarget.style.background = "rgba(255,255,255,0.22)")}
              onMouseLeave={e => (e.currentTarget.style.background = btn.active ? "rgba(255,255,255,0.22)" : "rgba(255,255,255,0.08)")}>
              <svg width="13" height="13" viewBox="0 0 13 13" fill="none"><path d={btn.d} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg>
            </button>
          ))}
        </div>

        {/* ── History overlay ── */}
        {showHistory && <HistoryPanel sessions={sessions} activeId={activeSessionId} onSelect={handleSelectSession} onDelete={handleDeleteSession} onNew={handleNewChat} onClose={() => setShowHistory(false)} />}

        {/* ── Messages ── */}
        <div style={{ flex: 1, overflowY: "auto", padding: "1rem", display: "flex", flexDirection: "column", gap: 12, background: C.bg }} aria-live="polite">
          {messages.length === 0 && (
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", padding: "2rem 1rem", gap: 12, textAlign: "center" }}>
              <div style={{ width: 52, height: 52, borderRadius: "50%", overflow: "hidden", background: C.navy, border: `2px solid ${C.brand}` }}>
                <img src="/chatbot/chatbot.png" alt="AI Copilot" style={{ width: "100%", height: "100%", objectFit: "cover" }} onError={e => { (e.currentTarget as HTMLImageElement).style.display = "none"; }} />
              </div>
              <div>
                <div style={{ fontSize: "0.9375rem", fontWeight: 700, color: C.text, marginBottom: 4 }}>How can I help?</div>
                <div style={{ fontSize: "0.8125rem", color: C.muted }}>
                  {entityType === "workflow" ? "Describe what you want to automate and I'll build the workflow."
                    : entityLabel ? `Context: "${entityLabel}". Ask me anything or create records.`
                    : "Create leads, accounts, contacts, deals, tickets — or ask about your data."}
                </div>
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6, justifyContent: "center" }}>
                {(entityType === "workflow" ? WORKFLOW_SUGGESTIONS : SUGGESTIONS).map(s => (
                  <button key={s} type="button" onClick={() => void sendMessage(s)}
                    style={{ padding: "5px 12px", background: C.surface, border: `1px solid ${C.border}`, borderRadius: 20, cursor: "pointer", fontSize: "0.75rem", color: C.textSub, fontFamily: "inherit" }}
                    onMouseEnter={e => { e.currentTarget.style.borderColor = C.brand; e.currentTarget.style.color = C.brand; }}
                    onMouseLeave={e => { e.currentTarget.style.borderColor = C.border; e.currentTarget.style.color = C.textSub; }}>
                    {s}
                  </button>
                ))}
              </div>
            </div>
          )}
          {messages.map((msg, i) => <MessageBubble key={i} message={msg} isLatest={i === messages.length - 1} userInitials={userInitials} userAvatar={userAvatar} />)}
          {error && (
            <div role="alert" style={{ padding: "0.5rem 0.75rem", background: "var(--op-danger-bg)", border: "1px solid var(--op-danger-bg)", borderRadius: 6, color: "var(--op-badge-red)", fontSize: "0.8125rem", display: "flex", alignItems: "center", gap: 6 }}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="2"/><path d="M12 8v4M12 16h.01" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/></svg>
              {error}
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* ── Input ── */}
        <div style={{ padding: "10px 12px 12px", borderTop: `1px solid ${C.border}`, background: C.surface, flexShrink: 0 }}>
          <div style={{ display: "flex", gap: 8, alignItems: "flex-end", background: C.bg, border: `1.5px solid ${isStreaming ? C.brand : C.border}`, borderRadius: 6, padding: "6px 8px", transition: "border-color 0.15s" }}>
            <textarea ref={inputRef} value={input} onChange={e => setInput(e.target.value)} onKeyDown={handleKeyDown}
              placeholder="Ask anything or say 'create a lead'… (Enter to send)" disabled={isStreaming} rows={1}
              style={{ flex: 1, border: "none", outline: "none", resize: "none", background: "transparent", fontSize: "0.875rem", lineHeight: 1.5, color: C.text, fontFamily: "inherit", maxHeight: 120, overflowY: "auto" }}
              aria-label="Message input"
              onInput={e => { const el = e.currentTarget; el.style.height = "auto"; el.style.height = Math.min(el.scrollHeight, 120) + "px"; }} />
            {isStreaming ? (
              <button type="button" onClick={handleStop} title="Stop" style={{ flexShrink: 0, width: 30, height: 30, borderRadius: 4, background: "var(--op-danger-bg)", border: "1px solid var(--op-danger-bg)", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", color: "var(--op-badge-red)" }}>
                <svg width="10" height="10" viewBox="0 0 10 10" fill="currentColor"><rect x="1" y="1" width="8" height="8" rx="1.5"/></svg>
              </button>
            ) : (
              <button type="button" onClick={() => void sendMessage()} disabled={!input.trim()} title="Send"
                style={{ flexShrink: 0, width: 30, height: 30, borderRadius: 4, background: input.trim() ? C.brand : C.border, border: "none", cursor: input.trim() ? "pointer" : "default", display: "flex", alignItems: "center", justifyContent: "center", color: input.trim() ? "#fff" : C.muted, transition: "background 0.15s" }}>
                <svg width="13" height="13" viewBox="0 0 13 13" fill="none"><path d="M1 6.5h11M6.5 1l5.5 5.5-5.5 5.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg>
              </button>
            )}
          </div>
          <div style={{ marginTop: 4, fontSize: "0.6rem", color: C.muted, textAlign: "center" }}>AI may make mistakes · Shift+Enter for new line</div>
        </div>
      </div>
    </>
  );
}

export default CopilotPanel;