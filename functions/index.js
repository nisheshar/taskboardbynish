const functions = require('firebase-functions');
const admin = require('firebase-admin');
const crypto = require('crypto');

if (!admin.apps.length) {
  admin.initializeApp();
}
const db = admin.firestore();

// The single account that owns this board. Kept for reference / parity with
// index.html (OWNER_EMAIL) and firestore.rules (isOwner).
const OWNER_EMAIL = 'REPLACE_ME_OWNER_EMAIL';

const CATEGORIES = ['new', 'in_progress', 'urgent', 'backlog', 'done'];

/**
 * Read-only tasks API for a bot.
 *
 * Returns the current task board as JSON. It NEVER writes — purely read-only.
 *
 * Auth: a single API key. Set it once with:
 *     firebase functions:secrets:set TASKS_API_KEY
 * The caller passes it as either:
 *     Authorization: Bearer <key>
 *   or  x-api-key: <key>
 *   or  ?key=<key>   (query string, convenient for quick bots)
 *
 * Example:
 *     curl -H "x-api-key: $KEY" https://us-central1-<project>.cloudfunctions.net/tasksApi
 *     curl -H "x-api-key: $KEY" "https://.../tasksApi?category=urgent"
 */
exports.tasksApi = functions
  .runWith({ secrets: ['TASKS_API_KEY'] })
  .region('us-central1')
  .https.onRequest(async (req, res) => {
    // CORS (read-only GET only).
    res.set('Access-Control-Allow-Origin', '*');
    res.set('Access-Control-Allow-Methods', 'GET, OPTIONS');
    res.set('Access-Control-Allow-Headers', 'Authorization, x-api-key, Content-Type');
    res.set('Cache-Control', 'no-store');

    if (req.method === 'OPTIONS') { res.status(204).send(''); return; }
    if (req.method !== 'GET') {
      res.status(405).json({ error: 'method_not_allowed', message: 'Only GET is supported.' });
      return;
    }

    const expected = String(process.env.TASKS_API_KEY || '');
    if (!expected) {
      res.status(500).json({ error: 'not_configured', message: 'TASKS_API_KEY secret is not set.' });
      return;
    }
    const provided = extractKey(req);
    if (!provided || !safeEqual(provided, expected)) {
      res.status(401).json({ error: 'unauthorized', message: 'Missing or invalid API key.' });
      return;
    }

    try {
      const snap = await db.collection('tasks').orderBy('order', 'desc').get();
      let items = snap.docs.map(d => {
        const v = d.data() || {};
        return {
          id: d.id,
          title: v.title || '',
          notes: v.notes || '',
          category: CATEGORIES.includes(v.category) ? v.category : 'new',
          createdAt: tsToIso(v.createdAt),
          updatedAt: tsToIso(v.updatedAt),
        };
      });

      // Optional ?category= filter.
      const cat = String(req.query.category || '').trim().toLowerCase();
      if (cat) {
        if (!CATEGORIES.includes(cat)) {
          res.status(400).json({ error: 'bad_category', message: 'Unknown category: ' + cat, valid: CATEGORIES });
          return;
        }
        items = items.filter(t => t.category === cat);
      }

      const byCategory = {};
      for (const c of CATEGORIES) byCategory[c] = [];
      for (const t of items) byCategory[t.category].push(t);

      const counts = {};
      for (const c of CATEGORIES) counts[c] = byCategory[c].length;

      res.status(200).json({
        generatedAt: new Date().toISOString(),
        count: items.length,
        counts,
        categories: CATEGORIES,
        tasks: items,
        byCategory,
      });
    } catch (err) {
      console.error('tasksApi error', err);
      res.status(500).json({ error: 'internal', message: 'Failed to read tasks.' });
    }
  });

function extractKey(req) {
  const auth = req.get('authorization') || '';
  const m = auth.match(/^Bearer\s+(.+)$/i);
  if (m) return m[1].trim();
  const header = req.get('x-api-key');
  if (header) return String(header).trim();
  if (req.query && req.query.key) return String(req.query.key).trim();
  return '';
}

// Constant-time comparison to avoid leaking the key via timing.
function safeEqual(a, b) {
  const ba = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

function tsToIso(ts) {
  try {
    if (ts && typeof ts.toDate === 'function') return ts.toDate().toISOString();
  } catch (e) {}
  return null;
}
