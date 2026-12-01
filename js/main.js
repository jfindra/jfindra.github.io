// ── Vim-style portfolio logic ────────────────────────────────
// Implements: live statusline, buffer-tab tracking, and vim-ish
// keybindings (hjkl, w/b/e, 0/^/$, gg/G, zz/zt/zb, Ctrl-d/u,
// :commands, ? help) around a real vim-like cursor that moves
// through the buffer — see the cursor section below.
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

let ticking = false;
function updateStatusline() {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => {
        ticking = false;
        const total = document.documentElement.scrollHeight - window.innerHeight;
        const pct = total > 0 ? Math.round(window.scrollY / total * 100) : 0;
        slPct.textContent = pct === 0 ? 'Top' : (pct >= 99 ? 'Bot' : pct + '%');
        slPos.textContent = (cursor.line + 1) + ':' + (cursor.col + 1);
        updateActiveTab();
    });
}
window.addEventListener('scroll', updateStatusline, { passive: true });

// ── Vim-style cursor ─────────────────────────────────────────
// A block cursor that lives in the buffer like real vim: it has
// a (line, col) position moved by motions (hjkl, w/b/e, 0/^/$,
// gg/G), a sticky desired column for j/k (vim's curswant), and
// the viewport only scrolls the minimum needed to keep it
// visible (1 line of scrolloff). Clicking a line places the
// cursor, like 'set mouse=a'.

const cursorEl = document.createElement('span');
cursorEl.className = 'cursor';
cursorEl.setAttribute('aria-hidden', 'true');
document.body.appendChild(cursorEl);

// desired = the column j/k return to ($ sets it to Infinity)
const cursor = { line: 0, col: 0, desired: 0 };

function maxCol(i) {
    const t = lines[i] ? lines[i].textContent : '';
    return t.length ? t.length - 1 : 0;
}

function firstNonBlank(i) {
    const t = lines[i] ? lines[i].textContent : '';
    const m = t.search(/\S/);
    return m < 0 ? 0 : m;
}

// resolve a column to a {node, offset} inside the line's text
function locate(el, col) {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let remaining = col;
    let node = walker.nextNode();
    while (node) {
        const len = node.textContent.length;
        if (remaining <= len) return { node, offset: remaining };
        remaining -= len;
        node = walker.nextNode();
    }
    return null; // empty line
}

function updateCursor() {
    const el = lines[cursor.line];
    if (!el) return;
    cursor.col = Math.min(cursor.col, maxCol(cursor.line));
    const pos = locate(el, cursor.col);
    let x, y, w, h;
    if (pos) {
        const range = document.createRange();
        range.setStart(pos.node, pos.offset);
        range.setEnd(pos.node, Math.min(pos.offset + 1, pos.node.textContent.length));
        const r = range.getBoundingClientRect();
        x = r.left; y = r.top;
        w = r.width  || measureCharWidth();
        h = r.height || lineHeight();
    } else {
        const r  = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        x = r.left + (parseFloat(cs.paddingLeft) || 0);
        y = r.top;
        w = measureCharWidth();
        h = lineHeight();
    }
    cursorEl.style.left   = (x + window.scrollX) + 'px';
    cursorEl.style.top    = (y + window.scrollY) + 'px';
    cursorEl.style.width  = w + 'px';
    cursorEl.style.height = h + 'px';
}

// scroll the minimum amount needed to keep the cursor on screen
function ensureCursorVisible(behavior) {
    const el = lines[cursor.line];
    if (!el) return;
    const r   = el.getBoundingClientRect();
    const top = $('#tabline').offsetHeight + 6;
    const bot = cmdline.getBoundingClientRect().top;
    const m   = lineHeight(); // scrolloff: 1 line
    let dy = 0;
    if (r.top < top + m) dy = r.top - top - m;
    else if (r.bottom > bot - m) dy = r.bottom - bot + m;
    // 'instant' (not 'auto') — CSS sets html{scroll-behavior:smooth},
    // and vim scrolls the viewport instantly while the cursor moves
    if (dy) window.scrollBy({ top: dy, behavior: behavior || 'instant' });
}

function afterCursorMove(behavior) {
    updateCursor();
    ensureCursorVisible(behavior);
    updateStatusline();
}

function setCursor(line, col, behavior) {
    cursor.line = Math.max(0, Math.min(lines.length - 1, line));
    if (col !== undefined) { cursor.col = col; cursor.desired = col; }
    afterCursorMove(behavior);
}

function moveVert(dir) {
    const n = Math.max(0, Math.min(lines.length - 1, cursor.line + dir));
    cursor.line = n;
    cursor.col = Math.min(cursor.desired, maxCol(n)); // sticky column
    afterCursorMove();
}

// ── Word motions (w/b/e — cross lines, like vim) ─────────────
// word chars = letters (incl. accented), digits, underscore — close
// to vim's default 'iskeyword'
const charClass = (c) => (/\s/.test(c) ? 0 : (/[\p{L}\p{N}_]/u.test(c) ? 1 : 2));

function nextWordFrom(text, i) {
    let p = Math.max(0, i);
    if (i >= 0 && p < text.length && charClass(text[p]) !== 0) {
        const c = charClass(text[p]);
        while (p < text.length && charClass(text[p]) === c) p++;
    }
    while (p < text.length && charClass(text[p]) === 0) p++;
    return p < text.length ? p : -1;
}

function prevWordFrom(text, i) {
    let p = Math.min(i, text.length) - 1;
    while (p >= 0 && charClass(text[p]) === 0) p--;
    if (p < 0) return -1;
    const c = charClass(text[p]);
    while (p > 0 && charClass(text[p - 1]) === c) p--;
    return p;
}

function endWordFrom(text, i) {
    let p = i + 1;
    while (p < text.length && charClass(text[p]) === 0) p++;
    if (p >= text.length) return -1;
    const c = charClass(text[p]);
    while (p + 1 < text.length && charClass(text[p + 1]) === c) p++;
    return p;
}

function moveWordForward() {
    let li  = cursor.line;
    let hit = nextWordFrom(lines[li].textContent, cursor.col);
    while (hit < 0 && ++li < lines.length) hit = nextWordFrom(lines[li].textContent, -1);
    if (hit >= 0) setCursor(li, hit);
}

function moveWordBackward() {
    let li  = cursor.line;
    let hit = prevWordFrom(lines[li].textContent, cursor.col);
    while (hit < 0 && --li >= 0) hit = prevWordFrom(lines[li].textContent, lines[li].textContent.length);
    if (hit >= 0) setCursor(li, hit);
}

function moveWordEnd() {
    let li  = cursor.line;
    let hit = endWordFrom(lines[li].textContent, cursor.col);
    while (hit < 0 && ++li < lines.length) hit = endWordFrom(lines[li].textContent, -1);
    if (hit >= 0) setCursor(li, hit);
}

// zz / zt / zb — center / top / bottom the cursor line
function scrollCursorLine(where) {
    const el = lines[cursor.line];
    if (!el) return;
    const r   = el.getBoundingClientRect();
    const top = $('#tabline').offsetHeight + 8;
    const bot = cmdline.getBoundingClientRect().top - 8;
    let dy;
    if (where === 't')      dy = r.top - top;
    else if (where === 'b') dy = r.bottom - bot;
    else                    dy = (r.top + r.bottom) / 2 - (top + bot) / 2;
    if (dy) window.scrollBy({ top: dy, behavior: 'smooth' });
}

// click a line to place the cursor (like 'set mouse=a')
document.addEventListener('click', (e) => {
    const ln  = e.target.closest ? e.target.closest('.ln') : null;
    const idx = ln ? lines.indexOf(ln) : -1;
    if (idx < 0) return;
    let col  = 0;
    let node = null;
    let off  = 0;
    if (document.caretPositionFromPoint) {
        const p = document.caretPositionFromPoint(e.clientX, e.clientY);
        if (p && ln.contains(p.offsetNode)) { node = p.offsetNode; off = p.offset; }
    } else if (document.caretRangeFromPoint) {
        const r = document.caretRangeFromPoint(e.clientX, e.clientY);
        if (r && ln.contains(r.startContainer)) { node = r.startContainer; off = r.startOffset; }
    }
    if (node && node.nodeType === Node.TEXT_NODE) {
        const walker = document.createTreeWalker(ln, NodeFilter.SHOW_TEXT);
        for (let n = walker.nextNode(); n; n = walker.nextNode()) {
            if (n === node) { col += off; break; }
            col += n.textContent.length;
        }
    }
    setCursor(idx, Math.min(col, maxCol(idx)));
});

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
    // the cursor follows into the section's first line
    const first = s.querySelector('.ln');
    const idx = first ? lines.indexOf(first) : -1;
    if (idx >= 0) {
        cursor.line = idx;
        cursor.col = 0;
        cursor.desired = 0;
        updateCursor();
    }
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
    cursor.line = Math.min(cursor.line, lines.length - 1);
    updateCursor();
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

let mode = 'NORMAL';        // NORMAL | CMD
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
    // leave CMD mode first — the result message must survive exitCmd()
    // clearing the prompt, so showMsg() has to run after it
    exitCmd();
    if (!cmd) return; // ':\n' is a silent no-op, like real vim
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
}

// ── Scrolling helpers ────────────────────────────────────────
// Ctrl-d/u: move the cursor half a page, viewport follows
function halfPage(sign) {
    const n = Math.max(1, Math.round(window.innerHeight / lineHeight() / 2));
    cursor.line = Math.max(0, Math.min(lines.length - 1, cursor.line + sign * n));
    cursor.col = Math.min(cursor.desired, maxCol(cursor.line));
    afterCursorMove();
}
function sectionIndex(i) {
    if (sections[i - 1]) gotoSection(sections[i - 1].id);
}

// ── Keybindings ──────────────────────────────────────────────
window.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) {
        if (e.ctrlKey && !e.metaKey && !e.altKey) {
            const key = e.key.toLowerCase();
            if (key === 'd') { e.preventDefault(); halfPage(1); }
            else if (key === 'u') { e.preventDefault(); halfPage(-1); }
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

    let seq = false; // a multi-key sequence (gg, zz…) just completed

    switch (e.key) {
        case 'h': setCursor(cursor.line, Math.max(0, cursor.col - 1)); break;
        case 'j': moveVert(1); break;
        case 'k': moveVert(-1); break;
        case 'l': setCursor(cursor.line, Math.min(maxCol(cursor.line), cursor.col + 1)); break;
        case 'w': moveWordForward(); break;
        case 'b':
            if (lastKey === 'z' && Date.now() - lastKeyTime < 600) { scrollCursorLine('b'); seq = true; }
            else moveWordBackward();
            break;
        case 'e': moveWordEnd(); break;
        case '0': setCursor(cursor.line, 0); break;
        case '^': setCursor(cursor.line, firstNonBlank(cursor.line)); break;
        case '$':
            cursor.desired = Infinity; // like vim: $ sticks across j/k
            cursor.col = maxCol(cursor.line);
            afterCursorMove();
            break;
        case 'G':
            setCursor(lines.length - 1, Math.min(cursor.desired, maxCol(lines.length - 1)), 'smooth');
            break;
        case 'g':
            if (lastKey === 'g' && Date.now() - lastKeyTime < 600) {
                setCursor(0, Math.min(cursor.desired, maxCol(0)), 'smooth');
                seq = true;
            }
            break;
        case 'z':
            if (lastKey === 'z' && Date.now() - lastKeyTime < 600) { scrollCursorLine('c'); seq = true; }
            break;
        case 't':
            if (lastKey === 'z' && Date.now() - lastKeyTime < 600) { scrollCursorLine('t'); seq = true; }
            break;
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

    lastKey    = seq ? '' : e.key;
    lastKeyTime = Date.now();
});

// ── Click outside help closes it ─────────────────────────────
document.addEventListener('click', (e) => {
    if (!help.hidden && !help.contains(e.target)) help.hidden = true;
});

// ── Initial paint ────────────────────────────────────────────
// vim opens a file with the cursor on 1:1
cursor.line = 0;
cursor.col = 0;
cursor.desired = 0;
updateCursor();
updateStatusline();
