#!/bin/zsh
# Think Tank – einmalige Einrichtung von Supabase (Datenbank, KI-Funktion, Geheimnisse).
# Aufruf:  ./scripts/setup.sh <PROJECT_REF>
# PROJECT_REF = die Kennung deines Supabase-Projekts (steht in der Adresse: https://<PROJECT_REF>.supabase.co)
set -e
cd "$(dirname "$0")/.."

REF="$1"
if [[ -z "$REF" ]]; then
  echo "Bitte die Projekt-Kennung angeben:  ./scripts/setup.sh abcdefghijklmnop"
  exit 1
fi

echo "\n▶ 1/5  Projekt verknüpfen (du wirst nach dem Datenbank-Passwort gefragt)"
supabase link --project-ref "$REF"

echo "\n▶ 2/5  Datenbank-Tabellen anlegen"
supabase db push

echo "\n▶ 3/5  Gemini-Schlüssel hinterlegen"
echo -n "Gemini API-Schlüssel einfügen (Eingabe bleibt unsichtbar) und Enter drücken: "
read -rs GEMINI_KEY; echo
if [[ -z "$GEMINI_KEY" ]]; then echo "Kein Schlüssel eingegeben – Abbruch."; exit 1; fi

CAPTURE_TOKEN="$(openssl rand -hex 24)"
supabase secrets set --project-ref "$REF" GEMINI_API_KEY="$GEMINI_KEY" CAPTURE_TOKEN="$CAPTURE_TOKEN" >/dev/null
unset GEMINI_KEY
echo "✓ Geheimnisse gespeichert"

echo "\n▶ 4/5  KI-Funktionen hochladen"
supabase functions deploy process-item --project-ref "$REF" --no-verify-jwt
supabase functions deploy capture --project-ref "$REF" --no-verify-jwt

echo "\n▶ 5/5  App-Konfiguration schreiben"
ANON="$(supabase projects api-keys --project-ref "$REF" -o json | python3 -c 'import sys,json; d=json.load(sys.stdin); k=[x for x in d if x.get("name")=="anon"] or [x for x in d if x.get("type")=="publishable"]; print(k[0]["api_key"])')"
cat > .env <<EOT
VITE_SUPABASE_URL=https://$REF.supabase.co
VITE_SUPABASE_ANON_KEY=$ANON
EOT
# Token für den Kurzbefehl lokal ablegen (nicht im Git)
mkdir -p .secrets
echo "$CAPTURE_TOKEN" > .secrets/capture-token
chmod 600 .secrets/capture-token
echo "✓ .env geschrieben, Kurzbefehl-Token unter .secrets/capture-token"

echo "\n✅ Fertig! Sag Claude Bescheid, dann geht es weiter."
