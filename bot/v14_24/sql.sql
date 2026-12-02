-- Bot v14.24 / CRM (02/12/2026). Correr una vez en Supabase → SQL Editor, ANTES de importar la v14.24.

-- 1.1: marca del recordatorio breve 2 horas antes (una sola vez por turno).
alter table public.turnos add column if not exists recordatorio_breve_at timestamptz;

-- 1.15 (D4.6): al reprogramar, el turno anterior queda CANCELADO y enlazado al nuevo. En el historial se ve "Reprogramado".
alter table public.turnos add column if not exists reprogramado_a uuid;
