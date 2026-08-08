import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { format } from "date-fns";
import { CheckCircle2 } from "lucide-react";
import { FormField } from "@shared/components/forms/FormField";
import * as api from "../api";

interface Task {
  id: string;
  title: string;
  projectId: string;
  status: string;
}

interface Project {
  id: string;
  name: string;
}

interface FormState {
  projectId: string;
  taskId: string;
  hours: string;
  loggedAt: string;
  description: string;
}

interface FormErrors {
  projectId?: string;
  taskId?: string;
  hours?: string;
  loggedAt?: string;
}

function validate(form: FormState): FormErrors {
  const errors: FormErrors = {};
  if (!form.projectId) errors.projectId = "Project is required";
  if (!form.taskId) errors.taskId = "Task is required";
  if (!form.loggedAt) errors.loggedAt = "Date is required";
  const h = parseFloat(form.hours);
  if (!form.hours || isNaN(h) || h <= 0) errors.hours = "Hours must be greater than 0";
  return errors;
}

export default function TimeLogEntry() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [searchParams] = useSearchParams();

  const preselectedProjectId = searchParams.get("projectId") ?? "";
  const preselectedTaskId = searchParams.get("taskId") ?? "";

  const [form, setForm] = useState<FormState>({
    projectId: preselectedProjectId,
    taskId: preselectedTaskId,
    hours: "",
    loggedAt: format(new Date(), "yyyy-MM-dd"),
    description: "",
  });
  const [errors, setErrors] = useState<FormErrors>({});
  const [submitted, setSubmitted] = useState(false);

  const { data: projectsData, isLoading: projectsLoading } = useQuery({
    queryKey: ["projects"],
    queryFn: () => api.fetchProjects(),
  });

  const projects: Project[] = Array.isArray(projectsData) ? projectsData : ((projectsData as Record<string, unknown>)?.items as Project[] ?? []);

  const { data: tasksData, isLoading: tasksLoading } = useQuery({
    queryKey: ["project-tasks", form.projectId],
    queryFn: () => api.fetchProjectTasks(form.projectId),
    enabled: !!form.projectId,
  });

  const tasks: Task[] = Array.isArray(tasksData) ? tasksData : [];

  const logTime = useMutation({
    mutationFn: ({ taskId, data }: { taskId: string; data: { hours: number; description?: string; loggedAt?: string } }) =>
      api.createTimeLog(taskId, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["time-logs"] });
      qc.invalidateQueries({ queryKey: ["project-tasks", form.projectId] });
      qc.invalidateQueries({ queryKey: ["project-gantt", form.projectId] });
      toast.success("Time logged successfully");
      setSubmitted(true);
    },
    onError: () => toast.error("Failed to log time"),
  });

  function set(field: keyof FormState) {
    return (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
      const value = e.target.value;
      setForm(prev => {
        const next = { ...prev, [field]: value };
        // Reset task when project changes
        if (field === "projectId") next.taskId = "";
        return next;
      });
      if (errors[field as keyof FormErrors]) {
        setErrors(prev => ({ ...prev, [field]: undefined }));
      }
    };
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const errs = validate(form);
    if (Object.keys(errs).length > 0) {
      setErrors(errs);
      return;
    }
    logTime.mutate({
      taskId: form.taskId,
      data: {
        hours: parseFloat(form.hours),
        loggedAt: form.loggedAt,
        description: form.description || undefined,
      },
    });
  }

  function handleLogAnother() {
    setForm(prev => ({ ...prev, taskId: preselectedTaskId, hours: "", description: "" }));
    setErrors({});
    setSubmitted(false);
  }

  if (submitted) {
    return (
      <div className="op-page" style={{ maxWidth: "40rem" }}>
        <div className="op-section-card" style={{ padding: "var(--op-space-10)", textAlign: "center" }}>
          <div style={{ display: "flex", justifyContent: "center", marginBottom: "var(--op-space-4)" }}>
            <CheckCircle2 size={48} className="text-green-500" aria-hidden="true" />
          </div>
          <h2 style={{ fontSize: "var(--op-text-xl)", fontWeight: 700, marginBottom: "var(--op-space-2)" }}>
            Time logged
          </h2>
          <p style={{ color: "var(--op-secondary)", marginBottom: "var(--op-space-6)" }}>
            {form.hours}h logged on {format(new Date(form.loggedAt), "MMM d, yyyy")}
          </p>
          <div style={{ display: "flex", gap: "var(--op-space-3)", justifyContent: "center" }}>
            <button className="op-btn op-btn--secondary" onClick={handleLogAnother}>Log more time</button>
            <button className="op-btn op-btn--primary" onClick={() => navigate("/projects/time")}>View time tracking</button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="op-page" style={{ maxWidth: "40rem" }}>
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">{t("projects.logTime", "Log Time")}</h1>
          <p className="op-page-subtitle">{t("projects.logTimeSubtitle", "Record hours spent on a task")}</p>
        </div>
      </div>

      <div className="op-section-card">
        <div className="op-section-card__body">
          <form onSubmit={handleSubmit} noValidate style={{ display: "flex", flexDirection: "column", gap: "var(--op-space-5)" }}>

            {/* Project selector */}
            <FormField label={t("projects.project", "Project")} required error={errors.projectId}>
              <select
                className={`op-input${errors.projectId ? " op-input--error" : ""}`}
                value={form.projectId}
                onChange={set("projectId")}
                disabled={projectsLoading}
                required
              >
                <option value="">{projectsLoading ? "Loading projects…" : "Select a project"}</option>
                {projects.map(p => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
            </FormField>

            {/* Task selector */}
            <FormField label={t("projects.task", "Task")} required error={errors.taskId}>
              <select
                className={`op-input${errors.taskId ? " op-input--error" : ""}`}
                value={form.taskId}
                onChange={set("taskId")}
                disabled={!form.projectId || tasksLoading}
                required
              >
                <option value="">
                  {!form.projectId
                    ? "Select a project first"
                    : tasksLoading
                    ? "Loading tasks…"
                    : tasks.length === 0
                    ? "No tasks found"
                    : "Select a task"}
                </option>
                {tasks.map(task => (
                  <option key={task.id} value={task.id}>
                    {task.title}
                    {task.status ? ` (${task.status.replace(/_/g, " ")})` : ""}
                  </option>
                ))}
              </select>
            </FormField>

            {/* Hours + Date row */}
            <div className="grid-2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "var(--op-space-4)" }}>
              <FormField label={t("projects.hours", "Hours")} required error={errors.hours}>
                <input
                  className={`op-input${errors.hours ? " op-input--error" : ""}`}
                  type="number"
                  min="0.25"
                  max="24"
                  step="0.25"
                  value={form.hours}
                  onChange={set("hours")}
                  placeholder="e.g. 2.5"
                  required
                />
              </FormField>

              <FormField label={t("projects.date", "Date")} required error={errors.loggedAt}>
                <input
                  className={`op-input${errors.loggedAt ? " op-input--error" : ""}`}
                  type="date"
                  value={form.loggedAt}
                  onChange={set("loggedAt")}
                  max={format(new Date(), "yyyy-MM-dd")}
                  required
                />
              </FormField>
            </div>

            {/* Description */}
            <FormField label={t("projects.description", "Notes (optional)")}>
              <textarea
                className="op-input"
                rows={3}
                value={form.description}
                onChange={set("description")}
                placeholder="What did you work on?"
              />
            </FormField>

            {/* Actions */}
            <div style={{ display: "flex", gap: "var(--op-space-3)", justifyContent: "flex-end" }}>
              <button
                type="button"
                className="op-btn op-btn--secondary"
                onClick={() => navigate(-1)}
                disabled={logTime.isPending}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="op-btn op-btn--primary"
                disabled={logTime.isPending}
              >
                {logTime.isPending ? "Logging…" : "Log time"}
              </button>
            </div>

          </form>
        </div>
      </div>
    </div>
  );
}
