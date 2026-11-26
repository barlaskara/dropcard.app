export interface StoragePort {
  getItem(key: string): string | null | Promise<string | null>;
  setItem(key: string, value: string): void | Promise<void>;
  removeItem(key: string): void | Promise<void>;
}

export interface SyncStoragePort {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface GeoPosition {
  lat: number;
  lng: number;
  accuracyM?: number | null;
}

export interface GeolocationPort {
  getCurrentPosition(options?: {
    highAccuracy?: boolean;
    timeoutMs?: number;
  }): Promise<GeoPosition>;
}

export interface HapticsPort {
  vibrate(pattern: number | number[]): void | Promise<void>;
}

export interface NetworkPort {
  isOnline(): boolean;
  subscribe(listener: (online: boolean) => void): () => void;
}

export type HttpQueryParams = Record<string, string | number | boolean | undefined>;

export interface HttpTransport {
  get<T>(path: string, query?: HttpQueryParams): Promise<T>;
  post<T>(path: string, body?: Record<string, unknown>): Promise<T>;
}

export interface AvatarUploadResult {
  remoteUrl: string;
}

export interface AvatarStoragePort {
  uploadProfilePhoto(blob: Blob): Promise<AvatarUploadResult | null>;
}
