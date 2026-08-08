import React, { useState, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { customFetch } from '@workspace/api-client-react';
import { Plus, Search, Save, X, Edit, Trash2, Eye, Copy, Loader2 } from 'lucide-react';

interface Workflow {
  id: string;
  name: string;
  description?: string;
  entityType: string;
  triggerConditions: unknown[];
  steps: unknown[];
  isActive: boolean;
  escalationTimeoutHours: number;
  createdAt: string;
  updatedAt: string;
}

const STATUS_LABELS: Record<string, string> = {
  active: 'Active',
  inactive: 'Inactive',
};

const STATUS_STYLES: Record<string, string> = {
  active: 'op-badge--success',
  inactive: 'op-badge--neutral',
};

const ENTITY_TYPES = ['Lead', 'Opportunity', 'Account', 'Contact', 'Task'];

const columns = [
  { key: 'name', header: 'Workflow Name', width: 240 },
  { key: 'entityType', header: 'Entity Type', width: 130 },
  { key: 'isActive', header: 'Status', width: 100 },
  { key: 'escalationTimeoutHours', header: 'Escalation (hrs)', width: 140 },
  { key: 'createdAt', header: 'Created', width: 140 },
];

const ApprovalWorkflows: React.FC = () => {
  useTranslation();
  const qc = useQueryClient();
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editingWorkflow, setEditingWorkflow] = useState<Workflow | null>(null);
  const [viewingWorkflow, setViewingWorkflow] = useState<Workflow | null>(null);

  const { data: workflows = [], isLoading } = useQuery<Workflow[]>({
    queryKey: ['config-approval-workflows'],
    queryFn: () => customFetch<Workflow[]>('/api/config/approval-workflows'),
  });

  const createMutation = useMutation({
    mutationFn: (data: Partial<Workflow>) =>
      customFetch<Workflow>('/api/config/approval-workflows', {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['config-approval-workflows'] });
      setShowCreateModal(false);
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, ...data }: Partial<Workflow> & { id: string }) =>
      customFetch<Workflow>(`/api/config/approval-workflows/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['config-approval-workflows'] });
      setEditingWorkflow(null);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) =>
      customFetch(`/api/config/approval-workflows/${id}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['config-approval-workflows'] }),
  });

  const filteredWorkflows = useMemo(() => {
    return workflows.filter((w) => {
      const matchesSearch = w.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        w.entityType.toLowerCase().includes(searchQuery.toLowerCase());
      const status = w.isActive ? 'active' : 'inactive';
      const matchesStatus = statusFilter === 'all' || status === statusFilter;
      return matchesSearch && matchesStatus;
    });
  }, [workflows, searchQuery, statusFilter]);

  const handleCreate = (data: { name: string; entityType: string; description?: string }) => {
    createMutation.mutate({
      name: data.name,
      entityType: data.entityType,
      description: data.description,
      triggerConditions: [],
      steps: [],
      isActive: true,
      escalationTimeoutHours: 24,
    });
  };

  const handleUpdate = (data: { name: string; entityType: string; description?: string; isActive: boolean }) => {
    if (!editingWorkflow) return;
    updateMutation.mutate({ id: editingWorkflow.id, ...data });
  };

  const handleDeleteById = (id: string) => {
    if (!window.confirm('Are you sure you want to delete this workflow?')) return;
    deleteMutation.mutate(id);
  };

  const handleDuplicate = (workflow: Workflow) => {
    createMutation.mutate({
      name: `${workflow.name} (Copy)`,
      entityType: workflow.entityType,
      description: workflow.description,
    });
  };

  const handleRowClick = (workflow: Workflow) => {
    setViewingWorkflow(workflow);
  };

  const handleEdit = (e: React.MouseEvent, workflow: Workflow) => {
    e.stopPropagation();
    setEditingWorkflow(workflow);
  };

  const handleDeleteClick = (e: React.MouseEvent, workflow: Workflow) => {
    e.stopPropagation();
    handleDeleteById(workflow.id);
  };

  const handleDuplicateClick = (e: React.MouseEvent, workflow: Workflow) => {
    e.stopPropagation();
    handleDuplicate(workflow);
  };

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div className="op-page-header-content">
          <h1 className="op-page-title">Approval Workflows</h1>
          <p className="op-page-subtitle">Manage automated approval workflows</p>
        </div>
        <button className="op-btn op-btn--primary" onClick={() => setShowCreateModal(true)}>
          <Plus className="w-4 h-4 mr-2" />
          Create Workflow
        </button>
      </div>

      <div className="op-filter-bar op-filter-bar--compact">
        <div className="op-filter-bar-search">
          <Search className="op-filter-bar-search-icon" />
          <input
            type="text"
            className="op-filter-bar-input"
            placeholder="Search workflows..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>
        <div className="op-filter-bar-filters">
          <select
            className="op-filter-bar-select"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="all">All Statuses</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
        </div>
      </div>

      <div className="op-section-card">
        {isLoading ? (
          <div className="op-empty-state"><Loader2 className="w-6 h-6 animate-spin" /></div>
        ) : (
          <table className="op-data-table" style={{ width: '100%' }}>
            <thead>
              <tr>
                {columns.map((col) => (
                  <th key={col.key} style={{ width: col.width }}>{col.header}</th>
                ))}
                <th style={{ width: '120px' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredWorkflows.length === 0 ? (
                <tr>
                  <td colSpan={columns.length + 1} className="op-text-muted" style={{ textAlign: 'center', padding: 'var(--op-space-8)' }}>
                    No workflows found
                  </td>
                </tr>
              ) : (
                filteredWorkflows.map((workflow) => {
                  const status = workflow.isActive ? 'active' : 'inactive';
                  return (
                    <tr key={workflow.id} onClick={() => handleRowClick(workflow)} style={{ cursor: 'pointer' }}>
                      <td style={{ fontWeight: 500 }}>{workflow.name}</td>
                      <td>{workflow.entityType}</td>
                      <td>
                        <span className={`op-badge ${STATUS_STYLES[status] || 'op-badge--neutral'}`}>
                          {STATUS_LABELS[status] || status}
                        </span>
                      </td>
                      <td>{workflow.escalationTimeoutHours}</td>
                      <td>{new Date(workflow.createdAt).toLocaleDateString()}</td>
                      <td style={{ textAlign: 'right' }}>
                        <button className="op-btn op-btn--ghost op-btn--sm op-btn--icon" onClick={(e) => handleEdit(e, workflow)} title="View">
                          <Eye className="w-4 h-4" />
                        </button>
                        <button className="op-btn op-btn--ghost op-btn--sm op-btn--icon" onClick={(e) => handleEdit(e, workflow)} title="Edit">
                          <Edit className="w-4 h-4" />
                        </button>
                        <button className="op-btn op-btn--ghost op-btn--sm op-btn--icon" onClick={(e) => handleDuplicateClick(e, workflow)} title="Duplicate">
                          <Copy className="w-4 h-4" />
                        </button>
                        <button className="op-btn op-btn--ghost op-btn--sm op-btn--icon op-btn--destructive" onClick={(e) => handleDeleteClick(e, workflow)} title="Delete">
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        )}
      </div>

      {showCreateModal && (
        <WorkflowModal
          title="Create Workflow"
          onClose={() => setShowCreateModal(false)}
          onSubmit={handleCreate}
          isLoading={createMutation.isPending}
        />
      )}

      {editingWorkflow && (
        <WorkflowModal
          title="Edit Workflow"
          initialData={editingWorkflow}
          onClose={() => setEditingWorkflow(null)}
          onSubmit={(data) => handleUpdate(data as { name: string; entityType: string; description?: string; isActive: boolean })}
          isLoading={updateMutation.isPending}
        />
      )}

      {viewingWorkflow && (
        <WorkflowDetailModal
          workflow={viewingWorkflow}
          onClose={() => setViewingWorkflow(null)}
          onEdit={() => {
            setEditingWorkflow(viewingWorkflow);
            setViewingWorkflow(null);
          }}
          onDuplicate={(e: React.MouseEvent<HTMLButtonElement>) => handleDuplicateClick(e, viewingWorkflow)}
          onDelete={(e: React.MouseEvent<HTMLButtonElement>) => handleDeleteClick(e, viewingWorkflow)}
        />
      )}
    </div>
  );
};

interface WorkflowModalProps {
  title: string;
  initialData?: Workflow;
  onClose: () => void;
  onSubmit: (data: { name: string; entityType: string; description?: string; isActive?: boolean }) => void;
  isLoading: boolean;
}

const WorkflowModal: React.FC<WorkflowModalProps> = ({ title, initialData, onClose, onSubmit, isLoading }) => {
  useTranslation();
  const [formData, setFormData] = useState({
    name: initialData?.name || '',
    entityType: initialData?.entityType || '',
    description: initialData?.description || '',
    isActive: initialData?.isActive ?? true,
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSubmit(formData);
  };

  return (
    <div className="op-modal-overlay" onClick={onClose}>
      <div className="op-modal op-modal--lg" onClick={(e) => e.stopPropagation()}>
        <div className="op-modal-header">
          <h2 className="op-modal-title">{title}</h2>
          <button className="op-modal-close" onClick={onClose}>
            <X className="w-5 h-5" />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="op-modal-body">
          <div className="op-form-grid op-form-grid--2">
            <div className="op-form-field">
              <label className="op-form-label">Workflow Name *</label>
              <input
                type="text"
                className="op-input"
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                required
                placeholder="Enter workflow name"
              />
            </div>
            <div className="op-form-field">
              <label className="op-form-label">Entity Type *</label>
              <select
                className="op-input"
                value={formData.entityType}
                onChange={(e) => setFormData({ ...formData, entityType: e.target.value })}
                required
              >
                <option value="">Select entity type</option>
                {ENTITY_TYPES.map((et) => (
                  <option key={et} value={et}>{et}</option>
                ))}
              </select>
            </div>
            <div className="op-form-field" style={{ gridColumn: 'span 2' }}>
              <label className="op-form-label">Description</label>
              <input
                type="text"
                className="op-input"
                value={formData.description}
                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                placeholder="Optional description"
              />
            </div>
            <div className="op-form-field op-form-field--checkbox">
              <input type="checkbox" id="isActive" checked={formData.isActive} onChange={(e) => setFormData({ ...formData, isActive: e.target.checked })} />
              <label htmlFor="isActive" className="op-form-label" style={{ margin: 0 }}>Active</label>
            </div>
          </div>
          <div className="op-modal-footer">
            <button type="button" className="op-btn op-btn--ghost" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="op-btn op-btn--primary" disabled={isLoading}>
              {isLoading ? (
                <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Saving...</>
              ) : (
                <><Save className="w-4 h-4 mr-2" /> Save</>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

interface WorkflowDetailModalProps {
  workflow: Workflow;
  onClose: () => void;
  onEdit: () => void;
  onDuplicate: (e: React.MouseEvent<HTMLButtonElement>) => void;
  onDelete: (e: React.MouseEvent<HTMLButtonElement>) => void;
}

const WorkflowDetailModal: React.FC<WorkflowDetailModalProps> = ({
  workflow,
  onClose,
  onEdit,
  onDuplicate,
  onDelete,
}) => {
  useTranslation();
  const status = workflow.isActive ? 'active' : 'inactive';

  return (
    <div className="op-modal-overlay" onClick={onClose}>
      <div className="op-modal op-modal--xl" onClick={(e) => e.stopPropagation()}>
        <div className="op-modal-header">
          <div>
            <h2 className="op-modal-title">{workflow.name}</h2>
            <span className={`op-badge ${STATUS_STYLES[status] || 'op-badge--neutral'}`}>
              {STATUS_LABELS[status] || status}
            </span>
          </div>
          <button className="op-modal-close" onClick={onClose}>
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="op-modal-body">
          <div className="op-detail-grid">
            {workflow.description && (
              <div className="op-detail-field" style={{ gridColumn: 'span 2' }}>
                <span className="op-op-detail-grid__label">Description</span>
                <span className="op-op-detail-grid__value">{workflow.description}</span>
              </div>
            )}
            <div className="op-detail-field">
              <span className="op-op-detail-grid__label">Entity Type</span>
              <span className="op-op-detail-grid__value">{workflow.entityType}</span>
            </div>
            <div className="op-detail-field">
              <span className="op-op-detail-grid__label">Status</span>
              <span className="op-op-detail-grid__value">
                <span className={`op-badge ${STATUS_STYLES[status] || 'op-badge--neutral'}`}>
                  {STATUS_LABELS[status] || status}
                </span>
              </span>
            </div>
            <div className="op-detail-field">
              <span className="op-op-detail-grid__label">Escalation Timeout</span>
              <span className="op-op-detail-grid__value">{workflow.escalationTimeoutHours} hours</span>
            </div>
            <div className="op-detail-field">
              <span className="op-op-detail-grid__label">Created</span>
              <span className="op-op-detail-grid__value">{new Date(workflow.createdAt).toLocaleString()}</span>
            </div>
            <div className="op-detail-field">
              <span className="op-op-detail-grid__label">Last Updated</span>
              <span className="op-op-detail-grid__value">{new Date(workflow.updatedAt).toLocaleString()}</span>
            </div>
          </div>
        </div>
        <div className="op-modal-footer">
          <button className="op-btn op-btn--ghost" onClick={onDuplicate}>
            <Copy className="w-4 h-4 mr-2" /> Duplicate
          </button>
          <button className="op-btn op-btn--destructive" onClick={onDelete}>
            <Trash2 className="w-4 h-4 mr-2" /> Delete
          </button>
          <button className="op-btn op-btn--primary" onClick={onEdit}>
            <Edit className="w-4 h-4 mr-2" /> Edit Workflow
          </button>
        </div>
      </div>
    </div>
  );
};

export default ApprovalWorkflows;