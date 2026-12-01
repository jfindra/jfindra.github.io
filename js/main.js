// ── Vim-style portfolio logic ────────────────────────────────
// Implements: live statusline, buffer-tab tracking, and vim-ish
// keybindings (j/k, gg/G, Ctrl-d/u, :commands, i/Esc, ? help).
// Line wrapping is handled by CSS hanging indent (see style.css).

const $  = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];

// ── Footer year ──────────────────────────────────────────────
const yearEl = document.getElementById('year');
if (yearEl) yearEl.textContent = new Date().getFullYear();

// ── Line height (used for j/k scrolling) ─────────────────────
function lineHeight() {
    const ln = document.querySelector('.ln');
    return ln ? (ln.getBoundingClientRect().height || 24) : 24;
}

// ── Statusline: position + percentage ────────────────────────
const slPct = document.getElementById('sl-pct');
const slPos = document.getElementById('sl-pos');
let lines = $$('.ln');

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

// ── Responsive wrapping with real numbered lines ──────────────
// Long logical lines are re-flowed into multiple .ln elements so
// each visual line gets its own number. This is CSS-aware: the
// indent is expressed via --indent on each .ln, so continuation
// rows inherit the same indent class and stay aligned.

const MAX_LINE = 72;
const MIN_CPL  = 16;

const bufferEl = document.getElementById('buffer');
const sectionHTML = sections.map((s) => s.innerHTML);

let wrapped = false;
let lastCpl = null;

function measureCharWidth() {
    const ref = document.querySelector('.ln:not(.t)');
    const cs = getComputedStyle(ref || document.body);
    const probe = document.createElement('span');
    probe.style.visibility = 'hidden';
    probe.style.position = 'absolute';
    probe.style.whiteSpace = 'pre';
    probe.style.fontFamily = cs.fontFamily;
    probe.style.fontSize = cs.fontSize;
    probe.style.fontWeight = cs.fontWeight;
    probe.textContent = '0'.repeat(50);
    document.body.appendChild(probe);
    const w = probe.getBoundingClientRect().width / 50;
    probe.remove();
    return w || 8;
}

function charsPerLine() {
    const ln = document.querySelector('.ln');
    if (!ln) return MAX_LINE;
    const before = getComputedStyle(ln, '::before');
    const gutter = (parseFloat(before.width) || 0) + (parseFloat(before.marginRight) || 0);
    const bcs = getComputedStyle(bufferEl);
    const avail = bufferEl.clientWidth
        - parseFloat(bcs.paddingLeft) - parseFloat(bcs.paddingRight)
        - gutter;
    return Math.max(MIN_CPL, Math.floor(avail / measureCharWidth()));
}

function getIndentChars(el) {
    const v = getComputedStyle(el).getPropertyValue('--indent').trim();
    const n = parseInt(v, 10);
    return Number.isFinite(n) ? n : 0;
}

function tokenize(el) {
    const tokens = [];
    (function walk(node, cls) {
        node.childNodes.forEach((child) => {
            if (child.nodeType === Node.TEXT_NODE) {
                if (child.textContent.length) tokens.push({ text: child.textContent, cls });
            } else if (child.nodeType === Node.ELEMENT_NODE) {
                walk(child, child.getAttribute('class') || cls);
            }
        });
    })(el, '');
    return tokens;
}

function dropDotLeaders(tokens) {
    const out = [];
    let skipNext = false;
    for (const t of tokens) {
        if (/\bdim\b/.test(t.cls) && /^\.{3,}$/.test(t.text)) {
            const prev = out[out.length - 1];
            skipNext = prev ? /\s$/.test(prev.text) : false;
            continue;
        }
        if (skipNext) {
            skipNext = false;
            if (!t.cls && /^\s+$/.test(t.text)) continue;
        }
        out.push(t);
    }
    return out;
}

function splitRows(tokens, cpl) {
    const rows = [[]];
    let len = 0;
    const pad = (t) => (/\btag\b/.test(t.cls) ? 1 : 0);
    for (const t of tokens) {
        let text = t.text;
        while (text.length) {
            const need = text.length + pad(t);
            if (need <= cpl) {
                if (len + need > cpl) { rows.push([]); len = 0; }
                rows[rows.length - 1].push({ cls: t.cls, text });
                len += need;
                text = '';
            } else if (len >= cpl) {
                rows.push([]); len = 0;
            } else {
                const room = cpl - len - pad(t);
                if (room <= 0) { rows.push([]); len = 0; continue; }
                let take = Math.min(room, text.length);
                const brk = text.lastIndexOf(' ', take);
                if (brk > cpl / 3) take = brk + 1;
                rows[rows.length - 1].push({ cls: t.cls, text: text.slice(0, take) });
                len += take + pad(t);
                text = text.slice(take);
                if (text.length) { rows.push([]); len = 0; }
            }
        }
    }
    return rows;
}

function buildRows(el, rows) {
    return rows.map((row) => {
        const node = document.createElement(el.tagName);
        for (const attr of el.attributes) node.setAttribute(attr.name, attr.value);
        if (!row.length) node.classList.add('empty');
        row.forEach((tok) => {
            if (tok.cls) {
                const s = document.createElement('span');
                s.className = tok.cls;
                s.textContent = tok.text;
                node.appendChild(s);
            } else {
                node.appendChild(document.createTextNode(tok.text));
            }
        });
        return node;
    });
}

function restoreSections() {
    sections.forEach((s, i) => { s.innerHTML = sectionHTML[i]; });
}

function refreshLineRefs() {
    lines = $$('.ln');
    updateStatusline();
}

function layout() {
    const baseCpl = charsPerLine();
    if (baseCpl === lastCpl) return;
    lastCpl = baseCpl;

    // no early return — wrapping is desired at all widths (mobile
    // wrapping style applied to desktop as well per user preference)

    restoreSections();
    wrapped = true;
    const dropDots = baseCpl < 50;

    sections.forEach((sec) => {
        [...sec.children].forEach((el) => {
            if (!el.classList.contains('ln')) return;
            if (el.classList.contains('empty')) return;
            // flex headers and links have their own CSS wrapping
            if (el.classList.contains('project-hdr') || el.classList.contains('lnk-line')) return;
            const indent = getIndentChars(el);
            const cpl = Math.max(MIN_CPL, baseCpl - indent);
            let tokens = tokenize(el);
            if (dropDots) tokens = dropDotLeaders(tokens);
            const rows = splitRows(tokens, cpl);
            if (rows.length > 1) el.replaceWith(...buildRows(el, rows));
        });
    });
    refreshLineRefs();
}

let resizeTimer;
window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(layout, 150);
});

function initLayout() { lastCpl = null; layout(); }
initLayout();
if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(initLayout);
    setTimeout(initLayout, 800);
}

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

// ── Initial paint ────────────────────────────────────────────
updateStatusline();
