import { createBrowserClient } from "@supabase/ssr";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

type BrowserDatabase = {
  public: {
    Tables: Record<string, never>;
  };
};

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error("NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY must be configured.");
}

const resolvedSupabaseUrl = supabaseUrl;
const resolvedSupabaseAnonKey = supabaseAnonKey;

let browserClient: SupabaseClient<BrowserDatabase> | undefined;
let serviceRoleClient: SupabaseClient | undefined;

function getServiceRoleKey() {
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!serviceRoleKey) {
    throw new Error("SUPABASE_SERVICE_ROLE_KEY is not configured.");
  }

  return serviceRoleKey;
}

export function createBrowserSupabaseClient() {
  if (!browserClient) {
    browserClient = createBrowserClient<BrowserDatabase>(
      resolvedSupabaseUrl,
      resolvedSupabaseAnonKey,
      {
        auth: {
          autoRefreshToken: true,
          persistSession: true,
          detectSessionInUrl: true,
          flowType: "pkce",
        },
      }
    );
  }

  return browserClient;
}

function getServiceRoleClient() {
  if (!serviceRoleClient) {
    serviceRoleClient = createClient(resolvedSupabaseUrl, getServiceRoleKey(), {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });
  }

  return serviceRoleClient;
}

export const supabase = createBrowserSupabaseClient();

export const supabaseServer = new Proxy({} as SupabaseClient, {
  get(_target, propertyKey) {
    const client = getServiceRoleClient();
    const value = client[propertyKey as keyof SupabaseClient];
    return typeof value === "function" ? value.bind(client) : value;
  },
});
