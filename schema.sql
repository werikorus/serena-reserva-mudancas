create table public.reservas (
 id bigint generated always as identity primary key,
 owner_id uuid references auth.users(id) on delete set null,
 bloco integer not null check (bloco between 1 and 5),
 apartamento text not null check (apartamento ~ '^[0-9]{3}$'),
 data date not null,
 inicio integer not null check (inicio in (8,10,12,14,16,18)),
 unique (bloco,data,inicio),
 constraint bloqueio_legado check (not (bloco=4 and data='2026-12-21' and inicio in (14,16)))
);
alter table public.reservas enable row level security;
revoke all on public.reservas from anon, authenticated;
insert into public.reservas (bloco,apartamento,data,inicio) values
(1,'106','2026-12-13',10),(1,'207','2026-12-13',16),(1,'309','2026-12-15',8),(1,'210','2026-12-15',14),(1,'302','2026-12-18',18),
(2,'405','2026-12-13',12),(2,'405','2026-12-19',10),(2,'409','2026-12-28',14),(3,'102','2026-12-15',10),
(4,'103','2026-12-13',8),(4,'109','2026-12-13',10),(4,'407','2026-12-17',8),
(5,'105','2026-12-13',8),(5,'408','2026-12-13',14),(5,'410','2026-12-13',18),(5,'401','2026-12-14',18),(5,'204','2026-12-19',10),(5,'405','2026-12-19',16),(5,'108','2026-12-19',14),(5,'103','2026-12-23',14);
