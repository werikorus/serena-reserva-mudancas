import { createHash, timingSafeEqual } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';

export const runtime = 'nodejs';

const digest = (value: string) => createHash('sha256').update(value).digest();

function validDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value);
  return Number.isFinite(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === value;
}

export async function POST(request: Request) {
  const secret = process.env.SHEETS_SYNC_SECRET;
  if (!secret) return NextResponse.json({ error: 'Sincronização indisponível.' }, { status: 503 });
  const authorization = request.headers.get('authorization') ?? '';
  if (!timingSafeEqual(digest(authorization), digest(`Bearer ${secret}`))) {
    return NextResponse.json({ error: 'Acesso não autorizado.' }, { status: 401 });
  }

  const rows: unknown = await request.json().catch(() => null);
  if (!Array.isArray(rows) || !rows.length || rows.length > 25) {
    return NextResponse.json({ error: 'Envie de 1 a 25 reservas por lote.' }, { status: 400 });
  }

  const db = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const results = [];
  for (const row of rows) {
    const { bloco, apartamento, data, inicio } = row ?? {};
    if (![1, 2, 3, 4, 5].includes(bloco) || typeof apartamento !== 'string' || !/^\d{3}$/.test(apartamento) ||
        !validDate(data) || ![8, 10, 12, 14, 16, 18].includes(inicio)) {
      results.push('invalid');
      continue;
    }
    if (bloco === 4 && data === '2026-12-21' && [14, 16].includes(inicio)) {
      const { error } = await db.from('pendencias').upsert({
        bloco,
        apartamento,
        descricao: `Planilha: reserva de 21/12/2026, das ${inicio}h às ${inicio + 2}h, sobrepõe a reserva excepcional das 15h às 17h.`,
        chave_planilha: `bloqueio:${data}:${inicio}:${bloco}:${apartamento}`,
      }, { onConflict: 'chave_planilha', ignoreDuplicates: true });
      results.push(error ? 'error' : 'blocked');
      continue;
    }

    const { data: status, error } = await db.rpc('importar_reserva_planilha', {
      p_bloco: bloco, p_apartamento: apartamento, p_data: data, p_inicio: inicio,
    });
    results.push(error ? 'error' : status);
  }
  return NextResponse.json({ results });
}
