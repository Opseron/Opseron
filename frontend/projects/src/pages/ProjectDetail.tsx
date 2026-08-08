import React from "react";
import { useTranslation } from "react-i18next";
import { useParams, useNavigate, Outlet } from "react-router-dom";
import { isUuid } from "@shared/lib/isUuid";
import { useProject } from "../hooks";
import { RecordDetailShell } from "@shared/components/RecordDetailShell";
import { QueryStaleBanner } from "@shared/components/QueryStaleBanner";
import { useCollabStream } from "@shared/hooks/useCollabStream";
import { ConflictResolutionModal } from "@shared/components/ConflictResolutionModal";
import { useOptimisticSave } from "@shared/hooks/useOptimisticSave";
import { customFetch } from "@workspace/api-client-react";

const PROJ_STATUS_COLOR: Record<string, "blue" | "green" | "yellow" | "gray" | "red"> = {
  planning:  "blue",
  active:    "green",
  on_hold:   "yellow",
  completed: "gray",
  cancelled: "red",
};

export default function ProjectDetail() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const idSafe = id ?? "";
  const idOk = !!id && isUuid(id);

  const { data: projectRaw, isLoading, dataUpdatedAt, refetch, isFetching } = useProject(idSafe);
  const project = projectRaw as Record<string, unknown> | undefined;

  useCollabStream("project", idSafe, {
    enabled: idOk,
    onEvent: (e) => { if (e.type === "update") void refetch(); },
  });

  const {
    save: _saveProject,
    conflict: projectConflict,
    resolveConflict: resolveProjectConflict,
    dismissConflict: dismissProjectConflict,
  } = useOptimisticSave<Record<string, unknown>, Record<string, unknown>>({
    mutationFn: (variables) =>
      customFetch<Record<string, unknown>>(`/api/projects/${idSafe}`, { method: "PATCH", body: JSON.stringify(variables) }),
    onSuccess: () => void refetch(),
  });

  if (!idOk) {
    return (
      <div className="op-alert op-alert--warning" style={{ margin: "1rem" }}>
        {t("common.invalidLink", "This link is not valid.")}{" "}
        <button type="button" className="op-btn op-btn--secondary op-btn--sm" onClick={() => navigate("/projects")}>
          {t("actions.backToList", "Back to list")}
        </button>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "12rem" }}>
        <div className="op-spinner" />
      </div>
    );
  }

  if (!project) return <div className="op-alert op-alert--danger">{t("projects.notFound", "Project not found")}</div>;

  const base = `/projects/list/${id}`;
  const statusColor = PROJ_STATUS_COLOR[String(project.status ?? "planning")] ?? "gray";

  const tabs = [
    { id: "overview",    label: t("common.overview", "Overview"),        href: `${base}/overview` },
    { id: "tasks",       label: t("projects.tasks", "Tasks"),            href: `${base}/tasks` },
    { id: "gantt",       label: t("projects.gantt", "Gantt"),            href: `${base}/gantt` },
    { id: "budget",      label: t("projects.budget", "Budget"),          href: `${base}/budget` },
    { id: "resources",   label: t("projects.resources", "Resources"),    href: `${base}/resources` },
    { id: "milestones",  label: t("projects.milestones", "Milestones"),  href: `${base}/milestones` },
    { id: "time",        label: t("projects.time", "Time"),              href: `${base}/time` },
    { id: "files",       label: t("common.files", "Files"),              href: `${base}/files` },
    { id: "activity",    label: t("common.activity", "Activity"),        href: `${base}/activity` },
  ];

  return (
    <>
      <QueryStaleBanner dataUpdatedAt={dataUpdatedAt} onRefresh={() => void refetch()} isFetching={isFetching} />

      {projectConflict && (
        <ConflictResolutionModal
          isOpen={true}
          serverVersion={projectConflict.serverVersion}
          clientVersion={projectConflict.clientVersion}
          onResolve={(resolved) => void resolveProjectConflict(resolved)}
          onClose={dismissProjectConflict}
        />
      )}

      <RecordDetailShell
        breadcrumbs={[
          { label: t("nav.projects", "Projects"), href: "/projects" },
          { label: t("projects.list", "Projects"), href: "/projects/list" },
          { label: String(project.name ?? id), href: base },
        ]}
        title={String(project.name ?? "—")}
        subtitle={project.customerName ? String(project.customerName) : undefined}
        status={{ label: String(project.status ?? "planning").replace(/_/g, " "), color: statusColor }}
        actions={[
          { label: t("projects.addTask", "+ Task"), onClick: () => navigate(`${base}/tasks`), variant: "secondary" },
          { label: t("projects.addMilestone", "+ Milestone"), onClick: () => navigate(`${base}/milestones`), variant: "secondary" },
        ]}
        tabs={tabs}
      >
        <Outlet />
      </RecordDetailShell>
    </>
  );
}
