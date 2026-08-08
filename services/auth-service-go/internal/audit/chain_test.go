package audit

import (
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"testing"
	"time"
)

// mkRow builds a ChainRow at the given second offset from 12:00:00.
func mkRow(id, hash string, sec int) ChainRow {
	return ChainRow{ID: id, ContentHash: hash, CreatedAt: time.Date(2026, 8, 1, 12, 0, sec, 0, time.UTC)}
}

// mkBlock builds one ledger block anchored at the timestamp of its row using
// the same semantics as AppendRootChain: root = Hash(prevRoot + contentHash + ts).
func mkBlock(id string, batchID int, prevRoot, contentHash, ts string) ChainBlock {
	t, _ := time.Parse(time.RFC3339Nano, ts)
	return ChainBlock{
		ID: id, BatchID: batchID,
		RootHash:   HashContent(prevRoot + contentHash + ts),
		EntryCount: 1,
		RangeStart: ts, RangeEnd: ts,
		CreatedAt: t,
	}
}

// mkChain builds a fully linked chain of blocks over the given rows, exactly
// as production anchoring produces them (each root commits the previous
// STORED root).
func mkChain(rows []ChainRow) []ChainBlock {
	blocks := make([]ChainBlock, len(rows))
	prev := ""
	for i, r := range rows {
		ts := rfc3339(r.CreatedAt)
		blocks[i] = mkBlock(fmt.Sprintf("b%d", i+1), i+1, prev, r.ContentHash, ts)
		prev = blocks[i].RootHash
	}
	return blocks
}

func rfc3339(t time.Time) string {
	return t.UTC().Format(time.RFC3339Nano)
}

func TestVerifyChainAgainstLedgerAllMatched(t *testing.T) {
	rows := []ChainRow{mkRow("r1", HashContent("h1"), 0), mkRow("r2", HashContent("h2"), 1)}
	blocks := mkChain(rows)

	v := VerifyChainAgainstLedger(blocks, rows)
	if !v.Verified {
		t.Fatalf("expected verified chain, got %+v", v)
	}
	if v.BlocksMatched != 2 || v.BlocksMismatch != 0 || len(v.Mismatches) != 0 || len(v.OrphanRows) != 0 {
		t.Fatalf("unexpected verification result: %+v", v)
	}
	if v.LastRoot != blocks[1].RootHash {
		t.Fatalf("last root mismatch: got %s want %s", v.LastRoot, blocks[1].RootHash)
	}
}

func TestVerifyChainAgainstLedgerTamperedRow(t *testing.T) {
	rows := []ChainRow{mkRow("r1", HashContent("h1"), 0), mkRow("r2", HashContent("h2"), 1)}
	blocks := mkChain(rows)

	// Tamper the second row's content hash (as a DB row edit would appear).
	rows[1].ContentHash = HashContent("evil")

	v := VerifyChainAgainstLedger(blocks, rows)
	if v.Verified {
		t.Fatal("expected chain to be flagged as compromised")
	}
	if v.BlocksMatched != 1 || v.BlocksMismatch != 1 {
		t.Fatalf("expected exactly one mismatch, got matched=%d mismatch=%d", v.BlocksMatched, v.BlocksMismatch)
	}
	if len(v.Mismatches) != 1 || v.Mismatches[0].Reason != "hash_mismatch" || v.Mismatches[0].BlockID != "b2" {
		t.Fatalf("unexpected mismatch details: %+v", v.Mismatches)
	}
	if v.Mismatches[0].ComputedRoot == "" || v.Mismatches[0].ComputedRoot == v.Mismatches[0].StoredRoot {
		t.Fatalf("computed root should differ from stored: %+v", v.Mismatches[0])
	}
	// The tampered row is still anchored to its block, so it is not an orphan.
	if len(v.OrphanRows) != 0 {
		t.Fatalf("unexpected orphans: %+v", v.OrphanRows)
	}
}

func TestVerifyChainAgainstLedgerMissingRow(t *testing.T) {
	rows := []ChainRow{mkRow("r1", HashContent("h1"), 0)}
	blocks := append(mkChain(rows),
		// Anchored at a timestamp with no row (e.g. retention-purged) — the
		// ±2s tolerance must not swallow it.
		mkBlock("b2", 2, "", HashContent("h2"), "2026-08-01T12:00:09Z"),
	)

	v := VerifyChainAgainstLedger(blocks, rows)
	if v.Verified {
		t.Fatal("expected chain to be flagged as compromised")
	}
	if len(v.Mismatches) != 1 || v.Mismatches[0].Reason != "row_missing" || v.Mismatches[0].BlockID != "b2" {
		t.Fatalf("expected row_missing mismatch on b2, got %+v", v.Mismatches)
	}
}

func TestVerifyChainAgainstLedgerOrphanRow(t *testing.T) {
	rows := []ChainRow{
		mkRow("r1", HashContent("h1"), 0),
		mkRow("r2", HashContent("h2"), 1),
		mkRow("r3", HashContent("h3"), 5), // never anchored
	}
	blocks := mkChain(rows[:2])

	v := VerifyChainAgainstLedger(blocks, rows)
	if v.Verified {
		t.Fatal("expected chain with orphan to be flagged")
	}
	if v.BlocksMatched != 2 || v.BlocksMismatch != 0 || len(v.OrphanRows) != 1 {
		t.Fatalf("unexpected result: %+v", v)
	}
	if v.OrphanRows[0].ID != "r3" || v.OrphanRows[0].Reason != "not_in_ledger" {
		t.Fatalf("unexpected orphan: %+v", v.OrphanRows[0])
	}
}

func TestBuildBlockMerkleProofVerified(t *testing.T) {
	rows := []ChainRow{
		mkRow("r1", HashContent("h1"), 0),
		mkRow("r2", HashContent("h2"), 1),
		mkRow("r3", HashContent("h3"), 2),
	}
	blocks := mkChain(rows)

	p := BuildBlockMerkleProof(blocks, rows, "r2", rows[1].ContentHash)
	if p == nil {
		t.Fatal("expected proof for anchored row r2")
	}
	if p.BlockID != "b2" || p.BatchID != 2 {
		t.Fatalf("wrong block located: %+v", p)
	}
	if !p.ChainRootVerified {
		t.Fatalf("expected chain root recompute to match stored root: %+v", p)
	}
	if !p.InclusionVerified {
		t.Fatalf("expected inclusion verified against rebuilt block tree: %+v", p)
	}
	// Tree spans blocks b1..b2 → 2 leaves.
	if p.BlockRowCount != 2 || p.MissingBlockRows != 0 {
		t.Fatalf("unexpected block tree shape: %+v", p)
	}
	// The proof must recompute the tree root from the target hash.
	if !VerifyInclusion(rows[1].ContentHash, p.Proof, p.TreeRoot) {
		t.Fatal("proof does not verify against block tree root")
	}
}

func TestBuildBlockMerkleProofUnanchoredRow(t *testing.T) {
	rows := []ChainRow{mkRow("r1", HashContent("h1"), 0), mkRow("rX", HashContent("hX"), 9)}
	blocks := mkChain(rows[:1])
	p := BuildBlockMerkleProof(blocks, rows, "rX", rows[1].ContentHash)
	if p != nil {
		t.Fatalf("expected nil proof for unanchored row, got %+v", p)
	}
}

func TestBuildBlockMerkleProofChainTamper(t *testing.T) {
	rows := []ChainRow{
		mkRow("r1", HashContent("h1"), 0),
		mkRow("r2", HashContent("h2"), 1),
		mkRow("r3", HashContent("h3"), 2),
	}
	blocks := mkChain(rows)

	// Tamper row r1's content hash. Its own block must fail chain
	// verification, while later blocks (which chain off STORED roots) keep
	// verifying — the tamper is isolated to its block.
	rows[0].ContentHash = HashContent("evil")

	p := BuildBlockMerkleProof(blocks, rows, "r1", rows[0].ContentHash)
	if p == nil {
		t.Fatal("expected proof for r1")
	}
	if p.ChainRootVerified {
		t.Fatal("expected chain root verification to FAIL for the tampered row's block")
	}

	// A later, untouched row must still verify against the stored roots.
	p3 := BuildBlockMerkleProof(blocks, rows, "r3", rows[2].ContentHash)
	if p3 == nil {
		t.Fatal("expected proof for r3")
	}
	if !p3.ChainRootVerified {
		t.Fatal("untouched later block should still verify against stored predecessor roots")
	}
	if !p3.InclusionVerified {
		t.Fatal("inclusion should hold for the untouched row")
	}
}

func TestComputeAuditHashDeterministic(t *testing.T) {
	e := AuditEntry{
		Version: "1.0", TenantID: "t1", UserID: "u1", SessionID: "s1",
		Action: "POST /login", Category: "AUTH", Resource: "login",
		ResourceID: "", Outcome: "failure", Severity: "warning",
		ServiceName: "auth-service", IPAddress: "10.0.0.1", UserAgent: "test",
		CreatedAt: "2026-08-01T12:00:00.123456789Z",
	}
	h1 := ComputeAuditHash(e)
	h2 := ComputeAuditHash(e)
	if h1 != h2 {
		t.Fatalf("hash must be deterministic: %s vs %s", h1, h2)
	}
	if len(h1) != 64 {
		t.Fatalf("expected sha256 hex (64 chars), got %d", len(h1))
	}

	// Any field change must change the hash.
	changed := e
	changed.Action = "POST /refresh"
	if ComputeAuditHash(changed) == h1 {
		t.Fatal("hash must change when a field changes")
	}
	changed = e
	changed.CreatedAt = "2026-08-01T12:00:00.123456790Z"
	if ComputeAuditHash(changed) == h1 {
		t.Fatal("hash must change when createdAt changes")
	}
}

func TestEntryFromEventDefaults(t *testing.T) {
	ev := AuditEvent{
		TenantID: "t1", Action: "LOGIN_FAILED", Outcome: "failure",
		ResourceType: "login",
	}
	entry := entryFromEvent(ev, "2026-08-01T12:00:00Z")
	if entry.Category != "PLATFORM" || entry.Severity != "info" || entry.ServiceName != "auth-service" || entry.Version != "1.0" {
		t.Fatalf("defaults not applied: %+v", entry)
	}
	if entry.UserID != "" || entry.ResourceID != "" {
		t.Fatalf("empty fields should stay empty: %+v", entry)
	}
}

// TestHashMatchesLegacyMiddleware pins the refactor: WriteEvent's canonical
// hash must equal what the pre-refactor middleware computed (sha256 over the
// JSON map with the same keys), otherwise existing merkle anchors break.
func TestHashMatchesLegacyMiddleware(t *testing.T) {
	uid := "user-1"
	ev := AuditEvent{
		TenantID: "tenant-1", UserID: &uid, SessionID: "sess-1",
		Action: "EXPORT_RECORDS", Category: "PLATFORM", Outcome: "success",
		Severity: "info", IP: "10.1.2.3", UserAgent: "agent", ResourceType: "tickets",
		ResourceID: "t-1", ServiceName: "ticket-service", Version: "1.0",
	}
	entry := entryFromEvent(ev, "2026-08-01T10:00:00Z")
	got := ComputeAuditHash(entry)

	// Independent reference implementation of the legacy middleware hash.
	m := map[string]any{
		"version":     entry.Version,
		"tenantId":    entry.TenantID,
		"userId":      entry.UserID,
		"sessionId":   entry.SessionID,
		"action":      entry.Action,
		"category":    entry.Category,
		"resource":    entry.Resource,
		"resourceId":  entry.ResourceID,
		"outcome":     entry.Outcome,
		"severity":    entry.Severity,
		"serviceName": entry.ServiceName,
		"ipAddress":   entry.IPAddress,
		"userAgent":   entry.UserAgent,
		"createdAt":   entry.CreatedAt,
	}
	canonical, _ := json.Marshal(m)
	want := fmt.Sprintf("%x", sha256.Sum256(canonical))
	if got != want {
		t.Fatalf("canonical hash diverged from legacy middleware: got %s want %s", got, want)
	}
}
