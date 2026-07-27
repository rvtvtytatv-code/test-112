'use strict';

const express = require('express');
const dotenv = require('dotenv');
const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');

dotenv.config();

const app = express();
const ROOT = __dirname;
const DATA_DIR = path.join(ROOT, 'data');
const PORT = Number(process.env.PORT || 3000);
const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const CHAT_ID = process.env.TELEGRAM_CHAT_ID;
const SITE_NAME = process.env.SITE_NAME || 'PF-02 AI VIDEO STUDIO';

app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(express.json({ limit: '24kb', strict: true }));
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; style-src 'self'; script-src 'self'; img-src 'self' data:; media-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'"
  );
  next();
});

const rateBuckets = new Map();
function leadRateLimit(req, res, next) {
  const now = Date.now();
  const windowMs = 10 * 60 * 1000;
  const maxRequests = 5;
  const key = String(req.headers['cf-connecting-ip'] || req.ip || 'unknown');
  const recent = (rateBuckets.get(key) || []).filter((time) => now - time < windowMs);

  if (recent.length >= maxRequests) {
    return res.status(429).json({ error: 'Слишком много заявок. Попробуйте через несколько минут.' });
  }

  recent.push(now);
  rateBuckets.set(key, recent);
  next();
}

setInterval(() => {
  const threshold = Date.now() - 10 * 60 * 1000;
  for (const [key, times] of rateBuckets.entries()) {
    const fresh = times.filter((time) => time > threshold);
    if (fresh.length) rateBuckets.set(key, fresh);
    else rateBuckets.delete(key);
  }
}, 10 * 60 * 1000).unref();

function clean(value, maxLength) {
  return String(value ?? '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

function escapeHtml(value) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

async function saveLead(lead) {
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.appendFile(path.join(DATA_DIR, 'leads.jsonl'), `${JSON.stringify(lead)}\n`, 'utf8');
}

async function sendToTelegram(lead) {
  if (!BOT_TOKEN || !CHAT_ID) {
    throw new Error('На сервере не заполнены TELEGRAM_BOT_TOKEN и TELEGRAM_CHAT_ID.');
  }

  const message = [
    `🚀 <b>Новая заявка — ${escapeHtml(SITE_NAME)}</b>`,
    '',
    `<b>Имя:</b> ${escapeHtml(lead.name)}`,
    `<b>Контакт:</b> ${escapeHtml(lead.contact)}`,
    `<b>Компания:</b> ${escapeHtml(lead.company || 'Не указана')}`,
    `<b>Тип задачи:</b> ${escapeHtml(lead.projectType || 'Не указан')}`,
    '',
    `<b>Задача:</b>\n${escapeHtml(lead.message)}`,
    '',
    `<b>Страница:</b> ${escapeHtml(lead.page || 'Не определена')}`,
    `<b>ID:</b> <code>${lead.id}</code>`,
    `<b>Время:</b> ${escapeHtml(lead.createdAt)}`
  ].join('\n');

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10_000);

  try {
    const response = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: CHAT_ID,
        text: message,
        parse_mode: 'HTML',
        disable_web_page_preview: true
      }),
      signal: controller.signal
    });

    const payload = await response.json().catch(() => ({}));
    if (!response.ok || payload.ok === false) {
      throw new Error(payload.description || `Telegram API: HTTP ${response.status}`);
    }
  } finally {
    clearTimeout(timeout);
  }
}

app.get('/api/health', (req, res) => {
  res.json({ ok: true, botConfigured: Boolean(BOT_TOKEN && CHAT_ID) });
});

app.post('/api/lead', leadRateLimit, async (req, res) => {
  try {
    if (clean(req.body?.website, 200)) {
      return res.json({ ok: true });
    }

    const name = clean(req.body?.name, 80);
    const contact = clean(req.body?.contact, 120);
    const company = clean(req.body?.company, 120);
    const projectType = clean(req.body?.projectType, 120);
    const message = clean(req.body?.message, 2000);
    const page = clean(req.body?.page, 500);

    if (name.length < 2) return res.status(400).json({ error: 'Укажите имя.' });
    if (contact.length < 4) return res.status(400).json({ error: 'Укажите Telegram или телефон.' });
    if (message.length < 10) return res.status(400).json({ error: 'Опишите задачу подробнее.' });

    const lead = {
      id: crypto.randomUUID(),
      name,
      contact,
      company,
      projectType,
      message,
      page,
      ip: clean(req.headers['cf-connecting-ip'] || req.ip, 80),
      userAgent: clean(req.headers['user-agent'], 300),
      createdAt: new Date().toISOString()
    };

    await saveLead(lead);
    await sendToTelegram(lead);
    res.status(201).json({ ok: true, id: lead.id });
  } catch (error) {
    console.error('[lead error]', error);
    res.status(502).json({ error: 'Заявка сохранена, но не отправилась в Telegram. Проверьте настройки бота.' });
  }
});

const staticFiles = new Map([
  ['/styles.css', 'styles.css'],
  ['/script.js', 'script.js'],
  ['/favicon.svg', 'favicon.svg']
]);

app.get('/', (req, res) => res.sendFile(path.join(ROOT, 'index.html')));
app.get(['/index.html'], (req, res) => res.sendFile(path.join(ROOT, 'index.html')));

app.get(/^\/(hero|case-[0-9]{2})\.(mp4|webm)$/, (req, res) => {
  const filename = `${req.params[0]}.${req.params[1]}`;
  res.sendFile(path.join(ROOT, filename), (error) => {
    if (error && !res.headersSent) res.sendStatus(error.statusCode || 404);
  });
});

for (const [route, filename] of staticFiles) {
  app.get(route, (req, res) => res.sendFile(path.join(ROOT, filename)));
}

app.use((req, res) => res.status(404).send('Not found'));

app.listen(PORT, () => {
  console.log(`\n${SITE_NAME}`);
  console.log(`Local: http://localhost:${PORT}`);
  console.log(`Bot configured: ${Boolean(BOT_TOKEN && CHAT_ID)}`);
  console.log('Cloudflare: cloudflared tunnel --url http://localhost:' + PORT + '\n');
});
