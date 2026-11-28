import { createClient } from '@supabase/supabase-js';

const RUNTIME_CONFIG_KEY = 'kinetic_supabase_config_v1';

let cachedClient = null;
let cachedKeySignature = '';

export const SUPABASE_SCHEMA_SQL = `create table if not exists public.user_vault (
  user_id uuid primary key references auth.users(id) on delete cascade,
  payload jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.user_vault enable row level security;

drop policy if exists "Users can read own workout vault" on public.user_vault;
create policy "Users can read own workout vault"
  on public.user_vault for select using (auth.uid() = user_id);

drop policy if exists "Users can insert own workout vault" on public.user_vault;
create policy "Users can insert own workout vault"
  on public.user_vault for insert with check (auth.uid() = user_id);

drop policy if exists "Users can update own workout vault" on public.user_vault;
create policy "Users can update own workout vault"
  on public.user_vault for update
  using (auth.uid() = user_id) with check (auth.uid() = user_id);`;

export function getSupabaseConfig() {
  const envUrl = (import.meta.env.VITE_SUPABASE_URL || import.meta.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
  const envKey = (import.meta.env.VITE_SUPABASE_ANON_KEY || import.meta.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || import.meta.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY || '').trim();
  if (envUrl && envKey && !envUrl.includes('your-project-ref')) {
    return { url: envUrl, anonKey: envKey, source: 'env' };
  }

  try {
    const raw = localStorage.getItem(RUNTIME_CONFIG_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed?.url && parsed?.anonKey) {
      return { url: parsed.url.trim(), anonKey: parsed.anonKey.trim(), source: 'local' };
    }
  } catch {
    // Ignore parse errors
  }
  return null;
}

export function saveRuntimeSupabaseConfig(url, anonKey) {
  localStorage.setItem(
    RUNTIME_CONFIG_KEY,
    JSON.stringify({ url: url.trim(), anonKey: anonKey.trim() })
  );
  cachedClient = null;
  cachedKeySignature = '';
}

export function clearRuntimeSupabaseConfig() {
  localStorage.removeItem(RUNTIME_CONFIG_KEY);
  cachedClient = null;
  cachedKeySignature = '';
}

export function getSupabaseClient() {
  const cfg = getSupabaseConfig();
  if (!cfg) return null;

  const sig = `${cfg.url}::${cfg.anonKey}`;
  if (cachedClient && cachedKeySignature === sig) {
    return cachedClient;
  }

  cachedClient = createClient(cfg.url, cfg.anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });
  cachedKeySignature = sig;
  return cachedClient;
}

function mergeByKeyPreferNewest(primaryList = [], secondaryList = [], keyFn) {
  const map = new Map();
  secondaryList.forEach((item) => map.set(keyFn(item), item));
  primaryList.forEach((item) => map.set(keyFn(item), item));
  return Array.from(map.values());
}

/**
 * Offline-first conflict-safe merge between local device state and cloud vault.
 *  - Workouts & Custom Exercises: Union by ID so an offline gym session is never lost.
 *  - Bodyweight Logs: Union by date, preferring the newer snapshot's value on same-day edits.
 *  - Templates, Settings, ActiveWorkout: Uses whichever snapshot has the newer `updatedAt`.
 */
export function mergeVaultStates(localState, cloudPayload) {
  if (!cloudPayload || typeof cloudPayload !== 'object') {
    return localState;
  }

  const localTs = Number(localState.updatedAt || 0);
  const cloudTs = Number(cloudPayload.updatedAt || 0);
  const cloudIsNewer = cloudTs >= localTs;

  const primary = cloudIsNewer ? cloudPayload : localState;
  const secondary = cloudIsNewer ? localState : cloudPayload;

  const mergedWorkouts = mergeByKeyPreferNewest(
    primary.workouts || [],
    secondary.workouts || [],
    (w) => w.id
  ).filter((w) => !String(w.id).startsWith('wk-seed-')).sort((a, b) => a.date.localeCompare(b.date));

  const mergedBodyweight = mergeByKeyPreferNewest(
    primary.bodyweightLogs || [],
    secondary.bodyweightLogs || [],
    (b) => b.date
  ).filter((b) => !/^bw-[1-6]$/.test(String(b.id))).sort((a, b) => a.date.localeCompare(b.date));

  const mergedCustomEx = mergeByKeyPreferNewest(
    primary.customExercises || [],
    secondary.customExercises || [],
    (e) => e.id
  );

  return {
    ...localState,
    ...primary,
    workouts: mergedWorkouts,
    bodyweightLogs: mergedBodyweight,
    customExercises: mergedCustomEx,
    templates: primary.templates?.length ? primary.templates : secondary.templates || [],
    settings: { ...(secondary.settings || {}), ...(primary.settings || {}) },
    activeWorkout:
      primary.activeWorkout !== undefined ? primary.activeWorkout : secondary.activeWorkout || null,
    updatedAt: Math.max(localTs, cloudTs, Date.now()),
  };
}

export async function pullCloudVault(supabase, userId) {
  const { data, error } = await supabase
    .from('user_vault')
    .select('payload, updated_at')
    .eq('user_id', userId)
    .maybeSingle();

  if (error) throw error;
  return data?.payload || null;
}

export async function pushCloudVault(supabase, userId, appState) {
  const cleanPayload = {
    ...appState,
    updatedAt: appState.updatedAt || Date.now(),
  };

  const { error } = await supabase.from('user_vault').upsert(
    {
      user_id: userId,
      payload: cleanPayload,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'user_id' }
  );

  if (error) throw error;
}
