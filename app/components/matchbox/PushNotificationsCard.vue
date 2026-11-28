<script setup lang="ts">
import { computed } from "vue";
import { Bell, BellOff, Check, Loader2, Send, Share } from "lucide-vue-next";
import { toast } from "vue-sonner";
import { usePushNotifications } from "~/composables/usePushNotifications";
import { usePWAInstall } from "~/composables/usePWAInstall";

const props = withDefaults(
  defineProps<{
    variant?: "banner" | "card";
  }>(),
  {
    variant: "card",
  },
);

const {
  supported,
  permission,
  subscribed,
  busy,
  enablePush,
  disablePush,
  sendTestNotification,
} = usePushNotifications();
const { isIOS, isInstalled } = usePWAInstall();

const showIosInstallHint = computed(() => !supported.value && isIOS.value && !isInstalled.value);

const isEnabled = computed(() => permission.value === "granted" && subscribed.value);
const isGrantedOnly = computed(() => permission.value === "granted" && !subscribed.value);

async function handleEnableBanner() {
  const res = await enablePush();
  if (res.ok) {
    toast.success("Chat notifications enabled");
  } else {
    toast.error(res.reason);
  }
}

async function handleToggleCard() {
  if (isEnabled.value) {
    await disablePush();
    toast("Push notifications paused");
  } else {
    const res = await enablePush();
    if (res.ok) {
      toast.success("Push notifications enabled");
    } else {
      toast.error(res.reason);
    }
  }
}

async function handleTest() {
  const res = await sendTestNotification();
  if (res.ok) {
    if (res.via === "push") {
      toast.success("Test push notification sent");
    } else {
      toast("Local alert shown — push subscription is still syncing.");
    }
  } else {
    toast.error(res.reason);
  }
}
</script>

<template>
  <ClientOnly>
  <template v-if="!supported">
    <section
      v-if="props.variant === 'card' && showIosInstallHint"
      class="surface-card p-4 space-y-2"
    >
      <div class="flex items-start gap-3">
        <span class="grid size-9 shrink-0 place-items-center rounded-xl bg-primary/12 text-primary">
          <Share class="size-4" aria-hidden="true" />
        </span>
        <div class="min-w-0 space-y-1">
          <p class="text-sm font-semibold text-foreground">Install DropNote for iOS alerts</p>
          <p class="text-xs text-muted-foreground leading-relaxed">
            In Safari, tap <strong class="font-semibold text-foreground">Share</strong> →
            <strong class="font-semibold text-foreground">Add to Home Screen</strong>, then open
            DropNote from your Home Screen to enable background push notifications.
          </p>
        </div>
      </div>
    </section>
    <section
      v-else-if="props.variant === 'card'"
      class="surface-card p-4 text-xs text-muted-foreground"
    >
      Push notifications aren't supported by this browser.
    </section>
  </template>

  <template v-else-if="props.variant === 'banner'">
    <div
      v-if="permission === 'default'"
      class="surface-card mb-4 flex items-center justify-between gap-3 border-primary/25 p-3.5"
    >
      <div class="flex min-w-0 items-center gap-3">
        <span class="grid size-9 shrink-0 place-items-center rounded-xl bg-primary/12 text-primary">
          <Bell class="size-4" aria-hidden="true" />
        </span>
        <div class="min-w-0">
          <p class="text-xs font-semibold text-foreground">Get chat alerts</p>
          <p class="truncate text-[11px] text-muted-foreground">
            Know immediately when someone joins your Note or replies.
          </p>
        </div>
      </div>
      <button
        type="button"
        :disabled="busy"
        class="theme-motion shrink-0 min-h-9 rounded-xl bg-primary px-3 text-xs font-semibold text-primary-foreground disabled:opacity-50"
        @click="handleEnableBanner"
      >
        {{ busy ? "Enabling…" : "Enable" }}
      </button>
    </div>
  </template>

  <section v-else class="surface-card p-4 space-y-3">
    <div class="flex items-center justify-between gap-3">
      <div class="flex min-w-0 items-center gap-3">
        <span
          :class="[
            'grid size-10 shrink-0 place-items-center rounded-xl',
            permission === 'denied'
              ? 'bg-destructive/12 text-destructive'
              : isEnabled
                ? 'bg-emerald-500/12 text-emerald-500'
                : isGrantedOnly
                  ? 'bg-surface-2 text-muted-foreground'
                  : 'bg-primary/12 text-primary',
          ]"
        >
          <BellOff v-if="permission === 'denied' || isGrantedOnly" class="size-4" aria-hidden="true" />
          <Bell v-else class="size-4" aria-hidden="true" />
        </span>
        <div class="min-w-0">
          <div class="flex items-center gap-1.5">
            <p class="text-sm font-semibold text-foreground">Chat Push Notifications</p>
            <Check
              v-if="isEnabled"
              class="size-3.5 text-emerald-500 shrink-0"
              aria-hidden="true"
            />
          </div>
          <p class="text-xs text-muted-foreground">
            {{
              permission === "denied"
                ? "Blocked in browser settings — allow notifications to get alerts."
                : isEnabled
                  ? "Active for new messages, Note joins & mutual matches."
                  : isGrantedOnly
                    ? "Push notifications are paused on this device."
                    : "Receive background alerts when someone messages you."
            }}
          </p>
        </div>
      </div>

      <button
        v-if="permission !== 'denied'"
        type="button"
        :disabled="busy"
        :class="[
          'theme-motion shrink-0 inline-flex min-h-10 items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold disabled:opacity-50',
          isEnabled
            ? 'border border-border bg-surface-2 text-foreground hover:bg-surface-2/80'
            : 'bg-primary text-primary-foreground shadow-soft',
        ]"
        @click="handleToggleCard"
      >
        <Loader2 v-if="busy" class="size-3.5 animate-spin" aria-hidden="true" />
        <span>{{ isEnabled ? "Pause" : "Enable" }}</span>
      </button>
    </div>

    <div
      v-if="isEnabled"
      class="border-t border-border pt-3 flex items-center justify-between gap-2"
    >
      <span class="text-[11px] text-muted-foreground">
        Works even when the app is closed or on your Home Screen.
      </span>
      <button
        type="button"
        :disabled="busy"
        class="theme-motion inline-flex min-h-8 shrink-0 items-center gap-1 rounded-lg border border-border bg-surface-2 px-2.5 text-[11px] font-medium text-foreground hover:bg-surface-2/80 disabled:opacity-50"
        @click="handleTest"
      >
        <Send class="size-3" aria-hidden="true" />
        <span>Test</span>
      </button>
    </div>
  </section>
  </ClientOnly>
</template>
