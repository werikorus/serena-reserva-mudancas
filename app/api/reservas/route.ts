import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';
import { blocos, slots, hoje, type PendingReservation, type ReservationStats } from '../../reservation-options';

export const dynamic = 'force-dynamic';

function db() {
  return createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function reply(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
}

async function authenticate(req: Request) {
  const token = req.headers.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1];
  if (!token) return null;
  const client = db();
  const { data: { user }, error } = await client.auth.getUser(token);
  if (error || !user || user.app_metadata.provider !== 'google') return null;
  const { data } = await client.auth.getClaims(token);
  if (!data?.claims.amr?.some(method => (typeof method === 'string' ? method : method.method) === 'oauth')) return null;
  const google = user.identities?.find(identity => identity.provider === 'google')?.identity_data;
  if (!google) return null;
  const masterEmails = [process.env.ZARA_GOOGLE_EMAIL, process.env.ADDITIONAL_MASTER_GOOGLE_EMAILS]
    .flatMap(value => (value ?? '').split(','))
    .map(email => email.trim().toLowerCase())
    .filter(Boolean);
  const master = google.email_verified === true && typeof google.email === 'string' &&
    masterEmails.includes(google.email.toLowerCase());
  return { client, user, master };
}

const slotConflict = 'Esse horário já está reservado para este bloco nessa data. Escolha outro horário.';
const columns = 'id,bloco,apartamento,data,inicio,owner_id';
type Row = { id: number; bloco: number; apartamento: string; data: string; inicio: number; owner_id: string | null };

function visibleRow({ owner_id, ...row }: Row, auth: NonNullable<Awaited<ReturnType<typeof authenticate>>>) {
  return { ...row, canManage: auth.master || owner_id === auth.user.id };
}

async function reservationStats(client: ReturnType<typeof db>, params: URLSearchParams) {
  const start = params.get('start') ?? '';
  const end = params.get('end') ?? '';
  const block = Number(params.get('block') ?? 0);
  const slot = Number(params.get('slot') ?? 0);
  const validDate = (value: string) => /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(value) &&
    !value.startsWith('0000') && new Date(value).toJSON()?.slice(0, 10) === value;

  if (!validDate(start) || !validDate(end) || end < start ||
      (block !== 0 && !blocos.includes(block)) || (slot !== 0 && !slots.includes(slot))) {
    return reply({ error: 'Período ou filtros inválidos.' }, 400);
  }

  const stats: ReservationStats = { total: 0, byDate: {}, byBlock: {}, bySlot: {} };
  let after: number | undefined;
  while (true) {
    const page = client.from('reservas').select('id,data,bloco,inicio')
      .gte('data', start).lte('data', end).order('id').limit(500);
    if (after !== undefined) page.gt('id', after);
    if (block) page.eq('bloco', block);
    if (slot) page.eq('inicio', slot);

    const { data, error } = await page;
    if (error) return reply({ error: 'Não foi possível consultar os gráficos.' }, 500);
    if (data.length === 0) return reply(stats);

    for (const row of data) {
      stats.total++;
      stats.byDate[row.data] = (stats.byDate[row.data] ?? 0) + 1;
      stats.byBlock[row.bloco] = (stats.byBlock[row.bloco] ?? 0) + 1;
      stats.bySlot[row.inicio] = (stats.bySlot[row.inicio] ?? 0) + 1;
    }
    after = data[data.length - 1].id;
  }
}

async function openPendingReservations(client: ReturnType<typeof db>) {
  const pendencias: PendingReservation[] = [];
  let before: number | undefined;
  while (true) {
    const page = client.from('pendencias').select('*')
      .is('resolvida_em', null).order('id', { ascending: false }).limit(500);
    if (before !== undefined) page.lt('id', before);

    const { data, error } = await page;
    if (error) return reply({ error: 'Não foi possível consultar as pendências.' }, 500);
    if (data.length === 0) return reply({ pendencias });

    for (const { id, bloco, apartamento, descricao, chave_planilha } of data) {
      const match = typeof chave_planilha === 'string'
        ? /^bloqueio:(\d{4}-\d{2}-\d{2}):(\d+):/.exec(chave_planilha)
        : null;
      pendencias.push({
        id, bloco, apartamento, descricao,
        horario: match ? { data: match[1], inicio: Number(match[2]) } : null,
      });
    }
    before = data[data.length - 1].id;
  }
}

export async function GET(req: Request) {
  try {
    const auth = await authenticate(req);
    if (!auth) return reply({ error: 'Entre com sua conta Google.' }, 401);
    const params = new URL(req.url).searchParams;
    if (params.has('pending')) return await openPendingReservations(auth.client);
    if (params.has('stats')) return await reservationStats(auth.client, params);
    if (params.has('page')) {
      const page = Number(params.get('page'));
      const block = Number(params.get('block') ?? 0);
      const date = params.get('date') ?? '';
      const slotBlock = Number(params.get('slotBlock') ?? 0);
      const slotDate = params.get('slotDate') ?? '';
      const from = (page - 1) * 10;
      const validDate = (value: string) => !value || /^\d{4}-\d{2}-\d{2}$/.test(value);
      const blocks = [0, ...blocos];
      if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(from + 9) ||
          !blocks.includes(block) || !blocks.includes(slotBlock) || !validDate(date) || !validDate(slotDate)) {
        return reply({ error: 'Página ou filtros inválidos.' }, 400);
      }

      const table = auth.client.from('reservas');
      const list = table.select(columns, { count: 'exact' });
      if (block) list.eq('bloco', block);
      if (date) list.eq('data', date);

      const [result, overall, availability] = await Promise.all([
        list.order('data').order('inicio').order('id').range(from, from + 9),
        block || date ? table.select('id', { count: 'exact', head: true }) : null,
        slotBlock && slotDate ? table.select(columns).eq('bloco', slotBlock).eq('data', slotDate) : null,
      ]);
      if ((result.error && result.status !== 416) || overall?.error || availability?.error) {
        return reply({ error: 'Não foi possível consultar reservas.' }, 500);
      }
      let count = result.count;
      if (result.status === 416 && count === null) {
        const recount = table.select('id', { count: 'exact', head: true });
        if (block) recount.eq('bloco', block);
        if (date) recount.eq('data', date);
        const { count: recovered, error } = await recount;
        if (error) return reply({ error: 'Não foi possível consultar reservas.' }, 500);
        count = recovered;
      }
      return reply({
        reservas: (result.data ?? []).map(row => visibleRow(row, auth)),
        availability: (availability?.data ?? []).map(row => visibleRow(row, auth)),
        count: count ?? 0,
        total: overall?.count ?? count ?? 0,
        master: auth.master,
      });
    }

    const { data, error } = await auth.client.from('reservas').select(columns).order('data').order('inicio');
    if (error) return reply({ error: 'Não foi possível consultar reservas.' }, 500);
    return reply({ reservas: data.map(row => visibleRow(row, auth)), master: auth.master });
  } catch {
    return reply({ error: 'Não foi possível consultar reservas.' }, 500);
  }
}

async function save(req: Request, edit: boolean) {
  try {
    const auth = await authenticate(req);
    if (!auth) return reply({ error: 'Entre com sua conta Google.' }, 401);
    const { bloco, apartamento, data, inicio, id } = await req.json().catch(() => ({})) ?? {};
    if (!Number.isInteger(bloco) || bloco < 1 || bloco > 5 ||
        typeof apartamento !== 'string' || !/^\d{3}$/.test(apartamento) ||
        typeof data !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(data) ||
        (!auth.master && data < hoje()) || !slots.includes(inicio) ||
        (edit && !Number.isSafeInteger(id))) {
      return reply({ error: 'Dados inválidos ou data passada.' }, 400);
    }
    const table = auth.client.from('reservas');
    const availability = table.select('id').eq('bloco', bloco).eq('data', data).eq('inicio', inicio);
    if (edit) availability.neq('id', id);
    const { data: conflicts, error: availabilityError } = await availability.limit(1);
    if (availabilityError) return reply({ error: 'Não foi possível confirmar a disponibilidade do horário.' }, 500);
    if (conflicts.length) return reply({ error: slotConflict }, 409);

    const row = { bloco, apartamento, data, inicio };
    const query = edit ? table.update(row).eq('id', id) : table.insert({ ...row, owner_id: auth.user.id });
    if (edit && !auth.master) query.eq('owner_id', auth.user.id);
    const { data: result, error } = await query.select(columns).maybeSingle();
    if (error?.code === '23505') return reply({ error: slotConflict }, 409);
    if (error) return reply({ error: 'Não foi possível salvar a reserva.' }, 400);
    if (!result) return reply({ error: 'Reserva indisponível para edição.' }, 403);
    return reply(visibleRow(result, auth));
  } catch {
    return reply({ error: 'Falha ao salvar.' }, 500);
  }
}

export const POST = (req: Request) => save(req, false);
export const PATCH = (req: Request) => save(req, true);

export async function DELETE(req: Request) {
  try {
    const auth = await authenticate(req);
    if (!auth) return reply({ error: 'Entre com sua conta Google.' }, 401);
    const { id } = await req.json().catch(() => ({})) ?? {};
    if (!Number.isSafeInteger(id)) return reply({ error: 'Reserva inválida.' }, 400);
    const query = auth.client.from('reservas').delete().eq('id', id);
    if (!auth.master) query.eq('owner_id', auth.user.id);
    const { data, error } = await query.select('id').maybeSingle();
    if (error) return reply({ error: 'Falha ao excluir.' }, 500);
    if (!data) return reply({ error: 'Reserva indisponível para exclusão.' }, 403);
    return reply({ ok: true });
  } catch {
    return reply({ error: 'Falha ao excluir.' }, 500);
  }
}
