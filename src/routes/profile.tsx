import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  Camera,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Cloud,
  Copy,
  KeyRound,
  Loader2,
  LogOut,
  MessageCircle,
  QrCode,
  ShieldCheck,
  X,
} from "lucide-react";
import { AppShell } from "@/components/matchbox/AppShell";
import { AvatarEditorSheet } from "@/components/matchbox/AvatarEditorSheet";
import { MyContactCode } from "@/components/matchbox/MyContactCode";
import { PWAInstallButton } from "@/components/matchbox/PWAInstallButton";
import { PushNotificationsCard } from "@/components/matchbox/PushNotificationsCard";
import { RecoverySetup } from "@/components/matchbox/RecoverySetup";
import { useAuthed } from "@/hooks/useAuthed";
import { useCopyFeedback } from "@/hooks/useCopyFeedback";
import { useDeviceIdentity } from "@/hooks/useDeviceIdentity";
import { supabase } from "@/integrations/supabase/client";
import { CartoonAvatar } from "@/lib/identity/avatar";
import { saveCryptoIdentity } from "@/lib/identity/identity";
import { HI_ALLOWANCE, MAX_ACTIVE_MATCHES, useMatchbox } from "@/lib/matchbox/store";
import { getMyProfile, updateMyProfile } from "@/lib/profile.functions";

export const Route = createFileRoute("/profile")({
  head: () => ({
    meta: [
      { title: "Profile & Identity — Matchbox" },
      {
        name: "description",
        content:
          "Your anonymous on-device identity, customizable avatar, personal add-me QR, Hi balance, device pairing, and optional cloud sync.",
      },
      { property: "og:title", content: "Profile & Identity — Matchbox" },
      { property: "og:description", content: "Avatar, personal QR, Hi balance, and device controls." },
    ],
  }),
  component: ProfilePage,
});

function ProfilePage() {
  const navigate = useNavigate();
  const { state, hiBalance, activeMatches, setIdentity, setPresence } = useMatchbox();
  const identity = state.identity;
  const { copyText } = useCopyFeedback();
  const { authed, ready: authReady } = useAuthed();
  const { deviceId } = useDeviceIdentity();

  const fetchProfile = useServerFn(getMyProfile);
  const saveProfile = useServerFn(updateMyProfile);

  const [avatarEditorOpen, setAvatarEditorOpen] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const [showKeyDetails, setShowKeyDetails] = useState(false);
  const [showCloudProfile, setShowCloudProfile] = useState(false);
  const [showRecovery, setShowRecovery] = useState(false);

  // Optional cloud-synced profile state (merged from /me)
  const [email, setEmail] = useState("");
  const [firstName, setFirstName] = useState("");
  const [age, setAge] = useState<number>(21);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [cartoonUrl, setCartoonUrl] = useState<string | null>(null);
  const [avatarMode, setAvatarMode] = useState<"photo" | "cartoon">("photo");
  const [gender, setGender] = useState<string>("");
  const [bio, setBio] = useState("");
  const [interests, setInterests] = useState<string[]>([]);
  const [interestDraft, setInterestDraft] = useState("");
  const [savingCloud, setSavingCloud] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!authed) return;
    fetchProfile()
      .then((p: any) => {
        if (!p) return;
        setFirstName(p.first_name ?? "");
        setAge(p.age ?? 21);
        setPhotoUrl(p.photo_url ?? null);
        setCartoonUrl(p.cartoon_url ?? null);
        setAvatarMode(p.avatar_mode === "cartoon" ? "cartoon" : "photo");
        setGender(p.gender ?? "");
        setBio(p.bio ?? "");
        setInterests(Array.isArray(p.interests) ? p.interests : []);
      })
      .catch(() => {});
    supabase.auth.getUser().then(({ data }) => setEmail(data.user?.email ?? ""));
  }, [fetchProfile, authed]);

  const copyHandle = () => {
    if (!identity?.id) return;
    void copyText(identity.id, "Identity handle copied");
  };

  async function handleSaveCloudProfile() {
    setSavingCloud(true);
    try {
      await saveProfile({
        data: {
          firstName,
          age,
          photoUrl,
          gender: gender ? (gender as "woman" | "man" | "nonbinary" | "other") : null,
          bio: bio || null,
          avatarMode,
          interests,
        },
      });
      toast.success("Cloud profile saved");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save profile.");
    } finally {
      setSavingCloud(false);
    }
  }

  async function handlePhotoUpload(file: File) {
    setUploadingPhoto(true);
    try {
      const { data: userData } = await supabase.auth.getUser();
      const uid = userData.user?.id;
      if (!uid) throw new Error("Not signed in.");
      const ext = file.name.split(".").pop() || "jpg";
      const path = `${uid}/avatar-${Date.now()}.${ext}`;
      const { error } = await supabase.storage
        .from("profile-photos")
        .upload(path, file, { upsert: true, cacheControl: "3600" });
      if (error) throw error;
      const { data: signed } = await supabase.storage
        .from("profile-photos")
        .createSignedUrl(path, 60 * 60 * 24 * 30);
      const newUrl = signed?.signedUrl ?? null;
      setPhotoUrl(newUrl);
      await saveProfile({ data: { firstName: firstName || "You", age, photoUrl: newUrl } });
      toast.success("Cloud photo updated");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not upload photo.");
    } finally {
      setUploadingPhoto(false);
    }
  }

  async function handleSignOut() {
    await supabase.auth.signOut();
    toast.success("Signed out of cloud sync");
    navigate({ to: "/" });
  }

  return (
    <AppShell
      title="Profile"
      subtitle={authed && email ? `Synced · ${email}` : "On-device anonymous identity"}
    >
      <div className="space-y-4">
        {/* 1. Identity & Avatar Hero */}
        {identity && (
          <section className="surface-card p-5 space-y-4">
            <div className="flex items-center gap-4">
              <button
                type="button"
                onClick={() => setAvatarEditorOpen(true)}
                aria-label="Edit avatar"
                className="group relative shrink-0 rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <CartoonAvatar
                  seed={identity.avatarSeed || identity.publicKeyHex}
                  size={76}
                  fuzz={identity.anonymity ?? state.presence.anonymity}
                  config={identity.avatarConfig}
                  imageUrl={identity.avatarDataUrl}
                />
                <span className="absolute -bottom-0.5 -right-0.5 grid size-7 place-items-center rounded-full border-2 border-surface bg-primary text-primary-foreground shadow-sm transition-transform group-active:scale-95">
                  <Camera className="size-3.5" aria-hidden />
                </span>
              </button>

              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <h2 className="truncate font-display text-lg font-bold tracking-wide text-foreground">
                    {identity.id}
                  </h2>
                  <button
                    type="button"
                    onClick={copyHandle}
                    aria-label="Copy handle"
                    className="rounded-lg p-1 text-muted-foreground hover:bg-surface-2 hover:text-foreground"
                  >
                    <Copy className="size-3.5" aria-hidden />
                  </button>
                </div>

                <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
                  <span className="inline-flex items-center gap-1 font-mono text-primary">
                    <KeyRound className="size-3" aria-hidden />
                    {identity.demoFallback ? "CSPRNG Keys" : identity.algorithm}
                  </span>
                  {identity.registered && (
                    <>
                      <span aria-hidden>·</span>
                      <span className="inline-flex items-center gap-1 text-emerald-500 font-medium">
                        <ShieldCheck className="size-3" aria-hidden />
                        Backup linked
                      </span>
                    </>
                  )}
                </p>
              </div>
            </div>

            {/* Mobile-Friendly Primary Actions */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setAvatarEditorOpen(true)}
                className="theme-motion flex min-h-11 items-center justify-center gap-2 rounded-xl bg-surface-2 px-3 text-xs font-semibold text-foreground hover:bg-surface-2/80"
              >
                <Camera className="size-4 text-primary" aria-hidden />
                <span>Edit Avatar</span>
              </button>

              <button
                type="button"
                onClick={() => setQrOpen(true)}
                className="theme-motion flex min-h-11 items-center justify-center gap-2 rounded-xl bg-primary px-3 text-xs font-semibold text-primary-foreground shadow-soft"
              >
                <QrCode className="size-4" aria-hidden />
                <span>Share QR</span>
              </button>
            </div>

            {/* Collapsible Cryptographic Details */}
            <div className="border-t border-border pt-2">
              <button
                type="button"
                onClick={() => setShowKeyDetails((v) => !v)}
                className="flex w-full items-center justify-between py-1 text-xs font-medium text-muted-foreground hover:text-foreground"
              >
                <span>Cryptographic key details</span>
                {showKeyDetails ? (
                  <ChevronUp className="size-4" aria-hidden />
                ) : (
                  <ChevronDown className="size-4" aria-hidden />
                )}
              </button>

              {showKeyDetails && (
                <dl className="mt-2 space-y-2 rounded-xl bg-surface-2 p-3 text-xs">
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-muted-foreground">Public key</dt>
                    <dd className="truncate font-mono text-foreground">
                      {identity.publicKeyHex.slice(0, 12)}…{identity.publicKeyHex.slice(-8)}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-muted-foreground">Algorithm</dt>
                    <dd className="text-foreground">{identity.algorithm}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-muted-foreground">Privacy</dt>
                    <dd className="text-foreground">On-device · Zero account</dd>
                  </div>
                </dl>
              )}
            </div>
          </section>
        )}

        {/* 2. Activity Counters */}
        <section className="grid grid-cols-2 gap-3">
          <div className="surface-card p-4">
            <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
              Hi balance
            </p>
            <p className="mt-1 font-display text-2xl font-bold tabular-nums">
              {hiBalance}
              <span className="text-sm font-normal text-muted-foreground">/{HI_ALLOWANCE}</span>
            </p>
            <p className="mt-0.5 text-[11px] text-muted-foreground">Refunds in 24h</p>
          </div>

          <div className="surface-card p-4">
            <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
              Matches
            </p>
            <p className="mt-1 font-display text-2xl font-bold tabular-nums">
              {activeMatches.length}
              <span className="text-sm font-normal text-muted-foreground">/{MAX_ACTIVE_MATCHES}</span>
            </p>
            <p className="mt-0.5 text-[11px] text-muted-foreground">Active slots</p>
          </div>
        </section>

        {/* 3. Streamlined Quick Navigation */}
        <nav aria-label="Profile shortcuts" className="surface-card divide-y divide-border overflow-hidden">
          <Link
            to="/pair"
            className="theme-motion flex min-h-14 items-center gap-3 px-4 py-3 hover:bg-surface-2"
          >
            <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-emerald-500/12 text-emerald-500">
              <MessageCircle className="size-4" aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold">Link Another Device</span>
              <span className="block text-xs text-muted-foreground">
                Sync your chats, pending requests &amp; contacts across devices
              </span>
            </span>
            <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          </Link>

          <Link
            to="/settings"
            className="theme-motion flex min-h-14 items-center gap-3 px-4 py-3 hover:bg-surface-2"
          >
            <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-surface-2 text-muted-foreground">
              <ShieldCheck className="size-4" aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold">Settings &amp; Safety</span>
              <span className="block text-xs text-muted-foreground">
                Blocked contacts, themes &amp; privacy architecture
              </span>
            </span>
            <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          </Link>
        </nav>

        <div className="space-y-3">
          <PWAInstallButton variant="card" />
          <PushNotificationsCard variant="card" />
        </div>

        {/* 4. Optional Cloud Sync & Account Profile (consolidated from /me) */}
        {authReady && !authed && (
          <section className="surface-card p-4 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-foreground">Cloud Sync (Optional)</p>
              <p className="text-xs text-muted-foreground">
                Sign in only if you want to back up chats &amp; profile across devices.
              </p>
            </div>
            <Link
              to="/auth"
              search={{ next: "/profile" }}
              className="theme-motion shrink-0 inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-surface-2 border border-border px-3.5 text-xs font-semibold text-foreground hover:bg-surface-2/80"
            >
              <Cloud className="size-3.5 text-primary" aria-hidden />
              <span>Sign in</span>
            </Link>
          </section>
        )}

        {authed && (
          <section className="surface-card overflow-hidden">
            <button
              type="button"
              onClick={() => setShowCloudProfile((v) => !v)}
              className="flex min-h-14 w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-surface-2"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="size-4 text-emerald-500 shrink-0" aria-hidden />
                  <span className="text-sm font-semibold text-foreground">Cloud-Synced Profile</span>
                </div>
                <p className="truncate text-xs text-muted-foreground">
                  {email || "Account linked"} · {firstName || "Set display name & interests"}
                </p>
              </div>
              {showCloudProfile ? (
                <ChevronUp className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              ) : (
                <ChevronDown className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              )}
            </button>

            {showCloudProfile && (
              <div className="border-t border-border p-4 space-y-4">
                <div className="flex items-center gap-4">
                  <div className="relative shrink-0">
                    {(avatarMode === "cartoon" ? cartoonUrl : photoUrl) ? (
                      <img
                        src={(avatarMode === "cartoon" ? cartoonUrl : photoUrl) as string}
                        alt="Synced profile avatar"
                        className="size-18 rounded-2xl object-cover border border-border"
                      />
                    ) : (
                      <CartoonAvatar
                        seed={identity?.avatarSeed || deviceId || firstName || "matchbox"}
                        size={72}
                        config={identity?.avatarConfig}
                        imageUrl={identity?.avatarDataUrl}
                      />
                    )}
                    <button
                      type="button"
                      onClick={() => fileRef.current?.click()}
                      disabled={uploadingPhoto}
                      className="absolute -bottom-1 -right-1 size-7 rounded-full bg-primary text-primary-foreground grid place-items-center border-2 border-surface shadow-sm"
                      aria-label="Upload cloud photo"
                    >
                      {uploadingPhoto ? (
                        <Loader2 className="size-3.5 animate-spin" />
                      ) : (
                        <Camera className="size-3.5" />
                      )}
                    </button>
                    <input
                      ref={fileRef}
                      type="file"
                      accept="image/*"
                      hidden
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handlePhotoUpload(f);
                      }}
                    />
                  </div>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    Optional details stored with your signed-in account for cross-device sync.
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setAvatarMode("photo")}
                    className={`min-h-10 rounded-xl text-xs font-semibold transition-colors ${
                      avatarMode === "photo"
                        ? "bg-primary text-primary-foreground"
                        : "bg-surface-2 border border-border text-muted-foreground"
                    }`}
                  >
                    Real photo
                  </button>
                  <button
                    type="button"
                    onClick={() => cartoonUrl && setAvatarMode("cartoon")}
                    disabled={!cartoonUrl}
                    className={`min-h-10 rounded-xl text-xs font-semibold transition-colors disabled:opacity-40 ${
                      avatarMode === "cartoon"
                        ? "bg-primary text-primary-foreground"
                        : "bg-surface-2 border border-border text-muted-foreground"
                    }`}
                  >
                    Cartoon
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium uppercase tracking-wide text-muted-foreground mb-1">
                      First name
                    </label>
                    <input
                      type="text"
                      value={firstName}
                      onChange={(e) => setFirstName(e.target.value)}
                      maxLength={40}
                      className="w-full rounded-xl border border-border bg-surface-2 px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/50"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium uppercase tracking-wide text-muted-foreground mb-1">
                      Age (optional)
                    </label>
                    <input
                      type="number"
                      min={18}
                      max={120}
                      value={age}
                      onChange={(e) => setAge(parseInt(e.target.value || "18", 10))}
                      className="w-full rounded-xl border border-border bg-surface-2 px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/50"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-medium uppercase tracking-wide text-muted-foreground mb-1">
                    Gender (optional)
                  </label>
                  <div className="grid grid-cols-4 gap-2">
                    {[
                      { v: "woman", l: "Woman" },
                      { v: "man", l: "Man" },
                      { v: "nonbinary", l: "Non-b." },
                      { v: "other", l: "Other" },
                    ].map((g) => (
                      <button
                        type="button"
                        key={g.v}
                        onClick={() => setGender(gender === g.v ? "" : g.v)}
                        className={`min-h-9 rounded-xl text-xs font-medium transition-colors ${
                          gender === g.v
                            ? "bg-primary text-primary-foreground"
                            : "bg-surface-2 border border-border text-muted-foreground"
                        }`}
                      >
                        {g.l}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-medium uppercase tracking-wide text-muted-foreground mb-1">
                    About you (optional)
                  </label>
                  <textarea
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    maxLength={300}
                    rows={2}
                    placeholder="Here for the music, bad at small talk."
                    className="w-full rounded-xl border border-border bg-surface-2 px-3 py-2 text-sm text-foreground resize-none focus:outline-none focus:ring-2 focus:ring-primary/50"
                  />
                  <p className="text-[11px] text-muted-foreground text-right">{bio.length}/300</p>
                </div>

                <div>
                  <label className="block text-[11px] font-medium uppercase tracking-wide text-muted-foreground mb-1">
                    Interests (up to 8)
                  </label>
                  {interests.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 mb-2">
                      {interests.map((it) => (
                        <button
                          type="button"
                          key={it}
                          onClick={() => setInterests((list) => list.filter((x) => x !== it))}
                          className="rounded-lg border border-primary/30 bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary"
                        >
                          {it} ×
                        </button>
                      ))}
                    </div>
                  )}
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={interestDraft}
                      onChange={(e) => setInterestDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key !== "Enter") return;
                        e.preventDefault();
                        const v = interestDraft.trim().slice(0, 24);
                        if (!v || interests.includes(v) || interests.length >= 8) return;
                        setInterests((l) => [...l, v]);
                        setInterestDraft("");
                      }}
                      maxLength={24}
                      placeholder="Techno, ramen, climbing…"
                      className="flex-1 rounded-xl border border-border bg-surface-2 px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/50"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const v = interestDraft.trim().slice(0, 24);
                        if (!v || interests.includes(v) || interests.length >= 8) return;
                        setInterests((l) => [...l, v]);
                        setInterestDraft("");
                      }}
                      className="rounded-xl border border-border bg-surface-2 px-3.5 text-xs font-semibold text-foreground"
                    >
                      Add
                    </button>
                  </div>
                </div>

                <div className="flex gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleSaveCloudProfile}
                    disabled={savingCloud}
                    className="flex-1 min-h-11 rounded-xl bg-primary font-display text-sm font-semibold text-primary-foreground disabled:opacity-60"
                  >
                    {savingCloud ? "Saving…" : "Save cloud profile"}
                  </button>
                  <button
                    type="button"
                    onClick={handleSignOut}
                    className="min-h-11 rounded-xl border border-border bg-surface-2 px-3.5 text-xs font-medium text-muted-foreground hover:text-foreground inline-flex items-center gap-1.5"
                  >
                    <LogOut className="size-3.5" aria-hidden />
                    Sign out
                  </button>
                </div>
              </div>
            )}
          </section>
        )}

        {/* 5. Optional Multi-Device Backup */}
        <section className="surface-card overflow-hidden">
          <button
            type="button"
            onClick={() => setShowRecovery((v) => !v)}
            className="flex min-h-14 w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-surface-2"
          >
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold">Multi-Device Recovery</span>
                <span className="text-[11px] font-semibold uppercase text-emerald-500">
                  Optional
                </span>
              </div>
              <p className="truncate text-xs text-muted-foreground">
                {identity?.recoveryEmail
                  ? `Linked to ${identity.recoveryEmail}`
                  : "No email linked · stored on this device only"}
              </p>
            </div>
            {showRecovery ? (
              <ChevronUp className="size-4 shrink-0 text-muted-foreground" aria-hidden />
            ) : (
              <ChevronDown className="size-4 shrink-0 text-muted-foreground" aria-hidden />
            )}
          </button>

          {showRecovery && (
            <div className="border-t border-border p-4 space-y-3">
              <p className="text-xs text-muted-foreground leading-relaxed">
                Optional email backup enables verified media unlocking and cross-device recovery. It
                is never shown to other users.
              </p>
              <RecoverySetup
                email={identity?.recoveryEmail}
                onSave={(recoveryEmail) => {
                  if (!identity) return;
                  const updated = { ...identity, recoveryEmail, registered: true };
                  setIdentity(updated);
                  saveCryptoIdentity(updated);
                  toast.success("Recovery email linked");
                  setShowRecovery(false);
                }}
              />
            </div>
          )}
        </section>
      </div>

      {/* Avatar Studio Sheet */}
      {identity && (
        <AvatarEditorSheet
          open={avatarEditorOpen}
          onClose={() => setAvatarEditorOpen(false)}
          identity={identity}
          initialFuzz={identity.anonymity ?? state.presence.anonymity}
          onSave={({ avatarConfig, avatarDataUrl, anonymity }) => {
            const updated = {
              ...identity,
              avatarConfig,
              avatarDataUrl,
              anonymity,
            };
            setIdentity({ avatarConfig, avatarDataUrl, anonymity });
            setPresence({ anonymity, showPhoto: !!avatarDataUrl });
            saveCryptoIdentity(updated);
            toast.success("Avatar updated");
          }}
        />
      )}

      {/* Personal Add-Me Contact QR Sheet (real /n/$shortId code) */}
      {qrOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center">
          <div
            className="absolute inset-0 bg-black/75 backdrop-blur-sm"
            onClick={() => setQrOpen(false)}
            aria-hidden
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Your Personal Contact QR"
            className="animate-rise relative w-full max-w-sm rounded-t-3xl border border-border bg-card text-card-foreground p-6 text-center shadow-lift sm:rounded-3xl space-y-4"
          >
            <button
              type="button"
              onClick={() => setQrOpen(false)}
              aria-label="Close"
              className="theme-motion absolute right-4 top-4 rounded-full p-2 text-muted-foreground hover:bg-surface-2 hover:text-foreground"
            >
              <X className="size-4" aria-hidden />
            </button>
            <div className="space-y-1">
              <h2 className="font-display text-lg font-bold">Scan to Add Me</h2>
              <p className="text-xs text-muted-foreground">
                Let someone scan this in person with Matchbox Scan or their phone camera.
              </p>
            </div>
            <MyContactCode embedded />
          </div>
        </div>
      )}
    </AppShell>
  );
}
