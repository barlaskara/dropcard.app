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
  AVATAR_BACKS,
  AVATAR_HAIRS,
  AVATAR_SKINS,
  avatarArt,
} from "~~/shared/identity/avatar";
import type { AvatarCustomConfig, Identity } from "~~/shared/identity/types";
import { cn } from "~~/shared/utils";

const HAIR_LABELS = ["Classic", "Wavy", "Buns", "Fringe", "Swoop"] as const;
const EYE_LABELS = ["Calm", "Happy", "Bright", "Soft"] as const;
const MOUTH_LABELS = ["Smile", "Chill", "Cheer", "Tiny"] as const;
const ACCESSORY_LABELS = ["None", "Glasses", "Beanie", "Star", "Minimal"] as const;

const props = withDefaults(
  defineProps<{
    open: boolean;
    identity: Identity;
    initialFuzz: number;
    authed?: boolean;
    initialMode?: "cartoon" | "photo";
    remotePhotoUrl?: string | null;
    uploadPhoto?: (blob: Blob) => Promise<string | null>;
  }>(),
  {
    authed: false,
    initialMode: undefined,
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
    eyes: props.identity.avatarConfig?.eyes ?? base.eyes,
    mouth: props.identity.avatarConfig?.mouth ?? base.mouth,
    accessory: props.identity.avatarConfig?.accessory ?? base.accessory,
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
  config.value = {
    backIndex: Math.floor(Math.random() * AVATAR_BACKS.length),
    skinIndex: Math.floor(Math.random() * AVATAR_SKINS.length),
    hairIndex: Math.floor(Math.random() * AVATAR_HAIRS.length),
    hairStyle: Math.floor(Math.random() * 5),
    eyes: Math.floor(Math.random() * 4),
    mouth: Math.floor(Math.random() * 4),
    accessory: Math.floor(Math.random() * 5),
  };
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
    panel-class="max-h-[88dvh] overflow-y-auto p-5 space-y-5"
    @close="emit('close')"
  >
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
        class="theme-motion grid size-11 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-surface-2 hover:text-foreground"
        @click="emit('close')"
      >
        <X class="size-4" aria-hidden="true" />
      </button>
    </div>

    <!-- Live Preview + Unified Privacy Blur Slider -->
    <div class="flex flex-col items-center gap-3 rounded-2xl bg-surface-2 p-4">
      <CartoonAvatar
        :seed="baseSeed"
        :size="104"
        :fuzz="fuzz"
        :config="config"
        :image-url="tab === 'photo' ? photoPreview : undefined"
      />
      <div class="w-full max-w-xs space-y-1.5">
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
        <p class="text-[11px] text-muted-foreground text-center">
          {{
            fuzz === 0
              ? "Clear avatar visible across chats, contacts & Radar"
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
            'theme-motion flex min-h-11 items-center justify-center gap-1.5 rounded-lg text-xs font-semibold',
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
            'theme-motion flex min-h-11 items-center justify-center gap-1.5 rounded-lg text-xs font-semibold',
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

    <div v-if="tab === 'cartoon'" class="space-y-4">
      <div class="flex justify-end">
        <button
          type="button"
          class="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-border bg-secondary px-3 text-xs font-medium text-secondary-foreground hover:bg-secondary/80"
          @click="handleRandomize"
        >
          <Shuffle class="size-3.5 text-primary" aria-hidden="true" />
          <span>Randomize look</span>
        </button>
      </div>

      <div class="space-y-3">
        <div>
          <p class="mb-1.5 text-xs font-medium text-muted-foreground">Backdrop</p>
          <div class="flex flex-wrap gap-2">
            <button
              v-for="(hex, i) in AVATAR_BACKS"
              :key="hex"
              type="button"
              :aria-label="`Background color ${i + 1}`"
              :class="
                cn(
                  'size-9 rounded-full border-2 transition-transform',
                  config.backIndex === i ? 'scale-110 border-primary' : 'border-transparent',
                )
              "
              :style="{ backgroundColor: hex }"
              @click="config = { ...config, backIndex: i }"
            />
          </div>
        </div>

        <div>
          <p class="mb-1.5 text-xs font-medium text-muted-foreground">Skin tone</p>
          <div class="flex flex-wrap gap-2">
            <button
              v-for="(hex, i) in AVATAR_SKINS"
              :key="hex"
              type="button"
              :aria-label="`Skin tone ${i + 1}`"
              :class="
                cn(
                  'size-9 rounded-full border-2 transition-transform',
                  config.skinIndex === i ? 'scale-110 border-primary' : 'border-transparent',
                )
              "
              :style="{ backgroundColor: hex }"
              @click="config = { ...config, skinIndex: i }"
            />
          </div>
        </div>

        <div>
          <p class="mb-1.5 text-xs font-medium text-muted-foreground">Hair color</p>
          <div class="flex flex-wrap gap-2">
            <button
              v-for="(hex, i) in AVATAR_HAIRS"
              :key="hex"
              type="button"
              :aria-label="`Hair color ${i + 1}`"
              :class="
                cn(
                  'size-9 rounded-full border-2 transition-transform',
                  config.hairIndex === i ? 'scale-110 border-primary' : 'border-transparent',
                )
              "
              :style="{ backgroundColor: hex }"
              @click="config = { ...config, hairIndex: i }"
            />
          </div>
        </div>
      </div>

      <div class="space-y-3">
        <div>
          <p class="mb-1.5 text-xs font-medium text-muted-foreground">Hair style</p>
          <div class="flex flex-wrap gap-1.5">
            <button
              v-for="(label, i) in HAIR_LABELS"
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
          <p class="mb-1.5 text-xs font-medium text-muted-foreground">Eyes</p>
          <div class="flex flex-wrap gap-1.5">
            <button
              v-for="(label, i) in EYE_LABELS"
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
          <p class="mb-1.5 text-xs font-medium text-muted-foreground">Mouth</p>
          <div class="flex flex-wrap gap-1.5">
            <button
              v-for="(label, i) in MOUTH_LABELS"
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

        <div>
          <p class="mb-1.5 text-xs font-medium text-muted-foreground">Accessory</p>
          <div class="flex flex-wrap gap-1.5">
            <button
              v-for="(label, i) in ACCESSORY_LABELS"
              :key="label"
              type="button"
              :class="
                cn(
                  'min-h-9 rounded-lg border px-3 text-xs font-medium',
                  config.accessory === i
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-border bg-secondary/70 text-foreground hover:bg-secondary',
                )
              "
              @click="config = { ...config, accessory: i }"
            >
              {{ label }}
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
          tab = 'cartoon';
        "
      >
        <Trash2 class="size-3.5" aria-hidden="true" />
        <span>Remove photo and use Cartoon Avatar</span>
      </button>
    </div>

    <button
      type="button"
      :disabled="uploading"
      class="theme-motion flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground shadow-soft disabled:opacity-60"
      @click="handleSave"
    >
      <Check class="size-4" aria-hidden="true" />
      <span>Save Avatar</span>
    </button>
  </BaseModal>
</template>
