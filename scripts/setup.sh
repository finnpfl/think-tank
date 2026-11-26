#!/bin/zsh
# Think Tank – einmalige Einrichtung von Supabase (Datenbank, KI-Funktion, Geheimnisse).
# Vorher einmal:  supabase login
# Aufruf:         ./scripts/setup.sh <PROJECT_REF>
# PROJECT_REF = Kennung deines Supabase-Projekts (aus der Adresse https://<PROJECT_REF>.supabase.co)
set -e
cd "$(dirname "$0")/.."

REF="$1"
if [[ -z "$REF" ]]; then
  echo "Bitte die Projekt-Kennung angeben:  ./scripts/setup.sh abcdefghijklmnopqrst"
  exit 1
fi

echo "\n▶ 1/5  Projekt verknüpfen"
supabase link --project-ref "$REF" --yes

echo "\n▶ 2/5  Datenbank-Tabellen anlegen (Datenbank-Passwort eingeben, falls gefragt)"
supabase db push --remote --yes

echo "\n▶ 3/5  Gemini-Schlüssel hinterlegen"
echo -n "Gemini API-Schlüssel einfügen (Eingabe bleibt unsichtbar) und Enter drücken: "
read -rs GEMINI_KEY; echo
if [[ -z "$GEMINI_KEY" ]]; then echo "Kein Schlüssel eingegeben – Abbruch."; exit 1; fi
CAPTURE_TOKEN="$(openssl rand -hex 24)"
supabase secrets set --yes GEMINI_API_KEY="$GEMINI_KEY" CAPTURE_TOKEN="$CAPTURE_TOKEN" >/dev/null
unset GEMINI_KEY
echo "✓ Geheimnisse gespeichert"

echo "\n▶ 4/5  KI-Funktionen hochladen"
supabase functions deploy process-item capture --use-api --no-verify-jwt --yes

echo "\n▶ 5/5  App-Konfiguration schreiben"
ANON="$(supabase projects api-keys -o json | python3 -c '
import sys, json
data = json.load(sys.stdin)
keys = []
def walk(x):
    if isinstance(x, dict):
        if "api_key" in x: keys.append(x)
        for v in x.values(): walk(v)
    elif isinstance(x, list):
        for v in x: walk(v)
walk(data)
pick = [k for k in keys if k.get("name") == "anon"] or [k for k in keys if str(k.get("api_key","")).startswith("sb_publishable_")]
print(pick[0]["api_key"])
')"
cat > .env <<EOT
VITE_SUPABASE_URL=https://$REF.supabase.co
VITE_SUPABASE_ANON_KEY=$ANON
EOT
mkdir -p .secrets
echo "https://$REF.supabase.co/functions/v1/capture" > .secrets/capture-url
echo "$CAPTURE_TOKEN" > .secrets/capture-token
chmod 600 .secrets/capture-token
echo "✓ .env geschrieben, Kurzbefehl-Zugang unter .secrets/"

echo "\n✅ Fertig! Sag Claude Bescheid, dann geht es weiter."
