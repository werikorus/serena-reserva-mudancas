'use client';

import { useEffect, useState } from 'react';
import { Icon } from './icons';
import { numero, type PendingReservation } from './reservation-options';

export function usePendingReservations(token: string) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{
    token: string;
    attempt: number;
    rows: PendingReservation[] | null;
  } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch('/api/reservas?pending=1', {
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store',
          signal: controller.signal,
        });
        if (!response.ok) throw new Error();
        const { pendencias } = await response.json();
        if (!controller.signal.aborted) setResult({ token, attempt, rows: pendencias });
      } catch {
        if (!controller.signal.aborted) setResult({ token, attempt, rows: null });
      }
    }
    void load();
    const timer = setInterval(load, 15000);
    return () => {
      clearInterval(timer);
      controller.abort();
    };
  }, [token, attempt]);

  const current = result?.token === token && result.attempt === attempt ? result : null;
  return { current, retry: () => setAttempt(value => value + 1) };
}

export default function PendingReservations({ current, retry }: ReturnType<typeof usePendingReservations>) {
  return (
    <section id="pendencias" className="panel pending screen-enter" aria-labelledby="pending-heading">
      <div className="panel-heading">
        <h1 id="pending-heading">Pendências</h1>
        <p>Registros de mudanças que ainda precisam de revisão.</p>
      </div>
      {!current ? (
        <div role="status">
          <span className="sr-only">Carregando pendências…</span>
          <ul className="pending-skeleton" aria-hidden="true">
            {[0, 1, 2].map(index => (
              <li key={index}>
                <span className="skeleton skeleton-line" />
                <span className="skeleton skeleton-time" />
                <span className="skeleton skeleton-line skeleton-line-short" />
              </li>
            ))}
          </ul>
        </div>
      ) : current.rows === null ? (
        <div className="feedback error" role="alert">
          Não foi possível carregar as pendências. <button type="button" onClick={retry}>Tentar novamente</button>
        </div>
      ) : current.rows.length === 0 ? (
        <p className="empty" role="status">Nenhuma pendência em aberto.</p>
      ) : (
        <ul className="content-enter">
          {current.rows.map(row => (
            <li key={row.id}>
              <strong>Bloco {numero(row.bloco)} · Apto {row.apartamento}</strong>
              <span className="pending-indicator"><Icon name="pending" /> Com pendência</span>
              <span>{row.descricao}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
