type AnalyticsEventType = "module_usage" | "feature_click" | "drop_off" | "command_usage";

interface AnalyticsEvent {
  type: AnalyticsEventType;
  module?: string;
  route?: string;
  feature?: string;
  metadata?: Record<string, unknown>;
  at: string;
}

export interface AnalyticsAdapter {
  track: (event: AnalyticsEvent) => void;
}

class ConsoleAnalyticsAdapter implements AnalyticsAdapter {
  track(event: AnalyticsEvent): void {
    if (import.meta.env.DEV) {
      // Privacy-safe default: no PII, only event type + module/route.
      // eslint-disable-next-line no-console
      console.debug("[analytics]", event);
    }
  }
}

let adapter: AnalyticsAdapter = new ConsoleAnalyticsAdapter();

export function setAnalyticsAdapter(next: AnalyticsAdapter): void {
  adapter = next;
}

function track(type: AnalyticsEventType, payload: Omit<AnalyticsEvent, "type" | "at">): void {
  adapter.track({
    type,
    ...payload,
    at: new Date().toISOString(),
  });
}

export function trackModuleUsage(module: string, route: string): void {
  track("module_usage", { module, route });
}

export function trackFeatureClick(feature: string, module?: string): void {
  track("feature_click", { feature, module });
}

export function trackDropOff(route: string, module?: string): void {
  track("drop_off", { route, module });
}

export function trackCommandUsage(commandId: string, module?: string): void {
  track("command_usage", { feature: commandId, module });
}
