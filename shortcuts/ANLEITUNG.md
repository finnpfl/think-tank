# Kurzbefehl „In Think Tank“ – fürs Teilen-Menü

Damit landet alles, was du auf dem iPhone oder Mac über **Teilen** verschickst (Instagram-Link, Safari-Seite,
Screenshot, markierter Text), mit zwei Taps im Think Tank.

> Am einfachsten auf dem **Mac** bauen. Kurzbefehle werden über iCloud automatisch aufs iPhone übertragen.
> Adresse und Token stehen nach der Einrichtung in `.secrets/capture-url` und `.secrets/capture-token`
> (im Finder `Cmd+Shift+.` drücken, damit der versteckte Ordner sichtbar wird).

## Bauen (ca. 5 Minuten)

1. App **Kurzbefehle** öffnen → **＋** (neuer Kurzbefehl) → Name: **In Think Tank**, Symbol nach Wahl.
2. Rechts oben auf **ⓘ Details** → **„Im Share-Sheet anzeigen“** einschalten.
   Ganz oben erscheint die Zeile „Empfange **Eingabe** von **Share-Sheet**“.
   Die Typen dort auf **URLs, Text, Bilder, Safari-Webseiten** stellen.
   Bei „Wenn keine Eingabe vorhanden ist“ die Option **„Nach Text fragen“** wählen
   (so kannst du den Kurzbefehl auch per Siri oder Widget für schnelle Notizen nutzen).
3. Diese Aktionen nacheinander hinzufügen (Suchfeld rechts):

```
URLs aus [Kurzbefehl-Eingabe] abrufen
Wenn [URLs] hat einen beliebigen Wert
    Inhalte von URL abrufen
        URL: <Inhalt von .secrets/capture-url>
        Methode: POST
        Header: x-capture-token = <Inhalt von .secrets/capture-token>
        Hauptteil anfordern: JSON
            url  (Text) = [URLs]
Sonst
    Bilder aus [Kurzbefehl-Eingabe] abrufen
    Wenn [Bilder] hat einen beliebigen Wert
        [Bilder] in JPEG konvertieren
        Inhalte von URL abrufen
            URL / Methode / Header wie oben
            Hauptteil anfordern: Formular
                file (Datei) = [Konvertiertes Bild]
    Sonst
        Inhalte von URL abrufen
            URL / Methode / Header wie oben
            Hauptteil anfordern: JSON
                text (Text) = [Kurzbefehl-Eingabe]
    Ende
Ende
Mitteilung anzeigen: „Im Think Tank gespeichert ✓“
```

## Benutzen

- **Instagram:** Post → Teilen-Pfeil → „Teilen über …“ → **In Think Tank**.
  Instagram zeigt Inhalte ohne Anmeldung kaum her. Am besten zusätzlich einen **Screenshot** des Posts teilen,
  den liest die KI zuverlässig.
- **Screenshot:** Nach dem Screenshot auf das Vorschaubild tippen → Teilen → **In Think Tank**.
- **Safari / jede App:** Teilen → **In Think Tank**.
- **Schnelle Notiz:** „Hey Siri, In Think Tank“ oder Widget auf dem Home-Bildschirm → Text eintippen.

## Sicherheit

Das Token ist wie ein Schlüssel zum Eingang deines Think Tanks. Nicht weitergeben.
Falls es doch einmal jemand bekommt: im Terminal ein neues Token setzen und im Kurzbefehl ersetzen:

```bash
T=$(openssl rand -hex 24); supabase secrets set CAPTURE_TOKEN=$T && echo $T > .secrets/capture-token
```
