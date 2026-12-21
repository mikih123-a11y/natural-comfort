import { store, json, normPhone, ip } from './_lib.mjs';
import catalog from '../../products/catalog.json' with { type: 'json' };

/**
 * שמירת הזמנה אצלנו.
 * שתי רשומות לכל הזמנה:
 *   1. הרשומה המלאה           orders/<number>
 *   2. שורה באינדקס החודשי     orders/_idx:YYYY-MM   ← לחיפוש מהיר
 *
 * האינדקס קיים כדי שחיפוש לא ידרוש קריאה של כל ההזמנות.
 * כשנעבור ל-Hostinger זה הופך לטבלה אחת ואינדקס במסד — אותו מודל בדיוק.
 *
 * ת.ז לא נאסף כאן. הוא נוסף באדמין ברגע הוצאת החשבונית.
 *
 * 21.12.2026 — אימות מחיר:
 * המחיר שמגיע מהדפדפן הוא הצהרה של הלקוח, לא אמת. לכל פריט נשמר גם
 * מחיר הבסיס מהקטלוג, ומסומן כל פער שלא מוסבר. האדמין רואה את שניהם.
 * ההזמנה לעולם לא נדחית בגלל זה: היא בקשה שמאושרת בשיחה.
 */

const MONTH = d => d.slice(0, 7);

const clean = (v, max = 200) =>
  v == null ? '' : String(v).replace(/[\u0000-\u001F\u007F]/g, '').slice(0, max);

/* ---------- אמת המחיר: מהקטלוג בלבד ---------- */

const MODELS = Array.isArray(catalog?.models)
  ? catalog.models
  : Object.values(catalog?.models || {});

const byId = new Map(MODELS.filter(m => m && m.id).map(m => [String(m.id), m]));

/**
 * בודק פריט אחד מול הקטלוג.
 * מחזיר את מה שהקטלוג אומר, ודגל אם מה שהלקוח שלח נמוך ממחיר הבסיס.
 * מחיר גבוה מהבסיס הוא תקין לגמרי: גובה, בנייה ותוספות מעלים אותו.
 */
function auditItem(it) {
  const id = clean(it?.modelId, 60);
  const m = id ? byId.get(id) : null;
  const claimed = typeof it?.price === 'number' && isFinite(it.price) ? it.price : null;

  if (!m) {
    return { catalog_price: null, price_status: null, price_flag: id ? 'דגם לא נמצא בקטלוג' : null };
  }

  const base = typeof m.price === 'number' ? m.price : null;
  const status = m.price_status || 'confirmed';

  let flag = null;
  if (status === 'quote') {
    if (claimed != null) flag = 'הדגם מסומן "לפי הצעת מחיר" אבל הגיע מחיר מהדפדפן';
  } else if (base != null && claimed != null && claimed < base) {
    flag = `המחיר שהתקבל (${claimed}) נמוך ממחיר הבסיס בקטלוג (${base})`;
  }

  return { catalog_price: base, price_status: status, price_flag: flag };
}

export default async (req) => {
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);

  const b = await req.json().catch(() => ({}));
  const {
    number, first, last, name, phone, email,
    city, street, apartment, floor, lift,
    contact_pref, measure, measure_note, notes,
    items, total, total_num, shipping_num, business_id,
  } = b;

  const firstN = clean(first, 40);
  const lastN  = clean(last, 40);
  const fullN  = clean(name, 80) || [firstN, lastN].filter(Boolean).join(' ');

  if (!number || !fullN || !phone) return json({ error: 'חסרים נתונים.' }, 400);

  const now = new Date().toISOString();

  /* אימות המחירים לא יפיל הזמנה לעולם */
  let priceFlags = [];
  const auditedItems = (Array.isArray(items) ? items.slice(0, 40) : []).map(it => {
    const row = {
      modelId:  clean(it.modelId, 60),
      name:     clean(it.name, 140),
      config:   Array.isArray(it.config) ? it.config.slice(0, 30).map(c => clean(c, 160)) : [],
      qty:      Math.max(1, Math.min(99, +it.qty || 1)),
      price:    typeof it.price === 'number' ? it.price : null,
      image:    clean(it.image, 400),
      url:      clean(it.url, 400),
    };
    try {
      const a = auditItem(it);
      row.catalog_price = a.catalog_price;
      row.price_status  = a.price_status;
      if (a.price_flag) {
        row.price_flag = a.price_flag;
        priceFlags.push(`${row.name || row.modelId}: ${a.price_flag}`);
      }
    } catch (e) {
      console.error('[order] price audit failed:', e?.message);
    }
    return row;
  });

  const order = {
    number: clean(number, 40),
    date: now,
    status: 'received',   // received · paid · production · ready · scheduled · shipped · cancelled
    customer: {
      first: firstN,
      last:  lastN,
      name:  fullN,
      phone: normPhone(phone),
      email: clean(email, 120),
      business_id: clean(business_id, 20) || null,   // ח.פ — עסקיים בלבד, מהטופס
      tax_id: null,                                   // ת.ז — נמלא באדמין בלבד
    },
    address: {
      city:      clean(city, 60),
      street:    clean(street, 120),
      apartment: clean(apartment, 20),
      floor:     clean(floor, 20),
      lift:      clean(lift, 40),
    },
    contact_pref: clean(contact_pref, 30),
    measure:      clean(measure, 60),
    measure_note: clean(measure_note, 600),
    notes:        clean(notes, 1200),
    admin_notes:  '',
    items: auditedItems,
    total:     clean(total, 60),
    total_num: typeof total_num === 'number' ? total_num : null,
    shipping_num: typeof shipping_num === 'number' ? shipping_num : null,   // משלוח והרכבה — נגבה בבית
    price_flags: priceFlags,          // ריק = כל המחירים תואמים את הקטלוג
    notes_log: [],
    cost_num:  null,   // עלות מהמפעל — מחושבת באדמין
    meta: { ip: ip(req), ua: clean(req.headers.get('user-agent'), 300) },
    log: [{ at: now, what: 'ההזמנה התקבלה מהאתר' }],
  };

  if (priceFlags.length) {
    order.log.push({ at: now, what: 'שימו לב: פער מחיר מול הקטלוג — לבדוק לפני אישור' });
  }

  const os = store('orders');

  try {
    await os.setJSON(order.number, order);
  } catch (e) {
    console.error('[order] SAVE FAILED:', e?.message);
    return json({ error: 'שמירת ההזמנה נכשלה.' }, 500);
  }

  /* שורה דקה באינדקס — רק מה שצריך לטבלה ולחיפוש */
  const key = `_idx:${MONTH(now)}`;
  try {
    const idx = (await os.get(key, { type: 'json' })) || [];
    idx.unshift({
      number:  order.number,
      date:    now,
      status:  order.status,
      name:    order.customer.name,
      first:   order.customer.first,
      last:    order.customer.last,
      phone:   order.customer.phone,
      email:   order.customer.email,
      tax_id:  null,
      business_id: order.customer.business_id,
      city:    order.address.city,
      street:  order.address.street,
      apartment: order.address.apartment,
      floor:   order.address.floor,
      total:   order.total,
      total_num: order.total_num,
      shipping_num: order.shipping_num,
      cost_num:  null,
      items:   order.items.length,
      products: order.items.map(i => i.modelId).filter(Boolean),
      price_flagged: priceFlags.length > 0,
    });
    await os.setJSON(key, idx.slice(0, 5000));
  } catch (e) {
    console.error('[order] index update failed:', e?.message);
    // ההזמנה נשמרה. אינדקס אפשר לבנות מחדש.
  }

  return json({ ok: true, number: order.number });
};

export const config = { path: '/api/order' };
