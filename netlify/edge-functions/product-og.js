/* תצוגה מקדימה לשיתוף מוצר.
   וואטסאפ ופייסבוק לא מריצים JavaScript, ולכן המטא-תגיות מוזרקות כאן,
   בצד שמגיש את הדף, לפי ?id= ו-?finish= בכתובת.
   הקטלוג נקרא מ-/products/catalog.json. אין כאן מחירים או מידות מומצאים:
   מה שאין בקטלוג לא מוצג. */

const esc = (s) => String(s ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export default async (request, context) => {
  const url = new URL(request.url);
  const id = url.searchParams.get('id');
  const res = await context.next();
  if (!id) return res;
  if (!(res.headers.get('content-type') || '').includes('text/html')) return res;

  let cat;
  try {
    cat = await (await fetch(new URL('/products/catalog.json', url.origin))).json();
  } catch { return res; }

  const m = (cat.models || []).find((x) => x.id === id);
  if (!m) return res;

  const finishes = cat.finishes || [];
  const rends = m.renders || [];
  const wantF = url.searchParams.get('finish');
  const r = rends.find((x) => x.finish === wantF) || rends[0] || null;
  const fin = r ? finishes.find((f) => f.id === r.finish) : null;
  const line = m.line || ((cat.lines || {})[m.line_id] || {}).name || '';
  const seo = m.seo || {};

  // תמונת השיתוף 1200×630 מצוירת בפונקציה og.mjs. אם אין רינדור, נופלים לתמונת הרינדור.
  const abs = (p) => (p ? new URL(p, url.origin).href : '');
  const image = r
    ? `${url.origin}/og-product.png?id=${encodeURIComponent(m.id)}&finish=${encodeURIComponent(r.finish)}`
    : abs(r && r.image);
  const canonical = `${url.origin}/product.html?id=${encodeURIComponent(m.id)}`
    + (r ? `&finish=${encodeURIComponent(r.finish)}` : '');

  /* מצב המחיר קובע מה מותר לפרסם.
     quote  = המחיר בקטלוג הוא ממלא מקום ואסור לפרסמו בשום צורה.
     from   = מחיר פתיחה בלבד, מתפרסם כ-AggregateOffer עם lowPrice.
     אחרת   = מחיר מאושר, מתפרסם כ-Offer רגיל. */
  const priceOk = typeof m.price === 'number' && !m.price_status;
  const priceFrom = typeof m.price === 'number' && m.price_status === 'from';

  const title = seo.title || `${m.name} · Natural Comfort`;
  const bits = [];
  if (line) bits.push(line);
  if (fin && fin.name) bits.push(`גימור ${fin.name}`);
  if (m.dims && m.dims.w && m.dims.h && m.dims.d) bits.push(`${m.dims.w} × ${m.dims.h} × ${m.dims.d} ס״מ`);
  if (priceOk) bits.push(`₪${m.price.toLocaleString('he-IL')}`);
  else if (m.price_status === 'from' && typeof m.price === 'number') bits.push(`החל מ־₪${m.price.toLocaleString('he-IL')}`);
  bits.push('נבנה בהתאמה אישית למידות שלכם');
  const description = seo.description || bits.join(' · ');

  const tags = [
    `<meta property="og:type" content="product">`,
    `<meta property="og:site_name" content="Natural Comfort">`,
    `<meta property="og:locale" content="he_IL">`,
    `<meta property="og:title" content="${esc(title)}">`,
    `<meta property="og:description" content="${esc(description)}">`,
    `<meta property="og:url" content="${esc(canonical)}">`,
    image ? `<meta property="og:image" content="${esc(image)}">` : '',
    image ? `<meta property="og:image:alt" content="${esc(m.name)}">` : '',
    image ? `<meta property="og:image:width" content="1200">` : '',
    image ? `<meta property="og:image:height" content="630">` : '',
    image ? `<meta property="og:image:type" content="image/png">` : '',
    `<meta name="twitter:card" content="summary_large_image">`,
    `<meta name="twitter:title" content="${esc(title)}">`,
    `<meta name="twitter:description" content="${esc(description)}">`,
    image ? `<meta name="twitter:image" content="${esc(image)}">` : '',
    priceOk ? `<meta property="product:price:amount" content="${m.price}">` : '',
    priceOk ? `<meta property="product:price:currency" content="ILS">` : '',
    `<link rel="canonical" href="${esc(canonical)}">`,
  ].filter(Boolean).join('\n');

  /* נתונים מובנים. נבנים מהקטלוג בלבד: שדה שאין בקטלוג לא מופיע כאן.
     ההזרקה בצד השרת, כדי שגם סורקים שלא מריצים JavaScript יקראו אותם. */
  const qv = (v, unit) => ({ '@type': 'QuantitativeValue', value: v, unitCode: unit });
  const descParts = [];
  if (m.identity && m.identity._desc) descParts.push(m.identity._desc);
  else if (Array.isArray(m.features) && m.features.length) descParts.push(m.features.join(' · '));
  const prodDesc = descParts.join(' ') || description;

  const product = {
    '@type': 'Product',
    name: m.name,
    /* מזהה קבוע, זהה לזה שבמערכת ניהול המחירים. שדה מומלץ של Google. */
    sku: 'NC-' + String(m.id).toUpperCase().replace(/[^A-Z0-9]+/g, '-').replace(/^-|-$/g, ''),
    description: prodDesc,
    url: canonical,
    /* היצרן נלקח מהקטלוג. דגם ללא שדה brand הוא של Natural Comfort.
       דגם של מותג אחר מוצהר בשמו, כדי לא לייחס יצרן שגוי. */
    brand: m.brand_status === 'pending'
      ? undefined
      : { '@type': 'Brand', name: m.brand || 'Natural Comfort' },
    category: line || undefined,
    image: rends.length ? rends.map((x) => abs(x.image)).filter(Boolean).slice(0, 8) : undefined,
    material: fin && fin.name ? fin.name : undefined,
    width:  m.dims && m.dims.w ? qv(m.dims.w, 'CMT') : undefined,
    height: m.dims && m.dims.h ? qv(m.dims.h, 'CMT') : undefined,
    depth:  m.dims && m.dims.d ? qv(m.dims.d, 'CMT') : undefined,
  };

  const shipDays = typeof m.lead_time_days === 'number' ? m.lead_time_days : null;
  const offerBase = {
    priceCurrency: 'ILS',
    availability: 'https://schema.org/InStock',
    url: canonical,
    seller: { '@type': 'Organization', name: 'Natural Comfort' },
    ...(shipDays ? {
      deliveryLeadTime: qv(shipDays, 'DAY'),
    } : {}),
  };
  if (priceOk) {
    product.offers = { '@type': 'Offer', price: m.price, ...offerBase };
  } else if (priceFrom) {
    product.offers = { '@type': 'AggregateOffer', lowPrice: m.price, offerCount: 1, ...offerBase };
  }
  /* quote: ללא offers כלל. עדיף היעדר מחיר על מחיר שגוי. */

  const crumbs = [{ name: 'דף הבית', item: `${url.origin}/` }];
  if (line) crumbs.push({ name: line, item: `${url.origin}/category.html?line=${encodeURIComponent(m.line_id || '')}` });
  crumbs.push({ name: m.name, item: canonical });

  const ld = {
    '@context': 'https://schema.org',
    '@graph': [
      product,
      {
        '@type': 'BreadcrumbList',
        itemListElement: crumbs.map((c, i) => ({
          '@type': 'ListItem', position: i + 1, name: c.name, item: c.item,
        })),
      },
    ],
  };
  const ldTag = `<script type="application/ld+json">${
    JSON.stringify(ld).replace(/</g, '\\u003c')
  }</script>`;

  let html = await res.text();
  html = html
    .replace(/<title>[^<]*<\/title>/, `<title>${esc(title)}</title>`)
    .replace(/<meta name="description" content="[^"]*">/, `<meta name="description" content="${esc(description)}">`)
    .replace('</head>', `${tags}\n${ldTag}\n</head>`);

  const headers = new Headers(res.headers);
  headers.delete('content-length');
  headers.set('cache-control', 'public, max-age=300');
  return new Response(html, { status: res.status, headers });
};

export const config = { path: '/product.html' };
