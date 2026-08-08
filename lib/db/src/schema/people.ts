import {
  pgTable,
  uuid,
  text,
  boolean,
  timestamp,
  pgEnum,
  varchar,
  jsonb,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";

export interface UserPreferences {
  notifications?: {
    channels?: { email?: boolean; in_app?: boolean; push?: boolean; };
    emailFrequency?: 'instant' | 'daily' | 'weekly';
    eventTypes?: Record<string, { email?: boolean; in_app?: boolean; push?: boolean; emailFrequency?: 'instant' | 'daily' | 'weekly'; }>;
  };
  theme?: string;
  language?: string;
  lockScreen?: { pinSet?: boolean; autoLockMinutes?: number | null; };
}

export const departmentEnum = pgEnum("department", [
  "sales", "presales", "project_management", "support", "management", "finance", "operations"
]);

export const profilesTable = pgTable("user_profiles", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().unique(),
  tenantId: uuid("tenant_id").notNull(),
  firstName: text("first_name").notNull(),
  lastName: text("last_name").notNull(),
  email: varchar("email", { length: 320 }).notNull(),
  phone: varchar("phone", { length: 50 }),
  jobTitle: text("job_title"),
  department: departmentEnum("department"),
  avatarUrl: text("avatar_url"),
  bio: text("bio"),
  timezone: text("timezone").notNull().default("UTC"),
  preferredLanguage: text("preferred_language").notNull().default("en"),
  preferredLocale: text("preferred_locale").notNull().default("en-US"),
  isActive: boolean("is_active").notNull().default(true),
  preferences: jsonb("preferences").$type<UserPreferences>().default({}),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const teamsTable = pgTable("user_teams", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  parentTeamId: uuid("parent_team_id").references((): AnyPgColumn => teamsTable.id),
  name: text("name").notNull(),
  description: text("description"),
  leadUserId: uuid("lead_user_id"),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const teamMembersTable = pgTable("user_team_members", {
  id: uuid("id").primaryKey().defaultRandom(),
  teamId: uuid("team_id").notNull().references(() => teamsTable.id),
  userId: uuid("user_id").notNull(),
  role: text("role"),
  joinedAt: timestamp("joined_at", { withTimezone: true }).notNull().defaultNow(),
});

export type Profile = typeof profilesTable.$inferSelect;
export type Team = typeof teamsTable.$inferSelect;
export type TeamMember = typeof teamMembersTable.$inferSelect;
