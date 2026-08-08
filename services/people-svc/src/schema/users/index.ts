import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

import { profilesTable, teamsTable, teamMembersTable, departmentEnum } from "@workspace/db/schema";
import type { UserPreferences } from "@workspace/db/schema";

export { profilesTable, teamsTable, teamMembersTable, departmentEnum };
export type { UserPreferences };

export const insertProfileSchema = createInsertSchema(profilesTable).omit({ id: true, createdAt: true, updatedAt: true });
export const insertTeamSchema = createInsertSchema(teamsTable).omit({ id: true, createdAt: true, updatedAt: true });

export const updateTeamSchema = z.object({
  name: z.string().min(1).optional(),
  description: z.string().nullable().optional(),
  leadUserId: z.string().uuid().nullable().optional(),
  parentTeamId: z.string().uuid().nullable().optional(),
  isActive: z.boolean().optional(),
});

export const updateProfileSchema = z.object({
  firstName: z.string().optional(),
  lastName: z.string().optional(),
  phone: z.string().optional(),
  jobTitle: z.string().optional(),
  department: z.enum(["sales", "presales", "project_management", "support", "management", "finance", "operations"]).optional(),
  bio: z.string().optional(),
  avatarUrl: z.string().optional(),
  timezone: z.string().optional(),
  preferredLanguage: z.string().optional(),
  preferredLocale: z.string().optional(),
  preferences: z.record(z.unknown()).optional(),
});

export type { Profile, Team } from "@workspace/db/schema";
