// Zero MD — audio-sticker proto patch (Message.audioStickerMessage, field 134).
// udmodz's WAProto does NOT define Message.audioStickerMessage, so the stock
// encoder drops the sound-sticker wrapper entirely. This restores it the same
// way the old dnuz-era workaround did: Message.encode / Message.fromObject
// are wrapped to write/read field 134 (tag 1074) via FutureProofMessage.
// StickerMessage.audioMessage (field 26) IS native in udmodz's proto, so the
// inner sticker layer needs no patching here — only the top-level wrapper.
// The module takes `proto` as an argument and never imports the baileys
// package itself, so tests and plugins can pass their own proto object.
export function patchAudioStickerProto(proto) {
    const M = proto?.Message;
    if (!M || M.__zeroMdAudioStickerPatched) return;
    if (!M.encode || !M.FutureProofMessage?.encode) {
        throw new Error('This @udmodz0/baileys build does not expose the required audio-sticker protobuf encoders.');
    }

    const messageEncode = M.encode;
    M.encode = function(message, writer) {
        const audioSticker = message?.audioStickerMessage;
        if (audioSticker) {
            delete message.stickerMessage;
            delete message.audioStickerMessage;
        }
        const result = messageEncode.call(this, message, writer);
        if (audioSticker) {
            message.audioStickerMessage = audioSticker;
            M.FutureProofMessage.encode(audioSticker, result.uint32(1074).fork()).ldelim();
        }
        return result;
    };

    if (typeof M.fromObject === 'function') {
        const messageFromObject = M.fromObject;
        M.fromObject = function(object) {
            const result = messageFromObject.call(this, object);
            if (object?.audioStickerMessage) {
                const inner = object.audioStickerMessage.message || object.audioStickerMessage;
                const nestedSticker = object.audioStickerMessage.message?.stickerMessage;
                if (inner?.stickerMessage && nestedSticker?.audioMessage) {
                    inner.stickerMessage.audioMessage = nestedSticker.audioMessage;
                }
                result.audioStickerMessage = { message: inner };
                delete result.stickerMessage;
                if (inner) Object.setPrototypeOf(result, inner);
            }
            return result;
        };
    }

    M.__zeroMdAudioStickerPatched = true;
}
