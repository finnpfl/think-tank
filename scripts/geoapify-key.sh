#!/bin/zsh
# Think Tank - Geoapify-Schluessel (Ortssuche fuer die Karte) hinterlegen.
# Der Schluessel wird zuerst mit einer echten Suche geprueft und nur gespeichert, wenn er funktioniert.
cd "$(dirname "$0")/.." || exit 1
umask 077
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT INT TERM

while true; do
  echo
  echo -n "Geoapify-Schlüssel mit Cmd+V einfügen (bleibt unsichtbar), dann Enter. Abbrechen mit Ctrl+C: "
  read -rs KEY || exit 1
  echo
  KEY="$(print -rn -- "$KEY" | sed $'s/\x1b\\[20[01]~//g' | tr -cd 'A-Za-z0-9._-')"
  echo "Eingegebene Länge: ${#KEY} Zeichen"
  if [[ -z "$KEY" ]]; then echo "✗ Es kam nichts an. Bitte noch einmal."; continue; fi

  # Adresse samt Schlüssel über eine Datei übergeben, damit er nicht in der Prozessliste steht
  print -r -- "url = \"https://api.geoapify.com/v1/geocode/search?text=Caf%C3%A9%20Sperl%2C%20Wien%2C%20%C3%96sterreich&format=json&limit=1&lang=de&bias=countrycode:none&apiKey=$KEY\"" > "$TMP/curl"
  CODE="$(curl -s -K "$TMP/curl" -o "$TMP/antwort" -w '%{http_code}' --max-time 20)"
  if [[ "$CODE" == "200" ]]; then
    echo "✓ Geoapify akzeptiert den Schlüssel. Testsuche nach dem Café Sperl:"
    python3 -I -c '
import json, sys
r = (json.load(open(sys.argv[1])).get("results") or [None])[0]
if not r: print("  kein Treffer")
else:
    k = r.get("rank", {})
    print("  Treffer:", r.get("formatted"))
    print("  Art:", r.get("result_type"), "| Abgleich:", k.get("match_type"), "| Sicherheit:", k.get("confidence"))
    print("  Koordinaten:", r.get("lat"), r.get("lon"))
' "$TMP/antwort"
    break
  fi
  echo "✗ Geoapify lehnt ab (HTTP $CODE). Bitte den Schlüssel auf myprojects.geoapify.com neu kopieren."
done

print -r -- "GEOAPIFY_API_KEY=$KEY" > "$TMP/env"
unset KEY
if supabase secrets set --yes --env-file "$TMP/env" >/dev/null; then
  echo
  echo "✅ Schlüssel gespeichert! Sag Claude Bescheid."
else
  echo "✗ Der Schlüssel ist gültig, konnte aber nicht bei Supabase gespeichert werden."
  exit 1
fi
