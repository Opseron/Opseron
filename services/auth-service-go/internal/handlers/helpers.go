package handlers

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"time"

	"github.com/opseron/auth-service/internal/models"
)

// buildClaims is a convenience constructor for JWTClaims.
func buildClaims(sub, tenantID, role, email string, modules []string) models.JWTClaims {
	if modules == nil {
		modules = []string{}
	}
	return models.JWTClaims{
		Sub: sub, TenantID: tenantID, Role: role, Email: email, SelectedModules: modules,
	}
}

// emitNotification fires a POST to the notification service (best-effort, non-blocking).
// Errors are logged but do not affect the caller.
func emitNotification(notifURL, tenantID string, payload interface{}) {
	body, err := json.Marshal(payload)
	if err != nil {
		fmt.Printf("[emitNotification] marshal error: %v\n", err)
		return
	}
	req, err := http.NewRequestWithContext(context.Background(),
		http.MethodPost, notifURL+"/emit", bytes.NewReader(body))
	if err != nil {
		fmt.Printf("[emitNotification] request build error: %v\n", err)
		return
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("x-tenant-id", tenantID)
	client := &http.Client{Timeout: 10 * time.Second}
	resp, err := client.Do(req)
	if err != nil {
		fmt.Printf("[emitNotification] HTTP error calling %s/emit: %v\n", notifURL, err)
		return
	}
	defer resp.Body.Close()
	if resp.StatusCode >= 400 {
		respBody, _ := io.ReadAll(resp.Body)
		fmt.Printf("[emitNotification] notification service returned %d: %s\n", resp.StatusCode, string(respBody))
	}
}
