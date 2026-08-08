import React, { useState, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { format, differenceInDays, addDays, startOfWeek } from "date-fns";
import { useProjects, useGantt, useProject, useUpdateTask } from "../hooks";

interface GanttTask {
  id: string;
  title: string;
  status: string;
  priority: string;
  assigneeId?: string | null;
  startDate?: string | null;
  dueDate?: string | null;
  completedAt?: string | null;
  estimatedHours?: number | null;
  loggedHours?: number;
  dependsOnTaskId?: string | null;
  milestoneId?: string | null;
}

const STATUS_COLOR: Record<string, string> = {
  todo: "var(--op-gray-400)", in_progress: "var(--op-info)", review: "var(--op-warning)", done: "var(--op-success)", blocked: "var(--op-danger)",
};
const PRI_COLOR: Record<string, string> = {
  low: "var(--op-gray-400)", medium: "var(--op-info)", high: "var(--op-warning)", critical: "var(--op-danger)",
};

const DAY_WIDTH = 32; // px per day
const ROW_HEIGHT = 40;
const LABEL_WIDTH = 220;

function getDateRange(tasks: GanttTask[]) {
  const dates = tasks.flatMap(t => [t.startDate, t.dueDate].filter(Boolean).map(d => new Date(d!)));
  if (dates.length === 0) {
    const today = new Date();
    return { start: startOfWeek(today), end: addDays(startOfWeek(today), 28) };
  }
  const min = new Date(Math.min(...dates.map(d => d.getTime())));
  const max = new Date(Math.max(...dates.map(d => d.getTime())));
  return { start: addDays(min, -2), end: addDays(max, 5) };
}

export default function ProjectGantt() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { data: allProjectsData, isLoading: projectsLoading } = useProjects();
  const allProjects: { id: string; name?: string }[] = Array.isArray(allProjectsData)
    ? allProjectsData
    : ((allProjectsData as Record<string, unknown>)?.items as { id: string; name?: string }[] ?? []);
  const [selectedProjectId, setSelectedProjectId] = useState<string>("");

  const projectId = selectedProjectId;
  const { data: projectData } = useProject(projectId);
  const project = projectData as { name?: string } | undefined;
  const { data: ganttData, isLoading: _isLoading } = useGantt(projectId);
  const updateTask = useUpdateTask();
  const [dragging, setDragging] = useState<{ taskId: string; startX: number; origStart: Date | null; origEnd: Date | null } | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  if (projectsLoading) return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "12rem" }}>
      <div className="op-spinner" />
    </div>
  );

  const tasks: GanttTask[] = Array.isArray(ganttData) ? ganttData : [];
  const { start: rangeStart, end: rangeEnd } = getDateRange(tasks);
  const totalDays = differenceInDays(rangeEnd, rangeStart) + 1;

  function dayOffset(date: Date) {
    return differenceInDays(date, rangeStart);
  }

  function handleBarMouseDown(e: React.MouseEvent, task: GanttTask) {
    e.preventDefault();
    setDragging({
      taskId: task.id,
      startX: e.clientX,
      origStart: task.startDate ? new Date(task.startDate) : null,
      origEnd: task.dueDate ? new Date(task.dueDate) : null,
    });
  }

  function handleMouseMove(e: React.MouseEvent) {
    if (!dragging) return;
    const deltaDays = Math.round((e.clientX - dragging.startX) / DAY_WIDTH);
    if (deltaDays === 0) return;
    const task = tasks.find(t => t.id === dragging.taskId);
    if (!task) return;
    const newStart = dragging.origStart ? addDays(dragging.origStart, deltaDays) : null;
    const newEnd = dragging.origEnd ? addDays(dragging.origEnd, deltaDays) : null;
    // Visual-only update during drag — commit on mouseup
    if (containerRef.current) {
      const bar = containerRef.current.querySelector(`[data-task-id="${dragging.taskId}"]`) as HTMLElement | null;
      if (bar && newStart) {
        bar.style.left = `${dayOffset(newStart) * DAY_WIDTH}px`;
      }
    }
    void newEnd; // suppress unused warning
  }

  function handleMouseUp(e: React.MouseEvent) {
    if (!dragging) return;
    const deltaDays = Math.round((e.clientX - dragging.startX) / DAY_WIDTH);
    if (deltaDays !== 0) {
      const newStart = dragging.origStart ? addDays(dragging.origStart, deltaDays) : null;
      const newEnd = dragging.origEnd ? addDays(dragging.origEnd, deltaDays) : null;
      updateTask.mutate({
        taskId: dragging.taskId,
        ...(newStart ? { startDate: newStart.toISOString() } : {}),
        ...(newEnd ? { dueDate: newEnd.toISOString() } : {}),
      });
    }
    setDragging(null);
  }

  // Build dependency arrows (simple SVG lines)
  function renderDependencyArrows() {
    return tasks
      .filter(t => t.dependsOnTaskId)
      .map(t => {
        const dep = tasks.find(d => d.id === t.dependsOnTaskId);
        if (!dep || !dep.dueDate || !t.startDate) return null;
        const fromX = (dayOffset(new Date(dep.dueDate)) + 1) * DAY_WIDTH;
        const fromY = tasks.indexOf(dep) * ROW_HEIGHT + ROW_HEIGHT / 2;
        const toX = dayOffset(new Date(t.startDate)) * DAY_WIDTH;
        const toY = tasks.indexOf(t) * ROW_HEIGHT + ROW_HEIGHT / 2;
        return (
          <line key={`${dep.id}-${t.id}`} x1={fromX} y1={fromY} x2={toX} y2={toY}
            stroke="var(--op-gray-400)" strokeWidth={1.5} strokeDasharray="4 2"
            markerEnd="url(#arrow)" />
        );
      });
  }

  return (
    <div className="op-page">
      {/* Header */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "var(--op-space-4)" }}>
        <div>
          <h1 style={{ fontSize: "var(--op-text-xl)", fontWeight: 700, margin: 0 }}>
            {project ? String(project.name) : "Project"} — Gantt
          </h1>
          <p style={{ fontSize: "var(--op-text-sm)", color: "var(--op-muted)", margin: 0 }}>
            {tasks.length} tasks · drag bars to reschedule
          </p>
        </div>
        <div style={{ display: "flex", gap: "var(--op-space-2)", alignItems: "center" }}>
          <select
            className="op-input"
            style={{ width: "16rem", height: "1.75rem", fontSize: "0.75rem" }}
            value={projectId}
            onChange={e => setSelectedProjectId(e.target.value)}
          >
            <option value="">{t("projects.selectProject", "Select a project…")}</option>
            {allProjects.map(p => (
              <option key={p.id} value={p.id}>{p.name ?? p.id}</option>
            ))}
          </select>
          {projectId && (
            <button className="op-btn op-btn--secondary op-btn--sm" onClick={() => navigate(`/projects/${projectId}`)}>← Back</button>
          )}
        </div>
      </div>

      {!projectId ? (
        <div className="op-section-card" style={{ padding: "var(--op-space-8)", textAlign: "center" }}>
          <p className="text-muted">{t("gantt.selectProject", "Select a project above to view its Gantt chart.")}</p>
        </div>
      ) : tasks.length === 0 ? (
        <div className="op-section-card" style={{ padding: "var(--op-space-8)", textAlign: "center" }}>
          <p className="text-muted">No tasks with dates found. Add start/due dates to tasks to see them on the Gantt chart.</p>
        </div>
      ) : (
        <div className="op-section-card" style={{ overflow: "auto" }}>
          <div style={{ display: "flex", minWidth: LABEL_WIDTH + totalDays * DAY_WIDTH }}>
            {/* Task labels */}
            <div style={{ width: LABEL_WIDTH, flexShrink: 0, borderRight: "1px solid var(--op-border)" }}>
              {/* Header */}
              <div style={{ height: ROW_HEIGHT, display: "flex", alignItems: "center", padding: "0 var(--op-space-3)", borderBottom: "1px solid var(--op-border)", fontWeight: 600, fontSize: "var(--op-text-sm)" }}>
                Task
              </div>
              {tasks.map(task => (
                <div key={task.id} style={{ height: ROW_HEIGHT, display: "flex", alignItems: "center", padding: "0 var(--op-space-3)", borderBottom: "1px solid var(--op-border)", gap: "var(--op-space-2)" }}>
                  <span style={{ width: 8, height: 8, borderRadius: "50%", background: STATUS_COLOR[task.status] ?? "var(--op-gray-400)", flexShrink: 0 }} />
                  <span style={{ fontSize: "var(--op-text-xs)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", flex: 1 }}>{task.title}</span>
                  {task.priority === "critical" && <span style={{ fontSize: "0.6rem", color: PRI_COLOR.critical }}>!</span>}
                </div>
              ))}
            </div>

            {/* Timeline */}
            <div
              ref={containerRef}
              style={{ flex: 1, position: "relative", cursor: dragging ? "grabbing" : "default" }}
              onMouseMove={handleMouseMove}
              onMouseUp={handleMouseUp}
              onMouseLeave={handleMouseUp}
            >
              {/* Day headers */}
              <div style={{ height: ROW_HEIGHT, display: "flex", borderBottom: "1px solid var(--op-border)", position: "sticky", top: 0, background: "var(--op-surface)", zIndex: 1 }}>
                {Array.from({ length: totalDays }).map((_, i) => {
                  const d = addDays(rangeStart, i);
                  const isToday = format(d, "yyyy-MM-dd") === format(new Date(), "yyyy-MM-dd");
                  const isWeekend = d.getDay() === 0 || d.getDay() === 6;
                  return (
                    <div key={i} style={{
                      width: DAY_WIDTH, flexShrink: 0, textAlign: "center",
                      fontSize: "0.6rem", color: isToday ? "var(--op-accent)" : isWeekend ? "var(--op-muted)" : "inherit",
                      fontWeight: isToday ? 700 : 400,
                      borderRight: "1px solid var(--op-border)",
                      display: "flex", alignItems: "center", justifyContent: "center",
                      background: isWeekend ? "var(--op-gray-50)" : "transparent",
                    }}>
                      {i === 0 || d.getDate() === 1 || d.getDay() === 1 ? format(d, "d") : ""}
                    </div>
                  );
                })}
              </div>

              {/* SVG for dependency arrows */}
              <svg style={{ position: "absolute", top: ROW_HEIGHT, left: 0, width: totalDays * DAY_WIDTH, height: tasks.length * ROW_HEIGHT, pointerEvents: "none", zIndex: 2 }}>
                <defs>
                  <marker id="arrow" markerWidth="6" markerHeight="6" refX="3" refY="3" orient="auto">
                    <path d="M0,0 L0,6 L6,3 z" fill="var(--op-gray-400)" />
                  </marker>
                </defs>
                {renderDependencyArrows()}
              </svg>

              {/* Task rows + bars */}
              {tasks.map((task, rowIdx) => {
                const hasStart = !!task.startDate;
                const hasEnd = !!task.dueDate;
                const barStart = hasStart ? dayOffset(new Date(task.startDate!)) : hasEnd ? dayOffset(new Date(task.dueDate!)) - 1 : null;
                const barEnd = hasEnd ? dayOffset(new Date(task.dueDate!)) : hasStart ? dayOffset(new Date(task.startDate!)) + 1 : null;
                const barWidth = barStart !== null && barEnd !== null ? Math.max((barEnd - barStart + 1) * DAY_WIDTH, DAY_WIDTH) : 0;
                const isComplete = task.status === "done";
                const progress = task.estimatedHours && task.loggedHours ? Math.min((task.loggedHours / task.estimatedHours) * 100, 100) : isComplete ? 100 : 0;

                return (
                  <div key={task.id} style={{ height: ROW_HEIGHT, position: "relative", borderBottom: "1px solid var(--op-border)" }}>
                    {/* Weekend shading */}
                    {Array.from({ length: totalDays }).map((_, i) => {
                      const d = addDays(rangeStart, i);
                      const isWeekend = d.getDay() === 0 || d.getDay() === 6;
                      return isWeekend ? (
                        <div key={i} style={{ position: "absolute", left: i * DAY_WIDTH, top: 0, width: DAY_WIDTH, height: "100%", background: "var(--op-gray-50)", pointerEvents: "none" }} />
                      ) : null;
                    })}

                    {/* Today line */}
                    {(() => {
                      const todayOffset = dayOffset(new Date());
                      return todayOffset >= 0 && todayOffset < totalDays ? (
                        <div style={{ position: "absolute", left: todayOffset * DAY_WIDTH + DAY_WIDTH / 2, top: 0, width: 1, height: "100%", background: "var(--op-accent)", opacity: 0.4, pointerEvents: "none" }} />
                      ) : null;
                    })()}

                    {/* Task bar */}
                    {barStart !== null && barWidth > 0 && (
                      <div
                        data-task-id={task.id}
                        onMouseDown={e => handleBarMouseDown(e, task)}
                        style={{
                          position: "absolute",
                          left: barStart * DAY_WIDTH,
                          top: "50%",
                          transform: "translateY(-50%)",
                          width: barWidth,
                          height: 22,
                          borderRadius: 4,
                          background: isComplete ? "var(--op-success)" : STATUS_COLOR[task.status] ?? "var(--op-info)",
                          opacity: 0.85,
                          cursor: "grab",
                          overflow: "hidden",
                          zIndex: 3,
                          boxShadow: "0 1px 3px rgba(0,0,0,0.2)",
                        }}
                        title={`${task.title} (${task.status})`}
                      >
                        {/* Progress fill */}
                        {progress > 0 && (
                          <div style={{ position: "absolute", left: 0, top: 0, height: "100%", width: `${progress}%`, background: "rgba(255,255,255,0.3)", borderRadius: 4 }} />
                        )}
                        <span style={{ position: "relative", fontSize: "0.6rem", color: "#fff", padding: "0 4px", lineHeight: "22px", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", display: "block" }}>
                          {task.title}
                        </span>
                      </div>
                    )}
                    {rowIdx === 0 && void rowIdx}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
