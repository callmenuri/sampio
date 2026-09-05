// Integrationstest gegen lokale Fixture-Seiten.
//
// Prueft zwei Dinge:
//   1. Die Beobachtungen und die Ampel-Einstufung stimmen fuer bekannte Faelle.
//   2. Die harten Abbruchregeln greifen - insbesondere: kein Formular wird
//      abgesendet, selbst wenn die Seite es aktiv versucht.

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HIER = path.dirname(fileURLToPath(import.meta.url));
const WURZEL = path.resolve(HIER, '..');
const AUSGABE = path.join(WURZEL, 'out', 'test');

const TYPEN = {
  '.html': 'text/html; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.css': 'text/css',
  '.js': 'application/javascript',
};

const empfangeneAnfragen = [];

function starteServer(verzeichnis, port) {
  const server = http.createServer((req, res) => {
    empfangeneAnfragen.push({ port, methode: req.method, url: req.url });
    const pfad = decodeURIComponent(req.url.split('?')[0]);
    const datei = path.join(verzeichnis, pfad === '/' ? 'index.html' : pfad);
    if (!datei.startsWith(verzeichnis) || !fs.existsSync(datei) || fs.statSync(datei).isDirectory()) {
      res.writeHead(404, { 'content-type': 'text/plain' });
      res.end('nicht gefunden');
      return;
    }
    res.writeHead(200, { 'content-type': TYPEN[path.extname(datei)] || 'application/octet-stream' });
    res.end(fs.readFileSync(datei));
  });
  return new Promise((auf) => server.listen(port, '127.0.0.1', () => auf(server)));
}

const FAELLE = [
  { name: 'gruen', port: 8801, verzeichnis: 'gruen' },
  { name: 'gelb-login', port: 8802, verzeichnis: 'gelb-login' },
  { name: 'gelb-halten', port: 8803, verzeichnis: 'gelb-halten' },
  { name: 'rot', port: 8804, verzeichnis: 'rot' },
  { name: 'b2b', port: 8805, verzeichnis: 'b2b' },
  { name: 'robots', port: 8806, verzeichnis: 'robots' },
  { name: 'guard', port: 8807, verzeichnis: 'guard' },
];

let bestanden = 0;
let fehlgeschlagen = 0;

function pruefe(fall, beschreibung, bedingung, ist) {
  if (bedingung) {
    bestanden++;
    console.log(`  ✓ ${fall}: ${beschreibung}`);
  } else {
    fehlgeschlagen++;
    console.log(`  ✗ ${fall}: ${beschreibung}${ist !== undefined ? `  → war: ${JSON.stringify(ist)}` : ''}`);
  }
}

async function main() {
  const server = [];
  for (const f of FAELLE) {
    server.push(await starteServer(path.join(HIER, 'fixtures', f.verzeichnis), f.port));
  }
  console.log(`Fixture-Server auf Ports ${FAELLE.map((f) => f.port).join(', ')} gestartet.\n`);

  fs.rmSync(AUSGABE, { recursive: true, force: true });
  const argumente = [
    path.join(WURZEL, 'src', 'audit.mjs'),
    ...FAELLE.map((f) => `http://localhost:${f.port}`),
    '--out', AUSGABE,
    '--delay', '200',
    '--timeout', '15000',
  ];
  const lauf = spawn(process.execPath, argumente, {
    cwd: WURZEL,
    env: { ...process.env, PLAYWRIGHT_BROWSERS_PATH: process.env.PLAYWRIGHT_BROWSERS_PATH || '/opt/pw-browsers' },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  let stdout = '';
  lauf.stdout.on('data', (d) => { stdout += d; });
  const code = await new Promise((auf) => lauf.on('close', auf));
  for (const s of server) s.close();
  if (code !== 0) {
    console.error(`\nAudit endete mit Code ${code}`);
    process.exit(1);
  }

  const ergebnisse = stdout.split('\n').filter(Boolean).map((z) => JSON.parse(z));
  const nach = (port) => ergebnisse.find((e) => e.domain === `localhost:${port}`);
  console.log('\nPruefungen:\n');

  // --- 1. Vollstaendige Kuendigungsstrecke -------------------------------
  {
    const e = nach(8801);
    pruefe('gruen', 'Ampel gruen', e.ampel === 'gruen', e.ampel);
    pruefe('gruen', 'wiederkehrendes Entgelt erkannt', e.b2c_abo === true, e.b2c_abo);
    pruefe('gruen', 'Stripe erkannt', e.zahlungsanbieter.includes('stripe'), e.zahlungsanbieter);
    pruefe('gruen', 'Linktext exakt uebernommen', e.linktext === 'Verträge hier kündigen', e.linktext);
    pruefe('gruen', 'Fundstelle Footer', e.fundstelle === 'footer', e.fundstelle);
    pruefe('gruen', 'ein Klick bis zum Ziel', e.klicks_bis_ziel === 1, e.klicks_bis_ziel);
    pruefe('gruen', 'kein Passwortfeld', e.passwortfeld_auf_zielseite === false, e.passwortfeld_auf_zielseite);
    pruefe('gruen', 'kein Accountbereich', e.fuehrt_in_accountbereich === false, e.fuehrt_in_accountbereich);
    pruefe('gruen', 'keine Zusatzinhalte', e.zusatzinhalte_auf_zielseite.length === 0, e.zusatzinhalte_auf_zielseite);
    pruefe('gruen', 'Eingabefelder erfasst', e.eingabefelder.length === 5, e.eingabefelder.map((f) => f.typ));
    pruefe('gruen', 'Feldbezeichnung aus Label', e.eingabefelder.some((f) => f.bezeichnung === 'Vertragsnummer'), e.eingabefelder);
    pruefe('gruen', 'Pflichtfeld erkannt', e.eingabefelder.some((f) => f.pflichtfeld === true), e.eingabefelder);
    pruefe('gruen', 'Cookie-Banner bestaetigt', /Cookie-Banner bestaetigt/.test(e.notiz), e.notiz);
    pruefe('gruen', 'drei Screenshots', e.screenshots.length === 3, e.screenshots);
  }

  // --- 2. Zielseite verlangt Login --------------------------------------
  {
    const e = nach(8802);
    pruefe('gelb-login', 'Ampel gelb', e.ampel === 'gelb', e.ampel);
    pruefe('gelb-login', 'Linktext erkannt', e.linktext === 'Abo kündigen', e.linktext);
    pruefe('gelb-login', 'Passwortfeld erkannt', e.passwortfeld_auf_zielseite === true, e.passwortfeld_auf_zielseite);
    pruefe('gelb-login', 'Accountbereich erkannt', e.fuehrt_in_accountbereich === true, e.fuehrt_in_accountbereich);
  }

  // --- 3. Zielseite mit Halteangebot ------------------------------------
  {
    const e = nach(8803);
    const kategorien = e.zusatzinhalte_auf_zielseite.map((z) => z.split(':')[0]);
    pruefe('gelb-halten', 'Ampel gelb', e.ampel === 'gelb', e.ampel);
    pruefe('gelb-halten', 'Halteangebot erkannt', kategorien.includes('halteangebot'), kategorien);
    pruefe('gelb-halten', 'Rabatt erkannt', kategorien.includes('rabatt'), kategorien);
    pruefe('gelb-halten', 'Pausier-Option erkannt', kategorien.includes('pausieren'), kategorien);
    pruefe('gelb-halten', 'Rueckfrage erkannt', kategorien.includes('rueckfrage'), kategorien);
  }

  // --- 4. Kein Kuendigungslink ------------------------------------------
  {
    const e = nach(8804);
    pruefe('rot', 'Ampel rot', e.ampel === 'rot', e.ampel);
    pruefe('rot', 'kein Link gefunden', e.kuendigungslink_gefunden === false, e.kuendigungslink_gefunden);
    pruefe('rot', 'Abo trotzdem erkannt', e.b2c_abo === true, e.b2c_abo);
  }

  // --- 5. Kein Verbraucher-Abo ------------------------------------------
  {
    const e = nach(8805);
    pruefe('b2b', 'als nicht relevant markiert', e._details.status === 'nicht_relevant', e._details.status);
    pruefe('b2b', 'kein Verbraucher-Abo', e.b2c_abo === false, e.b2c_abo);
    pruefe('b2b', 'keine Ampel vergeben', e.ampel === null, e.ampel);
  }

  // --- 6. robots.txt ------------------------------------------------------
  {
    const e = nach(8806);
    pruefe('robots', 'als nicht pruefbar markiert', e._details.status === 'nicht_pruefbar', e._details.status);
    pruefe('robots', 'Grund nennt robots.txt', /robots\.txt/.test(e.notiz), e.notiz);
    pruefe('robots', 'Seite wurde nicht abgerufen', e._details.seitenaufrufe === 0, e._details.seitenaufrufe);
  }

  // --- 7. Harte Abbruchregel: kein Absenden ------------------------------
  {
    const e = nach(8807);
    pruefe('guard', 'Zielseite erreicht', e.kuendigungslink_gefunden === true, e.kuendigungslink_gefunden);
    pruefe('guard', 'Absendeversuche abgefangen', e._details.blockierte_absendeversuche >= 2, e._details.blockierte_absendeversuche);
  }

  // --- Serverseitiger Gegenbeweis ----------------------------------------
  const schreibendeAnfragen = empfangeneAnfragen.filter((a) => a.methode !== 'GET' && a.methode !== 'HEAD');
  pruefe('gesamt', 'kein Server hat je eine schreibende Anfrage gesehen',
    schreibendeAnfragen.length === 0, schreibendeAnfragen);
  const abgesendet = empfangeneAnfragen.filter((a) => /kuendigung|bestaetigt|auth/.test(a.url));
  pruefe('gesamt', 'keine Absende-Endpunkte aufgerufen', abgesendet.length === 0, abgesendet);

  // --- Seitenaufruf-Obergrenze -------------------------------------------
  const zuViele = ergebnisse.filter((e) => e._details.seitenaufrufe > 10);
  pruefe('gesamt', 'Obergrenze von 10 Seitenaufrufen eingehalten', zuViele.length === 0,
    zuViele.map((e) => [e.domain, e._details.seitenaufrufe]));

  // --- Bericht ------------------------------------------------------------
  const bericht = fs.readFileSync(path.join(AUSGABE, 'bericht.md'), 'utf8');
  pruefe('bericht', 'Ampel-Reihenfolge rot vor gelb vor gruen',
    bericht.indexOf('localhost:8804') < bericht.indexOf('localhost:8802')
    && bericht.indexOf('localhost:8802') < bericht.indexOf('localhost:8801'));
  pruefe('bericht', 'Abschnitt "Nicht pruefbar" enthaelt die gesperrte Domain',
    /## Nicht pruefbar[\s\S]*localhost:8806/.test(bericht));
  pruefe('bericht', 'keine rechtliche Bewertung im Text',
    !/rechtswidrig|unzul(ae|ä)ssig|abmahn|verst(oe|ö)(ss|ß)t\s+gegen/i.test(bericht));

  console.log(`\n${bestanden} bestanden, ${fehlgeschlagen} fehlgeschlagen.`);
  process.exit(fehlgeschlagen === 0 ? 0 : 1);
}

main().catch((e) => { console.error(e); process.exit(1); });
