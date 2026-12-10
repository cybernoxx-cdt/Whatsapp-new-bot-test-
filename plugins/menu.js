import { sendMenuMedia } from '../lib/menu-media.js';

const CATEGORY_ORDER = [
  'call', 'ai', 'download', 'fun', 'games', 'general',
  'group', 'media', 'owner', 'search', 'tools'
];

const CATEGORY_LABELS = {
  call: '📞 CALL CONTROL',
  ai: '🤖 AI & Chat',
  download: '🎬 Movies & Downloads',
  movies: '🎬 Movies & Downloads',
  fun: '🎭 Fun',
  games: '🎮 Games',
  general: '📌 General',
  group: '👥 Group Management',
  media: '🎧 Media & Audio',
  sticker: '🎭 Fun',
  owner: '👑 Owner Controls',
  search: '🔎 Search',
  tools: '🛠️ Tools',
  utility: '🛠️ Tools',
  main: '📌 General'
};

const CATEGORY_ALIASES = {
  ai: 'ai', chatbot: 'ai',
  movie: 'download', movies: 'download', download: 'download', downloader: 'download',
  game: 'games', games: 'games',
  group: 'group', groups: 'group', admin: 'group', moderation: 'group',
  owner: 'owner', settings: 'owner',
  search: 'search',
  media: 'media', audio: 'media', sticker: 'fun', fun: 'fun',
  tool: 'tools', tools: 'tools', utility: 'tools', utilities: 'tools',
  call: 'call', voip: 'call',
  general: 'general', main: 'general', info: 'general', menu: 'general'
};

const EXCLUDED = new Set([
  'menu', 'allcmds', 'xnxx', 'hentai', 'porn', 'adult', 'nsfw'
]);

function categoryOf(plugin) {
  const raw = String(plugin.category || 'general').toLowerCase().trim();
  if (CATEGORY_ALIASES[raw]) return CATEGORY_ALIASES[raw];
  const name = String(plugin.name || '').toLowerCase();
  if (/call|vcall|acall/.test(name)) return 'call';
  if (/deepseek|gemini|ai|wormgpt|tts|sinhala/.test(name)) return 'ai';
  if (/movie|cinesubz|sinhalasub|modapk|modgame|oldgame|video|yt/.test(name)) return 'download';
  if (/game|chess|dino|flappy|jet|car/.test(name)) return 'games';
  if (/group|kick|hidetag|antilink/.test(name)) return 'group';
  if (/owner|restart|offline|settings|sudo/.test(name)) return 'owner';
  if (/search|pinterest|npm/.test(name)) return 'search';
  if (/sticker|saudio|sa2/.test(name)) return 'fun';
  if (/convert|audio|voice|media|tourl|link/.test(name)) return 'media';
  if (/alive|ping|info|jid|privacy|runtime|save|setpp|upstatus|vv|forward|antidelete/.test(name)) return 'general';
  return 'tools';
}

function commandLine(plugin, prefix) {
  const aliases = (plugin.aliases || [])
    .filter(alias => !EXCLUDED.has(String(alias).toLowerCase()))
    .map(alias => '`' + prefix + alias + '`')
    .join(', ');
  return '▫️ `' + prefix + plugin.name + '`' +
    (aliases ? '  (' + aliases + ')' : '') +
    ' — ' + String(plugin.desc || 'No description').replace(/[\r\n]+/g, ' ').trim();
}

export default {
  name: 'menu',
  aliases: ['help', 'commands'],
  desc: 'Show the complete categorized Zero MD command menu',
  category: 'menu',
  ownerOnly: false,

  async run({ config, prefix, state, sock, jid, m }) {
    const plugins = (state.plugins || [])
      .filter(plugin => plugin?.name && !plugin.hidden &&
        !EXCLUDED.has(String(plugin.name).toLowerCase()))
      .filter(plugin => !['adult', 'nsfw', 'hentai', 'porn'].includes(String(plugin.category || '').toLowerCase()));

    const groups = new Map();
    for (const plugin of plugins) {
      const category = categoryOf(plugin);
      if (!groups.has(category)) groups.set(category, []);
      groups.get(category).push(plugin);
    }

    const caller = String(m?.pushName || m?.verifiedBizName || 'there').replace(/[\r\n]+/g, ' ').trim();
    const sections = [
      '👋 Hey ' + caller + '!',
      '✨ *' + config.botName + ' — Command Center*',
      ''
    ];

    const callLines = [
      '*📞 CALL CONTROL*',
      '▫️ `' + prefix + 'call on` — Enable auto call',
      '▫️ `' + prefix + 'call off` — Disable auto call',
      '▫️ `' + prefix + 'call` — Check call status'
    ];
    sections.push(...callLines, '');

    const ordered = [...groups.entries()].sort(([a], [b]) => {
      const ai = CATEGORY_ORDER.indexOf(a);
      const bi = CATEGORY_ORDER.indexOf(b);
      return (ai < 0 ? 999 : ai) - (bi < 0 ? 999 : bi) || a.localeCompare(b);
    });

    for (const [category, list] of ordered) {
      const label = CATEGORY_LABELS[category] || '🛠️ ' + category.toUpperCase();
      sections.push('*' + label + '*');
      list.sort((a, b) => a.name.localeCompare(b.name));
      for (const plugin of list) sections.push(commandLine(plugin, prefix));
      sections.push('');
    }

    sections.push('📚 Full command list: `' + prefix + 'allcmds`', '');
    sections.push('> ▰▱ 𝗭𝖾𝗋𝗈 𝗠𝖣 ▰▱');
    const menuText = sections.join('\n');

    // Put the opening menu in the image caption, then send at most one continuation
    // because WhatsApp applies a shorter limit to image captions than text messages.
    const captionLimit = 1000;
    let caption = menuText;
    let continuation = '';
    if (menuText.length > captionLimit) {
      let cut = menuText.lastIndexOf('\\n', captionLimit);
      if (cut < 300) cut = captionLimit;
      caption = menuText.slice(0, cut).trimEnd();
      continuation = menuText.slice(cut).trim();
    }
    await sendMenuMedia(sock, jid, m, caption, { gif: false, voice: false });
    if (continuation) await sock.sendMessage(jid, { text: continuation }, { quoted: m });
  }
};
