import React, { useState, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useParams, useNavigate } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import api from "@shared/lib/apiClient";

interface CatalogSku {
  id: string;
  sku: string;
  name: string;
  unitPrice: number;
  available: boolean;
  category?: string;
}

interface BomLine {
  sku: CatalogSku;
  quantity: number;
  discount: number;   // percentage 0-100
  notes: string;
}

interface SavedBomItem {
  id: string;
  skuId: string;
  skuCode?: string;
  description?: string;
  quantity: number;
  unitPrice?: string;
}

function searchSkus(search: string): Promise<CatalogSku[]> {
  return api.get("/api/catalog/skus", { params: { search, limit: 20 } }).then(r =>
    Array.isArray(r.data) ? r.data : r.data?.skus ?? []
  );
}

const fmt = (n: number) => new Intl.NumberFormat("en-US", { style:"currency", currency:"USD" }).format(n);

export default function BOMBuilder() {
  const { t: _t } = useTranslation();
  const { id } = useParams<{ id: string }>();   // engagement id (optional)
  const navigate = useNavigate();
  const qc = useQueryClient();

  const [search, setSearch]               = useState("");
  const [debouncedSearch, setDebounced]   = useState("");
  const [bomLines, setBomLines]           = useState<BomLine[]>([]);
  const [showDropdown, setShowDropdown]   = useState(false);
  const [activeLineNotes, setActiveNotes] = useState<number | null>(null);
  const searchRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(search), 300);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) setShowDropdown(false);
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  // Load existing BOM if engagement id present
  const { data: savedItems = [] } = useQuery<SavedBomItem[]>({
    queryKey: ["engagement-bom", id],
    queryFn: () => api.get(`/api/presales/engagements/${id}/bom`).then(r => r.data),
    enabled: !!id,
  });

  const { data: engagement } = useQuery({
    queryKey: ["presales-engagement", id],
    queryFn: () => api.get(`/api/presales/engagements/${id}`).then(r => r.data),
    enabled: !!id,
  });

  const { data: skuResults = [], isFetching } = useQuery({
    queryKey: ["catalog-skus", debouncedSearch],
    queryFn: () => searchSkus(debouncedSearch),
    enabled: debouncedSearch.trim().length > 0,
    staleTime: 30_000,
  });

  // Save BOM to engagement
  const saveBom = useMutation({
    mutationFn: async () => {
      if (!id) return;
      // Delete existing items first (simple replace strategy)
      for (const item of savedItems) {
        await api.delete(`/api/presales/engagements/${id}/bom/${item.id}`).catch(() => {});
      }
      // Insert new items
      for (const line of bomLines) {
        await api.post(`/api/presales/engagements/${id}/bom`, {
          skuId: line.sku.id,
          skuCode: line.sku.sku,
          description: `${line.sku.name}${line.notes ? ` — ${line.notes}` : ""}`,
          quantity: line.quantity,
          unitPrice: String(line.sku.unitPrice * (1 - line.discount / 100)),
        });
      }
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["engagement-bom", id] }); toast.success("BOM saved to engagement"); },
    onError: () => toast.error("Failed to save BOM"),
  });

  function addLine(sku: CatalogSku) {
    setBomLines(prev => {
      const existing = prev.find(l => l.sku.id === sku.id);
      if (existing) return prev.map(l => l.sku.id===sku.id ? {...l, quantity: l.quantity+1} : l);
      return [...prev, { sku, quantity:1, discount:0, notes:"" }];
    });
    setSearch(""); setDebounced(""); setShowDropdown(false);
  }

  function updateLine(skuId: string, field: "quantity"|"discount"|"notes", value: number|string) {
    setBomLines(prev => prev.map(l => l.sku.id===skuId ? {...l, [field]: value} : l));
  }

  function removeLine(skuId: string) {
    setBomLines(prev => prev.filter(l => l.sku.id !== skuId));
  }

  function exportCSV() {
    const rows = [
      ["SKU","Name","Category","Qty","Unit Price","Discount %","Line Total","Notes"],
      ...bomLines.map(l => [
        l.sku.sku, l.sku.name, l.sku.category??"", l.quantity,
        l.sku.unitPrice.toFixed(2), l.discount,
        (l.sku.unitPrice * l.quantity * (1 - l.discount/100)).toFixed(2),
        l.notes,
      ]),
    ];
    const csv = rows.map(r => r.map(c => `"${c}"`).join(",")).join("\n");
    const blob = new Blob([csv], { type:"text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a"); a.href=url; a.download="bom.csv"; a.click();
    URL.revokeObjectURL(url);
  }

  const subtotal  = bomLines.reduce((s,l) => s + l.sku.unitPrice * l.quantity, 0);
  const discounts = bomLines.reduce((s,l) => s + l.sku.unitPrice * l.quantity * (l.discount/100), 0);
  const total     = subtotal - discounts;

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          {id && (
            <nav className="op-breadcrumb">
              <span className="op-breadcrumb__segment">
                <button className="op-breadcrumb__link" style={{ background:"none", border:"none", padding:0, cursor:"pointer" }} onClick={() => navigate(`/presales/engagements/${id}`)}>
                  {(engagement as { title?: string } | undefined)?.title ?? "Engagement"}
                </button>
              </span>
              <span className="op-breadcrumb__sep">/</span>
              <span className="op-breadcrumb__current">BOM Builder</span>
            </nav>
          )}
          <h1 className="op-page-title">BOM Builder</h1>
          <p style={{ color:"var(--op-muted)", marginTop:4, fontSize:13 }}>Build a Bill of Materials from catalog SKUs</p>
        </div>
        <div className="op-header-actions">
          {id && <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => navigate(-1)}>← Back</button>}
          <button className="op-btn op-btn--ghost op-btn--sm" onClick={exportCSV} disabled={bomLines.length===0}>Export CSV</button>
          {id && (
            <button className="op-btn op-btn--primary op-btn--sm" onClick={() => saveBom.mutate()} disabled={saveBom.isPending || bomLines.length===0}>
              {saveBom.isPending ? "Saving…" : "Save to Engagement"}
            </button>
          )}
        </div>
      </div>

      {/* Search */}
      <div className="op-section-card" style={{ marginBottom:16 }}>
        <div className="op-section-card__header"><span className="op-section-card__title">Add Items from Catalog</span></div>
        <div className="op-section-card__body">
          <div ref={searchRef} style={{ position:"relative", maxWidth:520 }}>
            <input className="op-input" type="text" placeholder="Search by SKU name or code…"
              value={search}
              onChange={e => { setSearch(e.target.value); setShowDropdown(true); }}
              onFocus={() => search.trim() && setShowDropdown(true)}
              autoComplete="off" />
            {isFetching && <span style={{ position:"absolute", right:10, top:"50%", transform:"translateY(-50%)", fontSize:11, color:"var(--op-muted)" }}>Searching…</span>}
            {showDropdown && debouncedSearch.trim().length > 0 && (
              <div style={{ position:"absolute", top:"calc(100% + 4px)", left:0, right:0, background:"var(--op-white)", border:"1px solid var(--op-border)", borderRadius:8, boxShadow:"var(--op-shadow-popover)", zIndex:50, maxHeight:320, overflowY:"auto" }}>
                {skuResults.length === 0 && !isFetching ? (
                  <div style={{ padding:"1rem", color:"var(--op-muted)", fontSize:13 }}>No SKUs found</div>
                ) : skuResults.map(sku => (
                  <button key={sku.id} onClick={() => addLine(sku)}
                    style={{ display:"flex", alignItems:"center", justifyContent:"space-between", width:"100%", padding:"0.75rem 1rem", background:"none", border:"none", borderBottom:"1px solid var(--op-border)", cursor:"pointer", textAlign:"left", gap:12 }}
                    onMouseEnter={e => (e.currentTarget.style.background="var(--op-bg)")}
                    onMouseLeave={e => (e.currentTarget.style.background="none")}>
                    <div>
                      <div style={{ fontWeight:600, fontSize:13 }}>{sku.name}</div>
                      <div style={{ fontSize:11, color:"var(--op-muted)" }}>{sku.sku}{sku.category ? ` · ${sku.category}` : ""}</div>
                    </div>
                    <div style={{ textAlign:"right", flexShrink:0 }}>
                      <div style={{ fontSize:13, fontWeight:600 }}>{fmt(sku.unitPrice)}</div>
                      <div style={{ fontSize:11, color: sku.available ? "var(--op-success)" : "var(--op-danger)" }}>{sku.available ? "In Stock" : "Unavailable"}</div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* BOM Table */}
      <div className="op-section-card">
        <div className="op-section-card__header">
          <span className="op-section-card__title">Bill of Materials</span>
          {bomLines.length > 0 && <span style={{ fontSize:12, color:"var(--op-muted)" }}>{bomLines.length} item{bomLines.length!==1?"s":""}</span>}
        </div>
        <div className="op-section-card__body" style={{ padding:0 }}>
          {bomLines.length === 0 ? (
            <div style={{ padding:"3rem", textAlign:"center", color:"var(--op-muted)", fontSize:13 }}>
              Search for catalog SKUs above to build your BOM.
            </div>
          ) : (
            <>
              <table className="op-table">
                <thead>
                  <tr>
                    <th>SKU</th>
                    <th>Name</th>
                    <th style={{ textAlign:"right" }}>Unit Price</th>
                    <th style={{ textAlign:"center" }}>Qty</th>
                    <th style={{ textAlign:"center" }}>Discount %</th>
                    <th style={{ textAlign:"right" }}>Line Total</th>
                    <th>Notes</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {bomLines.map((line, idx) => {
                    const lineTotal = line.sku.unitPrice * line.quantity * (1 - line.discount/100);
                    return (
                      <React.Fragment key={line.sku.id}>
                        <tr>
                          <td style={{ fontSize:12, color:"var(--op-muted)", fontFamily:"monospace" }}>{line.sku.sku}</td>
                          <td>
                            <div style={{ fontWeight:600, fontSize:13 }}>{line.sku.name}</div>
                            {line.sku.category && <div style={{ fontSize:11, color:"var(--op-muted)" }}>{line.sku.category}</div>}
                            <div style={{ fontSize:11, color: line.sku.available ? "var(--op-success)" : "var(--op-danger)" }}>{line.sku.available ? "In Stock" : "Unavailable"}</div>
                          </td>
                          <td style={{ textAlign:"right", fontSize:13 }}>{fmt(line.sku.unitPrice)}</td>
                          <td style={{ textAlign:"center" }}>
                            <input type="number" min={1} value={line.quantity}
                              onChange={e => updateLine(line.sku.id, "quantity", parseInt(e.target.value)||1)}
                              className="op-input" style={{ width:64, textAlign:"center", padding:"4px 8px" }} />
                          </td>
                          <td style={{ textAlign:"center" }}>
                            <div style={{ display:"flex", alignItems:"center", gap:4, justifyContent:"center" }}>
                              <input type="number" min={0} max={100} value={line.discount}
                                onChange={e => updateLine(line.sku.id, "discount", parseFloat(e.target.value)||0)}
                                className="op-input" style={{ width:60, textAlign:"center", padding:"4px 8px" }} />
                              <span style={{ fontSize:12, color:"var(--op-muted)" }}>%</span>
                            </div>
                          </td>
                          <td style={{ textAlign:"right", fontWeight:700, fontSize:13 }}>
                            {fmt(lineTotal)}
                            {line.discount > 0 && (
                              <div style={{ fontSize:11, color:"var(--op-success)" }}>-{fmt(line.sku.unitPrice * line.quantity * (line.discount/100))}</div>
                            )}
                          </td>
                          <td>
                            <button type="button" className="op-btn op-btn--ghost op-btn--xs"
                              onClick={() => setActiveNotes(activeLineNotes===idx ? null : idx)}>
                              {line.notes ? "Edit note" : "+ Note"}
                            </button>
                          </td>
                          <td>
                            <button type="button" className="op-btn op-btn--ghost op-btn--xs" style={{ color:"var(--op-danger)" }}
                              onClick={() => removeLine(line.sku.id)}>Remove</button>
                          </td>
                        </tr>
                        {activeLineNotes === idx && (
                          <tr>
                            <td colSpan={8} style={{ padding:"0 1rem 0.75rem", background:"var(--op-bg)" }}>
                              <input className="op-input" placeholder="Line notes (e.g. custom config, license type)…"
                                value={line.notes}
                                onChange={e => updateLine(line.sku.id, "notes", e.target.value)}
                                autoFocus />
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>

              {/* Totals */}
              <div style={{ padding:"1rem 1.25rem", borderTop:"2px solid var(--op-border)", display:"flex", justifyContent:"flex-end" }}>
                <div style={{ display:"flex", flexDirection:"column", gap:6, minWidth:240 }}>
                  <div style={{ display:"flex", justifyContent:"space-between", fontSize:13, color:"var(--op-muted)" }}>
                    <span>Subtotal</span><span>{fmt(subtotal)}</span>
                  </div>
                  {discounts > 0 && (
                    <div style={{ display:"flex", justifyContent:"space-between", fontSize:13, color:"var(--op-success)" }}>
                      <span>Discounts</span><span>-{fmt(discounts)}</span>
                    </div>
                  )}
                  <div style={{ display:"flex", justifyContent:"space-between", fontSize:16, fontWeight:700, borderTop:"1px solid var(--op-border)", paddingTop:8, marginTop:4 }}>
                    <span>Total</span><span style={{ color:"var(--op-accent)" }}>{fmt(total)}</span>
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

