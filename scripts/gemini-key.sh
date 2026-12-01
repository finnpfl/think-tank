#!/bin/zsh
# Think Tank - nur den Gemini-Schluessel neu hinterlegen.
# Der Schluessel wird zuerst bei Google geprueft und nur gespeichert, wenn er funktioniert.
cd "$(dirname "$0")/.." || exit 1
umask 077
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT INT TERM
MODEL="gemini-flash-latest"

while true; do
  echo
  echo -n "Gemini-Schlüssel mit Cmd+V einfügen (bleibt unsichtbar), dann Enter. Abbrechen mit Ctrl+C: "
  read -rs KEY || exit 1
  echo
  # Unsichtbare Zeichen, Leerzeichen und Einfüge-Markierungen entfernen
  KEY="$(print -rn -- "$KEY" | sed $'s/\x1b\\[20[01]~//g' | tr -cd 'A-Za-z0-9._-')"
  echo "Eingegebene Länge: ${#KEY} Zeichen"
  if [[ -z "$KEY" ]]; then echo "✗ Es kam nichts an. Bitte noch einmal."; continue; fi

  # Schlüssel über eine Datei übergeben, damit er nicht in der Prozessliste steht
  print -r -- "header = \"x-goog-api-key: $KEY\"" > "$TMP/curl"
  CODE="$(curl -s -K "$TMP/curl" -o "$TMP/antwort" -w '%{http_code}' --max-time 20 \
    "https://generativelanguage.googleapis.com/v1beta/models/$MODEL")"
  if [[ "$CODE" == "200" ]]; then echo "✓ Google akzeptiert den Schlüssel"; break; fi
  echo "✗ Google lehnt ab (HTTP $CODE): $(grep -m1 '"message"' "$TMP/antwort" | sed -E 's/^ *"message": *//' | cut -c1-200)"
  echo "  Bitte den Schlüssel auf aistudio.google.com/apikey neu kopieren (Kopieren-Symbol benutzen)."
done

print -r -- "GEMINI_API_KEY=$KEY" > "$TMP/env"
unset KEY
if supabase secrets set --yes --env-file "$TMP/env" >/dev/null; then
  echo
  echo "✅ Schlüssel gespeichert! Sag Claude Bescheid."
else
  echo "✗ Der Schlüssel ist gültig, konnte aber nicht bei Supabase gespeichert werden."
  exit 1
fi
