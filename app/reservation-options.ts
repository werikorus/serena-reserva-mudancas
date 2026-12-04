export const blocos = [1, 2, 3, 4, 5];
export const slots = [8, 10, 12, 14, 16, 18];
export const numero = (n: number) => String(n).padStart(2, '0');
export const horario = (h: number) => `${numero(h)}:00 – ${numero(h + 2)}:00`;
export const hoje = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

export type ReservationStats = {
  total: number;
  byDate: Record<string, number>;
  byBlock: Record<number, number>;
  bySlot: Record<number, number>;
};

export type PendingReservation = {
  id: number;
  bloco: number;
  apartamento: string;
  descricao: string;
  horario: { data: string; inicio: number } | null;
};
