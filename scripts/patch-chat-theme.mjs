// Idempotently patch @rexxhayanasi/elaina-baileys so CHAT_THEME_SETTING
// protocol messages are relayed with WhatsApp's required `chat_theme`
// mediatype. Elaina's getMediaType() has no chat-theme branch; without the
// mediatype attribute the stanza is ignored by clients.
//
// Runs as postinstall. Fails loudly if the pinned library layout changes,
// rather than silently shipping a broken .theme command.
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const file = path.resolve('node_modules/@rexxhayanasi/elaina-baileys/src/Socket/messages-send.js');

let source;
try {
    source = await readFile(file, 'utf8');
} catch (error) {
    if (error.code === 'ENOENT') {
        throw new Error('Could not find Elaina messages-send.js; chat theme patch was not applied.');
    }
    throw error;
}

if (source.includes("return 'chat_theme';")) {
    console.log('[chat-theme-patch] Elaina chat_theme mediatype already present.');
    process.exit(0);
}

const anchor = "        else if (message.interactiveResponseMessage) {\n            return 'native_flow_response';\n        }";
if (!source.includes(anchor)) {
    throw new Error('Unsupported Elaina messages-send.js layout; refusing to guess patch location: ' + file);
}

const patched = source.replace(anchor, anchor + `
        else if (message.protocolMessage?.type === 34 || message.protocolMessage?.chatThemeSetting) {
            return 'chat_theme';
        }`);

await writeFile(file, patched, 'utf8');
console.log('[chat-theme-patch] Elaina theme media type ready; patched 1 file(s).');
