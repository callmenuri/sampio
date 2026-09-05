// Abschlussbericht: Tabelle aller Domains, sortiert nach Ampel, plus die
// Liste der Domains, die nicht geprueft werden konnten.

const REIHENFOLGE = { rot: 0, gelb: 1, gruen: 2 };
const SYMBOL = { rot: '🔴 rot', gelb: '🟡 gelb', gruen: '🟢 gruen' };

function zelle(wert) {
  if (wert === null || wert === undefined || wert === '') return '–';
  if (Array.isArray(wert)) return wert.length ? wert.join('<br>') : '–';
  if (typeof wert === 'boolean') return wert ? 'ja' : 'nein';
  return String(wert).replace(/\|/g, '\\|');
}

export function schreibeBericht(ergebnisse) {
  const geprueft = ergebnisse.filter((e) => e._details.status === 'geprueft');
  const nichtRelevant = ergebnisse.filter((e) => e._details.status === 'nicht_relevant');
  const nichtPruefbar = ergebnisse.filter((e) => e._details.status === 'nicht_pruefbar');

  geprueft.sort((a, b) => {
    const d = (REIHENFOLGE[a.ampel] ?? 9) - (REIHENFOLGE[b.ampel] ?? 9);
    return d !== 0 ? d : a.domain.localeCompare(b.domain);
  });

  const zeilen = [];
  zeilen.push('# Kuendigungsstrecken – Beobachtungen');
  zeilen.push('');
  zeilen.push(`Stand: ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC · ` +
    `${ergebnisse.length} Domain(s): ${geprueft.length} geprueft, ` +
    `${nichtRelevant.length} nicht relevant, ${nichtPruefbar.length} nicht pruefbar.`);
  zeilen.push('');
  zeilen.push('> Dieser Bericht beschreibt ausschliesslich beobachtete Gestaltung. ' +
    'Er enthaelt keine rechtliche Einordnung.');
  zeilen.push('');

  zeilen.push('## Uebersicht');
  zeilen.push('');
  if (geprueft.length === 0) {
    zeilen.push('_Keine Domain mit einem beobachteten Verbraucher-Abo._');
  } else {
    zeilen.push('| Ampel | Domain | Linktext | Fundstelle | Klicks | Passwortfeld | Accountbereich | Zusatzinhalte |');
    zeilen.push('|---|---|---|---|---|---|---|---|');
    for (const e of geprueft) {
      zeilen.push([
        SYMBOL[e.ampel] || zelle(e.ampel),
        e.domain,
        zelle(e.linktext),
        zelle(e.fundstelle),
        e.kuendigungslink_gefunden ? e.klicks_bis_ziel : '–',
        zelle(e.passwortfeld_auf_zielseite),
        zelle(e.fuehrt_in_accountbereich),
        e.zusatzinhalte_auf_zielseite.length
          ? e.zusatzinhalte_auf_zielseite.map((z) => z.split(':')[0]).join(', ')
          : '–',
      ].map(zelle).join(' | ').replace(/^/, '| ') + ' |');
    }
  }
  zeilen.push('');

  zeilen.push('## Einzelbeobachtungen');
  zeilen.push('');
  for (const e of geprueft) {
    zeilen.push(`### ${SYMBOL[e.ampel] || e.ampel} · ${e.domain}`);
    zeilen.push('');
    zeilen.push(`- Zahlungsanbieter (aus geladenen Requests): ${zelle(e.zahlungsanbieter)}`);
    zeilen.push(`- Kuendigungslink gefunden: ${zelle(e.kuendigungslink_gefunden)}`);
    if (e.kuendigungslink_gefunden) {
      zeilen.push(`- Beschriftung: „${e.linktext}" (${e.fundstelle}), ${e.klicks_bis_ziel} Klick(s) bis zur Zielseite`);
      zeilen.push(`- Zielseite: ${zelle(e._details.zielseite_url)}`);
      zeilen.push(`- Passwortfeld: ${zelle(e.passwortfeld_auf_zielseite)} · Accountbereich: ${zelle(e.fuehrt_in_accountbereich)}`);
      if (e.zusatzinhalte_auf_zielseite.length) {
        zeilen.push('- Zusatzinhalte auf der Zielseite:');
        for (const z of e.zusatzinhalte_auf_zielseite) zeilen.push(`  - ${z}`);
      } else {
        zeilen.push('- Zusatzinhalte auf der Zielseite: keine beobachtet');
      }
      if (e.eingabefelder.length) {
        zeilen.push(`- Eingabefelder (${e.eingabefelder.length}): ` +
          e.eingabefelder.map((f) => `${f.bezeichnung || f.typ} [${f.typ}${f.pflichtfeld ? ', Pflicht' : ''}]`).join(', '));
      } else {
        zeilen.push('- Eingabefelder: keine sichtbaren gefunden');
      }
    }
    if (e.screenshots.length) zeilen.push(`- Screenshots: ${e.screenshots.join(', ')}`);
    if (e.notiz) zeilen.push(`- Notiz: ${e.notiz}`);
    zeilen.push(`- Seitenaufrufe: ${e._details.seitenaufrufe} · abgefangene Absendeversuche: ${e._details.blockierte_absendeversuche}`);
    zeilen.push('');
  }

  zeilen.push('## Nicht relevant (kein wiederkehrendes Entgelt an Verbraucher beobachtet)');
  zeilen.push('');
  if (nichtRelevant.length === 0) zeilen.push('_keine_');
  else for (const e of nichtRelevant) zeilen.push(`- **${e.domain}** – ${e.notiz}`);
  zeilen.push('');

  zeilen.push('## Nicht pruefbar');
  zeilen.push('');
  if (nichtPruefbar.length === 0) zeilen.push('_keine_');
  else for (const e of nichtPruefbar) zeilen.push(`- **${e.domain}** – ${e.notiz}`);
  zeilen.push('');

  return zeilen.join('\n');
}
