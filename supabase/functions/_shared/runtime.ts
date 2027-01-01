import { createClient } from 'jsr:@supabase/supabase-js@2.121.0';
import { billingHandler } from './billing.mjs';

export function serveBilling(route: string) {
  const env = (key: string) => Deno.env.get(key);
  const admin = createClient(env('SUPABASE_URL')!, env('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  Deno.serve(billingHandler(route, {
    env,
    async getUser(jwt: string) {
      const { data, error } = await admin.auth.getUser(jwt);
      return error ? null : data.user;
    },
    async rpc(name: string, args: Record<string, unknown>) {
      const { data, error } = await admin.rpc(name, args);
      if (error) throw error;
      return data;
    },
  }));
}
