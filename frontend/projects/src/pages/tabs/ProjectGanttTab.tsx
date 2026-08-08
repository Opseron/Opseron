import React from "react";
import { useParams } from "react-router-dom";
import ProjectGantt from "../ProjectGantt";

/**
 * Gantt tab — renders the existing ProjectGantt page scoped to this project.
 */
export default function ProjectGanttTab() {
  const { id } = useParams<{ id: string }>();
  // ProjectGantt reads :id from params automatically
  return <ProjectGantt key={id} />;
}
