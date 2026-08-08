/** Projects module command palette registrations (R10) */
export interface PlatformCommand {
  id: string;
  label: string;
  href: string;
  icon?: string;
  keywords: string[];
}

export const commands: PlatformCommand[] = [
  { id: "projects-list",     label: "Projects: All Projects",   href: "/projects/list",      icon: "folder",   keywords: ["projects", "list"] },
  { id: "projects-new",      label: "Projects: New Project",    href: "/projects?new=1",     icon: "plus",     keywords: ["new project", "create project"] },
  { id: "projects-gantt",    label: "Projects: Gantt View",     href: "/projects/gantt-view", icon: "gantt",    keywords: ["gantt", "timeline", "schedule"] },
  { id: "projects-resources",label: "Projects: Resource Board", href: "/projects/resource-board", icon: "users", keywords: ["resources", "allocation", "team"] },
  { id: "projects-budget",   label: "Projects: Budget Overview",href: "/projects/budget",    icon: "dollar",   keywords: ["budget", "costs", "finance"] },
  { id: "projects-timelog",  label: "Projects: Log Time",       href: "/projects/time/log",  icon: "clock",    keywords: ["time log", "hours", "timesheet"] },
  { id: "projects-milestones",label: "Projects: Milestones",    href: "/projects/milestones-overview",icon: "flag",keywords: ["milestones", "deadlines"] },
  { id: "projects-tasks",    label: "Projects: Tasks",          href: "/projects/tasks",     icon: "check",    keywords: ["tasks", "to-do", "work items"] },
  { id: "projects-templates",label: "Projects: New Project",    href: "/projects/new",       icon: "copy",     keywords: ["templates", "project template", "new"] },
  { id: "projects-reports",  label: "Projects: Profitability",  href: "/projects/profitability", icon: "chart", keywords: ["reports", "analytics", "project stats"] },
];
