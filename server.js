const express = require('express');
const sanitizeHtml = require('sanitize-html');
const { MongoClient } = require('mongodb');
const path = require('path');
const crypto = require('crypto');

const app = express();
app.set('trust proxy', 1);
const PASSWORD = process.env.ADMIN_PASSWORD;
const client = new MongoClient(process.env.MONGODB_URI);
let articles, subs;

const authed = (pw) => {
  if (!PASSWORD || typeof pw !== 'string') return false;
  const a = Buffer.from(pw), b = Buffer.from(PASSWORD);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
};
const staff = (req, res, next) =>
  authed(req.get('x-password')) ? next() : res.status(401).json({ error: 'Wrong password.' });

// anonymous device id (cookie) used to allow one pending submission per person
const deviceId = (req, res) => {
  const m = /(?:^|;\s*)tw_id=(\w+)/.exec(req.headers.cookie || '');
  if (m) return m[1];
  const id = crypto.randomBytes(12).toString('hex');
  res.setHeader('Set-Cookie', `tw_id=${id}; Max-Age=31536000; Path=/; HttpOnly; SameSite=Lax${req.secure ? '; Secure' : ''}`);
  return id;
};

const clean = (h) => sanitizeHtml(h, {
  allowedTags: ['h1', 'h2', 'h3', 'p', 'b', 'strong', 'i', 'em', 'u', 'ul', 'ol', 'li', 'a', 'img', 'br', 'blockquote', 'div'],
  allowedAttributes: { a: ['href'], img: ['src', 'alt'] },
  allowedSchemes: ['https', 'http'],
  transformTags: { a: sanitizeHtml.simpleTransform('a', { target: '_blank', rel: 'noopener' }) },
});

// turns a Google Doc link or typed HTML into a cleaned article object (or {error})
async function build({ link, html, title, author }) {
  let content, docTitle = 'Untitled';
  if (html) {
    if (!(title || '').trim()) return { error: 'Add a title for your article.' };
    content = clean(String(html).slice(0, 200000));
  } else {
    const m = /\/document\/d\/([\w-]+)/.exec(link || '');
    if (!m) return { error: 'That is not a Google Docs link.' };
    const r = await fetch(`https://docs.google.com/document/d/${m[1]}/export?format=html`);
    if (!r.ok || r.url.includes('accounts.google.com'))
      return { error: 'Could not read the doc. Set sharing to "Anyone with the link can view".' };
    const raw = await r.text();
    docTitle = (/<title>([^<]*)<\/title>/i.exec(raw) || [])[1] || 'Untitled';
    content = clean((/<body[^>]*>([\s\S]*)<\/body>/i.exec(raw) || [, raw])[1]);
  }
  const text = content.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  if (!text) return { error: 'The article is empty.' };
  return {
    id: crypto.randomBytes(5).toString('hex'),
    title: (title || docTitle).trim().slice(0, 140),
    author: (author || 'Staff').trim().slice(0, 60),
    date: new Date().toISOString(),
    excerpt: text.slice(0, 180),
    content,
  };
}

app.use(express.json({ limit: '1mb' }));
app.use(express.static(path.join(__dirname, 'public')));

// ---- public ----
app.get('/api/articles', async (req, res) =>
  res.json(await articles.find({}, { projection: { _id: 0, content: 0 } }).sort({ date: -1 }).toArray()));

app.get('/api/articles/:id', async (req, res) => {
  const a = await articles.findOne({ id: req.params.id }, { projection: { _id: 0 } });
  a ? res.json(a) : res.status(404).json({ error: 'Article not found.' });
});

app.post('/api/submissions', async (req, res) => {
  try {
    const dev = deviceId(req, res);
    if (await subs.findOne({ submitterId: dev }))
      return res.status(409).json({ error: 'You already have an article waiting for review. You can submit again once staff have reviewed it.' });
    if ((await subs.countDocuments()) >= 200)
      return res.status(429).json({ error: 'The review queue is full right now. Try again later.' });
    const { author } = req.body || {};
    if (!(author || '').trim()) return res.status(400).json({ error: 'Add your name.' });
    const a = await build(req.body || {});
    if (a.error) return res.status(400).json({ error: a.error });
    await subs.insertOne({ ...a, submitterId: dev });
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ error: 'Something went wrong submitting the article.' }); }
});

// ---- staff ----
app.post('/api/staff/check', staff, (req, res) => res.json({ ok: true }));

app.post('/api/articles', staff, async (req, res) => {
  try {
    const a = await build(req.body || {});
    if (a.error) return res.status(400).json({ error: a.error });
    await articles.insertOne({ ...a });
    res.json({ id: a.id });
  } catch (e) { res.status(500).json({ error: 'Something went wrong publishing the article.' }); }
});

app.delete('/api/articles/:id', staff, async (req, res) => {
  await articles.deleteOne({ id: req.params.id });
  res.json({ ok: true });
});

app.get('/api/staff/submissions', staff, async (req, res) =>
  res.json(await subs.find({}, { projection: { _id: 0, submitterId: 0 } }).sort({ date: 1 }).toArray()));

app.post('/api/staff/submissions/:id/approve', staff, async (req, res) => {
  const s = await subs.findOne({ id: req.params.id }, { projection: { _id: 0, submitterId: 0 } });
  if (!s) return res.status(404).json({ error: 'Submission not found.' });
  await articles.insertOne({ ...s, date: new Date().toISOString() });
  await subs.deleteOne({ id: req.params.id });
  res.json({ id: s.id });
});

app.delete('/api/staff/submissions/:id', staff, async (req, res) => {
  await subs.deleteOne({ id: req.params.id });
  res.json({ ok: true });
});

client.connect().then(() => {
  const db = client.db('tidalwaves');
  articles = db.collection('articles');
  subs = db.collection('submissions');
  app.listen(process.env.PORT || 3000, () => console.log('Tidal Waves running'));
}).catch((e) => { console.error('MongoDB connection failed:', e.message); process.exit(1); });
