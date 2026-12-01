-- Bot v14.20 · Aviso diario por la Línea 2: marca de "ya se le mandó" (una sola vez por paciente, aunque falle).
alter table public.pacientes
  add column if not exists aviso_linea2_at timestamptz,
  add column if not exists aviso_linea2_error text;
