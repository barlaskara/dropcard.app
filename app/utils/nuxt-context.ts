import type { NuxtApp } from "#app";

let activeNuxtApp: NuxtApp | null = null;

export function registerActiveNuxtApp(app?: NuxtApp | null): void {
  const resolved = app ?? tryUseNuxtApp();
  if (resolved) {
    activeNuxtApp = resolved;
  }
}

export function getActiveNuxtApp(): NuxtApp | null {
  return tryUseNuxtApp() ?? activeNuxtApp;
}

export function runInNuxtContext<T>(fn: () => T, explicitApp?: NuxtApp | null): T {
  const app = explicitApp ?? getActiveNuxtApp();
  if (app && typeof app.runWithContext === "function") {
    return app.runWithContext(fn) as T;
  }
  return fn();
}

export async function safeNavigateTo(
  to: Parameters<typeof navigateTo>[0],
  options?: Parameters<typeof navigateTo>[1],
  explicitApp?: NuxtApp | null,
): Promise<void> {
  const app = explicitApp ?? getActiveNuxtApp();
  if (app && typeof app.runWithContext === "function") {
    await app.runWithContext(() => navigateTo(to, options));
    return;
  }
  if (typeof window !== "undefined" && typeof to === "string") {
    window.location.assign(to);
  }
}
