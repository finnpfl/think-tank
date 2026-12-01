# Think Tank 💭

Persönlicher Ideenspeicher, inspiriert von der App „Albo“: Instagram-Posts, Webseiten, Screenshots und
eigene Notizen schnell hineinwerfen. Die KI (Google Gemini) bereitet alles auf: Titel, Zusammenfassung,
Kernpunkte, Schlagworte, Kategorie, automatische Sammlungen und erkannte Orte auf einer Karte.
Läuft auf Mac und iPhone als Web-App und ist über Supabase synchronisiert. Nur ein Nutzer.

## So funktioniert es

```
iPhone / Mac (Web-App)  ──►  Supabase (Datenbank + Dateien + Login)
iOS-Teilen-Menü (Kurzbefehl) ─►  Funktion "capture"  ─┐
                                                   ├─►  Funktion bereitet mit Gemini auf
App "Speichern"  ─────────►  Funktion "process-item" ┘
```

- **Oberfläche:** `src/` (React). Liegt auf GitHub Pages.
- **Datenbank:** `supabase/migrations/` legt die Tabellen an. Durch Row Level Security sieht nur der angemeldete Nutzer seine Daten.
- **KI-Funktionen:** `supabase/functions/` (laufen bei Supabase).
- **Geheimnisse:** Gemini-Schlüssel, Geoapify-Schlüssel und Kurzbefehl-Token liegen nur bei Supabase (`supabase secrets`), nie im Code.

## Einrichtung (einmalig)

1. **Supabase:** Konto auf supabase.com anlegen, neues Projekt erstellen (Region *Frankfurt*), Datenbank-Passwort notieren.
2. **Gemini-Schlüssel:** auf aistudio.google.com → „Get API key“ einen Schlüssel erstellen.
3. **Im Terminal** (im Ordner `Think Tank`):
   ```bash
   supabase login
   ./scripts/setup.sh <PROJEKT-KENNUNG>
   ```
   Für Orte auf der Karte zusätzlich einen kostenlosen Schlüssel auf myprojects.geoapify.com erstellen und hinterlegen:
   ```bash
   ./scripts/geoapify-key.sh
   ```
   Einen Gemini-Schlüssel später austauschen: `./scripts/gemini-key.sh`
4. **Nutzer anlegen:** Supabase → Authentication → Users → „Add user“ → E-Mail + Passwort, „Auto Confirm User“ an.
5. **Registrierung sperren:** Supabase → Authentication → Sign In / Providers → „Allow new users to sign up“ **aus**.
6. **Veröffentlichen:** `git push`. GitHub Actions baut die App und legt sie auf GitHub Pages.

## Auf dem iPhone / Mac installieren

- **iPhone:** Adresse in Safari öffnen → Teilen → „Zum Home-Bildschirm“.
- **Mac:** Adresse in Safari öffnen → Ablage → „Zum Dock hinzufügen“.

## Teilen-Menü (Kurzbefehl)

Der Kurzbefehl „In Think Tank“ schickt geteilte Links, Texte und Screenshots direkt an die Funktion `capture`.
Adresse und Token stehen nach der Einrichtung in `.secrets/` (nicht im Git). Anleitung: siehe `shortcuts/ANLEITUNG.md`.

## Entwickeln

```bash
npm install
npm run demo     # Demo-Modus ohne Server (Beispieldaten, KI simuliert)
npm run dev      # mit echtem Supabase (.env nötig)
deno test --allow-env tests/   # Server-Logik testen
```
