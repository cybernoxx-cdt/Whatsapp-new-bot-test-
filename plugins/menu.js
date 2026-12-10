import { sendNativeMenuIntro } from '../lib/menu-media.js';

const ORDER = ['call', 'ai', 'download', 'fun', 'games', 'general', 'group', 'media', 'owner', 'search', 'tools'];
const LABELS = {
  call: '📞 Call Control',
  ai: '🤖 AI & Chat',
  download: '🎬 Movies & Downloads',
  fun: '🎭 Fun & Stickers',
  games: '🎮 Games',
  general: '📌 General',
  group: '👥 Group Management',
  media: '🎧 Media & Audio',
  owner: '👑 Owner Controls',
  search: '🔎 Search',
  tools: '🛠️ Tools'
};
const ALIASES = {
  chatbot: 'ai', movie: 'download', movies: 'download', downloader: 'download',
  game: 'games', groups: 'group', admin: 'group', moderation: 'group',
  settings: 'owner', audio: 'media', sticker: 'fun', tool: 'tools',
  utility: 'tools', utilities: 'tools', voip: 'call', main: 'general', info: 'general'
};
const HIDDEN = new Set(['menu', 'allcmds', 'xnxx', 'hentai', 'porn', 'adult', 'nsfw']);

function categoryOf(plugin) {
  const raw = String(plugin.category || 'general').toLowerCase().trim();
  if (LABELS[raw]) return raw;
  if (ALIASES[raw]) return ALIASES[raw];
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
const clean = value => String(value || '').replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim();
const safeName = value => clean(value).slice(0, 60) || 'there';

function makeGroups(plugins) {
  const groups = new Map();
  for (const plugin of plugins) {
    const category = categoryOf(plugin);
    if (!groups.has(category)) groups.set(category, []);
    groups.get(category).push(plugin);
  }
  if (!groups.has('call')) groups.set('call', []);
  for (const list of groups.values()) {
    list.sort((a, b) => String(a.name).localeCompare(String(b.name)));
  }
  return groups;
}

function categoryRows(groups, prefix) {
  const rows = [{
    title: '📚 All Commands',
    description: 'View every command with its details',
    rowId: prefix + 'menu all'
  }];
  rows.push(...[...groups.entries()]
    .filter(([key, list]) => list.length || key === 'call')
    .sort(([a], [b]) => ORDER.indexOf(a) - ORDER.indexOf(b))
    .map(([key, list]) => ({
      title: LABELS[key] || key,
      description: key === 'call' ? 'Call settings and controls' : String(list.length) + ' commands',
      rowId: prefix + 'menu ' + key
    })));
  return rows;
}

function buildAllCommands(plugins, prefix, botName) {
  const lines = [
    '╭━━〔 📚 ALL COMMANDS 〕━━╮',
    '',
    'Every available command with its details:',
    ''
  ];
  for (const plugin of plugins) {
    const name = clean(plugin.name);
    const details = clean(plugin.desc || plugin.description || 'No description available.');
    lines.push('▫️ ' + details);
    lines.push('   `' + prefix + name + '`');
    lines.push('');
  }
  lines.push('╰━━〔 ' + clean(botName || 'Zero MD') + ' 〕━━╯');
  return lines.join('\\n');
}

function buildSubmenu(key, groups, prefix, botName) {
  const commands = groups.get(key) || [];
  const lines = [
    '╭━━〔 ' + (LABELS[key] || key) + ' 〕━━╮',
    ''
  ];
  if (key === 'call') {
    lines.push('▫️ `' + prefix + 'call`');
    lines.push('▫️ `' + prefix + 'call on`');
    lines.push('▫️ `' + prefix + 'call off`');
  }
  for (const plugin of commands) lines.push('▫️ `' + prefix + clean(plugin.name) + '`');
  if (commands.length === 0 && key !== 'call') lines.push('No commands in this category yet.');
  lines.push('', '╰━━〔 ' + clean(botName || 'Zero MD') + ' 〕━━╯');
  return lines.join('\n');
}

export default {
  name: 'menu',
  aliases: ['help', 'commands'],
  desc: 'Open the native categorized Zero MD menu',
  category: 'general',
  ownerOnly: false,

  async run({ config, prefix, state, sock, jid, m, args = [], reply }) {
    const plugins = (state.plugins || []).filter(plugin =>
      plugin?.name &&
      !plugin.hidden &&
      !HIDDEN.has(String(plugin.name).toLowerCase()) &&
      !['adult', 'nsfw', 'hentai', 'porn'].includes(String(plugin.category || '').toLowerCase())
    );
    const groups = makeGroups(plugins);
    const selected = String(args[0] || '').toLowerCase();
    const category = ALIASES[selected] || selected;

    if (selected) {
      if (selected === 'all' || selected === 'allcmd' || selected === 'allcmds') {
        return sock.sendMessage(jid, {
          text: buildAllCommands(plugins, prefix, config.botName),
          footer: '▰▱ 𝗭𝖾𝗋𝗈 𝗠𝖣 ▰▱'
        }, { quoted: m });
      }
      if (!LABELS[category] || !groups.has(category)) {
        return reply('❌ Invalid category. Type ' + prefix + 'menu to open categories.');
      }
      return sock.sendMessage(jid, {
        text: buildSubmenu(category, groups, prefix, config.botName),
        footer: '▰▱ 𝗭𝖾𝗋𝗈 𝗠𝖣 ▰▱'
      }, { quoted: m });
    }

    const rows = categoryRows(groups, prefix);
    const sections = [];
    for (let i = 0; i < rows.length; i += 10) {
      sections.push({ title: i === 0 ? 'COMMAND CATEGORIES' : 'MORE CATEGORIES', rows: rows.slice(i, i + 10) });
    }

    const displayName = safeName(m?.pushName || m?.verifiedBizName);
    const caption = [
      '👋 Hello ' + displayName + '!',
      '',
      '✨ *' + clean(config.botName || 'Zero MD') + ' — Command Center*',
      'Select a category from the native menu below.',
      '',
      '✨ Menu Category Are Loaded Successfully ✨',
      '',
      '> ▰▱ 𝗭𝖾𝗋𝗈 𝗠𝖣 ▰▱'
    ].join('\n');

    await sendNativeMenuIntro(sock, jid, m, caption, sections);
  }
};
