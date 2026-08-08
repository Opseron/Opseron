import React, { useState, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { useParams, useNavigate } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import api from "@shared/lib/apiClient";

interface Assessment {
  id?: string;
  engagementId: string;
  customerRequirements?: string | null;
  technicalConstraints?: string | null;
  recommendedSolution?: string | null;
  notes?: string | null;
  updatedAt?: string;
}

interface Engagement {
  id: string;
  title: string;
  customerName?: string | null;
  stage?: string;
  type?: string;
  estimatedValue?: string;
}

// ── Scoring helpers ───────────────────────────────────────────────────────────

const SCORE_LABELS: Record<number, string> = { 1:"Very Low", 2:"Low", 3:"Medium", 4:"High", 5:"Very High" };
const SCORE_COLORS: Record<number, string> = { 1:"var(--op-success)", 2:"var(--op-success)", 3:"var(--op-warning)", 4:"var(--op-danger)", 5:"var(--op-danger)" };

function ScoreSelector({ value, onChange, label }: { value: number; onChange: (v: number) => void; label: string }) {
  return (
    <div style={{ display:"flex", flexDirection:"column", gap:6 }}>
      <label style={{ fontSize:12, fontWeight:600, color:"var(--op-muted)", textTransform:"uppercase", letterSpacing:"0.05em" }}>{label}</label>
      <div style={{ display:"flex", gap:4 }}>
        {[1,2,3,4,5].map(n => (
          <button key={n} type="button"
            onClick={() => onChange(n)}
            style={{
              width:36, height:36, borderRadius:6, border:"1px solid",
              borderColor: value===n ? SCORE_COLORS[n] : "var(--op-border)",
              background: value===n ? SCORE_COLORS[n] : "transparent",
              color: value===n ? "var(--op-white)" : "var(--op-muted)",
              fontWeight:700, fontSize:13, cursor:"pointer", transition:"all 0.15s",
            }}>
            {n}
          </button>
        ))}
        {value > 0 && (
          <span style={{ fontSize:11, color: SCORE_COLORS[value], fontWeight:600, alignSelf:"center", marginLeft:4 }}>
            {SCORE_LABELS[value]}
          </span>
        )}
      </div>
    </div>
  );
}

function fetchEngagement(id: string): Promise<Engagement> {
  return api.get(`/api/presales/engagements/${id}`).then(r => r.data);
}

function fetchAssessment(engagementId: string): Promise<Assessment> {
  return api.get(`/api/presales/engagements/${engagementId}/assessment`).then(r => r.data);
}

function saveAssessment(engagementId: string, data: Record<string, unknown>): Promise<Assessment> {
  return api.post(`/api/presales/engagements/${engagementId}/assessment`, data).then(r => r.data);
}

export default function TechnicalAssessment() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const qc = useQueryClient();

  const [form, setForm] = useState({
    customerRequirements: "",
    technicalConstraints: "",
    recommendedSolution: "",
    notes: "",
  });

  // Scoring matrix
  const [scores, setScores] = useState({
    complexity: 0, risk: 0, effort: 0, strategicFit: 0, competitiveStrength: 0,
  });

  // Competitive analysis
  const [competitors, setCompetitors] = useState<Array<{ name: string; strength: string; weakness: string }>>([]);
  const [newComp, setNewComp] = useState({ name:"", strength:"", weakness:"" });

  const [isDirty, setIsDirty] = useState(false);
  const [activeSection, setActiveSection] = useState<"requirements"|"solution"|"scoring"|"competitive">("requirements");

  const { data: engagement, isLoading: engLoading } = useQuery({
    queryKey: ["presales-engagement", id],
    queryFn: () => fetchEngagement(id!),
    enabled: !!id,
  });

  const { data: assessment, isLoading: assessLoading } = useQuery({
    queryKey: ["presales-assessment", id],
    queryFn: () => fetchAssessment(id!),
    enabled: !!id,
    retry: false,
  });

  useEffect(() => {
    if (assessment) {
      queueMicrotask(() => {
        setForm({
          customerRequirements: assessment.customerRequirements ?? "",
          technicalConstraints: assessment.technicalConstraints ?? "",
          recommendedSolution:  assessment.recommendedSolution  ?? "",
          notes:                assessment.notes                ?? "",
        });
        // Parse scores from notes if stored as JSON prefix
        try {
          const notesData = assessment.notes ?? "";
          const match = notesData.match(/^__SCORES__(.+?)__END__/s);
          if (match) {
            const parsed = JSON.parse(match[1]!);
            if (parsed.scores) setScores(parsed.scores);
            if (parsed.competitors) setCompetitors(parsed.competitors);
            setForm(p => ({ ...p, notes: notesData.replace(/^__SCORES__.+?__END__\n?/s, "") }));
          }
        } catch { /* ignore */ }
      });
    }
  }, [assessment]);

  const mutation = useMutation({
    mutationFn: (data: typeof form & { notes: string }) => saveAssessment(id!, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["presales-assessment", id] });
      toast.success(t("presales.assessmentSaved", "Assessment saved"));
      setIsDirty(false);
    },
    onError: () => toast.error(t("presales.failedToSaveAssessment", "Failed to save assessment")),
  });

  function handleChange(field: keyof typeof form, value: string) {
    setForm(prev => ({ ...prev, [field]: value }));
    setIsDirty(true);
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    // Embed scores + competitors in notes as JSON prefix
    const scoreData = JSON.stringify({ scores, competitors });
    const notesWithScores = `__SCORES__${scoreData}__END__\n${form.notes}`;
    mutation.mutate({ ...form, notes: notesWithScores });
  }

  // Overall score
  const scoreValues = Object.values(scores).filter(v => v > 0);
  const avgScore = scoreValues.length > 0 ? (scoreValues.reduce((s,v) => s+v, 0) / scoreValues.length).toFixed(1) : "—";
  const winProbability = scoreValues.length > 0
    ? Math.round(((scores.strategicFit + scores.competitiveStrength) / 10) * 100)
    : 0;

  if (engLoading || assessLoading) return <div className="op-spinner" style={{ margin:"4rem auto" }} />;

  const SECTIONS = [
    { key:"requirements",  label:t("presales.requirementsAndConstraints", "Requirements & Constraints") },
    { key:"solution",      label:t("presales.recommendedSolution", "Recommended Solution") },
    { key:"scoring",       label:t("presales.scoringMatrix", "Scoring Matrix") },
    { key:"competitive",   label:t("presales.competitiveAnalysis", "Competitive Analysis") },
  ] as const;

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <nav className="op-breadcrumb">
            <span className="op-breadcrumb__segment">
              <button className="op-breadcrumb__link" style={{ background:"none", border:"none", padding:0, cursor:"pointer" }} onClick={() => navigate(`/presales/engagements/${id}`)}>
                {engagement?.title ?? t("presales.engagement", "Engagement")}
              </button>
            </span>
            <span className="op-breadcrumb__sep">/</span>
            <span className="op-breadcrumb__current">{t("presales.technicalAssessment", "Technical Assessment")}</span>
          </nav>
          <h1 className="op-page-title">{t("presales.technicalAssessment", "Technical Assessment")}</h1>
          {engagement && (
            <p style={{ color:"var(--op-muted)", marginTop:4, fontSize:13 }}>
              {engagement.customerName ? `${engagement.customerName} · ` : ""}
              {engagement.type?.replace(/_/g," ").replace(/\b\w/g,c=>c.toUpperCase())}
              {engagement.estimatedValue ? ` · $${Number(engagement.estimatedValue).toLocaleString()}` : ""}
            </p>
          )}
        </div>
        <div className="op-header-actions">
          <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => navigate(-1)}>← {t("actions.back", "Back")}</button>
          <button className="op-btn op-btn--primary op-btn--sm" form="assessment-form" type="submit" disabled={mutation.isPending || !isDirty}>
            {mutation.isPending ? t("actions.saving", "Saving…") : t("presales.saveAssessment", "Save Assessment")}
          </button>
        </div>
      </div>

      {/* Score summary bar */}
      {scoreValues.length > 0 && (
        <div style={{ display:"flex", gap:16, marginBottom:"1rem", flexWrap:"wrap" }}>
          {[
            { label:"Avg Score",       value: avgScore,           color:"var(--op-accent)" },
            { label:"Win Probability", value: `${winProbability}%`, color: winProbability >= 60 ? "var(--op-success)" : winProbability >= 40 ? "var(--op-warning)" : "var(--op-danger)" },
            { label:"Complexity",      value: scores.complexity > 0 ? `${scores.complexity}/5` : "—", color: SCORE_COLORS[scores.complexity] ?? "var(--op-muted)" },
            { label:"Risk",            value: scores.risk > 0 ? `${scores.risk}/5` : "—",            color: SCORE_COLORS[scores.risk] ?? "var(--op-muted)" },
          ].map(k => (
            <div key={k.label} style={{ background:"var(--op-surface)", border:"1px solid var(--op-border)", borderRadius:8, padding:"0.625rem 1rem", minWidth:120 }}>
              <div style={{ fontSize:11, color:"var(--op-muted)", fontWeight:600, textTransform:"uppercase", letterSpacing:"0.05em" }}>{k.label}</div>
              <div style={{ fontSize:20, fontWeight:700, color:k.color }}>{k.value}</div>
            </div>
          ))}
        </div>
      )}

      {/* Section tabs */}
      <div className="tabs" style={{ marginBottom:"1rem" }}>
        {SECTIONS.map(s => (
          <button key={s.key} type="button" className={`tab ${activeSection===s.key?"active":""}`} onClick={() => setActiveSection(s.key)}>
            {s.label}
          </button>
        ))}
      </div>

      <form id="assessment-form" onSubmit={handleSubmit} style={{ display:"flex", flexDirection:"column", gap:16 }}>

        {/* Requirements & Constraints */}
        {activeSection === "requirements" && (
          <>
            <div className="op-section-card">
              <div className="card-header">
                <span className="card-title">Customer Requirements</span>
                <span style={{ fontSize:11, color:"var(--op-muted)" }}>What does the customer need to achieve?</span>
              </div>
              <div className="card-body">
                <textarea className="op-input" rows={8}
                  placeholder="Functional requirements, business goals, success criteria, KPIs the customer wants to hit…"
                  value={form.customerRequirements}
                  onChange={e => handleChange("customerRequirements", e.target.value)}
                  style={{ resize:"vertical", fontFamily:"inherit" }} />
              </div>
            </div>
            <div className="op-section-card">
              <div className="card-header">
                <span className="card-title">Technical Constraints</span>
                <span style={{ fontSize:11, color:"var(--op-muted)" }}>What limits the solution?</span>
              </div>
              <div className="card-body">
                <textarea className="op-input" rows={6}
                  placeholder="Infrastructure limitations, compliance requirements, existing systems that can't be replaced, budget ceiling, timeline…"
                  value={form.technicalConstraints}
                  onChange={e => handleChange("technicalConstraints", e.target.value)}
                  style={{ resize:"vertical", fontFamily:"inherit" }} />
              </div>
            </div>
          </>
        )}

        {/* Recommended Solution */}
        {activeSection === "solution" && (
          <>
            <div className="op-section-card">
              <div className="card-header">
                <span className="card-title">Recommended Solution</span>
                <span style={{ fontSize:11, color:"var(--op-muted)" }}>Architecture, approach, modules, integrations</span>
              </div>
              <div className="card-body">
                <textarea className="op-input" rows={12}
                  placeholder="Describe the proposed technical solution, architecture approach, which modules to deploy, integration points, data migration strategy…"
                  value={form.recommendedSolution}
                  onChange={e => handleChange("recommendedSolution", e.target.value)}
                  style={{ resize:"vertical", fontFamily:"inherit" }} />
              </div>
            </div>
            <div className="op-section-card">
              <div className="card-header"><span className="card-title">Additional Notes & Open Questions</span></div>
              <div className="card-body">
                <textarea className="op-input" rows={4}
                  placeholder="Open questions, follow-up items, assumptions made, risks identified…"
                  value={form.notes}
                  onChange={e => handleChange("notes", e.target.value)}
                  style={{ resize:"vertical", fontFamily:"inherit" }} />
              </div>
            </div>
          </>
        )}

        {/* Scoring Matrix */}
        {activeSection === "scoring" && (
          <div className="op-section-card">
            <div className="card-header">
              <span className="card-title">Technical Scoring Matrix</span>
              <span style={{ fontSize:11, color:"var(--op-muted)" }}>Rate 1 (lowest) to 5 (highest)</span>
            </div>
            <div className="card-body" style={{ display:"flex", flexDirection:"column", gap:20 }}>
              <div className="grid-2" style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:20 }}>
                <ScoreSelector label="Technical Complexity" value={scores.complexity}
                  onChange={v => { setScores(p=>({...p,complexity:v})); setIsDirty(true); }} />
                <ScoreSelector label="Implementation Risk" value={scores.risk}
                  onChange={v => { setScores(p=>({...p,risk:v})); setIsDirty(true); }} />
                <ScoreSelector label="Effort Required" value={scores.effort}
                  onChange={v => { setScores(p=>({...p,effort:v})); setIsDirty(true); }} />
                <ScoreSelector label="Strategic Fit" value={scores.strategicFit}
                  onChange={v => { setScores(p=>({...p,strategicFit:v})); setIsDirty(true); }} />
                <ScoreSelector label="Competitive Strength" value={scores.competitiveStrength}
                  onChange={v => { setScores(p=>({...p,competitiveStrength:v})); setIsDirty(true); }} />
              </div>

              {scoreValues.length > 0 && (
                <div style={{ background:"var(--op-bg)", borderRadius:8, padding:"1rem", marginTop:8 }}>
                  <div style={{ fontSize:12, fontWeight:700, color:"var(--op-muted)", textTransform:"uppercase", letterSpacing:"0.05em", marginBottom:12 }}>Score Summary</div>
                  <div style={{ display:"flex", gap:24, flexWrap:"wrap" }}>
                    <div>
                      <div style={{ fontSize:11, color:"var(--op-muted)" }}>Average Score</div>
                      <div style={{ fontSize:28, fontWeight:700, color:"var(--op-accent)" }}>{avgScore}<span style={{ fontSize:14, color:"var(--op-muted)" }}>/5</span></div>
                    </div>
                    <div>
                      <div style={{ fontSize:11, color:"var(--op-muted)" }}>Win Probability</div>
                      <div style={{ fontSize:28, fontWeight:700, color: winProbability >= 60 ? "var(--op-success)" : winProbability >= 40 ? "var(--op-warning)" : "var(--op-danger)" }}>{winProbability}%</div>
                    </div>
                    <div>
                      <div style={{ fontSize:11, color:"var(--op-muted)" }}>Recommendation</div>
                      <div style={{ fontSize:14, fontWeight:600, color: winProbability >= 60 ? "var(--op-success)" : winProbability >= 40 ? "var(--op-warning)" : "var(--op-danger)", marginTop:4 }}>
                        {winProbability >= 60 ? "Pursue" : winProbability >= 40 ? "Qualify further" : "Reconsider"}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Competitive Analysis */}
        {activeSection === "competitive" && (
          <div className="op-section-card">
            <div className="card-header">
              <span className="card-title">Competitive Analysis</span>
              <span style={{ fontSize:11, color:"var(--op-muted)" }}>Track competing vendors and their positioning</span>
            </div>
            <div className="card-body" style={{ display:"flex", flexDirection:"column", gap:16 }}>
              {/* Add competitor */}
              <div style={{ background:"var(--op-bg)", borderRadius:8, padding:"1rem" }}>
                <div style={{ fontSize:12, fontWeight:700, color:"var(--op-muted)", marginBottom:10, textTransform:"uppercase", letterSpacing:"0.05em" }}>Add Competitor</div>
                <div style={{display:"flex",gap:"var(--op-space-3)",flexWrap:"wrap"}}>
                  <div className="op-form-group">
                    <label className="op-form-label" style={{ fontSize:11 }}>Vendor Name</label>
                    <input className="op-input" value={newComp.name} onChange={e => setNewComp(p=>({...p,name:e.target.value}))} placeholder="e.g. SAP, Oracle, Salesforce" />
                  </div>
                  <div className="op-form-group" style={{ flex:2 }}>
                    <label className="op-form-label" style={{ fontSize:11 }}>Their Strength</label>
                    <input className="op-input" value={newComp.strength} onChange={e => setNewComp(p=>({...p,strength:e.target.value}))} placeholder="What they do well…" />
                  </div>
                  <div className="op-form-group" style={{ flex:2 }}>
                    <label className="op-form-label" style={{ fontSize:11 }}>Their Weakness</label>
                    <input className="op-input" value={newComp.weakness} onChange={e => setNewComp(p=>({...p,weakness:e.target.value}))} placeholder="Where we win…" />
                  </div>
                  <div className="op-form-group" style={{ alignSelf:"flex-end" }}>
                    <button type="button" className="op-btn op-btn--secondary op-btn--sm"
                      disabled={!newComp.name}
                      onClick={() => {
                        if (!newComp.name) return;
                        setCompetitors(p => [...p, newComp]);
                        setNewComp({ name:"", strength:"", weakness:"" });
                        setIsDirty(true);
                      }}>
                      + Add
                    </button>
                  </div>
                </div>
              </div>

              {/* Competitor table */}
              {competitors.length === 0 ? (
                <div style={{ textAlign:"center", color:"var(--op-muted)", padding:"2rem", fontSize:13 }}>
                  No competitors tracked yet. Add them above.
                </div>
              ) : (
                <div className="op-table-container">
                  <table className="op-table">
                    <thead>
                      <tr>
                        <th>Competitor</th>
                        <th>Their Strength</th>
                        <th>Their Weakness (Our Win)</th>
                        <th></th>
                      </tr>
                    </thead>
                    <tbody>
                      {competitors.map((c, i) => (
                        <tr key={i}>
                          <td style={{ fontWeight:600 }}>{c.name}</td>
                          <td style={{ color:"var(--op-danger)", fontSize:13 }}>{c.strength}</td>
                          <td style={{ color:"var(--op-success)", fontSize:13 }}>{c.weakness}</td>
                          <td>
                            <button type="button" className="op-btn op-btn--ghost op-btn--xs" style={{ color:"var(--op-danger)" }}
                              onClick={() => { setCompetitors(p => p.filter((_,j) => j!==i)); setIsDirty(true); }}>
                              Remove
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}
      </form>

      {assessment?.updatedAt && (
        <p style={{ fontSize:11, color:"var(--op-muted)", marginTop:8 }}>
          Last saved: {new Date(assessment.updatedAt).toLocaleString()}
        </p>
      )}
    </div>
  );
}

