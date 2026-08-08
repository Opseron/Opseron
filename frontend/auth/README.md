# @Opseron/frontend-auth — Authentication Microfrontend

## 1. App Name & Purpose

**@Opseron/frontend-auth** is the standalone authentication microfrontend for the Opseron platform. It handles all identity workflows: login, registration, tenant creation, password reset, and invitation acceptance. It is deployed as a separate subdomain (`auth.*`) and is the entry point for unauthenticated users before they are redirected to their role-specific subdomain (app, leads, tickets, etc.).

---

## 2. Tech Stack

| Layer | Technology |
|-------|-----------|
| Framework | React 18.3 (with Strict Mode) |
| Language | TypeScript 5.6 |
| Build tool | Vite 5.4 |
| Plugin | @vitejs/plugin-react |
| Routing | react-router-dom 6.27 |
| i18n | react-i18next + i18next with browser language detector |
| HTTP client | Axios (with interceptors for token injection, 401 handling) |
| State (server) | @tanstack/react-query (available in shared lib, not directly used in pages) |
| Toast notifications | sonner (available in shared lib, not directly used in pages) |
| Styling | CSS custom properties (`--op-*` tokens), inline styles, shared CSS files |

---

## 3. Architecture Overview

The auth microfrontend is a **standalone SPA** served on the `auth.*` subdomain. It is completely independent from the main shell app and other microfrontends. Authentication state is managed by the shared `AuthContext` (from `@shared/contexts/AuthContext`), which provides `login`, `logout`, `refreshUser` methods and maintains the current `AuthUser` in memory.

### Data flow

1. User visits `auth.<domain>` → `BrowserRouter` resolves the route → lazy-loaded page component renders.
2. Login/Register/CreateTenant calls directly invoke the shared Axios client (`apiClient.ts`) which posts to `/api/auth/*` endpoints.
3. On successful login, `AuthContext.login()` stores the access token in memory (never localStorage), sets the tenant ID, and redirects to the user's role-specific subdomain via `redirectToSubdomain()`.
4. Session hydration on app load: on mount, `AuthContext` calls `GET /api/auth/validate` (which relies on the server-side `rc_rt` httpOnly cookie), then `GET /api/auth/me` to populate the user object.
5. The 401 interceptor in `apiClient.ts` handles token refresh (delegated to nginx/gateway) and fallback redirect to login.

### Module architecture

```
index.html         ← Vite entry (serves /src/main.tsx)
main.tsx           ← Renders <App> inside I18nextProvider + BrowserRouter + StrictMode
App.tsx            ← Lazy-loads all 6 page components via React.lazy, defines <Routes>
pages/             ← One component per route
shared/..          ← Imports from @shared/ (aliased to ../../shared/)
```

All pages are **lazy-loaded** with `React.lazy` + `React.Suspense` (spinner fallback).

---

## 4. Full Folder Structure Tree

```
frontend/auth/
├── dist/                          # Production build output
│   ├── assets/                    # Chunked JS/CSS
│   ├── index.html
│   ├── Logo.png
│   └── icon.png
├── node_modules/
├── public/
│   ├── Auth/                      # Background images (not in repo, expected at public/Auth/)
│   │   ├── Auth-main.avif
│   │   └── Auth.avif
│   ├── Logo.png                   # Opseron brand logo
│   └── icon.png                   # Favicon
├── src/
│   ├── pages/
│   │   ├── Login.tsx              # Sign-in form with org/password fields
│   │   ├── Register.tsx           # User registration with org slug
│   │   ├── ForgotPassword.tsx     # Email-based password reset request
│   │   ├── ResetPassword.tsx      # Token-based password reset
│   │   ├── CreateTenant.tsx       # New organization/tenant creation
│   │   └── AcceptInvite.tsx       # Invitation acceptance (name + password)
│   ├── App.tsx                    # Root component with route definitions
│   ├── main.tsx                   # App bootstrap (providers + styles)
│   └── index.css                  # All auth-specific CSS (split-panel layout, cards, forms, responsive)
├── package.json
├── tsconfig.json                  # TypeScript config (ES2020, paths aliases)
├── tsconfig.node.json             # TS config for Vite config file
├── vite.config.ts                 # Vite config (React plugin, proxy, path aliases)
├── nginx.conf                     # Docker nginx config (SPA fallback)
└── README.md                      # This file
```

---

## 5. All Routes / Pages

| Route | Component | Description | Query Params |
|-------|-----------|-------------|-------------|
| `/` | — | Redirects to `/login` | — |
| `/login` | `Login` | Sign-in with organization ID, email, password. Shows full-page background image with floating card. Includes dev-only "Seed demo data" button. On auth success, redirects to `returnTo` URL or role-specific subdomain. | `?returnTo=<url>` |
| `/register` | `Register` | Registration form: first name, last name, org slug, email, password + confirm. Password strength indicator. | `?inviteToken=<token>&tenantSlug=<slug>` |
| `/forgot-password` | `ForgotPassword` | Email input → sends reset link. Shows success state with email confirmation. | — |
| `/reset-password` | `ResetPassword` | New password + confirm form. Validates token from query param. Shows success state with "Sign in" button. | `?token=<reset_token>` |
| `/create-tenant` | `CreateTenant` | Organization setup: org name + slug (with availability check), admin first/last name, email, password. On success, auto-login and redirect to onboarding. | — |
| `/accept-invite` | `AcceptInvite` | Invitation acceptance: first name, last name, password + confirm with strength bar. Handles expired/used tokens. Auto-redirects to dashboard on success. | `?token=<invite_token>` |

---

## 6. All Components (with Props & Descriptions)

### Page Components

| Component | File | Props | Description |
|-----------|------|-------|-------------|
| `Login` | `pages/Login.tsx` | None | Sign-in form. Manages email, password, tenant slug state. Uses `useAuth().login()`. Handles HTTP 400/401/403/404/429/500 error mapping. Dev-only seed-demo button. |
| `Register` | `pages/Register.tsx` | None | User registration. Handles invite token pre-fill. Validates password length/match. Shows strength indicator. |
| `ForgotPassword` | `pages/ForgotPassword.tsx` | None | Email submission for reset link. Two states: form view and "Check your email" success view. |
| `ResetPassword` | `pages/ResetPassword.tsx` | None | New password with token validation. Shows error if token missing/invalid. Three states: form, success, invalid token. |
| `CreateTenant` | `pages/CreateTenant.tsx` | None | Full org creation form with live slug availability check (`GET /api/auth/tenants/available`). Auto-generates slug from org name. Auto-login after creation. |
| `AcceptInvite` | `pages/AcceptInvite.tsx` | None | Invitation flow with token validation. Password strength bar with score. Sets auth token on success. Three states: invalid token, main form, success. |

### Internal Helper Components (not exported, defined within page files)

| Component | Defined in | Props | Description |
|-----------|-----------|-------|-------------|
| `EyeIcon` | `Login.tsx`, `Register.tsx`, `CreateTenant.tsx`, `AcceptInvite.tsx` | `{ open: boolean }` | SVG eye toggle icon for password visibility. Shows eye-open or eye-closed with strikethrough. |
| `CheckIcon` | `AcceptInvite.tsx` | None | SVG checkmark icon. |
| `FieldIcon` | `CreateTenant.tsx` | `{ children: React.ReactNode }` | Absolutely positioned icon wrapper inside form input fields. |

---

## 7. All Contexts / Providers

The auth app itself does not define any contexts. It consumes providers set up in `main.tsx`:

| Provider | Source | Role |
|----------|--------|------|
| `React.StrictMode` | `react` | Development checks |
| `I18nextProvider` | `react-i18next` | Internationalization (i18n instance from `@shared/src/i18n`) |
| `BrowserRouter` | `react-router-dom` | Client-side routing |

The `AuthContext` (from `@shared/contexts/AuthContext`) is consumed by `Login` and `CreateTenant` pages via `useAuth()` for the `login` method and `isAuthenticated` check.

---

## 8. All Hooks

| Hook | Source | Used in | Description |
|------|--------|---------|-------------|
| `useAuth()` | `@shared/contexts/AuthContext` | `Login`, `CreateTenant` | Returns `{ user, loading, login, logout, refreshUser, isAuthenticated }`. Handles session hydration, login, logout, token management, language sync. |
| `useTranslation()` | `react-i18next` | `Login`, `CreateTenant`, `ForgotPassword`, `ResetPassword` | Returns `{ t }` function for i18n lookups. |
| `useNavigate()` | `react-router-dom` | `Register`, `AcceptInvite` | Programmatic navigation. |
| `useSearchParams()` | `react-router-dom` | `Login`, `Register`, `ResetPassword`, `AcceptInvite` | Read query parameters (`returnTo`, `token`, `inviteToken`, `tenantSlug`). |
| `useState()` | `react` | All pages | Local form state, loading flags, error messages. |
| `useEffect()` | `react` | `Login`, `AcceptInvite` | Token validation on mount, redirect on auth state change, window focus/visibility listeners. |
| `useMemo()` | `react` | `Register` | Computed password strength value. |
| `useCallback()` | `react` | (AuthContext internals) | Stable `hydrateUser`, `login`, `logout` callbacks. |

---

## 9. State Management Approach

**No global state library is used.** The app relies on:

1. **Local component state** (`useState`) for all form fields, loading indicators, error messages, and toggles (e.g., password visibility, seed demo state).
2. **React Router state** via `useSearchParams` for query parameters (`returnTo`, `token`, `inviteToken`, `tenantSlug`).
3. **Shared AuthContext** for authentication state (user object, access token, tenant ID) — stored in React context + in-memory variable in `apiClient.ts`.
4. **localStorage** for:
   - `opseron_org` — persisted organization slug for convenience
   - `i18n_language` — language preference
   - `tenantId` (fallback, legacy)
5. **No Redux, Zustand, or similar.** The auth app is intentionally simple — forms submit via Axios, and the response drives local state changes or redirects.

---

## 10. Styling Approach

**Hybrid approach** — the app uses both global CSS files and inline styles:

### Global CSS (loaded in `main.tsx`)
| File | Path | Purpose |
|------|------|---------|
| `global.css` | `../../shared/styles/global.css` | CSS custom properties (`--op-*` tokens), base resets |
| `components.css` | `../../shared/styles/components.css` | Shared UI component classes (`op-section-card`, `op-btn`, `op-input`, `op-spinner`) |
| `utilities.css` | `../../shared/styles/utilities.css` | Utility classes |
| `index.css` | `./src/index.css` | Auth-specific styles: `.auth-root`, `.auth-left`, `.auth-right`, `.auth-card`, `.auth-form`, `.auth-*` classes |

### CSS Design
- **Split-panel layout** on Login and Register: left panel (45% width, gradient background, decorative circles, feature list/steps) + right panel (form centered).
- **Floating card design** on Login, CreateTenant: full-screen background image with dark overlay, centered card with illustration header.
- **Centered card design** on ForgotPassword, ResetPassword, AcceptInvite: minimal centered card on light/dot-pattern background.
- **Variables**: all colors use `var(--op-*)` tokens (brand, accent, info, success, danger, text, surface, etc.).
- **Responsive**: at 900px left panel narrows; at 700px left panel hides entirely, card becomes full-width.
- **Inline styles**: most components use `React.CSSProperties` objects for fine-grained control (input styles, button styles, layout containers). The `S` constant object in `AcceptInvite.tsx` groups all styles together.

### CSS Classes Used from Shared
- `op-section-card`, `op-section-card__header`, `op-section-card__body`
- `op-btn`, `op-btn--primary`, `op-btn--ghost`
- `op-input`
- `op-spinner`, `op-spinner--md`
- `grid-2`

---

## 11. Configuration

### Build (via `vite.config.ts`)
| Setting | Value |
|---------|-------|
| Dev port | `5174` (`--port 5174` in dev script) |
| Proxy | `/api` → `http://localhost:3000` (gateway) |
| Path aliases | `@shared` → `../shared`, `@` → `./src` |
| Module dedupe | `react`, `react-dom`, `react-router-dom`, `@tanstack/react-query`, `i18next`, `react-i18next` |

### TypeScript (via `tsconfig.json`)
| Setting | Value |
|---------|-------|
| Target | ES2020 |
| JSX | `react-jsx` |
| Module resolution | `bundler` |
| Strict mode | `true` |
| Paths | `@/*` → `./src/*`, `@shared/*` → `../shared/*` |

### Environment Variables (expected)
| Variable | Used in | Purpose |
|----------|---------|---------|
| `VITE_DEMO_ORG` | `Login.tsx` | Default org slug for demo seeding |
| `VITE_DEMO_EMAIL` | `Login.tsx` | Default email for demo seeding |
| `VITE_DEMO_PASSWORD` | `Login.tsx` | Default password for demo seeding |

### Runtime Configuration
- `window.__ENV__.BASE_DOMAIN` — injected by nginx via `/env.js` at runtime. Falls back to deriving from `window.location.hostname` (see `domain.ts`).

### Nginx (via `nginx.conf`)
```nginx
server {
    listen 80;
    root /usr/share/nginx/html;
    index index.html;
    location / {
        try_files $uri $uri/ /index.html;  # SPA fallback
    }
}
```

---

## 12. How to Run Locally & Build

### Prerequisites
- Node.js 18+
- The gateway service running on port 3000 (for API proxy)

### Development
```bash
cd frontend/auth
npm install
npm run dev
```
Starts Vite dev server on port 5174 with API proxy to `http://localhost:3000`.

### Production Build
```bash
npm run build
```
Runs `tsc` (type-check) then `vite build`. Output goes to `dist/`.

### Preview Build
```bash
npm run preview
```
Serves the production build locally on port 5174.

### Docker Deployment
The `dist/` folder is served via nginx using the provided `nginx.conf` (SPA fallback for client-side routing).

---

## 13. Dependencies

### Production
| Package | Version | Purpose |
|---------|---------|---------|
| `react` | ^18.3.1 | UI framework |
| `react-dom` | ^18.3.1 | React DOM renderer |
| `react-router-dom` | ^6.27.0 | Client-side routing |
| `react-i18next` | catalog:* | React internationalization bindings |
| `@tanstack/react-query` | catalog:* | Server state management (available, not directly used in pages) |
| `axios` | catalog:* | HTTP client with interceptors |
| `sonner` | catalog:* | Toast notifications (available) |
| `date-fns` | catalog:* | Date utilities (available) |

### Dev
| Package | Version | Purpose |
|---------|---------|---------|
| `@types/react` | ^18.3.12 | React type definitions |
| `@types/react-dom` | ^18.3.1 | ReactDOM type definitions |
| `@vitejs/plugin-react` | ^4.3.3 | Vite React plugin (fast refresh, JSX transform) |
| `typescript` | ^5.6.3 | TypeScript compiler |
| `vite` | ^5.4.10 | Build tool and dev server |

> Note: `*` catalog versions are resolved by the root `pnpm` workspace catalog (see `pnpm-workspace.yaml`).

### Shared Dependencies (via `@shared/*` alias)
| Module | Path | Used by |
|--------|------|---------|
| `@shared/contexts/AuthContext` | `../shared/contexts/AuthContext.tsx` | Login, CreateTenant |
| `@shared/lib/apiClient` | `../shared/lib/apiClient.ts` | All pages (API calls) |
| `@shared/lib/domain` | `../shared/lib/domain.ts` | Login, CreateTenant (redirects, URL logic) |
| `@shared/src/i18n` | `../shared/src/i18n.ts` | main.tsx (i18n initialization) |
| `@shared/styles/global.css` | `../shared/styles/global.css` | main.tsx (CSS tokens) |
| `@shared/styles/components.css` | `../shared/styles/components.css` | main.tsx (shared component classes) |
| `@shared/styles/utilities.css` | `../shared/styles/utilities.css` | main.tsx (utility classes) |
