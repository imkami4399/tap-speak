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
export async function onActivate() { bind(); }
export async function onEnable() { bind(); }
