'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';

import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js';

type Reserva = { id: number; bloco: number; apartamento: string; data: string; inicio: number; canManage: boolean };
type Notice = { text: string; error?: boolean };

const blocos = [1, 2, 3, 4, 5];
const slots = [8, 10, 12, 14, 16, 18];
const numero = (n: number) => String(n).padStart(2, '0');
const horario = (h: number) => `${numero(h)}:00 – ${numero(h + 2)}:00`;
const hoje = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const dataCurta = (value: string) => value.split('-').reverse().join('/');

export default function Dashboard({ url, publicKey }: { url?: string; publicKey?: string }) {
  const [client, setClient] = useState<SupabaseClient | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [checking, setChecking] = useState(true);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState('');

  useEffect(() => {
    if (!url || !publicKey) {
      setChecking(false);
      return;
    }

    const callback = new URL(window.location.href);
    if (callback.searchParams.has('error') || new URLSearchParams(callback.hash.slice(1)).has('error')) {
      setAuthError('Não foi possível concluir o login com o Google. Tente novamente.');
      window.history.replaceState(null, '', callback.pathname);
    }

    const supabase = createClient(url, publicKey, { auth: { flowType: 'pkce' } });
    setClient(supabase);
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession?.user.app_metadata.provider === 'google' ? nextSession : null);
      setChecking(false);
    });
    return () => subscription.unsubscribe();
  }, [url, publicKey]);

  async function signIn() {
    if (!client) return;
    setSigningIn(true);
    setAuthError('');
    try {
      const { error } = await client.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: window.location.origin + '/',
          queryParams: { prompt: 'select_account' },
        },
      });
      if (error) throw error;
    } catch {
      setAuthError('Não foi possível iniciar o login com o Google. Tente novamente.');
      setSigningIn(false);
    }
  }

  async function signOut() {
    if (!client) return;
    const { error } = await client.auth.signOut({ scope: 'local' });
    if (error) setAuthError('Não foi possível sair. Tente novamente.');
  }

  if (session) {
    return <ReservationDashboard key={session.user.id} session={session} onSignOut={signOut} authError={authError} />;
  }

  return (
    <main className="login-shell">
      <section className="login-card" aria-labelledby="login-heading">
        <span className="brand-icon" aria-hidden="true">▦</span>
        <h1 id="login-heading">Agenda de mudanças</h1>
        <p>Entre com sua conta Google para consultar e reservar horários de mudança.</p>
        <button type="button" className="google-login" onClick={signIn} disabled={checking || signingIn || !client}>
          <span aria-hidden="true">G</span>
          {checking ? 'Verificando sessão…' : signingIn ? 'Abrindo o Google…' : 'Entrar com Google'}
        </button>
        {!checking && !client && <p role="status">O login ainda precisa ser configurado.</p>}
        {authError && <p role="alert">{authError}</p>}
      </section>
    </main>
  );
}

function ReservationDashboard({ session, onSignOut, authError }: { session: Session; onSignOut: () => Promise<void>; authError: string }) {
  const [rows, setRows] = useState<Reserva[]>([]);
  const [bloco, setBloco] = useState(1);
  const [data, setData] = useState(hoje);
  const [apt, setApt] = useState('');
  const [inicio, setInicio] = useState<number | null>(null);
  const [edit, setEdit] = useState<number | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const [filter, setFilter] = useState(0);
  const [dayOnly, setDayOnly] = useState(false);
  const [master, setMaster] = useState(false);
  const googleProfile = session.user.identities?.find(identity => identity.provider === 'google')?.identity_data;
  const profileName = [googleProfile?.full_name, googleProfile?.name, session.user.user_metadata.full_name, session.user.user_metadata.name]
    .find(value => typeof value === 'string' && value.trim());
  const displayName = profileName?.trim() || session.user.email;
  const token = session.access_token;
  const appointment = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    try {
      const result = await fetch('/api/reservas', { cache: 'no-store', headers: { Authorization: `Bearer ${token}` } });
      if (!result.ok) throw new Error();
      const payload = await result.json();
      setRows(payload.reservas);
      setMaster(payload.master);
      setReady(true);
      setLoadError(false);
    } catch {
      setReady(false);
      setLoadError(true);
    }
  }, [token]);

  useEffect(() => {
    void load();
    const timer = setInterval(load, 15000);
    return () => clearInterval(timer);
  }, [load]);

  const blocked = (h: number) => bloco === 4 && data === '2026-12-21' && [14, 16].includes(h);
  const occupied = (h: number) => rows.find(r => r.bloco === bloco && r.data === data && r.inicio === h && r.id !== edit);
  const filtered = rows.filter(r => (!filter || r.bloco === filter) && (!dayOnly || r.data === data));
  const canSave = ready && !busy && /^\d{3}$/.test(apt) && Boolean(data) && (master || data >= hoje()) && inicio !== null && !occupied(inicio) && !blocked(inicio);

  function reset() {
    setEdit(null);
    setApt('');
    setInicio(null);
  }

  async function mutate(method: string, body: object) {
    setBusy(true);
    setNotice(null);
    try {
      const result = await fetch('/api/reservas', {
        method,
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(body),
      });
      const response = await result.json();
      if (!result.ok) throw new Error(response.error);
      reset();
      setNotice({ text: method === 'DELETE' ? 'Reserva cancelada.' : 'Reserva salva com sucesso.' });
    } catch (error) {
      setNotice({ text: error instanceof Error ? error.message : 'Não foi possível atualizar a reserva.', error: true });
    } finally {
      await load();
      setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (canSave) void mutate(edit === null ? 'POST' : 'PATCH', { id: edit, bloco, apartamento: apt, data, inicio });
  }

  function startEdit(r: Reserva) {
    setNotice(null);
    setEdit(r.id);
    setBloco(r.bloco);
    setApt(r.apartamento);
    setData(r.data);
    setInicio(r.inicio);
    appointment.current?.focus({ preventScroll: true });
    document.getElementById('nova-reserva')?.scrollIntoView({ block: 'start' });
  }

  return (
    <div className="dashboard">
      <aside className="sidebar">
        <a className="brand" href="#visao-geral"><span className="brand-icon" aria-hidden="true">▦</span><span>Agenda de<br /> Mudanças</span></a>
        <nav aria-label="Navegação do painel">
          <a href="#visao-geral"><span aria-hidden="true">▥</span>Visão geral</a>
          <a href="#nova-reserva"><span aria-hidden="true">＋</span>Nova reserva</a>
          <a href="#agendamentos"><span aria-hidden="true">▤</span>Agendamentos</a>
          <a href="#pendencias"><span aria-hidden="true">◇</span>Pendências</a>
        </nav>
        <div className="sidebar-note">Agenda do condomínio</div>
      </aside>

      <main id="visao-geral">
        <div className="topbar"><span>Painel do condomínio</span><div className="account"><span>{displayName}</span>{master && <span>· Conta master</span>}<button type="button" onClick={onSignOut}>Sair</button></div></div>
        <header className="hero">
          <div><h1>Agenda de mudanças</h1><p>Reserve e acompanhe os horários de mudança do condomínio.</p></div>
          <a className="hero-button" href="#nova-reserva"><span aria-hidden="true">＋</span> Agendar mudança</a>
        </header>

        <dl className="stats">
          <div><span aria-hidden="true" className="metric-icon blue">▥</span><div><dt>Blocos</dt><dd>{numero(blocos.length)}</dd></div></div>
          <div><span aria-hidden="true" className="metric-icon violet">▤</span><div><dt>Reservas cadastradas</dt><dd>{ready ? rows.length : '—'}</dd></div></div>
          <div><span aria-hidden="true" className="metric-icon mint">◷</span><div><dt>Horários por bloco</dt><dd>{numero(slots.length)}</dd></div></div>
        </dl>

        {authError && <div role="alert" className="feedback error">{authError}</div>}
        {loadError && <div role="alert" className="feedback error">Não foi possível carregar as reservas. <button type="button" onClick={load}>Tentar novamente</button></div>}
        {notice && <div className={`feedback ${notice.error ? 'error' : ''}`} role="status">{notice.text}</div>}

        <div className="workspace">
          <section id="nova-reserva" className="panel">
            <div className="panel-heading"><h2>{edit === null ? 'Nova reserva' : 'Editar reserva'}</h2><p>Selecione um bloco, a data e o horário da mudança.</p></div>
            <form onSubmit={submit}>
              <fieldset><legend>Bloco</legend><div className="blocks">{blocos.map(n => <button type="button" key={n} aria-pressed={bloco === n} onClick={() => { setBloco(n); setInicio(null); }}>{numero(n)}</button>)}</div></fieldset>
              <div className="fields">
                <label>Apartamento<input ref={appointment} value={apt} inputMode="numeric" maxLength={3} placeholder="Ex.: 106" onChange={e => setApt(e.target.value.replace(/\D/g, ''))} /></label>
                <label>Data<input type="date" min={master ? undefined : hoje()} value={data} onChange={e => { setData(e.target.value); setInicio(null); }} /></label>
              </div>
              <fieldset><legend>Horários da mudança</legend><div className="slots">{slots.map(h => {
                const reservation = occupied(h);
                const unavailable = blocked(h);
                return <button type="button" key={h} disabled={!ready || !data || Boolean(reservation) || unavailable} aria-pressed={inicio === h} onClick={() => setInicio(h)}>
                  <strong>{horario(h)}</strong>
                  <small>{!ready || !data ? 'Indisponível' : reservation ? `Reservado · Apto ${reservation.apartamento}` : unavailable ? 'Reserva excepcional' : 'Disponível'}</small>
                </button>;
              })}</div></fieldset>
              <button className="primary" disabled={!canSave}>{busy ? 'Aguarde…' : edit === null ? 'Confirmar agendamento' : 'Salvar alteração'}</button>
              {edit !== null && <button className="cancel-edit" type="button" onClick={reset}>Cancelar edição</button>}
            </form>
          </section>

          <section id="agendamentos" className="panel">
            <div className="panel-heading"><h2>Agendamentos</h2><p>{ready ? `${filtered.length} ${filtered.length === 1 ? 'reserva encontrada' : 'reservas encontradas'}` : 'Consulte as reservas por bloco ou por data.'}</p></div>
            <div className="filters">
              <label>Filtrar bloco<select value={filter} onChange={e => setFilter(Number(e.target.value))}><option value={0}>Todos os blocos</option>{blocos.map(n => <option key={n} value={n}>Bloco {numero(n)}</option>)}</select></label>
              <label className="check"><input type="checkbox" checked={dayOnly} onChange={e => setDayOnly(e.target.checked)} />Somente data selecionada</label>
            </div>
            {filtered.length > 0 ? (
              <ul className="reservations" tabIndex={0} aria-label="Lista de agendamentos">
                {filtered.map(r => <li key={r.id}>
                  <span className="block-badge" aria-hidden="true">{numero(r.bloco)}</span>
                  <div className="reservation-info"><strong>Bloco {numero(r.bloco)} · Apto {r.apartamento}</strong><small>{dataCurta(r.data)} · {horario(r.inicio)}</small></div>
                  {r.canManage && <div className="actions">
                    <button disabled={busy} onClick={() => startEdit(r)}>Editar</button>
                    <button disabled={busy} onClick={() => { if (confirm('Cancelar esta reserva?')) void mutate('DELETE', { id: r.id }); }}>Excluir</button>
                  </div>}
                </li>)}
              </ul>
            ) : <div className="empty">{ready ? 'Nenhuma reserva para os filtros selecionados.' : loadError ? 'Reservas indisponíveis no momento.' : 'Carregando reservas…'}</div>}
          </section>
        </div>

        <section id="pendencias" className="panel pending">
          <div className="panel-heading"><h2>Pendências da lista original</h2></div>
          <ul>
            <li><strong>Bloco 01 · Apto 406</strong><span>Data não informada.</span></li>
            <li><strong>Bloco 04 · Apto 210</strong><span>21/12, das 15h às 17h. Os dois horários sobrepostos estão bloqueados.</span></li>
            <li><strong>Bloco 05 · Apto 109</strong><span>Conflito com o Apto 204 em 19/12, das 10h às 12h. A reserva do 204 foi mantida provisoriamente.</span></li>
          </ul>
        </section>
        <footer>Agenda do condomínio</footer>
      </main>
    </div>
  );
}
