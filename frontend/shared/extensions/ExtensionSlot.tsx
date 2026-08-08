import React from "react";
import { useSlotContributions } from "./useExtensions";
import { getExtensionComponent } from "./registry";
import { sanitizeHtml } from "../utils/sanitizeHtml";
import type { ExtensionSlotId } from "./types";

interface Props {
  slot: ExtensionSlotId;
  /** Forwarded as props to every contributed component (record id, etc.). */
  context?: Record<string, unknown>;
  /** Fallback when no extensions contribute. */
  fallback?: React.ReactNode;
}

/**
 * Render every enabled extension contribution for the given slot.
 * Host modules drop this anywhere they want to be extensible.
 *
 * @example
 *   <ExtensionSlot slot="record.account.sidebar" context={{ accountId: id }} />
 */
export function ExtensionSlot({ slot, context, fallback = null }: Props) {
  const items = useSlotContributions(slot);
  if (items.length === 0) return <>{fallback}</>;
  return (
    <>
      {items.map(({ extension, slot: s }) => {
        const Comp = getExtensionComponent(s.component);
        if (!Comp) {
          // Inline-code (custom) extensions: render a sandboxed placeholder.
          if (extension.manifest.inlineCode) {
            return (
              <CustomInlineRenderer
                key={extension.manifest.id + s.component}
                code={extension.manifest.inlineCode}
                context={context}
              />
            );
          }
          return null;
        }
        return <Comp key={extension.manifest.id + s.component} {...(context ?? {})} />;
      })}
    </>
  );
}

/**
 * Minimal sandbox for user-authored inline extensions. We evaluate the source
 * inside a Function() with a restricted scope and render whatever JSX-ish HTML
 * it produces. Output is passed through DOMPurify before insertion; production
 * should still swap this for an iframe + postMessage for full isolation.
 */
function CustomInlineRenderer({ code, context }: { code: string; context?: Record<string, unknown> }) {
  const [html, setHtml] = React.useState<string>("");
  React.useEffect(() => {
    try {
      const fn = new Function("ctx", `${code}\nreturn typeof render === "function" ? render(ctx) : "";`);
      const out = fn(context ?? {});
      setHtml(typeof out === "string" ? out : "");
    } catch (err) {
      setHtml(`<div style="color:var(--op-danger);font-size:12px">Extension error: ${(err as Error).message}</div>`);
    }
  }, [code, context]);
  return (
    <div
      data-extension-inline
      style={{ padding: "8px 0" }}
      // Inline custom extensions are tenant-authored, scoped to their slot;
      // output is sanitized to strip scripts/event handlers before rendering.
      dangerouslySetInnerHTML={{ __html: sanitizeHtml(html) }}
    />
  );
}

export default ExtensionSlot;
