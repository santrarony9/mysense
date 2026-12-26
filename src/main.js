import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import {
  EVIDENCES,
  AWARDS,
  MY_CIRCLE,
  HERO_TEXT,
  HERO_KERN,
  TITLE_KERN,
  CRYSTAL_ASSETS,
} from './data.js';
import { createCrystalRenderer } from './crystalEngine.js';
import { createScrollController } from './controller.js';

if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
if (!window.location.hash) window.scrollTo(0, 0);

const esc = (s) =>
  String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const pad2 = (n) => String(n).padStart(2, '0');

function renderSplitWords(text) {
  return text
    .split(/(\s+)/)
    .map((tok) => {
      if (!tok) return '';
      if (/^\s+$/.test(tok)) return tok;
      const chars = Array.from(tok)
        .map((ch) => `<span class="fx-c">${esc(ch)}</span>`)
        .join('');
      return `<span class="fx-w">${chars}</span>`;
    })
    .join('');
}

function renderKernTitle(text) {
  const chars = Array.from(text);
  let out = '';
  let buf = '';
  const flush = () => {
    if (buf) {
      out += `<span class="fx-w">${buf}</span>`;
      buf = '';
    }
  };
  chars.forEach((ch, idx) => {
    if (ch === ' ') {
      flush();
      out += ' ';
      return;
    }
    const k = TITLE_KERN[(ch + (chars[idx + 1] || '')).toUpperCase()] || 0;
    const st = k ? ` style="margin-right:${k}em"` : '';
    buf += `<span class="fx-c"${st}>${esc(ch)}</span>`;
  });
  flush();
  return out;
}

function renderHeroMarquee() {
  return [0, 1]
    .map((copyIdx) => {
      let ci = 0;
      const inner = HERO_TEXT.map((seg) => {
        const chars = Array.from(seg.t);
        const spans = chars
          .map((ch, idx) => {
            const kKey = (seg.it ? 'i:' : '') + ch + (chars[idx + 1] || '');
            const k = HERO_KERN[kKey] || 0;
            const cOut = ch === ' ' ? '&nbsp;' : esc(ch);
            return `<span class="fx-c" style="--ci:${ci++};--k:${k}em">${cOut}</span>`;
          })
          .join('');
        return seg.it ? `<em class="a13b-it">${spans}</em>` : `<span>${spans}</span>`;
      }).join('');
      return `<span class="a7-nl a13b-cp"><span class="fx-w" data-nl="${copyIdx}" data-bd="r">${inner}</span></span>`;
    })
    .join('');
}

function renderApp() {
  const app = document.getElementById('app');
  const totalAwards = AWARDS.reduce((s, a) => s + a.count, 0);

  const myCircleHtml = MY_CIRCLE.map(
    (d) => `
      <li data-my-circle-row>
        <span class="t" data-frost style="--d:0.04"><span data-bdt>${renderSplitWords(d.t)}</span></span>
        <span class="d" data-frost style="--d:0.12">${esc(d.d)}</span>
      </li>`
  ).join('');

  const evidencesHtml = EVIDENCES.map((ev, i) => {
    const href = `#${esc(ev.slug)}`;
    const ctaText = ev.ctaLabel.replace(/\s*→\s*$/, '');
    return `
      <article class="a12-work" data-work="${i}" data-evidence-id="${esc(ev.id)}" aria-label="${esc(ev.title)}">
        <div class="a12-wtext">
          <span class="aw-label a12-wk" data-bdt>${esc(ev.category)}</span>
          <h3 class="a12-wt" data-bdt>
            <a class="a12-wt-link" href="${href}" data-evidence-slug="${esc(ev.slug)}">${renderKernTitle(ev.title)}</a>
          </h3>
          <dl class="a12-wmeta" data-bdt>
            <dt>Scope</dt><dd>${esc(ev.meta?.scope || 'Evidence Synthesis')}</dd>
            <dt>Updated</dt><dd>${esc(ev.meta?.cadence || '2026')}</dd>
          </dl>
          ${ev.summary ? `<p class="a12-wsum" data-bdt>${esc(ev.summary)}</p>` : ''}
          <a class="a12-wopen" href="${href}" data-bdp data-evidence-slug="${esc(ev.slug)}">
            <span class="ul">${esc(ctaText)}</span> <span aria-hidden="true" class="a12-warr">→</span>
          </a>
        </div>
        <a class="a12-plate a7-img" href="${href}" data-limg data-evidence-slug="${esc(ev.slug)}" aria-label="${esc(`Explore ${ev.title}`)}">
          ${
            ev.banner
              ? `<img src="${esc(ev.banner)}" alt="${esc(ev.title)}" decoding="async" />`
              : `<span class="a12-plate-empty" aria-hidden="true"><span class="aw-label">${esc(ev.index)} / ${pad2(EVIDENCES.length)}</span><span class="a12-plate-empty-title">${esc(ev.title)}</span></span>`
          }
        </a>
      </article>`;
  }).join('');

  const awardsHtml = AWARDS.map((a, i) => {
    const prev = i ? AWARDS[i - 1] : null;
    const showYear = !prev || prev.year !== a.year;
    const showProj = showYear || prev.project !== a.project;
    return `
      <li class="a12-rrow${showProj && i ? ' g' : ''}" data-cert-idx="${i}" data-frost tabindex="0" role="button" aria-label="${esc(`${a.year}, ${a.project}: ${a.org}, ${a.award}`)}" style="--d:${(i * 0.045).toFixed(3)}">
        <span class="y">${showYear ? esc(a.year) : ''}</span>
        <span class="p"${showProj ? ` data-y="${esc(a.year)}"` : ''}>${showProj ? esc(a.project) : ''}</span>
        <span class="org">${esc(a.org)}</span>
        <span class="hn">${esc(a.award)}</span>
      </li>`;
  }).join('');

  app.innerHTML = `
    <div class="aw a7" id="aw-root">
      <div class="a7-sky" data-sky aria-hidden="true"></div>
      <div class="a7-lines aw-grid" data-lines aria-hidden="true">${'<i></i>'.repeat(12)}</div>
      <div class="a7-grain" aria-hidden="true"></div>

      <div class="a12-ring a12-ring-b" data-ringb aria-hidden="true"></div>
      <canvas class="a7-canvas" id="crystal-canvas" aria-hidden="true"></canvas>
      <div class="a12-ring a12-ring-f" data-ringf aria-hidden="true"></div>

      <section class="a12-hero" id="hero" data-hero12 aria-label="Introduction">
        <span id="top" class="aw-anchor" style="top:0"></span>
        <div class="hero-sticky-stage" data-hero-stage>
          <canvas class="hero-bg-canvas" data-hero-bg-canvas aria-hidden="true"></canvas>
          <div class="hero-ui" data-hero-ui>
            <h1 class="a12-name a13b-mq" data-name aria-label="My Sense Circle">
              <span class="a13b-track" data-mq aria-hidden="true">${renderHeroMarquee()}</span>
            </h1>
            <div class="aw-grid aw-label a12-meta a7-fade" data-bdt>
              <span>Evidence-Led Health Circle</span>
              <span class="aw-dim">Science · Clinicians<br />Peers · Lifelong Health</span>
            </div>
            <div class="a12-hint aw-label a7-fade">
              <button type="button" class="k a12-hk-s" id="scroll-explore-btn">
                <i class="a12-mouse" aria-hidden="true"><i></i></i>
                <span>Scroll to explore</span>
              </button>
            </div>
            <a class="a12-x aw-label aw-u a7-fade" href="#" target="_blank" rel="noopener noreferrer">X ↗</a>
          </div>
        </div>
      </section>

      <section class="a12-about" data-about12 aria-label="About">
        <span id="about" class="aw-anchor" style="top:0"></span>
        <div class="about-sticky-stage" data-about-sticky>
          <video
            class="about-bg-video"
            data-about-video
            width="1920"
            height="1080"
            autoplay
            muted
            loop
            playsinline
            preload="none"
            poster="assets/about-ocean-poster.webp"
            aria-hidden="true"
          >
            <source data-src="assets/about-ocean.webm" type="video/webm" />
            <source data-src="assets/about-ocean.mp4" type="video/mp4" />
          </video>
          <div class="about-glass-card" data-about-card>
            <div class="about-glass-card__body">
              <h2 class="about-glass-card__headline">
                <span class="about-glass-card__line about-glass-card__line--light">A calm,</span>
                <span class="about-glass-card__line"><strong>evidence-led</strong> <em>oasis</em></span>
                <span class="about-glass-card__line">for lifelong</span>
                <span class="about-glass-card__line">health —</span>
              </h2>
              <p class="about-glass-card__subcopy">
                Where science, clinicians, and peers come together without the noise, products, or paid hype.
              </p>
            </div>
            <div class="about-glass-card__actions">
              <button type="button" class="about-glass-card__cta" data-about-cta>
                <span>Explore more</span>
                <span class="about-glass-card__cta-arrow" aria-hidden="true">&rarr;</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      <section class="my-circle-section" id="my-circle" data-section="my-circle" data-my-circle aria-label="My Circle">
        <ol class="my-circle-list">${myCircleHtml}</ol>
      </section>

      <section class="a12-works" id="evidences" data-works12 aria-label="Evidences" style="height:${130 + (EVIDENCES.length - 1) * 100}vh">
        <div class="a12-wpin">
          <div class="aw-grid aw-label a12-head a12-whead">
            <span class="aw-r" data-wcount>01 / ${pad2(EVIDENCES.length)}</span>
          </div>
          <div class="a12-track" data-wtrack>${evidencesHtml}</div>
        </div>
      </section>

      <section class="a7-my-sense a7-night a12-my-sense" id="my-sense" data-section="my-sense" data-my-sense aria-label="My Sense" style="height:300vh">
        <div class="my-sense-pin" data-my-sense-pin></div>
      </section>

      <section class="a12-rec a7-night" id="recognition" data-rec aria-label="Awards">
        <div class="aw-grid aw-label a12-head" data-rv><span>(05) Awards</span></div>
        <p class="a12-rnum" data-rnum aria-label="${totalAwards} awards">${pad2(totalAwards)}</p>
        <div class="aw-grid a12-rin">
          <ul class="a12-rtab" data-rtab data-notrail aria-label="Awards">${awardsHtml}</ul>
        </div>
      </section>

      <section class="a12-ct" id="contact" data-ct aria-label="Contact">
        <div class="aw-grid aw-label a12-head" data-rv><span>(06) Contact</span></div>
        <h2 class="a12-hello" data-hello aria-label="Say hello">
          <span class="a12-hl" data-frost><span data-bd="r"><span class="fx-w"><span class="fx-c a12-k" style="--k:0.017em">S</span><span class="fx-c">a</span><span class="fx-c">y</span></span></span></span>
          <span class="a12-hl" data-frost style="--d:0.1"><span data-bd="r"><span class="fx-w"><span class="fx-c">h</span><span class="fx-c a12-k" style="--k:0.011em">e</span><span class="fx-c a12-k" style="--k:0.02em">l</span><span class="fx-c">l</span><span class="fx-c">o</span><span class="fx-c">.</span></span></span></span>
        </h2>
        <div class="aw-grid a7-ctl">
          <div class="c1" data-rv><a class="a7-big" href="mailto:hello@sensehealthcircle.org"><span class="ul">Send an email</span> ↗</a></div>
          <div class="c2" data-rv style="--d:0.08">
            <span class="aw-label aw-dim">Elsewhere</span>
            <a class="aw-u aw-label" href="#" target="_blank" rel="noopener noreferrer" style="justify-self:start">X ↗</a>
          </div>
        </div>
        <footer class="aw-grid aw-label a7-foot">
          <span class="aw-dim">© 2026 My Sense Circle</span>
          <a class="aw-u aw-r" href="#top" id="back-to-top">Back to top ↑</a>
        </footer>
      </section>
    </div>`;
}

renderApp();

const rootEl = document.getElementById('aw-root');
const canvasEl = document.getElementById('crystal-canvas');

// Mobile menu
const mobileMenu = document.getElementById('mobile-menu');
const mobileBtn = document.getElementById('mobile-menu-btn');
const mobileList = document.getElementById('aw-menu-list');
function setMenuOpen(open) {
  mobileMenu?.classList.toggle('open', open);
  mobileBtn?.setAttribute('aria-expanded', String(open));
  mobileList?.setAttribute('aria-hidden', String(!open));
  mobileList?.querySelectorAll('button').forEach((b) => {
    b.tabIndex = open ? 0 : -1;
  });
}
mobileBtn?.addEventListener('click', () => setMenuOpen(!mobileMenu?.classList.contains('open')));
mobileList?.querySelectorAll('[data-nav]').forEach((btn) => {
  btn.addEventListener('click', () => {
    setMenuOpen(false);
    scrollToTarget(btn.dataset.nav);
  });
});

if (!window.location.hash) window.scrollTo(0, 0);

// Initialize 3D scroll controller (owns Lenis + Hero 2.5D background) + WebGL crystal engine
const controller = createScrollController(rootEl);

function scrollToTarget(target, duration = 0.65) {
  controller.scrollTo(target, duration);
}

document.getElementById('scroll-explore-btn')?.addEventListener('click', () => scrollToTarget('#about', 0.65));
document.getElementById('back-to-top')?.addEventListener('click', (e) => {
  e.preventDefault();
  scrollToTarget('#top', 0.65);
});
let crystalRenderer = null;

async function bootCrystal() {
  try {
    await Promise.race([document.fonts?.ready, new Promise((r) => setTimeout(r, 1800))]);
  } catch {}
  try {
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);
    const gltf = await loader.loadAsync(CRYSTAL_ASSETS.glb);
    let found = null;
    gltf.scene.traverse((obj) => {
      if (!found && obj.isMesh) found = obj.geometry;
    });
    if (found) globalThis.__tbBlock = found;
  } catch (err) {
    console.warn('[crystal] GLB fallback to procedural crystal:', err);
  }
  try {
    crystalRenderer = createCrystalRenderer(rootEl, canvasEl, controller.state);
    rootEl.classList.add('gl');
  } catch (err) {
    console.warn('[crystal] WebGL unavailable:', err);
    rootEl.classList.add('nogl');
  }
}
bootCrystal();

// Evidence Topic click stub (ready for dedicated topic pages)
document.querySelectorAll('[data-evidence-slug]').forEach((el) => {
  el.addEventListener('click', (event) => {
    event.preventDefault();
  });
});

// Award Certificate Preview Modal (click/keyboard, NOT cursor hover!)
function openCertModal(award) {
  const existing = document.querySelector('.cert-modal');
  if (existing) existing.remove();
  const modal = document.createElement('div');
  modal.className = 'cert-modal';
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.setAttribute('aria-label', `${award.project} — ${award.org}: ${award.award}`);
  modal.innerHTML = `
    <div class="cert-modal__card">
      <div class="cert-modal__head">
        <div>
          <div class="aw-label" style="opacity:.65">${esc(award.year)} · ${esc(award.org)}</div>
          <div style="font-size:16px;font-weight:600;margin-top:3px">${esc(award.project)} — ${esc(award.award)}</div>
        </div>
        <button type="button" class="cert-modal__close">Close ✕</button>
      </div>
      <img class="cert-modal__img" src="${esc(award.cert)}" alt="${esc(`${award.project} ${award.award} certificate`)}" />
    </div>
  `;
  document.body.appendChild(modal);
  requestAnimationFrame(() => modal.classList.add('open'));
  const close = () => {
    document.removeEventListener('keydown', onKey);
    modal.classList.remove('open');
    setTimeout(() => modal.remove(), 400);
  };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  modal.querySelector('.cert-modal__close').addEventListener('click', close);
  modal.addEventListener('click', (e) => { if (e.target === modal) close(); });
}

document.querySelectorAll('[data-cert-idx]').forEach((row) => {
  const open = () => {
    const idx = parseInt(row.dataset.certIdx, 10);
    if (AWARDS[idx]) openCertModal(AWARDS[idx]);
  };
  row.addEventListener('click', open);
  row.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      open();
    }
  });
});
