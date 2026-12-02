-- Bot v14.23 / CRM · El estado AUSENTE no existía en la base: el CRM y el bot lo usaban, pero la base lo rechazaba
-- (por eso nunca se marcó ningún ausente). Correr solo en Supabase → SQL Editor.
alter type public.estado_turno add value if not exists 'AUSENTE';
