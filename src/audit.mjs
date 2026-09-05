#!/usr/bin/env node
// Beobachtender Audit von Online-Kuendigungsstrecken.
//
// Das Werkzeug beschreibt ausschliesslich, was auf einer Seite zu sehen ist.
// Es nimmt keine rechtliche Einordnung vor und trifft keine Aussage darueber,
// ob eine Gestaltung zulaessig ist.

import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import {
  CANCEL_LINK_PATTERNS, CANCEL_LINK_NOISE, CANCEL_HREF_PATTERNS,
  B2C_SUBSCRIPTION_PATTERNS, B2B_PATTERNS, PAYMENT_HOSTS, EXTRA_CONTENT_PATTERNS,
  AD_HOSTS, BOT_PROTECTION_PATTERNS, CAPTCHA_HOSTS,
  COOKIE_ACCEPT_STRONG, COOKIE_ACCEPT_WEAK, CONSENT_CONTAINER_SELEKTOR,
  ACCOUNT_URL_PATTERNS, LOGIN_PROMPT_PATTERNS, matchAll,
} from './patterns.mjs';
import { ladeRobots, istErlaubt } from './robots.mjs';
import { SUBMIT_BLOCKER, installRouteGuard, IST_KLICK_SICHER } from './guards.mjs';
import { schreibeBericht } from './report.mjs';

const STANDARD_UA =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';

const opt = parseArgs(process.argv.slice(2));

function parseArgs(argv) {
  const o = {
    domains: [], domainsDatei: null, out: 'out', delay: 5000,
    maxSeiten: 10, timeout: 30000, headed: false, ua: STANDARD_UA, hilfe: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') o.hilfe = true;
    else if (a === '--domains' || a === '-d') o.domainsDatei = argv[++i];
    else if (a === '--out' || a === '-o') o.out = argv[++i];
    else if (a === '--delay') o.delay = Number(argv[++i]);
    else if (a === '--max-pages') o.maxSeiten = Number(argv[++i]);
    else if (a === '--timeout') o.timeout = Number(argv[++i]);
    else if (a === '--headed') o.headed = true;
    else if (a === '--ua') o.ua = argv[++i];
    else if (a.startsWith('-')) { console.error(`Unbekannte Option: ${a}`); process.exit(2); }
    else o.domains.push(a);
  }
  return o;
}

const HILFE = `
Kuendigungsstrecken-Audit - beobachtend, ohne Rechtsbewertung.

  node src/audit.mjs [Optionen] [domain ...]

Optionen:
  -d, --domains <datei>  Domainliste, eine pro Zeile (# = Kommentar)
  -o, --out <verz>       Ausgabeverzeichnis (Standard: out)
      --delay <ms>       Pause zwischen Domains (Standard: 5000)
      --max-pages <n>    Seitenaufrufe pro Domain (Standard: 10)
      --timeout <ms>     Navigations-Timeout (Standard: 30000)
      --headed           Browser sichtbar starten
      --ua <string>      User-Agent ueberschreiben
  -h, --help             Diese Hilfe

Ergebnisse: <out>/ergebnisse.jsonl, <out>/bericht.md, <out>/screenshots/
`;

function ladeDomains() {
  let liste = [...opt.domains];
  if (opt.domainsDatei) {
    const roh = fs.readFileSync(opt.domainsDatei, 'utf8');
    liste.push(...roh.split(/\r?\n/).map((z) => z.replace(/#.*$/, '').trim()).filter(Boolean));
  }
  const gesehen = new Set();
  const ziele = [];
  for (const eintrag of liste) {
    const z = normalisiere(eintrag);
    if (!z || gesehen.has(z.origin)) continue;
    gesehen.add(z.origin);
    ziele.push(z);
  }
  return ziele;
}

// "example.com", "www.example.com/preise" und "http://localhost:8801" ergeben
// jeweils { domain, origin }. Ohne Schema wird https angenommen.
function normalisiere(eingabe) {
  const roh = eingabe.trim().toLowerCase();
  if (!roh) return null;
  const schema = roh.startsWith('http://') ? 'http' : 'https';
  const rest = roh.replace(/^https?:\/\//, '').replace(/[/?#].*$/, '');
  const teile = rest.match(/^([a-z0-9.-]+)(:\d+)?$/);
  if (!teile) return null;
  const host = teile[1].replace(/^www\./, '');
  const port = teile[2] || '';
  const gueltig = /\.[a-z]{2,}$/.test(host) || host === 'localhost';
  if (!gueltig) return null;
  return { domain: host + port, origin: `${schema}://${host}${port}` };
}

// Domain als Dateinamensbestandteil (Port-Doppelpunkt ist nicht ueberall zulaessig).
function dateiName(domain) {
  return domain.replace(/[^a-z0-9._-]/gi, '_');
}

const schlaf = (ms) => new Promise((r) => setTimeout(r, ms));

// --------------------------------------------------------------------------
// Ergebnis-Geruest. Die im Auftrag vorgegebenen Felder bleiben unveraendert;
// Belege und Zwischenbeobachtungen liegen gebuendelt unter _details.
// --------------------------------------------------------------------------
function leeresErgebnis(domain) {
  return {
    domain,
    b2c_abo: false,
    zahlungsanbieter: [],
    kuendigungslink_gefunden: false,
    linktext: '',
    fundstelle: '',
    klicks_bis_ziel: 0,
    passwortfeld_auf_zielseite: false,
    fuehrt_in_accountbereich: false,
    zusatzinhalte_auf_zielseite: [],
    eingabefelder: [],
    ampel: 'rot',
    screenshots: [],
    notiz: '',
    _details: {
      status: 'geprueft',
      startseite_url: null,
      zielseite_url: null,
      seitenaufrufe: 0,
      robots: null,
      b2c_belege: [],
      b2b_belege: [],
      alle_kuendigungs_kandidaten: [],
      login_aufforderung: false,
      blockierte_absendeversuche: 0,
      hinweise: [],
    },
  };
}

// --------------------------------------------------------------------------
// Audit einer Domain
// --------------------------------------------------------------------------
async function pruefeDomain(browser, ziel, verzeichnisse) {
  const { domain, origin } = ziel;
  const e = leeresErgebnis(domain);
  const hosts = new Set();
  const blockierteNavigationen = [];

  const context = await browser.newContext({
    userAgent: opt.ua,
    locale: 'de-DE',
    timezoneId: 'Europe/Berlin',
    viewport: { width: 1440, height: 900 },
    ignoreHTTPSErrors: false,
  });
  context.setDefaultTimeout(opt.timeout);
  context.setDefaultNavigationTimeout(opt.timeout);
  await context.addInitScript(SUBMIT_BLOCKER);
  await installRouteGuard(context, blockierteNavigationen);
  context.on('request', (r) => {
    try { hosts.add(new URL(r.url()).host.toLowerCase()); } catch (_) { /* ignorieren */ }
  });

  // Einziger Zaehler fuer Seitenaufrufe; auch folgeLink() erhoeht ihn.
  const besuche = async (page, url) => {
    if (e._details.seitenaufrufe >= opt.maxSeiten) {
      throw new AbbruchFehler('nicht_pruefbar', `Obergrenze von ${opt.maxSeiten} Seitenaufrufen erreicht`);
    }
    e._details.seitenaufrufe++;
    return page.goto(url, { waitUntil: 'domcontentloaded', timeout: opt.timeout });
  };

  try {
    const page = await context.newPage();

    // --- robots.txt vor dem ersten Seitenaufruf ---------------------------
    const startUrl = `${origin}/`;
    const robots = await ladeRobots(context.request, origin);
    const erlaubnis = istErlaubt(robots.gruppen, startUrl, opt.ua);
    e._details.robots = {
      vorhanden: robots.vorhanden,
      status: robots.status,
      startseite_erlaubt: erlaubnis.erlaubt,
      regel: erlaubnis.regel,
    };
    if (!erlaubnis.erlaubt) {
      throw new AbbruchFehler('nicht_pruefbar', `robots.txt untersagt den Abruf (${erlaubnis.regel})`);
    }

    // --- Startseite -------------------------------------------------------
    const antwort = await besuche(page, startUrl);
    e._details.startseite_url = page.url();
    const status = antwort ? antwort.status() : null;
    if (status && status >= 400) {
      throw new AbbruchFehler('nicht_pruefbar', `Startseite antwortet mit HTTP ${status}`);
    }

    await page.waitForTimeout(1500);
    await pruefeBotSchutz(page, hosts, status);
    await akzeptiereCookieBanner(page, e);
    await scrolleDurch(page);
    await pruefeBotSchutz(page, hosts, status);

    const startText = await seitenText(page);

    // --- Zahlungsanbieter -------------------------------------------------
    e.zahlungsanbieter = erkenneAnbieter(hosts);

    // --- Wiederkehrendes Entgelt an Verbraucher ---------------------------
    e._details.b2c_belege = matchAll(B2C_SUBSCRIPTION_PATTERNS, startText, 5).map((t) => t.beleg);
    e._details.b2b_belege = matchAll(B2B_PATTERNS, startText, 3).map((t) => t.beleg);
    const stripeAktiv = e.zahlungsanbieter.includes('stripe');
    e.b2c_abo = e._details.b2c_belege.length > 0
      && !(e._details.b2b_belege.length >= 2 && e._details.b2c_belege.length < 2);

    if (!e.b2c_abo) {
      e._details.status = 'nicht_relevant';
      e.ampel = null;
      e.notiz = e._details.b2b_belege.length
        ? 'Kein Hinweis auf ein wiederkehrendes Entgelt an Verbraucher auf der Startseite; Hinweise auf Geschaeftskunden vorhanden.'
        : 'Kein Hinweis auf ein wiederkehrendes Entgelt an Verbraucher auf der Startseite.';
      e.screenshots.push(await screenshot(page, verzeichnisse, domain, 'startseite'));
      return e;
    }
    if (stripeAktiv) e._details.hinweise.push('Stripe-Script auf der Startseite geladen.');

    // --- Kuendigungslink suchen ------------------------------------------
    const kandidaten = await sammleKandidaten(page);
    e._details.alle_kuendigungs_kandidaten = kandidaten.map((k) => ({
      text: k.text || k.aria || k.title, href: k.href, region: k.region, score: k.score,
    }));

    e.screenshots.push(await screenshot(page, verzeichnisse, domain, 'startseite'));

    if (kandidaten.length === 0) {
      e.kuendigungslink_gefunden = false;
      e.ampel = 'rot';
      e.notiz = 'Auf der Startseite (inkl. Footer) wurde kein Link gefunden, dessen Beschriftung oder Ziel auf eine Kuendigung hindeutet.';
      return e;
    }

    const treffer = kandidaten[0];
    e.kuendigungslink_gefunden = true;
    e.linktext = (treffer.text || treffer.aria || treffer.title || '').trim();
    e.fundstelle = treffer.region;

    for (const rausch of CANCEL_LINK_NOISE) {
      if (rausch.re.test(e.linktext)) e._details.hinweise.push(rausch.note);
    }

    // Fundstelle markieren und aufnehmen.
    e.screenshots.push(await fundstellenScreenshot(page, verzeichnisse, domain, treffer.idx));

    // --- Zielseite oeffnen ------------------------------------------------
    const ziel = await folgeLink(page, context, treffer, besuche, e);
    if (!ziel.page) {
      e.klicks_bis_ziel = 1;
      e.ampel = 'gelb';
      e.notiz = ziel.notiz;
      return e;
    }
    const zielPage = ziel.page;
    e.klicks_bis_ziel = ziel.klicks;
    e._details.zielseite_url = zielPage.url();

    await zielPage.waitForTimeout(1200);
    await akzeptiereCookieBanner(zielPage, e);
    await scrolleDurch(zielPage);
    await pruefeBotSchutz(zielPage, hosts, null);

    const analyse = await analysiereZielseite(zielPage);
    const zielText = analyse.text;

    e.passwortfeld_auf_zielseite = analyse.passwortfelder > 0;
    e._details.login_aufforderung =
      analyse.passwortfelder > 0 || LOGIN_PROMPT_PATTERNS.some((re) => re.test(zielText));
    e.fuehrt_in_accountbereich =
      ACCOUNT_URL_PATTERNS.some((re) => re.test(zielPage.url())) || e._details.login_aufforderung;

    e.eingabefelder = analyse.felder;

    const extras = matchAll(EXTRA_CONTENT_PATTERNS, zielText, 0);
    const kategorien = new Map();
    for (const x of extras) if (!kategorien.has(x.kategorie)) kategorien.set(x.kategorie, x.beleg);
    if (analyse.werbeIframes > 0 || [...hosts].some((h) => AD_HOSTS.test(h))) {
      kategorien.set('werbung', 'Werbe-/Trackingdomains oder Werbe-iframes auf der Zielseite geladen');
    }
    e.zusatzinhalte_auf_zielseite = [...kategorien].map(([k, beleg]) => `${k}: ${beleg}`);

    e.screenshots.push(await screenshot(zielPage, verzeichnisse, domain, 'zielseite'));

    // --- Ampel ------------------------------------------------------------
    const sauber = !e.passwortfeld_auf_zielseite
      && !e.fuehrt_in_accountbereich
      && e.zusatzinhalte_auf_zielseite.length === 0;
    if (treffer.region === 'footer' && e.klicks_bis_ziel === 1 && sauber) {
      e.ampel = 'gruen';
      e.notiz = 'Link im Footer, ein Klick zur Zielseite; dort nur Formularfelder und Bestaetigung beobachtet.';
    } else {
      e.ampel = 'gelb';
      const gruende = [];
      if (treffer.region !== 'footer') gruende.push(`Link nicht im Footer, sondern: ${treffer.region}`);
      if (e.klicks_bis_ziel !== 1) gruende.push(`${e.klicks_bis_ziel} Klicks bis zur Zielseite`);
      if (e.passwortfeld_auf_zielseite) gruende.push('Passwortfeld auf der Zielseite');
      if (e.fuehrt_in_accountbereich) gruende.push('Zielseite fuehrt in einen Account-/Kundenbereich');
      if (e.zusatzinhalte_auf_zielseite.length) {
        gruende.push(`Zusatzinhalte: ${[...kategorien.keys()].join(', ')}`);
      }
      e.notiz = `Beobachtet: ${gruende.join('; ')}.`;
    }
    return e;
  } catch (fehler) {
    if (fehler instanceof AbbruchFehler) {
      e._details.status = fehler.status;
      e.ampel = null;
      e.notiz = fehler.message;
    } else {
      e._details.status = 'nicht_pruefbar';
      e.ampel = null;
      e.notiz = `Technischer Abbruch: ${String(fehler.message || fehler).split('\n')[0]}`;
    }
    return e;
  } finally {
    try {
      const seiten = context.pages();
      let blockiert = 0;
      for (const p of seiten) {
        blockiert += await p.evaluate(() => window.__cfaBlockedSubmits || 0).catch(() => 0);
      }
      e._details.blockierte_absendeversuche = blockiert + blockierteNavigationen.length;
    } catch (_) { /* Kontext bereits geschlossen */ }
    if (e._details.hinweise.length) {
      e.notiz = `${e.notiz} Hinweise: ${e._details.hinweise.join('; ')}`.trim();
    }
    await context.close().catch(() => {});
  }
}

class AbbruchFehler extends Error {
  constructor(status, nachricht) { super(nachricht); this.status = status; }
}

// --------------------------------------------------------------------------
// Bausteine
// --------------------------------------------------------------------------
async function seitenText(page) {
  return page.evaluate(() => document.body ? document.body.innerText : '').catch(() => '');
}

async function pruefeBotSchutz(page, hosts, httpStatus) {
  if (httpStatus === 403 || httpStatus === 429) {
    throw new AbbruchFehler('nicht_pruefbar', `Zugriff blockiert (HTTP ${httpStatus})`);
  }
  if ([...hosts].some((h) => CAPTCHA_HOSTS.test(h))) {
    throw new AbbruchFehler('nicht_pruefbar', 'Captcha-Dienst auf der Seite eingebunden');
  }
  const titel = await page.title().catch(() => '');
  const text = (await seitenText(page)).slice(0, 4000);
  for (const p of BOT_PROTECTION_PATTERNS) {
    if (p.re.test(titel) || p.re.test(text)) {
      throw new AbbruchFehler('nicht_pruefbar', `Bot-Schutz erkannt: ${p.grund}`);
    }
  }
}

// Cookie-Banner: das Akzeptieren ist ausdruecklich erlaubt, damit der Inhalt
// sichtbar wird. Es wird nur ein Button geklickt, der eindeutig so beschriftet ist.
async function akzeptiereCookieBanner(page, e) {
  const argumente = {
    stark: COOKIE_ACCEPT_STRONG.map((r) => r.source),
    schwach: COOKIE_ACCEPT_WEAK.map((r) => r.source),
    containerSelektor: CONSENT_CONTAINER_SELEKTOR,
    sicherQuelle: IST_KLICK_SICHER.toString(),
  };
  for (const frame of page.frames()) {
    const geklickt = await frame.evaluate(({ stark, schwach, containerSelektor, sicherQuelle }) => {
      const sicher = new Function('el', `return (${sicherQuelle})(el)`);
      const starkRe = stark.map((m) => new RegExp(m, 'i'));
      const schwachRe = schwach.map((m) => new RegExp(m, 'i'));
      const imConsentContainer = (el) => {
        if (el.closest(containerSelektor)) return true;
        const dialog = el.closest('[role="dialog"], dialog, [aria-modal="true"]');
        return !!dialog && /cookie|consent|datenschutz|privatsph(ae|ä)re/i.test(dialog.innerText || '');
      };
      const els = [...document.querySelectorAll('button, a[role="button"], [role="button"], a[href="#"]')];
      for (const el of els) {
        const text = (el.innerText || el.textContent || '').trim().replace(/\s+/g, ' ');
        if (!text || text.length > 40) continue;
        const passt = starkRe.some((r) => r.test(text))
          || (schwachRe.some((r) => r.test(text)) && imConsentContainer(el));
        if (!passt) continue;
        if (!sicher(el)) continue;
        const box = el.getBoundingClientRect();
        if (box.width === 0 || box.height === 0) continue;
        el.click();
        return text;
      }
      return null;
    }, argumente).catch(() => null);
    if (geklickt) {
      e._details.hinweise.push(`Cookie-Banner bestaetigt ("${geklickt}")`);
      await page.waitForTimeout(1200);
      return;
    }
  }
}

// Bis zum Seitenende scrollen, damit Footer und nachgeladene Inhalte erscheinen.
async function scrolleDurch(page) {
  await page.evaluate(async () => {
    const schritt = Math.round(window.innerHeight * 0.85);
    for (let y = 0; y < document.body.scrollHeight; y += schritt) {
      window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 150));
    }
    window.scrollTo(0, document.body.scrollHeight);
    await new Promise((r) => setTimeout(r, 400));
    window.scrollTo(0, 0);
  }).catch(() => {});
  await page.waitForTimeout(600);
}

function erkenneAnbieter(hosts) {
  const gefunden = new Set();
  for (const host of hosts) {
    for (const a of PAYMENT_HOSTS) if (a.re.test(host)) gefunden.add(a.name);
  }
  return [...gefunden].sort();
}

// Alle Elemente einsammeln, deren Beschriftung oder Ziel auf eine Kuendigung
// hindeutet - sortiert nach Spezifitaet des Treffers.
async function sammleKandidaten(page) {
  const rohdaten = await page.evaluate(() => {
    const els = [...document.querySelectorAll('a[href], button, [role="link"], [role="button"]')];
    return els.map((el, i) => {
      el.setAttribute('data-cfa-idx', String(i));
      const box = el.getBoundingClientRect();
      const stil = window.getComputedStyle(el);
      let region = 'sonstige';
      if (el.closest('footer, [class*="footer" i], [id*="footer" i], [role="contentinfo"]')) region = 'footer';
      else if (el.closest('header, [class*="header" i], [id*="header" i], [role="banner"], nav, [role="navigation"]')) region = 'header';
      return {
        idx: i,
        text: (el.innerText || el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 120),
        aria: el.getAttribute('aria-label') || '',
        title: el.getAttribute('title') || '',
        href: el.getAttribute('href') || '',
        target: el.getAttribute('target') || '',
        tag: el.tagName.toLowerCase(),
        region,
        sichtbar: !(box.width === 0 && box.height === 0)
          && stil.visibility !== 'hidden' && stil.display !== 'none',
      };
    });
  });

  const bewertet = [];
  for (const k of rohdaten) {
    const beschriftung = [k.text, k.aria, k.title].filter(Boolean).join(' ');
    let score = 0;
    for (const p of CANCEL_LINK_PATTERNS) {
      if (p.re.test(beschriftung)) { score = Math.max(score, p.score); }
    }
    if (k.href && CANCEL_HREF_PATTERNS.some((re) => re.test(k.href))) {
      score = Math.max(score, 65);
    }
    if (score === 0) continue;
    if (!k.sichtbar) score -= 15;
    if (k.region === 'footer') score += 10;
    bewertet.push({ ...k, score });
  }
  return bewertet.sort((a, b) => b.score - a.score);
}

// Dem Link folgen. Es wird ausschliesslich ein als sicher eingestuftes Element
// geklickt - nie ein Absende-Button.
async function folgeLink(page, context, treffer, besuche, e) {
  const href = treffer.href || '';
  if (/^mailto:/i.test(href)) {
    return { page: null, notiz: `Der gefundene Link ist eine E-Mail-Adresse (${href.slice(0, 80)}) und fuehrt nicht auf eine Webseite.` };
  }
  if (/^tel:/i.test(href)) {
    return { page: null, notiz: `Der gefundene Link ist eine Telefonnummer (${href.slice(0, 40)}) und fuehrt nicht auf eine Webseite.` };
  }

  const sicher = await page.evaluate(({ idx, sicherQuelle }) => {
    const el = document.querySelector(`[data-cfa-idx="${idx}"]`);
    if (!el) return false;
    return new Function('el', `return (${sicherQuelle})(el)`)(el);
  }, { idx: treffer.idx, sicherQuelle: IST_KLICK_SICHER.toString() });

  if (!sicher) {
    return {
      page: null,
      notiz: `Das Element mit der Beschriftung "${treffer.text}" ist ein Button innerhalb eines Formulars. Es wurde nicht angeklickt, weil ein Klick ein Absenden ausloesen koennte.`,
    };
  }

  // Absoluter Zielpfad fuer die robots.txt-Pruefung.
  if (href && !href.startsWith('#') && !href.startsWith('javascript:')) {
    const zielUrl = new URL(href, page.url()).toString();
    const robots = await ladeRobots(context.request, new URL(zielUrl).origin);
    const erlaubnis = istErlaubt(robots.gruppen, zielUrl, opt.ua);
    if (!erlaubnis.erlaubt) {
      return { page: null, notiz: `Die Zielseite ${zielUrl} ist per robots.txt gesperrt (${erlaubnis.regel}) und wurde nicht abgerufen.` };
    }
    if (/\.pdf($|\?)/i.test(zielUrl)) {
      return { page: null, notiz: `Der Link verweist auf ein PDF-Dokument (${zielUrl}) statt auf ein Online-Formular.` };
    }
  }

  const vorherigeUrl = page.url();
  // Ein Popup oeffnet sich synchron beim Klick. Nur bei target="_blank" lohnt
  // sich laengeres Warten; sonst kostet der Timeout pro Domain unnoetig Zeit.
  const popupFrist = /_blank/i.test(treffer.target || '') ? 8000 : 2000;
  const popupVersprechen = context.waitForEvent('page', { timeout: popupFrist }).catch(() => null);

  if (e._details.seitenaufrufe >= opt.maxSeiten) {
    return { page: null, notiz: `Obergrenze von ${opt.maxSeiten} Seitenaufrufen erreicht, bevor die Zielseite geladen werden konnte.` };
  }

  await page.evaluate((idx) => {
    const el = document.querySelector(`[data-cfa-idx="${idx}"]`);
    if (el) { el.scrollIntoView({ block: 'center' }); el.click(); }
  }, treffer.idx);

  const popup = await popupVersprechen;
  e._details.seitenaufrufe += 1;

  if (popup) {
    await popup.waitForLoadState('domcontentloaded', { timeout: opt.timeout }).catch(() => {});
    return { page: popup, klicks: 1 };
  }

  await page.waitForLoadState('domcontentloaded', { timeout: opt.timeout }).catch(() => {});
  await page.waitForTimeout(1500);

  if (page.url() === vorherigeUrl) {
    // Kein Seitenwechsel: der Klick hat vermutlich ein Overlay geoeffnet oder
    // nur einen Anker angesprungen. Die aktuelle Seite wird trotzdem ausgewertet.
    e._details.hinweise.push('Der Klick fuehrte zu keinem Seitenwechsel; ausgewertet wurde der Zustand der Startseite nach dem Klick (moeglicherweise ein Overlay).');
  }
  return { page, klicks: 1 };
}

// Zielseite beschreiben: Passwortfelder, Eingabefelder, Werbe-iframes, Text.
async function analysiereZielseite(page) {
  return page.evaluate(() => {
    const sichtbar = (el) => {
      const box = el.getBoundingClientRect();
      const stil = window.getComputedStyle(el);
      return stil.visibility !== 'hidden' && stil.display !== 'none'
        && (box.width > 0 || box.height > 0);
    };
    const beschriftung = (el) => {
      if (el.id) {
        const lab = document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
        if (lab && lab.innerText.trim()) return lab.innerText.trim();
      }
      const eltern = el.closest('label');
      if (eltern && eltern.innerText.trim()) return eltern.innerText.trim();
      return el.getAttribute('aria-label') || el.getAttribute('placeholder')
        || el.getAttribute('name') || el.getAttribute('id') || '';
    };

    const felder = [];
    let passwortfelder = 0;
    for (const el of document.querySelectorAll('input, select, textarea')) {
      const typ = (el.getAttribute('type') || el.tagName.toLowerCase()).toLowerCase();
      if (typ === 'hidden' || typ === 'submit' || typ === 'button' || typ === 'image' || typ === 'reset') continue;
      if (typ === 'password') passwortfelder++;
      if (!sichtbar(el)) continue;
      const name = beschriftung(el).replace(/\s+/g, ' ').slice(0, 80);
      felder.push({
        typ,
        bezeichnung: name,
        pflichtfeld: el.hasAttribute('required') || el.getAttribute('aria-required') === 'true',
      });
    }

    let werbeIframes = 0;
    for (const f of document.querySelectorAll('iframe')) {
      const src = f.getAttribute('src') || '';
      if (/doubleclick|googlesyndication|adservice|adnxs|criteo|taboola|outbrain/i.test(src)) werbeIframes++;
    }

    return {
      text: document.body ? document.body.innerText : '',
      passwortfelder,
      felder: felder.slice(0, 40),
      werbeIframes,
    };
  }).catch(() => ({ text: '', passwortfelder: 0, felder: [], werbeIframes: 0 }));
}

// --------------------------------------------------------------------------
// Screenshots
// --------------------------------------------------------------------------
async function screenshot(page, verzeichnisse, domain, name) {
  const datei = path.join(verzeichnisse.screenshots, `${dateiName(domain)}-${name}.png`);
  await page.screenshot({ path: datei, fullPage: true }).catch(async () => {
    await page.screenshot({ path: datei }).catch(() => {});
  });
  return path.relative(verzeichnisse.out, datei);
}

async function fundstellenScreenshot(page, verzeichnisse, domain, idx) {
  await page.evaluate((i) => {
    const el = document.querySelector(`[data-cfa-idx="${i}"]`);
    if (!el) return;
    el.scrollIntoView({ block: 'center' });
    el.setAttribute('data-cfa-mark', '1');
    el.style.outline = '3px solid #d32f2f';
    el.style.outlineOffset = '2px';
  }, idx);
  await page.waitForTimeout(400);
  const datei = path.join(verzeichnisse.screenshots, `${dateiName(domain)}-fundstelle.png`);
  await page.screenshot({ path: datei }).catch(() => {});
  await page.evaluate((i) => {
    const el = document.querySelector(`[data-cfa-idx="${i}"]`);
    if (el) { el.style.outline = ''; el.style.outlineOffset = ''; el.removeAttribute('data-cfa-mark'); }
  }, idx).catch(() => {});
  return path.relative(verzeichnisse.out, datei);
}

// --------------------------------------------------------------------------
// Ablauf
// --------------------------------------------------------------------------
async function main() {
  if (opt.hilfe) { console.log(HILFE); return; }
  const domains = ladeDomains();
  if (domains.length === 0) {
    console.error('Keine gueltige Domain angegeben.\n' + HILFE);
    process.exit(2);
  }

  const verzeichnisse = {
    out: path.resolve(opt.out),
    screenshots: path.resolve(opt.out, 'screenshots'),
  };
  fs.mkdirSync(verzeichnisse.screenshots, { recursive: true });
  const jsonlPfad = path.join(verzeichnisse.out, 'ergebnisse.jsonl');
  fs.writeFileSync(jsonlPfad, '');

  const browser = await chromium.launch({ headless: !opt.headed });
  const ergebnisse = [];

  for (let i = 0; i < domains.length; i++) {
    const ziel = domains[i];
    process.stderr.write(`[${i + 1}/${domains.length}] ${ziel.domain} … `);
    const start = Date.now();
    const ergebnis = await pruefeDomain(browser, ziel, verzeichnisse);
    ergebnisse.push(ergebnis);
    fs.appendFileSync(jsonlPfad, JSON.stringify(ergebnis) + '\n');
    process.stderr.write(`${ergebnis.ampel || ergebnis._details.status} (${Math.round((Date.now() - start) / 1000)}s)\n`);
    console.log(JSON.stringify(ergebnis));
    if (i < domains.length - 1) await schlaf(opt.delay);
  }

  await browser.close();
  const berichtPfad = path.join(verzeichnisse.out, 'bericht.md');
  fs.writeFileSync(berichtPfad, schreibeBericht(ergebnisse));
  process.stderr.write(`\nErgebnisse: ${jsonlPfad}\nBericht:    ${berichtPfad}\n`);
}

main().catch((e) => { console.error(e); process.exit(1); });
