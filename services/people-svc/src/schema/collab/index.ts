import { z } from "zod";

import {
  commentsTable, mentionsTable, activityLogsTable,
  collabCommentThreadsTable, collabCommentsTable,
  collabMentionsTable, collabPresenceSessionsTable,
  collabActivityFeedEventsTable, businessGraphEdgesTable,
  commentableTypeEnum, activityTypeEnum,
} from "@workspace/db/schema";

export {
  commentsTable, mentionsTable, activityLogsTable,
  collabCommentThreadsTable, collabCommentsTable,
  collabMentionsTable, collabPresenceSessionsTable,
  collabActivityFeedEventsTable, businessGraphEdgesTable,
  commentableTypeEnum, activityTypeEnum,
};

// Id fields come from the trusted gateway headers (x-tenant-id / x-user-id) or
// from internal id generation — not from client input. zod v4's strict uuid()
// rejects version-0 UUIDs (the seeded demo tenant/admin use 00000000-0000-0000-0000-000000000001),
// so id columns are validated as opaque non-empty strings instead.
const laxId = () => z.string().min(1);
const laxIdNullish = () => z.string().min(1).nullish();

export const insertCommentSchema = z.object({
  tenantId: laxId(),
  authorId: laxId(),
  resourceType: z.enum(commentableTypeEnum.enumValues),
  resourceId: laxId(),
  content: z.string().min(1),
  parentCommentId: laxIdNullish(),
});

export const insertActivitySchema = z.object({
  tenantId: laxId(),
  userId: laxId(),
  resourceType: z.enum(commentableTypeEnum.enumValues),
  resourceId: laxId(),
  activityType: z.enum(activityTypeEnum.enumValues),
  description: z.string().min(1),
  metadata: z.string().nullish(),
});

export const updateCommentSchema = z.object({ content: z.string().min(1) });

export type { Comment, ActivityLog } from "@workspace/db/schema";

export const insertThreadCommentSchema = z.object({
  tenantId: laxId(),
  threadId: laxId(),
  authorId: laxId(),
  content: z.string().min(1),
  parentCommentId: laxIdNullish(),
});

export const insertActivityFeedEventSchema = z.object({
  tenantId: laxId(),
  entityType: z.string().min(1),
  entityId: laxId(),
  actorId: laxId(),
  actorName: z.string().min(1),
  eventType: z.string().min(1),
  summary: z.string().min(1),
  payload: z.string().nullish(),
});

export type {
  CollabCommentThread, CollabComment, CollabMention,
  CollabPresenceSession, CollabActivityFeedEvent, BusinessGraphEdge,
} from "@workspace/db/schema";

export const insertBusinessGraphEdgeSchema = z.object({
  tenantId: laxId(),
  sourceType: z.string().min(1),
  sourceId: laxId(),
  targetType: z.string().min(1),
  targetId: laxId(),
  edgeType: z.string().min(1),
});

export { kafkaDlqTable } from './kafkaDlq.js';
export type { KafkaDlqEntry } from './kafkaDlq.js';
