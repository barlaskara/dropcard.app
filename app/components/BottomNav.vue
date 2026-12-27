<script setup lang="ts">
import { computed } from "vue";
import { cn, UiBottomNav, type BottomNavItem } from "@dropnote/ui";
import { Orbit, Lock, Feather, MessagesSquare, ScanLine, UserRound } from "lucide-vue-next";
import { useAuthed } from "~/composables/useAuthed";
import { useMobileKeyboard } from "~/composables/useMobileKeyboard";
import { useNotifications } from "~/composables/useNotifications";

const route = useRoute();
const { chatNavBadgeCount } = useNotifications();
const { authed, ready: authReady, canAccessRadarSpaces } = useAuthed();
const { isKeyboardOpen } = useMobileKeyboard();

function isActivePath(to: string, exact: boolean, matchPrefixes?: string[]) {
  const pathname = route.path;
  if (matchPrefixes?.length) {
    return (
      (exact ? pathname === to : pathname === to || pathname.startsWith(`${to}/`)) ||
      matchPrefixes.some((p) => pathname === p || pathname.startsWith(`${p}/`))
    );
  }
  if (exact) return pathname === to;
  return pathname === to || pathname.startsWith(`${to}/`);
}

const items = computed<BottomNavItem[]>(() => [
  {
    id: "drop",
    href: "/",
    label: "Drop",
    icon: ScanLine,
    active: isActivePath("/", true, ["/drop", "/scan"]),
    badge: 0,
    primary: false,
    locked: false,
    ariaLabel: "Drop or Scan a Note",
  },
  {
    id: "airnotes",
    href: "/airnotes",
    label: "AirNotes",
    icon: Feather,
    active: isActivePath("/airnotes", false),
    badge: 0,
    primary: false,
    locked: false,
  },
  {
    id: "radar",
    href: "/radar",
    label: "Radar",
    icon: Orbit,
    active: isActivePath("/radar", false, ["/spaces", "/host"]),
    badge: 0,
    primary: false,
    locked: canAccessRadarSpaces.value ? (authReady.value && !authed.value) : false,
  },
  {
    id: "chats",
    href: "/chats",
    label: "Chats",
    icon: MessagesSquare,
    active: isActivePath("/chats", false, ["/chat"]),
    badge: chatNavBadgeCount.value,
    primary: false,
    locked: false,
    ariaLabel:
      chatNavBadgeCount.value > 0
        ? `Chats, ${chatNavBadgeCount.value} unread notification${chatNavBadgeCount.value === 1 ? "" : "s"}`
        : "Chats",
  },
  {
    id: "profile",
    href: "/profile",
    label: "Profile",
    icon: UserRound,
    active: isActivePath("/profile", false),
    badge: 0,
    primary: false,
    locked: false,
  },
]);
</script>

<template>
  <UiBottomNav :items="items" :hidden="isKeyboardOpen">
    <template #link="{ item, badgeText }">
      <NuxtLink
        v-if="item.primary"
        :to="item.href"
        class="relative flex min-w-[3.25rem] flex-col items-center gap-1 px-2"
        :aria-label="item.ariaLabel ?? item.label"
      >
        <span class="relative -mt-5 grid size-11 place-items-center rounded-2xl bg-primary text-primary-foreground shadow-lift ring-4 ring-background transition-transform active:scale-95">
          <component :is="item.icon" class="size-5" :stroke-width="2.5" aria-hidden="true" />
          <Lock
            v-if="item.locked"
            class="absolute -top-1 -right-1 size-3.5 rounded-full bg-background p-0.5 text-muted-foreground shadow-sm"
            aria-hidden="true"
          />
        </span>
        <span
          :class="
            cn(
              'whitespace-nowrap text-[10px] font-semibold tracking-wide',
              item.active ? 'text-primary' : 'text-muted-foreground',
            )
          "
        >
          {{ item.label }}
        </span>
      </NuxtLink>

      <NuxtLink
        v-else
        :to="item.href"
        :aria-label="item.ariaLabel ?? item.label"
        :class="
          cn(
            'theme-motion relative flex min-h-11 min-w-[3.25rem] flex-col items-center justify-center gap-1 rounded-xl px-2 py-1',
            item.active ? 'text-primary' : 'text-muted-foreground hover:text-foreground',
          )
        "
      >
        <span class="relative inline-flex items-center justify-center">
          <component
            :is="item.icon"
            class="size-5"
            :stroke-width="item.active ? 2.4 : 2"
            aria-hidden="true"
          />
          <span
            v-if="(item.badge ?? 0) > 0"
            class="absolute -top-1.5 -right-2.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold leading-none text-white tabular-nums ring-2 ring-background shadow-sm"
          >
            {{ badgeText }}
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
  </UiBottomNav>
</template>
