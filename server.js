const express = require('express');
const sanitizeHtml = require('sanitize-html');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const app = express();
const PASSWORD = process.env.ADMIN_PASSWORD;
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const FILE = path.join(DATA_DIR, 'articles.json');
fs.mkdirSync(DATA_DIR, { recursive: true });

const load = () => { try { return JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch { return []; } };
const save = (a) => fs.writeFileSync(FILE, JSON.stringify(a));
const authed = (pw) => {
  if (!PASSWORD || typeof pw !== 'string') return false;
  const a = Buffer.from(pw), b = Buffer.from(PASSWORD);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
};

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

app.get('/api/articles', (req, res) =>
  res.json(load().map(({ content, ...rest }) => rest).reverse()));

app.get('/api/articles/:id', (req, res) => {
  const a = load().find((x) => x.id === req.params.id);
  a ? res.json(a) : res.status(404).json({ error: 'Article not found.' });
});

app.post('/api/articles', async (req, res) => {
  const { link, title, author, password } = req.body || {};
  if (!authed(password)) return res.status(401).json({ error: 'Wrong password.' });
  const m = /\/document\/d\/([\w-]+)/.exec(link || '');
  if (!m) return res.status(400).json({ error: 'That is not a Google Docs link.' });
  try {
    const r = await fetch(`https://docs.google.com/document/d/${m[1]}/export?format=html`);
    if (!r.ok || r.url.includes('accounts.google.com'))
      return res.status(400).json({ error: 'Could not read the doc. Set sharing to "Anyone with the link can view".' });
    const raw = await r.text();
    const docTitle = (/<title>([^<]*)<\/title>/i.exec(raw) || [])[1] || 'Untitled';
    const body = (/<body[^>]*>([\s\S]*)<\/body>/i.exec(raw) || [, raw])[1];
    const content = sanitizeHtml(body, {
      allowedTags: ['h1', 'h2', 'h3', 'p', 'b', 'strong', 'i', 'em', 'u', 'ul', 'ol', 'li', 'a', 'img', 'br', 'blockquote'],
      allowedAttributes: { a: ['href'], img: ['src', 'alt'] },
      allowedSchemes: ['https'],
      transformTags: { a: sanitizeHtml.simpleTransform('a', { target: '_blank', rel: 'noopener' }) },
    });
    const text = content.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    const article = {
      id: crypto.randomBytes(5).toString('hex'),
      title: (title || docTitle).trim().slice(0, 140),
      author: (author || 'Staff').trim().slice(0, 60),
      date: new Date().toISOString(),
      excerpt: text.slice(0, 180),
      content,
    };
    const all = load(); all.push(article); save(all);
    res.json({ id: article.id });
  } catch (e) {
    res.status(500).json({ error: 'Something went wrong fetching the doc.' });
  }
});

app.delete('/api/articles/:id', (req, res) => {
  if (!authed(req.get('x-password'))) return res.status(401).json({ error: 'Wrong password.' });
  save(load().filter((x) => x.id !== req.params.id));
  res.json({ ok: true });
});

app.listen(process.env.PORT || 3000, () => console.log('Tidal Waves running'));
