<script setup lang="ts">
import { ref, computed, watch } from "vue";
import { Camera, Check, Loader2, Shuffle, Sparkles, Trash2, Upload, X } from "lucide-vue-next";
import { toast } from "vue-sonner";
import BaseModal from "~/components/BaseModal.vue";
import CartoonAvatar from "~/components/matchbox/CartoonAvatar.vue";
import { useAvatarUpload } from "~/features/profile/useAvatarUpload";
import { useOnlineStatus } from "~/composables/useOnlineStatus";
import { sanitizeErrorMessage } from "~/utils/sanitize-error";
import {
  AVATAR_ACCESSORY_ITEMS,
  AVATAR_BACKS,
  AVATAR_EYEBROW_STYLES,
  AVATAR_EYE_COLORS,
  AVATAR_EYE_STYLES,
  AVATAR_FACIAL_HAIR_STYLES,
  AVATAR_HAIRS,
  AVATAR_HAIR_STYLES,
  AVATAR_MOUTH_STYLES,
  AVATAR_NOSE_STYLES,
  AVATAR_OUTFIT_COLORS,
  AVATAR_OUTFIT_STYLES,
  AVATAR_SKINS,
  avatarArt,
  generateRandomAvatarConfig,
  toggleAvatarAccessory,
  type AvatarPresetAgeBand,
  type AvatarPresetGender,
} from "~~/shared/identity/avatar";
import type { AvatarCustomConfig, Identity } from "~~/shared/identity/types";
import { cn } from "~~/shared/utils";

type CartoonSection = "colors" | "hair" | "face" | "style";

const CARTOON_SECTIONS: ReadonlyArray<{ id: CartoonSection; label: string }> = [
  { id: "colors", label: "Colors" },
  { id: "hair", label: "Hair" },
  { id: "face", label: "Face" },
  { id: "style", label: "Style" },
];

const PRESET_GENDERS: ReadonlyArray<{ id: AvatarPresetGender; label: string }> = [
  { id: "any", label: "Any" },
  { id: "feminine", label: "Feminine" },
  { id: "masculine", label: "Masculine" },
  { id: "neutral", label: "Neutral" },
];

const PRESET_AGES: ReadonlyArray<{ id: AvatarPresetAgeBand; label: string }> = [
  { id: "any", label: "Any" },
  { id: "18-29", label: "18–29" },
  { id: "30-44", label: "30–44" },
  { id: "45+", label: "45+" },
];

function mapInitialGender(raw?: string | null): AvatarPresetGender {
  if (raw === "woman") return "feminine";
  if (raw === "man") return "masculine";
  if (raw === "nonbinary" || raw === "other") return "neutral";
  return "any";
}

function mapInitialAgeBand(age?: number | null): AvatarPresetAgeBand {
  if (typeof age !== "number" || !Number.isFinite(age)) return "any";
  if (age < 30) return "18-29";
  if (age < 45) return "30-44";
  return "45+";
}

const props = withDefaults(
  defineProps<{
    open: boolean;
    identity: Identity;
    initialFuzz: number;
    authed?: boolean;
    initialMode?: "cartoon" | "photo";
    initialGender?: string | null;
    initialAge?: number | null;
    remotePhotoUrl?: string | null;
    uploadPhoto?: (blob: Blob) => Promise<string | null>;
  }>(),
  {
    authed: false,
    initialMode: undefined,
    initialGender: null,
    initialAge: null,
    remotePhotoUrl: null,
    uploadPhoto: undefined,
  },
);

const emit = defineEmits<{
  close: [];
  save: [
    patch: {
      avatarMode: "cartoon" | "photo";
      avatarConfig?: AvatarCustomConfig;
      avatarDataUrl?: string;
      remotePhotoUrl?: string | null;
      anonymity: number;
    },
  ];
}>();

const baseSeed = computed(() => props.identity.avatarSeed || props.identity.publicKeyHex);

function makeInitialConfig(): AvatarCustomConfig {
  const base = avatarArt(baseSeed.value, props.identity.avatarConfig);
  return {
    backIndex:
      props.identity.avatarConfig?.backIndex ??
      Math.max(0, AVATAR_BACKS.indexOf(base.back as (typeof AVATAR_BACKS)[number])),
    skinIndex:
      props.identity.avatarConfig?.skinIndex ??
      Math.max(0, AVATAR_SKINS.indexOf(base.skin as (typeof AVATAR_SKINS)[number])),
    hairIndex:
      props.identity.avatarConfig?.hairIndex ??
      Math.max(0, AVATAR_HAIRS.indexOf(base.hair as (typeof AVATAR_HAIRS)[number])),
    hairStyle: props.identity.avatarConfig?.hairStyle ?? base.hairStyle,
    eyeColor: props.identity.avatarConfig?.eyeColor ?? base.eyeColorIndex,
    eyebrows: props.identity.avatarConfig?.eyebrows ?? base.eyebrows,
    eyes: props.identity.avatarConfig?.eyes ?? base.eyes,
    nose: props.identity.avatarConfig?.nose ?? base.nose,
    mouth: props.identity.avatarConfig?.mouth ?? base.mouth,
    facialHair: props.identity.avatarConfig?.facialHair ?? base.facialHair,
    outfit: props.identity.avatarConfig?.outfit ?? base.outfit,
    outfitColor: props.identity.avatarConfig?.outfitColor ?? base.outfitColorIndex,
    accessory: base.accessories[0] ?? 0,
    accessories: [...base.accessories],
  };
}

function isAccessoryActive(id: number): boolean {
  return (config.value.accessories ?? []).includes(id);
}

function handleToggleAccessory(id: number) {
  const next = toggleAvatarAccessory(config.value.accessories ?? [], id);
  config.value = {
    ...config.value,
    accessories: next,
    accessory: next[0] ?? 0,
  };
}

function clearAccessories() {
  config.value = {
    ...config.value,
    accessories: [],
    accessory: 0,
  };
}

function resolveInitialPhoto(): string | undefined {
  return props.remotePhotoUrl || props.identity.avatarDataUrl || undefined;
}

function resolveInitialTab(): "cartoon" | "photo" {
  if (props.initialMode === "photo" && resolveInitialPhoto()) return "photo";
  if (props.initialMode === "cartoon") return "cartoon";
  return resolveInitialPhoto() ? "photo" : "cartoon";
}

const isOnline = useOnlineStatus();
const { uploadPhoto: defaultUploadPhoto } = useAvatarUpload();
const tab = ref<"cartoon" | "photo">(resolveInitialTab());
const cartoonSection = ref<CartoonSection>("colors");
const presetGender = ref<AvatarPresetGender>(mapInitialGender(props.initialGender));
const presetAgeBand = ref<AvatarPresetAgeBand>(mapInitialAgeBand(props.initialAge));
const config = ref<AvatarCustomConfig>(makeInitialConfig());
const photoPreview = ref<string | undefined>(resolveInitialPhoto());
const uploadedRemoteUrl = ref<string | null>(props.remotePhotoUrl ?? null);
const fuzz = ref<number>(props.initialFuzz);
const userAdjustedFuzz = ref(false);
const uploading = ref(false);

const fuzzPercent = computed({
  get: () => Math.round(fuzz.value * 100),
  set: (v: number) => {
    userAdjustedFuzz.value = true;
    fuzz.value = Number(v) / 100;
  },
});

function selectTab(nextTab: "cartoon" | "photo") {
  tab.value = nextTab;
  if (userAdjustedFuzz.value) return;
  if (nextTab === "cartoon") {
    fuzz.value = 0;
  } else if (nextTab === "photo" && fuzz.value === 0) {
    fuzz.value = 0.2;
  }
}

watch(
  () => props.open,
  (isOpen) => {
    if (!isOpen) return;
    uploadedRemoteUrl.value = props.remotePhotoUrl ?? null;
    photoPreview.value = resolveInitialPhoto();
    tab.value = resolveInitialTab();
    fuzz.value = props.initialFuzz;
    userAdjustedFuzz.value = false;
    presetGender.value = mapInitialGender(props.initialGender);
    presetAgeBand.value = mapInitialAgeBand(props.initialAge);
    config.value = makeInitialConfig();
  },
);

async function processPhotoFile(file: File): Promise<{ dataUrl: string; blob: Blob }> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Could not load image"));
      el.src = url;
    });
    const size = 512;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas unavailable");

    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;
    const minSide = Math.min(srcW, srcH);
    const sx = (srcW - minSide) / 2;
    const sy = (srcH - minSide) / 2;
    ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);

    const dataUrl = canvas.toDataURL("image/jpeg", 0.84);
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error("Could not encode image"))),
        "image/jpeg",
        0.84,
      );
    });
    return { dataUrl, blob };
  } finally {
    URL.revokeObjectURL(url);
  }
}

function handleRandomize() {
  selectTab("cartoon");
  config.value = generateRandomAvatarConfig({
    gender: presetGender.value,
    ageBand: presetAgeBand.value,
  });
}

async function handleFileChange(e: Event) {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = "";
  if (!file) return;
  uploading.value = true;
  try {
    const { dataUrl, blob } = await processPhotoFile(file);
    photoPreview.value = dataUrl;
    selectTab("photo");

    if (props.authed) {
      if (!isOnline.value) {
        toast.info("Photo cropped locally — reconnect to sync to Radar.");
      } else {
        try {
          const uploader = props.uploadPhoto ?? defaultUploadPhoto;
          const signedUrl = await uploader(blob);
          if (signedUrl) {
            uploadedRemoteUrl.value = signedUrl;
            photoPreview.value = signedUrl;
          }
        } catch (uploadErr) {
          toast.info(
            sanitizeErrorMessage(uploadErr, "Photo cropped locally — reconnect to sync to Radar."),
          );
        }
      }
    }
  } catch (err) {
    toast.error(sanitizeErrorMessage(err, "Could not process that photo. Try another image."));
  } finally {
    uploading.value = false;
  }
}

function handleSave() {
  const isPhoto = tab.value === "photo" && Boolean(photoPreview.value);
  emit("save", {
    avatarMode: isPhoto ? "photo" : "cartoon",
    avatarConfig: config.value,
    avatarDataUrl: isPhoto ? photoPreview.value : undefined,
    remotePhotoUrl: isPhoto ? uploadedRemoteUrl.value : null,
    anonymity: fuzz.value,
  });
  emit("close");
}
</script>

<template>
  <BaseModal
    :open="open"
    label="Avatar Studio"
    variant="sheet"
    panel-class="flex h-[min(86dvh,45rem)] max-h-[88dvh] flex-col overflow-hidden p-5"
    @close="emit('close')"
  >
    <!-- Pinned Header, Live Preview & Mode Switcher (stable height across tabs) -->
    <div class="shrink-0 space-y-3.5">
      <div class="mx-auto h-1.5 w-10 rounded-full bg-border" aria-hidden="true" />

      <div class="flex items-center justify-between gap-3">
        <div>
          <h2 class="font-display text-lg font-bold leading-tight">Avatar Studio</h2>
          <p class="text-xs text-muted-foreground">
            {{
              authed
                ? "Choose a cartoon look or real photo — shown in your chats, contacts & Radar."
                : "Create a cartoon look or upload a square photo stored on this device."
            }}
          </p>
        </div>
        <button
          type="button"
          aria-label="Close"
          class="theme-motion grid size-10 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-surface-2 hover:text-foreground"
          @click="emit('close')"
        >
          <X class="size-4" aria-hidden="true" />
        </button>
      </div>

      <!-- Live Preview + Unified Privacy Blur Slider -->
      <div class="flex items-center gap-4 rounded-2xl bg-surface-2 p-3">
        <div class="shrink-0">
          <CartoonAvatar
            :seed="baseSeed"
            :size="84"
            :fuzz="fuzz"
            :config="config"
            :image-url="tab === 'photo' ? photoPreview : undefined"
          />
        </div>
        <div class="min-w-0 flex-1 space-y-1">
          <div class="flex items-center justify-between text-xs text-muted-foreground">
            <span class="font-medium text-foreground">Avatar privacy blur</span>
            <span class="font-mono tabular-nums text-primary">{{ Math.round(fuzz * 100) }}%</span>
          </div>
          <input
            v-model.number="fuzzPercent"
            type="range"
            min="0"
            max="100"
            step="5"
            aria-label="Avatar privacy blur"
            class="h-6 w-full cursor-pointer accent-[var(--color-primary)]"
          />
          <p class="text-[11px] text-muted-foreground">
            {{
              fuzz === 0
                ? "Clear avatar across chats, contacts & Radar"
                : fuzz < 0.5
                  ? "Lightly softened in chats & Radar"
                  : "Blurred until you choose to show it clearly"
            }}
          </p>
        </div>
      </div>

      <!-- Mode Switcher: Cartoon vs Real Photo -->
      <div class="grid grid-cols-2 gap-1.5 rounded-xl border border-border bg-secondary p-1">
        <button
          type="button"
          :class="
            cn(
              'theme-motion flex min-h-10 items-center justify-center gap-1.5 rounded-lg text-xs font-semibold',
              tab === 'cartoon'
                ? 'bg-primary text-primary-foreground shadow-sm'
                : 'text-foreground/80 hover:bg-card/60 hover:text-foreground',
            )
          "
          @click="selectTab('cartoon')"
        >
          <Sparkles class="size-3.5" aria-hidden="true" />
          <span>Cartoon</span>
        </button>
        <button
          type="button"
          :class="
            cn(
              'theme-motion flex min-h-10 items-center justify-center gap-1.5 rounded-lg text-xs font-semibold',
              tab === 'photo'
                ? 'bg-primary text-primary-foreground shadow-sm'
                : 'text-foreground/80 hover:bg-card/60 hover:text-foreground',
            )
          "
          @click="selectTab('photo')"
        >
          <Camera class="size-3.5" aria-hidden="true" />
          <span>Real Photo</span>
        </button>
      </div>
    </div>

    <!-- Scrollable Tab Body (never resizes sheet height) -->
    <div class="min-h-0 flex-1 overflow-y-auto pt-4 pr-0.5 pb-2">
    <div v-if="tab === 'cartoon'" class="space-y-3.5">
      <!-- Smart Randomizer Preset Strip -->
      <div class="space-y-2.5 rounded-xl border border-border/80 bg-secondary/40 p-3">
        <div class="flex items-center justify-between gap-2">
          <span class="text-[11px] font-semibold text-foreground">Quick generate</span>
          <button
            type="button"
            class="theme-motion inline-flex min-h-8 items-center gap-1.5 rounded-lg bg-primary px-3 text-[11px] font-semibold text-primary-foreground hover:opacity-90"
            @click="handleRandomize"
          >
            <Shuffle class="size-3.5" aria-hidden="true" />
            <span>Randomize</span>
          </button>
        </div>
        <div class="space-y-1.5">
          <div class="flex items-center gap-1.5">
            <span class="w-10 shrink-0 text-[10px] font-medium text-muted-foreground">Style</span>
            <div class="flex flex-1 flex-wrap gap-1">
              <button
                v-for="opt in PRESET_GENDERS"
                :key="opt.id"
                type="button"
                :aria-pressed="presetGender === opt.id ? 'true' : 'false'"
                :class="
                  cn(
                    'theme-motion min-h-7 rounded-md border px-2 text-[10px] font-semibold',
                    presetGender === opt.id
                      ? 'border-primary bg-primary/15 text-primary'
                      : 'border-border bg-background/70 text-muted-foreground hover:text-foreground',
                  )
                "
                @click="presetGender = opt.id"
              >
                {{ opt.label }}
              </button>
            </div>
          </div>
          <div class="flex items-center gap-1.5">
            <span class="w-10 shrink-0 text-[10px] font-medium text-muted-foreground">Age</span>
            <div class="flex flex-1 flex-wrap gap-1">
              <button
                v-for="opt in PRESET_AGES"
                :key="opt.id"
                type="button"
                :aria-pressed="presetAgeBand === opt.id ? 'true' : 'false'"
                :class="
                  cn(
                    'theme-motion min-h-7 rounded-md border px-2 text-[10px] font-semibold tabular-nums',
                    presetAgeBand === opt.id
                      ? 'border-primary bg-primary/15 text-primary'
                      : 'border-border bg-background/70 text-muted-foreground hover:text-foreground',
                  )
                "
                @click="presetAgeBand = opt.id"
              >
                {{ opt.label }}
              </button>
            </div>
          </div>
        </div>
      </div>

      <div
        role="tablist"
        aria-label="Avatar customization categories"
        class="flex gap-1 rounded-xl border border-border bg-secondary/60 p-1"
      >
        <button
          v-for="sec in CARTOON_SECTIONS"
          :key="sec.id"
          type="button"
          role="tab"
          :aria-selected="cartoonSection === sec.id"
          :class="
            cn(
              'theme-motion min-h-8 flex-1 rounded-lg px-2 text-[11px] font-semibold',
              cartoonSection === sec.id
                ? 'bg-background text-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground',
            )
          "
          @click="cartoonSection = sec.id"
        >
          {{ sec.label }}
        </button>
      </div>

      <!-- Colors -->
      <div v-if="cartoonSection === 'colors'" class="space-y-2.5">
        <div>
          <p class="mb-1 text-xs font-medium text-muted-foreground">Backdrop</p>
          <div class="flex flex-wrap gap-1.5">
            <button
              v-for="(hex, i) in AVATAR_BACKS"
              :key="hex"
              type="button"
              :aria-label="`Background color ${i + 1}`"
              :class="
                cn(
                  'size-8 rounded-full border-2 transition-transform',
                  config.backIndex === i ? 'scale-110 border-primary' : 'border-transparent',
                )
              "
              :style="{ backgroundColor: hex }"
              @click="config = { ...config, backIndex: i }"
            />
          </div>
        </div>

        <div>
          <p class="mb-1 text-xs font-medium text-muted-foreground">Skin tone</p>
          <div class="flex flex-wrap gap-1.5">
            <button
              v-for="(hex, i) in AVATAR_SKINS"
              :key="hex"
              type="button"
              :aria-label="`Skin tone ${i + 1}`"
              :class="
                cn(
                  'size-8 rounded-full border-2 transition-transform',
                  config.skinIndex === i ? 'scale-110 border-primary' : 'border-transparent',
                )
              "
              :style="{ backgroundColor: hex }"
              @click="config = { ...config, skinIndex: i }"
            />
          </div>
        </div>

        <div>
          <p class="mb-1 text-xs font-medium text-muted-foreground">Hair color</p>
          <div class="flex flex-wrap gap-1.5">
            <button
              v-for="(hex, i) in AVATAR_HAIRS"
              :key="hex"
              type="button"
              :aria-label="`Hair color ${i + 1}`"
              :class="
                cn(
                  'size-8 rounded-full border-2 transition-transform',
                  config.hairIndex === i ? 'scale-110 border-primary' : 'border-transparent',
                )
              "
              :style="{ backgroundColor: hex }"
              @click="config = { ...config, hairIndex: i }"
            />
          </div>
        </div>

        <div>
          <p class="mb-1 text-xs font-medium text-muted-foreground">Eye color</p>
          <div class="flex flex-wrap gap-1.5">
            <button
              v-for="(hex, i) in AVATAR_EYE_COLORS"
              :key="hex"
              type="button"
              :aria-label="`Eye color ${i + 1}`"
              :class="
                cn(
                  'size-8 rounded-full border-2 transition-transform',
                  config.eyeColor === i ? 'scale-110 border-primary' : 'border-transparent',
                )
              "
              :style="{ backgroundColor: hex }"
              @click="config = { ...config, eyeColor: i }"
            />
          </div>
        </div>

        <div>
          <p class="mb-1 text-xs font-medium text-muted-foreground">Outfit color</p>
          <div class="flex flex-wrap gap-1.5">
            <button
              v-for="(hex, i) in AVATAR_OUTFIT_COLORS"
              :key="hex"
              type="button"
              :aria-label="`Outfit color ${i + 1}`"
              :class="
                cn(
                  'size-8 rounded-full border-2 transition-transform',
                  config.outfitColor === i ? 'scale-110 border-primary' : 'border-transparent',
                )
              "
              :style="{ backgroundColor: hex }"
              @click="config = { ...config, outfitColor: i }"
            />
          </div>
        </div>
      </div>

      <!-- Hair -->
      <div v-else-if="cartoonSection === 'hair'" class="space-y-3">
        <div>
          <p class="mb-1.5 text-xs font-medium text-muted-foreground">Hair style</p>
          <div class="flex flex-wrap gap-1.5">
            <button
              v-for="(label, i) in AVATAR_HAIR_STYLES"
              :key="label"
              type="button"
              :class="
                cn(
                  'min-h-9 rounded-lg border px-3 text-xs font-medium',
                  config.hairStyle === i
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-border bg-secondary/70 text-foreground hover:bg-secondary',
                )
              "
              @click="config = { ...config, hairStyle: i }"
            >
              {{ label }}
            </button>
          </div>
        </div>

        <div>
          <p class="mb-1.5 text-xs font-medium text-muted-foreground">Facial hair</p>
          <div class="flex flex-wrap gap-1.5">
            <button
              v-for="(label, i) in AVATAR_FACIAL_HAIR_STYLES"
              :key="label"
              type="button"
              :class="
                cn(
                  'min-h-9 rounded-lg border px-3 text-xs font-medium',
                  config.facialHair === i
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-border bg-secondary/70 text-foreground hover:bg-secondary',
                )
              "
              @click="config = { ...config, facialHair: i }"
            >
              {{ label }}
            </button>
          </div>
        </div>
      </div>

      <!-- Face -->
      <div v-else-if="cartoonSection === 'face'" class="space-y-3">
        <div>
          <p class="mb-1.5 text-xs font-medium text-muted-foreground">Eyebrows</p>
          <div class="flex flex-wrap gap-1.5">
            <button
              v-for="(label, i) in AVATAR_EYEBROW_STYLES"
              :key="label"
              type="button"
              :class="
                cn(
                  'min-h-9 rounded-lg border px-3 text-xs font-medium',
                  config.eyebrows === i
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-border bg-secondary/70 text-foreground hover:bg-secondary',
                )
              "
              @click="config = { ...config, eyebrows: i }"
            >
              {{ label }}
            </button>
          </div>
        </div>

        <div>
          <p class="mb-1.5 text-xs font-medium text-muted-foreground">Eyes</p>
          <div class="flex flex-wrap gap-1.5">
            <button
              v-for="(label, i) in AVATAR_EYE_STYLES"
              :key="label"
              type="button"
              :class="
                cn(
                  'min-h-9 rounded-lg border px-3 text-xs font-medium',
                  config.eyes === i
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-border bg-secondary/70 text-foreground hover:bg-secondary',
                )
              "
              @click="config = { ...config, eyes: i }"
            >
              {{ label }}
            </button>
          </div>
        </div>

        <div>
          <p class="mb-1.5 text-xs font-medium text-muted-foreground">Nose</p>
          <div class="flex flex-wrap gap-1.5">
            <button
              v-for="(label, i) in AVATAR_NOSE_STYLES"
              :key="label"
              type="button"
              :class="
                cn(
                  'min-h-9 rounded-lg border px-3 text-xs font-medium',
                  config.nose === i
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-border bg-secondary/70 text-foreground hover:bg-secondary',
                )
              "
              @click="config = { ...config, nose: i }"
            >
              {{ label }}
            </button>
          </div>
        </div>

        <div>
          <p class="mb-1.5 text-xs font-medium text-muted-foreground">Mouth</p>
          <div class="flex flex-wrap gap-1.5">
            <button
              v-for="(label, i) in AVATAR_MOUTH_STYLES"
              :key="label"
              type="button"
              :class="
                cn(
                  'min-h-9 rounded-lg border px-3 text-xs font-medium',
                  config.mouth === i
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-border bg-secondary/70 text-foreground hover:bg-secondary',
                )
              "
              @click="config = { ...config, mouth: i }"
            >
              {{ label }}
            </button>
          </div>
        </div>
      </div>

      <!-- Style -->
      <div v-else class="space-y-3">
        <div>
          <p class="mb-1.5 text-xs font-medium text-muted-foreground">Outfit</p>
          <div class="flex flex-wrap gap-1.5">
            <button
              v-for="(label, i) in AVATAR_OUTFIT_STYLES"
              :key="label"
              type="button"
              :class="
                cn(
                  'min-h-9 rounded-lg border px-3 text-xs font-medium',
                  config.outfit === i
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-border bg-secondary/70 text-foreground hover:bg-secondary',
                )
              "
              @click="config = { ...config, outfit: i }"
            >
              {{ label }}
            </button>
          </div>
        </div>

        <div>
          <div class="mb-1.5 flex items-center justify-between gap-2">
            <p class="text-xs font-medium text-muted-foreground">
              Accessories <span class="font-normal opacity-80">(combine multiple)</span>
            </p>
            <button
              v-if="(config.accessories?.length ?? 0) > 0"
              type="button"
              class="text-[11px] font-semibold text-primary hover:underline"
              @click="clearAccessories"
            >
              Clear
            </button>
          </div>
          <div class="flex flex-wrap gap-1.5">
            <button
              v-for="item in AVATAR_ACCESSORY_ITEMS"
              :key="item.id"
              type="button"
              :aria-pressed="isAccessoryActive(item.id) ? 'true' : 'false'"
              :class="
                cn(
                  'theme-motion inline-flex min-h-9 items-center gap-1 rounded-lg border px-3 text-xs font-medium',
                  isAccessoryActive(item.id)
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-border bg-secondary/70 text-foreground hover:bg-secondary',
                )
              "
              @click="handleToggleAccessory(item.id)"
            >
              <Check v-if="isAccessoryActive(item.id)" class="size-3" aria-hidden="true" />
              <span>{{ item.label }}</span>
            </button>
          </div>
        </div>
      </div>
    </div>

    <div v-else class="space-y-3">
      <label
        class="flex min-h-28 w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-border bg-secondary/70 p-4 text-center hover:border-primary/60"
      >
        <Loader2 v-if="uploading" class="size-5 animate-spin text-primary" aria-hidden="true" />
        <Upload v-else class="size-5 text-primary" aria-hidden="true" />
        <span class="text-xs font-semibold text-foreground">
          {{
            uploading
              ? authed
                ? "Uploading square photo…"
                : "Processing photo…"
              : photoPreview
                ? "Choose a different photo"
                : "Upload a photo"
          }}
        </span>
        <span class="text-[11px] text-muted-foreground">
          {{
            authed
              ? "Center-cropped & synced to your account. Pair with the blur slider above."
              : "Center-cropped & saved locally on this device."
          }}
        </span>
        <input
          type="file"
          accept="image/*"
          :disabled="uploading"
          hidden
          @change="handleFileChange"
        />
      </label>

      <button
        v-if="photoPreview"
        type="button"
        class="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-border bg-secondary text-xs font-medium text-secondary-foreground hover:bg-secondary/80"
        @click="
          photoPreview = undefined;
          uploadedRemoteUrl = null;
          selectTab('cartoon');
        "
      >
        <Trash2 class="size-3.5" aria-hidden="true" />
        <span>Remove photo and use Cartoon Avatar</span>
      </button>
    </div>
    </div>

    <!-- Pinned Footer -->
    <div class="shrink-0 border-t border-border/60 pt-3">
      <button
        type="button"
        :disabled="uploading"
        class="theme-motion flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground shadow-soft disabled:opacity-60"
        @click="handleSave"
      >
        <Check class="size-4" aria-hidden="true" />
        <span>Save Avatar</span>
      </button>
    </div>
  </BaseModal>
</template>
