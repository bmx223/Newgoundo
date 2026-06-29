/**
 * Récupère et analyse les actualités du site du Ministère (securite.gouv.ml)
 * pour les afficher NATIVEMENT dans GOUNDO (cartes), au lieu d'intégrer le site.
 *
 * Le site est un CMS sans API : on lit le HTML de la page liste et on extrait
 * chaque article (titre, lien, date, image, extrait) via des motifs stables
 * (`<div class="post clearfix">`, `featured_image`, `meta_date`…).
 * Tolérant : si la structure change, on renvoie une liste vide (l'UI gère le repli).
 */
export interface OfficialArticle {
  id: string;
  title: string;
  url: string;
  date: string;
  image: string | null;
  excerpt: string;
}

export const OFFICIAL_NEWS_URL = 'https://securite.gouv.ml/actualites';

const NAMED: Record<string, string> = {
  eacute: 'é', egrave: 'è', ecirc: 'ê', euml: 'ë',
  agrave: 'à', acirc: 'â', auml: 'ä', aelig: 'æ',
  ugrave: 'ù', ucirc: 'û', uuml: 'ü',
  icirc: 'î', iuml: 'ï', ocirc: 'ô', ouml: 'ö',
  ccedil: 'ç', oelig: 'œ', ntilde: 'ñ',
  rsquo: '’', lsquo: '‘', laquo: '«', raquo: '»',
  ndash: '–', mdash: '—', hellip: '…', quot: '"', nbsp: ' ',
};

function decodeEntities(s: string): string {
  return s
    .replace(/&#0?39;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&([a-z]+);/gi, (m, name: string) => NAMED[name.toLowerCase()] ?? m)
    .replace(/&amp;/g, '&');
}

function clean(s: string): string {
  return decodeEntities(s.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
}

export async function fetchOfficialNews(): Promise<OfficialArticle[]> {
  const res = await fetch(OFFICIAL_NEWS_URL);
  const html = await res.text();

  // On se limite au contenu principal (avant la barre latérale).
  const main = html.split('id="sidebar-primary"')[0] ?? html;
  const blocks = main.split(/<div class="post clearfix/).slice(1);

  const articles: OfficialArticle[] = [];
  for (const b of blocks) {
    const h2 = /<h2 class="title">\s*<a\s+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/.exec(b);
    if (!h2) continue;
    const url = h2[1];
    const title = clean(h2[2]);
    if (!title) continue;

    const date = (/<span class="meta_date">([^<]+)<\/span>/.exec(b)?.[1] ?? '').trim();

    const imgM = /<img[^>]*\bsrc="([^"]+)"[^>]*featured_image/.exec(b);
    let image: string | null = imgM ? imgM[1] : null;
    // Certaines images sont cassées (URL sans nom de fichier) : on les ignore.
    if (image && !/\.(jpe?g|png|gif)$/i.test(image)) image = null;

    const exM = /<div class="entry clearfix">[\s\S]*?<p>([\s\S]*?)<\/p>/.exec(b);
    const excerpt = exM ? clean(exM[1]) : '';

    articles.push({ id: url, title, url, date, image, excerpt });
  }
  return articles;
}
