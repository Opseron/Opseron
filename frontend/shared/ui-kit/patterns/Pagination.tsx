import React from "react";

export interface PaginationProps {
  total: number;
  page: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  onPageSizeChange?: (size: number) => void;
  pageSizeOptions?: number[];
  label?: string;
}

export function Pagination({
  total, page, pageSize, onPageChange, onPageSizeChange,
  pageSizeOptions = [10, 20, 50, 100], label = "items",
}: PaginationProps) {
  const totalPages = Math.ceil(total / pageSize);
  if (totalPages <= 1 && total <= pageSizeOptions[0]!) return null;

  const visiblePages: number[] = [];
  const start = Math.max(1, Math.min(page - 2, totalPages - 4));
  for (let i = 0; i < Math.min(5, totalPages); i++) {
    visiblePages.push(start + i);
  }

  return (
    <div className="op-pagination" style={{ justifyContent: "space-between" }}>
      <span style={{ fontSize: "var(--op-text-sm)", color: "var(--op-muted)" }}>
        {total} {label}
        {totalPages > 1 && ` \u00B7 page ${page} of ${totalPages}`}
      </span>
      <div style={{ display: "flex", alignItems: "center", gap: "0.25rem" }}>
        <button className="op-pagination__btn" onClick={() => onPageChange(1)} disabled={page === 1} aria-label="First page">{'\u00AB'}</button>
        <button className="op-pagination__btn" onClick={() => onPageChange(Math.max(1, page - 1))} disabled={page === 1} aria-label="Previous page">{'\u2039'}</button>
        {visiblePages.map(p => (
          <button
            key={p}
            className={p === page ? "op-pagination__btn op-pagination__btn--active" : "op-pagination__btn"}
            onClick={() => onPageChange(p)}
            aria-current={p === page ? "page" : undefined}
          >
            {p}
          </button>
        ))}
        <button className="op-pagination__btn" onClick={() => onPageChange(Math.min(totalPages, page + 1))} disabled={page === totalPages} aria-label="Next page">{'\u203A'}</button>
        <button className="op-pagination__btn" onClick={() => onPageChange(totalPages)} disabled={page === totalPages} aria-label="Last page">{'\u00BB'}</button>
        {onPageSizeChange && (
          <select
            value={pageSize}
            onChange={e => onPageSizeChange(Number(e.target.value))}
            aria-label="Rows per page"
            className="op-pagination__btn"
            style={{ cursor: "pointer", marginLeft: "0.5rem" }}
          >
            {pageSizeOptions.map(n => (
              <option key={n} value={n}>{n} / page</option>
            ))}
          </select>
        )}
      </div>
    </div>
  );
}

export default Pagination;
