import { createClient, type SupabaseClient } from "@supabase/supabase-js";

function isValidConfig(url?: string, key?: string): boolean {
  return Boolean(
    url &&
      url.trim().startsWith("http") &&
      key &&
      key.trim().length > 10
  );
}

function buildClient(url: string, key: string): SupabaseClient {
  return createClient(url.trim(), key.trim(), {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });
}

const buildTimeUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const buildTimeKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

let clientInstance: SupabaseClient | null = isValidConfig(buildTimeUrl, buildTimeKey)
  ? buildClient(buildTimeUrl!, buildTimeKey!)
  : null;

let initPromise: Promise<SupabaseClient | null> | null = null;

export function getSupabaseClient(): SupabaseClient | null {
  return clientInstance;
}

export function isSupabaseReady(): boolean {
  return clientInstance !== null;
}

const PUBLIC_CONFIG_CACHE_KEY = "korafin_public_supabase_cfg";

function readCachedConfig(): { url: string; key: string } | null {
  try {
    const raw = window.localStorage.getItem(PUBLIC_CONFIG_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { url?: unknown; key?: unknown };
    if (
      typeof parsed.url === "string" &&
      typeof parsed.key === "string" &&
      isValidConfig(parsed.url, parsed.key)
    ) {
      return { url: parsed.url, key: parsed.key };
    }
  } catch {
    // Ignore storage errors
  }
  return null;
}

function writeCachedConfig(url: string, key: string): void {
  try {
    window.localStorage.setItem(
      PUBLIC_CONFIG_CACHE_KEY,
      JSON.stringify({ url: url.trim(), key: key.trim() })
    );
  } catch {
    // Ignore storage quota or private mode errors
  }
}

export async function initSupabaseClient(): Promise<SupabaseClient | null> {
  if (clientInstance) {
    return clientInstance;
  }

  if (!initPromise) {
    initPromise = (async () => {
      try {
        const res = await fetch("/api/config", { cache: "no-store" });
        if (res.ok) {
          const data = (await res.json()) as {
            supabaseUrl?: string;
            supabaseAnonKey?: string;
          };
          if (isValidConfig(data.supabaseUrl, data.supabaseAnonKey)) {
            writeCachedConfig(data.supabaseUrl!, data.supabaseAnonKey!);
            clientInstance = buildClient(data.supabaseUrl!, data.supabaseAnonKey!);
            return clientInstance;
          }
        }
      } catch {
        // Fallback to cached public config when offline
      }

      const cached = readCachedConfig();
      if (cached) {
        clientInstance = buildClient(cached.url, cached.key);
        return clientInstance;
      }

      return null;
    })();
  }

  return initPromise;
}
