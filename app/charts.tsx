'use client';

import { useEffect, useState } from 'react';
import { Icon } from './icons';
import { blocos, slots, hoje, horario, numero, type ReservationStats } from './reservation-options';

type Period = 'current' | 'previous' | 'next' | 'custom';
type DateRange = { start: string; end: string };
type Point = { label: string; value: number };
type ChartResult = { data: ReservationStats } | { error: true };

const periodOptions = [
  ['previous', 'Mês anterior'],
  ['current', 'Este mês'],
  ['next', 'Próximo mês'],
  ['custom', 'Personalizado'],
] as const;
const count = new Intl.NumberFormat('pt-BR');
const dateLabel = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short', timeZone: 'UTC' });
const monthLabel = new Intl.DateTimeFormat('pt-BR', { month: 'short', year: '2-digit', timeZone: 'UTC' });
const iso = (date: Date) => date.toISOString().slice(0, 10);

function monthRange(period: Exclude<Period, 'custom'>): DateRange {
  const [year, month] = hoje().split('-').map(Number);
  const index = month - 1 + (period === 'previous' ? -1 : period === 'next' ? 1 : 0);
  return {
    start: iso(new Date(Date.UTC(year, index, 1))),
    end: iso(new Date(Date.UTC(year, index + 1, 0))),
  };
}

function timeline({ start, end }: DateRange, byDate: ReservationStats['byDate']) {
  const first = new Date(start);
  const last = new Date(end);
  const days = (last.getTime() - first.getTime()) / 86400000 + 1;
  const months = (last.getUTCFullYear() - first.getUTCFullYear()) * 12 + last.getUTCMonth() - first.getUTCMonth() + 1;
  const unit = days <= 31 ? 'day' : months <= 24 ? 'month' : 'year';
  const key = (date: string) => date.slice(0, unit === 'day' ? 10 : unit === 'month' ? 7 : 4);
  const buckets = new Map<string, number>();

  for (const [date, value] of Object.entries(byDate)) {
    const bucket = key(date);
    buckets.set(bucket, (buckets.get(bucket) ?? 0) + value);
  }

  const points: Point[] = [];
  const cursor = new Date(first);
  if (unit !== 'day') cursor.setUTCDate(1);
  if (unit === 'year') cursor.setUTCMonth(0);
  while (cursor <= last) {
    const label = unit === 'day' ? dateLabel.format(cursor) : unit === 'month' ? monthLabel.format(cursor) : String(cursor.getUTCFullYear());
    points.push({ label, value: buckets.get(key(iso(cursor))) ?? 0 });
    if (unit === 'day') cursor.setUTCDate(cursor.getUTCDate() + 1);
    else if (unit === 'month') cursor.setUTCMonth(cursor.getUTCMonth() + 1);
    else cursor.setUTCFullYear(cursor.getUTCFullYear() + 1);
  }
  return points;
}

function Bars({ title, points, variant }: { title: string; points: Point[]; variant: 'blocks' | 'slots' }) {
  const max = Math.max(1, ...points.map(point => point.value));
  return (
    <figure className={`panel chart-card chart-${variant}`}>
      <figcaption>{title}</figcaption>
      <ul className="chart-bars">
        {points.map(({ label, value }) => (
          <li key={label}>
            <span>{label}</span><strong>{count.format(value)}</strong>
            <div className="chart-track" aria-hidden="true"><span style={{ width: `${value / max * 100}%` }} /></div>
          </li>
        ))}
      </ul>
    </figure>
  );
}

export default function Charts({ token }: { token: string }) {
  const [period, setPeriod] = useState<Period>('current');
  const [range, setRange] = useState(() => monthRange('current'));
  const [block, setBlock] = useState(0);
  const [slot, setSlot] = useState(0);
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState<{ query: string; token: string; retry: number; result: ChartResult } | null>(null);
  const valid = Boolean(range.start && range.end && range.start <= range.end);
  const query = new URLSearchParams({ stats: '1', ...range, block: String(block), slot: String(slot) }).toString();

  useEffect(() => {
    if (!valid) return;
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch(`/api/reservas?${query}`, {
          cache: 'no-store', headers: { Authorization: `Bearer ${token}` }, signal: controller.signal,
        });
        if (!response.ok) throw new Error();
        const data: ReservationStats = await response.json();
        if (!controller.signal.aborted) setResult({ query, token, retry, result: { data } });
      } catch {
        if (!controller.signal.aborted) setResult({ query, token, retry, result: { error: true } });
      }
    }
    void load();
    return () => controller.abort();
  }, [query, token, valid, retry]);

  const current = result?.query === query && result.token === token && result.retry === retry ? result.result : null;
  const stats = current && 'data' in current ? current.data : null;
  const points = stats?.total ? timeline(range, stats.byDate) : [];
  const peak = points.reduce((max, point) => Math.max(max, point.value), 1);

  function changePeriod(next: Period) {
    setPeriod(next);
    if (next !== 'custom') setRange(monthRange(next));
  }

  function changeDate(field: keyof DateRange, value: string) {
    setPeriod('custom');
    setRange(previous => ({ ...previous, [field]: value }));
  }

  return (
    <section id="graficos" aria-labelledby="charts-heading" className="charts screen-enter">
      <header className="charts-heading">
        <div><h1 id="charts-heading">Gráficos de mudanças</h1><p>Acompanhe as reservas por data, bloco e horário.</p></div>
      </header>

      <div className="panel chart-filters">
        <fieldset>
          <legend>Período</legend>
          <div className="chart-periods">
            {periodOptions.map(([value, label]) => (
              <button key={value} type="button" aria-pressed={period === value} onClick={() => changePeriod(value)}>{label}</button>
            ))}
          </div>
        </fieldset>
        <div className="chart-filter-fields">
          <label>Data inicial<input type="date" value={range.start} onChange={event => changeDate('start', event.target.value)} /></label>
          <label>Data final<input type="date" value={range.end} onChange={event => changeDate('end', event.target.value)} /></label>
          <label>Bloco<select value={block} onChange={event => setBlock(Number(event.target.value))}>
            <option value={0}>Todos os blocos</option>
            {blocos.map(n => <option key={n} value={n}>Bloco {numero(n)}</option>)}
          </select></label>
          <label>Horário<select value={slot} onChange={event => setSlot(Number(event.target.value))}>
            <option value={0}>Todos os horários</option>
            {slots.map(h => <option key={h} value={h}>{horario(h)}</option>)}
          </select></label>
        </div>
      </div>

      {!valid && <p className="feedback error" role="status">Informe as duas datas. A data final deve ser igual ou posterior à inicial.</p>}
      {valid && !current && (
        <div className="chart-loading" role="status">
          <span className="sr-only">Carregando gráficos…</span>
          <div className="stats chart-stats" aria-hidden="true">
            {[0, 1, 2].map(index => (
              <div key={index}>
                <span className="metric-icon skeleton" />
                <span className="skeleton skeleton-label" />
              </div>
            ))}
          </div>
          <div className="panel chart-card" aria-hidden="true">
            <div className="skeleton skeleton-title" />
            <div className="skeleton skeleton-plot" />
          </div>
        </div>
      )}
      {valid && current && 'error' in current && (
        <div className="feedback error" role="alert">Não foi possível carregar os gráficos. <button type="button" onClick={() => setRetry(value => value + 1)}>Tentar novamente</button></div>
      )}
      {valid && stats && (
        <>
          <dl className="stats chart-stats content-enter" aria-live="polite">
            <div><span className="metric-icon blue"><Icon name="calendarCheck" /></span><div><dt>Reservas no período</dt><dd>{count.format(stats.total)}</dd></div></div>
            <div><span className="metric-icon violet"><Icon name="calendar" /></span><div><dt>Dias com reservas</dt><dd>{count.format(Object.keys(stats.byDate).length)}</dd></div></div>
            <div><span className="metric-icon mint"><Icon name="building" /></span><div><dt>Blocos com reservas</dt><dd>{count.format(Object.keys(stats.byBlock).length)}</dd></div></div>
          </dl>
          {stats.total === 0 ? <p className="empty content-enter">Nenhuma reserva para os filtros selecionados.</p> : (
            <div className="chart-grid content-enter">
              <figure className="panel chart-card chart-timeline">
                <figcaption>Evolução das reservas</figcaption>
                <div className="chart-scroll" tabIndex={0} role="region" aria-label="Evolução das reservas por período">
                  <ul className="chart-columns">
                    {points.map(({ label, value }) => (
                      <li key={label}>
                        <div className="chart-column">
                          <div className="chart-column-fill" style={{ height: `${value / peak * 100}%` }}>
                            <strong>{count.format(value)}</strong>
                          </div>
                        </div>
                        <span>{label}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </figure>
              <Bars title="Reservas por bloco" variant="blocks" points={(block ? [block] : blocos).map(n => ({ label: `Bloco ${numero(n)}`, value: stats.byBlock[n] ?? 0 }))} />
              <Bars title="Reservas por horário" variant="slots" points={(slot ? [slot] : slots).map(h => ({ label: horario(h), value: stats.bySlot[h] ?? 0 }))} />
            </div>
          )}
        </>
      )}
    </section>
  );
}
