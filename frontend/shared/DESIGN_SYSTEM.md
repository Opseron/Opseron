# Opseron Design System

A single source of truth for all UI across the Opseron ERP platform. Built on CSS custom properties (design tokens) with a BEM-like class naming convention.

---

## Architecture

```
frontend/shared/
├── styles/
│   ├── global.css       # Design tokens, reset, dark/Night Shift mode, density
│   ├── components.css   # All component classes (.btn, .card, .badge, .table, …)
│   ├── utilities.css    # Utility classes
│   └── rtl.css          # RTL language support
├── contexts/
│   └── ThemeContext.tsx  # ThemeProvider + useTheme hook
└── components/
    ├── ui/
    │   ├── Button.tsx
    │   ├── Badge.tsx
    │   └── Modal.tsx
    └── layout/
        └── PageHeader.tsx
```

All microfrontends import the shared CSS in their `main.tsx`:

```ts
import "../../shared/styles/global.css";
import "../../shared/styles/components.css";
import "../../shared/styles/utilities.css";
```

---

## Design Tokens

Tokens are CSS custom properties defined in `global.css` under `:root`.

### Color Tokens

| Token | Value | Usage |
|---|---|---|
| `--c-brand` | `#0176D3` | Primary brand blue |
| `--c-brand-dk` | `#014486` | Hover/active brand |
| `--c-brand-lt` | `#EAF4FD` | Brand tint backgrounds |
| `--c-navy` | `#032D60` | Page titles, headings |
| `--c-bg` | `#F3F2F2` | App background |
| `--c-surface` | `#ffffff` | Card/panel backgrounds |
| `--c-border` | `#E5E4E2` | Default borders |
| `--c-text` | `#181818` | Primary text |
| `--c-muted` | `#706E6B` | Secondary/muted text |
| `--c-success` | `#2E844A` | Success states |
| `--c-warning` | `#DD7A01` | Warning states |
| `--c-danger` | `#C23934` | Error/danger states |

### Typography Tokens

| Token | Value |
|---|---|
| `--font-sans` | Salesforce Sans, Inter, system-ui |
| `--text-xs` | 0.75rem |
| `--text-sm` | 0.8125rem |
| `--text-base` | 0.875rem |
| `--text-lg` | 1rem |
| `--text-2xl` | 1.375rem |

### Spacing Tokens

Spacing follows a 4px base unit: `--space-1` = 0.25rem, `--space-2` = 0.5rem, `--space-4` = 1rem, etc.

### Shadow Tokens

| Token | Usage |
|---|---|
| `--shadow-card` | Default card shadow |
| `--shadow-md` | Elevated panels |
| `--shadow-lg` | Modals, dropdowns |

---

## CSS Methodology

Classes follow a **BEM-like** convention:

- **Block**: `.card`, `.btn`, `.badge`, `.table`, `.modal`
- **Element**: `.card-header`, `.card-body`, `.card-footer`
- **Modifier**: `.btn-primary`, `.btn-sm`, `.badge-green`, `.modal-lg`

### Layout Pattern

Every microfrontend App.tsx uses this structure:

```tsx
<div className="module-layout">
  <nav className="module-nav" aria-label="Module navigation">
    <NavLink className="module-nav-link">...</NavLink>
  </nav>
  <main className="module-content">
    <div className="page-container">
      <div className="page-header">
        <h1 className="page-title">...</h1>
        <div className="page-actions">...</div>
      </div>
      {/* page content */}
    </div>
  </main>
</div>
```

---

## Component Usage

### Button

```tsx
import { Button } from "@shared/components/ui/Button";

<Button variant="primary" onClick={handleSave}>Save</Button>
<Button variant="secondary" size="sm">Cancel</Button>
<Button variant="danger" loading={isDeleting}>Delete</Button>
```

**Variants**: `primary` | `secondary` | `neutral` | `ghost` | `danger` | `success` | `outline`  
**Sizes**: `xs` | `sm` | `md` (default) | `lg` | `icon`

Or use CSS classes directly: `<button className="btn btn-primary btn-sm">`

### Badge

```tsx
import { Badge } from "@shared/components/ui/Badge";

<Badge color="green">Active</Badge>
<Badge color="warning">Pending</Badge>
<Badge color="danger">Critical</Badge>
```

**Colors**: `blue` | `green` | `yellow` | `orange` | `red` | `gray` | `purple` | `teal` | `primary` | `success` | `warning` | `danger` | `info` | `neutral` | `active` | `pending` | `closed` | `draft` | `open` | `new` | `won` | `lost` | `critical`

Or use CSS classes directly: `<span className="badge badge-green">`

### Modal

```tsx
import { Modal } from "@shared/components/ui/Modal";

<Modal
  open={isOpen}
  onClose={() => setIsOpen(false)}
  title="Confirm Action"
  footer={
    <>
      <Button variant="neutral" onClick={() => setIsOpen(false)}>Cancel</Button>
      <Button variant="primary" onClick={handleConfirm}>Confirm</Button>
    </>
  }
>
  <p>Are you sure you want to proceed?</p>
</Modal>
```

**Sizes**: `sm` | `md` (default) | `lg`

Features: focus trap, Escape key close, backdrop click close, ARIA roles.

### PageHeader

```tsx
import { PageHeader } from "@shared/components/layout/PageHeader";

<PageHeader
  title="Employees"
  subtitle="Manage your workforce"
  actions={<Button variant="primary">Add Employee</Button>}
/>
```

---

## Night Shift Mode

Night Shift is the platform's dark mode — a warmer, more comfortable dark palette designed to reduce eye strain.

### Activation

Night Shift is managed by `ThemeProvider` in the shell. It reads/writes `localStorage` key `Opseron-theme` and applies `data-theme="night-shift"` to `document.documentElement`.

```tsx
// In shell main.tsx (already wired)
import { ThemeProvider } from "@shared/contexts/ThemeContext";

<ThemeProvider>
  <App />
</ThemeProvider>
```

### Using the theme in components

```tsx
import { useTheme } from "@shared/contexts/ThemeContext";

function MyComponent() {
  const { theme, toggleTheme } = useTheme();
  return (
    <button onClick={toggleTheme}>
      {theme === "night-shift" ? "Switch to Light" : "Switch to Night Shift"}
    </button>
  );
}
```

### Night Shift Palette

| Token | Light | Night Shift |
|---|---|---|
| `--c-bg` | `#F3F2F2` | `#1a1a1f` |
| `--c-surface` | `#ffffff` | `#22222a` |
| `--c-border` | `#E5E4E2` | `#32323c` |
| `--c-text` | `#181818` | `#e6e6e8` |
| `--c-brand` | `#0176D3` | `#1b96ff` |

### Backward Compatibility

`[data-theme="dark"]` is kept as an alias and maps to the same Night Shift palette. Any existing code using `data-theme="dark"` continues to work.

---

## Density

Three density levels adjust spacing and font size globally:

| Level | `data-density` | Base font | Spacing multiplier |
|---|---|---|---|
| Compact | `compact` | 0.8125rem | 0.75× |
| Default | _(none)_ | 0.875rem | 1× |
| Comfortable | `comfortable` | 0.9375rem | 1.25× |

Density is managed by `ThemeProvider` and stored in `localStorage` as `Opseron-density`.

---

## Contribution Guidelines

1. **Tokens first** — add new values as CSS custom properties in `global.css`, not hardcoded in components.
2. **CSS classes over inline styles** — use the shared component classes. Inline styles are only acceptable for dynamic/computed values (e.g., chart colors).
3. **BEM-like naming** — follow the existing `block`, `block-element`, `block-modifier` pattern.
4. **Dark mode** — any new component class must have a `[data-theme="night-shift"]` override if it uses hardcoded colors.
5. **Accessibility** — interactive elements need `:focus-visible` styles (already in global reset), `aria-label` on icon-only buttons, and `role`/`aria-*` on modals and dialogs.
6. **No new dependencies** — shared components use inline SVGs, not icon libraries, to avoid dependency mismatches across microfrontends.
7. **Export from index.ts** — any new shared component must be exported from `frontend/shared/src/index.ts`.
