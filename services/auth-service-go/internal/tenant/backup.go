package tenant

import (
	"context"
	"io"

	"github.com/jackc/pgx/v5/pgxpool"
)

type BackupService struct {
	provisioner *Provisioner
}

func NewBackupService(db *pgxpool.Pool) *BackupService {
	return &BackupService{provisioner: NewProvisioner(db)}
}

func (s *BackupService) BackupTenant(ctx context.Context, tenantID string, output io.Writer) error {
	return s.provisioner.BackupTenant(ctx, tenantID, output)
}

func (s *BackupService) RestoreTenant(ctx context.Context, tenantID string, input io.Reader) error {
	return s.provisioner.RestoreTenant(ctx, tenantID, input)
}
