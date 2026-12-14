// Adapter between Zero MD's call commands and @udmodz0/baileys.
//
// udmodz VoIP (built-in WASM engine): `makeVoipClient` is SYNC and the
// playlist wrapper `Voip` drives calls. `Voip.call(jid, media, '480p', ...)`
// returns a VoipCall (events ringing/connected/ended/error, .callId getter,
// .hangup()). There is NO callGroup(): group calls are N parallel 1-to-1
// calls via Voip.callMany(). Call states are strings
// ('initiating'/'ringing'/'connecting'/'active'/'ended') — this adapter maps
// them to the legacy numeric codes index.js already understands (1 dialing,
// 6 active, 0 ended) so the call-site logic does not change. The tcToken
// gate is handled inside udmodz (ensureTcToken, 3.5 s timeout, cached).
// This module keeps that surface in one place so index.js does not depend on
// library internals anywhere else.
import { EventEmitter } from 'node:events';
import { Voip } from '@udmodz0/baileys';

// Legacy numeric call states (old numbering) mapped from udmodz events,
// so index.js call-site logic (watchCallState 4/5 answered, 6 active) keeps
// working without changes. udmodz has no separate answered-but-not-active
// state: 'connected' IS Active.
const STATE_DIALING = 1;
const STATE_ACTIVE = 6;
const STATE_ENDED = 0;

export function buildCallOptions(file, kind, resolution = '480p') {
    const isVideo = kind === 'video';
    return {
        // Voip detects video by extension; pass {video} explicitly so the
        // kind never depends on the filename.
        media: isVideo ? { video: file } : file,
        resolution,
        options: { autoEndCall: true },
    };
}

function stateOf(call) {
    if (!call) return STATE_ENDED;
    if (call._ended) return STATE_ENDED;
    if (typeof call.state === 'number') return Number(call.state);
    return STATE_DIALING;
}

// Attach the legacy surface index.js expects onto a udmodz VoipCall:
// ._ended (bool), .state (legacy numeric code), .waitForEnd() (promise).
// VoipCall has none of these (it has .ended/.connected getters on
// ActiveCall only, and no waitForEnd). Safe to call twice.
function augment(call, tracker) {
    if (!call || call.__udmodzAugmented) return call;
    let ended = false;
    let connected = false;
    const waiters = [];
    const onConnected = () => { connected = true; };
    const onEnded = () => {
        ended = true;
        for (const resolve of waiters.splice(0)) resolve();
        tracker?.untrack(call);
    };
    try { call.on?.('connected', onConnected); } catch {}
    try { call.on?.('ended', onEnded); } catch {}
    if (!('_ended' in call)) {
        Object.defineProperty(call, '_ended', { get: () => ended, configurable: true });
    }
    if (!('state' in call)) {
        Object.defineProperty(call, 'state', {
            get: () => (ended ? STATE_ENDED : connected ? STATE_ACTIVE : STATE_DIALING),
            configurable: true,
        });
    }
    if (typeof call.waitForEnd !== 'function') {
        call.waitForEnd = () => (ended ? Promise.resolve() : new Promise((resolve) => waiters.push(resolve)));
    }
    if (typeof call.hangup !== 'function' && typeof call.end === 'function') {
        call.hangup = () => call.end();
    }
    Object.defineProperty(call, '__udmodzAugmented', { value: true, configurable: true });
    return call;
}

// Composite for a group call: N parallel 1-to-1 VoipCalls behind one
// call-like object, so dialGroup() keeps working unchanged. callId is the
// group JID; end()/hangup() ends every member call; 'ended' fires when the
// last member call ends. Partial failures are on .failures [{jid, error}].
class GroupCall extends EventEmitter {
    constructor(groupJid, members, failures = []) {
        super();
        this.callId = groupJid;
        this.target = groupJid;
        this.members = members;
        this.failures = failures;
        this._ended = false;
        this._connected = false;
        this._endedCount = 0;
        this._waiters = [];
        for (const { call } of members) {
            call.on('ringing', () => this.emit('ringing'));
            call.on('connected', () => { this._connected = true; this.emit('connected'); });
            call.on('ended', (reason) => {
                this._endedCount++;
                if (this._endedCount >= members.length && !this._ended) {
                    this._ended = true;
                    for (const resolve of this._waiters.splice(0)) resolve(reason);
                    this.emit('ended', reason);
                }
            });
            call.on('error', (err) => this.emit('error', err));
        }
    }
    get state() {
        return this._ended ? STATE_ENDED : this._connected ? STATE_ACTIVE : STATE_DIALING;
    }
    async end() {
        await Promise.all(this.members.map(({ call }) => call.end?.().catch(() => {})));
    }
    hangup() {
        return this.end();
    }
    waitForEnd() {
        return this._ended ? Promise.resolve() : new Promise((resolve) => this._waiters.push(resolve));
    }
}

export async function createVoipAdapter(sock, { ffmpegPath, debug = false, callResolution = '480p' } = {}) {
    if (ffmpegPath) process.env.FFMPEG_PATH = process.env.FFMPEG_PATH || ffmpegPath;
    let ffprobePath = 'ffprobe';
    try {
        const m = await import('ffprobe-static');
        ffprobePath = m.default?.path || m.path || 'ffprobe';
    } catch {}
    const voipLogLevel = debug ? 'debug' : 'warn';
    const voip = new Voip(sock, {
        ffprobePath,
        voipLogLevel,
        maxConcurrentCalls: 1,
    });
    await voip.listen();

    // Live calls tracked at the top level (one entry per dial: a 1-to-1
    // VoipCall or a GroupCall composite). This is what activeCount() counts,
    // so a group call still occupies the single call slot like before.
    const liveCalls = new Map();
    const tracker = {
        track(call) {
            const id = call?.callId ?? call?.id;
            if (id) liveCalls.set(String(id), call);
        },
        untrack(call) {
            const id = call?.callId ?? call?.id;
            if (id) liveCalls.delete(String(id));
        },
    };

    // Call-state transitions for the relay/UDP diagnosis (the old adapter
    // logged [VOIP] CALL STATE lines from its logger; udmodz only
    // exposes the coordinator event).
    try {
        voip.coordinator?.on?.('call_state', (info) => {
            console.log('[VOIP] CALL STATE', info?.state, info?.callId || '');
        });
    } catch {}

    // Best-effort relay probe. The RTC transport lives inside the WASM
    // engine and is not exposed on the JS session object, so openConnections
    // is usually '?' — the state transitions above plus the relaylatency
    // ACKs on sock.ev 'call' are the live diagnostic instead.
    function probeRelayStats() {
        try {
            const calls = voip.coordinator?.calls;
            if (!calls) return null;
            for (const session of calls.values()) {
                const transport = session?.transport || session?.relayTransport || session?.engine?.transport;
                const stats = transport?.getStats?.();
                if (stats && typeof stats === 'object') return stats;
            }
        } catch {}
        return null;
    }

    const adapter = {
        client: voip,
        sock,
        voip,

        activeCall() {
            for (const call of liveCalls.values()) {
                if (!call._ended) return call;
            }
            return null;
        },

        activeCount() {
            let n = 0;
            for (const call of liveCalls.values()) if (!call._ended) n++;
            return n;
        },

        async call(number, file, kind) {
            const opts = buildCallOptions(file, kind, callResolution);
            const call = await voip.call(String(number), opts.media, opts.resolution, opts.options);
            augment(call, tracker);
            tracker.track(call);
            // Relay watchdog: log whether the relay data channel ever opens.
            // openConnections is usually '?' on udmodz (transport inside the
            // WASM engine, not exposed) — the call state is the signal:
            // stuck at dialing/ringing past ~25s with relaylatency ACKs but
            // no 'connected' = UDP 3478/3480 to the WhatsApp relay blocked
            // on this runner (no code fix for that).
            const relayTimer = setInterval(() => {
                try {
                    const stats = probeRelayStats();
                    const open = stats?.openConnections ?? stats?.open ?? '?';
                    console.log('[VOIP RELAY] openConnections=' + open + ' callState=' + stateOf(call));
                    if (!call || call._ended || stateOf(call) === STATE_ACTIVE) clearInterval(relayTimer);
                } catch { clearInterval(relayTimer); }
            }, 5000);
            relayTimer.unref?.();
            call.on('ended', () => clearInterval(relayTimer));
            return call;
        },

        async callGroup(groupJid, file, kind) {
            // udmodz has no callGroup(): dial every member as a parallel
            // 1-to-1 call via a dedicated Voip instance sized to the group.
            // Library callGroup() maps participant.id only; in LID-addressed
            // groups id is @lid and phoneNumber is separate, so pass explicit
            // PN participants (library resolves their LIDs) like before.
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
            const opts = buildCallOptions(file, kind, callResolution);
            const groupVoip = new Voip(sock, {
                ffprobePath,
                voipLogLevel,
                maxConcurrentCalls: Math.min(participants.length, 50),
            });
            await groupVoip.listen();
            const results = await groupVoip.callMany(participants, opts.media, opts.resolution, opts.options);
            const ok = results.filter(r => r.call);
            const failed = results.filter(r => r.error);
            for (const f of failed) {
                console.log('[GCALL] member failed to ring:', f.jid, f.error?.message || f.error);
            }
            if (!ok.length) {
                throw new Error('Group call failed for all members: ' + (failed[0]?.error?.message || failed[0]?.error || 'unknown error'));
            }
            const composite = new GroupCall(groupJid, ok, failed.map(f => ({ jid: f.jid, error: f.error?.message || String(f.error) })));
            if (failed.length) {
                console.log(`[GCALL] ${ok.length}/${results.length} member(s) ringing; ${failed.length} failed.`);
            }
            liveCalls.set(String(groupJid), composite);
            composite.once('ended', () => liveCalls.delete(String(groupJid)));
            return composite;
        },

        // Answer an incoming one-to-one offer. Starts on silence so the
        // caller is answered immediately; playIncoming() swaps in real media
        // once it has been prepared/converted (coordinator.loadAudio swaps
        // the live source mid-call — same mechanism the playlist uses).
        async acceptIncoming({ id, from, isVideo = false } = {}) {
            if (!id) throw new Error('Incoming call has no call id.');
            if (adapter.activeCall()) throw new Error('Another call is already active.');
            const call = await voip.accept(id, 'silence', callResolution, { autoEndCall: true });
            augment(call, tracker);
            tracker.track(call);
            return call;
        },

        async playIncoming(call, file, isVideo = false) {
            if (!call || call._ended) return false;
            const callId = call.callId;
            const coordinator = voip.coordinator;
            if (!callId || !coordinator) return false;
            try {
                await coordinator.loadAudio(callId, file);
                if (isVideo) {
                    await coordinator.loadVideo(callId, file);
                    await coordinator.startVideoMidCall(callId);
                }
                return true;
            } catch (error) {
                console.log('[VOIP] playIncoming swap failed:', error?.message || error);
                return false;
            }
        },

        async hangup(callId) {
            if (callId) {
                const call = liveCalls.get(String(callId));
                if (call) {
                    try { await call.end?.(); } catch {}
                    return true;
                }
                try { await voip.hangup(callId); return true; } catch { return false; }
            }
            for (const call of [...liveCalls.values()]) {
                try { await call.end?.(); } catch {}
            }
            liveCalls.clear();
            return true;
        },

        async reject(callId, from) {
            if (typeof sock.rejectCall === 'function' && callId && from) {
                await sock.rejectCall(callId, from);
                return true;
            }
            return adapter.hangup(callId);
        },

        async end() {
            for (const call of [...liveCalls.values()]) {
                try { await call.end?.(); } catch {}
            }
            liveCalls.clear();
            try { await voip.end(); } catch {}
        },
    };

    return adapter;
}
