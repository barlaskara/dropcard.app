<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import {
  Building2,
  Clock,
  FileCode2,
  Fingerprint,
  LayoutDashboard,
  Loader2,
  LogOut,
  Mail,
  MapPin,
  Menu,
  MessageSquare,
  Monitor,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  ScrollText,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sun,
  Users,
  X,
} from "lucide-vue-next";
import {
  DialogContent,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
  VisuallyHidden,
} from "reka-ui";
import ConsoleStatusBadge from "~/components/console/ConsoleStatusBadge.vue";
import OfflineIndicator from "~/components/matchbox/OfflineIndicator.vue";
import { useConsoleSession } from "~/composables/useConsoleSession";
import { useConsoleTheme } from "~/composables/useConsoleTheme";
import { cn } from "~~/shared/utils";

const SIDEBAR_STORAGE_KEY = "dropnote.console_sidebar.v1";

const route = useRoute();
const { admin, initialized, loading, isSuperAdmin, ensureSession, signOut } = useConsoleSession();
const { preference, initConsoleTheme, setConsoleTheme, cycleConsoleTheme } = useConsoleTheme();

const collapsed = ref(false);
const mobileOpen = ref(false);

interface NavItem {
  to: string;
  label: string;
  icon: unknown;
  exact?: boolean;
  superAdminOnly?: boolean;
}

interface NavGroup {
  label: string;
  superAdminOnly?: boolean;
  items: NavItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: "Overview",
    items: [
      { to: "/console", label: "Overview", icon: LayoutDashboard, exact: true },
    ],
  },
  {
    label: "Moderation",
    items: [
      { to: "/console/users", label: "Users", icon: Users },
      { to: "/console/safety", label: "Abuse Reports", icon: ShieldAlert },
      { to: "/console/hosts", label: "Host Venues", icon: Building2 },
      { to: "/console/spaces", label: "Venue Spaces", icon: MapPin },
      { to: "/console/open-feed", label: "Open Space", icon: MessageSquare },
      { to: "/console/airnotes", label: "AirNotes", icon: MapPin },
    ],
  },
  {
    label: "Email & Automation",
    superAdminOnly: true,
    items: [
      { to: "/console/email/settings", label: "SMTP & Delivery", icon: Mail },
      { to: "/console/email/templates", label: "Templates", icon: FileCode2 },
      { to: "/console/email/send", label: "Send Email", icon: Send },
      { to: "/console/jobs", label: "Scheduled Jobs", icon: Clock },
    ],
  },
  {
    label: "Security & Access",
    items: [
      { to: "/console/audit", label: "Audit Log", icon: ScrollText, superAdminOnly: true },
      { to: "/console/operators", label: "Operators", icon: ShieldCheck, superAdminOnly: true },
      { to: "/console/account", label: "My Passkeys", icon: Fingerprint },
    ],
  },
];

const visibleGroups = computed(() =>
  NAV_GROUPS.filter((g) => !g.superAdminOnly || isSuperAdmin.value)
    .map((g) => ({
      ...g,
      items: g.items.filter((item) => !item.superAdminOnly || isSuperAdmin.value),
    }))
    .filter((g) => g.items.length > 0),
);

function isActive(item: NavItem): boolean {
  if (item.exact) return route.path === item.to;
  return route.path === item.to || route.path.startsWith(`${item.to}/`);
}

const BREADCRUMB_LABELS: Record<string, string> = {
  users: "Users",
  safety: "Abuse Reports",
  hosts: "Host Venues",
  spaces: "Venue Spaces",
  "open-feed": "Open Space",
  airnotes: "AirNotes",
  email: "Email",
  settings: "SMTP & Delivery",
  templates: "Templates",
  send: "Send Email",
  jobs: "Scheduled Jobs",
  audit: "Audit Log",
  operators: "Operators",
  account: "My Passkeys",
};

const breadcrumbs = computed(() => {
  const parts = route.path
    .replace(/^\/console\/?/, "")
    .split("/")
    .filter(Boolean);
  if (parts.length === 0) return ["Overview"];
  return parts.map((p) => BREADCRUMB_LABELS[p] ?? p);
});

function toggleSidebar() {
  collapsed.value = !collapsed.value;
  if (import.meta.client && typeof localStorage !== "undefined") {
    try {
      localStorage.setItem(SIDEBAR_STORAGE_KEY, collapsed.value ? "1" : "0");
    } catch {
      // ignore
    }
  }
}

watch(
  () => route.fullPath,
  () => {
    mobileOpen.value = false;
  },
);

onMounted(() => {
  initConsoleTheme();
  try {
    collapsed.value = localStorage.getItem(SIDEBAR_STORAGE_KEY) === "1";
  } catch {
    // ignore
  }
  void ensureSession();
});
</script>

<template>
  <div class="flex min-h-screen bg-background font-sans text-foreground">
    <ClientOnly>
      <OfflineIndicator />
    </ClientOnly>

    <!-- Desktop Sidebar -->
    <aside
      :class="
        cn(
          'sticky top-0 hidden h-screen shrink-0 flex-col border-r border-border bg-card transition-[width] duration-150 lg:flex',
          collapsed ? 'w-16' : 'w-60',
        )
      "
    >
      <div class="flex h-14 items-center justify-between border-b border-border px-3">
        <NuxtLink
          to="/console"
          class="flex min-w-0 items-center gap-2 overflow-hidden"
        >
          <span class="grid size-8 shrink-0 place-items-center rounded-lg bg-primary/15 text-primary">
            <ShieldAlert class="size-4" aria-hidden="true" />
          </span>
          <span v-if="!collapsed" class="truncate font-display text-sm font-bold tracking-tight text-foreground">
            DropNote Console
          </span>
        </NuxtLink>
        <button
          type="button"
          :aria-label="collapsed ? 'Expand sidebar' : 'Collapse sidebar'"
          class="rounded-md p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground"
          @click="toggleSidebar"
        >
          <PanelLeftOpen v-if="collapsed" class="size-4" aria-hidden="true" />
          <PanelLeftClose v-else class="size-4" aria-hidden="true" />
        </button>
      </div>

      <nav aria-label="Admin Console" class="flex-1 space-y-5 overflow-y-auto px-2.5 py-4">
        <div v-for="group in visibleGroups" :key="group.label" class="space-y-1">
          <p
            v-if="!collapsed"
            class="px-2.5 pb-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground"
          >
            {{ group.label }}
          </p>
          <NuxtLink
            v-for="item in group.items"
            :key="item.to"
            :to="item.to"
            :title="collapsed ? item.label : undefined"
            :class="
              cn(
                'theme-motion flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium',
                isActive(item)
                  ? 'bg-accent text-accent-foreground font-semibold'
                  : 'text-muted-foreground hover:bg-secondary hover:text-foreground',
                collapsed && 'justify-center px-0',
              )
            "
          >
            <component :is="item.icon" class="size-4 shrink-0" aria-hidden="true" />
            <span v-if="!collapsed" class="truncate">{{ item.label }}</span>
          </NuxtLink>
        </div>
      </nav>

      <div class="space-y-3 border-t border-border p-3">
        <div v-if="!collapsed && admin" class="space-y-1 px-1">
          <p class="truncate text-xs font-medium text-foreground">{{ admin.email }}</p>
          <ConsoleStatusBadge :status="admin.role" />
        </div>

        <div
          v-if="!collapsed"
          role="group"
          aria-label="Console theme"
          class="grid grid-cols-3 gap-1 rounded-lg border border-border bg-secondary/60 p-0.5 text-[11px]"
        >
          <button
            v-for="opt in [
              { id: 'system', label: 'Sys', icon: Monitor },
              { id: 'light', label: 'Light', icon: Sun },
              { id: 'dark', label: 'Dark', icon: Moon },
            ]"
            :key="opt.id"
            type="button"
            :aria-pressed="preference === opt.id"
            :class="
              cn(
                'flex items-center justify-center gap-1 rounded-md py-1 font-medium',
                preference === opt.id
                  ? 'bg-card text-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground',
              )
            "
            @click="setConsoleTheme(opt.id as 'system' | 'light' | 'dark')"
          >
            <component :is="opt.icon" class="size-3" aria-hidden="true" />
            <span>{{ opt.label }}</span>
          </button>
        </div>

        <button
          type="button"
          :class="
            cn(
              'theme-motion flex w-full items-center gap-2 rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground',
              collapsed && 'justify-center px-0',
            )
          "
          @click="signOut"
        >
          <LogOut class="size-3.5 shrink-0" aria-hidden="true" />
          <span v-if="!collapsed">Sign out</span>
        </button>
      </div>
    </aside>

    <!-- Mobile Slide-Over Navigation Drawer -->
    <DialogRoot :open="mobileOpen" @update:open="mobileOpen = $event">
      <DialogPortal>
        <DialogOverlay class="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs lg:hidden" />
        <DialogContent
          :aria-describedby="undefined"
          class="fixed inset-y-0 left-0 z-50 flex w-72 max-w-[85vw] flex-col border-r border-border bg-card text-foreground shadow-lift outline-none lg:hidden"
        >
          <VisuallyHidden as-child>
            <DialogTitle>Admin Console Navigation</DialogTitle>
          </VisuallyHidden>
          <div class="flex h-14 items-center justify-between border-b border-border px-4">
            <div class="flex items-center gap-2">
              <span class="grid size-8 place-items-center rounded-lg bg-primary/15 text-primary">
                <ShieldAlert class="size-4" aria-hidden="true" />
              </span>
              <span class="font-display text-sm font-bold">DropNote Console</span>
            </div>
            <button
              type="button"
              aria-label="Close navigation"
              class="rounded-md p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground"
              @click="mobileOpen = false"
            >
              <X class="size-4" aria-hidden="true" />
            </button>
          </div>
          <nav aria-label="Admin Console Mobile" class="flex-1 space-y-5 overflow-y-auto px-3 py-4">
            <div v-for="group in visibleGroups" :key="group.label" class="space-y-1">
              <p class="px-2.5 pb-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                {{ group.label }}
              </p>
              <NuxtLink
                v-for="item in group.items"
                :key="item.to"
                :to="item.to"
                :class="
                  cn(
                    'flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium',
                    isActive(item)
                      ? 'bg-accent text-accent-foreground font-semibold'
                      : 'text-muted-foreground hover:bg-secondary hover:text-foreground',
                  )
                "
              >
                <component :is="item.icon" class="size-4 shrink-0" aria-hidden="true" />
                <span>{{ item.label }}</span>
              </NuxtLink>
            </div>
          </nav>
          <div class="space-y-3 border-t border-border p-3">
            <div v-if="admin" class="space-y-1 px-1">
              <p class="truncate text-xs font-medium text-foreground">{{ admin.email }}</p>
              <ConsoleStatusBadge :status="admin.role" />
            </div>
            <button
              type="button"
              class="flex w-full items-center justify-center gap-2 rounded-lg border border-border bg-background px-3 py-2 text-xs font-medium text-muted-foreground hover:text-foreground"
              @click="signOut"
            >
              <LogOut class="size-3.5" aria-hidden="true" />
              <span>Sign out</span>
            </button>
          </div>
        </DialogContent>
      </DialogPortal>
    </DialogRoot>

    <!-- Main Column -->
    <div class="flex min-w-0 flex-1 flex-col">
      <header class="sticky top-0 z-20 flex h-14 items-center justify-between gap-3 border-b border-border bg-card/90 px-4 backdrop-blur sm:px-6">
        <div class="flex min-w-0 items-center gap-2">
          <button
            type="button"
            aria-label="Open navigation"
            class="rounded-md p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground lg:hidden"
            @click="mobileOpen = true"
          >
            <Menu class="size-5" aria-hidden="true" />
          </button>
          <nav aria-label="Breadcrumb" class="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
            <NuxtLink to="/console" class="hover:text-foreground">Console</NuxtLink>
            <template v-for="(crumb, idx) in breadcrumbs" :key="`${crumb}-${idx}`">
              <span aria-hidden="true">/</span>
              <span
                :class="
                  cn(
                    'truncate',
                    idx === breadcrumbs.length - 1 ? 'font-semibold text-foreground' : '',
                  )
                "
              >
                {{ crumb }}
              </span>
            </template>
          </nav>
        </div>

        <div class="flex shrink-0 items-center gap-2">
          <button
            type="button"
            :title="`Theme: ${preference} (click to switch)`"
            class="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-background px-2.5 text-xs font-medium text-muted-foreground hover:text-foreground"
            @click="cycleConsoleTheme"
          >
            <Monitor v-if="preference === 'system'" class="size-3.5" aria-hidden="true" />
            <Sun v-else-if="preference === 'light'" class="size-3.5" aria-hidden="true" />
            <Moon v-else class="size-3.5" aria-hidden="true" />
            <span class="hidden capitalize sm:inline">{{ preference }}</span>
          </button>
          <NuxtLink
            v-if="admin"
            to="/console/account"
            class="hidden items-center gap-1.5 rounded-lg border border-border bg-background px-2.5 py-1 text-xs font-medium text-foreground hover:bg-secondary sm:inline-flex"
          >
            <Fingerprint class="size-3.5 text-primary" aria-hidden="true" />
            <span class="max-w-[160px] truncate">{{ admin.email }}</span>
          </NuxtLink>
        </div>
      </header>

      <main class="flex-1 overflow-x-hidden px-4 py-6 sm:px-6 lg:px-8">
        <div class="mx-auto max-w-6xl">
          <div
            v-if="(!initialized || loading) && !admin"
            class="flex items-center justify-center gap-2 py-20 text-sm text-muted-foreground"
          >
            <Loader2 class="size-4 animate-spin text-primary" aria-hidden="true" />
            <span>Verifying operator session…</span>
          </div>
          <slot v-else-if="admin" />
        </div>
      </main>
    </div>
  </div>
</template>
