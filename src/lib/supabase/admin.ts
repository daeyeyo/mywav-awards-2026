import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const globalForAdmin = globalThis as unknown as {
  __mywavAdminClient?: { key: string; client: SupabaseClient };
};

export function hasSupabaseAdminEnv(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.SUPABASE_SERVICE_ROLE_KEY
  );
}

export function createAdminSupabaseClient(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceKey) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY environment variable."
    );
  }

  const cacheKey = `${url}::${serviceKey}`;
  if (globalForAdmin.__mywavAdminClient?.key === cacheKey) {
    return globalForAdmin.__mywavAdminClient.client;
  }

  const client = createClient(url, serviceKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });

  globalForAdmin.__mywavAdminClient = { key: cacheKey, client };
  return client;
}
