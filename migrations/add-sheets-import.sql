create table if not exists public.importacoes_planilha (
  bloco integer not null,
  apartamento text not null,
  data date not null,
  inicio integer not null,
  primary key (bloco, apartamento, data, inicio)
);
alter table public.importacoes_planilha enable row level security;
revoke all on public.importacoes_planilha from public, anon, authenticated;

create or replace function public.importar_reserva_planilha(
  p_bloco integer, p_apartamento text, p_data date, p_inicio integer
) returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  claimed boolean;
  existing_apartment text;
begin
  insert into public.importacoes_planilha (bloco, apartamento, data, inicio)
  values (p_bloco, p_apartamento, p_data, p_inicio)
  on conflict do nothing returning true into claimed;

  if claimed is distinct from true then
    return 'already_synced';
  end if;

  insert into public.reservas (bloco, apartamento, data, inicio)
  values (p_bloco, p_apartamento, p_data, p_inicio)
  on conflict (bloco, data, inicio) do nothing;

  if found then
    return 'created';
  end if;

  select apartamento into existing_apartment
  from public.reservas
  where bloco = p_bloco and data = p_data and inicio = p_inicio;

  if existing_apartment = p_apartamento then
    return 'already_synced';
  end if;

  delete from public.importacoes_planilha
  where bloco = p_bloco and apartamento = p_apartamento and data = p_data and inicio = p_inicio;
  return 'conflict';
end;
$$;

revoke all on function public.importar_reserva_planilha(integer, text, date, integer) from public, anon, authenticated;
grant execute on function public.importar_reserva_planilha(integer, text, date, integer) to service_role;
grant select, insert, delete on public.importacoes_planilha to service_role;
