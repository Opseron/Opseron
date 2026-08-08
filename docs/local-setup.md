# Local Development Setup

## Access URL

The app runs on **port 80** via nginx. No port numbers in URLs.

| Subdomain | Purpose |
|---|---|
| `auth.opseron.local` | Login / register |
| `app.opseron.local` | Main dashboard |
| `leads.opseron.local` | Sales & leads |
| `crm.opseron.local` | CRM |
| `finance.opseron.local` | Finance |
| `hr.opseron.local` | HR / Procurement |
| `projects.opseron.local` | Projects |
| `tickets.opseron.local` | Support tickets |
| `reports.opseron.local` | Reports |
| `config.opseron.local` | Config / Developer |
| `marketing.opseron.local` | Marketing |
| `vendors.opseron.local` | Vendors |

## 1. Add hosts entries

Add these lines to your hosts file:

**Windows:** `C:\Windows\System32\drivers\etc\hosts`  
**Mac/Linux:** `/etc/hosts`

```
127.0.0.1  opseron.test
127.0.0.1  auth.opseron.test
127.0.0.1  app.opseron.test
127.0.0.1  leads.opseron.test
127.0.0.1  crm.opseron.test
127.0.0.1  marketing.opseron.test
127.0.0.1  vendors.opseron.test
127.0.0.1  projects.opseron.test
127.0.0.1  tickets.opseron.test
127.0.0.1  service.opseron.test
127.0.0.1  finance.opseron.test
127.0.0.1  hr.opseron.test
127.0.0.1  reports.opseron.test
127.0.0.1  config.opseron.test
127.0.0.1  onboarding.opseron.test
```

> **Why `.test` not `.local`?** `.local` is reserved for mDNS (Bonjour/Avahi).
> Browsers may silently reject cookies with `Domain=.opseron.local`.
> `.test` is the IETF-reserved TLD for testing and browsers handle it correctly.

## 2. Start the stack

```bash
docker compose up -d
```

## 3. Open the app

Navigate to: **http://auth.opseron.local**

That's it. No ports. No Vite proxy. No cookie issues.

## Why not localhost:5173?

The Vite dev server on `:5173` is for hot-reload during frontend development only.
It is **not** the user-facing entry point. Accessing it directly breaks:
- Cookie domain scoping (`rc_rt` won't be shared across subdomains)
- The nginx auth_request flow (server-side token injection)
- The Service Worker scope

Always use `http://auth.opseron.local` as your entry point.
