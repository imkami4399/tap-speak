// 点击台词朗读：点她消息里任意一句『…』，只用该角色的音色念这一句。
// 旁白、动作、收尾五行都不会被念到。
const STYLE_ID = 'tap-speak-style';
const ACTIVE_CLASS = 'tap-speak-active';
function st() {
    return globalThis.SillyTavern?.getContext?.() ?? null;
}
function ttsEnabled() {
    return Boolean(st()?.extensionSettings?.tts?.enabled);
}
// ---- 情绪：从台词本身和前面的动作描写推断，注入后端请求 ----
// 火山合成接口接受 req_params.emotion / emotion_scale，值域：angry happy sad surprised fear excited neutral
// 后端是否会把它转发给火山，取决于后端实现；不支持时字段被忽略，不影响出声。
const EMOTION_TAG = /\[\[\s*(angry|happy|sad|surprised|fear|excited|neutral|愤怒|开心|高兴|难过|悲伤|惊讶|害怕|兴奋|平静)\s*\]\]/i;
const EMOTION_ALIAS = {
    愤怒: 'angry', 开心: 'happy', 高兴: 'happy', 难过: 'sad', 悲伤: 'sad',
    惊讶: 'surprised', 害怕: 'fear', 兴奋: 'excited', 平静: 'neutral',
};
const EMOTION_WORDS = {
    angry: ['敢', '放肆', '滚开', '混账', '凭什么', '住口', '咬牙', '怒吼', '怒火', '可恶', '该死', '别碰', '怒'],
    sad: ['唉', '原来', '罢了', '失去', '对不起', '抱歉', '眼泪', '哭', '低声', '垂下', '沉默', '舍不得', '苦笑'],
    happy: ['太好了', '哈哈', '真棒', '终于', '笑了', '开心', '高兴', '欢呼', '轻快'],
    surprised: ['什么', '怎么会', '竟然', '居然', '惊', '愣住', '怔'],
    fear: ['不要过来', '害怕', '发抖', '颤抖', '恐惧', '别过来'],
    excited: ['快看', '你看', '来啊', '冲', '上啊'],
};

function stripEmotionTags(text) {
    return String(text || '').replace(new RegExp(EMOTION_TAG.source, 'gi'), '');
}

function detectEmotion(line, context) {
    const all = String(context || '') + ' ' + String(line || '');
    const tag = all.match(EMOTION_TAG);
    if (tag) {
        const raw = String(tag[1]).toLowerCase();
        const emotion = EMOTION_ALIAS[raw] || raw;
        if (!emotion || emotion === 'neutral') return null;
        return { emotion, scale: 4 };
    }
    const scores = {};
    for (const emotion of Object.keys(EMOTION_WORDS)) {
        scores[emotion] = EMOTION_WORDS[emotion].reduce((n, word) => n + (all.includes(word) ? 1 : 0), 0);
    }
    if ((String(line).match(/[!！]/g) || []).length >= 2) { scores.angry += 1; scores.happy += 1; }
    if ((String(line).match(/…|\.\.\./g) || []).length >= 1) scores.sad += 1;
    let best = null;
    let bestScore = 0;
    for (const emotion of Object.keys(scores)) {
        if (scores[emotion] > bestScore) { best = emotion; bestScore = scores[emotion]; }
    }
    if (!best || bestScore < 2) return null;
    return { emotion: best, scale: Math.min(5, 2 + bestScore) };
}

function surroundingText(quote) {
    try {
        const block = quote.closest('p') || quote.parentElement;
        if (!block) return '';
        const full = String(block.textContent || '');
        const self = String(quote.textContent || '');
        const at = self ? full.indexOf(self) : -1;
        const before = at > 0 ? full.slice(0, at) : full;
        return before.slice(-60);
    } catch (error) { return ''; }
}

function cleanLine(text) {
    return stripEmotionTags(String(text || ''))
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
    const emotion = detectEmotion(line, surroundingText(quote));
    window.__tapSpeakPendingEmotion = emotion ? Object.assign({ at: Date.now() }, emotion) : null;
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
    const pending = window.__tapSpeakPendingEmotion;
    const usableEmotion = pending && pending.emotion && Date.now() - pending.at < 8000 ? pending : null;
    let emotionAdded = false;
    let before = '';
    if (url.includes(TTS_BACKEND)) {
        before = String(payload.voice_speaker || '');
        if (!VOICE_IDS.has(before)) payload.voice_speaker = wanted;
        if (Number(payload.speed) !== speed) {
            // 保持 provider 原来的类型（它发字符串 "-2" 就回字符串）
            payload.speed = typeof payload.speed === 'string' ? String(speed) : speed;
            console.log('[tap-speak] speed 已校正为 ' + payload.speed);
        }
        if (usableEmotion) {
            payload.emotion = usableEmotion.emotion;
            payload.emotion_scale = usableEmotion.scale;
            emotionAdded = true;
            window.__tapSpeakPendingEmotion = null;
        }
        window.__tapSpeakLastTTS = {
            speaker: payload.voice_speaker,
            speed: payload.speed,
            resource: payload.resource_id,
            emotion: payload.emotion || null,
            emotion_scale: payload.emotion_scale || null,
            text: String(payload.text || '').slice(0, 40),
            at: Date.now(),
        };
    } else if (url.includes(TTS_HOST) && payload.req_params) {
        before = String(payload.req_params.speaker || '');
        if (!VOICE_IDS.has(before)) payload.req_params.speaker = wanted;
        const audio = payload.req_params.audio_params;
        if (audio && typeof audio === 'object' && Number(audio.speech_rate) !== speed) audio.speech_rate = speed;
        if (usableEmotion) {
            payload.req_params.emotion = usableEmotion.emotion;
            payload.req_params.emotion_scale = usableEmotion.scale;
            emotionAdded = true;
            window.__tapSpeakPendingEmotion = null;
        }
    } else {
        return init;
    }
    const after = url.includes(TTS_BACKEND) ? payload.voice_speaker : payload.req_params.speaker;
    if (before !== after) console.log('[tap-speak] speaker 已纠正：' + (before || '空') + ' -> ' + after);
    if (emotionAdded) console.log('[tap-speak] 情绪 ' + payload.emotion + ' scale=' + payload.emotion_scale);
    return Object.assign({}, init, { body: JSON.stringify(payload), __tapSpeakEmotionAdded: emotionAdded });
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
        const originalInit = init;
        let emotionAdded = false;
        try {
            const url = typeof input === 'string' ? input : (input && input.url) || '';
            if (url.includes(TTS_BACKEND) || url.includes(TTS_HOST)) {
                if (init && typeof init.body === 'string') {
                    init = fixPayload(url, init);
                    emotionAdded = Boolean(init.__tapSpeakEmotionAdded);
                } else {
                    console.log('[tap-speak] 请求体不是字符串，跳过了校正（可能用了 Request 对象）');
                }
            }
        } catch (error) { console.warn('[tap-speak] guard', error); }
        let response = await original(input, init);
        // 兜底：后端若严格校验、拒绝未知字段，就去掉情绪重发一次，保证还能出声
        if (emotionAdded && response && response.ok === false) {
            console.warn('[tap-speak] 带情绪参数被拒绝，回退为不带情绪重试');
            response = await original(input, originalInit);
        }
        return response;
    };
    window.__tapSpeakGuardInstalled = true;
}

installTTSGuard();
syncSpeedOnLoad();
setTimeout(syncSpeedOnLoad, 3000);

export async function onActivate() { bind(); installTTSGuard(); syncSpeedOnLoad(); }
export async function onEnable() { bind(); installTTSGuard(); syncSpeedOnLoad(); }
