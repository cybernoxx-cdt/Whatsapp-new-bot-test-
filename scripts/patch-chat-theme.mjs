// Idempotently patch @dnuzi/baileys so CHAT_THEME_SETTING is relayed
// with WhatsApp's required chat_theme media type (DanuZz theme snippet).
import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const packageRoot = path.resolve('node_modules/@dnuzi/baileys');

async function findFiles(directory, wanted, found = []) {
    let entries;
    try {
        entries = await readdir(directory, { withFileTypes: true });
    } catch (error) {
        if (error.code === 'ENOENT') return found;
        throw error;
    }
    for (const entry of entries) {
        const fullPath = path.join(directory, entry.name);
        if (entry.isDirectory()) await findFiles(fullPath, wanted, found);
        else if (entry.isFile() && entry.name === wanted) found.push(fullPath);
    }
    return found;
}

const files = await findFiles(packageRoot, 'messages-send.js');
if (!files.length) {
    throw new Error('Could not find @dnuzi/baileys messages-send.js; chat theme patch was not applied.');
}

let patchedCount = 0;
for (const file of files) {
    const source = await readFile(file, 'utf8');
    if (/isChatTheme\s*=\s*message\.protocolMessage\?\.type/.test(source) && /chat_theme/.test(source)) {
        continue;
    }

    const declaration = /const\s+mediaType\s*=\s*originalMediaType\s*\|\|\s*getMediaType\(message\)\s*;?/;
    if (!declaration.test(source)) {
        throw new Error('Unsupported messages-send.js layout; refusing to guess patch location: ' + file);
    }

    const replacement = [
        'const isChatTheme = message.protocolMessage?.type === proto.Message.ProtocolMessage.Type.CHAT_THEME_SETTING;',
        "const mediaType = originalMediaType || (isChatTheme ? 'chat_theme' : getMediaType(message));",
    ].join('\n');
    await writeFile(file, source.replace(declaration, replacement), 'utf8');
    patchedCount++;
}

console.log('[chat-theme-patch] @dnuzi/baileys theme media type ready; patched ' + patchedCount + ' file(s).');
