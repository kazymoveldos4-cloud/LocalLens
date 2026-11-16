import { kk } from "../shared/i18n";
import { createClient } from "@supabase/supabase-js";
const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
if (key && !key.startsWith("sb_publishable_"))
  throw new Error(kk.errors.supabaseKey);
if (Boolean(url) !== Boolean(key)) throw new Error(kk.errors.supabaseVariables);
export const supabase =
  url && key
    ? createClient(url, key, {
        auth: {
          persistSession: false,
          autoRefreshToken: true,
          detectSessionInUrl: false,
        },
      })
    : null;
export const isSupabaseConfigured = supabase !== null;
