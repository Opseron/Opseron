import {
  integrationConnectorTypeEnum, integrationPipelineStatusEnum,
  integrationTriggerTypeEnum, integrationConnectorsTable,
  integrationPipelineRunsTable, integrationPipelineDefinitionsTable,
  integrationPipelineErrorsTable, integrationDeliveryLogsTable,
  kafkaProcessedEventsTable,
} from "@workspace/db/schema";

export {
  integrationConnectorTypeEnum, integrationPipelineStatusEnum,
  integrationTriggerTypeEnum, integrationConnectorsTable,
  integrationPipelineRunsTable, integrationPipelineDefinitionsTable,
  integrationPipelineErrorsTable, integrationDeliveryLogsTable,
  kafkaProcessedEventsTable,
};

export type PipelineNodeType =
  | "source_rest_api"
  | "source_csv_upload"
  | "source_platform_entity"
  | "transform_field_mapping"
  | "transform_filter"
  | "transform_aggregate"
  | "transform_formula"
  | "transform_deduplication"
  | "destination_platform_entity"
  | "destination_rest_api"
  | "destination_csv_export";

export interface PipelineNode {
  id: string;
  type: PipelineNodeType;
  position: { x: number; y: number };
  data: Record<string, unknown>;
}

export interface PipelineEdge {
  id: string;
  source: string;
  target: string;
  sourceHandle?: string;
  targetHandle?: string;
}
