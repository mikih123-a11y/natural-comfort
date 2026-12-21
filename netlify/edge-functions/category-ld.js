/* נתונים מובנים לדפי הקטגוריה.
   מוזרקים בצד השרת כדי שגם סורקים שאינם מריצים JavaScript יקראו אותם.
   הכל נבנה מ-/products/catalog.json בלבד: מה שאין בקטלוג לא מופיע כאן.
   אין כאן מחירים: רשימת פריטים מפנה לדפי המוצר, ושם מצב המחיר נשמר. */

const esc = (s) => String(s ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export default async (request, context) => {
  const url = new URL(request.url);
  const res = await context.next();
  if (!(res.headers.get('content-type') || '').includes('text/html')) return res;

  let cat;
  try {
    cat = await (await fetch(new URL('/products/catalog.json', url.origin))).json();
  } catch { return res; }

  const wantLine = url.searchParams.get('line');
  const all = cat.models || [];
  const models = wantLine ? all.filter((m) => m.line_id === wantLine) : all;
  if (!models.length) return res;

  const lineName = wantLine
    ? (models[0].line || ((cat.lines || {})[wantLine] || {}).name || '')
    : '';
  const pageName = lineName || 'כל הדגמים';
  const canonical = `${url.origin}/category.html` + (wantLine ? `?line=${encodeURIComponent(wantLine)}` : '');

  const crumbs = [{ name: 'דף הבית', item: `${url.origin}/` }];
  if (lineName) crumbs.push({ name: lineName, item: canonical });

  const ld = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'CollectionPage',
        name: `${pageName} · Natural Comfort`,
        url: canonical,
        inLanguage: 'he-IL',
        isPartOf: { '@id': `${url.origin}/#site` },
        mainEntity: {
          '@type': 'ItemList',
          numberOfItems: models.length,
          itemListOrder: 'https://schema.org/ItemListUnordered',
          itemListElement: models.slice(0, 100).map((m, i) => ({
            '@type': 'ListItem',
            position: i + 1,
            name: m.name,
            url: `${url.origin}/product.html?id=${encodeURIComponent(m.id)}`,
          })),
        },
      },
      ...(crumbs.length > 1 ? [{
        '@type': 'BreadcrumbList',
        itemListElement: crumbs.map((c, i) => ({
          '@type': 'ListItem', position: i + 1, name: c.name, item: c.item,
        })),
      }] : []),
    ],
  };

  const ldTag = `<script type="application/ld+json">${
    JSON.stringify(ld).replace(/</g, '\\u003c')
  }</script>`;
  const canonTag = `<link rel="canonical" href="${esc(canonical)}">`;

  let html = await res.text();
  if (lineName) {
    html = html.replace(/<title>[^<]*<\/title>/, `<title>${esc(pageName)} · Natural Comfort</title>`);
  }
  html = html.replace('</head>', `${canonTag}\n${ldTag}\n</head>`);

  const headers = new Headers(res.headers);
  headers.delete('content-length');
  headers.set('cache-control', 'public, max-age=300');
  return new Response(html, { status: res.status, headers });
};

export const config = { path: '/category.html' };
