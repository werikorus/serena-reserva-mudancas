alter table public.reservas
  add column if not exists owner_id uuid references auth.users(id) on delete set null;
