create table if not exists public.pendencias (
  id bigint generated always as identity primary key,
  bloco integer not null check (bloco between 1 and 5),
  apartamento text not null check (apartamento ~ '^[0-9]{3}$'),
  descricao text not null check (length(btrim(descricao)) > 0),
  resolvida_em timestamptz
);

alter table public.pendencias enable row level security;
revoke all on public.pendencias from public, anon, authenticated;
grant select on public.pendencias to service_role;

create index if not exists pendencias_abertas_idx on public.pendencias (id desc)
where resolvida_em is null;
