import React from "react";
import { useParams } from "react-router-dom";
import ResourcePlanning from "../ResourcePlanning";

/**
 * Resources tab — renders the existing ResourcePlanning page scoped to this project.
 */
export default function ProjectResourcesTab() {
  const { id } = useParams<{ id: string }>();
  return <ResourcePlanning key={id} />;
}
