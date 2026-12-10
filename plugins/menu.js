import { sendMenuMedia } from '../lib/menu-media.js';

const ORDER = [
  'call', 'ai', 'download', 'fun', 'games', 'general',
  'group', 'media', 'owner', 'search', 'tools'
];

const LABELS = {
  call: '📞 CALL CONTROL',
  ai: '🤖 AI & Chat',
  download: '🎬 Movies & Downloads',
  fun: '🎭 Fun',
  games: '🎮 Games',
  general: '📌 General',
  group: '👥 Group Management',
  media: '🎧 Media & Audio',
  owner: '👑 Owner Controls',
  search: '🔎 Search',
  tools: '🛠️ Tools'
};

const CATEGORY_ALIASES = {
  chatbot: 'ai',
  movie: 'download',
  movies: 'download',
  downloader: 'download',
  game: 'games',
  groups: 'group',
  admin: 'group',
  moderation: 'group',
  settings: 'owner',
  audio: 'media',
  sticker: 'fun',
  tool: 'tools',
  utility: 'tools',
  utilities: 'tools',
  voip: 'call',
  main: 'general',
  info: 'general'
};

const HIDDEN = new Set([
  'menu', 'allcmds', 'xnxx', 'hentai', 'porn', 'adult', 'nsfw'
]);

function categoryOf(plugin) {
  const raw = String(plugin.category || 'general').toLowerCase().trim();
  if (LABELS[raw]) return raw;
  if (CATEGORY_ALIASES[raw]) return CATEGORY_ALIASES[raw];

  const name = String(plugin.name || '').toLowerCase();
  if (/call|vcall|acall/.test(name)) return 'call';
  if (/gemini|deepseek|\bai\b/.test(name)) return 'ai';
  if (/movie|cinesubz|sinhalasub|modapk|modgame|oldgame|video|yt/.test(name)) return 'download';
  if (/game|chess|dino|flappy|jet|car/.test(name)) return 'games';
  if (/group|kick|hidetag|antilink/.test(name)) return 'group';
  if (/owner|restart|offline|settings|sudo/.test(name)) return 'owner';
  if (/search|pinterest|npm/.test(name)) return 'search';
  if (/sticker|saudio|sa2/.test(name)) return 'fun';
  if (/convert|audio|voice|media|tourl|link|tts|sinhala/.test(name)) return 'media';
  return 'general';
}

function cleanText(value) {
  return String(value || 'No description')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanName(value) {
  return String(value || 'there')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);
}

export default {
  name: 'menu',
  aliases: ['help', 'commands'],
  desc: 'Show the complete categorized Zero MD text menu',
  category: 'menu',
  ownerOnly: false,

  async run({ config, prefix, state, sock, jid, m }) {
    const plugins = (state.plugins || [])
      .filter(plugin =>
        plugin?.name &&
        !plugin.hidden &&
        !HIDDEN.has(String(plugin.name).toLowerCase())
      )
      .filter(plugin =>
        !['adult', 'nsfw', 'hentai', 'porn'].includes(
          String(plugin.category || '').toLowerCase()
        )
      );

    const groups = new Map();
    for (const plugin of plugins) {
      const category = categoryOf(plugin);
      if (!groups.has(category)) groups.set(category, []);
      groups.get(category).push(plugin);
    }

    const caller = cleanName(m?.pushName || m?.verifiedBizName);
    const lines = [
      '👋 Hey ' + caller + '!',
      '',
      '✨ *' + cleanText(config.botName || 'Zero MD') + ' — Command Center*',
      ''
    ];

    // Call controls are listed first and only once.
    lines.push('*' + LABELS.call + '*');
    lines.push('▫️ `' + prefix + 'call on` — Enable auto call');
    lines.push('▫️ `' + prefix + 'call off` — Disable auto call');
    lines.push('▫️ `' + prefix + 'call` — Check call status');
    lines.push('');

    const sortedGroups = [...groups.entries()].sort(([a], [b]) => {
      const ai = ORDER.indexOf(a);
      const bi = ORDER.indexOf(b);
      return (ai === -1 ? 999 : ai) - (bi === -1 ? 999 : bi) || a.localeCompare(b);
    });

    for (const [category, list] of sortedGroups) {
      if (category === 'call') continue;

      lines.push('*' + (LABELS[category] || '🛠️ ' + category.toUpperCase()) + '*');

      list.sort((a, b) => String(a.name).localeCompare(String(b.name)));
      for (const plugin of list) {
        // Only primary command names are shown. No aliases or parentheses.
        lines.push('▫️ `' + prefix + cleanText(plugin.name) + '`');
      }
      lines.push('');
    }

    lines.push('> ▰▱ 𝗭𝖾𝗋𝗈 𝗠𝖣 ▰▱');

    const menuText = lines.join('\n').replace(/\n{3,}/g, '\n\n');

    // Restore the original three-part menu delivery: image, one clean text menu,
    // then the voice note. The text menu is never split into multiple messages.
    await sendMenuMedia(sock, jid, m, menuText, { gif: false, voice: true });
  }
};
