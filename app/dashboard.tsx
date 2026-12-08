'use client';

import Image from 'next/image';
import { flushSync } from 'react-dom';
import Charts from './charts';
import PendingReservations, { usePendingReservations } from './pending-reservations';
import { GoogleIcon, Icon } from './icons';
import { blocos, slots, numero, horario, hoje } from './reservation-options';
import { useCallback, useEffect, useRef, useState, type FormEvent, type MouseEvent } from 'react';

import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js';

type Reserva = { id: number; bloco: number; apartamento: string; data: string; inicio: number; canManage: boolean };
type Notice = { text: string; area: 'form' | 'list'; error?: boolean };

const weekday = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', timeZone: 'UTC' });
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
      <div className="login-layout">
        <figure className="login-photo">
          <Image
            src="/portaria-serena.webp"
            alt="Fachada e portaria do Residencial Serena"
            fill
            priority
            sizes="(max-width: 680px) 100vw, 560px"
          />
          <figcaption>Residencial Serena</figcaption>
        </figure>
        <section className="login-card" aria-labelledby="login-heading">
          <span className="brand-icon"><Icon name="building" /></span>
          <h1 id="login-heading">Agenda de mudanças</h1>
          <p>Entre com sua conta Google para consultar e reservar horários de mudança.</p>
          <button type="button" className="google-login" onClick={signIn} disabled={checking || signingIn || !client}>
            <GoogleIcon />
            {checking ? 'Verificando sessão…' : signingIn ? 'Abrindo o Google…' : 'Entrar com Google'}
          </button>
          {!checking && !client && <p role="status">O login ainda precisa ser configurado.</p>}
          {authError && <p className="login-error" role="alert">{authError}</p>}
        </section>
      </div>
    </main>
  );
}

function googlePhoto(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password &&
      /^(?:[a-z0-9-]+\.)*googleusercontent\.com$/i.test(url.hostname);
  } catch {
    return false;
  }
}

function ProfileAvatar({ name, photo }: { name?: string; photo?: string }) {
  const [failedPhoto, setFailedPhoto] = useState<string>();
  const initials = name?.split('@')[0].trim().split(/\s+/).slice(0, 2)
    .map(part => Array.from(part)[0]).join('').toUpperCase() || '?';

  return (
    <span className="account-avatar" aria-hidden="true">
      {photo && failedPhoto !== photo ? (
        <Image src={photo} alt="" width={36} height={36} unoptimized
          referrerPolicy="no-referrer" onError={() => setFailedPhoto(photo)} />
      ) : initials}
    </span>
  );
}

function AccountProfile({ name, email, photo }: { name?: string; email?: string; photo?: string }) {
  const [open, setOpen] = useState(false);
  const profile = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    function closeOutside(event: PointerEvent) {
      if (event.target instanceof Node && !profile.current?.contains(event.target)) setOpen(false);
    }
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      setOpen(false);
      if (profile.current?.contains(document.activeElement)) trigger.current?.focus();
    }
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [open]);

  return (
    <div ref={profile} className="account-profile">
      <button ref={trigger} className="account-avatar-trigger" type="button" aria-label="Dados da conta"
        aria-expanded={open} aria-controls={open ? 'account-details' : undefined} onClick={() => setOpen(value => !value)}>
        <ProfileAvatar name={name} photo={photo} />
      </button>
      <span>{name || 'Conta Google'}</span>
      {open && (
        <div id="account-details" className="account-details">
          <strong>{name || 'Conta Google'}</strong>
          {email && <span>{email}</span>}
        </div>
      )}
    </div>
  );
}

function ReservationDashboard({ session, onSignOut, authError }: { session: Session; onSignOut: () => Promise<void>; authError: string }) {
  const [bloco, setBloco] = useState(1);
  const [data, setData] = useState(hoje);
  const [apt, setApt] = useState('');
  const [inicio, setInicio] = useState<number | null>(null);
  const [edit, setEdit] = useState<number | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [page, setPage] = useState(1);
  const [filter, setFilter] = useState(0);
  const [filterDate, setFilterDate] = useState('');
  const [master, setMaster] = useState(false);
  const [sectionHash, setSectionHash] = useState('');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const showReservation = sectionHash === '#nova-reserva';
  const showAppointments = sectionHash === '#agendamentos';
  const showPending = sectionHash === '#pendencias';
  const showCharts = sectionHash === '#graficos';
  const showOverview = !showReservation && !showAppointments && !showPending && !showCharts;
  const googleProfile = session.user.identities?.find(identity => identity.provider === 'google')?.identity_data;
  const profileName = [googleProfile?.full_name, googleProfile?.name, session.user.user_metadata.full_name, session.user.user_metadata.name]
    .find(value => typeof value === 'string' && value.trim());
  const displayName = profileName?.trim() || session.user.email;
  const profilePhoto = [googleProfile?.avatar_url, googleProfile?.picture, session.user.user_metadata.avatar_url, session.user.user_metadata.picture]
    .find(googlePhoto);
  const token = session.access_token;
  const pending = usePendingReservations(token);
  const hasPending = (block: number, date: string, hour: number) =>
    pending.current?.rows?.some(row => row.bloco === block && row.horario?.data === date && row.horario.inicio === hour) ?? false;
  const appointment = useRef<HTMLInputElement>(null);

  const [result, setResult] = useState<{
    query: string; reservas: Reserva[]; availability: Reserva[]; count: number; total: number;
  } | null>(null);
  const request = useRef(0);
  const [refresh, setRefresh] = useState(0);
  const query = new URLSearchParams({
    page: String(page), block: String(filter), date: filterDate, slotBlock: String(bloco), slotDate: data,
  }).toString();

  const load = useCallback(async () => {
    const current = ++request.current;
    try {
      const response = await fetch(`/api/reservas?${query}`, {
        cache: 'no-store', headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) throw new Error();
      const payload = await response.json();
      if (current !== request.current) return;
      const lastPage = Math.max(1, Math.ceil(payload.count / 10));
      if (page > lastPage) {
        setPage(lastPage);
        return;
      }
      setResult({ ...payload, query });
      setMaster(payload.master);
      setLoadError(false);
    } catch {
      if (current === request.current) setLoadError(true);
    }
  }, [page, query, token]);

  useEffect(() => {
    void load();
    const timer = setInterval(load, 15000);
    return () => {
      clearInterval(timer);
      request.current++;
    };
  }, [load, refresh]);

  const currentResult = result?.query === query ? result : null;
  const ready = Boolean(currentResult) && !loadError;
  const filtered = currentResult?.reservas ?? [];
  const resultCount = currentResult?.count ?? 0;
  const reservationCount = `${resultCount} ${resultCount === 1 ? 'reserva encontrada' : 'reservas encontradas'}`;
  const appointmentGroups = new Map<string, Reserva[]>();
  for (const reservation of filtered) {
    const key = showAppointments ? reservation.data : '';
    const group = appointmentGroups.get(key);
    if (group) group.push(reservation);
    else appointmentGroups.set(key, [reservation]);
  }
  const pageCount = Math.max(1, Math.ceil(resultCount / 10));

  const transitionToSection = useCallback((hash: string) => {
    if (typeof document.startViewTransition !== 'function') {
      setSectionHash(hash);
      return;
    }

    document.startViewTransition(() => {
      flushSync(() => setSectionHash(hash));
    });
  }, []);

  useEffect(() => {
    setSectionHash(window.location.hash);
    const updateSection = () => transitionToSection(window.location.hash);
    window.addEventListener('hashchange', updateSection);
    return () => window.removeEventListener('hashchange', updateSection);
  }, [transitionToSection]);

  function followSection(event: MouseEvent<HTMLAnchorElement>) {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const { hash } = event.currentTarget;
    event.preventDefault();
    if (hash === window.location.hash) return;
    window.history.pushState(null, '', hash);
    transitionToSection(hash);
  }

  useEffect(() => {
    if (sectionHash) window.scrollTo({ top: 0 });
  }, [sectionHash]);

  useEffect(() => {
    if (showReservation && edit !== null) appointment.current?.focus({ preventScroll: true });
  }, [edit, showReservation]);

  const blocked = (h: number) => bloco === 4 && data === '2026-12-21' && [14, 16].includes(h);
  const occupied = (h: number) => currentResult?.availability.find(r => r.inicio === h && r.id !== edit);
  const selectedSlotTaken = inicio !== null && Boolean(occupied(inicio));
  const canSave = ready && !busy && /^\d{3}$/.test(apt) && Boolean(data) &&
    (master || data >= hoje()) && inicio !== null && !selectedSlotTaken && !blocked(inicio);

  function reset() {
    setEdit(null);
    setApt('');
    setInicio(null);
  }

  async function mutate(method: 'POST' | 'PATCH' | 'DELETE', body: object) {
    const area = method === 'DELETE' ? 'list' : 'form';
    setBusy(true);
    setNotice(null);
    try {
      const result = await fetch('/api/reservas', {
        method,
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(body),
      });
      const response = await result.json();
      if (!result.ok) {
        if (result.status === 409 && method !== 'DELETE') setInicio(null);
        throw new Error(response.error);
      }
      reset();
      setNotice({ area, text: method === 'DELETE' ? 'Reserva cancelada.' : 'Reserva salva com sucesso.' });
    } catch (error) {
      setNotice({ area, text: error instanceof Error ? error.message : 'Não foi possível atualizar a reserva.', error: true });
    } finally {
      request.current++;
      setResult(null);
      setRefresh(value => value + 1);
      setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (canSave) void mutate(edit === null ? 'POST' : 'PATCH', { id: edit, bloco, apartamento: apt, data, inicio });
  }

  function goToPage(nextPage: number) {
    setNotice(previous => previous?.area === 'list' ? null : previous);
    setPage(nextPage);
  }

  function startEdit(r: Reserva) {
    setNotice(null);
    setEdit(r.id);
    setBloco(r.bloco);
    setApt(r.apartamento);
    setData(r.data);
    setInicio(r.inicio);
    window.location.hash = 'nova-reserva';
  }

  return (
    <div className={sidebarCollapsed ? 'dashboard sidebar-collapsed' : 'dashboard'}>
      <aside className="sidebar">
        <div className="sidebar-header">
          <a className="brand" href="#visao-geral" onClick={followSection} aria-label="Agenda de Mudanças" title={sidebarCollapsed ? 'Agenda de Mudanças' : undefined}>
            <span className="brand-icon"><Icon name="building" /></span>
            <span className="sidebar-label">Agenda de Mudanças</span>
          </a>
          <button
            className="sidebar-toggle"
            type="button"
            aria-controls="dashboard-navigation"
            aria-expanded={!sidebarCollapsed}
            aria-label={sidebarCollapsed ? 'Expandir menu' : 'Recolher menu'}
            title={sidebarCollapsed ? 'Expandir menu' : 'Recolher menu'}
            onClick={() => setSidebarCollapsed(value => !value)}
          >
            <Icon name="sidebar" />
          </button>
        </div>
        <nav id="dashboard-navigation" aria-label="Navegação do painel">
          {([
            { hash: '#visao-geral', label: 'Inicial', icon: 'home', active: showOverview },
            { hash: '#nova-reserva', label: 'Nova reserva', icon: 'calendarPlus', active: showReservation },
            { hash: '#agendamentos', label: 'Agendamentos', icon: 'calendar', active: showAppointments },
            { hash: '#graficos', label: 'Gráficos', icon: 'chart', active: showCharts },
            { hash: '#pendencias', label: 'Pendências', icon: 'pending', active: showPending },
          ] as const).map(({ hash, label, icon, active }) => (
            <a key={hash} href={hash} onClick={followSection} aria-current={active ? 'page' : undefined} aria-label={label} title={sidebarCollapsed ? label : undefined}>
              <Icon name={icon} /><span className="sidebar-label">{label}</span>
            </a>
          ))}
        </nav>
        <div className="sidebar-note">
          <p>Agenda do condomínio</p>
          <p className="sidebar-credit">Desenvolvido por <a href="https://www.linkedin.com/in/werikorus/" target="_blank" rel="noopener noreferrer">Werik</a></p>
        </div>
      </aside>

      <main id="visao-geral">
        <div className="topbar"><span>Painel do condomínio</span><div className="account"><AccountProfile name={displayName} email={session.user.email} photo={profilePhoto} />{master && <span>· Conta master</span>}<button type="button" onClick={onSignOut}><Icon name="logout" /> Sair</button></div></div>
        <div className="dashboard-section">
          {authError && <div role="alert" className="feedback error">{authError}</div>}
          <div className="screen-enter" hidden={!showOverview}>
            <header className="hero">
              <div><h1>Agenda de mudanças</h1><p>Reserve e acompanhe os horários de mudança do condomínio.</p></div>
              <a className="hero-button" href="#nova-reserva" onClick={followSection}><Icon name="calendarPlus" /> Agendar mudança</a>
            </header>

            <dl className="stats">
              <div><span className="metric-icon blue"><Icon name="building" /></span><div><dt>Blocos</dt><dd>{numero(blocos.length)}</dd></div></div>
              <div><span className="metric-icon violet"><Icon name="calendarCheck" /></span><div><dt>Reservas cadastradas</dt><dd>{result?.total ?? '—'}</dd></div></div>
              <div><span className="metric-icon mint"><Icon name="clock" /></span><div><dt>Horários por bloco</dt><dd>{numero(slots.length)}</dd></div></div>
            </dl>
          </div>

          {loadError && !showPending && !showCharts && <div role="alert" className="feedback error">Não foi possível carregar as reservas. <button type="button" onClick={load}>Tentar novamente</button></div>}

          <div className={showOverview ? 'workspace screen-enter' : undefined} hidden={showPending || showCharts}>
            <section id="nova-reserva" className={showReservation ? 'screen-enter' : 'panel reservation-form'} hidden={showAppointments || showPending}>
              {showReservation ? (
                <header className="reservation-banner">
                  <span className="reservation-banner-icon"><Icon name={edit === null ? 'calendarPlus' : 'pencil'} /></span>
                  <div>
                    <h1>{edit === null ? 'Nova reserva' : 'Editar reserva'}</h1>
                    <p>Informe o bloco e o apartamento e escolha um horário para a mudança.</p>
                  </div>
                </header>
              ) : (
                <div className="panel-heading"><h1>{edit === null ? 'Nova reserva' : 'Editar reserva'}</h1><p>Cada bloco aceita uma reserva por data e horário.</p></div>
              )}
              <form className={showReservation ? 'reservation-layout' : undefined} onSubmit={submit}>
                <div className={showReservation ? 'panel reservation-fields' : 'reservation-fields'}>
                  {showReservation && <h2>Dados do agendamento</h2>}
                  <fieldset><legend>Bloco</legend><div className="blocks">{blocos.map(n => <button type="button" key={n} aria-pressed={bloco === n} onClick={() => { setBloco(n); setInicio(null); }}>{numero(n)}</button>)}</div></fieldset>
                  <div className="fields">
                    <label>Apartamento<input ref={appointment} value={apt} inputMode="numeric" maxLength={3} placeholder="Ex.: 106" onChange={e => setApt(e.target.value.replace(/\D/g, ''))} /></label>
                    <label>Data<input type="date" min={master ? undefined : hoje()} value={data} onChange={e => { setData(e.target.value); setInicio(null); }} /></label>
                  </div>
                  <fieldset><legend>Horários da mudança</legend><div className="slots">{slots.map(h => {
                    const reservation = occupied(h);
                    const unavailable = blocked(h);
                    const flagged = unavailable || hasPending(bloco, data, h);
                    return <button type="button" key={h} className={flagged ? 'slot-pending' : undefined} disabled={!ready || !data || Boolean(reservation) || unavailable} aria-pressed={inicio === h && !reservation} onClick={() => { setInicio(h); setNotice(null); }}>
                      <strong>{horario(h)}</strong>
                      <small>{flagged ? 'Com pendência' : !ready || !data ? 'Indisponível' : reservation ? `Reservado · Apto ${reservation.apartamento}` : inicio === h ? 'Selecionado' : 'Disponível'}</small>
                    </button>;
                  })}</div></fieldset>
                  {data && slots.some(h => blocked(h) || hasPending(bloco, data, h)) && (
                    <a className="pending-link" href="#pendencias" onClick={followSection}>Ver detalhes em Pendências</a>
                  )}
                  {selectedSlotTaken && <div className="feedback error" role="status">O horário selecionado acabou de ser reservado neste bloco. Escolha outro horário.</div>}
                </div>

                <div className={showReservation ? 'panel reservation-review' : 'reservation-actions'}>
                  {showReservation && (
                    <>
                      <h2><Icon name="calendarCheck" /> Resumo da reserva</h2>
                      <dl>
                        <div><dt>Bloco</dt><dd>{numero(bloco)}</dd></div>
                        <div><dt>Apartamento</dt><dd>{apt || 'A informar'}</dd></div>
                        <div><dt>Data</dt><dd>{data ? dataCurta(data) : 'A definir'}</dd></div>
                        <div><dt>Horário</dt><dd>{inicio !== null && !selectedSlotTaken ? horario(inicio) : 'A selecionar'}</dd></div>
                      </dl>
                      <p className="reservation-review-note">Cada bloco aceita uma reserva por data e horário.</p>
                    </>
                  )}
                  {notice?.area === 'form' && <div className={`feedback ${notice.error ? 'error' : ''}`} role="status">{notice.text}</div>}
                  <button className="primary" disabled={!canSave}>{busy ? 'Aguarde…' : edit === null ? 'Confirmar agendamento' : 'Salvar alteração'}</button>
                  {edit !== null && <button className="cancel-edit" type="button" onClick={reset}>Cancelar edição</button>}
                </div>
              </form>
            </section>

            <section id="agendamentos" hidden={showReservation || showPending} className={showAppointments ? 'screen-enter' : 'panel'}>
              {showAppointments ? (
                <header className="reservation-banner appointments-banner">
                  <span className="reservation-banner-icon"><Icon name="calendar" /></span>
                  <div>
                    <h1>Agendamentos</h1>
                    <p>Consulte os horários de mudança por bloco ou por data.</p>
                  </div>
                  <a className="hero-button" href="#nova-reserva" onClick={followSection}><Icon name="calendarPlus" /> Nova reserva</a>
                </header>
              ) : (
                <div className="panel-heading"><h1>Agendamentos</h1><p>{ready ? reservationCount : 'Consulte as reservas por bloco ou por data.'}</p></div>
              )}
              <div className={showAppointments ? 'panel appointment-list' : undefined}>
                {notice?.area === 'list' && <div className={`feedback ${notice.error ? 'error' : ''}`} role="status">{notice.text}</div>}
                <div className="fields filters">
                  <label>Bloco<select value={filter} onChange={e => { setFilter(Number(e.target.value)); goToPage(1); }}><option value={0}>Todos os blocos</option>{blocos.map(n => <option key={n} value={n}>Bloco {numero(n)}</option>)}</select></label>
                  <label>Data<input type="date" value={filterDate} onChange={e => { setFilterDate(e.target.value); goToPage(1); }} /></label>
                  {showAppointments && (filter !== 0 || filterDate) && (
                    <button className="appointment-clear" type="button" onClick={() => { setFilter(0); setFilterDate(''); goToPage(1); }}>Limpar filtros</button>
                  )}
                </div>
                {showAppointments && <p className="appointment-count" role="status">{ready ? reservationCount : ''}</p>}
                {ready && filtered.length > 0 ? (
                  Array.from(appointmentGroups, ([date, reservations]) => (
                    <div className={date ? 'appointment-day content-enter' : 'content-enter'} key={date}>
                      {date && (
                        <h2 className="appointment-date">
                          <Icon name="calendar" />
                          <time dateTime={date}>{weekday.format(new Date(date))} <span>· {dataCurta(date)}</span></time>
                        </h2>
                      )}
                      <ul className="reservations" aria-label={date ? `Agendamentos de ${dataCurta(date)}` : 'Lista de agendamentos'}>
                        {reservations.map(r => {
                          const flagged = hasPending(r.bloco, r.data, r.inicio);
                          return (
                            <li key={r.id}>
                              <span className="block-badge" aria-hidden="true">{numero(r.bloco)}</span>
                              <div className="reservation-info">
                                <strong>Bloco {numero(r.bloco)} · Apto {r.apartamento}</strong>
                                {!showAppointments && <small>{dataCurta(r.data)} · {horario(r.inicio)}</small>}
                              </div>
                              {flagged ? (
                                <a className="appointment-time pending-indicator" href="#pendencias" onClick={followSection}>
                                  <Icon name="pending" /> {showAppointments && (horario(r.inicio) + ' · ')}Com pendência
                                </a>
                              ) : showAppointments && <span className="appointment-time"><Icon name="clock" /> {horario(r.inicio)}</span>}
                              {r.canManage && (
                                <div className="actions">
                                  <button type="button" disabled={busy} onClick={() => startEdit(r)}><Icon name="pencil" /> Editar</button>
                                  <button type="button" disabled={busy} onClick={() => { if (confirm('Cancelar esta reserva?')) void mutate('DELETE', { id: r.id }); }}><Icon name="trash" /> Excluir</button>
                                </div>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  ))
                ) : ready || loadError ? (
                  <div className="empty content-enter" role="status">{ready ? 'Nenhuma reserva para os filtros selecionados.' : 'Reservas indisponíveis no momento.'}</div>
                ) : (
                  <div role="status">
                    <span className="sr-only">Carregando reservas…</span>
                    <ul className="reservations" aria-hidden="true">
                      {[0, 1, 2, 3].map(index => (
                        <li key={index}>
                          <span className="skeleton skeleton-badge" />
                          <span className="skeleton-reservation-info">
                            <span className="skeleton skeleton-line" />
                            {!showAppointments && <span className="skeleton skeleton-line skeleton-line-short" />}
                          </span>
                          {showAppointments && <span className="appointment-time skeleton skeleton-time" />}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {ready && pageCount > 1 && (
                  <nav className="pagination" aria-label="Páginas de agendamentos">
                    <button type="button" disabled={page === 1} onClick={() => goToPage(page - 1)}>Anterior</button>
                    <span aria-live="polite">Página {page} de {pageCount}</span>
                    <button type="button" disabled={page === pageCount} onClick={() => goToPage(page + 1)}>Próxima</button>
                  </nav>
                )}
              </div>
            </section>
          </div>

          {showCharts && <Charts token={token} />}

          {showPending && <PendingReservations {...pending} />}
        </div>
      </main>
    </div>
  );
}
