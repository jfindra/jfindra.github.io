// ── Vim-style portfolio logic ────────────────────────────────
// Implements: tildes below EOF, live statusline, buffer-tab
// tracking, and real vim-ish keybindings (j/k, gg/G, Ctrl-d/u,
// :commands, i/Esc, ? help).

const $  = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];

// ── Footer year ──────────────────────────────────────────────
const yearEl = document.getElementById('year');
if (yearEl) yearEl.textContent = new Date().getFullYear();

// ── Line height (used for j/k scrolling) ─────────────────────
const firstLine = document.querySelector('.ln');
function lineHeight() {
    if (!firstLine) return 24;
    return firstLine.getBoundingClientRect().height || 24;
}

// ── Statusline: position + percentage ────────────────────────
const slPct = document.getElementById('sl-pct');
const slPos = document.getElementById('sl-pos');
const lines = $$('.ln');

function currentLineNumber() {
    const mid = window.scrollY + window.innerHeight / 2;
    let n = 1;
    for (let i = 0; i < lines.length; i++) {
        if (lines[i].offsetTop <= mid) n = i + 1;
        else break;
    }
    return n;
}

let ticking = false;
function updateStatusline() {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => {
        ticking = false;
        const total = document.documentElement.scrollHeight - window.innerHeight;
        const pct = total > 0 ? Math.round(window.scrollY / total * 100) : 0;
        slPct.textContent = pct === 0 ? 'Top' : (pct >= 99 ? 'Bot' : pct + '%');
        slPos.textContent = currentLineNumber() + ':' + 1;
        updateActiveTab();
    });
}
window.addEventListener('scroll', updateStatusline, { passive: true });

// ── Active buffer tab tracking ───────────────────────────────
const tabs = $$('#tabline .tab');
const sections = $$('section[id]');

function activateTab(id) {
    tabs.forEach((t) =>
        t.classList.toggle('active', t.dataset.section === id)
    );
}

function updateActiveTab() {
    const doc = document.documentElement;
    const max = doc.scrollHeight - window.innerHeight;

    // at the very bottom, the last section is the active one
    if (max > 0 && window.scrollY >= max - 4) {
        activateTab(sections[sections.length - 1].id);
        return;
    }

    // otherwise: section containing the viewport's center line
    const center = window.scrollY + window.innerHeight / 2;
    let current = sections[0];
    for (const s of sections) {
        if (s.offsetTop <= center) current = s;
    }
    activateTab(current.id);
}

// ── Section scrolling (tabs + number keys) ───────────────────
// Sections at the end of the buffer can never reach the top of
// the viewport, so short sections are centered instead — that
// always works, no matter how little room is left to scroll.
function gotoSection(id) {
    const s = document.getElementById(id);
    if (!s) return;
    s.scrollIntoView({
        behavior: 'smooth',
        block: s.offsetHeight < window.innerHeight * 0.9 ? 'center' : 'start',
    });
    activateTab(id);
}

tabs.forEach((t) =>
    t.addEventListener('click', (e) => {
        e.preventDefault();
        gotoSection(t.dataset.section);
    })
);

// ── Modes & command line ─────────────────────────────────────
const modeEl = document.getElementById('mode');
const cmdline = document.getElementById('cmdline');
const cmdText = document.getElementById('cmd-text');
const help = document.getElementById('help');

let mode = 'NORMAL';        // NORMAL | INSERT | CMD
let cmdBuffer = '';
let lastKey = '';
let lastKeyTime = 0;

function setMode(m) {
    mode = m;
    modeEl.textContent = m === 'CMD' ? 'NORMAL' : m;
    modeEl.className = 'mode-' + (m === 'CMD' ? 'normal' : m.toLowerCase());
    cmdline.classList.toggle('cmd-active', m === 'CMD');
}

function showMsg(text, kind) {
    cmdText.className = kind || '';
    cmdText.textContent = text;
    clearTimeout(showMsg.timer);
    showMsg.timer = setTimeout(() => {
        if (mode !== 'CMD') cmdText.textContent = '';
    }, 4000);
}

function exitCmd() {
    cmdBuffer = '';
    cmdText.textContent = '';
    cmdText.className = '';
    setMode('NORMAL');
}

function runCommand(raw) {
    const cmd = raw.trim();
    switch (cmd) {
        case 'w':
            showMsg("E45: 'readonly' option is set (add ! to override)", 'error');
            break;
        case 'w!':
            showMsg('E212: Can\u2019t open file for writing: permission denied', 'error');
            break;
        case 'wq':
        case 'x':
            showMsg("E45: 'readonly' option is set (add ! to override)", 'error');
            break;
        case 'q':
            showMsg('E37: No write since last change (add ! to override)', 'error');
            break;
        case 'q!':
        case 'qa!':
            showMsg('This isn\u2019t real vim — nothing to quit :)', 'info');
            break;
        case 'help':
        case 'h':
            help.hidden = false;
            showMsg('help.txt [help] \u2014 press ? to close', 'info');
            break;
        case 'whoami':
            showMsg('bc. J\u00e1n Findra — CS student & quality engineer', 'info');
            break;
        case 'version':
        case 'ver':
            showMsg('findra.md \u2014 committed ' + new Date().getFullYear(), 'info');
            break;
        default:
            showMsg('E492: Not an editor command: ' + cmd, 'error');
    }
    exitCmd();
}

// ── Scrolling helpers ────────────────────────────────────────
function scrollLines(n) { window.scrollBy({ top: n * lineHeight(), behavior: 'auto' }); }
function scrollHalfPage(sign) { window.scrollBy({ top: sign * window.innerHeight * 0.5, behavior: 'auto' }); }
function goTo(target) { window.scrollTo({ top: target, behavior: 'smooth' }); }
function sectionIndex(i) {
    if (sections[i - 1]) gotoSection(sections[i - 1].id);
}

// ── Keybindings ──────────────────────────────────────────────
window.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) {
        if (e.ctrlKey && !e.metaKey && !e.altKey) {
            const key = e.key.toLowerCase();
            if (key === 'd') { e.preventDefault(); scrollHalfPage(1); }
            else if (key === 'u') { e.preventDefault(); scrollHalfPage(-1); }
        }
        return;
    }

    // command mode: capture everything
    if (mode === 'CMD') {
        e.preventDefault();
        if (e.key === 'Escape') { exitCmd(); return; }
        if (e.key === 'Enter') { runCommand(cmdBuffer); return; }
        if (e.key === 'Backspace') {
            cmdBuffer = cmdBuffer.slice(0, -1);
            cmdText.textContent = ':' + cmdBuffer;
            return;
        }
        if (e.key.length === 1) {
            cmdBuffer += e.key;
            cmdText.textContent = ':' + cmdBuffer;
        }
        return;
    }

    // insert mode: only Esc does anything
    if (mode === 'INSERT') {
        if (e.key === 'Escape') setMode('NORMAL');
        return;
    }

    switch (e.key) {
        case 'j': scrollLines(3); break;
        case 'k': scrollLines(-3); break;
        case 'G': goTo(document.documentElement.scrollHeight); break;
        case 'g':
            if (lastKey === 'g' && Date.now() - lastKeyTime < 600) goTo(0);
            break;
        case 'i': setMode('INSERT'); break;
        case ':':
            e.preventDefault();
            cmdBuffer = '';
            cmdText.textContent = ':';
            setMode('CMD');
            break;
        case '?':
            help.hidden = !help.hidden;
            break;
        case 'Escape':
            help.hidden = true;
            setMode('NORMAL');
            break;
        case '1': case '2': case '3':
        case '4': case '5': case '6':
            sectionIndex(+e.key);
            break;
    }

    lastKey = e.key;
    lastKeyTime = Date.now();
});

// ── Click outside help closes it ─────────────────────────────
document.addEventListener('click', (e) => {
    if (!help.hidden && !help.contains(e.target)) help.hidden = true;
});

// ── Initial paint (after all definitions) ────────────────────
updateStatusline();
