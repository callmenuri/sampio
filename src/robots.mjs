// Minimaler robots.txt-Parser mit Longest-Match-Regel (wie von Google dokumentiert).

export function parseRobots(text) {
  const gruppen = [];
  let aktuell = null;
  let letzteZeileWarAgent = false;

  for (const rohzeile of text.split(/\r?\n/)) {
    const zeile = rohzeile.replace(/#.*$/, '').trim();
    if (!zeile) continue;
    const idx = zeile.indexOf(':');
    if (idx < 0) continue;
    const feld = zeile.slice(0, idx).trim().toLowerCase();
    const wert = zeile.slice(idx + 1).trim();

    if (feld === 'user-agent') {
      if (!aktuell || !letzteZeileWarAgent) {
        aktuell = { agents: [], regeln: [] };
        gruppen.push(aktuell);
      }
      aktuell.agents.push(wert.toLowerCase());
      letzteZeileWarAgent = true;
      continue;
    }
    letzteZeileWarAgent = false;
    if (!aktuell) continue;
    if (feld === 'disallow' || feld === 'allow') {
      aktuell.regeln.push({ typ: feld, pfad: wert });
    }
  }
  return gruppen;
}

function passendeGruppe(gruppen, userAgent) {
  const ua = userAgent.toLowerCase();
  let beste = null;
  let besteLaenge = -1;
  for (const g of gruppen) {
    for (const a of g.agents) {
      if (a === '*') {
        if (besteLaenge < 0) { beste = g; besteLaenge = 0; }
      } else if (ua.includes(a) && a.length > besteLaenge) {
        beste = g;
        besteLaenge = a.length;
      }
    }
  }
  return beste;
}

function regelTrifft(pfad, muster) {
  if (muster === '') return false;
  const nurEnde = muster.endsWith('$');
  const kern = nurEnde ? muster.slice(0, -1) : muster;
  const teile = kern.split('*');
  let pos = 0;
  for (let i = 0; i < teile.length; i++) {
    const t = teile[i];
    if (t === '') continue;
    const gefunden = i === 0 ? (pfad.startsWith(t) ? 0 : -1) : pfad.indexOf(t, pos);
    if (gefunden < 0) return false;
    if (i === 0 && gefunden !== 0) return false;
    pos = gefunden + t.length;
  }
  if (nurEnde && pos !== pfad.length) return false;
  return true;
}

// Gibt { erlaubt, regel } zurueck. Ohne passende Regel: erlaubt.
export function istErlaubt(gruppen, url, userAgent) {
  if (!gruppen || gruppen.length === 0) return { erlaubt: true, regel: null };
  const gruppe = passendeGruppe(gruppen, userAgent);
  if (!gruppe) return { erlaubt: true, regel: null };

  const u = new URL(url);
  const pfad = u.pathname + u.search;

  let beste = null;
  for (const r of gruppe.regeln) {
    if (!regelTrifft(pfad, r.pfad)) continue;
    const laenge = r.pfad.replace(/\$$/, '').length;
    if (!beste || laenge > beste.laenge || (laenge === beste.laenge && r.typ === 'allow')) {
      beste = { ...r, laenge };
    }
  }
  if (!beste) return { erlaubt: true, regel: null };
  return { erlaubt: beste.typ === 'allow', regel: `${beste.typ}: ${beste.pfad}` };
}

// Laedt robots.txt ueber den Browser-Kontext. Fehlende Datei = alles erlaubt.
export async function ladeRobots(requestContext, origin) {
  try {
    const antwort = await requestContext.get(`${origin}/robots.txt`, { timeout: 15000, failOnStatusCode: false });
    if (antwort.status() >= 400) return { gruppen: [], status: antwort.status(), vorhanden: false };
    const typ = (antwort.headers()['content-type'] || '').toLowerCase();
    const text = await antwort.text();
    // Manche Server liefern eine HTML-Fehlerseite mit Status 200.
    if (typ.includes('html') || /^\s*<(!doctype|html)/i.test(text)) {
      return { gruppen: [], status: antwort.status(), vorhanden: false };
    }
    return { gruppen: parseRobots(text), status: antwort.status(), vorhanden: true };
  } catch (e) {
    return { gruppen: [], status: null, vorhanden: false, fehler: String(e).split('\n')[0] };
  }
}
