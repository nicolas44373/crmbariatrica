-- Bot v14.24: marca del recordatorio breve 2 horas antes (una sola vez por turno).
alter table public.turnos add column if not exists recordatorio_breve_at timestamptz;
