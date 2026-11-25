<script setup lang="ts">
import { computed } from "vue";
import { Flame, Lock, ScanLine, MessagesSquare, UserRound, Radar } from "lucide-vue-next";
import { useAuthed } from "~/composables/useAuthed";
import { useDeviceIdentity } from "~/composables/useDeviceIdentity";
import { useMobileKeyboard } from "~/composables/useMobileKeyboard";
import { useNotifications } from "~/composables/useNotifications";
import { cn } from "~~/shared/utils";

const route = useRoute();
const { chatNavBadgeCount } = useNotifications();
const { authed, ready: authReady } = useAuthed();
const { anonSupported, ready: deviceReady } = useDeviceIdentity();
const { isKeyboardOpen } = useMobileKeyboard();

const emailRequired = computed(
  () => authReady.value && deviceReady.value && !anonSupported.value && !authed.value,
);

const items = computed(() => [
  {
    to: "/",
    label: "Drop",
    icon: Flame,
    exact: true,
    matchPrefixes: ["/drop"],
    badge: 0,
    primary: false,
    locked: emailRequired.value,
  },
  {
    to: "/radar",
    label: "Radar",
    icon: Radar,
    exact: false,
    matchPrefixes: ["/radar", "/spaces", "/host"],
    badge: 0,
    primary: false,
    locked: authReady.value && !authed.value,
  },
  {
    to: "/scan",
    label: "Scan",
    icon: ScanLine,
    exact: false,
    badge: 0,
    primary: true,
    locked: emailRequired.value,
  },
  {
    to: "/chats",
    label: "Chats",
    icon: MessagesSquare,
    exact: false,
    badge: chatNavBadgeCount.value,
    primary: false,
    locked: emailRequired.value,
  },
  {
    to: "/profile",
    label: "Profile",
    icon: UserRound,
    exact: false,
    badge: 0,
    primary: false,
    locked: emailRequired.value,
  },
]);

function isActive(to: string, exact: boolean, matchPrefixes?: string[]) {
  const pathname = route.path;
  if (matchPrefixes?.length) {
    if (
      (exact ? pathname === to : pathname === to || pathname.startsWith(`${to}/`)) ||
      matchPrefixes.some((p) => pathname === p || pathname.startsWith(`${p}/`))
    ) {
      return true;
    }
    return false;
  }
  if (exact) return pathname === to;
  return pathname === to || pathname.startsWith(`${to}/`);
}

function formatBadge(count: number): string {
  return count > 99 ? "99+" : String(count);
}
</script>

<template>
  <nav
    v-show="!isKeyboardOpen"
    :aria-hidden="isKeyboardOpen ? 'true' : undefined"
    aria-label="Primary navigation"
    class="fixed bottom-0 inset-x-0 z-40 border-t border-border bg-background/90 backdrop-blur-xl px-4 py-2.5 pb-[max(0.65rem,env(safe-area-inset-bottom))] md:bottom-4 md:inset-x-auto md:left-1/2 md:-translate-x-1/2 md:w-[32rem] md:rounded-2xl md:border md:shadow-lift md:py-2.5 print:hidden"
  >
    <div class="mx-auto flex max-w-md items-end justify-between">
      <template v-for="item in items" :key="item.to">
        <NuxtLink
          v-if="item.primary"
          :to="item.to"
          class="relative flex min-w-[3.25rem] flex-col items-center gap-1 px-2"
          aria-label="Scan DropCode or QR"
        >
          <span class="-mt-5 grid size-11 place-items-center rounded-2xl bg-primary text-primary-foreground shadow-lift ring-4 ring-background transition-transform active:scale-95">
            <component :is="item.icon" class="size-5" :stroke-width="2.5" aria-hidden="true" />
          </span>
          <span
            :class="
              cn(
                'whitespace-nowrap text-[10px] font-semibold tracking-wide',
                isActive(item.to, item.exact, item.matchPrefixes) ? 'text-primary' : 'text-muted-foreground',
              )
            "
          >
            {{ item.label }}
          </span>
        </NuxtLink>

        <NuxtLink
          v-else
          :to="item.to"
          :aria-label="
            item.badge > 0
              ? `${item.label}, ${item.badge} unread notification${item.badge === 1 ? '' : 's'}`
              : item.label
          "
          :class="
            cn(
              'theme-motion relative flex min-h-11 min-w-[3.25rem] flex-col items-center justify-center gap-1 rounded-xl px-2 py-1',
              isActive(item.to, item.exact, item.matchPrefixes)
                ? 'text-primary'
                : 'text-muted-foreground hover:text-foreground',
            )
          "
        >
          <span class="relative inline-flex items-center justify-center">
            <component
              :is="item.icon"
              class="size-5"
              :stroke-width="isActive(item.to, item.exact, item.matchPrefixes) ? 2.4 : 2"
              aria-hidden="true"
            />
            <span
              v-if="item.badge > 0"
              class="absolute -top-1.5 -right-2.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold leading-none text-white tabular-nums ring-2 ring-background shadow-sm"
            >
              {{ formatBadge(item.badge) }}
            </span>
            <Lock
              v-else-if="item.locked"
              class="absolute -top-1 -right-2 size-2.5 text-muted-foreground/80"
              aria-hidden="true"
            />
          </span>
          <span class="whitespace-nowrap text-[10px] font-medium tracking-wide">
            {{ item.label }}
          </span>
        </NuxtLink>
      </template>
    </div>
  </nav>
</template>
