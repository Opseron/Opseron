# @Opseron/frontend-collaboration

Collaboration microfrontend for the Opseron platform. Provides real-time commenting, @-mentions, presence awareness, and a cross-entity activity feed. Functions both as a standalone app (global activity feed) and as embeddable components inside other service detail pages (leads, tickets, projects, etc.).

---

## Tech Stack

| Concern           | Choice                                                    |
| ----------------- | --------------------------------------------------------- |
| Framework         | React 18.3.1                                              |
| Language          | TypeScript 5.6.3                                          |
| Build tool        | Vite 5.4.10                                               |
| Routing           | react-router-dom 6.27 (client-side `BrowserRouter`)       |
| Server state      | @tanstack/react-query (catalog version)                   |
| HTTP client       | Axios (catalog) + `@workspace/api-client-react`           |
| i18n              | react-i18next + shared i18n module                        |
| Notifications     | sonner (toast)                                             |
| Date formatting   | date-fns (catalog)                                        |
| CSS               | Shared Opseron design tokens (`var(--op-*)`) + CSS files  |
| Streaming         | Native `EventSource` (SSE) for real-time presence         |

---

## Architecture

```
BrowserRouter (src/main.tsx)
 └── App (src/App.tsx)
      ├── Route "/"         → <ActivityFeed /> (lazy)
      └── Route "/mentions" → <Mentions /> (lazy)
```

- Entry initialises i18n, global shared styles, and wraps the app in `React.StrictMode` + `BrowserRouter`.
- Routes are lazy-loaded via `React.lazy` + `React.Suspense`.
- The app can also be imported as a component library: `CommentThread`, `MentionInput`, and `PresenceIndicator` are default- and named-exports for embedding in other microfrontends.
- Widgets are registered in two ways: via `shell/src/lib/widgetRegistry` (the `widgets.ts` file) and via a generic `registerWidgets()` function (`src/widgets/index.ts`).

---

## Folder Tree

```
frontend/collaboration/
├── dist/                          # Production build output
├── node_modules/
├── src/
│   ├── api/
│   │   └── index.ts               # CRUD functions for comments, activity, mentions
│   ├── components/
│   │   ├── CommentThread.tsx       # Embeddable threaded comments
│   │   ├── MentionInput.tsx        # Textarea with @-mention user picker
│   │   └── PresenceIndicator.tsx   # Real-time "who's viewing" avatars
│   ├── hooks/
│   │   └── index.ts               # React Query hooks + re-exports
│   ├── pages/
│   │   ├── ActivityFeed.tsx        # Global activity feed page
│   │   └── Mentions.tsx            # Mentions inbox page
│   ├── widgets/
│   │   └── index.ts               # Dashboard widget registration
│   ├── widgets.ts                  # Insight widgets (engagement health, file activity)
│   ├── App.tsx                     # Route definitions
│   ├── index.css                   # (empty — intent for local overrides)
│   └── main.tsx                    # App bootstrap
├── index.html                      # HTML shell
├── nginx.conf                      # Container deployment config
├── package.json
├── tsconfig.json
├── tsconfig.node.json
└── vite.config.ts
```

---

## Routes / Pages

### `/` — ActivityFeed (`src/pages/ActivityFeed.tsx`)

Global cross-entity activity timeline. Displays a filterable stream of actions across all Opseron modules.

**UI sections:**
- **Header** — title "Activity Feed" + subtitle
- **Filter bar** (card) — four controls:
  - Module dropdown (17 modules: lead, opportunity, quotation, project, ticket, knowledge, presales, marketing, commerce, service, finance, hr, procurement, mrp, compliance, user, all)
  - User text filter
  - Date-from / date-to date pickers
  - Clear filters button (appears when any filter is active)
- **Activity list** — avatar, actor name, summary text, entity type badge, formatted timestamp
- **Empty state** — "No activity found." message

**Filtering:** All filters are aggregated into a `params` object passed to `useActivity()`. The API receives `entityType`, `actorName`, `from`, `to`, and `limit=100`.

**Data shape:** `ActivityItem[]` (fields: `id`, `actorName`, `userName`, `action`, `summary`, `entityType`, `entityName`, `createdAt`, `timestamp`).

### `/mentions` — Mentions (`src/pages/Mentions.tsx`)

Unread @-mention inbox. Lists mentions with navigation to the source entity.

**UI sections:**
- **Header** — title "My Mentions" + "Mark all read" button
- **Loading state** — 3 skeleton placeholders
- **Error state** — danger-styled alert message
- **Empty state** — `<EmptyState>` component with title/description
- **Mention list** — clickable cards showing:
  - @ avatar icon
  - Mentioner name (bold if unread) + unread dot
  - Entity title or fallback
  - Formatted date
  - Chevron arrow indicating navigation
- Unread mentions get a teal background (`--op-accent-lt`)

**Navigation:** Routes to entity detail pages via a `routeMap`:
| entityType  | Route prefix          |
| ----------- | --------------------- |
| account     | `/crm/accounts/`      |
| contact     | `/crm/contacts/`      |
| ticket      | `/tickets/list/`      |
| opportunity | `/leads/opportunities/`|
| deal        | `/crm/pipeline/`      |
| article     | `/knowledge/articles/`|
| project     | `/projects/list/`     |

**API calls:**
- `GET /api/collaboration/mentions?status=unread` — fetch unread mentions
- `PATCH /api/collaboration/mentions/read-all` — mark all as read

---

## Components

### CommentThread (`src/components/CommentThread.tsx`)

Embeddable threaded comment section for any entity record.

```tsx
<CommentThread
  entityType="lead"
  entityId="uuid-here"
  currentUserName="Jane"          // optional, for optimistic UI
/>
```

**Props:**

| Prop             | Type     | Default | Description                              |
| ---------------- | -------- | ------- | ---------------------------------------- |
| `entityType`     | `string` | —       | Resource type (e.g. "lead", "ticket")    |
| `entityId`       | `string` | —       | Resource UUID                            |
| `currentUserName`| `string` | —       | Display name shown in comment placeholder|

**Internal sub-components:**
- `CommentBubble` — renders a single comment with author, timestamp, content, and optional Reply button
- `CommentInput` — textarea form with Post/Cancel buttons

**State:**
- `draft` — current input text
- `replyTo` — ID of comment being replied to (or null for top-level)

**Data flow:**
- `useQuery` with key `["collab-thread", entityType, entityId]` fetches via `GET /api/collab/threads/:entityType/:entityId`
- `useMutation` posts via `POST /api/collab/threads/:entityType/:entityId/comments`
- On success: draft cleared, reply mode reset, query invalidated
- Stale time: 30 seconds

**Sub-component: CommentBubble**

| Prop          | Type                          | Description                               |
| ------------- | ----------------------------- | ----------------------------------------- |
| `comment`     | `ThreadComment`               | Comment data (id, authorId, content, createdAt, etc.) |
| `onReply`     | `() => void`                  | Called when Reply button is clicked       |
| `isReplying`  | `boolean`                     | Highlights button when in reply mode      |

**Sub-component: CommentInput**

| Prop           | Type                  | Description                     |
| -------------- | --------------------- | ------------------------------- |
| `value`        | `string`              | Current textarea value          |
| `onChange`     | `(v: string) => void` | Value change handler            |
| `onSubmit`     | `(e: React.FormEvent) => void` | Form submit handler  |
| `placeholder`  | `string`              | Input placeholder               |
| `isSubmitting` | `boolean`             | Disables button while posting   |
| `onCancel`     | `() => void`          | Hides the reply form            |

---

### MentionInput (`src/components/MentionInput.tsx`)

Textarea with an @-mention user picker dropdown. Automatically notifies mentioned users via the backend.

```tsx
<MentionInput
  value={text}
  onChange={setText}
  entityType="lead"
  entityId="uuid"
  users={[{ id, name, avatarUrl? }]}
  placeholder="Add a comment… Use @ to mention someone"
  rows={3}
  disabled={false}
/>
```

**Props:**

| Prop          | Type            | Default | Description                                  |
| ------------- | --------------- | ------- | -------------------------------------------- |
| `value`       | `string`        | —       | Controlled textarea value                    |
| `onChange`    | `(v: string) => void` | — | Value change handler                   |
| `entityType`  | `string`        | —       | Entity type for mention notification         |
| `entityId`    | `string`        | —       | Entity ID for mention notification           |
| `users`       | `MentionUser[]` | `[]`    | Local user list for mention suggestions      |
| `placeholder` | `string`        | `"Add a comment… Use @ to mention someone"` | Placeholder text |
| `rows`        | `number`        | `3`     | Textarea height in rows                      |
| `disabled`    | `boolean`       | —       | Disables textarea and sets opacity           |

**MentionUser interface:**

```ts
interface MentionUser {
  id: string;
  name: string;
  avatarUrl?: string;
}
```

**Behaviour:**
- When `@` is typed, a debounced (300ms) `GET /api/users/search?q=...&limit=10` fires to find matching users
- Results are combined with local `users` prop, deduplicated by filter
- The dropdown appears above the textarea with avatar + name rows
- On selection: `@username` is inserted, `POST /api/collab/mentions` notifies the user, focus restored
- `Escape` closes the picker

---

### PresenceIndicator (`src/components/PresenceIndicator.tsx`)

Real-time "who's viewing this record" component. Shows stacked avatars with count.

```tsx
<PresenceIndicator
  entityType="lead"
  entityId="uuid"
  currentUserId="user-uuid"
  currentUserName="Jane"
  currentUserColor="var(--op-chart-1)"
  currentUserAvatar="https://..."
  maxVisible={5}
/>
```

**Props:**

| Prop               | Type     | Default              | Description                          |
| ------------------ | -------- | -------------------- | ------------------------------------ |
| `entityType`       | `string` | —                    | Resource type                        |
| `entityId`         | `string` | —                    | Resource ID                          |
| `currentUserId`    | `string` | —                    | Current user ID (for join/heartbeat) |
| `currentUserName`  | `string` | —                    | Current user display name            |
| `currentUserColor` | `string` | `"var(--op-chart-1)"`| Avatar dot color                     |
| `currentUserAvatar`| `string` | —                    | Avatar image URL                     |
| `maxVisible`       | `number` | `5`                  | Max avatars before "+N" overflow     |

**Behaviour:**
- On mount: `POST /api/collab/presence/:entityType/:entityId/join`
- Every 30s: `POST /api/collab/presence/:entityType/:entityId/heartbeat`
- On unmount: `POST /api/collab/presence/:entityType/:entityId/leave`
- SSE subscription: `EventSource` connects to `/api/collab/stream?entityType=...&entityId=...&tenantId=...&userId=...`
- SSE `presence` events update the user list
- Renders stacked 28px circles, overflow shown as `+N` badge, count label

**Sub-component: UserAvatar**

| Prop    | Type                    | Description        |
| ------- | ----------------------- | ------------------ |
| `user`  | `PresenceUser`          | User data          |
| `style` | `React.CSSProperties`   | Inline style overrides |

---

## API Layer (`src/api/index.ts`)

All functions use `customFetch` from `@workspace/api-client-react`.

| Function               | Method   | Endpoint                                          |
| ---------------------- | -------- | ------------------------------------------------- |
| `fetchComments`        | GET      | `/api/collaboration/comments?entityType=&entityId=`|
| `addComment`           | POST     | `/api/collaboration/comments`                     |
| `updateComment`        | PATCH    | `/api/collaboration/comments/:id`                 |
| `deleteComment`        | DELETE   | `/api/collaboration/comments/:id`                 |
| `fetchActivity`        | GET      | `/api/collaboration/activity` or `/activity/global`|
| `fetchGlobalActivity`  | GET      | `/api/collaboration/activity/global?limit=`       |
| `fetchMentions`        | GET      | `/api/collaboration/mentions?read=`               |
| `markMentionRead`      | PATCH    | `/api/collaboration/mentions/:id`                 |

`fetchActivity` routing logic:
- If both `resourceType` and `resourceId` are in params → scoped endpoint
- Otherwise → `/activity/global`

---

## Hooks (`src/hooks/index.ts`)

### Re-exports from `@workspace/api-client-react`

| Hook              | Description                                 |
| ----------------- | ------------------------------------------- |
| `collabKeys`      | Query key factory for collaboration queries |
| `useCollabActivity` | Generic collaboration activity hook        |
| `useCollabTimeline` | Timeline view hook                        |
| `useAddFavorite`  | Add item to user favourites                 |

### Module-specific hooks

**`useEntityComments(entityType, entityId)`**
- Query key: `["comments", entityType, entityId]`
- Enabled only when both params are truthy and (if entityType is one of `lead|ticket|project|opportunity`) the ID is a valid UUID
- Fetches `GET /api/collaboration/comments?entityType=&entityId=`

**`useAddComment(entityType, entityId)`**
- Mutation that `POST /api/collaboration/comments`
- On success: invalidates `["comments", entityType, entityId]`
- On error: sonner toast "Failed to add comment"

**`useActivity(params?)`**
- Query key: `["activity", params]`
- Routes to scoped or global endpoint based on whether `resourceType` + `resourceId` are present

**`useGlobalActivity(limit = 50)`**
- Query key: `["activity", "global", limit]`
- Fetches `GET /api/collaboration/activity/global?limit=`

**`useMentions(read?)`**
- Query key: `["mentions", read]`
- Fetches `GET /api/collaboration/mentions?read=`

---

## State Management

There is no global state library (Redux, Zustand, etc.). The app relies entirely on:

- **React Query** — all server-state (comments, activity, mentions) is cached, invalidated, and refetched via TanStack Query
- **`useState`** — local UI state (filters, drafts, reply targets, mention picker state, loading/error flags)
- **`useRef`** — DOM refs (textarea cursor position, SSE connection, heartbeat interval)
- **`useCallback`** — memoised handlers for the mention picker and data fetching

---

## Styling

| File                                   | Role                                              |
| -------------------------------------- | ------------------------------------------------- |
| `../../shared/styles/global.css`       | Opseron design tokens, CSS custom properties      |
| `../../shared/styles/components.css`   | Utility classes (`op-card`, `op-btn`, etc.)       |
| `../../shared/styles/utilities.css`    | Spacing, layout, typography utilities             |
| `./src/index.css`                      | Local overrides (currently empty)                 |

All components use inline styles referencing `var(--op-*)` CSS custom properties (brand tokens, grays, spacing, chart colors). No CSS modules or CSS-in-JS libraries are used.

Key classes referenced:
- `op-page`, `op-page-header`, `op-page-title`, `op-page-subtitle`
- `op-card`, `op-card--pad-md`, `op-card--pad-sm`, `op-card--pad-none`, `op-card--hover`
- `op-btn`, `op-btn--ghost`, `op-btn--secondary`, `op-btn--sm`
- `op-select`, `op-input`, `op-form-field`, `op-form-field__label`
- `op-filter-bar`, `op-stack`, `op-inline`, `op-inline--align-center`
- `op-spinner`, `op-spinner--md`, `op-skeleton`
- `op-alert`, `op-alert--danger`
- `op-badge`, `op-badge--primary`, `op-badge--sm`
- `activity-feed`, `activity-item`, `activity-avatar`, `activity-content`, `activity-text`, `activity-time` (page-specific classes)

---

## Config

### Vite (`vite.config.ts`)

```ts
resolve.dedupe  → react, react-dom, react-router-dom, @tanstack/react-query, i18next, react-i18next
resolve.alias   → @shared: ../shared, @: ./src
server.proxy    → /api → http://localhost:3000 (dev CORS)
```

### TypeScript (`tsconfig.json`)

- Target: ES2020, JSX: react-jsx, strict: true
- Path aliases: `@/*` → `./src/*`, `@shared/*` → `../shared/*`
- Module resolution: bundler

### Nginx (`nginx.conf`)

Single-page app fallback: `try_files $uri $uri/ /index.html;`

---

## Local Development

```bash
# Start dev server (port 5182)
cd frontend/collaboration
npm run dev

# Type-check + production build
npm run build

# Preview production build (port 5182)
npm run preview
```

The Vite dev server proxies `/api` requests to `http://localhost:3000` (the API gateway).

---

## Dependencies

### Production

| Package                       | Version  |
| ----------------------------- | -------- |
| `react`                       | ^18.3.1  |
| `react-dom`                   | ^18.3.1  |
| `react-router-dom`            | ^6.27.0  |
| `react-i18next`               | catalog  |
| `@tanstack/react-query`       | catalog  |
| `@workspace/api-client-react` | workspace:* |
| `axios`                       | catalog  |
| `sonner`                      | catalog  |
| `date-fns`                    | catalog  |

### Dev

| Package                | Version  |
| ---------------------- | -------- |
| `@types/react`         | ^18.3.12 |
| `@types/react-dom`     | ^18.3.1  |
| `@vitejs/plugin-react` | ^4.3.3   |
| `typescript`           | ^5.6.3   |
| `vite`                 | ^5.4.10  |

---

## Widgets

Two separate widget registration paths exist:

### Insight Widgets (`src/widgets.ts`)

Registered via `registerModuleWidgets("collaboration", [...])` from the shell's widget registry.

| Widget ID                          | Type     | Title              | API Endpoints Used                                     |
| ---------------------------------- | -------- | ------------------ | ------------------------------------------------------ |
| `collaboration-engagement-health`  | insight  | Team Engagement    | `/rooms`, `/stats/messages-today`, `/stats/active-users`, `/stats/unread-mentions`, `/threads/unread` |
| `collaboration-file-activity`      | insight  | File Activity      | `/stats/files-shared`, `/files/recent`, `/stats/message-trend` |

Both use `InsightRenderer` from the shell and handle errors gracefully, returning a minimal "no data" state.

### Dashboard Widgets (`src/widgets/index.ts`)

Registered via a `registerWidgets(registry)` function that accepts a generic `WidgetRegistryLike` interface.

| Widget ID                        | Type         | Title                | API Endpoint                      |
| -------------------------------  | ------------ | -------------------- | --------------------------------- |
| `collaboration.messages-today`   | kpi          | Messages Today       | `/api/activity/stats/messages-today` |
| `collaboration.active-users`     | kpi          | Active Users         | `/api/activity/stats/active-users`   |
| `collaboration.message-trend`    | area-chart   | Message Volume Trend | `/api/activity/stats/message-volume-trend` |
| `collaboration.room-activity`    | bar-chart    | Activity by Room     | `/api/activity/stats/activity-by-room` |

Renderers: `KpiRenderer`, `AreaChartRenderer`, `BarChartRenderer` (all from shared components).
