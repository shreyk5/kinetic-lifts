-- ============================================================================
-- KINETIC Workout Tracker — Supabase Schema & Row-Level Security (RLS)
-- Paste & Run once in your Supabase SQL Editor (https://supabase.com/dashboard)
-- ============================================================================

create table if not exists public.user_vault (
  user_id uuid primary key references auth.users(id) on delete cascade,
  payload jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.user_vault enable row level security;

drop policy if exists "Users can read own workout vault" on public.user_vault;
create policy "Users can read own workout vault"
  on public.user_vault
  for select
  using (auth.uid() = user_id);

drop policy if exists "Users can insert own workout vault" on public.user_vault;
create policy "Users can insert own workout vault"
  on public.user_vault
  for insert
  with check (auth.uid() = user_id);

drop policy if exists "Users can update own workout vault" on public.user_vault;
create policy "Users can update own workout vault"
  on public.user_vault
  for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
