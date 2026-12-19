// Zero MD — Wal Katha (Sinhala stories) reader.
// API: supunofc.site Wal Katha endpoints (latest posts + full post text).
// Requires SUPUN_API_KEY in the runtime environment (GitHub secret).
// No search — the latest stories load automatically. Native list menu
// (phones) + numbered text list (everywhere) + number replies.
import { MB } from '@rexxhayanasi/elaina-baileys';
import { getPluginSessionKey } from '../lib/plugin-session.js';

const API_BASE = process.env.SUPUN_API_BASE || 'https://supunofc.site/api/wal_katha/wal-katha';
const API_KEY = process.env.SUPUN_API_KEY || '';
const TTL = 15 * 60 * 1000;
const TEXT_CHUNK = 4000;
const sessions = new Map();
let sequence = 0;

const clean = (v, max = 180) => String(v ?? '')
  .replace(/<[^>]*>/g, ' ')
  .replace(/[\u0000-\u001f\u007f]/g, ' ')
  .replace(/\s+/g, ' ').trim().slice(0, max);

const keyOf = c => getPluginSessionKey(c);

const safeHttps = value => {
  try {
    const u = new URL(String(value || ''));
    return u.protocol === 'https:' && !u.username && !u.password ? u.toString() : '';
  } catch { return ''; }
};

function save(map, key, value) {
  const id = Number.isInteger(value?.id) ? value.id : ++sequence;
  map.set(key, { ...value, id, at: Date.now() });
  if (map.size > 400) {
    for (const [k, v] of map) if (Date.now() - v.at > TTL) map.delete(k);
    while (map.size > 400) map.delete(map.keys().next().value);
  }
}

function get(map, key) {
  const v = map.get(key);
  if (!v || Date.now() - v.at > TTL) { map.delete(key); return null; }
  v.at = Date.now();
  return v;
}

const say = (c, text) => c.reply(text);

async function react(c, emoji) {
  try { await c.sock.sendMessage(c.jid, { react: { text: emoji, key: c.m.key } }); } catch {}
}

// Bottom branding for this plugin only — exactly ONCE per message,
// at the very bottom, in small caps.
const BRAND_LINE = '> ᴩᴏᴡᴇʀᴅ ʙʏ ᴢᴇʀᴏ-ᴍᴅ';

async function api(endpoint, params) {
  if (!API_KEY) throw new Error('The SUPUN_API_KEY runtime secret is not configured.');
  const url = new URL(endpoint, API_BASE);
  url.searchParams.set('apikey', API_KEY);
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v));
  }
  const response = await fetch(url, {
    // Cloudflare 1010 on this host blocks Python-urllib's signature;
    // a real Chrome UA passes (verified live Dec 19).
    headers: { accept: 'application/json', 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36' },
    signal: AbortSignal.timeout(45000),
    redirect: 'follow'
  });
  const raw = await response.text();
  let body;
  try { body = JSON.parse(raw); }
  catch { throw new Error('The API did not return a JSON response (HTTP ' + response.status + ').'); }
  if (!response.ok || body?.status === false || body?.success === false || body?.error) {
    throw new Error(clean(body?.message || body?.error || 'API HTTP ' + response.status, 220));
  }
  if (body?.success !== true) {
    throw new Error('The API response status is not true.');
  }
  return body;
}

// Multi-section native list (jilhub/pupil pattern): result rows chunked
// into sections of 10 so ALL results on the page are reachable;
// pagination rows live in their own PAGES section.
function nativeRows(session, rows, navRows, buttonText = 'Choose Story') {
  const sections = [];
  for (let start = 0; start < rows.length; start += 10) {
    const chunk = rows.slice(start, start + 10);
    sections.push({
      title: 'STORIES ' + (start + 1) + '-' + (start + chunk.length),
      rows: chunk.map((row, i) => ({
        // Row ids are self-describing so a tap on an older menu still resolves.
        id: 'wk:' + session.id + ':' + (row.id || (start + i + 1)),
        title: clean(row.title, 24),
        description: clean(row.description || '', 72)
      }))
    });
  }
  if (navRows.length) {
    sections.push({
      title: 'PAGES',
      rows: navRows.map(row => ({
        id: 'wk:' + session.id + ':' + row.id,
        title: clean(row.title, 24),
        description: clean(row.description || '', 72)
      }))
    });
  }
  return [{ text: buttonText, sections }];
}

async function sendNative(c, text, session, rows, navRows, buttonText) {
  const payload = {
    text,
    footer: '',
    nativeFlow: nativeRows(session, rows, navRows, buttonText)
  };
  const sent = await c.sock.sendMessage(c.jid, payload, { quoted: c.m });
  const current = get(sessions, keyOf(c));
  if (current?.id === session.id && sent?.key?.id) {
    sessions.set(keyOf(c), { ...current, promptId: sent.key.id, at: Date.now() });
  }
  return sent;
}

// Next/Prev live OUTSIDE the native menu too — separate quick-reply
// buttons directly below it, so Web users who never see the list can
// still page with one tap. Same ids as the PAGES rows, one handler.
async function sendNavButtons(c, session) {
  const btn = new MB.Button(c.sock)
    .setBody('📖 *Wal Katha — Pages*\n\nTap to turn the page.\n\n' + BRAND_LINE)
    .setFooter('');
  if (session.page > 1) btn.addReply('← Prev Page', 'wk:' + session.id + ':prev');
  btn.addReply('Next Page →', 'wk:' + session.id + ':next');
  return btn.send(c.jid, { quoted: c.m });
}

// Row title is short; the description carries the FULL title so the
// title stays readable in the native list.
function buildResultRows(posts) {
  return posts.map((item, i) => ({
    id: 'result:' + (i + 1),
    title: (i + 1) + '. ' + item.title,
    description: clean(item.title, 72)
  }));
}

function buildNavRows(page) {
  const rows = [];
  if (page > 1) rows.push({ id: 'prev', title: '← Prev Page', description: 'Back to page ' + (page - 1) });
  rows.push({ id: 'next', title: 'Next Page →', description: 'Go to page ' + (page + 1) });
  return rows;
}

function listText(posts, page) {
  const lines = [
    '📖 *WAL KATHA*',
    '',
    '*Latest stories — Page ' + page + '*',
    ''
  ];
  posts.forEach((item, i) => lines.push((i + 1) + '. `' + clean(item.title, 90) + '`'));
  lines.push(
    '',
    'Tap a story in the list, or reply with its number.',
    'Reply `next` for the next page' + (page > 1 ? ', `prev` to go back' : '') + '.',
    '',
    BRAND_LINE
  );
  return lines.join('\n');
}

function getContextInfo(message) {
  let current = message || {};
  for (let i = 0; i < 8 && current; i++) {
    const context = current.extendedTextMessage?.contextInfo ||
      current.imageMessage?.contextInfo || current.videoMessage?.contextInfo ||
      current.documentMessage?.contextInfo || current.buttonsResponseMessage?.contextInfo ||
      current.templateButtonReplyMessage?.contextInfo || current.listResponseMessage?.contextInfo ||
      current.interactiveResponseMessage?.contextInfo || {};
    if (context.stanzaId) return context;
    current = current.ephemeralMessage?.message || current.viewOnceMessage?.message ||
      current.viewOnceMessageV2?.message || current.documentWithCaptionMessage?.message ||
      current.editedMessage?.message;
  }
  return {};
}

function parseList(body) {
  const list = Array.isArray(body?.result) ? body.result : [];
  return list.slice(0, 10).map((item, i) => ({
    title: clean(item?.title, 150) || 'Wal Katha story ' + (i + 1),
    url: safeHttps(item?.url),
    image: safeHttps(item?.image)
  }));
}

function parseInfo(body) {
  const r = body?.result;
  if (!r || typeof r !== 'object' || Array.isArray(r)) return null;
  const text = String(r.fullText || '').replace(/\r\n/g, '\n').trim();
  if (!text) return null;
  return {
    title: clean(r.title, 150) || 'Wal Katha story',
    url: safeHttps(r.url),
    published: clean(r.publishedDate, 30),
    words: Number(r.wordCount) || 0,
    paragraphs: Number(r.paragraphsCount) || 0,
    image: safeHttps(r.featuredImage),
    text
  };
}

// Split a long story into readable chunks on paragraph breaks.
function chunkText(text, max = TEXT_CHUNK) {
  const paras = text.split(/\n\s*\n/).map(p => p.trim()).filter(Boolean);
  const chunks = [];
  let current = '';
  for (const para of paras) {
    const piece = current ? current + '\n\n' + para : para;
    if (piece.length <= max) { current = piece; continue; }
    if (current) chunks.push(current);
    if (para.length <= max) { current = para; continue; }
    // One paragraph longer than the cap — hard-split it.
    for (let i = 0; i < para.length; i += max) chunks.push(para.slice(i, i + max));
    current = '';
  }
  if (current) chunks.push(current);
  return chunks.length ? chunks : [text.slice(0, max)];
}

async function fetchPage(page) {
  const body = await api('/post', { page });
  const posts = parseList(body);
  return posts;
}

async function showList(c, page) {
  const posts = await fetchPage(page);
  if (!posts.length) {
    await say(c, '😕 No stories found on page ' + page + '.');
    return null;
  }
  save(sessions, keyOf(c), { mode: 'list', posts, page });
  const session = get(sessions, keyOf(c));
  await sendNative(c, listText(posts, page), session, buildResultRows(posts), buildNavRows(page), 'Choose Story');
  await sendNavButtons(c, session);
  return session;
}

async function deliverStory(c, session, post) {
  await react(c, '⏳');
  const body = await api('/post/info', { url: post.url });
  const info = parseInfo(body);
  if (!info) {
    await say(c, '❌ The API did not return the story text.');
    return;
  }
  const meta = [];
  if (info.published) meta.push('📅 *Date:* `' + info.published.slice(0, 10) + '`');
  if (info.words) meta.push('📝 *Words:* `' + info.words.toLocaleString('en-US') + '`');
  if (info.paragraphs) meta.push('📄 *Paragraphs:* `' + info.paragraphs + '`');
  const caption = '📖 *' + info.title + '*\n' +
    (meta.length ? meta.join('\n') + '\n' : '') + '\n' + BRAND_LINE;
  const chunks = chunkText(info.text);
  let imageSent = false;
  if (info.image) {
    try {
      await c.sock.sendMessage(c.jid, { image: { url: info.image }, caption }, { quoted: c.m });
      imageSent = true;
    } catch (error) {
      console.error('[WALKATHA] Image:', error?.message || error);
    }
  }
  if (!imageSent) {
    await say(c, caption);
  }
  for (let i = 0; i < chunks.length; i++) {
    const head = chunks.length > 1 ? '*— Part ' + (i + 1) + '/' + chunks.length + ' —*\n\n' : '';
    await c.sock.sendMessage(c.jid, { text: head + chunks[i] }, { quoted: c.m });
  }
  await react(c, '✅');
}

export default {
  name: 'walkatha',
  aliases: ['wal', 'wk'],
  desc: 'Wal Katha — latest Sinhala stories, native menu + number replies',
  category: 'adult18',
  ownerOnly: false,
  hidden: false,

  async run(c) {
    // No search — the latest stories load automatically.
    // `.walkatha` = page 1, `.walkatha | 2` = page 2.
    const raw = clean(c.text, 20);
    let page = 1;
    if (raw.includes('|')) {
      const p = parseInt(raw.split('|')[1], 10);
      if (Number.isFinite(p) && p >= 1) page = p;
    } else if (/^\d+$/.test(raw)) {
      page = Math.max(1, parseInt(raw, 10));
    }
    try {
      await react(c, '🔎');
      await showList(c, page);
    } catch (error) {
      console.error('[WALKATHA] List:', error?.message || error);
      await say(c, '❌ *Wal Katha Failed*\n' + clean(error?.message || 'Unknown error', 220));
    }
  },

  async onMessage(c) {
    const key = keyOf(c);
    const session = get(sessions, key);
    if (!session) return false;
    const value = String(c.text || '').trim();
    const context = getContextInfo(c.m?.message);

    // Button taps carry their own routing id (wk:<id>:...) — do not
    // reject a tap on an older menu. Only plain-text replies are pinned
    // to the latest prompt.
    if (!/^wk:\d+:/.test(value) && context.stanzaId && session.promptId && context.stanzaId !== session.promptId) {
      return false;
    }

    // Pagination taps + quick-reply buttons (wk:<id>:next / prev).
    const pageMatch = value.match(/^wk:(\d+):(next|prev)$/);
    if (pageMatch) {
      if (Number(pageMatch[1]) !== session.id) return false;
      if (session.busy) return true;
      sessions.set(key, { ...session, busy: true, at: Date.now() });
      try {
        const nextPage = Math.max(1, (session.page || 1) + (pageMatch[2] === 'next' ? 1 : -1));
        const posts = await fetchPage(nextPage);
        if (!posts.length) {
          await say(c, '😕 No more stories — page ' + nextPage + ' is empty.');
          return true;
        }
        save(sessions, key, { id: session.id, mode: 'list', posts, page: nextPage });
        const current = get(sessions, key);
        await sendNative(c, listText(posts, nextPage), current, buildResultRows(posts), buildNavRows(nextPage), 'Choose Story');
        await sendNavButtons(c, current);
        return true;
      } catch (error) {
        console.error('[WALKATHA] Page:', error?.stack || error);
        await say(c, '❌ *Wal Katha Error*\n' + clean(error?.message || 'Unknown error', 220));
        return true;
      } finally {
        const current = get(sessions, key);
        if (current?.busy) sessions.set(key, { ...current, busy: false, at: Date.now() });
      }
    }

    // Plain-text `next` / `prev` replies to the list.
    if (/^(next|prev)$/i.test(value)) {
      const dir = value.toLowerCase() === 'next' ? 1 : -1;
      const nextPage = Math.max(1, (session.page || 1) + dir);
      if (dir < 0 && nextPage === session.page) return true;
      if (session.busy) return true;
      sessions.set(key, { ...session, busy: true, at: Date.now() });
      try {
        const posts = await fetchPage(nextPage);
        if (!posts.length) {
          await say(c, '😕 No more stories — page ' + nextPage + ' is empty.');
          return true;
        }
        save(sessions, key, { id: session.id, mode: 'list', posts, page: nextPage });
        const current = get(sessions, key);
        await sendNative(c, listText(posts, nextPage), current, buildResultRows(posts), buildNavRows(nextPage), 'Choose Story');
        await sendNavButtons(c, current);
        return true;
      } catch (error) {
        console.error('[WALKATHA] Page:', error?.stack || error);
        await say(c, '❌ *Wal Katha Error*\n' + clean(error?.message || 'Unknown error', 220));
        return true;
      } finally {
        const current = get(sessions, key);
        if (current?.busy) sessions.set(key, { ...current, busy: false, at: Date.now() });
      }
    }

    // Story selection: native row tap (wk:<id>:result:<n> / wk:<id>:<n>)
    // or a plain number reply (1–10).
    const match = value.match(/^wk:(\d+):(?:(result):)?(\d{1,2})$/);
    if (!match && !/^\d{1,2}$/.test(value)) return false;
    if (match && Number(match[1]) !== session.id) return false;

    const index = Number(match ? match[3] : value) - 1;
    const post = (session.posts || [])[index];
    if (!post) {
      await say(c, '❌ Invalid story selection.');
      return true;
    }
    if (!post.url) {
      await say(c, '❌ This story has no readable page URL.');
      return true;
    }
    try {
      await deliverStory(c, session, post);
      return true;
    } catch (error) {
      console.error('[WALKATHA] Story:', error?.stack || error);
      await say(c, '❌ *Wal Katha Error*\n' + clean(error?.message || 'Unknown error', 220));
      return true;
    }
  }
};
