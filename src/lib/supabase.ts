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

export async function initSupabaseClient(): Promise<SupabaseClient | null> {
  if (clientInstance) {
    return clientInstance;
  }

  if (!initPromise) {
    initPromise = (async () => {
      try {
        const res = await fetch("/api/config", { cache: "no-store" });
        if (!res.ok) return null;
        const data = (await res.json()) as {
          supabaseUrl?: string;
          supabaseAnonKey?: string;
        };
        if (isValidConfig(data.supabaseUrl, data.supabaseAnonKey)) {
          clientInstance = buildClient(data.supabaseUrl!, data.supabaseAnonKey!);
          return clientInstance;
        }
      } catch {
        // Ignore network errors during boot config check
      }
      return null;
    })();
  }

  return initPromise;
}
