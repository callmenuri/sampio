# sampio – Audit von Online-Kündigungsstrecken

Werkzeug, das für eine Liste von Domains dokumentiert, **wie** eine
Online-Kündigung dort aufgebaut ist: ob es einen Kündigungslink gibt, wo er
steht, wie er beschriftet ist, wohin er führt und was auf der Zielseite außer
Formular und Bestätigung noch zu sehen ist.

> Das Werkzeug beschreibt ausschließlich Beobachtungen. Es nimmt **keine
> rechtliche Einordnung** vor und trifft keine Aussage darüber, ob eine
> Gestaltung zulässig ist. Diese Bewertung ist Aufgabe von Menschen mit der
> nötigen Qualifikation.

## Installation

```bash
npm install
npx playwright install chromium     # Browser einmalig laden
```

Ist Chromium bereits vorhanden, genügt der Pfad darauf:

```bash
export PLAYWRIGHT_BROWSERS_PATH=/pfad/zu/browsern
```

## Verwendung

```bash
# Domains direkt übergeben
node src/audit.mjs beispiel-abo.de beispiel-magazin.de

# oder aus einer Datei (Vorlage: domains.example.txt)
node src/audit.mjs --domains domains.txt --out out/lauf-2026-09
```

| Option | Standard | Bedeutung |
|---|---|---|
| `-d, --domains <datei>` | – | Domainliste, eine pro Zeile, `#` = Kommentar |
| `-o, --out <verz>` | `out` | Ausgabeverzeichnis |
| `--delay <ms>` | `5000` | Pause zwischen zwei Domains |
| `--max-pages <n>` | `10` | Seitenaufrufe pro Domain |
| `--timeout <ms>` | `30000` | Navigations-Timeout |
| `--headed` | aus | Browser sichtbar starten |
| `--ua <string>` | Desktop-Chrome | User-Agent überschreiben |

## Ergebnisse

* `out/ergebnisse.jsonl` – eine Zeile JSON pro Domain (wird laufend
  geschrieben, ein Abbruch verliert also nichts)
* `out/bericht.md` – Tabelle aller Domains sortiert nach Ampel, danach die
  Einzelbeobachtungen sowie die Listen „nicht relevant" und „nicht prüfbar"
* `out/screenshots/<domain>-{startseite,fundstelle,zielseite}.png` –
  auf `fundstelle` ist der gefundene Link rot umrandet

Pro Domain:

```json
{
  "domain": "beispiel-abo.de",
  "b2c_abo": true,
  "zahlungsanbieter": ["stripe"],
  "kuendigungslink_gefunden": true,
  "linktext": "Verträge hier kündigen",
  "fundstelle": "footer",
  "klicks_bis_ziel": 1,
  "passwortfeld_auf_zielseite": false,
  "fuehrt_in_accountbereich": false,
  "zusatzinhalte_auf_zielseite": [],
  "eingabefelder": [{ "typ": "email", "bezeichnung": "E-Mail-Adresse", "pflichtfeld": true }],
  "ampel": "gruen",
  "screenshots": ["screenshots/beispiel-abo.de-startseite.png"],
  "notiz": "…",
  "_details": { "…": "Belege und Zwischenbeobachtungen" }
}
```

`_details` ist eine Ergänzung zum vorgegebenen Schema und macht jede
Einstufung nachvollziehbar: Textbelege für die Abo-Erkennung, alle gefundenen
Linkkandidaten mit Bewertung, robots.txt-Auswertung, Zahl der Seitenaufrufe und
die Zahl der abgefangenen Absendeversuche. `status` ist dort
`geprueft`, `nicht_relevant` (kein wiederkehrendes Entgelt an Verbraucher
gefunden) oder `nicht_pruefbar`. In den letzten beiden Fällen ist `ampel` `null`.

### Ampel

| Ampel | Bedingung |
|---|---|
| 🔴 rot | kein Kündigungslink auffindbar |
| 🟡 gelb | Link vorhanden, aber Passwortfeld, Accountbereich oder Zusatzinhalte auf der Zielseite |
| 🟢 grün | Link im Footer, ein Klick zum Ziel, Zielseite enthält nur Formular und Bestätigung |

Als Zusatzinhalte erfasst werden Halteangebote, Rabatte, Pausier-Optionen,
Rückfragen nach dem Kündigungsgrund, Tarifwechsel-Angebote und Werbung.

## Harte Abbruchregeln

Diese Regeln sind nicht nur dokumentiert, sondern technisch erzwungen und in
`test/run-tests.mjs` gegen eine Fixture-Seite geprüft, die sich aktiv selbst
abzusenden versucht:

* **Kein Formular wird abgesendet.** Drei Schichten greifen unabhängig
  voneinander: ein Submit-Listener in der Capture-Phase, überschriebene
  `form.submit()`/`requestSubmit()` und ein Request-Interceptor, der
  POST/PUT/PATCH/DELETE auf Dokumentebene abbricht.
* **Es wird nie ein Absende-Button geklickt.** Angeklickt werden nur Links mit
  `href` sowie Buttons außerhalb jedes `<form>`; `type="submit"`,
  `type="image"` und alle `<input>` sind ausgeschlossen.
* **Keine Eingabe.** In kein Feld wird geschrieben, es werden keine Accounts
  angelegt und keine Logins versucht.
* **Keine Zahlungsvorgänge**, auch nicht im Testmodus.
* **robots.txt wird respektiert** – vor der Startseite und erneut vor der
  Zielseite, mit Longest-Match-Auswertung.
* **Bot-Schutz und Captcha** führen zum Abbruch mit `status:
  "nicht_pruefbar"` und Angabe des Grundes.
* **Höchstens 10 Seitenaufrufe pro Domain**, standardmäßig eine Domain alle
  5 Sekunden.

Einzige zugelassene Interaktion ist das Bestätigen eines Cookie-Banners, damit
der Inhalt sichtbar wird. Eindeutige Beschriftungen („Alle akzeptieren") werden
überall akzeptiert, mehrdeutige („OK", „Verstanden") nur innerhalb eines
erkennbaren Consent-Containers.

## Tests

```bash
npm test
```

Startet sieben lokale Fixture-Seiten (vollständige Strecke, Login-Wand,
Halteangebot, fehlender Link, reines B2B-Angebot, per robots.txt gesperrt,
selbst-absendendes Formular) und prüft Beobachtungen, Ampel-Logik, Bericht und
Abbruchregeln. Die Fixture-Server protokollieren jede Anfrage; der Test schlägt
fehl, sobald auch nur eine schreibende Anfrage ankommt.

## Grenzen

* Die Erkennung eines Verbraucher-Abos ist eine Textheuristik auf der
  Startseite. Angebote, die erst hinter einem Klick sichtbar werden, können als
  `nicht_relevant` durchfallen – die Belege in `_details.b2c_belege` bzw.
  `_details.b2b_belege` machen das nachprüfbar.
* Gesucht wird nur auf der Startseite inklusive Footer. Ein Kündigungsformular,
  das ausschließlich über eine Unterseite erreichbar ist, gilt hier als nicht
  gefunden – genau das ist die Beobachtung.
* Zahlungsanbieter werden an geladenen Hosts erkannt. Wird der Anbieter erst im
  Checkout geladen, taucht er auf der Startseite nicht auf.
* Voreingestellt ist ein üblicher Desktop-Chrome-User-Agent, damit dieselbe
  Seite geladen wird, die auch Verbraucher sehen. Mit `--ua` lässt sich das
  ändern, etwa um sich als Bot zu erkennen zu geben.
* Jede Ampel ist eine Zusammenfassung von Beobachtungen, keine Bewertung.
  Screenshots und `_details` gehören zur Durchsicht dazu.
