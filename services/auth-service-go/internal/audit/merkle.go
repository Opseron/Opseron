package audit

import (
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"sort"
)

type MerkleNode struct {
	LeftHash  string `json:"leftHash,omitempty"`
	RightHash string `json:"rightHash,omitempty"`
	Hash      string `json:"hash"`
}

func computeSHA256(data []byte) string {
	h := sha256.Sum256(data)
	return hex.EncodeToString(h[:])
}

func hashPair(left, right string) string {
	return computeSHA256([]byte(left + right))
}

func BuildMerkleTree(contentHashes []string) [][]MerkleNode {
	if len(contentHashes) == 0 {
		return nil
	}

	sorted := make([]string, len(contentHashes))
	copy(sorted, contentHashes)
	sort.Strings(sorted)

	var levels [][]MerkleNode
	current := make([]MerkleNode, len(sorted))

	for i, h := range sorted {
		current[i] = MerkleNode{Hash: h}
	}
	levels = append(levels, current)

	for len(current) > 1 {
		var next []MerkleNode
		for i := 0; i < len(current); i += 2 {
			if i+1 < len(current) {
				h := hashPair(current[i].Hash, current[i+1].Hash)
				next = append(next, MerkleNode{
					LeftHash:  current[i].Hash,
					RightHash: current[i+1].Hash,
					Hash:      h,
				})
			} else {
				next = append(next, current[i])
			}
		}
		levels = append(levels, next)
		current = next
	}

	return levels
}

func ComputeRootHash(contentHashes []string) string {
	levels := BuildMerkleTree(contentHashes)
	if len(levels) == 0 {
		return ""
	}
	return levels[len(levels)-1][0].Hash
}

func ComputeRootHashRaw(hashes []string) string {
	if len(hashes) == 0 {
		return ""
	}
	sorted := make([]string, len(hashes))
	copy(sorted, hashes)
	sort.Strings(sorted)

	current := make([]string, len(sorted))
	copy(current, sorted)

	for len(current) > 1 {
		var next []string
		for i := 0; i < len(current); i += 2 {
			if i+1 < len(current) {
				next = append(next, hashPair(current[i], current[i+1]))
			} else {
				next = append(next, current[i])
			}
		}
		current = next
	}
	return current[0]
}

func VerifyInclusion(contentHash string, proof []string, rootHash string) bool {
	current := contentHash
	for _, sibling := range proof {
		if current < sibling {
			current = hashPair(current, sibling)
		} else {
			current = hashPair(sibling, current)
		}
	}
	return current == rootHash
}

type MerkleBatch struct {
	BatchID    int      `json:"batchId"`
	TenantID   string   `json:"tenantId"`
	RootHash   string   `json:"rootHash"`
	Count      int      `json:"count"`
	RangeStart string   `json:"rangeStart"`
	RangeEnd   string   `json:"rangeEnd"`
	CreatedAt  string   `json:"createdAt"`
	Hashes     []string `json:"hashes,omitempty"`
}

func BuildMerkleProof(contentHashes []string, targetHash string) []string {
	sorted := make([]string, len(contentHashes))
	copy(sorted, contentHashes)
	sort.Strings(sorted)

	idx := -1
	for i, h := range sorted {
		if h == targetHash {
			idx = i
			break
		}
	}
	if idx == -1 {
		return nil
	}

	var proof []string
	level := make([]string, len(sorted))
	copy(level, sorted)

	for len(level) > 1 {
		var next []string
		pairIdx := idx / 2

		if idx%2 == 0 {
			if idx+1 < len(level) {
				proof = append(proof, level[idx+1])
			}
		} else {
			proof = append(proof, level[idx-1])
		}

		for i := 0; i < len(level); i += 2 {
			if i+1 < len(level) {
				next = append(next, hashPair(level[i], level[i+1]))
			} else {
				next = append(next, level[i])
			}
		}

		idx = pairIdx
		level = next
	}

	return proof
}

func BatchHashes(hashes []string, batchSize int) [][]string {
	if len(hashes) == 0 {
		return nil
	}
	if batchSize <= 0 {
		batchSize = 1000
	}
	var batches [][]string
	for i := 0; i < len(hashes); i += batchSize {
		end := i + batchSize
		if end > len(hashes) {
			end = len(hashes)
		}
		batches = append(batches, hashes[i:end])
	}
	return batches
}

func VerifyBatchIntegrity(hashes []string, storedRootHash string) bool {
	if len(hashes) == 0 {
		return storedRootHash == ""
	}
	computed := ComputeRootHashRaw(hashes)
	return computed == storedRootHash
}

func HashContent(input string) string {
	return computeSHA256([]byte(input))
}

func CanonicalHash(fields map[string]any) string {
	keys := make([]string, 0, len(fields))
	for k := range fields {
		keys = append(keys, k)
	}
	sort.Strings(keys)

	var canonical string
	for _, k := range keys {
		v := fields[k]
		str, _ := stringify(v)
		canonical += fmt.Sprintf("%s=%s|", k, str)
	}
	return computeSHA256([]byte(canonical))
}

func stringify(v any) (string, error) {
	switch val := v.(type) {
	case string:
		return val, nil
	case fmt.Stringer:
		return val.String(), nil
	default:
		return fmt.Sprintf("%v", v), nil
	}
}
