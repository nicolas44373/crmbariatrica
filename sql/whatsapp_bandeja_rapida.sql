-- Bandeja de WhatsApp más rápida (05/12/2026).
-- Cada conversación guarda cuándo cambió por última vez (lo completa la base sola), así el CRM pide cada pocos
-- segundos SOLO lo que cambió en vez de bajar las ~1.600 conversaciones enteras.
-- Correr una vez en Supabase → SQL Editor. No modifica datos existentes (solo agrega la columna).

alter table public.whatsapp_conversaciones
  add column if not exists actualizado_at timestamptz not null default now();

create or replace function public.tocar_actualizado_at()
returns trigger
language plpgsql
as $$
begin
  new.actualizado_at := now();
  return new;
end
$$;

drop trigger if exists trg_whatsapp_conversaciones_actualizado on public.whatsapp_conversaciones;
create trigger trg_whatsapp_conversaciones_actualizado
  before insert or update on public.whatsapp_conversaciones
  for each row execute function public.tocar_actualizado_at();

create index if not exists idx_whatsapp_conversaciones_actualizado
  on public.whatsapp_conversaciones (actualizado_at);
