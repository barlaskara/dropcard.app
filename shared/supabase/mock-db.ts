/**
 * In-memory mock database for Supabase tables when no external database
 * credentials are provided. Provides an ephemeral, fully-functional in-memory
 * backend that satisfies all server functions and prevents "fetch failed" errors.
 */

type RecordRow = Record<string, any>;

// In-memory data store across server restarts in this process (empty — no sample entries)
export const memoryStore: Record<string, RecordRow[]> = {
  devices: [],
  device_challenges: [],
  qr_codes: [],
  chats: [],
  messages: [],
  spaces: [],
  space_offers: [],
  offer_redemptions: [],
  pool_checkins: [],
  push_subscriptions: [],
  profiles: [],
  contact_requests: [],
};

function getTable(name: string): RecordRow[] {
  if (!memoryStore[name]) {
    memoryStore[name] = [];
  }
  return memoryStore[name];
}

function generateUuid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    try {
      return crypto.randomUUID();
    } catch {
      // Fall through
    }
  }
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    bytes[6] = (bytes[6]! & 0x0f) | 0x40;
    bytes[8] = (bytes[8]! & 0x3f) | 0x80;
    const hex: string[] = [];
    for (let i = 0; i < 16; i++) {
      const h = bytes[i]!.toString(16);
      hex.push(h.length === 1 ? "0" + h : h);
    }
    return (
      hex.slice(0, 4).join("") + "-" +
      hex.slice(4, 6).join("") + "-" +
      hex.slice(6, 8).join("") + "-" +
      hex.slice(8, 10).join("") + "-" +
      hex.slice(10, 16).join("")
    );
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

type FilterFn = (row: RecordRow) => boolean;

export class MockQueryBuilder {
  private tableName: string;
  private filters: FilterFn[] = [];
  private orderFields: { col: string; ascending: boolean }[] = [];
  private limitCount?: number;
  private action: "select" | "insert" | "update" | "upsert" | "delete" = "select";
  private payload: any = null;
  private selectCols: string = "*";
  private isSingle = false;
  private isMaybeSingle = false;

  constructor(tableName: string) {
    this.tableName = tableName;
  }

  select(columns: string = "*", _options?: { count?: string; head?: boolean }): this {
    if (this.action === "select") {
      this.selectCols = columns;
    }
    return this;
  }

  insert(values: any): this {
    this.action = "insert";
    this.payload = values;
    return this;
  }

  update(values: any): this {
    this.action = "update";
    this.payload = values;
    return this;
  }

  upsert(values: any, _options?: { onConflict?: string }): this {
    this.action = "upsert";
    this.payload = values;
    return this;
  }

  delete(): this {
    this.action = "delete";
    return this;
  }

  eq(col: string, val: any): this {
    this.filters.push((row) => row[col] === val);
    return this;
  }

  neq(col: string, val: any): this {
    this.filters.push((row) => row[col] !== val);
    return this;
  }

  gt(col: string, val: any): this {
    this.filters.push((row) => {
      const v = row[col];
      if (typeof v === "string" && !isNaN(Date.parse(v)) && typeof val === "string" && !isNaN(Date.parse(val))) {
        return new Date(v).getTime() > new Date(val).getTime();
      }
      return v > val;
    });
    return this;
  }

  gte(col: string, val: any): this {
    this.filters.push((row) => {
      const v = row[col];
      if (typeof v === "string" && !isNaN(Date.parse(v)) && typeof val === "string" && !isNaN(Date.parse(val))) {
        return new Date(v).getTime() >= new Date(val).getTime();
      }
      return v >= val;
    });
    return this;
  }

  lt(col: string, val: any): this {
    this.filters.push((row) => {
      const v = row[col];
      if (typeof v === "string" && !isNaN(Date.parse(v)) && typeof val === "string" && !isNaN(Date.parse(val))) {
        return new Date(v).getTime() < new Date(val).getTime();
      }
      return v < val;
    });
    return this;
  }

  lte(col: string, val: any): this {
    this.filters.push((row) => {
      const v = row[col];
      if (typeof v === "string" && !isNaN(Date.parse(v)) && typeof val === "string" && !isNaN(Date.parse(val))) {
        return new Date(v).getTime() <= new Date(val).getTime();
      }
      return v <= val;
    });
    return this;
  }

  is(col: string, val: any): this {
    this.filters.push((row) => {
      if (val === null) return row[col] === null || row[col] === undefined;
      return row[col] === val;
    });
    return this;
  }

  not(col: string, op: string, val: any): this {
    this.filters.push((row) => {
      if (op === "is" && val === null) {
        return row[col] !== null && row[col] !== undefined;
      }
      return row[col] !== val;
    });
    return this;
  }

  in(col: string, values: any[]): this {
    const set = new Set(values);
    this.filters.push((row) => set.has(row[col]));
    return this;
  }

  or(filterString: string): this {
    // PostgREST or filter syntax: e.g. "device_id.eq.abc,user_id.eq.xyz"
    // or "expires_at.is.null,expires_at.gt.2026-10-25T..."
    const clauses = filterString.split(",").map((s) => s.trim()).filter(Boolean);
    this.filters.push((row) => {
      return clauses.some((clause) => {
        if (clause.includes(".ilike.")) {
          const [col, val] = clause.split(".ilike.");
          if (!col || val === undefined) return false;
          return String(row[col] ?? "").toLowerCase() === String(val).toLowerCase();
        }
        if (clause.includes(".eq.")) {
          const [col, val] = clause.split(".eq.");
          if (!col) return false;
          return String(row[col]) === String(val);
        }
        if (clause.includes(".neq.")) {
          const [col, val] = clause.split(".neq.");
          if (!col) return false;
          return String(row[col]) !== String(val);
        }
        if (clause.includes(".is.null")) {
          const col = clause.replace(".is.null", "");
          return row[col] === null || row[col] === undefined;
        }
        if (clause.includes(".gt.")) {
          const [col, val] = clause.split(".gt.");
          if (!col || !val) return false;
          const v = row[col];
          if (typeof v === "string" && !isNaN(Date.parse(v))) {
            return new Date(v).getTime() > new Date(val).getTime();
          }
          return v > val;
        }
        if (clause.includes(".lt.")) {
          const [col, val] = clause.split(".lt.");
          if (!col || !val) return false;
          const v = row[col];
          if (typeof v === "string" && !isNaN(Date.parse(v))) {
            return new Date(v).getTime() < new Date(val).getTime();
          }
          return v < val;
        }
        return false;
      });
    });
    return this;
  }

  order(col: string, options?: { ascending?: boolean }): this {
    this.orderFields.push({ col, ascending: options?.ascending !== false });
    return this;
  }

  limit(count: number): this {
    this.limitCount = count;
    return this;
  }

  single(): this {
    this.isSingle = true;
    return this;
  }

  maybeSingle(): this {
    this.isMaybeSingle = true;
    return this;
  }

  private resolveForeignKeys(row: RecordRow): RecordRow {
    const copy = { ...row };
    // Expand qr_codes if referenced
    if (copy.qr_code_id && (this.selectCols.includes("qr_codes") || this.selectCols === "*")) {
      const qr = memoryStore.qr_codes?.find((q) => q.id === copy.qr_code_id);
      if (qr) {
        copy.qr_codes = {
          message: qr.message,
          short_id: qr.short_id,
          label: qr.label ?? null,
          claim_limit: qr.claim_limit ?? 1,
          claims_used: qr.claims_used ?? 0,
          doodle_hex: qr.doodle_hex ?? null,
          lat: qr.lat ?? null,
          lng: qr.lng ?? null,
          radius_m: qr.radius_m ?? null,
          location_label: qr.location_label ?? null,
        };
      }
    }
    // Expand profiles if requested
    if (copy.user_id && this.selectCols.includes("profiles")) {
      const profile = memoryStore.profiles?.find((p) => p.id === copy.user_id) ?? null;
      copy.profiles = profile;
    }
    return copy;
  }

  private execute(): { data: any; error: any; count?: number } {
    const table = getTable(this.tableName);

    if (this.action === "insert") {
      const items: RecordRow[] = Array.isArray(this.payload) ? this.payload : [this.payload];
      const inserted: RecordRow[] = [];
      const now = new Date().toISOString();

      for (const item of items) {
        const row: RecordRow = {
          id: item.id || generateUuid(),
          created_at: item.created_at || now,
          updated_at: item.updated_at || now,
          ...item,
        };
        // Table specific defaults
        if (this.tableName === "qr_codes") {
          row.kind = row.kind || "note";
          row.claims_used = row.claims_used ?? 0;
          row.locked = row.locked ?? false;
          row.doodle_hex = row.doodle_hex ?? null;
          row.doodle_variants_hex = Array.isArray(row.doodle_variants_hex)
            ? row.doodle_variants_hex
            : [];
          row.expires_at = row.expires_at || new Date(Date.now() + 48 * 3600 * 1000).toISOString();
        } else if (this.tableName === "device_challenges") {
          row.expires_at = row.expires_at || new Date(Date.now() + 5 * 60 * 1000).toISOString();
          row.used_at = row.used_at || null;
        } else if (this.tableName === "chats") {
          row.last_activity_at = row.last_activity_at || now;
          row.keep_a = row.keep_a ?? false;
          row.keep_b = row.keep_b ?? false;
          row.kind = row.kind || "note";
          if (row.expires_at === undefined) {
            row.expires_at =
              row.kind === "contact"
                ? null
                : new Date(Date.now() + 48 * 3600 * 1000).toISOString();
          }
        }
        table.push(row);
        inserted.push(this.resolveForeignKeys(row));
      }

      if (this.isSingle) {
        return { data: inserted[0] ?? null, error: null };
      }
      return { data: Array.isArray(this.payload) ? inserted : inserted[0] ?? null, error: null };
    }

    if (this.action === "update") {
      let matchedCount = 0;
      const updatedRows: RecordRow[] = [];
      const now = new Date().toISOString();

      for (let i = 0; i < table.length; i++) {
        const row = table[i];
        if (!row) continue;
        const matches = this.filters.every((f) => f(row));
        if (matches) {
          matchedCount++;
          const updated = { ...row, ...this.payload, updated_at: now };
          table[i] = updated;
          updatedRows.push(this.resolveForeignKeys(updated));
        }
      }

      if (this.isSingle || this.isMaybeSingle) {
        return { data: updatedRows[0] ?? null, error: null, count: matchedCount };
      }
      return { data: updatedRows, error: null, count: matchedCount };
    }

    if (this.action === "upsert") {
      const items: RecordRow[] = Array.isArray(this.payload) ? this.payload : [this.payload];
      const result: RecordRow[] = [];
      const now = new Date().toISOString();

      for (const item of items) {
        let existingIdx = -1;
        if (this.tableName === "pool_checkins" && item.space_id && item.visitor_key) {
          existingIdx = table.findIndex(
            (r) => r.space_id === item.space_id && r.visitor_key === item.visitor_key,
          );
        } else if (this.tableName === "push_subscriptions" && item.endpoint) {
          existingIdx = table.findIndex((r) => r.endpoint === item.endpoint);
        } else {
          const keyCol = item.user_id ? "user_id" : item.id ? "id" : null;
          existingIdx = keyCol ? table.findIndex((r) => r[keyCol] === item[keyCol]) : -1;
        }
        if (existingIdx >= 0) {
          const merged = { ...table[existingIdx], ...item, updated_at: now };
          table[existingIdx] = merged;
          result.push(this.resolveForeignKeys(merged));
        } else {
          const created: RecordRow = {
            id: item.id || generateUuid(),
            created_at: item.created_at || now,
            updated_at: item.updated_at || now,
            ...item,
          };
          table.push(created);
          result.push(this.resolveForeignKeys(created));
        }
      }

      if (this.isSingle) return { data: result[0] ?? null, error: null };
      return { data: Array.isArray(this.payload) ? result : result[0] ?? null, error: null };
    }

    if (this.action === "delete") {
      const remaining: RecordRow[] = [];
      const deleted: RecordRow[] = [];
      for (const row of table) {
        if (this.filters.every((f) => f(row))) {
          deleted.push(this.resolveForeignKeys(row));
        } else {
          remaining.push(row);
        }
      }
      memoryStore[this.tableName] = remaining;
      return { data: deleted, error: null, count: deleted.length };
    }

    // Default: SELECT
    let rows = table.filter((row) => this.filters.every((f) => f(row)));

    // Apply orders
    for (const { col, ascending } of this.orderFields) {
      rows.sort((a, b) => {
        const valA = a[col];
        const valB = b[col];
        if (valA === valB) return 0;
        if (valA == null) return ascending ? -1 : 1;
        if (valB == null) return ascending ? 1 : -1;
        if (typeof valA === "string" && !isNaN(Date.parse(valA)) && typeof valB === "string" && !isNaN(Date.parse(valB))) {
          return ascending ? new Date(valA).getTime() - new Date(valB).getTime() : new Date(valB).getTime() - new Date(valA).getTime();
        }
        return ascending ? (valA > valB ? 1 : -1) : (valA < valB ? 1 : -1);
      });
    }

    // Apply limit
    if (this.limitCount !== undefined && this.limitCount >= 0) {
      rows = rows.slice(0, this.limitCount);
    }

    const resolved = rows.map((r) => this.resolveForeignKeys(r));

    if (this.isSingle) {
      if (resolved.length === 0) {
        return { data: null, error: { message: "JSON object requested, multiple (or no) rows returned" } };
      }
      return { data: resolved[0], error: null };
    }

    if (this.isMaybeSingle) {
      return { data: resolved[0] ?? null, error: null };
    }

    return { data: resolved, error: null, count: resolved.length };
  }

  // Make awaitable as a thenable Promise
  then<TResult1 = any, TResult2 = never>(
    onfulfilled?: ((value: { data: any; error: any; count?: number }) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null,
  ): Promise<TResult1 | TResult2> {
    const result = this.execute();
    return Promise.resolve(result).then(onfulfilled, onrejected);
  }
}

type MockAccount = {
  id: string;
  email: string;
  passwordHash: string | null;
  user_metadata: Record<string, any>;
};

const mockAccountsByEmail = new Map<string, MockAccount>();
const mockAccountsById = new Map<string, MockAccount>();
let activeMockUserId: string | null = null;
const mockAuthListeners = new Set<(event: string, session: any) => void>();

async function hashPreviewPassword(password: string): Promise<string> {
  const bytes = new TextEncoder().encode(`dropnote-preview:${password}`);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function buildMockUser(acc: MockAccount) {
  return {
    id: acc.id,
    email: acc.email,
    app_metadata: {},
    user_metadata: { ...acc.user_metadata },
    identities: [{ id: acc.id, user_id: acc.id, provider: "email" }],
  };
}

function buildMockSession(acc: MockAccount) {
  return {
    access_token: `mock-session-${acc.id}`,
    token_type: "bearer",
    user: buildMockUser(acc),
  };
}

function notifyMockAuthListeners(event: string, session: any) {
  for (const cb of mockAuthListeners) {
    try {
      cb(event, session);
    } catch {
      // ignore listener errors
    }
  }
}

export function createMockSupabaseClient() {
  return {
    from(tableName: string) {
      return new MockQueryBuilder(tableName);
    },
    auth: {
      admin: {
        getUserById: async (id: string) => {
          const acc = mockAccountsById.get(id);
          return {
            data: {
              user: acc
                ? buildMockUser(acc)
                : { id, email: "preview@dropnote.ch", app_metadata: {}, user_metadata: {} },
            },
            error: null,
          };
        },
        deleteUser: async (id: string) => {
          const acc = mockAccountsById.get(id);
          if (acc) {
            mockAccountsById.delete(id);
            mockAccountsByEmail.delete(acc.email);
          }
          if (activeMockUserId === id) {
            activeMockUserId = null;
            notifyMockAuthListeners("SIGNED_OUT", null);
          }
          return { data: { user: null }, error: null };
        },
      },
      getSession: async () => {
        const acc = activeMockUserId ? mockAccountsById.get(activeMockUserId) : null;
        return {
          data: { session: acc ? buildMockSession(acc) : null },
          error: null,
        };
      },
      getUser: async () => {
        const acc = activeMockUserId ? mockAccountsById.get(activeMockUserId) : null;
        return {
          data: { user: acc ? buildMockUser(acc) : null },
          error: null,
        };
      },
      getClaims: async (token: string) => ({
        data: { claims: { sub: token || "mock-user-id" } },
        error: null,
      }),
      onAuthStateChange: (cb: (event: string, session: any) => void) => {
        mockAuthListeners.add(cb);
        return {
          data: {
            subscription: {
              unsubscribe: () => {
                mockAuthListeners.delete(cb);
              },
            },
          },
        };
      },
      signOut: async () => {
        activeMockUserId = null;
        notifyMockAuthListeners("SIGNED_OUT", null);
        return { error: null };
      },
      signInWithOtp: async () => ({ data: {}, error: null }),
      signUp: async (creds: {
        email: string;
        password: string;
        options?: { data?: Record<string, any> };
      }) => {
        const cleanEmail = creds.email.trim().toLowerCase();
        if (mockAccountsByEmail.has(cleanEmail)) {
          return {
            data: { user: null, session: null },
            error: { message: "User already registered", code: "user_already_exists" },
          };
        }
        const id = crypto.randomUUID();
        const acc: MockAccount = {
          id,
          email: cleanEmail,
          passwordHash: await hashPreviewPassword(creds.password),
          user_metadata: { ...(creds.options?.data ?? {}), has_password: true },
        };
        mockAccountsByEmail.set(cleanEmail, acc);
        mockAccountsById.set(id, acc);
        activeMockUserId = id;
        const session = buildMockSession(acc);
        notifyMockAuthListeners("SIGNED_IN", session);
        return { data: { user: session.user, session }, error: null };
      },
      signInWithPassword: async (creds: { email: string; password: string }) => {
        const cleanEmail = creds.email.trim().toLowerCase();
        const acc = mockAccountsByEmail.get(cleanEmail);
        if (!acc || !acc.passwordHash) {
          return {
            data: { user: null, session: null },
            error: { message: "Invalid login credentials" },
          };
        }
        const hash = await hashPreviewPassword(creds.password);
        if (hash !== acc.passwordHash) {
          return {
            data: { user: null, session: null },
            error: { message: "Invalid login credentials" },
          };
        }
        activeMockUserId = acc.id;
        const session = buildMockSession(acc);
        notifyMockAuthListeners("SIGNED_IN", session);
        return { data: { user: session.user, session }, error: null };
      },
      updateUser: async (attrs: { password?: string; data?: Record<string, any> }) => {
        const acc = activeMockUserId ? mockAccountsById.get(activeMockUserId) : null;
        if (!acc) {
          return { data: { user: null }, error: { message: "Not authenticated" } };
        }
        if (attrs.password) {
          acc.passwordHash = await hashPreviewPassword(attrs.password);
        }
        if (attrs.data) {
          acc.user_metadata = { ...acc.user_metadata, ...attrs.data };
        }
        const session = buildMockSession(acc);
        notifyMockAuthListeners("USER_UPDATED", session);
        return { data: { user: session.user }, error: null };
      },
      verifyOtp: async () => ({ data: { user: null, session: null }, error: null }),
    },
    channel: (topic = "default", _opts?: any) => {
      type BroadcastHandler = { event: string; cb: (msg: { event: string; payload: any }) => void };
      const handlers: BroadcastHandler[] = [];

      const g = globalThis as {
        __dropnoteMockChannels?: Map<string, Set<(event: string, payload: any) => void>>;
        __dropnoteMockBc?: BroadcastChannel | null;
      };
      if (!g.__dropnoteMockChannels) {
        g.__dropnoteMockChannels = new Map();
      }
      const hub = g.__dropnoteMockChannels;

      if (typeof BroadcastChannel !== "undefined" && g.__dropnoteMockBc === undefined) {
        try {
          const bc = new BroadcastChannel("dropnote-mock-realtime");
          bc.onmessage = (ev) => {
            const data = ev.data as { topic?: string; event?: string; payload?: any } | null;
            if (!data?.topic || !data?.event) return;
            const listeners = hub.get(data.topic);
            if (!listeners) return;
            for (const fn of listeners) {
              try {
                fn(data.event, data.payload);
              } catch {
                // ignore listener error
              }
            }
          };
          g.__dropnoteMockBc = bc;
        } catch {
          g.__dropnoteMockBc = null;
        }
      }

      const dispatchLocal = (event: string, payload: any, viaBc = true) => {
        const listeners = hub.get(topic);
        if (listeners) {
          for (const fn of listeners) {
            try {
              fn(event, payload);
            } catch {
              // ignore listener error
            }
          }
        }
        if (viaBc && g.__dropnoteMockBc) {
          try {
            g.__dropnoteMockBc.postMessage({ topic, event, payload });
          } catch {
            // ignore BroadcastChannel clone errors
          }
        }
      };

      const dispatcher = (ev: string, payload: any) => {
        for (const h of handlers) {
          if (h.event === "*" || h.event === ev) {
            h.cb({ event: ev, payload });
          }
        }
      };

      const ch = {
        on: (type: string, filter: { event?: string } | any, cb: (msg: any) => void) => {
          if (type === "broadcast" && typeof cb === "function") {
            handlers.push({ event: filter?.event || "*", cb });
          }
          return ch;
        },
        subscribe: (cb?: (status: string) => void) => {
          let set = hub.get(topic);
          if (!set) {
            set = new Set();
            hub.set(topic, set);
          }
          set.add(dispatcher);
          cb?.("SUBSCRIBED");
          return ch;
        },
        unsubscribe: () => {
          const set = hub.get(topic);
          if (set) {
            set.delete(dispatcher);
            if (set.size === 0) hub.delete(topic);
          }
        },
        httpSend: async (event: string, payload: any) => {
          dispatchLocal(event, payload, true);
          return { success: true as const };
        },
        send: async (msg: { type?: string; event: string; payload?: any }) => {
          if (msg?.event) {
            dispatchLocal(msg.event, msg.payload, true);
          }
          return "ok" as const;
        },
      };
      return ch;
    },
    removeChannel: async (ch?: { unsubscribe?: () => void }) => {
      ch?.unsubscribe?.();
      return "ok" as const;
    },
    storage: {
      from: () => ({
        upload: async () => ({ data: { path: "" }, error: null }),
        getPublicUrl: () => ({
          data: { publicUrl: "" },
        }),
      }),
    },
    rpc: async () => ({ data: null, error: null }),
  };
}
