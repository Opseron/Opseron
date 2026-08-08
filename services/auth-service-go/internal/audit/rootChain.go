package audit

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// AppendRootChain anchors a single audit entry into the tenant's persisted
// root chain. Each root commits the previous root, the entry's content hash,
// and the entry timestamp, so rows modified after the fact cannot be
// re-anchored to a matching root. A per-tenant advisory lock serializes
// concurrent appends (the table has no per-tenant unique key).
func AppendRootChain(ctx context.Context, db *pgxpool.Pool, tenantID, contentHash, createdAt string) error {
	tx, err := db.Begin(ctx)
	if err != nil {
		return fmt.Errorf("begin tx: %w", err)
	}
	defer tx.Rollback(ctx)

	if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtext($1))`, tenantID); err != nil {
		return fmt.Errorf("acquire tenant advisory lock: %w", err)
	}

	prevRoot := ""
	err = tx.QueryRow(ctx,
		`SELECT root_hash FROM audit_merkle_roots
		 WHERE tenant_id = $1
		 ORDER BY created_at DESC LIMIT 1`,
		tenantID,
	).Scan(&prevRoot)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return fmt.Errorf("read latest root: %w", err)
	}

	root := HashContent(prevRoot + contentHash + createdAt)

	_, err = tx.Exec(ctx,
		`INSERT INTO audit_merkle_roots
			(tenant_id, root_hash, entry_count, range_start, range_end, created_at)
		 VALUES ($1, $2, 1, $3, $3, $4)`,
		tenantID, root, createdAt, createdAt,
	)
	if err != nil {
		return fmt.Errorf("insert merkle root: %w", err)
	}

	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("commit: %w", err)
	}
	return nil
}

// ── Chain verification against the stored ledger ─────────────────────────────

// anchorTolerance is the maximum clock skew between a ledger block's
// created_at and its audit row (the anchor stores RFC3339Nano strings while
// the row keeps timestamptz at microsecond precision).
const anchorTolerance = 2 * time.Second

// ChainBlock mirrors one audit_merkle_roots row.
type ChainBlock struct {
	ID         string
	BatchID    int
	RootHash   string
	EntryCount int
	RangeStart string
	RangeEnd   string
	CreatedAt  time.Time
}

// ChainRow is a minimal view of an audit row for chain rebuilding.
type ChainRow struct {
	ID          string
	ContentHash string
	CreatedAt   time.Time
}

// ChainMismatch describes a ledger block whose stored root cannot be
// reproduced from the current row data.
type ChainMismatch struct {
	BlockID      string `json:"blockId"`
	BatchID      int    `json:"batchId"`
	RangeStart   string `json:"rangeStart"`
	StoredRoot   string `json:"storedRoot"`
	ComputedRoot string `json:"computedRoot,omitempty"`
	Reason       string `json:"reason"`
}

// OrphanRow is an audit row present in the table but absent from the ledger.
type OrphanRow struct {
	ID          string `json:"id"`
	ContentHash string `json:"contentHash"`
	CreatedAt   string `json:"createdAt"`
	Reason      string `json:"reason"`
}

// ChainVerification is the per-tenant ledger integrity result.
type ChainVerification struct {
	TenantID       string          `json:"tenantId"`
	BlocksTotal    int             `json:"blocksTotal"`
	BlocksMatched  int             `json:"blocksMatched"`
	BlocksMismatch int             `json:"blocksMismatch"`
	Mismatches     []ChainMismatch `json:"mismatches,omitempty"`
	OrphanRows     []OrphanRow     `json:"orphanRows,omitempty"`
	LastRoot       string          `json:"lastRoot"`
	Verified       bool            `json:"verified"`
}

// matchRowsToBlocks assigns each audit row to at most one ledger block by
// timestamp (exact match first, then ±anchorTolerance), ascending. Returns
// the row index per block (-1 when a block has no row — e.g. retention
// purged it) and the unassigned rows (orphans).
func matchRowsToBlocks(blocks []ChainBlock, rows []ChainRow) (perBlock []int, orphans []ChainRow) {
	perBlock = make([]int, len(blocks))
	for i := range perBlock {
		perBlock[i] = -1
	}
	assigned := make([]bool, len(rows))

	assign := func(bi int, b ChainBlock) {
		// Pass 1: exact timestamp equality.
		for ri, r := range rows {
			if assigned[ri] {
				continue
			}
			if r.CreatedAt.Equal(b.CreatedAt) {
				assigned[ri] = true
				perBlock[bi] = ri
				return
			}
		}
		// Pass 2: tolerant window.
		for ri, r := range rows {
			if assigned[ri] {
				continue
			}
			diff := r.CreatedAt.Sub(b.CreatedAt)
			if diff < 0 {
				diff = -diff
			}
			if diff <= anchorTolerance {
				assigned[ri] = true
				perBlock[bi] = ri
				return
			}
		}
	}

	for bi, b := range blocks {
		assign(bi, b)
	}
	for ri, r := range rows {
		if !assigned[ri] {
			orphans = append(orphans, r)
		}
	}
	return perBlock, orphans
}

// VerifyChainAgainstLedger rebuilds the root chain from the current rows and
// compares every rebuilt root against the stored ledger. Anchoring semantics
// (rootChain.go AppendRootChain): root_k = Hash(storedRoot_{k-1} + hash_k +
// ts_k), so a tampered or purged row only fails its own block.
func VerifyChainAgainstLedger(blocks []ChainBlock, rows []ChainRow) ChainVerification {
	v := ChainVerification{
		BlocksTotal: len(blocks),
		Mismatches:  []ChainMismatch{},
		OrphanRows:  []OrphanRow{},
	}

	perBlock, orphans := matchRowsToBlocks(blocks, rows)
	prevRoot := ""
	for i := range blocks {
		b := blocks[i]
		if i > 0 {
			prevRoot = blocks[i-1].RootHash
		}
		if perBlock[i] == -1 {
			v.Mismatches = append(v.Mismatches, ChainMismatch{
				BlockID: b.ID, BatchID: b.BatchID, RangeStart: b.RangeStart,
				StoredRoot: b.RootHash, Reason: "row_missing",
			})
			continue
		}
		r := rows[perBlock[i]]
		computed := HashContent(prevRoot + r.ContentHash + b.RangeStart)
		if computed == b.RootHash {
			v.BlocksMatched++
		} else {
			v.Mismatches = append(v.Mismatches, ChainMismatch{
				BlockID: b.ID, BatchID: b.BatchID, RangeStart: b.RangeStart,
				StoredRoot: b.RootHash, ComputedRoot: computed, Reason: "hash_mismatch",
			})
		}
	}
	v.BlocksMismatch = len(v.Mismatches)

	for _, o := range orphans {
		v.OrphanRows = append(v.OrphanRows, OrphanRow{
			ID: o.ID, ContentHash: o.ContentHash,
			CreatedAt: o.CreatedAt.UTC().Format(time.RFC3339Nano), Reason: "not_in_ledger",
		})
	}

	if len(blocks) > 0 {
		v.LastRoot = blocks[len(blocks)-1].RootHash
	}
	v.Verified = v.BlocksMatched == v.BlocksTotal && len(v.OrphanRows) == 0
	return v
}

// BlockProof is the merkle proof for one audit row anchored in one ledger
// block. The block tree is rebuilt from all rows anchored up to and including
// the row's block; the chain root is recomputed against the STORED root.
type BlockProof struct {
	BlockID            string   `json:"blockId"`
	BatchID            int      `json:"batchId"`
	RangeStart         string   `json:"rangeStart"`
	RangeEnd           string   `json:"rangeEnd"`
	StoredRoot         string   `json:"storedRoot"`
	ComputedRoot       string   `json:"computedRoot"`
	ChainRootVerified  bool     `json:"chainRootVerified"`
	TreeRoot           string   `json:"blockTreeRoot"`
	Proof              []string `json:"proof"`
	InclusionVerified  bool     `json:"inclusionVerified"`
	BlockRowCount      int      `json:"blockRowCount"`
	MissingBlockRows   int      `json:"missingBlockRows"`
}

// BuildBlockMerkleProof locates the ledger block anchoring targetRowID,
// rebuilds the block's merkle tree (rows anchored in blocks [0..k]) and
// produces the inclusion proof. Returns nil when the row has no anchored
// block.
func BuildBlockMerkleProof(blocks []ChainBlock, rows []ChainRow, targetRowID, targetHash string) *BlockProof {
	perBlock, _ := matchRowsToBlocks(blocks, rows)

	idx := -1
	for i := range blocks {
		if perBlock[i] != -1 && rows[perBlock[i]].ID == targetRowID {
			idx = i
			break
		}
	}
	if idx == -1 {
		return nil
	}

	b := blocks[idx]
	prevRoot := ""
	if idx > 0 {
		prevRoot = blocks[idx-1].RootHash
	}
	computedRoot := HashContent(prevRoot + rows[perBlock[idx]].ContentHash + b.RangeStart)

	leaves := make([]string, 0, idx+1)
	missing := 0
	for i := 0; i <= idx; i++ {
		if perBlock[i] == -1 {
			missing++
			continue
		}
		leaves = append(leaves, rows[perBlock[i]].ContentHash)
	}

	treeRoot := ComputeRootHashRaw(leaves)
	proof := BuildMerkleProof(leaves, targetHash)
	inclusion := VerifyInclusion(targetHash, proof, treeRoot)

	return &BlockProof{
		BlockID: b.ID, BatchID: b.BatchID,
		RangeStart: b.RangeStart, RangeEnd: b.RangeEnd,
		StoredRoot: b.RootHash, ComputedRoot: computedRoot,
		ChainRootVerified: computedRoot == b.RootHash,
		TreeRoot:          treeRoot,
		Proof:             proof,
		InclusionVerified: inclusion,
		BlockRowCount:     len(leaves),
		MissingBlockRows:  missing,
	}
}

// LoadChainBlocks loads the tenant's ledger in ascending order.
func LoadChainBlocks(ctx context.Context, db *pgxpool.Pool, tenantID string) ([]ChainBlock, error) {
	rows, err := db.Query(ctx,
		`SELECT id, batch_id, root_hash, entry_count, range_start, range_end, created_at
		   FROM audit_merkle_roots
		  WHERE tenant_id = $1
		  ORDER BY created_at ASC`,
		tenantID,
	)
	if err != nil {
		return nil, fmt.Errorf("load merkle roots: %w", err)
	}
	defer rows.Close()

	var blocks []ChainBlock
	for rows.Next() {
		var b ChainBlock
		if err := rows.Scan(&b.ID, &b.BatchID, &b.RootHash, &b.EntryCount,
			&b.RangeStart, &b.RangeEnd, &b.CreatedAt); err != nil {
			return nil, fmt.Errorf("scan merkle root: %w", err)
		}
		blocks = append(blocks, b)
	}
	return blocks, nil
}

// LoadChainRows loads the tenant's audit rows in ascending order.
func LoadChainRows(ctx context.Context, db *pgxpool.Pool, tenantID string) ([]ChainRow, error) {
	rows, err := db.Query(ctx,
		`SELECT id, content_hash, created_at
		   FROM auth_audit_logs
		  WHERE tenant_id = $1
		  ORDER BY created_at ASC`,
		tenantID,
	)
	if err != nil {
		return nil, fmt.Errorf("load audit rows: %w", err)
	}
	defer rows.Close()

	var chainRows []ChainRow
	for rows.Next() {
		var r ChainRow
		if err := rows.Scan(&r.ID, &r.ContentHash, &r.CreatedAt); err != nil {
			return nil, fmt.Errorf("scan audit row: %w", err)
		}
		chainRows = append(chainRows, r)
	}
	return chainRows, nil
}
