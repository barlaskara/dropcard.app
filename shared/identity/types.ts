export interface AvatarCustomConfig {
  backIndex?: number;
  skinIndex?: number;
  hairIndex?: number;
  hairStyle?: number;
  eyes?: number;
  mouth?: number;
  accessory?: number;
}

export interface Identity {
  /** Short human-readable fingerprint (e.g. MB-4KQ2-P1X) */
  id: string;
  /** Hex-encoded Ed25519 signing public key */
  publicKeyHex: string;
  /** Hex-encoded X25519 encryption public key */
  encryptionKeyHex: string;
  /** Algorithm descriptor */
  algorithm: string;
  /** Whether fallback CSPRNG bytes were used if WebCrypto Ed25519 is unsupported */
  demoFallback: boolean;
  /** Timestamp when identity was minted */
  createdAt: number;
  /** Whether this identity has registered recovery email */
  registered: boolean;
  recoveryEmail?: string;
  avatarSeed?: string;
  avatarConfig?: AvatarCustomConfig;
  avatarDataUrl?: string;
  anonymity?: number;
}
