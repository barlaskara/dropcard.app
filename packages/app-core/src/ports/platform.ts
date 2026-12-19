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

export interface StoredChatRecord<TMeta = unknown, TMessage = unknown> {
  chatId: string;
  expiresAt: string | null;
  updatedAt: number;
  meta?: TMeta;
  messages: TMessage[];
  hasMore?: boolean;
}

export interface AsyncChatCachePort {
  isAvailable(): Promise<boolean>;
  getChat<TMeta, TMessage>(
    chatId: string,
  ): Promise<StoredChatRecord<TMeta, TMessage> | null>;
  putChat<TMeta, TMessage>(record: StoredChatRecord<TMeta, TMessage>): Promise<void>;
  deleteChat(chatId: string): Promise<void>;
  getAllChatSummaries<T>(): Promise<T[]>;
  putAllChatSummaries<T extends { id: string }>(chats: T[]): Promise<void>;
  pruneToChatIds(activeIds: Set<string>): Promise<void>;
  getMeta<T = unknown>(key: string): Promise<T | null>;
  setMeta<T = unknown>(key: string, value: T): Promise<void>;
  runAtomicMigration<TMeta, TMessage, TSummary extends { id: string }>(input: {
    chats: Array<StoredChatRecord<TMeta, TMessage>>;
    summaries: TSummary[];
    migrationKey: string;
    migratedAt: number;
  }): Promise<void>;
  clearAll(): Promise<void>;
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
