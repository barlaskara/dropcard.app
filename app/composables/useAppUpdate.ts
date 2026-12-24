import { ref } from "vue";
import { toast } from "vue-sonner";
import type { Router } from "vue-router";
import { subscribeNotificationsBroadcast } from "../utils/broadcast-channel";

const APPLIED_AT_KEY = "dn_app_update_applied_at";
const APPLIED_BUILD_KEY = "dn_app_update_build_id";
export const APP_UPDATE_RELOAD_COOLDOWN_MS = 30_000;

const updateAvailable = ref(false);
const pendingBuildId = ref<string | null>(null);
let toastShownForBuild: string | null = null;
let watcherInstalled = false;

export function shouldSkipAutoApplyPath(path: string): boolean {
  return (
    path === "/auth" ||
    path.startsWith("/auth/") ||
    path === "/portal" ||
    path.startsWith("/portal/") ||
    path === "/console" ||
    path.startsWith("/console/")
  );
}

export function canAutoApplyOnRouteChange(input: {
  updateAvailable: boolean;
  online: boolean;
  fromPath: string;
  toPath: string;
  fromMatchedCount: number;
  lastAppliedAt: number;
  nowMs: number;
}): boolean {
  if (!input.updateAvailable || !input.online) return false;
  if (input.fromMatchedCount <= 0) return false;
  if (!input.toPath || input.toPath === input.fromPath) return false;
  if (shouldSkipAutoApplyPath(input.fromPath) || shouldSkipAutoApplyPath(input.toPath)) {
    return false;
  }
  if (input.lastAppliedAt > 0 && input.nowMs - input.lastAppliedAt < APP_UPDATE_RELOAD_COOLDOWN_MS) {
    return false;
  }
  return true;
}

function readSessionValue(key: string): string {
  if (typeof window === "undefined") return "";
  try {
    return window.sessionStorage.getItem(key) ?? "";
  } catch {
    return "";
  }
}

function writeSessionValue(key: string, value: string): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(key, value);
  } catch {
    // ignore sessionStorage errors
  }
}

export function applyAppUpdate(targetFullPath?: string): void {
  if (typeof window === "undefined") return;
  const nowMs = Date.now();
  const lastAppliedAt = Number(readSessionValue(APPLIED_AT_KEY) || "0");
  if (lastAppliedAt > 0 && nowMs - lastAppliedAt < APP_UPDATE_RELOAD_COOLDOWN_MS) {
    updateAvailable.value = false;
    return;
  }

  writeSessionValue(APPLIED_AT_KEY, String(nowMs));
  if (pendingBuildId.value) {
    writeSessionValue(APPLIED_BUILD_KEY, pendingBuildId.value);
  }
  updateAvailable.value = false;

  if (targetFullPath && targetFullPath.startsWith("/")) {
    window.location.assign(targetFullPath);
  } else {
    window.location.reload();
  }
}

export function markAppUpdateAvailable(buildId?: string): boolean {
  if (typeof window === "undefined") return false;
  const normalizedBuild =
    typeof buildId === "string" && buildId.trim().length > 0 ? buildId.trim() : "sw-update";

  const nowMs = Date.now();
  const lastAppliedAt = Number(readSessionValue(APPLIED_AT_KEY) || "0");
  const lastAppliedBuild = readSessionValue(APPLIED_BUILD_KEY);
  if (lastAppliedBuild && lastAppliedBuild === normalizedBuild) {
    return false;
  }
  if (lastAppliedAt > 0 && nowMs - lastAppliedAt < APP_UPDATE_RELOAD_COOLDOWN_MS) {
    return false;
  }

  updateAvailable.value = true;
  pendingBuildId.value = normalizedBuild;

  if (toastShownForBuild !== normalizedBuild) {
    toastShownForBuild = normalizedBuild;
    toast.info("Update ready", {
      id: "dn-app-update",
      description: "A newer version of DropNote is ready.",
      duration: 12_000,
      action: {
        label: "Refresh",
        onClick: () => applyAppUpdate(),
      },
    });
  }

  return true;
}

export function initAppUpdateWatcher(router: Router): void {
  if (typeof window === "undefined" || watcherInstalled) return;
  watcherInstalled = true;

  const hadInitialController = Boolean(
    "serviceWorker" in navigator && navigator.serviceWorker.controller,
  );

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.addEventListener("message", (ev: MessageEvent) => {
      const data = ev.data as { kind?: string; buildId?: string } | null;
      if (data?.kind === "app-update-available") {
        markAppUpdateAvailable(data.buildId);
      }
    });

    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (hadInitialController) {
        markAppUpdateAvailable("sw-controller");
      }
    });
  }

  subscribeNotificationsBroadcast((data) => {
    const msg = data as { kind?: string; buildId?: string } | null;
    if (msg?.kind === "app-update-available") {
      markAppUpdateAvailable(msg.buildId);
    }
  });

  router.beforeEach((to, from) => {
    const lastAppliedAt = Number(readSessionValue(APPLIED_AT_KEY) || "0");
    if (
      canAutoApplyOnRouteChange({
        updateAvailable: updateAvailable.value,
        online: typeof navigator === "undefined" ? true : navigator.onLine,
        fromPath: from.path,
        toPath: to.path,
        fromMatchedCount: from.matched.length,
        lastAppliedAt,
        nowMs: Date.now(),
      })
    ) {
      applyAppUpdate(to.fullPath);
      return false;
    }
    return true;
  });
}

export function useAppUpdate() {
  // Never share mutable module-level refs across concurrent SSR requests on Node.js.
  if (typeof window === "undefined") {
    return {
      updateAvailable: ref(false),
      pendingBuildId: ref<string | null>(null),
      applyAppUpdate,
      markAppUpdateAvailable,
    };
  }
  return {
    updateAvailable,
    pendingBuildId,
    applyAppUpdate,
    markAppUpdateAvailable,
  };
}

export function _resetAppUpdateStateForTests(): void {
  updateAvailable.value = false;
  pendingBuildId.value = null;
  toastShownForBuild = null;
  watcherInstalled = false;
}
