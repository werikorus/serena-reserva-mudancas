'use client';

import { useEffect, useState } from 'react';
import { numero, type PendingReservation } from './reservation-options';

export default function PendingReservations({ token }: { token: string }) {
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
    return () => controller.abort();
  }, [token, attempt]);

  const current = result?.token === token && result.attempt === attempt ? result : null;

  return (
    <section id="pendencias" className="panel pending" aria-labelledby="pending-heading">
      <div className="panel-heading">
        <h1 id="pending-heading">Pendências</h1>
        <p>Registros de mudanças que ainda precisam de revisão.</p>
      </div>
      {!current ? (
        <p className="empty" role="status">Carregando pendências…</p>
      ) : current.rows === null ? (
        <div className="feedback error" role="alert">
          Não foi possível carregar as pendências. <button type="button" onClick={() => setAttempt(value => value + 1)}>Tentar novamente</button>
        </div>
      ) : current.rows.length === 0 ? (
        <p className="empty" role="status">Nenhuma pendência em aberto.</p>
      ) : (
        <ul>
          {current.rows.map(row => (
            <li key={row.id}>
              <strong>Bloco {numero(row.bloco)} · Apto {row.apartamento}</strong>
              <span>{row.descricao}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
