import React, { useMemo, useState } from "react";
import { format, formatDistanceToNow, isYesterday, isToday } from "date-fns";
import { useQuery } from "@tanstack/react-query";
import {
  PhoneCall, Mail, StickyNote, CalendarClock, ListTodo, RefreshCw,
  Flag, ArrowRight, PlusCircle, Paperclip, Send, Download, FileText,
  UserRound, Clock, Inbox, AtSign,
} from "lucide-react";
import { useLeadActivities, useEntityComments, useCreateLeadActivity, useUploadLeadFile, useFileDownload, useLeadFiles } from "../hooks";
import { customFetch } from "@workspace/api-client-react";
import { useAuth } from "@shared/contexts/AuthContext";

const LOG_TYPES = ["call", "email", "note", "task", "meeting", "status_change"];

const ASSIGNABLE_TYPES = new Set(["call", "email", "task", "meeting"]);

const TYPE_META: Record<string, { label: string; icon: React.ComponentType<{ size?: number }> }> = {
  call: { label: "CALL", icon: PhoneCall },
  email: { label: "EMAIL", icon: Mail },
  note: { label: "NOTE", icon: StickyNote },
  task: { label: "TASK", icon: ListTodo },
  meeting: { label: "MEETING", icon: CalendarClock },
  status_change: { label: "STATUS", icon: RefreshCw },
  stage_change: { label: "STATUS", icon: RefreshCw },
  created: { label: "CREATED", icon: PlusCircle },
  qualified: { label: "QUALIFIED", icon: Flag },
  converted: { label: "CONVERTED", icon: ArrowRight },
  score_update: { label: "SCORE", icon: Flag },
  conversion: { label: "CONVERTED", icon: ArrowRight },
  comment: { label: "COMMENT", icon: UserRound },
};

const NOISE_TYPES = new Set(["updated"]);
const STATUS_COLORS: Record<string, string> = {
  new: "var(--op-info)",
  contacted: "var(--op-warning)",
  qualified: "var(--op-success)",
  unqualified: "var(--op-danger)",
  converted: "var(--op-info)",
  draft: "var(--op-gray-400)",
  nurturing: "var(--op-warning)",
  archived: "var(--op-gray-400)",
};

interface FeedEntry {
  key: string;
  kind: "log" | "comment";
  type: string;
  authorName: string;
  text: string;
  time: string;
  attachedNames: string[];
  assigneeName?: string;
  dueDate?: string;
}

interface UploadedFile { id: string; name: string; size: number; }

interface CollabEvent {
  id?: string;
  eventType?: string;
  description?: string;
  actorId?: string;
  createdAt?: string;
  metadata?: Record<string, unknown>;
}

function initialsOf(name: string): string {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return (parts[0]![0] + parts[parts.length - 1]![0]).toUpperCase();
}

/** "John Smith" → "john.smith" — the @mention token stored in the description. */
function mentionSlug(u: Record<string, unknown>): string {
  const full = `${String(u.firstName ?? "")} ${String(u.lastName ?? "")}`.trim().toLowerCase();
  if (full) return full.replace(/\s+/g, ".").replace(/[^\p{L}\p{N}.]+/gu, "");
  return String(u.email ?? "user").toLowerCase().split("@")[0] ?? "user";
}

function dayGroup(iso: string): string {
  const d = new Date(iso);
  if (isToday(d)) return "Today";
  if (isYesterday(d)) return "Yesterday";
  return format(d, "MMMM d, yyyy");
}

function fmtSize(bytes: number): string {
  if (bytes == null || bytes <= 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Extracts the trailing "Attached: …" line from an entry description. */
function splitAttachments(text: string): { body: string; names: string[] } {
  const m = /(?:^|\n)Attached:\s*(.+)$/.exec(text);
  if (!m) return { body: text, names: [] };
  return {
    body: text.slice(0, m.index).trimEnd(),
    names: m[1]!.split(",").map(s => s.trim()).filter(Boolean),
  };
}

export default function LeadActivityFeed({ leadId, includeCollab = false, limit, showContext = true }: {
  leadId: string;
  includeCollab?: boolean;
  limit?: number;
  showContext?: boolean;
}) {
  const { data: activitiesRaw = [] } = useLeadActivities(leadId);
  const { data: commentsData } = useEntityComments("lead", leadId);
  const { data: filesData = [] } = useLeadFiles(leadId);
  const createActivity = useCreateLeadActivity(leadId);
  const uploadFile = useUploadLeadFile(leadId);
  const download = useFileDownload();
  const { user: authUser } = useAuth();
  const selfId = authUser?.id ?? "";

  const { data: usersData } = useQuery({
    queryKey: ["users", "profiles"],
    queryFn: () => customFetch<Array<Record<string, unknown>>>(`/api/users?limit=500`),
    staleTime: 5 * 60 * 1000,
  });
  const users = useMemo(() => (Array.isArray(usersData) ? usersData : []), [usersData]);
  const userLabel = (u: Record<string, unknown>) =>
    [String(u.firstName ?? ""), String(u.lastName ?? "")].filter(Boolean).join(" ") || String(u.email ?? u.userId ?? "User");

  const { data: collabData } = useQuery<{ events?: CollabEvent[] }>({
    queryKey: ["lead-timeline", leadId],
    queryFn: () => customFetch<{ events?: CollabEvent[] }>(`/api/collab/graph/timeline/lead/${leadId}`),
    enabled: includeCollab && !!leadId,
    staleTime: 30_000,
  });

  const [type, setType] = useState("note");
  const [text, setText] = useState("");
  const [picked, setPicked] = useState<File[]>([]);
  const [posting, setPosting] = useState(false);
  const [assigneeId, setAssigneeId] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [mention, setMention] = useState<{ start: number; token: string } | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const sessionFilesRef = React.useRef<Map<string, UploadedFile[]>>(new Map());
  const isAssignable = ASSIGNABLE_TYPES.has(type);

  const leadFiles = useMemo(() => {
    const list = Array.isArray(filesData) ? filesData : [];
    return list as Array<{ id: string; name: string; size?: number }>;
  }, [filesData]);

  const activities = useMemo(() => (Array.isArray(activitiesRaw) ? activitiesRaw : []), [activitiesRaw]);
  const commentsAny = commentsData as
    | Record<string, unknown>[]
    | { comments?: Record<string, unknown>[]; data?: Record<string, unknown>[]; items?: Record<string, unknown>[] }
    | undefined;
  const comments = useMemo(
    () => Array.isArray(commentsAny) ? commentsAny : (commentsAny?.items ?? commentsAny?.comments ?? commentsAny?.data ?? []),
    [commentsAny],
  );
  const collabEvents = includeCollab ? (collabData?.events ?? []) : [];

  const entries: FeedEntry[] = useMemo(() => {
    const seen = new Set<string>();
    const result: FeedEntry[] = [];

    const push = (e: FeedEntry, dedupeKey?: string) => {
      const key = dedupeKey ?? `${e.kind}:${e.type}:${e.text}:${e.time}`;
      if (seen.has(key)) return;
      seen.add(key);
      result.push(e);
    };

    for (const a of activities as Array<Record<string, unknown>>) {
      const aType = String(a.type ?? "note").toLowerCase();
      if (NOISE_TYPES.has(aType)) continue;
      const fullText = String(a.description ?? "");
      const { body, names } = splitAttachments(fullText);
      push({
        key: String(a.id ?? `act-${aType}-${String(a.createdAt ?? "")}`),
        kind: "log",
        type: aType,
        authorName: String(a.authorName ?? ""),
        text: body || fullText,
        time: String(a.createdAt ?? ""),
        attachedNames: names,
        assigneeName: typeof a["assigneeName"] === "string" ? a["assigneeName"] as string : undefined,
        dueDate: typeof a["dueDate"] === "string" ? a["dueDate"] as string : undefined,
      }, `${aType}:${fullText}:${String(a.createdAt ?? "")}`);
    }

    for (const c of comments) {
      const rec = c as Record<string, unknown>;
      push({
        key: String(rec.id ?? `cmt-${String(rec.createdAt ?? "")}`),
        kind: "comment",
        type: "comment",
        authorName: String(rec.authorName ?? rec.author ?? "User"),
        text: String(rec.content ?? ""),
        time: String(rec.createdAt ?? ""),
        attachedNames: [],
      }, `comment:${String(rec.content ?? "")}:${String(rec.createdAt ?? "")}`);
    }

    for (const ev of collabEvents) {
      const evType = String(ev.eventType ?? "note").toLowerCase();
      if (NOISE_TYPES.has(evType) || !ev.description) continue;
      push({
        key: String(ev.id ?? `ev-${evType}-${String(ev.createdAt ?? "")}`),
        kind: "log",
        type: evType,
        authorName: "",
        text: String(ev.description),
        time: String(ev.createdAt ?? ""),
        attachedNames: [],
      }, `${evType}:${String(ev.description)}:${String(ev.createdAt ?? "")}`);
    }

    result.sort((a, b) => new Date(b.time).getTime() - new Date(a.time).getTime());
    return limit ? result.slice(0, limit) : result;
  }, [activities, comments, collabEvents, limit]);

  const lastActivityAt = activities.length > 0
    ? new Date(String((activities[0] as Record<string, unknown>).createdAt ?? ""))
    : null;

  const { data: leadRaw } = useQuery({
    queryKey: ["lead", leadId],
    queryFn: () => customFetch<Record<string, unknown>>(`/api/leads/${leadId}`),
    enabled: showContext && !!leadId,
    staleTime: 30_000,
  });
  const status = String((leadRaw as Record<string, unknown> | undefined)?.status ?? "new");
  const ownerName = String((leadRaw as Record<string, unknown> | undefined)?.ownerName ?? "");

  async function handlePost() {
    const body = text.trim();
    if ((!body && picked.length === 0) || posting) return;
    setPosting(true);
    try {
      const uploaded: UploadedFile[] = [];
      for (const f of picked) {
        const res = await uploadFile.mutateAsync(f);
        uploaded.push({
          id: String((res as { fileId?: string; id?: string } | undefined)?.fileId ?? (res as { id?: string } | undefined)?.id ?? ""),
          name: f.name,
          size: f.size,
        });
      }
      const attachLine = uploaded.length > 0
        ? `\nAttached: ${uploaded.map(u => u.name).join(", ")}`
        : "";
      const description = (body || "Logged an update") + attachLine;
      const effectiveAssignee = isAssignable ? (assigneeId || selfId || undefined) : undefined;
      const effectiveDue = type === "task" && dueDate ? dueDate : undefined;
      await createActivity.mutateAsync({
        type,
        description,
        ...(effectiveAssignee ? { assigneeId: effectiveAssignee } : {}),
        ...(effectiveDue ? { dueDate: effectiveDue } : {}),
      });
      if (uploaded.length > 0) {
        sessionFilesRef.current.set(description, uploaded);
      }
      setText("");
      setPicked([]);
      setDueDate("");
      setMention(null);
    } catch {
      // toast feedback handled by the hooks
    } finally {
      setPosting(false);
    }
  }

  function handleFilesChange(e: React.ChangeEvent<HTMLInputElement>) {
    const selected = Array.from(e.target.files ?? []);
    if (selected.length > 0) setPicked(prev => [...prev, ...selected]);
    e.target.value = "";
  }

  function handleDownload(fileId: string) {
    download.mutate(fileId, { onSuccess: (res) => {
      const url = (res as { downloadUrl?: string } | undefined)?.downloadUrl;
      if (url) window.open(url, "_blank", "noopener");
    } });
  }

  /** Resolve attachment names to downloadable file chips (id from lead files). */
  function attachmentChips(entry: FeedEntry): Array<{ id: string; name: string; size?: number }> {
    const session = sessionFilesRef.current.get(entry.text);
    if (session && session.length > 0) {
      return session.map(f => ({ id: f.id, name: f.name, size: f.size }));
    }
    return entry.attachedNames.map(name => {
      const hit = leadFiles.find(f => f.name === name);
      return hit ? { id: hit.id, name: hit.name, size: hit.size } : { id: "", name };
    }).filter(c => c.id);
  }

  const grouped = useMemo(() => {
    const map = new Map<string, FeedEntry[]>();
    for (const e of entries) {
      const key = dayGroup(e.time);
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(e);
    }
    return Array.from(map.entries());
  }, [entries]);

  const canPost = (text.trim().length > 0 || picked.length > 0) && !posting;

  const mentionSuggestions = useMemo(() => {
    if (!mention || !mention.token) return [];
    const q = mention.token.toLowerCase();
    return users.filter(u => {
      const label = userLabel(u).toLowerCase();
      return label.includes(q) || mentionSlug(u).includes(q);
    }).slice(0, 6);
  }, [mention, users]);

  function onTextChange(e: React.ChangeEvent<HTMLTextAreaElement>) {
    const v = e.target.value;
    setText(v);
    const caret = e.target.selectionStart ?? v.length;
    const atIdx = v.slice(0, caret).lastIndexOf("@");
    if (atIdx >= 0) {
      const token = v.slice(atIdx + 1, caret);
      if (/^[\p{L}\p{N}._'-]*$/u.test(token) && !token.includes(" ")) {
        setMention({ start: atIdx, token });
        return;
      }
    }
    setMention(null);
  }

  function pickMention(u: Record<string, unknown>) {
    if (!mention) return;
    const before = text.slice(0, mention.start);
    const after = text.slice(mention.start + 1 + mention.token.length);
    setText(`${before}@${mentionSlug(u)} ${after}`);
    setMention(null);
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
      {/* Context strip */}
      {showContext && (
        <div style={{
          display: "flex", alignItems: "center", gap: "0.875rem", flexWrap: "wrap",
          paddingBottom: "0.75rem", borderBottom: "1px solid var(--op-border-light)",
        }}>
          <span style={{ display: "inline-flex", alignItems: "center", gap: "0.375rem", fontSize: "0.8125rem", fontWeight: 600 }}>
            <span className="op-dot" style={{ background: STATUS_COLORS[status] ?? "var(--op-gray-400)" }} />
            {status.charAt(0).toUpperCase() + status.slice(1)}
          </span>
          {ownerName && (
            <span style={{ display: "inline-flex", alignItems: "center", gap: "0.375rem", fontSize: "0.75rem", color: "var(--op-secondary)" }}>
              <UserRound size={12} /> {ownerName}
            </span>
          )}
          {lastActivityAt && (
            <span style={{ display: "inline-flex", alignItems: "center", gap: "0.375rem", fontSize: "0.75rem", color: "var(--op-muted)" }}>
              <Clock size={12} /> Last update {formatDistanceToNow(lastActivityAt, { addSuffix: true })}
            </span>
          )}
          <div style={{ flex: 1 }} />
          <span style={{ fontSize: "0.6875rem", color: "var(--op-muted)", fontWeight: 600 }}>
            {entries.length} {entries.length === 1 ? "entry" : "entries"}
          </span>
        </div>
      )}

      {/* Composer */}
      <div style={{
        border: "1px solid var(--op-border)",
        borderRadius: "var(--op-radius-md)",
        background: "var(--op-surface)",
        overflow: "hidden",
      }}>
        <textarea
          rows={2}
          placeholder={isAssignable ? "Log what happened… type @ to mention someone" : "Log what happened with this lead…"}
          value={text}
          onChange={onTextChange}
          onKeyDown={e => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void handlePost();
            else if (mention && mentionSuggestions.length > 0 && e.key === "Enter") {
              e.preventDefault();
              pickMention(mentionSuggestions[0]!);
            } else if (mention && e.key === "Escape") {
              setMention(null);
            }
          }}
          style={{
            width: "100%", border: 0, outline: "none", resize: "vertical",
            background: "transparent", padding: "0.625rem 0.75rem",
            fontSize: "0.8125rem", lineHeight: 1.5, color: "var(--op-text)",
            fontFamily: "inherit", minHeight: 56,
          }}
        />
        {mention && mentionSuggestions.length > 0 && (
          <div style={{
            borderTop: "1px solid var(--op-border-light)",
            background: "var(--op-surface)",
            maxHeight: 168, overflowY: "auto",
          }}>
            {mentionSuggestions.map(u => {
              const id = String(u.userId ?? u.id ?? "");
              return (
                <button
                  key={id}
                  onClick={() => pickMention(u)}
                  style={{
                    display: "flex", alignItems: "center", gap: "0.5rem",
                    width: "100%", padding: "0.375rem 0.75rem",
                    background: "none", border: 0, cursor: "pointer",
                    fontSize: "0.8125rem", textAlign: "left",
                  }}
                  onMouseEnter={e => { e.currentTarget.style.background = "var(--op-bg-hover)"; }}
                  onMouseLeave={e => { e.currentTarget.style.background = "none"; }}
                >
                  <AtSign size={12} style={{ color: "var(--op-muted)", flexShrink: 0 }} />
                  <span style={{ fontWeight: 600 }}>{userLabel(u)}</span>
                  <span style={{ flex: 1 }} />
                  <span style={{ color: "var(--op-muted)", fontSize: "0.6875rem" }}>@{mentionSlug(u)}</span>
                </button>
              );
            })}
          </div>
        )}
        {picked.length > 0 && (
          <div style={{ display: "flex", flexWrap: "wrap", gap: "0.375rem", padding: "0 0.75rem 0.5rem" }}>
            {picked.map((f, i) => (
              <span key={`${f.name}-${i}`} style={{
                display: "inline-flex", alignItems: "center", gap: "0.375rem",
                padding: "2px 8px", borderRadius: "var(--op-radius-sm)",
                border: "1px solid var(--op-border-light)", background: "var(--op-bg)",
                fontSize: "0.6875rem", fontWeight: 500, color: "var(--op-secondary)",
              }}>
                <FileText size={11} />
                {f.name}{f.size > 0 ? ` (${fmtSize(f.size)})` : ""}
                <button
                  onClick={() => setPicked(prev => prev.filter((_, j) => j !== i))}
                  aria-label={`Remove ${f.name}`}
                  disabled={posting}
                  style={{
                    background: "none", border: 0, cursor: "pointer", color: "var(--op-muted)",
                    padding: 0, fontSize: "0.8125rem", lineHeight: 1,
                  }}
                >×</button>
              </span>
            ))}
          </div>
        )}
        <div style={{
          display: "flex", alignItems: "center", gap: "0.5rem",
          padding: "0.5rem 0.75rem", borderTop: "1px solid var(--op-border-light)",
        }}>
          <select
            className="op-input"
            style={{ width: "auto", fontSize: "0.75rem", padding: "4px 8px", flexShrink: 0 }}
            value={type}
            onChange={e => {
              const t = e.target.value;
              setType(t);
              if (ASSIGNABLE_TYPES.has(t)) setAssigneeId(a => a || selfId);
            }}
            disabled={posting}
          >
            {LOG_TYPES.map(t => (
              <option key={t} value={t}>{t.charAt(0).toUpperCase() + t.slice(1).replace(/_/g, " ")}</option>
            ))}
          </select>
          {isAssignable && (
            <select
              className="op-input"
              title="Assign to"
              style={{ width: "auto", fontSize: "0.75rem", padding: "4px 8px", flexShrink: 0, maxWidth: 160 }}
              value={assigneeId || selfId}
              onChange={e => setAssigneeId(e.target.value)}
              disabled={posting}
            >
              <option value={selfId}>Self</option>
              {users.filter(u => String(u.userId ?? u.id ?? "") !== selfId).map(u => (
                <option key={String(u.userId ?? u.id)} value={String(u.userId ?? u.id)}>{userLabel(u)}</option>
              ))}
            </select>
          )}
          {type === "task" && (
            <input
              type="date"
              className="op-input"
              title="Due date"
              style={{ width: "auto", fontSize: "0.75rem", padding: "3px 8px", flexShrink: 0 }}
              value={dueDate}
              onChange={e => setDueDate(e.target.value)}
              disabled={posting}
            />
          )}
          <input ref={fileInputRef} type="file" multiple hidden onChange={handleFilesChange} />
          <button
            className="op-btn op-btn--ghost op-btn--sm"
            onClick={() => fileInputRef.current?.click()}
            disabled={posting}
          >
            <Paperclip size={13} /> Attach
          </button>
          <div style={{ flex: 1 }} />
          <button
            className="op-btn op-btn--primary op-btn--sm"
            onClick={() => void handlePost()}
            disabled={!canPost}
          >
            {posting ? <span className="op-spinner" style={{ width: 11, height: 11 }} /> : <Send size={13} />}
            {posting ? "Posting…" : "Post"}
          </button>
        </div>
      </div>

      {/* Feed */}
      {grouped.length === 0 ? (
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "0.5rem", padding: "2.5rem 1rem" }}>
          <Inbox size={20} style={{ color: "var(--op-muted)" }} />
          <span className="op-text-sm op-text-tertiary">
            No log entries yet — post the first update above.
          </span>
        </div>
      ) : grouped.map(([group, items]) => (
        <div key={group}>
          <div style={{
            display: "flex", alignItems: "center", gap: "0.75rem", marginBottom: "0.25rem",
          }}>
            <span style={{
              fontSize: "0.625rem", fontWeight: 700, textTransform: "uppercase",
              letterSpacing: "0.08em", color: "var(--op-muted)", whiteSpace: "nowrap",
            }}>
              {group}
            </span>
            <div style={{ flex: 1, height: 1, background: "var(--op-border-light)" }} />
          </div>
          {items.map(item => {
            const meta = TYPE_META[item.type] ?? TYPE_META.note;
            const Icon = meta.icon;
            const chips = attachmentChips(item);
            const time = item.time ? new Date(item.time) : null;
            const timeLabel = time ? formatDistanceToNow(time, { addSuffix: true }) : "";
            const timeFull = time ? format(time, "MMM d, yyyy h:mm a") : "";

            if (item.kind === "comment") {
              return (
                <div key={item.key} style={{
                  border: "1px solid var(--op-border)",
                  borderRadius: "var(--op-radius-md)",
                  background: "var(--op-surface)",
                  marginBottom: "0.625rem",
                  overflow: "hidden",
                }}>
                  <div style={{
                    display: "flex", alignItems: "center", gap: "0.5rem",
                    padding: "0.5rem 0.75rem", borderBottom: "1px solid var(--op-border-light)",
                  }}>
                    <span style={{
                      width: 22, height: 22, borderRadius: "50%",
                      background: "var(--op-accent-lt)", color: "var(--op-accent)",
                      display: "flex", alignItems: "center", justifyContent: "center",
                      fontSize: "0.5625rem", fontWeight: 700, flexShrink: 0,
                    }}>
                      {initialsOf(item.authorName || "User")}
                    </span>
                    <span style={{ fontSize: "0.75rem", fontWeight: 600 }}>{item.authorName || "User"}</span>
                    <span style={{ flex: 1 }} />
                    <span style={{ fontSize: "0.6875rem", color: "var(--op-muted)" }} title={timeFull}>{timeLabel}</span>
                  </div>
                  <div style={{ padding: "0.625rem 0.75rem", fontSize: "0.8125rem", lineHeight: 1.55, whiteSpace: "pre-wrap", color: "var(--op-text)" }}>
                    {item.text}
                  </div>
                  {chips.length > 0 && (
                    <div style={{ display: "flex", flexWrap: "wrap", gap: "0.375rem", padding: "0 0.75rem 0.625rem" }}>
                      {chips.map(c => (
                        <span key={c.id} style={{
                          display: "inline-flex", alignItems: "center", gap: "0.375rem",
                          padding: "2px 8px", borderRadius: "var(--op-radius-sm)",
                          border: "1px solid var(--op-border-light)", background: "var(--op-bg)",
                          fontSize: "0.6875rem", fontWeight: 500, color: "var(--op-secondary)",
                        }}>
                          <FileText size={11} /> {c.name}
                          <button
                            onClick={() => handleDownload(c.id)}
                            aria-label={`Download ${c.name}`}
                            style={{
                              background: "none", border: 0, cursor: "pointer",
                              color: "var(--op-accent)", padding: 0, display: "inline-flex",
                            }}
                          >
                            <Download size={11} />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              );
            }

            return (
              <div key={item.key} style={{
                display: "flex", alignItems: "flex-start", gap: "0.625rem",
                padding: "0.5rem 0", borderBottom: "1px solid var(--op-border-light)",
              }}>
                <span style={{ color: "var(--op-muted)", display: "inline-flex", marginTop: "2px", flexShrink: 0 }}>
                  <Icon size={13} />
                </span>
                <div style={{ minWidth: 0, flex: 1, fontSize: "0.8125rem", lineHeight: 1.45 }}>
                  <span style={{ fontWeight: 600, color: "var(--op-text)" }}>
                    {item.authorName || "System"}
                  </span>
                  {item.assigneeName && (
                    <span style={{ color: "var(--op-muted)", fontSize: "0.75rem" }}> → {item.assigneeName}</span>
                  )}
                  <span style={{ color: "var(--op-text)" }}> {item.text}</span>
                  {chips.length > 0 && (
                    <div style={{ display: "flex", flexWrap: "wrap", gap: "0.375rem", marginTop: "0.375rem" }}>
                      {chips.map(c => (
                        <span key={c.id} style={{
                          display: "inline-flex", alignItems: "center", gap: "0.375rem",
                          padding: "2px 8px", borderRadius: "var(--op-radius-sm)",
                          border: "1px solid var(--op-border-light)", background: "var(--op-bg)",
                          fontSize: "0.6875rem", fontWeight: 500, color: "var(--op-secondary)",
                        }}>
                          <FileText size={11} /> {c.name}{c.size ? ` (${fmtSize(c.size)})` : ""}
                          <button
                            onClick={() => handleDownload(c.id)}
                            aria-label={`Download ${c.name}`}
                            style={{
                              background: "none", border: 0, cursor: "pointer",
                              color: "var(--op-accent)", padding: 0, display: "inline-flex",
                            }}
                          >
                            <Download size={11} />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", flexShrink: 0, marginTop: "2px" }}>
                  <span style={{
                    fontSize: "0.5625rem", fontWeight: 700, letterSpacing: "0.06em",
                    color: "var(--op-muted)", textTransform: "uppercase",
                  }}>
                    {meta.label}
                  </span>
                  {item.dueDate && (
                    <span style={{ fontSize: "0.625rem", fontWeight: 600, color: "var(--op-warning)" }}
                      title={`Due ${format(new Date(item.dueDate), "MMM d, yyyy")}`}>
                      Due {format(new Date(item.dueDate), "MMM d")}
                    </span>
                  )}
                  <span style={{ fontSize: "0.6875rem", color: "var(--op-muted)" }} title={timeFull}>
                    {timeLabel}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}
