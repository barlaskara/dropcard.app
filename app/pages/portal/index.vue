<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import type {
  AuthPasskeySummaryDto,
  HostBusinessTypeDto,
  HostOrganizationDto,
  HostPlanTierDto,
  HostPortalUserDto,
  RadarPoolSummaryDto,
  SpaceFeedModerationActionDto,
  SpaceFeedPostDto,
} from "@dropnote/contracts";
import {
  Building2,
  Check,
  Eraser,
  EyeOff,
  Fingerprint,
  Loader2,
  LogOut,
  MapPin,
  MessageSquare,
  Pause,
  Pencil,
  Pin,
  Play,
  Plus,
  Printer,
  ShieldAlert,
  ShieldCheck,
  TicketPercent,
  Trash2,
} from "lucide-vue-next";
import { toast } from "vue-sonner";
import { apiClient } from "~/adapters/web/apiClient";
import { isWebAuthnPasskeySupported } from "~/adapters/web/authClient";
import { hostAuthClient } from "~/adapters/web/hostAuthClient";
import PasskeyListManager from "~/components/auth/PasskeyListManager.vue";
import VenueLocationPicker from "~/components/location/VenueLocationPicker.vue";
import { formatCoordsShort } from "~/features/location/geo";
import { sanitizeErrorMessage } from "~/utils/sanitize-error";
import { cn } from "~~/shared/utils";

definePageMeta({
  layout: "minimal",
});

useSeoMeta({
  title: "Host Portal — DropNote",
  robots: "noindex",
});

const loading = ref(true);
const user = ref<HostPortalUserDto | null>(null);
const organization = ref<HostOrganizationDto | null>(null);
const spaces = ref<RadarPoolSummaryDto[]>([]);
const hostPasskeys = ref<AuthPasskeySummaryDto[]>([]);
const loadingPasskeys = ref(false);
const passkeyBusy = ref(false);
const passkeyError = ref<string | null>(null);
const passkeySupported = ref(false);
const tab = ref<"spaces" | "business" | "account">("spaces");

// Business org form
const bizName = ref("");
const bizType = ref<HostBusinessTypeDto>("cafe");
const bizAddress = ref("");
const bizCity = ref("");
const bizCountry = ref("CH");
const bizWebsite = ref("");
const bizPhone = ref("");
const bizTaxId = ref("");
const bizPlan = ref<HostPlanTierDto>("starter");
const bizPosProvider = ref("");
const bizErpRef = ref("");
const savingOrg = ref(false);

// Create space form
const showCreateSpace = ref(false);
const spaceCode = ref("");
const spaceName = ref("");
const spaceCategory = ref<HostBusinessTypeDto>("cafe");
const spaceDesc = ref("");
const spaceLat = ref<number | null>(null);
const spaceLng = ref<number | null>(null);
const spaceRadiusM = ref<number>(300);
const spaceDiscoverableOnMap = ref(true);
const spacePreapproval = ref(false);
const spaceTtlMin = ref<number>(180);
const savingSpace = ref(false);

// Edit existing space inline form
const editingShortId = ref<string | null>(null);
const editName = ref("");
const editCategory = ref<HostBusinessTypeDto>("cafe");
const editDesc = ref("");
const editLat = ref<number | null>(null);
const editLng = ref<number | null>(null);
const editRadiusM = ref<number>(300);
const editDiscoverable = ref(true);
const editPreapproval = ref(false);
const editFeedPaused = ref(false);
const editTtlMin = ref<number>(180);
const savingEdit = ref(false);

const BUSINESS_TYPES: Array<{ id: HostBusinessTypeDto; label: string }> = [
  { id: "cafe", label: "Café" },
  { id: "bar", label: "Bar / Lounge" },
  { id: "university", label: "University / Campus" },
  { id: "festival", label: "Festival / Event" },
  { id: "coworking", label: "Coworking" },
  { id: "library", label: "Library" },
  { id: "event", label: "Event" },
  { id: "other", label: "Other" },
];

function asHostBusinessType(raw: string | null | undefined): HostBusinessTypeDto {
  return BUSINESS_TYPES.some((t) => t.id === raw) ? (raw as HostBusinessTypeDto) : "cafe";
}

// Selected space inline feed moderation + promo add
const activeFeedShortId = ref<string | null>(null);
const feedPosts = ref<SpaceFeedPostDto[]>([]);
const loadingFeed = ref(false);

const promoTargetShortId = ref<string | null>(null);
const promoTitle = ref("Matched Pair Perk");
const promoDiscount = ref("20% OFF");
const promoCode = ref("PAIR20");
const promoTerms = ref("Show matched DropNote screen at the counter.");

function hydrateOrgForm(org: HostOrganizationDto) {
  bizName.value = org.businessName;
  bizType.value = org.businessType;
  bizAddress.value = org.addressLine ?? "";
  bizCity.value = org.city ?? "";
  bizCountry.value = org.country;
  bizWebsite.value = org.websiteUrl ?? "";
  bizPhone.value = org.contactPhone ?? "";
  bizTaxId.value = org.taxOrRegId ?? "";
  bizPlan.value = org.planTier;
  bizPosProvider.value = org.posProvider ?? "";
  bizErpRef.value = org.erpExternalRef ?? "";
}

async function loadAll() {
  loading.value = true;
  try {
    const sess = await apiClient.hostPortal.session();
    if (!sess.authenticated || !sess.user) {
      await navigateTo("/portal/auth", { replace: true });
      return;
    }
    user.value = sess.user;
    passkeySupported.value = isWebAuthnPasskeySupported();
    const [res, pkRes] = await Promise.all([
      apiClient.hostPortal.listSpaces(),
      hostAuthClient.listPasskeys(),
    ]);
    organization.value = res.organization;
    spaces.value = res.spaces;
    if (!pkRes.error) {
      hostPasskeys.value = pkRes.data ?? [];
    }
    if (res.organization) {
      hydrateOrgForm(res.organization);
    } else {
      tab.value = "business";
    }
  } catch (e) {
    toast.error(sanitizeErrorMessage(e, "Could not load Host Portal."));
  } finally {
    loading.value = false;
  }
}

async function saveBusinessProfile() {
  if (savingOrg.value) return;
  savingOrg.value = true;
  try {
    const res = await apiClient.hostPortal.upsertOrg({
      businessName: bizName.value.trim(),
      businessType: bizType.value,
      addressLine: bizAddress.value.trim() || null,
      city: bizCity.value.trim() || null,
      country: bizCountry.value.trim() || "CH",
      websiteUrl: bizWebsite.value.trim() || null,
      contactPhone: bizPhone.value.trim() || null,
      taxOrRegId: bizTaxId.value.trim() || null,
      planTier: bizPlan.value,
      posProvider: bizPosProvider.value.trim() || null,
      erpExternalRef: bizErpRef.value.trim() || null,
    });
    organization.value = res.organization;
    hydrateOrgForm(res.organization);
    toast.success("Business profile saved.");
    tab.value = "spaces";
  } catch (e) {
    toast.error(sanitizeErrorMessage(e, "Could not save business profile."));
  } finally {
    savingOrg.value = false;
  }
}

async function createSpace() {
  if (savingSpace.value) return;
  savingSpace.value = true;
  try {
    const res = await apiClient.hostPortal.createSpace({
      shortId: spaceCode.value.trim().toLowerCase(),
      name: spaceName.value.trim(),
      category: spaceCategory.value,
      description: spaceDesc.value.trim(),
      lat: spaceLat.value,
      lng: spaceLng.value,
      radiusM: spaceRadiusM.value,
      discoverableOnMap: spaceDiscoverableOnMap.value,
      requirePreapproval: spacePreapproval.value,
      checkinTtlMinutes: spaceTtlMin.value,
    });
    spaces.value = [res.pool, ...spaces.value];
    showCreateSpace.value = false;
    spaceCode.value = "";
    spaceName.value = "";
    spaceDesc.value = "";
    spaceLat.value = null;
    spaceLng.value = null;
    spaceDiscoverableOnMap.value = true;
    toast.success(`Space "${res.pool.name}" is live.`);
  } catch (e) {
    toast.error(sanitizeErrorMessage(e, "Could not create Space."));
  } finally {
    savingSpace.value = false;
  }
}

function startEditSpace(sp: RadarPoolSummaryDto) {
  if (editingShortId.value === sp.id) {
    editingShortId.value = null;
    return;
  }
  editingShortId.value = sp.id;
  editName.value = sp.name;
  editCategory.value = asHostBusinessType(sp.category);
  editDesc.value = sp.blurb;
  editLat.value = sp.lat ?? null;
  editLng.value = sp.lng ?? null;
  editRadiusM.value = sp.radiusM ?? 300;
  editDiscoverable.value = sp.discoverableOnMap !== false;
  editPreapproval.value = Boolean(sp.requirePreapproval);
  editFeedPaused.value = Boolean(sp.feedPaused);
  editTtlMin.value = sp.checkinTtlMinutes ?? 180;
}

async function saveSpaceEdit() {
  if (!editingShortId.value || savingEdit.value) return;
  savingEdit.value = true;
  try {
    const res = await apiClient.hostPortal.updateSpaceSettings({
      shortId: editingShortId.value,
      name: editName.value.trim(),
      category: editCategory.value,
      description: editDesc.value.trim(),
      lat: editLat.value,
      lng: editLng.value,
      radiusM: editRadiusM.value,
      discoverableOnMap: editDiscoverable.value,
      requirePreapproval: editPreapproval.value,
      feedPaused: editFeedPaused.value,
      checkinTtlMinutes: editTtlMin.value,
    });
    spaces.value = spaces.value.map((s) => (s.id === res.pool.id ? res.pool : s));
    editingShortId.value = null;
    toast.success(`Updated "${res.pool.name}".`);
  } catch (e) {
    toast.error(sanitizeErrorMessage(e, "Could not update Space."));
  } finally {
    savingEdit.value = false;
  }
}

async function toggleSpace(sp: RadarPoolSummaryDto) {
  try {
    await apiClient.hostPortal.toggleSpace({ shortId: sp.id, active: !sp.active });
    spaces.value = spaces.value.map((s) =>
      s.id === sp.id ? { ...s, active: !sp.active, liveVisitors: !sp.active ? s.liveVisitors : 0 } : s,
    );
    toast.success(!sp.active ? `${sp.name} resumed.` : `${sp.name} paused.`);
  } catch (e) {
    toast.error(sanitizeErrorMessage(e, "Could not toggle Space."));
  }
}

async function clearSpace(sp: RadarPoolSummaryDto) {
  try {
    const res = await apiClient.hostPortal.clearSpace({ shortId: sp.id });
    spaces.value = spaces.value.map((s) => (s.id === sp.id ? { ...s, liveVisitors: 0 } : s));
    if (activeFeedShortId.value === sp.id) feedPosts.value = [];
    toast.success(`Cleared ${res.clearedCheckins} visitors and ${res.clearedPosts} posts.`);
  } catch (e) {
    toast.error(sanitizeErrorMessage(e, "Could not clear Space."));
  }
}

async function deleteSpace(sp: RadarPoolSummaryDto) {
  try {
    await apiClient.hostPortal.deleteSpace({ shortId: sp.id });
    spaces.value = spaces.value.filter((s) => s.id !== sp.id);
    if (activeFeedShortId.value === sp.id) activeFeedShortId.value = null;
    toast.success(`${sp.name} deleted.`);
  } catch (e) {
    toast.error(sanitizeErrorMessage(e, "Could not delete Space."));
  }
}

async function openSpaceFeed(shortId: string) {
  if (activeFeedShortId.value === shortId) {
    activeFeedShortId.value = null;
    return;
  }
  activeFeedShortId.value = shortId;
  loadingFeed.value = true;
  try {
    const res = await apiClient.hostPortal.listFeed({ shortId, includePending: true });
    feedPosts.value = res.posts;
  } catch (e) {
    toast.error(sanitizeErrorMessage(e, "Could not load Space feed."));
  } finally {
    loadingFeed.value = false;
  }
}

async function moderatePost(action: SpaceFeedModerationActionDto, targetId: string) {
  if (!activeFeedShortId.value) return;
  try {
    await apiClient.hostPortal.moderateFeed({
      shortId: activeFeedShortId.value,
      action,
      targetId,
    });
    await loadFeedOnly(activeFeedShortId.value);
  } catch (e) {
    toast.error(sanitizeErrorMessage(e, "Moderation action failed."));
  }
}

async function loadFeedOnly(shortId: string) {
  const res = await apiClient.hostPortal.listFeed({ shortId, includePending: true });
  feedPosts.value = res.posts;
}

async function savePromo(shortId: string) {
  try {
    await apiClient.hostPortal.upsertOffer({
      shortId,
      offer: {
        title: promoTitle.value.trim(),
        discountLabel: promoDiscount.value.trim(),
        code: promoCode.value.trim().toUpperCase(),
        terms: promoTerms.value.trim(),
        active: true,
        triggerType: "pair_match",
      },
    });
    promoTargetShortId.value = null;
    await loadAll();
    toast.success("Promo offer saved.");
  } catch (e) {
    toast.error(sanitizeErrorMessage(e, "Could not save promo offer."));
  }
}

async function loadHostPasskeys() {
  loadingPasskeys.value = true;
  passkeyError.value = null;
  try {
    const res = await hostAuthClient.listPasskeys();
    if (res.error) throw new Error(res.error.message);
    hostPasskeys.value = res.data ?? [];
    if (user.value) {
      user.value = {
        ...user.value,
        hasPasskey: hostPasskeys.value.length > 0,
        passkeyCount: hostPasskeys.value.length,
      };
    }
  } catch (e) {
    passkeyError.value = sanitizeErrorMessage(e, "Could not load Host Passkeys.");
  } finally {
    loadingPasskeys.value = false;
  }
}

async function enrollHostPasskey() {
  if (passkeyBusy.value) return;
  passkeyBusy.value = true;
  passkeyError.value = null;
  try {
    const res = await hostAuthClient.addPasskey();
    if (res.error) {
      throw new Error(res.error.message);
    }
    toast.success("Host Passkey registered.");
    await loadHostPasskeys();
  } catch (e) {
    passkeyError.value = sanitizeErrorMessage(e, "Could not add Host Passkey.");
  } finally {
    passkeyBusy.value = false;
  }
}

async function renameHostPasskey(id: string, name: string) {
  if (passkeyBusy.value) return;
  passkeyBusy.value = true;
  passkeyError.value = null;
  try {
    const res = await hostAuthClient.updatePasskey(id, name);
    if (res.error) throw new Error(res.error.message);
    const savedName = res.data?.passkey?.name ?? name;
    hostPasskeys.value = hostPasskeys.value.map((p) =>
      p.id === id ? { ...p, name: savedName } : p,
    );
    toast.success("Host Passkey renamed.");
  } catch (e) {
    passkeyError.value = sanitizeErrorMessage(e, "Could not rename Host Passkey.");
  } finally {
    passkeyBusy.value = false;
  }
}

async function deleteHostPasskey(id: string) {
  if (passkeyBusy.value) return;
  passkeyBusy.value = true;
  passkeyError.value = null;
  try {
    const res = await hostAuthClient.deletePasskey(id);
    if (res.error) throw new Error(res.error.message);
    hostPasskeys.value = hostPasskeys.value.filter((p) => p.id !== id);
    if (user.value) {
      user.value = {
        ...user.value,
        hasPasskey: hostPasskeys.value.length > 0,
        passkeyCount: hostPasskeys.value.length,
      };
    }
    toast.success("Host Passkey removed.");
  } catch (e) {
    passkeyError.value = sanitizeErrorMessage(e, "Could not remove Host Passkey.");
  } finally {
    passkeyBusy.value = false;
  }
}

async function signOutPortal() {
  await hostAuthClient.signOut();
  await navigateTo("/portal/auth", { replace: true });
}

const verificationBadge = computed(() => {
  const st = organization.value?.verificationStatus;
  if (st === "verified") {
    return {
      label: "Verified Venue",
      cls: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30",
    };
  }
  if (st === "suspended") {
    return {
      label: "Suspended",
      cls: "bg-destructive/15 text-destructive border-destructive/30",
    };
  }
  return {
    label: "Active · Pending Review",
    cls: "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30",
  };
});

onMounted(() => {
  void loadAll();
});
</script>

<template>
  <main class="mx-auto max-w-4xl px-4 pt-14 pb-6 sm:px-6 lg:pt-6">
    <div v-if="loading" class="surface-card flex items-center justify-center gap-2 p-10 text-sm text-muted-foreground">
      <Loader2 class="size-4 animate-spin text-primary" aria-hidden="true" />
      <span>Loading Host Portal…</span>
    </div>

    <div v-else class="space-y-5">
      <!-- Top Bar -->
      <header class="surface-card flex flex-wrap items-center justify-between gap-3 p-4">
        <div class="space-y-1">
          <div class="flex flex-wrap items-center gap-2">
            <span class="inline-flex items-center gap-1.5 font-display text-xs font-bold uppercase tracking-[0.18em] text-primary">
              <Building2 class="size-3.5" aria-hidden="true" />
              DropNote Host Portal
            </span>
            <span
              v-if="organization"
              :class="cn('inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold', verificationBadge.cls)"
            >
              <ShieldCheck v-if="organization.verificationStatus === 'verified'" class="size-3" aria-hidden="true" />
              <ShieldAlert v-else class="size-3" aria-hidden="true" />
              {{ verificationBadge.label }}
            </span>
            <span
              v-if="organization"
              class="rounded-full border border-border bg-secondary px-2 py-0.5 text-[10px] font-bold uppercase text-secondary-foreground"
            >
              {{ organization.planTier }} · {{ organization.subscriptionStatus }}
            </span>
          </div>
          <h1 class="font-display text-xl font-bold text-foreground">
            {{ organization?.businessName || user?.email }}
          </h1>
        </div>

        <div class="flex items-center gap-2">
          <NuxtLink
            to="/print"
            class="theme-motion inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-border bg-secondary px-3 text-xs font-semibold text-secondary-foreground"
          >
            <Printer class="size-3.5" aria-hidden="true" />
            <span>Print Kit</span>
          </NuxtLink>
          <button
            type="button"
            class="theme-motion inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-border bg-background px-3 text-xs font-semibold text-muted-foreground hover:text-foreground"
            @click="signOutPortal"
          >
            <LogOut class="size-3.5" aria-hidden="true" />
            <span>Sign out</span>
          </button>
        </div>
      </header>

      <!-- Tabs -->
      <nav class="grid grid-cols-3 gap-1 rounded-2xl border border-border bg-secondary p-1 text-xs font-semibold">
        <button
          type="button"
          :class="cn('min-h-9 rounded-xl px-2', tab === 'spaces' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground')"
          @click="tab = 'spaces'"
        >
          Spaces ({{ spaces.length }})
        </button>
        <button
          type="button"
          :class="cn('min-h-9 rounded-xl px-2', tab === 'business' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground')"
          @click="tab = 'business'"
        >
          Business &amp; Plan
        </button>
        <button
          type="button"
          :class="cn('min-h-9 rounded-xl px-2', tab === 'account' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground')"
          @click="tab = 'account'"
        >
          Account
        </button>
      </nav>

      <!-- TAB 1: Spaces & Print Kit -->
      <section v-if="tab === 'spaces'" class="space-y-4">
        <div v-if="!organization" class="surface-card space-y-2 p-6 text-center">
          <p class="text-sm font-bold text-foreground">Set up your Business Profile first</p>
          <p class="text-xs text-muted-foreground">
            Your Spaces go live immediately once your venue profile is saved. Console admins can also award a Verified Venue badge.
          </p>
          <button
            type="button"
            class="mt-2 inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-primary px-4 text-xs font-bold text-primary-foreground"
            @click="tab = 'business'"
          >
            Complete Business Profile
          </button>
        </div>

        <template v-else>
          <div class="flex items-center justify-between">
            <h2 class="font-display text-base font-bold text-foreground">Managed Venue Spaces</h2>
            <button
              type="button"
              class="theme-motion inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-primary px-3 text-xs font-bold text-primary-foreground shadow-soft"
              @click="showCreateSpace = !showCreateSpace"
            >
              <Plus class="size-3.5" aria-hidden="true" />
              <span>{{ showCreateSpace ? "Close Form" : "New Venue Space" }}</span>
            </button>
          </div>

          <!-- Create Space Form -->
          <form
            v-if="showCreateSpace"
            class="surface-card space-y-3 p-4 text-xs"
            @submit.prevent="createSpace"
          >
            <div class="grid gap-3 sm:grid-cols-2">
              <div class="space-y-1">
                <label class="font-semibold text-foreground">Space code (QR slug)</label>
                <input
                  v-model="spaceCode"
                  required
                  placeholder="barista-zurich"
                  class="min-h-9 w-full rounded-xl border border-border bg-background px-3 font-mono"
                />
              </div>
              <div class="space-y-1">
                <label class="font-semibold text-foreground">Venue display name</label>
                <input
                  v-model="spaceName"
                  required
                  placeholder="Café Barista Paradeplatz"
                  class="min-h-9 w-full rounded-xl border border-border bg-background px-3"
                />
              </div>
            </div>

            <div class="space-y-1">
              <label class="font-semibold text-foreground">Description (text-only)</label>
              <input
                v-model="spaceDesc"
                required
                placeholder="Scan at tables for live local icebreakers and pair perks."
                class="min-h-9 w-full rounded-xl border border-border bg-background px-3"
              />
            </div>

            <div class="grid gap-3 sm:grid-cols-3">
              <div class="space-y-1">
                <label class="font-semibold text-foreground">Category</label>
                <select v-model="spaceCategory" class="min-h-9 w-full rounded-xl border border-border bg-background px-3">
                  <option v-for="t in BUSINESS_TYPES" :key="t.id" :value="t.id">{{ t.label }}</option>
                </select>
              </div>
              <div class="space-y-1">
                <label class="font-semibold text-foreground">Geofence (m)</label>
                <input v-model.number="spaceRadiusM" type="number" min="50" max="5000" class="min-h-9 w-full rounded-xl border border-border bg-background px-3 font-mono" />
              </div>
              <div class="space-y-1">
                <label class="font-semibold text-foreground">Check-in TTL (min)</label>
                <input v-model.number="spaceTtlMin" type="number" min="15" max="1440" class="min-h-9 w-full rounded-xl border border-border bg-background px-3 font-mono" />
              </div>
            </div>

            <VenueLocationPicker
              v-model:lat="spaceLat"
              v-model:lng="spaceLng"
              :radius-m="spaceRadiusM"
              :venue-label="spaceName || 'New Venue'"
            />

            <div class="flex flex-col gap-1.5">
              <label class="inline-flex items-center gap-2 text-xs text-foreground">
                <input v-model="spaceDiscoverableOnMap" type="checkbox" class="accent-primary" />
                <span>Show venue pin &amp; live count on Nearby Map</span>
              </label>
              <label class="inline-flex items-center gap-2 text-xs text-foreground">
                <input v-model="spacePreapproval" type="checkbox" class="accent-primary" />
                <span>Require host pre-approval before visitor feed posts appear</span>
              </label>
            </div>

            <div class="flex justify-end">
              <button
                type="submit"
                :disabled="savingSpace"
                class="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-primary px-4 font-bold text-primary-foreground disabled:opacity-50"
              >
                <Loader2 v-if="savingSpace" class="size-3.5 animate-spin" aria-hidden="true" />
                <span>Create Venue Space</span>
              </button>
            </div>
          </form>

          <div v-if="spaces.length === 0" class="surface-card p-6 text-center text-xs text-muted-foreground">
            No venue Spaces yet — click &ldquo;New Venue Space&rdquo; to launch your first geofenced venue room.
          </div>

          <article
            v-for="sp in spaces"
            :key="sp.id"
            class="surface-card space-y-3 p-4"
          >
            <div class="flex flex-wrap items-start justify-between gap-2">
              <div>
                <div class="flex flex-wrap items-center gap-2">
                  <h3 class="font-display text-base font-bold text-foreground">{{ sp.name }}</h3>
                  <span class="rounded-md border border-border bg-secondary px-1.5 py-0.5 font-mono text-[10px]">
                    /join/{{ sp.id }}
                  </span>
                  <span
                    :class="
                      cn(
                        'rounded-full px-2 py-0.5 text-[10px] font-bold',
                        sp.active
                          ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                          : 'bg-secondary text-muted-foreground',
                      )
                    "
                  >
                    {{ sp.active ? `${sp.liveVisitors ?? 0} live` : "Paused" }}
                  </span>
                </div>
                <p class="mt-1 text-xs text-muted-foreground">{{ sp.blurb }}</p>
                <div class="mt-1.5 flex flex-wrap items-center gap-2 text-[10px] text-muted-foreground">
                  <span class="rounded bg-secondary px-1.5 py-0.5 font-semibold uppercase">
                    {{ sp.category }}
                  </span>
                  <span class="font-mono tabular-nums">Geofence {{ sp.radiusM ?? 300 }}m</span>
                  <span
                    :class="
                      sp.discoverableOnMap !== false
                        ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                        : 'text-muted-foreground'
                    "
                  >
                    {{ sp.discoverableOnMap !== false ? "On Nearby Map" : "Hidden from Map" }}
                  </span>
                  <span v-if="sp.lat != null && sp.lng != null" class="font-mono tabular-nums">
                    {{ formatCoordsShort(sp.lat, sp.lng) }}
                  </span>
                  <span v-else class="font-semibold text-amber-600 dark:text-amber-400">
                    No map location set
                  </span>
                </div>
              </div>

              <div class="flex flex-wrap gap-1.5 text-[11px]">
                <button
                  type="button"
                  :class="
                    cn(
                      'inline-flex min-h-8 items-center gap-1 rounded-lg border px-2.5 font-semibold',
                      editingShortId === sp.id
                        ? 'border-primary bg-primary/15 text-primary'
                        : 'border-border bg-secondary',
                    )
                  "
                  @click="startEditSpace(sp)"
                >
                  <Pencil class="size-3" aria-hidden="true" />
                  {{ editingShortId === sp.id ? "Close Edit" : "Edit" }}
                </button>
                <button
                  type="button"
                  class="inline-flex min-h-8 items-center gap-1 rounded-lg border border-border bg-secondary px-2.5 font-semibold"
                  @click="toggleSpace(sp)"
                >
                  <Pause v-if="sp.active" class="size-3" aria-hidden="true" />
                  <Play v-else class="size-3" aria-hidden="true" />
                  {{ sp.active ? "Pause" : "Resume" }}
                </button>
                <button
                  type="button"
                  class="inline-flex min-h-8 items-center gap-1 rounded-lg border border-border bg-secondary px-2.5 font-semibold"
                  @click="clearSpace(sp)"
                >
                  <Eraser class="size-3" aria-hidden="true" />
                  Clear
                </button>
                <button
                  type="button"
                  class="inline-flex min-h-8 items-center gap-1 rounded-lg border border-border bg-secondary px-2.5 font-semibold"
                  @click="openSpaceFeed(sp.id)"
                >
                  <MessageSquare class="size-3" aria-hidden="true" />
                  Feed
                </button>
                <button
                  type="button"
                  class="inline-flex min-h-8 items-center gap-1 rounded-lg border border-border bg-secondary px-2.5 font-semibold"
                  @click="promoTargetShortId = promoTargetShortId === sp.id ? null : sp.id"
                >
                  <TicketPercent class="size-3 text-primary" aria-hidden="true" />
                  Promo ({{ sp.offers?.length ?? (sp.offer ? 1 : 0) }})
                </button>
                <button
                  type="button"
                  class="inline-flex min-h-8 items-center gap-1 rounded-lg border border-border bg-background px-2 font-semibold text-destructive"
                  @click="deleteSpace(sp)"
                >
                  <Trash2 class="size-3" aria-hidden="true" />
                </button>
              </div>
            </div>

            <!-- Inline Venue Edit Form -->
            <form
              v-if="editingShortId === sp.id"
              class="space-y-3 rounded-xl border border-primary/30 bg-secondary/20 p-3.5 text-xs"
              @submit.prevent="saveSpaceEdit"
            >
              <div class="flex items-center justify-between gap-2">
                <p class="font-display text-xs font-bold text-foreground">Edit Venue Space</p>
                <button
                  type="button"
                  class="text-[11px] font-semibold text-muted-foreground hover:text-foreground"
                  @click="editingShortId = null"
                >
                  Cancel
                </button>
              </div>

              <div class="grid gap-3 sm:grid-cols-2">
                <div class="space-y-1">
                  <label class="font-semibold text-foreground">Venue display name</label>
                  <input
                    v-model="editName"
                    required
                    maxlength="60"
                    class="min-h-9 w-full rounded-xl border border-border bg-background px-3"
                  />
                </div>
                <div class="space-y-1">
                  <label class="font-semibold text-foreground">Category</label>
                  <select v-model="editCategory" class="min-h-9 w-full rounded-xl border border-border bg-background px-3">
                    <option v-for="t in BUSINESS_TYPES" :key="t.id" :value="t.id">{{ t.label }}</option>
                  </select>
                </div>
              </div>

              <div class="space-y-1">
                <label class="font-semibold text-foreground">Description (text-only)</label>
                <input
                  v-model="editDesc"
                  required
                  maxlength="200"
                  class="min-h-9 w-full rounded-xl border border-border bg-background px-3"
                />
              </div>

              <VenueLocationPicker
                v-model:lat="editLat"
                v-model:lng="editLng"
                :radius-m="editRadiusM"
                :venue-label="editName || sp.name"
              />

              <div class="grid gap-3 sm:grid-cols-2">
                <div class="space-y-1">
                  <label class="font-semibold text-foreground">Geofence (m)</label>
                  <input v-model.number="editRadiusM" type="number" min="50" max="5000" class="min-h-9 w-full rounded-xl border border-border bg-background px-3 font-mono" />
                </div>
                <div class="space-y-1">
                  <label class="font-semibold text-foreground">Check-in TTL (min)</label>
                  <input v-model.number="editTtlMin" type="number" min="15" max="1440" class="min-h-9 w-full rounded-xl border border-border bg-background px-3 font-mono" />
                </div>
              </div>

              <div class="flex flex-col gap-1.5">
                <label class="inline-flex items-center gap-2">
                  <input v-model="editDiscoverable" type="checkbox" class="accent-primary" />
                  <span>Discoverable on Nearby Venues Map</span>
                </label>
                <label class="inline-flex items-center gap-2">
                  <input v-model="editPreapproval" type="checkbox" class="accent-primary" />
                  <span>Require host pre-approval for Space Feed posts</span>
                </label>
                <label class="inline-flex items-center gap-2">
                  <input v-model="editFeedPaused" type="checkbox" class="accent-primary" />
                  <span>Pause Space Feed posting</span>
                </label>
              </div>

              <div class="flex justify-end gap-2">
                <button
                  type="button"
                  class="min-h-9 rounded-xl border border-border bg-background px-3 font-semibold"
                  @click="editingShortId = null"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  :disabled="savingEdit"
                  class="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-primary px-4 font-bold text-primary-foreground disabled:opacity-50"
                >
                  <Loader2 v-if="savingEdit" class="size-3.5 animate-spin" aria-hidden="true" />
                  <span>Save Venue Changes</span>
                </button>
              </div>
            </form>

            <!-- Inline Quick Promo Form -->
            <form
              v-if="promoTargetShortId === sp.id"
              class="grid gap-2 rounded-xl border border-border bg-secondary/40 p-3 text-xs sm:grid-cols-4"
              @submit.prevent="savePromo(sp.id)"
            >
              <input v-model="promoTitle" required placeholder="Offer title" class="min-h-8 rounded-lg border border-border bg-background px-2" />
              <input v-model="promoDiscount" required placeholder="20% OFF" class="min-h-8 rounded-lg border border-border bg-background px-2" />
              <input v-model="promoCode" required placeholder="CODE20" class="min-h-8 rounded-lg border border-border bg-background px-2 font-mono uppercase" />
              <button type="submit" class="min-h-8 rounded-lg bg-primary px-3 font-bold text-primary-foreground">
                Save Promo
              </button>
            </form>

            <!-- Inline Feed Moderation Drawer -->
            <div v-if="activeFeedShortId === sp.id" class="space-y-2 rounded-xl border border-border bg-secondary/25 p-3 text-xs">
              <div v-if="loadingFeed" class="flex items-center gap-2 text-muted-foreground">
                <Loader2 class="size-3.5 animate-spin" aria-hidden="true" />
                Loading feed posts…
              </div>
              <p v-else-if="feedPosts.length === 0" class="text-muted-foreground">
                No active feed posts in this Space.
              </p>
              <div v-else class="space-y-2">
                <div
                  v-for="p in feedPosts"
                  :key="p.id"
                  class="flex flex-wrap items-start justify-between gap-2 rounded-lg border border-border bg-background p-2.5"
                >
                  <div class="min-w-0 flex-1 space-y-0.5">
                    <div class="flex items-center gap-1.5 text-[10px]">
                      <span class="font-bold text-foreground">{{ p.authorDisplayHint }}</span>
                      <span class="rounded bg-secondary px-1 py-0.5 uppercase">{{ p.status }}</span>
                    </div>
                    <p class="text-xs text-foreground">{{ p.body }}</p>
                  </div>
                  <div class="flex flex-wrap gap-1 text-[10px]">
                    <button
                      v-if="p.status === 'pending'"
                      type="button"
                      class="inline-flex items-center gap-1 rounded bg-emerald-600 px-2 py-1 font-semibold text-white"
                      @click="moderatePost('approve_post', p.id)"
                    >
                      <Check class="size-3" aria-hidden="true" />
                      Approve
                    </button>
                    <button
                      type="button"
                      class="inline-flex items-center gap-1 rounded border border-border px-2 py-1"
                      @click="moderatePost(p.pinned ? 'unpin_post' : 'pin_post', p.id)"
                    >
                      <Pin class="size-3" aria-hidden="true" />
                      {{ p.pinned ? "Unpin" : "Pin" }}
                    </button>
                    <button
                      type="button"
                      class="inline-flex items-center gap-1 rounded border border-border px-2 py-1"
                      @click="moderatePost('hide_post', p.id)"
                    >
                      <EyeOff class="size-3" aria-hidden="true" />
                      Hide
                    </button>
                    <button
                      type="button"
                      class="inline-flex items-center gap-1 rounded border border-border px-2 py-1 text-destructive"
                      @click="moderatePost('delete_post', p.id)"
                    >
                      <Trash2 class="size-3" aria-hidden="true" />
                      Delete
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </article>
        </template>
      </section>

      <!-- TAB 2: Business Profile & Plan / Integrations -->
      <section v-else-if="tab === 'business'" class="surface-card space-y-4 p-5">
        <div class="space-y-1">
          <h2 class="font-display text-base font-bold text-foreground">Business Profile &amp; Subscription Tier</h2>
          <p class="text-xs text-muted-foreground">
            Businesses start active immediately on Starter/Trial. Verified venues receive a trusted badge on the Nearby Map.
          </p>
        </div>

        <form class="space-y-3 text-xs" @submit.prevent="saveBusinessProfile">
          <div class="grid gap-3 sm:grid-cols-2">
            <div class="space-y-1">
              <label class="font-semibold text-foreground">Business / venue name</label>
              <input v-model="bizName" required class="min-h-10 w-full rounded-xl border border-border bg-background px-3" />
            </div>
            <div class="space-y-1">
              <label class="font-semibold text-foreground">Category</label>
              <select v-model="bizType" class="min-h-10 w-full rounded-xl border border-border bg-background px-3">
                <option value="cafe">Café</option>
                <option value="bar">Bar / Lounge</option>
                <option value="university">University / Campus</option>
                <option value="festival">Festival / Event</option>
                <option value="coworking">Coworking</option>
                <option value="library">Library</option>
                <option value="other">Other</option>
              </select>
            </div>
          </div>

          <div class="grid gap-3 sm:grid-cols-3">
            <div class="space-y-1 sm:col-span-2">
              <label class="font-semibold text-foreground">Street address</label>
              <input v-model="bizAddress" placeholder="Bahnhofstrasse 12" class="min-h-10 w-full rounded-xl border border-border bg-background px-3" />
            </div>
            <div class="space-y-1">
              <label class="font-semibold text-foreground">City</label>
              <input v-model="bizCity" placeholder="Zurich" class="min-h-10 w-full rounded-xl border border-border bg-background px-3" />
            </div>
          </div>

          <div class="grid gap-3 sm:grid-cols-3">
            <div class="space-y-1">
              <label class="font-semibold text-foreground">Country</label>
              <input v-model="bizCountry" maxlength="4" class="min-h-10 w-full rounded-xl border border-border bg-background px-3 uppercase" />
            </div>
            <div class="space-y-1">
              <label class="font-semibold text-foreground">Phone</label>
              <input v-model="bizPhone" placeholder="+41 44 000 00 00" class="min-h-10 w-full rounded-xl border border-border bg-background px-3" />
            </div>
            <div class="space-y-1">
              <label class="font-semibold text-foreground">UID / Tax ID</label>
              <input v-model="bizTaxId" placeholder="CHE-123.456.789" class="min-h-10 w-full rounded-xl border border-border bg-background px-3" />
            </div>
          </div>

          <div class="grid gap-3 sm:grid-cols-3">
            <div class="space-y-1">
              <label class="font-semibold text-foreground">Plan tier</label>
              <select v-model="bizPlan" class="min-h-10 w-full rounded-xl border border-border bg-background px-3">
                <option value="starter">Starter</option>
                <option value="pro">Pro (Multi-venue + Promos)</option>
                <option value="enterprise">Enterprise (POS &amp; ERP API)</option>
              </select>
            </div>
            <div class="space-y-1">
              <label class="font-semibold text-foreground">POS system (upcoming sync)</label>
              <input v-model="bizPosProvider" placeholder="Lightspeed / SumUp / Square" class="min-h-10 w-full rounded-xl border border-border bg-background px-3" />
            </div>
            <div class="space-y-1">
              <label class="font-semibold text-foreground">ERP store reference</label>
              <input v-model="bizErpRef" placeholder="STORE-ZH-01" class="min-h-10 w-full rounded-xl border border-border bg-background px-3" />
            </div>
          </div>

          <button
            type="submit"
            :disabled="savingOrg"
            class="theme-motion inline-flex min-h-10 items-center gap-2 rounded-xl bg-primary px-5 font-bold text-primary-foreground shadow-soft disabled:opacity-50"
          >
            <Loader2 v-if="savingOrg" class="size-4 animate-spin" aria-hidden="true" />
            <span>Save Business Profile</span>
          </button>
        </form>
      </section>

      <!-- TAB 3: Account & Security -->
      <section v-else class="surface-card space-y-4 p-5">
        <div class="flex flex-wrap items-start justify-between gap-3">
          <div class="space-y-1">
            <h2 class="font-display text-base font-bold text-foreground">Host Portal Security</h2>
            <p class="text-xs text-muted-foreground">
              Signed in as <strong class="text-foreground">{{ user?.email }}</strong> ({{ user?.passkeyCount ?? 0 }} Host Passkeys). Supports device biometrics and hardware security keys (e.g. YubiKey).
            </p>
          </div>
          <NuxtLink
            to="/print"
            class="theme-motion inline-flex min-h-10 items-center gap-2 rounded-xl border border-border bg-secondary px-4 text-xs font-semibold text-secondary-foreground"
          >
            <MapPin class="size-4 text-primary" aria-hidden="true" />
            <span>Open Card &amp; Puzzle Print Studio</span>
          </NuxtLink>
        </div>

        <PasskeyListManager
          :passkeys="hostPasskeys"
          :loading="loadingPasskeys"
          :busy="passkeyBusy"
          :supported="passkeySupported"
          :error="passkeyError"
          add-label="Add Host Passkey / Security Key"
          @add="enrollHostPasskey"
          @rename="renameHostPasskey"
          @remove="deleteHostPasskey"
        />
      </section>
    </div>
  </main>
</template>
