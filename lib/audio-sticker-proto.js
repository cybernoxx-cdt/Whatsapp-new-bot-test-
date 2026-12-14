// Zero MD — audio-sticker proto patch (sound stickers on udmodz).
// udmodz's WAProto is missing BOTH sound-sticker layers, so the stock
// encoder drops them entirely:
//   1) StickerMessage.audioMessage (field 26, tag 210) — NOT in the proto.
//      (The `audioMessage` hits in the .d.ts are Message.audioMessage, the
//      voice-note field — not the sticker's audio field.)
//   2) Message.audioStickerMessage (field 134, tag 1074) — NOT in the proto.
// This restores both layers the same way the old dnuz-era workaround did:
// Message.encode / Message.fromObject and StickerMessage.encode /
// StickerMessage.fromObject are wrapped to write/read the two fields via
// AudioMessage / FutureProofMessage.
// The module takes `proto` as an argument and never imports the baileys
// package itself, so tests and plugins can pass their own proto object.
export function patchAudioStickerProto(proto) {
    const M = proto?.Message;
    if (!M || M.__zeroMdAudioStickerPatched) return;
    if (!M.StickerMessage?.encode || !M.AudioMessage?.encode || !M.encode || !M.FutureProofMessage?.encode) {
        throw new Error('This @udmodz0/baileys build does not expose the required audio-sticker protobuf encoders.');
    }

    // Layer 1: StickerMessage.audioMessage = field 26 (tag 210).
    const stickerEncode = M.StickerMessage.encode;
    M.StickerMessage.encode = function(message, writer) {
        const audio = message?.audioMessage;
        if (audio) delete message.audioMessage;
        const result = stickerEncode.call(this, message, writer);
        if (audio) {
            message.audioMessage = audio;
            M.AudioMessage.encode(audio, result.uint32(210).fork()).ldelim();
        }
        return result;
    };

    if (typeof M.StickerMessage.fromObject === 'function') {
        const stickerFromObject = M.StickerMessage.fromObject;
        M.StickerMessage.fromObject = function(object) {
            const result = stickerFromObject.call(this, object);
            if (object?.audioMessage) {
                result.audioMessage = M.AudioMessage.fromObject
                    ? M.AudioMessage.fromObject(object.audioMessage)
                    : object.audioMessage;
            }
            return result;
        };
    }

    // Layer 2: Message.audioStickerMessage = FutureProofMessage field 134 (tag 1074).
    // Keep the inner sticker payload inside the FutureProofMessage envelope.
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
