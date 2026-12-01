// GOD VOIP MD — @dnuzi/baileys interactive message showcase
// Test command: .mbutton
export default {
  name: 'mbutton',
  aliases: ['buttondemo'],
  category: 'menu',
  desc: 'Test native flow, template buttons and carousel cards',
  ownerOnly: true,
  async run({ sock, jid, m, reply, isOwner }) {
    if (!isOwner) return reply('❌ Owner only.');
    const footer = '✦ GOD VOIP MD • BUTTON LAB';
    const results = [];

    // 1) Native Flow: reply, URL, copy and section/list action types.
    try {
      await sock.sendMessage(jid, {
        text: '╭━━〔 ⚡ NATIVE FLOW BUTTONS 〕━━╮\n\nTest the native WhatsApp interactive actions below.\n\n• Reply button\n• Open URL\n• Copy text\n• Native list selector',
        footer,
        nativeFlow: [
          { text: '✅ Reply Test', id: 'mbutton_reply_test' },
          { text: '🌐 Open GitHub', url: 'https://github.com/cybernoxx-cdt/Whatsapp-new-bot-test-' },
          { text: '📋 Copy BOT NAME', copy: 'GOD VOIP MD' },
          { text: '📂 More Options', sections: [{ title: '🧪 Button Lab', rows: [
            { title: 'Native Flow', description: 'Interactive native button', id: 'mbutton_native' },
            { title: 'Template Buttons', description: 'Legacy template message', id: 'mbutton_template' },
            { title: 'Carousel Cards', description: 'Swipeable card message', id: 'mbutton_carousel' }
          ] }] }
        ]
      }, { quoted: m });
      results.push('Native Flow ✅');
    } catch (error) {
      results.push('Native Flow ❌ ' + String(error?.message || error).slice(0, 100));
    }

    // 2) Legacy template buttons (kept as a compatibility test).
    try {
      await sock.sendMessage(jid, {
        text: '╭━━〔 🎛️ TEMPLATE BUTTONS 〕━━╮\n\nLegacy template button compatibility test.',
        footer,
        templateButtons: [
          { text: '🟢 Confirm', id: 'mbutton_template_yes' },
          { text: '🔵 Test Again', id: 'mbutton_template_again' },
          { text: '🌐 Open Repository', url: 'https://github.com/cybernoxx-cdt/Whatsapp-new-bot-test-' }
        ]
      }, { quoted: m });
      results.push('Template Buttons ✅');
    } catch (error) {
      results.push('Template Buttons ❌ ' + String(error?.message || error).slice(0, 100));
    }

    // 3) Native carousel cards with their own native-flow actions.
    try {
      await sock.sendMessage(jid, {
        text: '╭━━〔 🎠 NATIVE CAROUSEL 〕━━╮\n\nSwipe the cards to test the carousel renderer.',
        footer,
        cards: [
          {
            title: '⚡ Native Flow',
            caption: 'Modern interactive buttons',
            nativeFlow: [{ text: 'Test Native', id: 'mbutton_card_native' }]
          },
          {
            title: '🎛️ Template',
            caption: 'Legacy button compatibility',
            nativeFlow: [{ text: 'Test Template', id: 'mbutton_card_template' }]
          },
          {
            title: '🚀 GOD VOIP MD',
            caption: 'Baileys v0.1.6 feature showcase',
            nativeFlow: [{ text: 'Test Complete', id: 'mbutton_card_done' }]
          }
        ]
      }, { quoted: m });
      results.push('Carousel ✅');
    } catch (error) {
      results.push('Carousel ❌ ' + String(error?.message || error).slice(0, 100));
    }

    return reply('🧪 *BUTTON TEST REPORT*\n\n' + results.map(x => '• ' + x).join('\n') + '\n\nℹ️ WhatsApp client support can vary by app version.');
  }
};
