// 点击台词朗读：点她消息里任意一句『…』，只用该角色的音色念这一句。
// 旁白、动作、收尾五行都不会被念到。
const STYLE_ID = 'tap-speak-style';
const ACTIVE_CLASS = 'tap-speak-active';// 点击台词朗读：点她消息里任意一句『…』，只用该角色的音色念这一句。
// 旁白、动作、收尾五行都不会被念到。
const STYLE_ID = 'tap-speak-style';
const ACTIVE_CLASS = 'tap-speak-active';
function st() {
    return globalThis.SillyTavern?.getContext?.() ?? null;
}
function ttsEnabled() {
    return Boolean(st()?.extensionSettings?.tts?.enabled);
}
function cleanLine(text) {
    return String(text || '')
        .replace(/^[\s『「]+/, '')
        .replace(/[\s』」]+$/, '')
        .trim();
}
function injectStyle() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = [
        '.mes[is_user="false"] .mes_text q{cursor:pointer;text-decoration:underline dotted rgba(201,166,255,.55);text-underline-offset:3px;}',
        '.mes[is_user="false"] .mes_text q.' + ACTIVE_CLASS + '{background:rgba(201,166,255,.35);border-radius:3px;text-decoration:none;}',
    ].join('');
    document.head.appendChild(style);
}
async function narrate(line, name) {
    const ctx = st();
    if (!ctx?.executeSlashCommandsWithOptions) return;
    const safeLine = line.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
    const safeName = String(name || '').replace(/"/g, '\\"');
    const command = safeName ? '/speak voice="' + safeName + '" "' + safeLine + '"' : '/speak "' + safeLine + '"';
    await ctx.executeSlashCommandsWithOptions(command);
}
function onClick(event) {
    const target = event.target;
    if (!target?.closest) return;
    const quote = target.closest('.mes_text q');
    if (!quote) return;
    const mes = quote.closest('.mes');
    if (!mes || mes.getAttribute('is_user') === 'true') return;
    const selection = window.getSelection ? String(window.getSelection()).trim() : '';
    if (selection.length > 0) return;
    if (!ttsEnabled()) return;
    const line = cleanLine(quote.textContent);
    if (!line) return;
    const name = mes.getAttribute('ch_name') || st()?.name2 || '';
    quote.classList.add(ACTIVE_CLASS);
    setTimeout(() => quote.classList.remove(ACTIVE_CLASS), 700);
    narrate(line, name).catch(error => console.warn('[tap-speak]', error));
}
function bind() {
    injectStyle();
    if (window.__tapSpeakInstalled) return;
    window.__tapSpeakInstalled = true;
    document.addEventListener('click', onClick, true);
}
bind();

// ---- 音色切换：两个按钮各对应一条声线 ----
const VOICES = {
    卡提: { id: 'S_Na4Vye9o2', speed: -2, label: '卡提希娅' },
    芙露德莉斯: { id: 'S_PZBRye9o2', speed: -2, label: '芙露德莉斯' },
};

const SPEAKER_KEY = 'tapSpeakActiveVoice';

function voiceCtx() {
    return globalThis.SillyTavern?.getContext?.() ?? null;
}

function currentVoiceName() {
    const map = voiceCtx()?.extensionSettings?.tts?.Volcengine?.voiceMap || {};
    const id = map['卡提希娅'] || map['芙露德莉斯'] || '';
    return Object.keys(VOICES).find(name => VOICES[name].id === id) || '卡提';
}

async function syncVoiceButtons(activeName) {
    const api = globalThis.quickReplyApi;
    if (!api?.listSets) return;
    const activeLabel = VOICES[activeName]?.label || VOICES['卡提'].label;
    try {
        const sets = await api.listSets();
        for (const setName of sets) {
            const set = await api.getSetByName(setName);
            if (!set?.qrList) continue;
            const plan = [];
            for (const qr of set.qrList) {
                const match = String(qr.message || '').trim().match(/^\/ttsvoice\s+(\S+)/);
                if (!match) continue;
                const arg = match[1];
                const target = (arg === '卡提' || arg === '卡提希娅') ? '卡提希娅' : (arg === '芙露德莉斯' ? '芙露德莉斯' : null);
                if (!target) continue;
                const desired = target === activeLabel ? target + ' ✓' : target;
                if (qr.label !== desired) plan.push({ from: qr.label, to: desired });
            }
            for (const item of plan) {
                try { await api.updateQuickReply(setName, item.from, { newLabel: item.to }); } catch (error) { console.warn('[ttsvoice]', error); }
            }
        }
    } catch (error) { console.warn('[ttsvoice]', error); }
}

async function applyVoice(name) {
    const ctx = voiceCtx();
    const volc = ctx?.extensionSettings?.tts?.Volcengine;
    if (!volc) return null;
    const target = VOICES[name] || VOICES['卡提'];
    volc.voiceMap = volc.voiceMap || {};
    // 点台词走的是 /speak voice="<ch_name>"，键可能是任一角色名，两个都写才不会串音色
    volc.voiceMap['卡提希娅'] = target.id;
    volc.voiceMap[target.label] = target.id;
    if (!Array.isArray(volc.customVoices)) volc.customVoices = [];
    for (const voice of Object.values(VOICES)) if (!volc.customVoices.includes(voice.id)) volc.customVoices.push(voice.id);
    volc.speed = target.speed;
    try { localStorage.setItem(SPEAKER_KEY, name); } catch (error) { console.warn('[tap-speak]', error); }
    ctx.saveSettingsDebounced();
    await syncVoiceButtons(name);
    return name;
}

function registerVoiceCommand() {
    const ctx = voiceCtx();
    if (!ctx?.SlashCommandParser || window.__ttVoiceCmdRegistered) return;
    const { SlashCommandParser, SlashCommand, SlashCommandArgument } = ctx;
    SlashCommandParser.addCommandObject(SlashCommand.fromProps({
        name: 'ttsvoice',
        callback: async (_args, value) => {
            const wanted = String(value ?? '').trim();
            const name = wanted === '卡提希娅' ? '卡提' : wanted;
            if (!(name in VOICES)) return '可用：' + Object.keys(VOICES).join(' / ');
            await applyVoice(name);
            if (window.toastr) toastr.info('朗读音色：' + VOICES[name].label);
            return '朗读音色已切换为 ' + VOICES[name].label;
        },
        helpString: '切换朗读音色：卡提 / 芙露德莉斯',
        unnamedArgumentList: [SlashCommandArgument.fromProps({ description: '卡提 / 芙露德莉斯', typeList: ['string'], isRequired: false })],
        returns: 'STRING',
    }));
    window.__ttVoiceCmdRegistered = true;
    syncVoiceButtons(currentVoiceName());
}

registerVoiceCommand();

// ---- 兜底：保证真正发出去的 voice_speaker 一定是复刻音色 ----
// 注意：provider 不直连火山，而是 POST 到后端 /api/volcengine/generate-voice，
// 所以这里拦的是那个后端接口（以及万一直连时的 openspeech 接口）。
const TTS_HOST = 'openspeech.bytedance.com';
const TTS_BACKEND = '/api/volcengine';
const VOICE_IDS = new Set(Object.values(VOICES).map(voice => voice.id));

function activeSpeaker() {
    let saved = '';
    try { saved = localStorage.getItem(SPEAKER_KEY) || ''; } catch (error) { saved = ''; }
    const name = saved && VOICES[saved] ? saved : '芙露德莉斯';
    return VOICES[name].id;
}

// 语速只有一个来源：当前声线的 speed（两条都是 0）。刷新、重设都不受影响。
function activeSpeed() {
    let saved = '';
    try { saved = localStorage.getItem(SPEAKER_KEY) || ''; } catch (error) { saved = ''; }
    const name = saved && VOICES[saved] ? saved : '芙露德莉斯';
    return Number(VOICES[name].speed) || 0;
}

function fixPayload(url, init) {
    if (!init || typeof init.body !== 'string') return init;
    const payload = JSON.parse(init.body);
    if (!payload || typeof payload !== 'object') return init;
    const wanted = activeSpeaker();
    const speed = activeSpeed();
    let before = '';
    if (url.includes(TTS_BACKEND)) {
        before = String(payload.voice_speaker || '');
        if (!VOICE_IDS.has(before)) payload.voice_speaker = wanted;
        if (Number(payload.speed) !== speed) {
            // 保持 provider 原来的类型（它发字符串 "-2" 就回字符串）
            payload.speed = typeof payload.speed === 'string' ? String(speed) : speed;
            console.log('[tap-speak] speed 已校正为 ' + payload.speed);
        }
        window.__tapSpeakLastTTS = {
            speaker: payload.voice_speaker,
            speed: payload.speed,
            resource: payload.resource_id,
            text: String(payload.text || '').slice(0, 40),
            at: Date.now(),
        };
    } else if (url.includes(TTS_HOST) && payload.req_params) {
        before = String(payload.req_params.speaker || '');
        if (!VOICE_IDS.has(before)) payload.req_params.speaker = wanted;
        const audio = payload.req_params.audio_params;
        if (audio && typeof audio === 'object' && Number(audio.speech_rate) !== speed) audio.speech_rate = speed;
    } else {
        return init;
    }
    const after = url.includes(TTS_BACKEND) ? payload.voice_speaker : payload.req_params.speaker;
    if (before !== after) console.log('[tap-speak] speaker 已纠正：' + (before || '空') + ' -> ' + after);
    return Object.assign({}, init, { body: JSON.stringify(payload) });
}

function syncSpeedOnLoad() {
    const ctx = voiceCtx();
    const volc = ctx?.extensionSettings?.tts?.Volcengine;
    if (!volc) return;
    const speed = activeSpeed();
    if (Number(volc.speed) !== speed) {
        volc.speed = speed;
        try { ctx.saveSettingsDebounced(); } catch (error) { console.warn('[tap-speak]', error); }
        console.log('[tap-speak] 设置里的 speed 已同步为 ' + speed);
    }
}

function installTTSGuard() {
    if (window.__tapSpeakGuardInstalled || typeof globalThis.fetch !== 'function') return;
    const original = globalThis.fetch.bind(globalThis);
    globalThis.fetch = async function (input, init) {
        try {
            const url = typeof input === 'string' ? input : (input && input.url) || '';
            if (url.includes(TTS_BACKEND) || url.includes(TTS_HOST)) {
                if (init && typeof init.body === 'string') {
                    init = fixPayload(url, init);
                } else {
                    console.log('[tap-speak] 请求体不是字符串，跳过了校正（可能用了 Request 对象）');
                }
            }
        } catch (error) { console.warn('[tap-speak] guard', error); }
        return original(input, init);
    };
    window.__tapSpeakGuardInstalled = true;
}

installTTSGuard();
syncSpeedOnLoad();
setTimeout(syncSpeedOnLoad, 3000);

export async function onActivate() { bind(); installTTSGuard(); syncSpeedOnLoad(); }
export async function onEnable() { bind(); installTTSGuard(); syncSpeedOnLoad(); }

function st() {
    return globalThis.SillyTavern?.getContext?.() ?? null;
}
function ttsEnabled() {
    return Boolean(st()?.extensionSettings?.tts?.enabled);
}
function cleanLine(text) {
    return String(text || '')
        .replace(/^[\s『「]+/, '')
        .replace(/[\s』」]+$/, '')
        .trim();
}
function injectStyle() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = [
        '.mes[is_user="false"] .mes_text q{cursor:pointer;text-decoration:underline dotted rgba(201,166,255,.55);text-underline-offset:3px;}',
        '.mes[is_user="false"] .mes_text q.' + ACTIVE_CLASS + '{background:rgba(201,166,255,.35);border-radius:3px;text-decoration:none;}',
    ].join('');
    document.head.appendChild(style);
}
async function narrate(line, name) {
    const ctx = st();
    if (!ctx?.executeSlashCommandsWithOptions) return;
    const safeLine = line.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
    const safeName = String(name || '').replace(/"/g, '\\"');
    const command = safeName ? '/speak voice="' + safeName + '" "' + safeLine + '"' : '/speak "' + safeLine + '"';
    await ctx.executeSlashCommandsWithOptions(command);
}
function onClick(event) {
    const target = event.target;
    if (!target?.closest) return;
    const quote = target.closest('.mes_text q');
    if (!quote) return;
    const mes = quote.closest('.mes');
    if (!mes || mes.getAttribute('is_user') === 'true') return;
    const selection = window.getSelection ? String(window.getSelection()).trim() : '';
    if (selection.length > 0) return;
    if (!ttsEnabled()) return;
    const line = cleanLine(quote.textContent);
    if (!line) return;
    const name = mes.getAttribute('ch_name') || st()?.name2 || '';
    quote.classList.add(ACTIVE_CLASS);
    setTimeout(() => quote.classList.remove(ACTIVE_CLASS), 700);
    narrate(line, name).catch(error => console.warn('[tap-speak]', error));
}
function bind() {
    injectStyle();
    if (window.__tapSpeakInstalled) return;
    window.__tapSpeakInstalled = true;
    document.addEventListener('click', onClick, true);
}
bind();

// ---- 音色切换：两个按钮各对应一条声线 ----
const VOICES = {
    卡提: { id: 'S_Na4Vye9o2', speed: -2, label: '卡提希娅' },
    芙露德莉斯: { id: 'S_PZBRye9o2', speed: -2, label: '芙露德莉斯' },
};

const SPEAKER_KEY = 'tapSpeakActiveVoice';

function voiceCtx() {
    return globalThis.SillyTavern?.getContext?.() ?? null;
}

function currentVoiceName() {
    const map = voiceCtx()?.extensionSettings?.tts?.Volcengine?.voiceMap || {};
    const id = map['卡提希娅'] || map['芙露德莉斯'] || '';
    return Object.keys(VOICES).find(name => VOICES[name].id === id) || '卡提';
}

async function syncVoiceButtons(activeName) {
    const api = globalThis.quickReplyApi;
    if (!api?.listSets) return;
    const activeLabel = VOICES[activeName]?.label || VOICES['卡提'].label;
    try {
        const sets = await api.listSets();
        for (const setName of sets) {
            const set = await api.getSetByName(setName);
            if (!set?.qrList) continue;
            const plan = [];
            for (const qr of set.qrList) {
                const match = String(qr.message || '').trim().match(/^\/ttsvoice\s+(\S+)/);
                if (!match) continue;
                const arg = match[1];
                const target = (arg === '卡提' || arg === '卡提希娅') ? '卡提希娅' : (arg === '芙露德莉斯' ? '芙露德莉斯' : null);
                if (!target) continue;
                const desired = target === activeLabel ? target + ' ✓' : target;
                if (qr.label !== desired) plan.push({ from: qr.label, to: desired });
            }
            for (const item of plan) {
                try { await api.updateQuickReply(setName, item.from, { newLabel: item.to }); } catch (error) { console.warn('[ttsvoice]', error); }
            }
        }
    } catch (error) { console.warn('[ttsvoice]', error); }
}

async function applyVoice(name) {
    const ctx = voiceCtx();
    const volc = ctx?.extensionSettings?.tts?.Volcengine;
    if (!volc) return null;
    const target = VOICES[name] || VOICES['卡提'];
    volc.voiceMap = volc.voiceMap || {};
    // 点台词走的是 /speak voice="<ch_name>"，键可能是任一角色名，两个都写才不会串音色
    volc.voiceMap['卡提希娅'] = target.id;
    volc.voiceMap[target.label] = target.id;
    if (!Array.isArray(volc.customVoices)) volc.customVoices = [];
    for (const voice of Object.values(VOICES)) if (!volc.customVoices.includes(voice.id)) volc.customVoices.push(voice.id);
    volc.speed = target.speed;
    try { localStorage.setItem(SPEAKER_KEY, name); } catch (error) { console.warn('[tap-speak]', error); }
    ctx.saveSettingsDebounced();
    await syncVoiceButtons(name);
    return name;
}

function registerVoiceCommand() {
    const ctx = voiceCtx();
    if (!ctx?.SlashCommandParser || window.__ttVoiceCmdRegistered) return;
    const { SlashCommandParser, SlashCommand, SlashCommandArgument } = ctx;
    SlashCommandParser.addCommandObject(SlashCommand.fromProps({
        name: 'ttsvoice',
        callback: async (_args, value) => {
            const wanted = String(value ?? '').trim();
            const name = wanted === '卡提希娅' ? '卡提' : wanted;
            if (!(name in VOICES)) return '可用：' + Object.keys(VOICES).join(' / ');
            await applyVoice(name);
            if (window.toastr) toastr.info('朗读音色：' + VOICES[name].label);
            return '朗读音色已切换为 ' + VOICES[name].label;
        },
        helpString: '切换朗读音色：卡提 / 芙露德莉斯',
        unnamedArgumentList: [SlashCommandArgument.fromProps({ description: '卡提 / 芙露德莉斯', typeList: ['string'], isRequired: false })],
        returns: 'STRING',
    }));
    window.__ttVoiceCmdRegistered = true;
    syncVoiceButtons(currentVoiceName());
}

registerVoiceCommand();

// ---- 兜底：保证真正发出去的 voice_speaker 一定是复刻音色 ----
// 注意：provider 不直连火山，而是 POST 到后端 /api/volcengine/generate-voice，
// 所以这里拦的是那个后端接口（以及万一直连时的 openspeech 接口）。
const TTS_HOST = 'openspeech.bytedance.com';
const TTS_BACKEND = '/api/volcengine';
const VOICE_IDS = new Set(Object.values(VOICES).map(voice => voice.id));

function activeSpeaker() {
    let saved = '';
    try { saved = localStorage.getItem(SPEAKER_KEY) || ''; } catch (error) { saved = ''; }
    const name = saved && VOICES[saved] ? saved : '芙露德莉斯';
    return VOICES[name].id;
}

// 语速只有一个来源：当前声线的 speed（两条都是 0）。刷新、重设都不受影响。
function activeSpeed() {
    let saved = '';
    try { saved = localStorage.getItem(SPEAKER_KEY) || ''; } catch (error) { saved = ''; }
    const name = saved && VOICES[saved] ? saved : '芙露德莉斯';
    return Number(VOICES[name].speed) || 0;
}

function fixPayload(url, init) {
    if (!init || typeof init.body !== 'string') return init;
    const payload = JSON.parse(init.body);
    if (!payload || typeof payload !== 'object') return init;
    const wanted = activeSpeaker();
    const speed = activeSpeed();
    let before = '';
    if (url.includes(TTS_BACKEND)) {
        before = String(payload.voice_speaker || '');
        if (!VOICE_IDS.has(before)) payload.voice_speaker = wanted;
        if (Number(payload.speed) !== speed) {
            console.log('[tap-speak] speed 已校正：' + payload.speed + ' -> ' + speed);
            payload.speed = speed;
        }
        window.__tapSpeakLastTTS = {
            speaker: payload.voice_speaker,
            speed: payload.speed,
            resource: payload.resource_id,
            text: String(payload.text || '').slice(0, 40),
            at: Date.now(),
        };
    } else if (url.includes(TTS_HOST) && payload.req_params) {
        before = String(payload.req_params.speaker || '');
        if (!VOICE_IDS.has(before)) payload.req_params.speaker = wanted;
        const audio = payload.req_params.audio_params;
        if (audio && typeof audio === 'object' && Number(audio.speech_rate) !== speed) audio.speech_rate = speed;
    } else {
        return init;
    }
    const after = url.includes(TTS_BACKEND) ? payload.voice_speaker : payload.req_params.speaker;
    if (before !== after) console.log('[tap-speak] speaker 已纠正：' + (before || '空') + ' -> ' + after);
    return Object.assign({}, init, { body: JSON.stringify(payload) });
}

function syncSpeedOnLoad() {
    const ctx = voiceCtx();
    const volc = ctx?.extensionSettings?.tts?.Volcengine;
    if (!volc) return;
    const speed = activeSpeed();
    if (Number(volc.speed) !== speed) {
        volc.speed = speed;
        try { ctx.saveSettingsDebounced(); } catch (error) { console.warn('[tap-speak]', error); }
        console.log('[tap-speak] 设置里的 speed 已同步为 ' + speed);
    }
}

function installTTSGuard() {
    if (window.__tapSpeakGuardInstalled || typeof globalThis.fetch !== 'function') return;
    const original = globalThis.fetch.bind(globalThis);
    globalThis.fetch = async function (input, init) {
        try {
            const url = typeof input === 'string' ? input : (input && input.url) || '';
            if (url.includes(TTS_BACKEND) || url.includes(TTS_HOST)) init = fixPayload(url, init);
        } catch (error) { console.warn('[tap-speak] guard', error); }
        return original(input, init);
    };
    window.__tapSpeakGuardInstalled = true;
}

installTTSGuard();
syncSpeedOnLoad();
setTimeout(syncSpeedOnLoad, 3000);

export async function onActivate() { bind(); installTTSGuard(); syncSpeedOnLoad(); }
export async function onEnable() { bind(); installTTSGuard(); syncSpeedOnLoad(); }
