#!/usr/bin/env node
/* ניהול מחירים מרכזי ל-Natural Comfort.
   tools/pricing.json הוא מקור האמת. products/catalog.json נגזר ממנו.

   שימוש:
     node tools/pricing.mjs report              דוח מצב, ללא שינוי
     node tools/pricing.mjs plan                מה ישתנה בקטלוג, ללא שינוי
     node tools/pricing.mjs apply --confirm      החלה בפועל על הקטלוג

   כלל הברזל: מחיר לא משתנה אוטומטית.
   price_mode=ktl_plus מוחל רק כש-match_status=approved
   וכששלוש האימותים (מידות, תכולה, אפשרויות) סומנו. */

import fs from 'node:fs';
const P = 'tools/pricing.json', C = 'products/catalog.json';
const read = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const nis = (n) => n == null ? '—' : '₪' + Number(n).toLocaleString('he-IL');

const pr = read(P), cat = read(C);
const markup = pr.rule.ktl_markup_ils;

/* המחיר שצריך להופיע באתר עבור פריט, ומצבו. */
function resolve(it) {
  if (it.price_mode === 'quote') return { price: null, status: 'quote', why: 'ללא מחיר מפורסם' };

  if (it.price_mode === 'ktl_plus') {
    const v = it.verified;
    const okAll = v.dims && v.contents && v.options;
    if (it.match_status !== 'approved')
      return { price: it.manual_price, status: it.price_is_from ? 'from' : null,
               why: 'ההתאמה טרם אושרה — נשאר המחיר הידני', blocked: true };
    if (!okAll) {
      const miss = [!v.dims && 'מידות', !v.contents && 'תכולה', !v.options && 'אפשרויות'].filter(Boolean);
      return { price: it.manual_price, status: it.price_is_from ? 'from' : null,
               why: `חסר אימות: ${miss.join(', ')} — נשאר המחיר הידני`, blocked: true };
    }
    if (typeof it.ktl.price !== 'number')
      return { price: it.manual_price, status: it.price_is_from ? 'from' : null,
               why: 'אין מחיר קניה טובה במיפוי', blocked: true };
    return { price: it.ktl.price + markup, status: null,
             why: `${nis(it.ktl.price)} בקניה טובה ועוד ${nis(markup)}` };
  }

  return { price: it.manual_price, status: it.price_is_from ? 'from' : null, why: 'מחיר ידני' };
}

const rows = Object.entries(pr.items).map(([sku, it]) => {
  const m = cat.models.find((x) => x.id === it.model_id);
  const r = resolve(it);
  return { sku, it, m, r,
    cur: m ? (m.price ?? null) : null, curStatus: m ? (m.price_status || null) : null,
    /* ?? null מנרמל חסר מול ריק. בלעדיו דגם ללא מחיר נראה כמשתנה בכל הרצה. */
    changes: m ? ((m.price ?? null) !== (r.price ?? null) || (m.price_status || null) !== r.status) : false };
});

const cmd = process.argv[2] || 'report';

if (cmd === 'report') {
  const by = (f) => rows.filter(f).length;
  console.log('מצב תמחור · ' + pr.version + ' · תוספת: ' + nis(markup) + '\n');
  console.log('  סך דגמים          ' + rows.length);
  console.log('  מחיר ידני         ' + by((r) => r.it.price_mode === 'manual'));
  console.log('  קניה טובה + תוספת ' + by((r) => r.it.price_mode === 'ktl_plus'));
  console.log('  לפי הצעת מחיר     ' + by((r) => r.it.price_mode === 'quote'));
  console.log('  מחיר פתיחה        ' + by((r) => r.it.price_is_from));
  console.log('\n  התאמות:  אושרו ' + by((r) => r.it.match_status === 'approved')
    + ' · ממתינות ' + by((r) => r.it.match_status === 'pending')
    + ' · ללא ' + by((r) => r.it.match_status === 'none'));
  const blocked = rows.filter((r) => r.r.blocked);
  if (blocked.length) {
    console.log('\n  חסומות להחלה (' + blocked.length + '):');
    for (const r of blocked) console.log('   · ' + r.sku + ' — ' + r.r.why);
  }
  const diff = rows.filter((r) => r.changes);
  console.log('\n  ' + (diff.length ? diff.length + ' דגמים ישתנו בהרצת apply' : 'הקטלוג מסונכרן. אין מה להחיל.'));
}

if (cmd === 'plan' || cmd === 'apply') {
  const diff = rows.filter((r) => r.changes);
  if (!diff.length) { console.log('אין שינויים להחלה.'); process.exit(0); }
  console.log((cmd === 'apply' ? 'מוחל' : 'תוכנית') + ' · ' + diff.length + ' דגמים\n');
  for (const r of diff) {
    const a = (r.curStatus === 'quote' ? 'לפי הצעת מחיר' : (r.curStatus === 'from' ? 'החל מ־' : '') + nis(r.cur));
    const b = (r.r.status === 'quote' ? 'לפי הצעת מחיר' : (r.r.status === 'from' ? 'החל מ־' : '') + nis(r.r.price));
    console.log('  ' + r.it.name);
    console.log('    ' + a + '  ←→  ' + b + '   (' + r.r.why + ')');
  }
  if (cmd === 'apply') {
    if (!process.argv.includes('--confirm')) {
      console.log('\nלא הוחל. להחלה בפועל הוסף --confirm');
      process.exit(1);
    }
    for (const r of diff) {
      if (r.r.price == null) delete r.m.price; else r.m.price = r.r.price;
      if (r.r.status) r.m.price_status = r.r.status; else delete r.m.price_status;
    }
    fs.writeFileSync(C, JSON.stringify(cat, null, 1) + '\n', 'utf8');
    console.log('\nהוחל על ' + C + '. בדוק את ה-diff לפני קומיט.');
  }
}
