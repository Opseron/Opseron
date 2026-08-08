import { useState, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { useProjects, useProjectTasks, useUpdateTask } from "../hooks";

const PRIORITY_DOT: Record<string, string> = {
  low: "var(--op-gray-400)", medium: "var(--op-info)", high: "var(--op-warning)", critical: "var(--op-danger)",
};

type Task = Record<string, unknown>;

interface TaskCardProps {
  task: Task;
  onDragStart: (e: React.DragEvent, taskId: string) => void;
  onClick: () => void;
}

function TaskCard({ task, onDragStart, onClick }: TaskCardProps) {
  const { t } = useTranslation();
  return (
    <div
      draggable
      onDragStart={e => onDragStart(e, String(task.id))}
      onClick={onClick}
      style={{
        background: "#fff",
        border: "1px solid var(--op-gray-200)",
        borderRadius: "var(--op-radius-xl)",
        padding: "var(--op-space-3)",
        cursor: "grab",
        marginBottom: "var(--op-space-2)",
        boxShadow: "var(--op-shadow-xs)",
        transition: "box-shadow 0.15s, opacity 0.15s",
        userSelect: "none",
      }}
      onMouseEnter={e => { (e.currentTarget as HTMLElement).style.boxShadow = "var(--op-shadow-sm)"; }}
      onMouseLeave={e => { (e.currentTarget as HTMLElement).style.boxShadow = "var(--op-shadow-xs)"; }}
    >
      <div style={{ display: "flex", alignItems: "flex-start", gap: "var(--op-space-2)", marginBottom: "var(--op-space-1)" }}>
        <span style={{
          width: 8, height: 8, borderRadius: "50%", flexShrink: 0, marginTop: 5,
          background: PRIORITY_DOT[String(task.priority ?? "medium")] ?? "var(--op-gray-400)",
        }} />
        <span style={{ fontSize: "var(--op-text-sm)", fontWeight: 500, lineHeight: 1.4, flex: 1 }}>
          {String(task.title ?? "—")}
        </span>
      </div>
      {!!task.dueDate && (
        <div style={{ fontSize: "0.7rem", color: "var(--op-muted)", marginLeft: 16 }}>
          {t("common.due", "Due")} {new Date(String(task.dueDate)).toLocaleDateString()}
        </div>
      )}
      {!!task.estimatedHours && (
        <div style={{ fontSize: "0.7rem", color: "var(--op-muted)", marginLeft: 16 }}>
          {String(task.estimatedHours)}{t("common.estimated", "h estimated")}
        </div>
      )}
    </div>
  );
}

interface KanbanColumnProps {
  colKey: string;
  label: string;
  color: string;
  tasks: Task[];
  onDragStart: (e: React.DragEvent, taskId: string) => void;
  onDrop: (e: React.DragEvent, targetStatus: string) => void;
  onTaskClick: (taskId: string) => void;
}

function KanbanColumn({ colKey, label, color, tasks, onDragStart, onDrop, onTaskClick }: KanbanColumnProps) {
  const { t } = useTranslation();
  const [isDragOver, setIsDragOver] = useState(false);

  return (
    <div style={{ minWidth: 230, flex: "0 0 230px" }}>
      {/* Column header */}
      <div style={{
        display: "flex", alignItems: "center", gap: "var(--op-space-2)",
        marginBottom: "var(--op-space-2)", padding: "var(--op-space-2) var(--op-space-1)",
      }}>
        <span style={{ width: 10, height: 10, borderRadius: "50%", background: color, flexShrink: 0 }} />
        <span style={{ fontWeight: 600, fontSize: "var(--op-text-sm)" }}>{label}</span>
        <span style={{
          marginLeft: "auto", background: "var(--op-gray-100)",
          borderRadius: "var(--op-radius-full)", padding: "1px 8px",
          fontSize: "0.7rem", fontWeight: 600, color: "var(--op-muted)",
        }}>{tasks.length}</span>
      </div>

      {/* Drop zone */}
      <div
        onDragOver={e => { e.preventDefault(); setIsDragOver(true); }}
        onDragLeave={() => setIsDragOver(false)}
        onDrop={e => { setIsDragOver(false); onDrop(e, colKey); }}
        style={{
          background: isDragOver ? "var(--op-accent-lt)" : "var(--op-gray-50)",
          border: isDragOver ? "2px dashed var(--op-accent)" : "2px dashed transparent",
          borderRadius: "var(--op-radius-xl)",
          padding: "var(--op-space-2)",
          minHeight: 140,
          transition: "background 0.15s, border-color 0.15s",
        }}
      >
        {tasks.map(task => (
          <TaskCard
            key={String(task.id)}
            task={task}
            onDragStart={onDragStart}
            onClick={() => onTaskClick(String(task.id))}
          />
        ))}
        {tasks.length === 0 && (
          <div style={{
            textAlign: "center", color: "var(--op-muted)",
            fontSize: "0.75rem", padding: "var(--op-space-6) 0",
            pointerEvents: "none",
          }}>
            {t("kanban.dropHere", "Drop here")}
          </div>
        )}
      </div>
    </div>
  );
}

function ProjectKanban({ projectId }: { projectId: string }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { data: tasksData, isLoading } = useProjectTasks(projectId);
  const updateTask = useUpdateTask();
  const dragTaskId = useRef<string | null>(null);

  // Local optimistic state
  const [localStatuses, setLocalStatuses] = useState<Record<string, string>>({});

  const rawTasks: Task[] = Array.isArray(tasksData) ? tasksData : [];
  // Apply local optimistic overrides
  const tasks: Task[] = rawTasks.map(t => ({
    ...t,
    status: localStatuses[String(t.id)] ?? String(t.status ?? "todo"),
  }));

  function handleDragStart(e: React.DragEvent, taskId: string) {
    dragTaskId.current = taskId;
    e.dataTransfer.effectAllowed = "move";
    // Dim the dragged card
    (e.currentTarget as HTMLElement).style.opacity = "0.5";
  }

  function handleDrop(e: React.DragEvent, targetStatus: string) {
    e.preventDefault();
    const taskId = dragTaskId.current;
    if (!taskId) return;

    const task = tasks.find(t => String(t.id) === taskId);
    if (!task || String(task.status) === targetStatus) return;

    // Optimistic update
    setLocalStatuses(prev => ({ ...prev, [taskId]: targetStatus }));

    // Persist
    updateTask.mutate(
      { taskId, status: targetStatus },
      {
        onError: () => {
          // Revert on error
          setLocalStatuses(prev => {
            const next = { ...prev };
            delete next[taskId];
            return next;
          });
        },
      }
    );
    dragTaskId.current = null;
  }

  if (isLoading) return <div className="op-spinner" style={{ margin: "2rem auto" }} />;

  if (tasks.length === 0) {
    return (
      <div style={{ textAlign: "center", padding: "var(--op-space-12)", color: "var(--op-muted)" }}>
        {t("kanban.noTasks", "No tasks yet")}. <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => navigate(`/projects/${projectId}`)}>{t("kanban.openProject", "Open project")} →</button>
      </div>
    );
  }

  const columns = [
    { key: "todo",        label: t("kanban.todo", "To Do"),       color: "var(--op-gray-400)" },
    { key: "in_progress", label: t("kanban.inProgress", "In Progress"),  color: "var(--op-info)" },
    { key: "review",      label: t("kanban.inReview", "In Review"),    color: "var(--op-warning)" },
    { key: "done",        label: t("kanban.done", "Done"),         color: "var(--op-success)" },
    { key: "blocked",     label: t("kanban.blocked", "Blocked"),      color: "var(--op-danger)" },
  ];

  return (
    <div style={{ display: "flex", gap: "var(--op-space-3)", overflowX: "auto", paddingBottom: "var(--op-space-4)" }}>
      {columns.map(col => (
        <KanbanColumn
          key={col.key}
          colKey={col.key}
          label={col.label}
          color={col.color}
          tasks={tasks.filter(t => t.status === col.key)}
          onDragStart={handleDragStart}
          onDrop={handleDrop}
          onTaskClick={_taskId => navigate(`/projects/${projectId}`)}
        />
      ))}
    </div>
  );
}

export default function KanbanBoard() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { data, isLoading } = useProjects({ status: "active" });
  const projects: Task[] = Array.isArray(data) ? data : ((data as Record<string, unknown>)?.items as Task[] ?? (data as Record<string, unknown>)?.projects as Task[] ?? []);
  const [selectedProject, setSelectedProject] = useState<string>("");

  const activeProject = selectedProject || String(projects[0]?.id ?? "");

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">{t("kanban.board", "Kanban Board")}</h1>
          <p className="op-page-subtitle">{t("kanban.subtitle", "Drag tasks between columns to update their status")}</p>
        </div>
        <div className="op-header-actions">
          <button className="op-btn op-btn--secondary op-btn--sm" onClick={() => navigate("/projects")}>{t("projects.list", "All Projects")}</button>
          {activeProject && (
            <button className="op-btn op-btn--primary op-btn--sm" onClick={() => navigate(`/projects/${activeProject}`)}>
              {t("kanban.openProject", "Open Project")}
            </button>
          )}
        </div>
      </div>

      {isLoading ? (
        <div className="op-spinner" style={{ margin: "4rem auto" }} />
      ) : projects.length === 0 ? (
        <div className="op-section-card">
          <div style={{ padding: "var(--op-space-16)", textAlign: "center" }}>
            <h3 className="op-empty-state__title">{t("kanban.noActiveProjects", "No active projects")}</h3>
            <p className="op-empty-state__description">{t("kanban.noActiveProjectsDesc", "Create a project to see tasks here.")}</p>
            <button className="op-btn op-btn--primary" onClick={() => navigate("/projects/new")}>{t("projects.newProject", "New Project")}</button>
          </div>
        </div>
      ) : (
        <>
          {/* Project selector */}
          <div style={{ marginBottom: "var(--op-space-4)", display: "flex", alignItems: "center", gap: "var(--op-space-3)", flexWrap: "wrap" }}>
            <label style={{ fontSize: "var(--op-text-sm)", fontWeight: 600, color: "var(--op-secondary)", whiteSpace: "nowrap" }}>
              {t("projects.project", "Project")}:
            </label>
            <select
              className="op-input"
              style={{ width: "22rem" }}
              value={activeProject}
              onChange={e => setSelectedProject(e.target.value)}
            >
              {projects.map(p => (
                <option key={String(p.id)} value={String(p.id)}>
                  {String(p.name ?? p.id)}
                </option>
              ))}
            </select>
          </div>

          {activeProject && <ProjectKanban projectId={activeProject} />}
        </>
      )}
    </div>
  );
}
