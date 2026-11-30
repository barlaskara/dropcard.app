<script lang="ts">
interface TurnstileGlobal {
  render(
    el: HTMLElement,
    opts: {
      sitekey: string;
      action?: string;
      callback: (token: string) => void;
      "expired-callback": () => void;
      "timeout-callback"?: () => void;
      "error-callback": (errorCode?: string | number) => void;
    },
  ): string;
  reset(id?: string): void;
  remove(id: string): void;
}

interface HCaptchaGlobal {
  render(
    el: HTMLElement,
    opts: {
      sitekey: string;
      callback: (token: string) => void;
      "expired-callback": () => void;
      "error-callback": () => void;
    },
  ): string;
  reset(id?: string): void;
  remove(id: string): void;
}

type CaptchaWindow = Window & {
  turnstile?: TurnstileGlobal;
  hcaptcha?: HCaptchaGlobal;
};

let turnstileLoadPromise: Promise<TurnstileGlobal> | null = null;

function getCaptchaWindow(): CaptchaWindow {
  return window as unknown as CaptchaWindow;
}

function loadTurnstileApi(): Promise<TurnstileGlobal> {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return Promise.reject(new Error("Browser environment required"));
  }

  const win = getCaptchaWindow();
  if (win.turnstile && typeof win.turnstile.render === "function") {
    return Promise.resolve(win.turnstile);
  }

  if (turnstileLoadPromise) {
    return turnstileLoadPromise;
  }

  turnstileLoadPromise = new Promise<TurnstileGlobal>((resolve, reject) => {
    let settled = false;
    const scriptId = "dn-turnstile-script";

    const finish = () => {
      if (settled) return;
      const api = getCaptchaWindow().turnstile;
      if (!api || typeof api.render !== "function") {
        settled = true;
        turnstileLoadPromise = null;
        reject(new Error("Turnstile API unavailable after load"));
        return;
      }
      settled = true;
      resolve(api);
    };

    const fail = (err: Error) => {
      if (settled) return;
      settled = true;
      turnstileLoadPromise = null;
      document.getElementById(scriptId)?.remove();
      reject(err);
    };

    const existing = document.getElementById(scriptId) as HTMLScriptElement | null;
    if (existing) {
      if (existing.dataset.loaded === "1" || getCaptchaWindow().turnstile?.render) {
        finish();
        return;
      }
      existing.addEventListener("load", finish, { once: true });
      existing.addEventListener("error", () => fail(new Error("Turnstile script failed to load")), {
        once: true,
      });
      return;
    }

    const s = document.createElement("script");
    s.id = scriptId;
    s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    s.async = true;
    s.defer = true;
    s.onload = () => {
      s.dataset.loaded = "1";
      finish();
    };
    s.onerror = () => fail(new Error("Turnstile script failed to load"));
    document.head.appendChild(s);
  });

  return turnstileLoadPromise;
}

function loadScriptOnce(src: string, id: string): Promise<void> {
  if (typeof document === "undefined") return Promise.resolve();
  const existing = document.getElementById(id) as HTMLScriptElement | null;
  if (existing) {
    if (existing.dataset.loaded === "1") return Promise.resolve();
    return new Promise((resolve, reject) => {
      existing.addEventListener("load", () => resolve(), { once: true });
      existing.addEventListener("error", () => reject(new Error("Script load failed")), {
        once: true,
      });
    });
  }
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.id = id;
    s.src = src;
    s.async = true;
    s.defer = true;
    s.onload = () => {
      s.dataset.loaded = "1";
      resolve();
    };
    s.onerror = () => {
      s.remove();
      reject(new Error("Captcha script failed to load"));
    };
    document.head.appendChild(s);
  });
}
</script>

<script setup lang="ts">
import { nextTick, onMounted, onUnmounted, ref, watch } from "vue";

const props = defineProps<{
  enabled: boolean;
  provider: "turnstile" | "hcaptcha" | null;
  siteKey: string | null;
  action?: string;
}>();

const emit = defineEmits<{
  token: [value: string | null];
  expired: [];
  error: [message: string];
}>();

const containerRef = ref<HTMLDivElement | null>(null);
const loading = ref(false);
let widgetId: string | null = null;
let lastMountedEl: HTMLElement | null = null;
let lastMountKey: string | null = null;
let mountGeneration = 0;
let disposed = false;

function cleanupWidget() {
  if (widgetId && typeof window !== "undefined") {
    const w = getCaptchaWindow();
    try {
      if (props.provider === "turnstile" && w.turnstile) {
        w.turnstile.remove(widgetId);
      } else if (props.provider === "hcaptcha" && w.hcaptcha) {
        w.hcaptcha.remove(widgetId);
      }
    } catch {
      // ignore cleanup errors
    }
  }
  widgetId = null;
  lastMountedEl = null;
  lastMountKey = null;
}

async function mountWidget() {
  const gen = ++mountGeneration;
  await nextTick();

  if (
    disposed ||
    gen !== mountGeneration ||
    typeof window === "undefined" ||
    !props.enabled ||
    !props.provider ||
    !props.siteKey ||
    !containerRef.value
  ) {
    return;
  }

  const mountKey = `${props.enabled}|${props.provider}|${props.siteKey}|${props.action ?? ""}`;
  if (widgetId && lastMountedEl === containerRef.value && lastMountKey === mountKey) {
    return;
  }

  cleanupWidget();
  emit("token", null);
  loading.value = true;

  try {
    if (props.provider === "turnstile") {
      const api = await loadTurnstileApi();
      if (disposed || gen !== mountGeneration || !containerRef.value) return;

      widgetId = api.render(containerRef.value, {
        sitekey: props.siteKey,
        ...(props.action ? { action: props.action } : {}),
        callback: (t) => emit("token", t),
        "expired-callback": () => {
          emit("token", null);
          emit("expired");
        },
        "timeout-callback": () => {
          emit("token", null);
          emit("expired");
        },
        "error-callback": (errorCode) => {
          console.warn("[CaptchaWidget] Turnstile error code:", errorCode);
          emit("token", null);
          const codeStr = errorCode != null ? String(errorCode) : "";
          if (codeStr === "110200") {
            emit(
              "error",
              "Turnstile rejected this domain (110200). Add this hostname (e.g. localhost) to your Turnstile widget's Allowed Hostnames in the Cloudflare dashboard.",
            );
          } else {
            emit(
              "error",
              codeStr
                ? `Bot verification check failed (code ${codeStr}). Please retry.`
                : "Bot verification check failed. Please retry.",
            );
          }
        },
      });
      lastMountedEl = containerRef.value;
      lastMountKey = mountKey;
    } else if (props.provider === "hcaptcha") {
      await loadScriptOnce(
        "https://js.hcaptcha.com/1/api.js?render=explicit",
        "dn-hcaptcha-script",
      );
      if (disposed || gen !== mountGeneration || !containerRef.value) return;
      const api = getCaptchaWindow().hcaptcha;
      if (!api) throw new Error("hCaptcha unavailable");
      widgetId = api.render(containerRef.value, {
        sitekey: props.siteKey,
        callback: (t) => emit("token", t),
        "expired-callback": () => {
          emit("token", null);
          emit("expired");
        },
        "error-callback": () => {
          emit("token", null);
          emit("error", "Bot verification check failed. Please retry.");
        },
      });
      lastMountedEl = containerRef.value;
      lastMountKey = mountKey;
    }
  } catch (error) {
    console.error("[CaptchaWidget] Failed to mount widget:", error);
    if (!disposed && gen === mountGeneration) {
      emit("error", "Could not load bot verification widget. Check your connection.");
    }
  } finally {
    if (!disposed && gen === mountGeneration) {
      loading.value = false;
    }
  }
}

function reset() {
  emit("token", null);
  if (!widgetId || typeof window === "undefined") return;
  const w = getCaptchaWindow();
  try {
    if (props.provider === "turnstile" && w.turnstile) {
      w.turnstile.reset(widgetId);
    } else if (props.provider === "hcaptcha" && w.hcaptcha) {
      w.hcaptcha.reset(widgetId);
    }
  } catch {
    // ignore
  }
}

defineExpose({ reset });

onMounted(() => {
  void mountWidget();
});

watch(
  () => [props.enabled, props.provider, props.siteKey, props.action, containerRef.value] as const,
  ([enabled, provider, siteKey, , el]) => {
    if (!enabled || !provider || !siteKey) {
      cleanupWidget();
      emit("token", null);
      return;
    }
    if (el) {
      void mountWidget();
    }
  },
  { flush: "post" },
);

onUnmounted(() => {
  disposed = true;
  mountGeneration++;
  cleanupWidget();
});
</script>

<template>
  <div v-if="enabled && provider && siteKey" class="space-y-1.5">
    <div ref="containerRef" class="min-h-[66px]" />
    <p v-if="loading" class="text-[11px] text-muted-foreground">
      Loading bot protection…
    </p>
  </div>
</template>
