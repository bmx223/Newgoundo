/**
 * Génère les icônes de l'app GOUNDO (bouclier blanc + « G » teal) en PNG,
 * à partir d'un SVG, via puppeteer (déjà installé).
 *
 *   node scripts/generate-icons.js
 *
 * Produit :
 *   assets/icon.png            (1024, fond teal plein — icône iOS/Android)
 *   assets/adaptive-icon.png   (1024, fond transparent — avant-plan Android)
 *   assets/splash-icon.png     (1024, fond transparent — écran de démarrage)
 *   assets/favicon.png         (256, fond teal — web)
 */
const puppeteer = require('puppeteer');

const TEAL = '#0B6E5F';
const WHITE = '#FFFFFF';
const RED = '#E53935';

// Bouclier teal arrondi + « G » blanc + pastille rouge d'alerte, sur un canvas
// 1024 (contenu dans la zone de sécurité Android ~66 %). Le fond est blanc (un
// bouclier teal serait invisible sur fond teal).
function svg(size, withBg) {
  const bg = withBg ? `<rect width="1024" height="1024" fill="${WHITE}"/>` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 1024 1024">
    ${bg}
    <path d="M360 330 L664 330 Q704 330 704 370 L704 540 Q704 660 512 742 Q320 660 320 540 L320 370 Q320 330 360 330 Z"
          fill="${TEAL}" stroke="none"/>
    <text x="512" y="600" text-anchor="middle"
          font-family="Arial, Helvetica, sans-serif" font-size="240" font-weight="700"
          fill="${WHITE}">G</text>
    <circle cx="688" cy="356" r="62" fill="${WHITE}"/>
    <circle cx="688" cy="356" r="46" fill="${RED}"/>
  </svg>`;
}

async function render(page, { size, withBg, out }) {
  const html = `<!doctype html><html><head><style>html,body{margin:0;padding:0;background:transparent}</style></head><body>${svg(size, withBg)}</body></html>`;
  await page.setContent(html, { waitUntil: 'domcontentloaded' });
  const el = await page.$('svg');
  await el.screenshot({ path: out, omitBackground: !withBg });
  console.log('écrit:', out);
}

(async () => {
  const browser = await puppeteer.launch({
    headless: 'new',
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 1024, height: 1024, deviceScaleFactor: 1 });

  await render(page, { size: 1024, withBg: true, out: 'assets/icon.png' });
  await render(page, { size: 1024, withBg: false, out: 'assets/adaptive-icon.png' });
  await render(page, { size: 1024, withBg: false, out: 'assets/splash-icon.png' });
  await render(page, { size: 256, withBg: true, out: 'assets/favicon.png' });

  await browser.close();
  console.log('Terminé.');
})();
