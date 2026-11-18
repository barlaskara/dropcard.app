import { useEffect, useState, type ChangeEvent } from "react";
import { Camera, Check, Shuffle, Sparkles, Trash2, Upload, X } from "lucide-react";
import { toast } from "sonner";
import {
  AVATAR_BACKS,
  AVATAR_HAIRS,
  AVATAR_SKINS,
  CartoonAvatar,
  avatarArt,
} from "@/lib/identity/avatar";
import type { AvatarCustomConfig, Identity } from "@/lib/identity/types";
import { Slider } from "@/components/ui/slider";
import { cn } from "@/lib/utils";

const HAIR_LABELS = ["Classic", "Wavy", "Buns", "Fringe", "Swoop"] as const;
const EYE_LABELS = ["Calm", "Happy", "Bright", "Soft"] as const;
const MOUTH_LABELS = ["Smile", "Chill", "Cheer", "Tiny"] as const;
const ACCESSORY_LABELS = ["None", "Glasses", "Beanie", "Spark", "Minimal"] as const;

async function processPhotoFile(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Could not load image"));
      el.src = url;
    });

    const size = 256;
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
    return canvas.toDataURL("image/jpeg", 0.82);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function AvatarEditorSheet({
  open,
  onClose,
  identity,
  initialFuzz,
  onSave,
}: {
  open: boolean;
  onClose: () => void;
  identity: Identity;
  initialFuzz: number;
  onSave: (patch: {
    avatarConfig?: AvatarCustomConfig;
    avatarDataUrl?: string;
    anonymity: number;
  }) => void;
}) {
  const baseSeed = identity.avatarSeed || identity.publicKeyHex;
  const resolvedBase = avatarArt(baseSeed, identity.avatarConfig);

  const [tab, setTab] = useState<"cartoon" | "photo">(identity.avatarDataUrl ? "photo" : "cartoon");
  const [config, setConfig] = useState<AvatarCustomConfig>(() => ({
    backIndex:
      identity.avatarConfig?.backIndex ??
      Math.max(0, AVATAR_BACKS.indexOf(resolvedBase.back as (typeof AVATAR_BACKS)[number])),
    skinIndex:
      identity.avatarConfig?.skinIndex ??
      Math.max(0, AVATAR_SKINS.indexOf(resolvedBase.skin as (typeof AVATAR_SKINS)[number])),
    hairIndex:
      identity.avatarConfig?.hairIndex ??
      Math.max(0, AVATAR_HAIRS.indexOf(resolvedBase.hair as (typeof AVATAR_HAIRS)[number])),
    hairStyle: identity.avatarConfig?.hairStyle ?? resolvedBase.hairStyle,
    eyes: identity.avatarConfig?.eyes ?? resolvedBase.eyes,
    mouth: identity.avatarConfig?.mouth ?? resolvedBase.mouth,
    accessory: identity.avatarConfig?.accessory ?? resolvedBase.accessory,
  }));
  const [photoUrl, setPhotoUrl] = useState<string | undefined>(identity.avatarDataUrl);
  const [fuzz, setFuzz] = useState<number>(initialFuzz);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    if (!open) return;
    const base = avatarArt(baseSeed, identity.avatarConfig);
    setTab(identity.avatarDataUrl ? "photo" : "cartoon");
    setPhotoUrl(identity.avatarDataUrl);
    setFuzz(initialFuzz);
    setConfig({
      backIndex:
        identity.avatarConfig?.backIndex ??
        Math.max(0, AVATAR_BACKS.indexOf(base.back as (typeof AVATAR_BACKS)[number])),
      skinIndex:
        identity.avatarConfig?.skinIndex ??
        Math.max(0, AVATAR_SKINS.indexOf(base.skin as (typeof AVATAR_SKINS)[number])),
      hairIndex:
        identity.avatarConfig?.hairIndex ??
        Math.max(0, AVATAR_HAIRS.indexOf(base.hair as (typeof AVATAR_HAIRS)[number])),
      hairStyle: identity.avatarConfig?.hairStyle ?? base.hairStyle,
      eyes: identity.avatarConfig?.eyes ?? base.eyes,
      mouth: identity.avatarConfig?.mouth ?? base.mouth,
      accessory: identity.avatarConfig?.accessory ?? base.accessory,
    });
  }, [open, baseSeed, identity.avatarConfig, identity.avatarDataUrl, initialFuzz]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleRandomize = () => {
    setTab("cartoon");
    setPhotoUrl(undefined);
    setConfig({
      backIndex: Math.floor(Math.random() * AVATAR_BACKS.length),
      skinIndex: Math.floor(Math.random() * AVATAR_SKINS.length),
      hairIndex: Math.floor(Math.random() * AVATAR_HAIRS.length),
      hairStyle: Math.floor(Math.random() * 5),
      eyes: Math.floor(Math.random() * 4),
      mouth: Math.floor(Math.random() * 4),
      accessory: Math.floor(Math.random() * 5),
    });
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploading(true);
    try {
      const compressed = await processPhotoFile(file);
      setPhotoUrl(compressed);
      setTab("photo");
    } catch {
      toast.error("Could not process that photo. Try another image.");
    } finally {
      setUploading(false);
    }
  };

  const handleSave = () => {
    onSave({
      avatarConfig: config,
      avatarDataUrl: tab === "photo" ? photoUrl : undefined,
      anonymity: fuzz,
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center">
      <div
        className="absolute inset-0 bg-black/75 backdrop-blur-sm"
        onClick={onClose}
        aria-hidden
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Customize avatar"
        className="animate-rise relative w-full max-w-md max-h-[88dvh] overflow-y-auto rounded-t-3xl border border-border bg-card text-card-foreground p-5 shadow-lift sm:rounded-3xl space-y-5"
      >
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold leading-tight">Customize Avatar</h2>
            <p className="text-xs text-muted-foreground">
              Create a cartoon look or upload a square photo stored on this device.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="theme-motion -mr-1 rounded-full p-2 text-muted-foreground hover:bg-surface-2 hover:text-foreground"
          >
            <X className="size-4" aria-hidden />
          </button>
        </div>

        {/* Live Preview */}
        <div className="flex flex-col items-center gap-3 rounded-2xl bg-surface-2 p-4">
          <CartoonAvatar
            seed={baseSeed}
            size={96}
            fuzz={fuzz}
            config={config}
            imageUrl={tab === "photo" ? photoUrl : undefined}
          />
          <div className="w-full max-w-xs space-y-1.5">
            <div className="flex items-center justify-between text-[11px] text-muted-foreground">
              <span>Privacy blur</span>
              <span className="font-mono">{Math.round(fuzz * 100)}%</span>
            </div>
            <Slider
              value={[fuzz * 100]}
              onValueChange={([v]) => setFuzz((v ?? 0) / 100)}
              max={100}
              step={5}
              aria-label="Avatar privacy blur"
            />
          </div>
        </div>

        {/* Mode Switcher */}
        <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-secondary p-1 border border-border">
          <button
            type="button"
            onClick={() => setTab("cartoon")}
            className={cn(
              "theme-motion flex min-h-10 items-center justify-center gap-1.5 rounded-lg text-xs font-semibold",
              tab === "cartoon"
                ? "bg-primary text-primary-foreground shadow-sm"
                : "text-foreground/80 hover:bg-card/60 hover:text-foreground",
            )}
          >
            <Sparkles className="size-3.5" aria-hidden />
            <span>Create Cartoon</span>
          </button>
          <button
            type="button"
            onClick={() => setTab("photo")}
            className={cn(
              "theme-motion flex min-h-10 items-center justify-center gap-1.5 rounded-lg text-xs font-semibold",
              tab === "photo"
                ? "bg-primary text-primary-foreground shadow-sm"
                : "text-foreground/80 hover:bg-card/60 hover:text-foreground",
            )}
          >
            <Camera className="size-3.5" aria-hidden />
            <span>Upload Photo</span>
          </button>
        </div>

        {tab === "cartoon" ? (
          <div className="space-y-4">
            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleRandomize}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-border bg-secondary px-3 text-xs font-medium text-secondary-foreground hover:bg-secondary/80"
              >
                <Shuffle className="size-3.5 text-primary" aria-hidden />
                <span>Randomize look</span>
              </button>
            </div>

            {/* Color Swatches */}
            <div className="space-y-3">
              <div>
                <p className="mb-1.5 text-xs font-medium text-muted-foreground">Backdrop</p>
                <div className="flex flex-wrap gap-2">
                  {AVATAR_BACKS.map((hex, i) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => setConfig((c) => ({ ...c, backIndex: i }))}
                      aria-label={`Background color ${i + 1}`}
                      className={cn(
                        "size-8 rounded-full border-2 transition-transform",
                        config.backIndex === i ? "scale-110 border-primary" : "border-transparent",
                      )}
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>
              </div>

              <div>
                <p className="mb-1.5 text-xs font-medium text-muted-foreground">Skin tone</p>
                <div className="flex flex-wrap gap-2">
                  {AVATAR_SKINS.map((hex, i) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => setConfig((c) => ({ ...c, skinIndex: i }))}
                      aria-label={`Skin tone ${i + 1}`}
                      className={cn(
                        "size-8 rounded-full border-2 transition-transform",
                        config.skinIndex === i ? "scale-110 border-primary" : "border-transparent",
                      )}
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>
              </div>

              <div>
                <p className="mb-1.5 text-xs font-medium text-muted-foreground">Hair color</p>
                <div className="flex flex-wrap gap-2">
                  {AVATAR_HAIRS.map((hex, i) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => setConfig((c) => ({ ...c, hairIndex: i }))}
                      aria-label={`Hair color ${i + 1}`}
                      className={cn(
                        "size-8 rounded-full border-2 transition-transform",
                        config.hairIndex === i ? "scale-110 border-primary" : "border-transparent",
                      )}
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>
              </div>
            </div>

            {/* Trait Pills */}
            <div className="space-y-3">
              <div>
                <p className="mb-1.5 text-xs font-medium text-muted-foreground">Hair style</p>
                <div className="flex flex-wrap gap-1.5">
                  {HAIR_LABELS.map((label, i) => (
                    <button
                      key={label}
                      type="button"
                      onClick={() => setConfig((c) => ({ ...c, hairStyle: i }))}
                      className={cn(
                        "min-h-8 rounded-lg border px-2.5 text-xs font-medium",
                        config.hairStyle === i
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-secondary/70 text-foreground hover:bg-secondary",
                      )}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <p className="mb-1.5 text-xs font-medium text-muted-foreground">Eyes</p>
                <div className="flex flex-wrap gap-1.5">
                  {EYE_LABELS.map((label, i) => (
                    <button
                      key={label}
                      type="button"
                      onClick={() => setConfig((c) => ({ ...c, eyes: i }))}
                      className={cn(
                        "min-h-8 rounded-lg border px-2.5 text-xs font-medium",
                        config.eyes === i
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-secondary/70 text-foreground hover:bg-secondary",
                      )}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <p className="mb-1.5 text-xs font-medium text-muted-foreground">Mouth</p>
                <div className="flex flex-wrap gap-1.5">
                  {MOUTH_LABELS.map((label, i) => (
                    <button
                      key={label}
                      type="button"
                      onClick={() => setConfig((c) => ({ ...c, mouth: i }))}
                      className={cn(
                        "min-h-8 rounded-lg border px-2.5 text-xs font-medium",
                        config.mouth === i
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-secondary/70 text-foreground hover:bg-secondary",
                      )}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <p className="mb-1.5 text-xs font-medium text-muted-foreground">Accessory</p>
                <div className="flex flex-wrap gap-1.5">
                  {ACCESSORY_LABELS.map((label, i) => (
                    <button
                      key={label}
                      type="button"
                      onClick={() => setConfig((c) => ({ ...c, accessory: i }))}
                      className={cn(
                        "min-h-8 rounded-lg border px-2.5 text-xs font-medium",
                        config.accessory === i
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-secondary/70 text-foreground hover:bg-secondary",
                      )}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <label className="flex min-h-24 w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-border bg-secondary/70 p-4 text-center hover:border-primary/60">
              <Upload className="size-5 text-primary" aria-hidden />
              <span className="text-xs font-semibold text-foreground">
                {uploading
                  ? "Processing image…"
                  : photoUrl
                    ? "Choose a different photo"
                    : "Choose photo from device"}
              </span>
              <span className="text-[11px] text-muted-foreground">
                Center-cropped &amp; saved locally on this device only.
              </span>
              <input type="file" accept="image/*" hidden onChange={handleFileChange} />
            </label>

            {photoUrl && (
              <button
                type="button"
                onClick={() => {
                  setPhotoUrl(undefined);
                  setTab("cartoon");
                }}
                className="flex min-h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-border bg-secondary text-xs font-medium text-secondary-foreground hover:bg-secondary/80"
              >
                <Trash2 className="size-3.5" aria-hidden />
                <span>Remove photo and use Cartoon Avatar</span>
              </button>
            )}
          </div>
        )}

        <button
          type="button"
          onClick={handleSave}
          className="theme-motion flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground shadow-soft"
        >
          <Check className="size-4" aria-hidden />
          <span>Save Avatar</span>
        </button>
      </div>
    </div>
  );
}
