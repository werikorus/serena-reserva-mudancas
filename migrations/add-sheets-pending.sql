-- Execute depois de add-pending-reservations.sql.
alter table public.pendencias add column if not exists chave_planilha text;

create unique index if not exists pendencias_chave_planilha_idx
on public.pendencias (chave_planilha);

grant insert on public.pendencias to service_role;
