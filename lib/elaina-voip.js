// Adapter between Zero MD's call commands and @rexxhayanasi/elaina-baileys.
//
// Elaina's VoIP client is outgoing-first: makeVoipClient(sock) + voip.call()
// with a playlist, one active call per linked device, and an acceptCall()
// primitive for incoming offers (no incoming ActiveCall/playlist of its own).
// This module keeps that surface in one place so index.js does not depend on
// library internals anywhere else. The one internal it must touch is
// client._activeCall/_engine for incoming calls, because the audio/video
// feeders only start for client._activeCall when the call becomes Active.
import { ActiveCall, makeVoipClient } from '@rexxhayanasi/elaina-baileys';

export function buildCallOptions(file, kind) {
    const isVideo = kind === 'video';
    return {
        // Playlist drives the call (README: playlist OR audioSource, not
        // both): endWhenQueueEmpty ends it after the media.
        playlist: [file],
        video: isVideo,
        videoPlaylist: isVideo ? [file] : [],
        // No hard duration cap; playlist end + the bot watchdog close the call.
        durationMs: 0,
        endWhenQueueEmpty: true,
        idleGraceMs: 0,
        // Default 1800ms delay after Active leaves the callee on
        // "Connecting…" with silence; start feeding almost immediately.
        audioStartDelayMs: 300,
    };
}

function augment(call, target) {
    if (!call) return call;
    call.target = target || call.target;
    if (typeof call.hangup !== 'function') {
        call.hangup = () => call.end();
    }
    return call;
}

export async function createVoipAdapter(sock, { ffmpegPath, debug = false } = {}) {
    if (ffmpegPath) process.env.FFMPEG_PATH = process.env.FFMPEG_PATH || ffmpegPath;
    const client = await makeVoipClient(sock, {
        ffmpegPath,
        debug,
        // Always surface call-state/relay diagnostics (filtered) so a call
        // stuck on "Connecting" can be traced from the Actions log.
        logger: (...args) => {
            const line = args.map(a => typeof a === 'string' ? a : JSON.stringify(a)).join(' ');
            // TC TOKEN RESPONSE lines are bare <iq type="result"> spam with no
            // token content — hide them, keep state/relay/feeder lines.
            if (/TC TOKEN RESPONSE/i.test(line)) return;
            if (debug || /CALL STATE|CALL EVENT|START.*CALL|RESULT|ERROR|RELAY|FEEDER|AUDIO/i.test(line)) {
                console.log('[VOIP]', line.slice(0, 400));
            }
        },
    });

    const adapter = {
        client,
        sock,

        activeCall() {
            const call = client._activeCall;
            return call && !call._ended ? call : null;
        },

        activeCount() {
            return adapter.activeCall() ? 1 : 0;
        },

        async call(number, file, kind) {
            const call = await client.call(String(number), buildCallOptions(file, kind));
            // Relay watchdog: log whether the relay data channel ever opens.
            // openConnections stuck at 0 past ~25s = UDP 3478/3480 to the
            // WhatsApp relay is blocked on this runner (no code fix for that).
            const relayTimer = setInterval(() => {
                try {
                    const stats = client._relay?.getStats?.();
                    const open = stats?.openConnections ?? stats?.open ?? '?';
                    console.log('[VOIP RELAY] openConnections=' + open + ' callState=' + Number(call?.state));
                    if (!call || call._ended || Number(call?.state) === 6) clearInterval(relayTimer);
                } catch { clearInterval(relayTimer); }
            }, 5000);
            relayTimer.unref?.();
            call.on('ended', () => clearInterval(relayTimer));
            return augment(call, String(number));
        },

        async callGroup(groupJid, file, kind) {
            // Library callGroup() maps participant.id only; in LID-addressed
            // groups id is @lid and phoneNumber is separate, so pnUserJids
            // ends up empty/misaligned and nobody rings. Pass explicit PN
            // participants (library resolves their LIDs) + the metadata.
            const metadata = await sock.groupMetadata(groupJid);
            const bare = (jid) => String(jid || '').split(':')[0].split('@')[0];
            const selfIds = new Set([
                bare(sock.authState?.creds?.me?.id || sock.user?.id),
                bare(sock.authState?.creds?.me?.lid || sock.user?.lid),
            ].filter(Boolean));
            const participants = (metadata?.participants || [])
                .map(participant => participant.phoneNumber || participant.id)
                .filter(jid => jid && !selfIds.has(bare(jid)));
            if (!participants.length) throw new Error('No other members to call in this group.');
            console.log('[GCALL] Calling', participants.length, 'member(s) in', groupJid);
            const call = await client.callGroup(groupJid, {
                ...buildCallOptions(file, kind),
                metadata,
                participants,
            });
            return augment(call, groupJid);
        },

        // Answer an incoming one-to-one offer. Starts on silence/black so the
        // caller is answered immediately; playIncoming() swaps in real media
        // once it has been prepared/converted.
        acceptIncoming({ id, from, isVideo = false } = {}) {
            if (!id) throw new Error('Incoming call has no call id.');
            if (adapter.activeCall()) throw new Error('Another call is already active.');
            if (!client._engine) throw new Error('VoIP engine is not ready.');
            const call = new ActiveCall(id, client._engine, 0);
            call._audioSource = 'silence';
            call._playlist = ['silence'];
            call._video = Boolean(isVideo);
            call._videoSource = 'black';
            call._videoPlaylist = [];
            call._endWhenQueueEmpty = true;
            call._idleGraceMs = 0;
            call._audioStartDelayMs = 300;
            client._activeCall = call;
            call.once('ended', () => {
                if (client._activeCall === call) client._activeCall = null;
            });
            try {
                client.acceptCall(true);
            } catch (error) {
                if (client._activeCall === call) client._activeCall = null;
                try { call._forceEnd('accept_failed'); } catch {}
                throw error;
            }
            return augment(call, from);
        },

        playIncoming(call, file, isVideo = false) {
            if (!call || call._ended) return false;
            call._audioSource = file;
            call._playlist = [file];
            call._endWhenQueueEmpty = true;
            // If the feeder already started (silence), play() replaces the
            // queue and skips to the new track; otherwise the playlist above
            // is picked up when the call becomes Active.
            if (call._feeder) call.play(file);
            if (isVideo) {
                call._video = true;
                call._videoSource = file;
                call._videoPlaylist = [file];
                if (call._videoFeeder) call.playVideo(file);
            }
            return true;
        },

        async hangup(callId) {
            const call = adapter.activeCall();
            if (call && (!callId || call.callId === callId)) {
                call.end();
                return true;
            }
            if (!callId) {
                client.resetCallState();
                return true;
            }
            return false;
        },

        async reject(callId, from) {
            if (typeof sock.rejectCall === 'function' && callId && from) {
                await sock.rejectCall(callId, from);
                return true;
            }
            return adapter.hangup(callId);
        },

        async end() {
            try { client.disconnect(); } catch {}
        },
    };

    return adapter;
}
