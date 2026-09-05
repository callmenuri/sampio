// Technische Durchsetzung der harten Abbruchregeln.
//
// Der Audit ist rein beobachtend. Diese Schutzschicht sorgt dafuer, dass das
// auch dann gilt, wenn eine Seite unerwartet reagiert:
//   1. Kein Formular wird abgesendet - weder per Klick, per Enter, noch per
//      Script (form.submit()).
//   2. Keine zustandsaendernde Navigation: POST/PUT/PATCH/DELETE auf
//      Dokumentebene wird abgebrochen.
//   3. Es wird nie in ein Eingabefeld geschrieben.
//
// Punkt 1 und 2 greifen unabhaengig voneinander: selbst wenn ein Klick
// durchrutscht, kommt die Anfrage nicht heraus.

export const SUBMIT_BLOCKER = () => {
  const stop = (ereignis) => {
    ereignis.preventDefault();
    ereignis.stopImmediatePropagation();
    window.__cfaBlockedSubmits = (window.__cfaBlockedSubmits || 0) + 1;
    return false;
  };
  window.addEventListener('submit', stop, true);

  const noop = function () {
    window.__cfaBlockedSubmits = (window.__cfaBlockedSubmits || 0) + 1;
  };
  try {
    HTMLFormElement.prototype.submit = noop;
    if (HTMLFormElement.prototype.requestSubmit) {
      HTMLFormElement.prototype.requestSubmit = noop;
    }
  } catch (_) { /* Prototyp gesperrt - der Event-Listener greift weiterhin */ }

  // Enter in einem Eingabefeld loest in vielen Browsern einen Submit aus.
  window.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    const ziel = e.target;
    if (ziel && ziel.closest && ziel.closest('form')) stop(e);
  }, true);
};

const ZUSTANDSAENDERNDE_METHODEN = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

// Bricht Formular-Navigationen ab, laesst aber XHR/fetch der Seite durch,
// damit die Seite normal rendert und ihre Netzwerk-Requests sichtbar bleiben.
export async function installRouteGuard(context, protokoll) {
  await context.route('**/*', async (route) => {
    const anfrage = route.request();
    const methode = anfrage.method().toUpperCase();
    const typ = anfrage.resourceType();
    if (ZUSTANDSAENDERNDE_METHODEN.has(methode) && typ === 'document') {
      protokoll.push({ url: anfrage.url(), methode, grund: 'Formular-Navigation abgebrochen' });
      await route.abort('blockedbyclient');
      return;
    }
    await route.continue();
  });
}

// Ein Element darf nur angeklickt werden, wenn es sicher kein Absenden ausloest.
export const IST_KLICK_SICHER = (el) => {
  const tag = el.tagName.toLowerCase();
  const typ = (el.getAttribute('type') || '').toLowerCase();
  if (typ === 'submit' || typ === 'image' || typ === 'reset') return false;
  if (tag === 'input') return false;
  // Ein Link mit Ziel ist unbedenklich, auch innerhalb eines Formulars.
  if (tag === 'a' && el.getAttribute('href')) return true;
  // Alles andere darf nicht in einem Formular liegen.
  if (el.closest('form')) return false;
  return true;
};
