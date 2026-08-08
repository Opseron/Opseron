import { useState, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useParams, useNavigate } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import api from "@shared/lib/apiClient";
import { customFetch } from "@workspace/api-client-react";

interface Engagement {
  id: string;
  title: string;
  customerName?: string | null;
  stage?: string;
}

interface KnowledgeArticle {
  id: string;
  title: string;
  type?: string;
  status?: string;
}

interface LinkedArticle {
  id: string;
  title: string;
}

interface DiagramAttachment {
  name: string;
  dataUrl: string;
  fileId?: string;
  downloadUrl?: string;
  addedAt: string;
}

interface SolutionDesignData {
  engagementId: string;
  solutionOverview: string;
  architectureNotes: string;
  implementationPlan: string;
  linkedArticles: LinkedArticle[];
  diagrams: DiagramAttachment[];
  updatedAt?: string;
}

function fetchEngagement(id: string): Promise<Engagement> {
  return api.get(`/api/presales/engagements/${id}`).then(r => r.data);
}

function fetchSolutionDesign(engagementId: string): Promise<SolutionDesignData> {
  return api.get(`/api/presales/engagements/${engagementId}/solution-design`).then(r => r.data);
}

function saveSolutionDesign(engagementId: string, data: Partial<SolutionDesignData>): Promise<SolutionDesignData> {
  return api.post(`/api/presales/engagements/${engagementId}/solution-design`, data).then(r => r.data);
}

function searchArticles(q: string): Promise<KnowledgeArticle[]> {
  return api.get("/api/knowledge/articles/search", { params: { q, limit: 10 } }).then(r => r.data);
}

export default function SolutionDesign() {
  const { t: _t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const articleSearchRef = useRef<HTMLDivElement>(null);

  const [form, setForm] = useState({
    solutionOverview: "",
    architectureNotes: "",
    implementationPlan: "",
  });
  const [linkedArticles, setLinkedArticles] = useState<LinkedArticle[]>([]);
  const [diagrams, setDiagrams] = useState<DiagramAttachment[]>([]);
  const [isDirty, setIsDirty] = useState(false);

  // Article search state
  const [articleSearch, setArticleSearch] = useState("");
  const [debouncedArticleSearch, setDebouncedArticleSearch] = useState("");
  const [showArticleDropdown, setShowArticleDropdown] = useState(false);

  // Debounce article search
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedArticleSearch(articleSearch), 300);
    return () => clearTimeout(timer);
  }, [articleSearch]);

  // Close article dropdown on outside click
  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (articleSearchRef.current && !articleSearchRef.current.contains(e.target as Node)) {
        setShowArticleDropdown(false);
      }
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  const { data: engagement, isLoading: engLoading } = useQuery({
    queryKey: ["presales-engagement", id],
    queryFn: () => fetchEngagement(id!),
    enabled: !!id,
  });

  const { data: solutionDesign, isLoading: sdLoading } = useQuery({
    queryKey: ["presales-solution-design", id],
    queryFn: () => fetchSolutionDesign(id!),
    enabled: !!id,
    retry: false,
  });

  useEffect(() => {
    if (solutionDesign) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- initializing form from fetched data
      setForm({
        solutionOverview: solutionDesign.solutionOverview ?? "",
        architectureNotes: solutionDesign.architectureNotes ?? "",
        implementationPlan: solutionDesign.implementationPlan ?? "",
      });
      setLinkedArticles(solutionDesign.linkedArticles ?? []);
      setDiagrams(solutionDesign.diagrams ?? []);
    }
  }, [solutionDesign]);

  const { data: articleResults = [], isFetching: articlesFetching } = useQuery({
    queryKey: ["kb-article-search", debouncedArticleSearch],
    queryFn: () => searchArticles(debouncedArticleSearch),
    enabled: debouncedArticleSearch.trim().length > 1,
    staleTime: 30_000,
  });

  const mutation = useMutation({
    mutationFn: (payload: typeof form & { linkedArticles: LinkedArticle[]; diagrams: DiagramAttachment[] }) =>
      saveSolutionDesign(id!, payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["presales-solution-design", id] });
      toast.success("Solution design saved");
      setIsDirty(false);
    },
    onError: () => toast.error("Failed to save solution design"),
  });

  function handleChange(field: keyof typeof form, value: string) {
    setForm(prev => ({ ...prev, [field]: value }));
    setIsDirty(true);
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    mutation.mutate({ ...form, linkedArticles, diagrams });
  }

  function linkArticle(article: KnowledgeArticle) {
    if (linkedArticles.some(a => a.id === article.id)) return;
    setLinkedArticles(prev => [...prev, { id: article.id, title: article.title }]);
    setArticleSearch("");
    setDebouncedArticleSearch("");
    setShowArticleDropdown(false);
    setIsDirty(true);
  }

  function unlinkArticle(articleId: string) {
    setLinkedArticles(prev => prev.filter(a => a.id !== articleId));
    setIsDirty(true);
  }

  function handleDiagramUpload(e: React.ChangeEvent<HTMLInputElement>) {
    if (!id) { toast.error("Open an engagement before uploading diagrams"); return; }
    const files = Array.from(e.target.files ?? []);
    files.forEach(file => {
      const reader = new FileReader();
      reader.onload = async () => {
        const dataUrl = reader.result as string;
        const fileContent = dataUrl.includes(",") ? (dataUrl.split(",")[1] ?? "") : dataUrl;
        try {
          const uploaded = await customFetch<{ fileId: string; downloadUrl?: string }>("/api/files/upload", {
            method: "POST",
            body: JSON.stringify({
              entityType: "presales",
              entityId: id,
              fileName: file.name,
              mimeType: file.type || "application/octet-stream",
              sizeBytes: file.size,
              fileContent,
            }),
          });
          setDiagrams(prev => [
            ...prev,
            { name: file.name, dataUrl: uploaded.downloadUrl || dataUrl, fileId: uploaded.fileId, downloadUrl: uploaded.downloadUrl, addedAt: new Date().toISOString() },
          ]);
          setIsDirty(true);
        } catch {
          toast.error("Failed to upload diagram");
          return;
        }
      };
      reader.readAsDataURL(file);
    });
    // Reset input so same file can be re-uploaded
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  function removeDiagram(index: number) {
    setDiagrams(prev => prev.filter((_, i) => i !== index));
    setIsDirty(true);
  }

  if (engLoading || sdLoading) {
    return <div className="op-spinner" style={{ margin: "4rem auto" }} />;
  }

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">Solution Design</h1>
          {engagement && (
            <p style={{ color: "var(--op-muted)", marginTop: "var(--op-space-1)" }}>
              {engagement.title}
              {engagement.customerName ? ` · ${engagement.customerName}` : ""}
            </p>
          )}
        </div>
        <div className="op-header-actions">
          <button className="op-btn op-btn--secondary" onClick={() => navigate(-1)}>Back</button>
          <button
            className="op-btn op-btn--primary"
            form="solution-design-form"
            type="submit"
            disabled={mutation.isPending || !isDirty}
          >
            {mutation.isPending ? "Saving…" : "Save Design"}
          </button>
        </div>
      </div>

      {solutionDesign?.updatedAt && (
        <p style={{ fontSize: "var(--op-text-sm)", color: "var(--op-muted)", marginBottom: "var(--op-space-4)" }}>
          Last updated: {new Date(solutionDesign.updatedAt).toLocaleString()}
        </p>
      )}

      <form
        id="solution-design-form"
        onSubmit={handleSubmit}
        style={{ display: "flex", flexDirection: "column", gap: "var(--op-space-4)" }}
      >
        {/* Solution Overview */}
        <div className="op-section-card">
          <div className="card-header">
            <span className="card-title">Solution Overview</span>
          </div>
          <div className="card-body">
            <p style={{ fontSize: "var(--op-text-sm)", color: "var(--op-muted)", marginBottom: "var(--op-space-3)" }}>
              Describe the proposed solution at a high level — what it does, how it addresses the customer&apos;s needs, and the key value delivered.
            </p>
            <textarea
              className="op-input"
              rows={8}
              placeholder="e.g. We propose a phased deployment of the MRP + Procurement modules integrated with the customer's existing ERP via REST APIs. The solution delivers real-time inventory visibility, automated PO generation, and 3-way match processing…"
              value={form.solutionOverview}
              onChange={e => handleChange("solutionOverview", e.target.value)}
              style={{ resize: "vertical", fontFamily: "inherit" }}
            />
          </div>
        </div>

        {/* Architecture Notes */}
        <div className="op-section-card">
          <div className="card-header">
            <span className="card-title">Architecture Notes</span>
          </div>
          <div className="card-body">
            <p style={{ fontSize: "var(--op-text-sm)", color: "var(--op-muted)", marginBottom: "var(--op-space-3)" }}>
              Document the technical architecture — components, integrations, data flows, and infrastructure decisions.
            </p>
            <textarea
              className="op-input"
              rows={10}
              placeholder="e.g. Microservices deployed on-premise via Docker Compose. API Gateway on port 3000 proxies to finance-service (3015) and procurement-service (3016). PostgreSQL 16 per-service with tenant_id isolation. Redis for BullMQ job queues…"
              value={form.architectureNotes}
              onChange={e => handleChange("architectureNotes", e.target.value)}
              style={{ resize: "vertical", fontFamily: "inherit" }}
            />
          </div>
        </div>

        {/* Diagram Attachments */}
        <div className="op-section-card">
          <div className="card-header">
            <span className="card-title">Architecture Diagrams</span>
            <button
              type="button"
              className="op-btn op-btn--secondary"
              onClick={() => fileInputRef.current?.click()}
              style={{ fontSize: "var(--op-text-sm)" }}
            >
              + Attach Diagram
            </button>
          </div>
          <div className="card-body">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*,.pdf,.svg"
              multiple
              style={{ display: "none" }}
              onChange={handleDiagramUpload}
            />
            {diagrams.length === 0 ? (
              <div
                style={{
                  border: "2px dashed var(--op-border)",
                  borderRadius: "var(--op-radius-xl)",
                  padding: "var(--op-space-8)",
                  textAlign: "center",
                  color: "var(--op-muted)",
                  fontSize: "var(--op-text-sm)",
                  cursor: "pointer",
                }}
                onClick={() => fileInputRef.current?.click()}
              >
                Click or drag to attach architecture diagrams (PNG, JPG, SVG, PDF)
              </div>
            ) : (
              <div style={{ display: "flex", flexWrap: "wrap", gap: "var(--op-space-3)" }}>
                {diagrams.map((diagram, index) => (
                  <div
                    key={index}
                    style={{
                      border: "1px solid var(--op-border)",
                      borderRadius: "var(--op-radius-xl)",
                      overflow: "hidden",
                      width: 160,
                      flexShrink: 0,
                    }}
                  >
                    {diagram.dataUrl.startsWith("data:image") ? (
                      <img
                        src={diagram.dataUrl}
                        alt={diagram.name}
                        style={{ width: "100%", height: 100, objectFit: "cover", display: "block" }}
                      />
                    ) : (
                      <div style={{
                        width: "100%", height: 100, display: "flex", alignItems: "center",
                        justifyContent: "center", background: "var(--op-bg)",
                        fontSize: "var(--op-text-xs)", color: "var(--op-muted)",
                      }}>
                        {diagram.name.split(".").pop()?.toUpperCase()}
                      </div>
                    )}
                    <div style={{ padding: "var(--op-space-2)" }}>
                      <div style={{
                        fontSize: "var(--op-text-xs)", fontWeight: 500,
                        overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
                        marginBottom: "var(--op-space-1)",
                      }} title={diagram.name}>
                        {diagram.name}
                      </div>
                      <button
                        type="button"
                        onClick={() => removeDiagram(index)}
                        style={{
                          fontSize: "var(--op-text-xs)", color: "var(--op-danger)",
                          background: "none", border: "none", cursor: "pointer", padding: 0,
                        }}
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                ))}
                <div
                  style={{
                    width: 160, height: 160, border: "2px dashed var(--op-border)",
                    borderRadius: "var(--op-radius-xl)", display: "flex", alignItems: "center",
                    justifyContent: "center", cursor: "pointer", color: "var(--op-muted)",
                    fontSize: "var(--op-text-sm)", flexShrink: 0,
                  }}
                  onClick={() => fileInputRef.current?.click()}
                >
                  + Add
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Implementation Plan */}
        <div className="op-section-card">
          <div className="card-header">
            <span className="card-title">Implementation Plan</span>
          </div>
          <div className="card-body">
            <p style={{ fontSize: "var(--op-text-sm)", color: "var(--op-muted)", marginBottom: "var(--op-space-3)" }}>
              Outline the implementation phases, milestones, timeline, and key dependencies.
            </p>
            <textarea
              className="op-input"
              rows={10}
              placeholder="e.g. Phase 1 (Weeks 1–4): Infrastructure setup, Docker deployment, database migrations. Phase 2 (Weeks 5–8): MRP module configuration, data migration from legacy system. Phase 3 (Weeks 9–12): User training, UAT, go-live…"
              value={form.implementationPlan}
              onChange={e => handleChange("implementationPlan", e.target.value)}
              style={{ resize: "vertical", fontFamily: "inherit" }}
            />
          </div>
        </div>

        {/* Knowledge Base Articles */}
        <div className="op-section-card">
          <div className="card-header">
            <span className="card-title">Linked Knowledge Base Articles</span>
          </div>
          <div className="card-body">
            <p style={{ fontSize: "var(--op-text-sm)", color: "var(--op-muted)", marginBottom: "var(--op-space-3)" }}>
              Link relevant knowledge base articles to provide supporting documentation for this solution design.
            </p>

            {/* Article search */}
            <div ref={articleSearchRef} style={{ position: "relative", maxWidth: 480, marginBottom: "var(--op-space-4)" }}>
              <input
                className="op-input"
                type="text"
                placeholder="Search knowledge base articles…"
                value={articleSearch}
                onChange={e => {
                  setArticleSearch(e.target.value);
                  setShowArticleDropdown(true);
                }}
                onFocus={() => articleSearch.trim() && setShowArticleDropdown(true)}
                autoComplete="off"
              />
              {articlesFetching && (
                <span style={{
                  position: "absolute", right: 10, top: "50%", transform: "translateY(-50%)",
                  fontSize: "var(--op-text-sm)", color: "var(--op-muted)",
                }}>
                  Searching…
                </span>
              )}
              {showArticleDropdown && debouncedArticleSearch.trim().length > 1 && (
                <div style={{
                  position: "absolute", top: "calc(100% + 4px)", left: 0, right: 0,
                  background: "var(--op-surface)", border: "1px solid var(--op-border)",
                  borderRadius: "var(--op-radius-xl)", boxShadow: "var(--op-shadow-md)",
                  zIndex: 50, maxHeight: 280, overflowY: "auto",
                }}>
                  {articleResults.length === 0 && !articlesFetching ? (
                    <div style={{ padding: "var(--op-space-3)", color: "var(--op-muted)", fontSize: "var(--op-text-sm)" }}>
                      No articles found
                    </div>
                  ) : (
                    articleResults.map(article => {
                      const alreadyLinked = linkedArticles.some(a => a.id === article.id);
                      return (
                        <button
                          key={article.id}
                          type="button"
                          onClick={() => !alreadyLinked && linkArticle(article)}
                          disabled={alreadyLinked}
                          style={{
                            display: "flex", alignItems: "center", justifyContent: "space-between",
                            width: "100%", padding: "var(--op-space-3)", background: "none",
                            border: "none", borderBottom: "1px solid var(--op-border)",
                            cursor: alreadyLinked ? "default" : "pointer", textAlign: "left",
                            opacity: alreadyLinked ? 0.5 : 1,
                          }}
                          onMouseEnter={e => {
                            if (!alreadyLinked) e.currentTarget.style.background = "var(--op-bg)";
                          }}
                          onMouseLeave={e => { e.currentTarget.style.background = "none"; }}
                        >
                          <div>
                            <div style={{ fontWeight: 500, fontSize: "var(--op-text-sm)" }}>{article.title}</div>
                            {article.type && (
                              <div style={{ fontSize: "var(--op-text-xs)", color: "var(--op-muted)" }}>
                                {article.type}
                              </div>
                            )}
                          </div>
                          {alreadyLinked && (
                            <span style={{ fontSize: "var(--op-text-xs)", color: "var(--op-muted)" }}>
                              Linked
                            </span>
                          )}
                        </button>
                      );
                    })
                  )}
                </div>
              )}
            </div>

            {/* Linked articles list */}
            {linkedArticles.length === 0 ? (
              <p style={{ fontSize: "var(--op-text-sm)", color: "var(--op-muted)" }}>
                No articles linked yet. Search above to add relevant knowledge base articles.
              </p>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: "var(--op-space-2)" }}>
                {linkedArticles.map(article => (
                  <div
                    key={article.id}
                    style={{
                      display: "flex", alignItems: "center", justifyContent: "space-between",
                      padding: "var(--op-space-3)", border: "1px solid var(--op-border)",
                      borderRadius: "var(--op-radius-xl)", background: "var(--op-surface)",
                    }}
                  >
                    <span style={{ fontSize: "var(--op-text-sm)", fontWeight: 500 }}>
                      {article.title}
                    </span>
                    <button
                      type="button"
                      onClick={() => unlinkArticle(article.id)}
                      style={{
                        fontSize: "var(--op-text-xs)", color: "var(--op-danger)",
                        background: "none", border: "none", cursor: "pointer", padding: "var(--op-space-1)",
                      }}
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </form>
    </div>
  );
}

