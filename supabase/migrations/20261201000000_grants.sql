-- Neue Supabase-Projekte vergeben Tabellenrechte nicht mehr automatisch.
-- Angemeldete Nutzer dürfen die Tabellen benutzen. Welche Zeilen sie sehen, regelt weiterhin
-- Row Level Security (nur die eigenen). "anon" (ohne Login) bekommt bewusst keine Rechte.
grant select, insert, update, delete on public.items, public.collections to authenticated;

-- Für die Server-Funktion "capture" (Kurzbefehl im Teilen-Menü)
grant select, insert, update, delete on public.items, public.collections to service_role;
