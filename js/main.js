// ── Mobile menu ──────────────────────────────────────────────
function toggleMenu() {
    const menu = document.getElementById('mobile-menu');
    menu.style.display = menu.style.display === 'block' ? 'none' : 'block';
}

// ── Scroll progress bar ───────────────────────────────────────
const progressBar = document.getElementById('scroll-progress');

window.addEventListener('scroll', () => {
    const total = document.documentElement.scrollHeight - window.innerHeight;
    progressBar.style.width = total > 0 ? (window.scrollY / total * 100) + '%' : '0%';
}, { passive: true });

// ── Section observer ──────────────────────────────────────────
// Tracks the active section to:
//   1. Highlight the matching nav link (underline)
//   2. Activate the matching right-side dot
//   3. Switch dots to light palette on dark sections
//   4. Trigger fade-in animation for section content

const navLinks  = document.querySelectorAll('#nav-links a');
const dotLinks  = document.querySelectorAll('#section-dots a');
const dotNav    = document.getElementById('section-dots');
const darkSections = new Set(['hero', 'contact']);

function setActiveSection(id) {
    const href = '#' + id;

    navLinks.forEach(a =>
        a.classList.toggle('active', a.getAttribute('href') === href)
    );
    dotLinks.forEach(a =>
        a.classList.toggle('active', a.getAttribute('href') === href)
    );

    dotNav.classList.toggle('dots-light', darkSections.has(id));
}

const observer = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
        if (!entry.isIntersecting) return;

        const id = entry.target.id;
        setActiveSection(id);

        // Reveal fade-in children
        entry.target.querySelectorAll('.fade-in').forEach(el => {
            el.classList.add('visible');
        });
    });
}, { threshold: 0.45 });

document.querySelectorAll('section[id]').forEach(s => observer.observe(s));

// ── Footer year ───────────────────────────────────────────────
const yearEl = document.getElementById('year');
if (yearEl) yearEl.textContent = new Date().getFullYear();
