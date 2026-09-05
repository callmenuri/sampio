// Erkennungsmuster fuer die Kuendigungsstrecken-Beobachtung.
// Alle Muster sind rein deskriptiv: sie beschreiben, was auf der Seite steht,
// nicht, wie es zu bewerten ist.

// Kandidaten fuer einen Kuendigungslink. Hoeherer score = spezifischer.
export const CANCEL_LINK_PATTERNS = [
  { re: /vertr(ae|ä)ge\s+hier\s+k(ue|ü)ndigen/i, score: 100 },
  { re: /vertrag\s+hier\s+k(ue|ü)ndigen/i, score: 95 },
  { re: /k(ue|ü)ndigungsbutton/i, score: 90 },
  { re: /(vertrag|vertr(ae|ä)ge|abo|abonnement|mitgliedschaft|tarif|mitglieds?vertrag)\s*(jetzt\s*)?(online\s*)?k(ue|ü)ndigen/i, score: 85 },
  { re: /(abo|abonnement|mitgliedschaft|vertrag|buchung)\s+(beenden|stornieren|aufl(oe|ö)sen|widerrufen)/i, score: 80 },
  { re: /^\s*k(ue|ü)ndigen\s*$/i, score: 75 },
  { re: /k(ue|ü)ndigungsformular/i, score: 75 },
  { re: /cancel\s+(your\s+)?(subscription|membership|plan|contract)/i, score: 70 },
  { re: /k(ue|ü)ndigung/i, score: 55 },
  { re: /^\s*cancel\s*$/i, score: 45 },
];

// Treffer, die typischerweise etwas anderes meinen als den Vertrag.
export const CANCEL_LINK_NOISE = [
  { re: /newsletter/i, note: 'Bezug auf Newsletter, nicht zwingend auf einen Vertrag' },
  { re: /abmelden|unsubscribe/i, note: 'Formulierung kann sich auf E-Mail-Abmeldung beziehen' },
  { re: /widerrufsbelehrung|widerrufsrecht/i, note: 'Verweis auf Belehrungstext, nicht auf ein Formular' },
  { re: /agb|datenschutz|impressum/i, note: 'Treffer innerhalb eines Rechtstexte-Links' },
];

// Hrefs, die auf eine Kuendigungsseite zeigen, auch wenn der Linktext nichts hergibt.
export const CANCEL_HREF_PATTERNS = [
  /k(ue|ü)ndig/i,
  /kuendigung/i,
  /vertrag-?beenden/i,
  /abo-?(beenden|kuendigen)/i,
  /cancel-?(subscription|membership|contract|plan)/i,
];

// Hinweise auf ein wiederkehrendes Entgelt an Verbraucher.
export const B2C_SUBSCRIPTION_PATTERNS = [
  /\babo\b/i,
  /abonnement/i,
  /mitgliedschaft/i,
  /monatsbeitrag/i,
  /jahresbeitrag/i,
  /(pro|je)\s*monat/i,
  /monatlich(e[rns]?)?\s*(k(ue|ü)ndbar|zahlbar|abrechnung|preis|beitrag|geb(ue|ü)hr)?/i,
  /\d+[.,]?\d*\s*(€|eur|chf)\s*\/\s*(monat|mo\.?|month|jahr)/i,
  /(€|eur)\s*\d+[.,]?\d*\s*(pro|je|\/)\s*(monat|jahr)/i,
  /mindestlaufzeit/i,
  /vertragslaufzeit/i,
  /(subscription|recurring\s+billing)/i,
  /per\s+month|\/mo\b|monthly\s+plan/i,
  /jederzeit\s+k(ue|ü)ndbar/i,
];

// Hinweise darauf, dass sich das Angebot an Unternehmen richtet.
export const B2B_PATTERNS = [
  /nur\s+f(ue|ü)r\s+(unternehmen|gesch(ae|ä)ftskunden|firmen)/i,
  /alle\s+preise\s+(zzgl\.?|zuz(ue|ü)glich)\s+(der\s+gesetzlichen\s+)?(mwst|umsatzsteuer)/i,
  /gesch(ae|ä)ftskunden/i,
  /\bb2b\b/i,
  /angebot\s+anfordern|sales\s+kontaktieren|contact\s+sales/i,
];

// Zahlungs- und Abo-Anbieter, erkannt an geladenen Hosts.
export const PAYMENT_HOSTS = [
  { name: 'stripe', re: /(^|\.)(js|checkout|api|m|b|r)\.stripe\.(com|network)$|(^|\.)stripe\.com$/i },
  { name: 'paddle', re: /(^|\.)paddle\.com$|(^|\.)paddlejs\.com$/i },
  { name: 'lemonsqueezy', re: /(^|\.)lemonsqueezy\.com$/i },
  { name: 'mollie', re: /(^|\.)mollie\.com$/i },
  { name: 'paypal', re: /(^|\.)paypal\.com$|(^|\.)paypalobjects\.com$/i },
  { name: 'klarna', re: /(^|\.)klarna(cdn)?\.(com|net)$/i },
  { name: 'adyen', re: /(^|\.)adyen\.com$/i },
  { name: 'braintree', re: /(^|\.)braintree(gateway|payments)\.com$/i },
  { name: 'chargebee', re: /(^|\.)chargebee\.com$/i },
  { name: 'recurly', re: /(^|\.)recurly\.com$/i },
  { name: 'shopify', re: /(^|\.)shopify\.com$|(^|\.)shopifycdn\.com$/i },
  { name: 'digistore24', re: /(^|\.)digistore24\.com$/i },
  { name: 'billwerk', re: /(^|\.)billwerk\.(com|plus)$/i },
];

// Inhalte auf der Zielseite, die ueber Formular und Bestaetigung hinausgehen.
export const EXTRA_CONTENT_PATTERNS = [
  { kategorie: 'halteangebot', re: /(bleib(en)?\s+sie|bleib\s+dabei|wir\s+w(ue|ü)rden\s+dich?\s+ungern|schade,?\s+dass|bevor\s+(sie|du)\s+geh(en|st)|willst\s+du\s+wirklich|m(oe|ö)chten\s+sie\s+wirklich)/i },
  { kategorie: 'rabatt', re: /(rabatt|gutschein|\d+\s*%\s*(sparen|g(ue|ü)nstiger|nachlass)|sonderpreis|sonderangebot|kostenlos(er)?\s+monat|gratis\s*monat)/i },
  { kategorie: 'pausieren', re: /(pausieren|pause\s+einlegen|ruhend\s+stellen|abo\s+ruhen|unterbrechen|aussetzen|vertrag\s+einfrieren|freeze)/i },
  { kategorie: 'rueckfrage', re: /(warum\s+(m(oe|ö)chten|willst|wollen|kündigst)|grund\s+(f(ue|ü)r|der)\s+(die\s+)?k(ue|ü)ndigung|k(ue|ü)ndigungsgrund|was\s+k(oe|ö)nnen\s+wir\s+besser|feedback|umfrage|bitte\s+w(ae|ä)hlen\s+sie\s+einen\s+grund)/i },
  { kategorie: 'tarifwechsel', re: /(tarif\s+wechseln|kleineren\s+tarif|plan\s+(wechseln|downgraden)|downgrade|g(ue|ü)nstigeren\s+plan)/i },
  { kategorie: 'werbung', re: /(jetzt\s+entdecken|unsere\s+empfehlung|das\s+k(oe|ö)nnte\s+(sie|dich)\s+auch|weitere\s+angebote)/i },
];

// Hosts, die auf eingebundene Werbung hindeuten.
export const AD_HOSTS = /doubleclick\.net|googlesyndication\.com|adservice\.google|adnxs\.com|criteo\.|taboola\.|outbrain\./i;

// Hinweise auf Bot-Schutz oder Captcha.
export const BOT_PROTECTION_PATTERNS = [
  { re: /just\s+a\s+moment/i, grund: 'Cloudflare-Interstitial' },
  { re: /attention\s+required|checking\s+your\s+browser/i, grund: 'Cloudflare-Bot-Schutz' },
  { re: /(bitte\s+best(ae|ä)tigen\s+sie,?\s+dass\s+sie\s+ein\s+mensch|verify\s+you\s+are\s+human|are\s+you\s+a\s+robot)/i, grund: 'Human-Verification' },
  { re: /zugriff\s+(verweigert|nicht\s+m(oe|ö)glich)|access\s+denied|forbidden/i, grund: 'Zugriff blockiert' },
  { re: /ihre\s+anfrage\s+wurde\s+blockiert|request\s+blocked/i, grund: 'Anfrage blockiert' },
];

export const CAPTCHA_HOSTS = /recaptcha\.net|google\.com\/recaptcha|hcaptcha\.com|challenges\.cloudflare\.com|captcha-delivery\.com|arkoselabs\.com/i;

// Cookie-Banner. Zweistufig, damit nie versehentlich ein anderer Dialog
// bestaetigt wird:
//   STRONG - eindeutig ein Consent-Button, darf ueberall geklickt werden.
//   WEAK   - mehrdeutig ("OK", "Verstanden"), nur innerhalb eines
//            erkennbaren Consent-Containers.
export const COOKIE_ACCEPT_STRONG = [
  /^\s*alle[sn]?\s+(cookies\s+)?(akzeptieren|zulassen|annehmen|erlauben)\s*$/i,
  /^\s*(cookies\s+)?alle\s+akzeptieren\s*$/i,
  /^\s*accept\s+all(\s+cookies)?\s*$/i,
  /^\s*allow\s+all(\s+cookies)?\s*$/i,
];

export const COOKIE_ACCEPT_WEAK = [
  /^\s*akzeptieren\s*$/i,
  /^\s*(ich\s+)?stimme\s+(dem\s+|allem\s+)?zu\s*$/i,
  /^\s*einverstanden\s*$/i,
  /^\s*zustimmen\s*$/i,
  /^\s*verstanden\s*$/i,
  /^\s*i\s+agree\s*$/i,
  /^\s*ok(ay)?\s*$/i,
];

// Container, in dem ein mehrdeutiger Button als Consent-Button gilt.
export const CONSENT_CONTAINER_SELEKTOR = [
  '[id*="cookie" i]', '[class*="cookie" i]',
  '[id*="consent" i]', '[class*="consent" i]',
  '[id*="gdpr" i]', '[class*="gdpr" i]',
  '[id*="cmp" i]', '[class*="cmp" i]',
  '[id*="usercentrics" i]', '[id*="onetrust" i]', '[class*="ot-sdk" i]',
  '[class*="privacy" i]', '[id*="datenschutz" i]', '[class*="datenschutz" i]',
].join(', ');

// Merkmale eines Kunden-/Accountbereichs im URL-Pfad.
export const ACCOUNT_URL_PATTERNS = [
  /\/(login|signin|sign-in|anmelden|einloggen|auth)\b/i,
  /\/(account|konto|mein-konto|meinkonto|kundenkonto|kundenbereich|kundencenter|mein-?bereich)\b/i,
  /\/(dashboard|portal|profil|profile|self-?service|servicecenter)\b/i,
];

// Textliche Aufforderung, sich anzumelden.
// Bewusst eng gefasst: ein blosser Navigationslink "Anmelden" im Kopfbereich
// ist keine Aufforderung, sich fuer die Kuendigung einzuloggen.
export const LOGIN_PROMPT_PATTERNS = [
  /bitte\s+(melden\s+sie\s+sich\s+an|logge?\s+dich\s+ein)/i,
  /(melden\s+sie\s+sich\s+(bitte\s+)?an|melde\s+dich\s+(bitte\s+)?an)/i,
  /(login|anmeldung|einloggen)\s+(ist\s+)?(erforderlich|n(oe|ö)tig|notwendig)/i,
  /mit\s+(ihrem|deinem)\s+(kunden)?konto\s+(anmelden|einloggen)/i,
  /zugangsdaten/i,
  /passwort\s+vergessen/i,
  /sign\s+in\s+to\s+(your\s+)?account/i,
  /(um|zum)\s+[^.]{0,60}k(ue|ü)ndig[^.]{0,20},?\s*(bitte\s+)?(melden|logge|log\s+dich)/i,
];

export function matchAll(patterns, text, limit = 3) {
  const treffer = [];
  for (const p of patterns) {
    const re = p.re || p;
    const m = text.match(re);
    if (m) {
      treffer.push({
        kategorie: p.kategorie || null,
        note: p.note || null,
        grund: p.grund || null,
        beleg: snippet(text, m.index, m[0].length),
      });
      if (treffer.length >= limit && limit > 0) break;
    }
  }
  return treffer;
}

export function snippet(text, index, len, pad = 45) {
  const start = Math.max(0, index - pad);
  const end = Math.min(text.length, index + len + pad);
  return (start > 0 ? '…' : '') + text.slice(start, end).replace(/\s+/g, ' ').trim() + (end < text.length ? '…' : '');
}
