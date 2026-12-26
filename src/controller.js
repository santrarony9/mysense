import Lenis from 'lenis';
import { MY_CIRCLE } from './data.js';
import { getGridMetrics, createHeroBgRenderer } from './crystalEngine.js';

const clamp = (v, min = 0, max = 1) => Math.min(max, Math.max(min, v));
const lerp = (a, b, t) => a + (b - a) * t;
const damp = (cur, target, speed, dt) => lerp(cur, target, 1 - Math.exp(-speed * dt));
const smoothstep = (e0, e1, x) => {
  const t = clamp((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};
const easeIO = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const smoothCruiseEase = (t) => {
  const x = clamp(t, 0, 1);
  const a = 0.20;
  const b = 0.28;
  const v = 1 / (1 - (a + b) * 0.5);
  if (x < a) {
    return v * (0.5 * x - (a / (2 * Math.PI)) * Math.sin((Math.PI * x) / a));
  }
  const endCruise = 1 - b;
  const afterRampIn = v * (a * 0.5);
  if (x <= endCruise) {
    return afterRampIn + v * (x - a);
  }
  const u = (x - endCruise) / b;
  return afterRampIn + v * (endCruise - a) + v * b * (0.5 * u + Math.sin(Math.PI * u) / (2 * Math.PI));
};
const easeOut = (t) => 1 - (1 - t) ** 3;
const pad2 = (n) => String(n).padStart(2, '0');

const hexRgb = (hex) => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
const lerpRgb = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const rgbCss = (c) => `rgb(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])})`;

const SKY_PALETTE = {
  paper: hexRgb('#ECEAE4'),
  night: [hexRgb('#05061a'), hexRgb('#0e0a26')],
  dusk: [hexRgb('#776b9b'), hexRgb('#e7a07a')],
  dawn: [hexRgb('#aaa6d0'), hexRgb('#f1c2ad')],
};

function getSkyColors(nightK, isDawn) {
  const mid = isDawn ? SKY_PALETTE.dawn : SKY_PALETTE.dusk;
  if (nightK <= 0.5) {
    const t = nightK / 0.5;
    return [lerpRgb(SKY_PALETTE.paper, mid[0], t), lerpRgb(SKY_PALETTE.paper, mid[1], t)];
  }
  const t = (nightK - 0.5) / 0.5;
  return [lerpRgb(mid[0], SKY_PALETTE.night[0], t), lerpRgb(mid[1], SKY_PALETTE.night[1], t)];
}

function catmullRom(arr, t) {
  const n = clamp(t + 4, 0, arr.length - 1.0001);
  const i = Math.floor(n);
  const f = n - i;
  const p0 = arr[Math.max(0, i - 1)];
  const p1 = arr[i];
  const p2 = arr[Math.min(arr.length - 1, i + 1)];
  const p3 = arr[Math.min(arr.length - 1, i + 2)];
  return 0.5 * (2 * p1 + (-p0 + p2) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f * f + (-p0 + 3 * p1 - 3 * p2 + p3) * f * f * f);
}

function catmullRom5(arr, t) {
  const n = Math.min(3.9999, Math.max(0, t + 2));
  const i = Math.floor(n);
  const f = n - i;
  const p0 = arr[Math.max(0, i - 1)];
  const p1 = arr[i];
  const p2 = arr[Math.min(4, i + 1)];
  const p3 = arr[Math.min(4, i + 2)];
  return 0.5 * (2 * p1 + (-p0 + p2) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f * f + (-p0 + 3 * p1 - 3 * p2 + p3) * f * f * f);
}

export function createScrollController(rootEl) {
  const q = (sel) => rootEl.querySelector(sel);
  const qa = (sel) => Array.from(rootEl.querySelectorAll(sel));

  rootEl.classList.add('js');

  const skyEl = q('[data-sky]');
  const linesEl = q('[data-lines]');
  const heroEl = q('#hero') || q('[data-hero12]');
  const heroStageEl = heroEl?.querySelector('[data-hero-stage]') || null;
  const heroBgCanvasEl = heroEl?.querySelector('[data-hero-bg-canvas]') || null;
  const heroUiEl = heroEl?.querySelector('[data-hero-ui]') || null;
  const nameEl = q('[data-name]');
  const heroMeta = rootEl.querySelector('.a12-hero .a12-meta');
  const heroHint = rootEl.querySelector('.a12-hero .a12-hint');
  const heroX = rootEl.querySelector('.a12-hero .a12-x');
  const aboutEl = q('[data-about12]');
  const aboutStickyEl = aboutEl?.querySelector('[data-about-sticky]') || null;
  const aboutVideoEl = aboutEl?.querySelector('[data-about-video]') || null;
  const aboutCardEl = aboutEl?.querySelector('[data-about-card]') || null;
  const aboutCtaBtn = aboutEl?.querySelector('[data-about-cta]') || null;
  const myCircleEl = q('#my-circle') || q('[data-my-circle]');
  const circleRows = qa('[data-my-circle-row]');
  let circlePinEl = myCircleEl?.querySelector('[data-my-circle-pin]') || null;
  let circleWheelEl = myCircleEl?.querySelector('[data-my-circle-wheel]') || null;
  let circleTrackEl = myCircleEl?.querySelector('[data-my-circle-track]') || myCircleEl?.querySelector('.my-circle-list') || null;
  if (myCircleEl && circleTrackEl && !circlePinEl) {
    circlePinEl = document.createElement('div');
    circlePinEl.className = 'my-circle-pin';
    circlePinEl.setAttribute('data-my-circle-pin', '');

    const splitEl = document.createElement('div');
    splitEl.className = 'my-circle-split';

    circleWheelEl = document.createElement('div');
    circleWheelEl.className = 'my-circle-wheel';
    circleWheelEl.setAttribute('data-my-circle-wheel', '');
    circleTrackEl.setAttribute('data-my-circle-track', '');

    const stageEl = document.createElement('div');
    stageEl.className = 'my-circle-stage';
    stageEl.setAttribute('aria-hidden', 'true');

    circleWheelEl.appendChild(circleTrackEl);
    splitEl.appendChild(circleWheelEl);
    splitEl.appendChild(stageEl);
    circlePinEl.appendChild(splitEl);
    myCircleEl.appendChild(circlePinEl);
  }
  const worksEl = q('#evidences') || q('[data-works12]');
  const workCards = qa('[data-work]');
  const workCountEl = q('[data-wcount]');
  const workTrackEl = q('[data-wtrack]');
  const workPinEl = q('.a12-wpin');
  const workPlates = qa('.a12-plate');
  const mySenseEl = q('#my-sense') || q('[data-my-sense]');
  const mySensePinEl = q('[data-my-sense-pin]');
  const dreamLogoEl = document.querySelector('[data-dream-logo]');
  const dnaStageEl = document.querySelector('[data-dna-stage]');
  const dnaCanvasEl = dnaStageEl?.querySelector('#wovenCanvas') || null;
  const recEl = q('[data-rec]');
  const awardsTplEl = document.getElementById('awards-showcase-template');
  if (recEl && awardsTplEl && 'content' in awardsTplEl) {
    recEl.replaceChildren(awardsTplEl.content.cloneNode(true));
  }
  const awardsPinEl = recEl?.querySelector('[data-awards-pin]') || null;
  const expertsViewMoreBtn = awardsPinEl?.querySelector('[data-experts-view-more]') || null;
  const onExpertsBtnPointerMove = (e) => {
    if (!expertsViewMoreBtn) return;
    const rect = expertsViewMoreBtn.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    expertsViewMoreBtn.style.setProperty('--btn-mx', `${(((e.clientX - rect.left) / rect.width) * 100).toFixed(1)}%`);
    expertsViewMoreBtn.style.setProperty('--btn-my', `${(((e.clientY - rect.top) / rect.height) * 100).toFixed(1)}%`);
  };
  const onExpertsBtnPointerLeave = () => {
    if (!expertsViewMoreBtn) return;
    expertsViewMoreBtn.style.setProperty('--btn-mx', '50%');
    expertsViewMoreBtn.style.setProperty('--btn-my', '50%');
  };
  expertsViewMoreBtn?.addEventListener('pointermove', onExpertsBtnPointerMove);
  expertsViewMoreBtn?.addEventListener('pointerleave', onExpertsBtnPointerLeave);
  const dreamBioEl = awardsPinEl?.querySelector('[data-dream-bio]') || null;
  const dreamBioChars = [];
  let dreamBioTypedCount = 0;
  if (dreamBioEl) {
    const walker = document.createTreeWalker(dreamBioEl, NodeFilter.SHOW_TEXT);
    const textNodes = [];
    let node;
    while ((node = walker.nextNode())) {
      if (node.nodeValue) textNodes.push(node);
    }
    for (const tn of textNodes) {
      const frag = document.createDocumentFragment();
      for (const ch of tn.nodeValue) {
        const sp = document.createElement('span');
        sp.className = 'bio-ch';
        sp.textContent = ch;
        frag.appendChild(sp);
        dreamBioChars.push(sp);
      }
      tn.parentNode?.replaceChild(frag, tn);
    }
  }
  const BIO_TYPE_DURATION_MS = 1200;
  let detailsActive = false;
  let bioTypingRafId = 0;
  let bioTypingStart = 0;
  let bioTypingDone = false;

  const setBioTypedCount = (targetCount) => {
    const clamped = Math.max(0, Math.min(dreamBioChars.length, targetCount));
    while (dreamBioTypedCount < clamped) {
      dreamBioChars[dreamBioTypedCount++].classList.add('is-typed');
    }
    while (dreamBioTypedCount > clamped) {
      dreamBioChars[--dreamBioTypedCount].classList.remove('is-typed');
    }
  };

  const stopBioTyping = ({ reset = false } = {}) => {
    if (bioTypingRafId) {
      cancelAnimationFrame(bioTypingRafId);
      bioTypingRafId = 0;
    }
    if (reset) {
      bioTypingStart = 0;
      bioTypingDone = false;
      setBioTypedCount(0);
    }
  };

  const startBioTyping = () => {
    if (!dreamBioChars.length) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      stopBioTyping();
      bioTypingDone = true;
      setBioTypedCount(dreamBioChars.length);
      return;
    }
    if (bioTypingDone || bioTypingRafId) return;
    bioTypingStart = performance.now();
    const step = (now) => {
      if (!detailsActive) {
        bioTypingRafId = 0;
        return;
      }
      const t = Math.max(0, Math.min(1, (now - bioTypingStart) / BIO_TYPE_DURATION_MS));
      setBioTypedCount(Math.round(t * dreamBioChars.length));
      if (t < 1) {
        bioTypingRafId = requestAnimationFrame(step);
      } else {
        bioTypingRafId = 0;
        bioTypingDone = true;
        setBioTypedCount(dreamBioChars.length);
      }
    };
    bioTypingRafId = requestAnimationFrame(step);
  };
  const recHead = null;
  const recIn = null;
  const recNumEl = null;
  const awardTotal = 0;
  const ctEl = q('[data-ct]');
  const contactTplEl = document.getElementById('contact-stage-template');
  if (ctEl && contactTplEl && 'content' in contactTplEl) {
    ctEl.replaceChildren(contactTplEl.content.cloneNode(true));
  }

  let supportEl = q('[data-support]');
  let footerEl = q('[data-footer]');
  const footerTplEl = document.getElementById('footer-stage-template');
  if (!footerEl && footerTplEl && 'content' in footerTplEl && ctEl) {
    footerEl = document.createElement('footer');
    footerEl.className = 'sense-footer';
    footerEl.setAttribute('data-footer', '');
    footerEl.setAttribute('aria-label', 'Site footer');
    footerEl.appendChild(footerTplEl.content.cloneNode(true));
    ctEl.insertAdjacentElement('afterend', footerEl);
  }
  const contactPinEl = ctEl?.querySelector('[data-contact-pin]') || null;
  const mdTrackEl = contactPinEl?.querySelector('[data-md-track]') || null;
  const joinSlotEl = contactPinEl?.querySelector('.signup-left-slot') || null;
  const joinSlides = Array.from(contactPinEl?.querySelectorAll('[data-join-slide]') || []);
  const joinCtas = Array.from(contactPinEl?.querySelectorAll('[data-join-cta]') || []);
  const joinDots = Array.from(contactPinEl?.querySelectorAll('[data-join-dot]') || []);
  const joinSlideImgs = Array.from(contactPinEl?.querySelectorAll('.signup-left-slide__img, .signup-left-avatar img') || []);
  const joinSenseBtn = contactPinEl?.querySelector('[data-join-sense-btn]') || null;
  let joinSlideIndex = 0;
  let joinHovered = false;
  let joinSlideTimer = 0;
  let joinExitTimer = 0;

  const joinImgErrorCleanups = [];
  joinSlideImgs.forEach((img) => {
    if (img.complete && img.naturalWidth === 0) {
      img.style.display = 'none';
    }
    const onImgError = () => {
      img.style.display = 'none';
    };
    img.addEventListener('error', onImgError);
    joinImgErrorCleanups.push(() => img.removeEventListener('error', onImgError));
  });

  const clearJoinExitState = () => {
    if (joinExitTimer) {
      clearTimeout(joinExitTimer);
      joinExitTimer = 0;
    }
    joinSlides.forEach((el) => el.classList.remove('is-exiting'));
    joinCtas.forEach((el) => el.classList.remove('is-exiting'));
  };

  const setJoinSlide = (idx) => {
    if (!joinSlides.length) return;
    const count = joinSlides.length;
    const nextIdx = ((idx % count) + count) % count;
    const prevIdx = joinSlideIndex;
    clearJoinExitState();
    joinSlideIndex = nextIdx;
    const shouldGlide = prevIdx !== nextIdx && joinSlides[prevIdx]?.classList.contains('is-active');
    joinSlides.forEach((el, i) => {
      el.classList.toggle('is-active', i === nextIdx);
      if (shouldGlide && i === prevIdx) el.classList.add('is-exiting');
    });
    joinCtas.forEach((el, i) => {
      el.classList.toggle('is-active', i === nextIdx);
      if (shouldGlide && i === prevIdx) el.classList.add('is-exiting');
    });
    if (shouldGlide) {
      joinExitTimer = setTimeout(() => {
        joinSlides[prevIdx]?.classList.remove('is-exiting');
        joinCtas[prevIdx]?.classList.remove('is-exiting');
        joinExitTimer = 0;
      }, 960);
    }
    joinDots.forEach((el, i) => {
      const active = i === nextIdx;
      el.classList.toggle('is-active', active);
      el.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
  };

  const stopJoinTimer = () => {
    if (joinSlideTimer) {
      clearInterval(joinSlideTimer);
      joinSlideTimer = 0;
    }
  };

  const startJoinTimer = () => {
    stopJoinTimer();
    const isReducedNow = Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
    if (isReducedNow || joinSlides.length < 2) return;
    joinSlideTimer = setInterval(() => {
      if (state.contactProgress > 0.15 && !document.hidden && !joinHovered) {
        setJoinSlide(joinSlideIndex + 1);
      }
    }, 4000);
  };

  const onJoinSlotEnter = () => { joinHovered = true; };
  const onJoinSlotLeave = () => { joinHovered = false; };
  joinSlotEl?.addEventListener('pointerenter', onJoinSlotEnter);
  joinSlotEl?.addEventListener('pointerleave', onJoinSlotLeave);

  const joinDotCleanups = joinDots.map((dot, idx) => {
    const onDotClick = () => {
      setJoinSlide(idx);
      startJoinTimer();
    };
    dot.addEventListener('click', onDotClick);
    return () => dot.removeEventListener('click', onDotClick);
  });

  const contactSignupBox = contactPinEl?.querySelector('[data-contact-signup-box]') || null;
  const joinGuidePanel = contactPinEl?.querySelector('[data-join-guide-panel]') || null;
  const joinExitBtn = contactPinEl?.querySelector('[data-join-exit]') || null;
  const guideSlides = Array.from(contactPinEl?.querySelectorAll('[data-guide-slide]') || []);
  const guideDots = Array.from(contactPinEl?.querySelectorAll('[data-guide-dot]') || []);
  const joinWizardStage = contactPinEl?.querySelector('[data-join-wizard]') || null;
  const joinStepBtns = Array.from(contactPinEl?.querySelectorAll('[data-step-btn]') || []);
  const joinProgressFill = contactPinEl?.querySelector('[data-join-progress-fill]') || null;
  const joinFormScroll = contactPinEl?.querySelector('[data-join-form-scroll]') || null;
  const joinWizardForm = contactPinEl?.querySelector('[data-join-wizard-form]') || null;
  const joinStepPanes = Array.from(contactPinEl?.querySelectorAll('[data-step-pane]') || []);
  const joinErrorEl = contactPinEl?.querySelector('[data-join-error]') || null;
  const joinPrevBtn = contactPinEl?.querySelector('[data-join-prev]') || null;
  const joinNextBtn = contactPinEl?.querySelector('[data-join-next]') || null;
  const joinReviewEl = contactPinEl?.querySelector('[data-join-review]') || null;
  const joinSuccessEl = contactPinEl?.querySelector('[data-join-success]') || null;
  const joinSuccessBackBtn = contactPinEl?.querySelector('[data-join-success-back]') || null;

  const dobValueInput = contactPinEl?.querySelector('[data-dob-value]') || null;
  const dobTriggerBtn = contactPinEl?.querySelector('[data-dob-trigger]') || null;
  const dobDisplayEl = contactPinEl?.querySelector('[data-dob-display]') || null;
  const dobPopover = contactPinEl?.querySelector('[data-dob-popover]') || null;
  const dobPrevBtn = dobPopover?.querySelector('[data-dob-prev]') || null;
  const dobNextBtn = dobPopover?.querySelector('[data-dob-next]') || null;
  const dobMonthBtn = dobPopover?.querySelector('[data-dob-month-btn]') || null;
  const dobYearBtn = dobPopover?.querySelector('[data-dob-year-btn]') || null;
  const dobDaysGrid = dobPopover?.querySelector('[data-dob-days]') || null;
  const dobDaysView = dobPopover?.querySelector('[data-dob-view="days"]') || null;
  const dobMonthsView = dobPopover?.querySelector('[data-dob-view="months"]') || null;
  const dobYearsView = dobPopover?.querySelector('[data-dob-view="years"]') || null;
  const dobClearBtn = dobPopover?.querySelector('[data-dob-clear]') || null;
  const dobDoneBtn = dobPopover?.querySelector('[data-dob-done]') || null;

  const genderValueInput = contactPinEl?.querySelector('[data-gender-value]') || null;
  const genderTriggerBtn = contactPinEl?.querySelector('[data-gender-trigger]') || null;
  const genderDisplayEl = contactPinEl?.querySelector('[data-gender-display]') || null;
  const genderPopover = contactPinEl?.querySelector('[data-gender-popover]') || null;
  const genderOptions = Array.from(genderPopover?.querySelectorAll('[data-gender-opt]') || []);

  let isJoinMode = false;
  let currentStep = 0;
  let highestCompletedStep = -1;
  let guideSlideIndex = 0;
  let guideSlideTimer = 0;
  let guideExitTimer = 0;
  let joinLeavingTimer = 0;
  let activePopover = null;
  let popoverCloseTimer = 0;
  let popoverOpenRaf = 0;

  const DOB_MONTH_NAMES = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December',
  ];
  const DOB_MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const DOB_MIN_YEAR = 1925;
  const dobToday = new Date();
  const dobTodayY = dobToday.getFullYear();
  const dobTodayM = dobToday.getMonth();
  const dobTodayD = dobToday.getDate();
  let dobViewYear = dobTodayY;
  let dobViewMonth = dobTodayM;
  let dobViewMode = 'days';

  const pad2 = (n) => String(n).padStart(2, '0');
  const parseDobIso = (iso) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((iso || '').trim());
    if (!m) return null;
    const y = Number(m[1]);
    const mo = Number(m[2]) - 1;
    const d = Number(m[3]);
    const dt = new Date(y, mo, d);
    if (dt.getFullYear() !== y || dt.getMonth() !== mo || dt.getDate() !== d) return null;
    return { y, m: mo, d };
  };
  const isFutureDob = (y, m, d) => (
    y > dobTodayY || (y === dobTodayY && (m > dobTodayM || (m === dobTodayM && d > dobTodayD)))
  );

  const getFieldVisualTarget = (field) => (
    field === dobValueInput && dobTriggerBtn ? dobTriggerBtn : field
  );

  const clearFieldInvalidState = (field) => {
    const visualEl = getFieldVisualTarget(field);
    field?.classList.remove('is-invalid');
    field?.removeAttribute('aria-invalid');
    visualEl?.classList.remove('is-invalid');
    visualEl?.removeAttribute('aria-invalid');
    const activePane = joinStepPanes[currentStep];
    if (activePane && !activePane.querySelector('.is-invalid') && joinErrorEl) {
      joinErrorEl.textContent = '';
      joinErrorEl.hidden = true;
    }
  };

  const setDobValue = (iso) => {
    if (!dobValueInput || !dobDisplayEl || !dobTriggerBtn) return;
    const parsed = parseDobIso(iso);
    if (!parsed) {
      dobValueInput.value = '';
      dobDisplayEl.textContent = 'dd-mm-yyyy';
      dobTriggerBtn.classList.add('is-placeholder');
      return;
    }
    dobValueInput.value = `${parsed.y}-${pad2(parsed.m + 1)}-${pad2(parsed.d)}`;
    dobDisplayEl.textContent = `${pad2(parsed.d)} / ${pad2(parsed.m + 1)} / ${parsed.y}`;
    dobTriggerBtn.classList.remove('is-placeholder');
    dobViewYear = parsed.y;
    dobViewMonth = parsed.m;
    clearFieldInvalidState(dobValueInput);
  };

  const renderDobDays = () => {
    if (!dobDaysGrid) return;
    const selected = parseDobIso(dobValueInput?.value);
    const firstWeekday = new Date(dobViewYear, dobViewMonth, 1).getDay();
    const daysInMonth = new Date(dobViewYear, dobViewMonth + 1, 0).getDate();
    const prevMonthDays = new Date(dobViewYear, dobViewMonth, 0).getDate();
    const frag = document.createDocumentFragment();

    for (let cell = 0; cell < 42; cell += 1) {
      let y = dobViewYear;
      let m = dobViewMonth;
      let d = 1;
      let isOutside = false;

      if (cell < firstWeekday) {
        m -= 1;
        if (m < 0) { m = 11; y -= 1; }
        d = prevMonthDays - (firstWeekday - 1 - cell);
        isOutside = true;
      } else if (cell >= firstWeekday + daysInMonth) {
        m += 1;
        if (m > 11) { m = 0; y += 1; }
        d = cell - (firstWeekday + daysInMonth) + 1;
        isOutside = true;
      } else {
        d = cell - firstWeekday + 1;
      }

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'join-dob-day';
      if (isOutside) btn.classList.add('is-outside');
      if (y === dobTodayY && m === dobTodayM && d === dobTodayD) btn.classList.add('is-today');
      const isSelected = Boolean(selected && selected.y === y && selected.m === m && selected.d === d);
      if (isSelected) btn.classList.add('is-selected');
      btn.setAttribute('aria-pressed', isSelected ? 'true' : 'false');
      btn.setAttribute('aria-label', `${d} ${DOB_MONTH_NAMES[m]} ${y}`);
      btn.dataset.dobIso = `${y}-${pad2(m + 1)}-${pad2(d)}`;
      btn.textContent = String(d);
      btn.disabled = y < DOB_MIN_YEAR || isFutureDob(y, m, d);
      frag.appendChild(btn);
    }

    dobDaysGrid.replaceChildren(frag);
  };

  const renderDobMonths = () => {
    if (!dobMonthsView) return;
    const frag = document.createDocumentFragment();
    DOB_MONTH_SHORT.forEach((label, mIdx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'join-dob-month';
      if (mIdx === dobViewMonth) btn.classList.add('is-selected');
      btn.dataset.dobMonth = String(mIdx);
      btn.textContent = label;
      btn.disabled = dobViewYear === dobTodayY && mIdx > dobTodayM;
      frag.appendChild(btn);
    });
    dobMonthsView.replaceChildren(frag);
  };

  const renderDobYears = () => {
    if (!dobYearsView) return;
    const frag = document.createDocumentFragment();
    const selectedYear = parseDobIso(dobValueInput?.value)?.y ?? dobViewYear;
    for (let y = DOB_MIN_YEAR; y <= dobTodayY; y += 1) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'join-dob-year';
      if (y === selectedYear) btn.classList.add('is-selected');
      btn.dataset.dobYear = String(y);
      btn.textContent = String(y);
      frag.appendChild(btn);
    }
    dobYearsView.replaceChildren(frag);
  };

  const syncDobView = () => {
    if (dobMonthBtn) {
      dobMonthBtn.textContent = DOB_MONTH_NAMES[dobViewMonth];
      dobMonthBtn.setAttribute('aria-expanded', dobViewMode === 'months' ? 'true' : 'false');
    }
    if (dobYearBtn) {
      dobYearBtn.textContent = String(dobViewYear);
      dobYearBtn.setAttribute('aria-expanded', dobViewMode === 'years' ? 'true' : 'false');
    }
    if (dobDaysView) dobDaysView.hidden = dobViewMode !== 'days';
    if (dobMonthsView) dobMonthsView.hidden = dobViewMode !== 'months';
    if (dobYearsView) dobYearsView.hidden = dobViewMode !== 'years';

    const atMinMonth = dobViewYear <= DOB_MIN_YEAR && dobViewMonth <= 0;
    const atMaxMonth = dobViewYear >= dobTodayY && dobViewMonth >= dobTodayM;
    if (dobPrevBtn) dobPrevBtn.disabled = dobViewMode !== 'days' || atMinMonth;
    if (dobNextBtn) dobNextBtn.disabled = dobViewMode !== 'days' || atMaxMonth;

    if (dobViewMode === 'days') renderDobDays();
    else if (dobViewMode === 'months') renderDobMonths();
    else if (dobViewMode === 'years') {
      renderDobYears();
      const targetYear = parseDobIso(dobValueInput?.value)?.y ?? (dobViewYear === dobTodayY ? 1992 : dobViewYear);
      const focusTarget = dobYearsView?.querySelector(`[data-dob-year="${targetYear}"]`) || dobYearsView?.querySelector('.is-selected');
      requestAnimationFrame(() => focusTarget?.scrollIntoView({ block: 'center', behavior: 'auto' }));
    }
  };

  const setGenderValue = (val) => {
    if (!genderValueInput || !genderDisplayEl) return;
    const nextVal = (val || 'Prefer not to say').trim() || 'Prefer not to say';
    genderValueInput.value = nextVal;
    genderDisplayEl.textContent = nextVal;
    genderOptions.forEach((opt) => {
      const matched = opt.getAttribute('data-gender-opt') === nextVal;
      opt.classList.toggle('is-selected', matched);
      opt.setAttribute('aria-selected', matched ? 'true' : 'false');
    });
  };

  const positionPopover = (popoverEl, triggerEl, { matchTriggerWidth = false } = {}) => {
    if (!popoverEl || !triggerEl || !joinWizardStage) return;
    const stageRect = joinWizardStage.getBoundingClientRect();
    const triggerRect = triggerEl.getBoundingClientRect();
    if (matchTriggerWidth) {
      popoverEl.style.width = `${Math.max(triggerRect.width, 184).toFixed(1)}px`;
    }
    const popW = popoverEl.offsetWidth;
    const popH = popoverEl.offsetHeight;
    const pad = 12;
    const gap = 6;
    const relLeft = triggerRect.left - stageRect.left;
    const relTop = triggerRect.top - stageRect.top;
    const relBottom = triggerRect.bottom - stageRect.top;

    const maxLeft = Math.max(pad, stageRect.width - popW - pad);
    const left = Math.max(pad, Math.min(relLeft, maxLeft));

    const spaceBelow = stageRect.height - relBottom - pad;
    const spaceAbove = relTop - pad;
    const placeAbove = spaceBelow < popH + gap && spaceAbove > spaceBelow;
    const rawTop = placeAbove ? relTop - popH - gap : relBottom + gap;
    const maxTop = Math.max(pad, stageRect.height - popH - pad);
    const top = Math.max(pad, Math.min(rawTop, maxTop));

    const originX = Math.max(12, Math.min(popW - 12, triggerRect.left - stageRect.left + triggerRect.width * 0.25 - left));
    popoverEl.style.left = `${left.toFixed(1)}px`;
    popoverEl.style.top = `${top.toFixed(1)}px`;
    popoverEl.style.transformOrigin = `${originX.toFixed(0)}px ${placeAbove ? '100%' : '0%'}`;
  };

  const hidePopoverImmediate = (popoverEl, triggerEl) => {
    if (!popoverEl) return;
    popoverEl.classList.remove('is-open');
    popoverEl.hidden = true;
    popoverEl.setAttribute('aria-hidden', 'true');
    triggerEl?.setAttribute('aria-expanded', 'false');
  };

  const closePopovers = ({ returnFocus = false } = {}) => {
    cancelAnimationFrame(popoverOpenRaf);
    if (popoverCloseTimer) {
      clearTimeout(popoverCloseTimer);
      popoverCloseTimer = 0;
    }
    const prevType = activePopover;
    if (!prevType) return;
    activePopover = null;
    const popoverEl = prevType === 'dob' ? dobPopover : genderPopover;
    const triggerEl = prevType === 'dob' ? dobTriggerBtn : genderTriggerBtn;
    if (popoverEl) {
      popoverEl.classList.remove('is-open');
      popoverEl.setAttribute('aria-hidden', 'true');
      popoverCloseTimer = setTimeout(() => {
        if (activePopover !== prevType) popoverEl.hidden = true;
        popoverCloseTimer = 0;
      }, 170);
    }
    triggerEl?.setAttribute('aria-expanded', 'false');
    if (returnFocus) triggerEl?.focus?.({ preventScroll: true });
  };

  const openPopover = (type) => {
    const isSame = activePopover === type;
    if (isSame) {
      closePopovers({ returnFocus: true });
      return;
    }
    if (popoverCloseTimer) {
      clearTimeout(popoverCloseTimer);
      popoverCloseTimer = 0;
    }
    cancelAnimationFrame(popoverOpenRaf);
    if (activePopover === 'dob') hidePopoverImmediate(dobPopover, dobTriggerBtn);
    if (activePopover === 'gender') hidePopoverImmediate(genderPopover, genderTriggerBtn);

    const popoverEl = type === 'dob' ? dobPopover : genderPopover;
    const triggerEl = type === 'dob' ? dobTriggerBtn : genderTriggerBtn;
    if (!popoverEl || !triggerEl) return;

    if (type === 'dob') {
      const parsed = parseDobIso(dobValueInput?.value);
      if (parsed) {
        dobViewYear = parsed.y;
        dobViewMonth = parsed.m;
      }
      dobViewMode = 'days';
      syncDobView();
    } else {
      setGenderValue(genderValueInput?.value);
    }

    activePopover = type;
    popoverEl.hidden = false;
    popoverEl.setAttribute('aria-hidden', 'false');
    triggerEl.setAttribute('aria-expanded', 'true');
    positionPopover(popoverEl, triggerEl, { matchTriggerWidth: type === 'gender' });

    popoverOpenRaf = requestAnimationFrame(() => {
      popoverEl.classList.add('is-open');
      if (type === 'gender') {
        const selectedOpt = genderPopover?.querySelector('.is-selected') || genderOptions[0];
        selectedOpt?.focus?.({ preventScroll: true });
      }
    });
  };

  const clearGuideExitState = () => {
    if (guideExitTimer) {
      clearTimeout(guideExitTimer);
      guideExitTimer = 0;
    }
    guideSlides.forEach((el) => el.classList.remove('is-exiting'));
  };

  const setGuideSlide = (idx) => {
    if (!guideSlides.length) return;
    const count = guideSlides.length;
    const nextIdx = ((idx % count) + count) % count;
    const prevIdx = guideSlideIndex;
    clearGuideExitState();
    guideSlideIndex = nextIdx;
    const shouldGlide = prevIdx !== nextIdx && guideSlides[prevIdx]?.classList.contains('is-active');
    guideSlides.forEach((el, i) => {
      el.classList.toggle('is-active', i === nextIdx);
      if (shouldGlide && i === prevIdx) el.classList.add('is-exiting');
    });
    if (shouldGlide) {
      guideExitTimer = setTimeout(() => {
        guideSlides[prevIdx]?.classList.remove('is-exiting');
        guideExitTimer = 0;
      }, 760);
    }
    guideDots.forEach((el, i) => {
      const active = i === nextIdx;
      el.classList.toggle('is-active', active);
      el.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
  };

  const stopGuideTimer = () => {
    if (guideSlideTimer) {
      clearInterval(guideSlideTimer);
      guideSlideTimer = 0;
    }
  };

  const startGuideTimer = () => {
    stopGuideTimer();
    const isReducedNow = Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
    if (isReducedNow || guideSlides.length < 2 || !isJoinMode) return;
    guideSlideTimer = setInterval(() => {
      if (isJoinMode && state.contactProgress > 0.15 && !document.hidden && !joinHovered) {
        setGuideSlide(guideSlideIndex + 1);
      }
    }, 4000);
  };

  const clearStepValidation = () => {
    if (joinErrorEl) {
      joinErrorEl.textContent = '';
      joinErrorEl.hidden = true;
    }
    joinWizardForm?.querySelectorAll('.is-invalid').forEach((el) => {
      el.classList.remove('is-invalid');
      el.removeAttribute('aria-invalid');
    });
  };

  const renderJoinReview = () => {
    if (!joinReviewEl || !joinWizardForm) return;
    const valOf = (name) => (joinWizardForm.elements[name]?.value || '').trim();
    const groups = [
      {
        title: 'Personal Info',
        step: 0,
        items: [
          { label: 'Full Name', value: valOf('fullName') },
          { label: 'Date of Birth', value: valOf('dob') },
          { label: 'Gender', value: valOf('gender') || 'Prefer not to say' },
          { label: 'City / Region', value: valOf('city') },
        ],
      },
      {
        title: 'Contact',
        step: 1,
        items: [
          { label: 'Email Address', value: valOf('email') },
          { label: 'Phone Number', value: valOf('phone') },
          { label: 'Emergency Contact', value: valOf('emergencyName') },
          { label: 'Emergency Phone', value: valOf('emergencyPhone') },
        ],
      },
      {
        title: 'Health',
        step: 2,
        items: [
          { label: 'Main Health Concern', value: valOf('healthConcern'), full: true },
          { label: 'Existing Medical Conditions', value: valOf('medicalConditions'), full: true },
          { label: 'Current Medications', value: valOf('medications'), full: true },
          { label: 'Known Allergies', value: valOf('allergies'), full: true },
          { label: 'Previous Medical History', value: valOf('medicalHistory'), full: true },
          { label: 'Additional Information', value: valOf('additionalNotes') || 'None provided', full: true },
        ],
      },
    ];

    const frag = document.createDocumentFragment();
    groups.forEach((group) => {
      const card = document.createElement('section');
      card.className = 'join-review-card';

      const head = document.createElement('div');
      head.className = 'join-review-card-head';

      const title = document.createElement('h4');
      title.className = 'join-review-card-title';
      title.textContent = group.title;

      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'join-review-edit';
      editBtn.dataset.jumpStep = String(group.step);
      editBtn.textContent = 'Edit';

      head.append(title, editBtn);
      card.appendChild(head);

      const list = document.createElement('dl');
      list.className = 'join-review-list';

      group.items.forEach((item) => {
        const row = document.createElement('div');
        row.className = item.full ? 'join-review-item join-review-item--full' : 'join-review-item';

        const dt = document.createElement('dt');
        dt.className = 'join-review-dt';
        dt.textContent = item.label;

        const dd = document.createElement('dd');
        dd.className = 'join-review-dd';
        dd.textContent = item.value || '—';

        row.append(dt, dd);
        list.appendChild(row);
      });

      card.appendChild(list);
      frag.appendChild(card);
    });

    joinReviewEl.replaceChildren(frag);
  };

  const syncWizardUi = () => {
    const pct = ((currentStep + 1) / 4) * 100;
    if (joinProgressFill) joinProgressFill.style.width = `${pct}%`;
    joinStepBtns.forEach((btn, i) => {
      const isActive = i === currentStep;
      const isCompleted = i <= highestCompletedStep && !isActive;
      btn.classList.toggle('is-active', isActive);
      btn.classList.toggle('is-completed', isCompleted);
      btn.setAttribute('aria-selected', isActive ? 'true' : 'false');
      btn.disabled = i > highestCompletedStep + 1;
    });
    joinStepPanes.forEach((pane, i) => {
      pane.classList.toggle('is-active', i === currentStep);
    });
    if (joinNextBtn) {
      joinNextBtn.textContent = currentStep === 3 ? 'Submit Application' : 'Continue';
    }
    if (currentStep === 3) {
      renderJoinReview();
    }
  };

  const goToStep = (stepIdx, dir = 'forward') => {
    closePopovers();
    const nextStep = Math.max(0, Math.min(3, stepIdx));
    if (joinWizardStage) joinWizardStage.dataset.stepDir = dir;
    currentStep = nextStep;
    clearStepValidation();
    syncWizardUi();
    if (joinFormScroll) {
      const isReducedNow = Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
      joinFormScroll.scrollTo({ top: 0, behavior: isReducedNow ? 'auto' : 'smooth' });
    }
  };

  const validateCurrentStep = () => {
    const pane = joinStepPanes[currentStep];
    if (!pane) return true;
    clearStepValidation();
    const requiredFields = Array.from(pane.querySelectorAll('[required]'));
    const invalidTargets = [];
    let hasBadEmail = false;

    requiredFields.forEach((field) => {
      const trimmed = typeof field.value === 'string' ? field.value.trim() : '';
      const valid = trimmed.length > 0 && field.checkValidity();
      if (!valid) {
        if (field.type === 'email' && trimmed.length > 0) hasBadEmail = true;
        const visualEl = getFieldVisualTarget(field);
        field.classList.add('is-invalid');
        field.setAttribute('aria-invalid', 'true');
        if (visualEl !== field) {
          visualEl?.classList.add('is-invalid');
          visualEl?.setAttribute('aria-invalid', 'true');
        }
        invalidTargets.push(visualEl);
      }
    });

    if (invalidTargets.length > 0) {
      if (joinErrorEl) {
        joinErrorEl.textContent = hasBadEmail
          ? 'Please enter a valid email address.'
          : 'Please complete all required fields highlighted above.';
        joinErrorEl.hidden = false;
      }
      const firstInvalid = invalidTargets[0];
      firstInvalid?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
      firstInvalid?.focus?.({ preventScroll: true });
      return false;
    }
    return true;
  };

  const enterJoinMode = () => {
    if (!contactSignupBox) return;
    if (joinLeavingTimer) {
      clearTimeout(joinLeavingTimer);
      joinLeavingTimer = 0;
    }
    contactSignupBox.classList.remove('is-join-leaving');
    isJoinMode = true;
    contactSignupBox.classList.add('is-join-mode');
    joinWizardStage?.setAttribute('aria-hidden', 'false');
    joinGuidePanel?.setAttribute('aria-hidden', 'false');
    joinExitBtn?.setAttribute('aria-hidden', 'false');
    if (joinSuccessEl) {
      joinSuccessEl.hidden = true;
      joinSuccessEl.setAttribute('aria-hidden', 'true');
    }
    if (signupExpanded) setSignupExpanded(false);
    stopJoinTimer();
    setGuideSlide(guideSlideIndex);
    startGuideTimer();
    syncWizardUi();
  };

  const exitJoinMode = () => {
    if (!contactSignupBox) return;
    closePopovers();
    isJoinMode = false;
    contactSignupBox.classList.add('is-join-leaving');
    contactSignupBox.classList.remove('is-join-mode');
    joinWizardStage?.setAttribute('aria-hidden', 'true');
    joinGuidePanel?.setAttribute('aria-hidden', 'true');
    joinExitBtn?.setAttribute('aria-hidden', 'true');
    if (joinLeavingTimer) clearTimeout(joinLeavingTimer);
    joinLeavingTimer = setTimeout(() => {
      contactSignupBox.classList.remove('is-join-leaving');
      joinLeavingTimer = 0;
    }, 560);
    stopGuideTimer();
    clearGuideExitState();
    clearStepValidation();
    if (joinSuccessEl && !joinSuccessEl.hidden) {
      joinSuccessEl.hidden = true;
      joinSuccessEl.setAttribute('aria-hidden', 'true');
    }
    startJoinTimer();
  };

  const onJoinSenseBtnClick = () => {
    window.dispatchEvent(new CustomEvent('sense:join-request', { detail: { slideIndex: joinSlideIndex } }));
    enterJoinMode();
    if (vw >= 860 && ctEl) {
      const r = ctEl.getBoundingClientRect();
      const maxPin = Math.max(1, ctEl.offsetHeight - vh);
      const pinScrolled = -r.top;
      if (pinScrolled > maxPin * 0.10 || pinScrolled < 0) {
        scrollToTarget('#contact', 0.55);
      }
    }
  };
  joinSenseBtn?.addEventListener('click', onJoinSenseBtnClick);

  const onJoinExitClick = () => exitJoinMode();
  joinExitBtn?.addEventListener('click', onJoinExitClick);
  joinSuccessBackBtn?.addEventListener('click', onJoinExitClick);

  const onJoinPrevClick = () => {
    if (currentStep > 0) {
      goToStep(currentStep - 1, 'backward');
    } else {
      exitJoinMode();
    }
  };

  const submitJoinWizard = () => {
    if (currentStep < 3) {
      if (!validateCurrentStep()) return;
      highestCompletedStep = Math.max(highestCompletedStep, currentStep);
      goToStep(currentStep + 1, 'forward');
      return;
    }
    const formDataObj = {};
    if (joinWizardForm) {
      const fd = new FormData(joinWizardForm);
      fd.forEach((value, key) => {
        formDataObj[key] = typeof value === 'string' ? value.trim() : value;
      });
    }
    highestCompletedStep = 3;
    syncWizardUi();
    window.dispatchEvent(new CustomEvent('sense:membership-submit', { detail: formDataObj }));
    if (joinSuccessEl) {
      joinSuccessEl.hidden = false;
      joinSuccessEl.setAttribute('aria-hidden', 'false');
    }
  };

  const onJoinNextClick = () => submitJoinWizard();
  const onJoinWizardSubmit = (e) => {
    e.preventDefault();
    submitJoinWizard();
  };

  const onJoinFieldInput = (e) => {
    const target = e.target;
    if (!(target instanceof HTMLElement)) return;
    if (target.classList.contains('is-invalid')) {
      const trimmed = 'value' in target && typeof target.value === 'string' ? target.value.trim() : '';
      const valid = trimmed.length > 0 && ('checkValidity' in target ? target.checkValidity() : true);
      if (valid) {
        clearFieldInvalidState(target);
      }
    }
  };

  const onJoinReviewClick = (e) => {
    const btn = e.target instanceof Element ? e.target.closest('[data-jump-step]') : null;
    if (!btn) return;
    const targetStep = Number(btn.getAttribute('data-jump-step'));
    if (!Number.isInteger(targetStep) || targetStep < 0 || targetStep > 2) return;
    goToStep(targetStep, 'backward');
    const firstField = joinStepPanes[targetStep]?.querySelector('input:not([type="hidden"]), button.join-picker-trigger, textarea');
    requestAnimationFrame(() => firstField?.focus({ preventScroll: true }));
  };

  const onDobTriggerClick = () => openPopover('dob');
  const onGenderTriggerClick = () => openPopover('gender');

  const onDobPopoverClick = (e) => {
    const target = e.target instanceof Element ? e.target.closest('button') : null;
    if (!target || target.disabled) return;

    if (target === dobPrevBtn) {
      dobViewMonth -= 1;
      if (dobViewMonth < 0) {
        dobViewMonth = 11;
        dobViewYear = Math.max(DOB_MIN_YEAR, dobViewYear - 1);
      }
      syncDobView();
      return;
    }
    if (target === dobNextBtn) {
      const nextM = dobViewMonth + 1 > 11 ? 0 : dobViewMonth + 1;
      const nextY = dobViewMonth + 1 > 11 ? dobViewYear + 1 : dobViewYear;
      if (nextY < dobTodayY || (nextY === dobTodayY && nextM <= dobTodayM)) {
        dobViewMonth = nextM;
        dobViewYear = nextY;
        syncDobView();
      }
      return;
    }
    if (target === dobMonthBtn) {
      dobViewMode = dobViewMode === 'months' ? 'days' : 'months';
      syncDobView();
      return;
    }
    if (target === dobYearBtn) {
      dobViewMode = dobViewMode === 'years' ? 'days' : 'years';
      syncDobView();
      return;
    }
    if (target.dataset.dobMonth !== undefined) {
      dobViewMonth = Number(target.dataset.dobMonth);
      dobViewMode = 'days';
      syncDobView();
      return;
    }
    if (target.dataset.dobYear !== undefined) {
      dobViewYear = Number(target.dataset.dobYear);
      if (dobViewYear === dobTodayY && dobViewMonth > dobTodayM) {
        dobViewMonth = dobTodayM;
      }
      dobViewMode = 'days';
      syncDobView();
      return;
    }
    if (target.dataset.dobIso) {
      setDobValue(target.dataset.dobIso);
      renderDobDays();
      return;
    }
    if (target === dobClearBtn) {
      setDobValue('');
      renderDobDays();
      return;
    }
    if (target === dobDoneBtn) {
      closePopovers({ returnFocus: true });
    }
  };

  const onGenderPopoverClick = (e) => {
    const opt = e.target instanceof Element ? e.target.closest('[data-gender-opt]') : null;
    if (!opt) return;
    setGenderValue(opt.getAttribute('data-gender-opt'));
    closePopovers({ returnFocus: true });
  };

  const onGenderPopoverKeyDown = (e) => {
    if (activePopover !== 'gender' || !genderOptions.length) return;
    const idx = genderOptions.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      genderOptions[(idx + 1 + genderOptions.length) % genderOptions.length]?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      genderOptions[(idx - 1 + genderOptions.length) % genderOptions.length]?.focus();
    } else if (e.key === 'Home') {
      e.preventDefault();
      genderOptions[0]?.focus();
    } else if (e.key === 'End') {
      e.preventDefault();
      genderOptions[genderOptions.length - 1]?.focus();
    }
  };

  const onJoinFormScroll = () => {
    if (activePopover) closePopovers();
  };

  const onJoinDocumentPointerDown = (e) => {
    if (!activePopover) return;
    const target = e.target;
    if (!(target instanceof Node)) return;
    if (
      dobPopover?.contains(target) ||
      dobTriggerBtn?.contains(target) ||
      genderPopover?.contains(target) ||
      genderTriggerBtn?.contains(target)
    ) {
      return;
    }
    closePopovers();
  };

  const onJoinDocumentKeyDown = (e) => {
    if (!activePopover) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      closePopovers({ returnFocus: true });
    }
  };

  dobTriggerBtn?.addEventListener('click', onDobTriggerClick);
  genderTriggerBtn?.addEventListener('click', onGenderTriggerClick);
  dobPopover?.addEventListener('click', onDobPopoverClick);
  genderPopover?.addEventListener('click', onGenderPopoverClick);
  genderPopover?.addEventListener('keydown', onGenderPopoverKeyDown);
  joinFormScroll?.addEventListener('scroll', onJoinFormScroll, { passive: true });
  document.addEventListener('pointerdown', onJoinDocumentPointerDown);
  document.addEventListener('keydown', onJoinDocumentKeyDown);

  joinPrevBtn?.addEventListener('click', onJoinPrevClick);
  joinNextBtn?.addEventListener('click', onJoinNextClick);
  joinWizardForm?.addEventListener('submit', onJoinWizardSubmit);
  joinWizardForm?.addEventListener('input', onJoinFieldInput);
  joinWizardForm?.addEventListener('change', onJoinFieldInput);
  joinReviewEl?.addEventListener('click', onJoinReviewClick);

  const joinStepBtnCleanups = joinStepBtns.map((btn, idx) => {
    const onStepClick = () => {
      if (idx === currentStep) return;
      if (idx < currentStep) {
        goToStep(idx, 'backward');
        return;
      }
      if (idx <= highestCompletedStep + 1) {
        if (!validateCurrentStep()) return;
        highestCompletedStep = Math.max(highestCompletedStep, currentStep);
        goToStep(idx, 'forward');
      }
    };
    btn.addEventListener('click', onStepClick);
    return () => btn.removeEventListener('click', onStepClick);
  });

  const guideDotCleanups = guideDots.map((dot, idx) => {
    const onGuideDotClick = () => {
      setGuideSlide(idx);
      startGuideTimer();
    };
    dot.addEventListener('click', onGuideDotClick);
    return () => dot.removeEventListener('click', onGuideDotClick);
  });

  const signupRightUi = contactPinEl?.querySelector('[data-signup-right-ui]') || null;
  const signupEyebrow = contactPinEl?.querySelector('.signup-signin-eyebrow') || null;
  const signupTriggerBtn = contactPinEl?.querySelector('[data-signup-trigger]') || null;
  const signupBackBtn = contactPinEl?.querySelector('[data-signup-back]') || null;
  const signupForm = contactPinEl?.querySelector('[data-signup-form]') || null;
  const signupEmailInput = signupForm?.querySelector('input[type="email"]') || null;
  const signupPasswordInput = contactPinEl?.querySelector('[data-signup-password]') || null;
  const signupEyeBtn = contactPinEl?.querySelector('[data-signup-eye]') || null;
  let signupExpanded = false;

  const setSignupPasswordVisible = (visible) => {
    if (!signupPasswordInput || !signupEyeBtn) return;
    signupPasswordInput.type = visible ? 'text' : 'password';
    signupEyeBtn.classList.toggle('is-visible', visible);
    signupEyeBtn.setAttribute('aria-pressed', visible ? 'true' : 'false');
    signupEyeBtn.setAttribute('aria-label', visible ? 'Hide password' : 'Show password');
  };

  const setSignupExpanded = (expanded, { clearForm = false } = {}) => {
    signupExpanded = Boolean(expanded);
    signupRightUi?.classList.toggle('is-expanded', signupExpanded);
    signupEyebrow?.setAttribute('aria-hidden', signupExpanded ? 'true' : 'false');
    signupTriggerBtn?.setAttribute('aria-expanded', signupExpanded ? 'true' : 'false');
    if (!signupExpanded) {
      setSignupPasswordVisible(false);
      if (clearForm) signupForm?.reset();
    }
  };

  const onSignupTriggerClick = () => {
    setSignupExpanded(true);
    requestAnimationFrame(() => signupEmailInput?.focus({ preventScroll: true }));
  };
  const onSignupBackClick = () => {
    setSignupExpanded(false);
  };
  const onSignupEyeClick = () => {
    if (!signupPasswordInput) return;
    setSignupPasswordVisible(signupPasswordInput.type === 'password');
  };
  const onSignupFormSubmit = (e) => {
    e.preventDefault();
  };

  signupTriggerBtn?.addEventListener('click', onSignupTriggerClick);
  signupBackBtn?.addEventListener('click', onSignupBackClick);
  signupEyeBtn?.addEventListener('click', onSignupEyeClick);
  signupForm?.addEventListener('submit', onSignupFormSubmit);
  if (joinSlides.length > 0) {
    setJoinSlide(0);
    startJoinTimer();
  }
  const helloEl = null;
  const ringBEl = q('[data-ringb]');
  const ringFEl = q('[data-ringf]');
  const revealEls = qa('[data-rv], [data-frost], .aw-rl');

  if (myCircleEl && !myCircleEl.id) myCircleEl.id = 'my-circle';

  // Header Liquid Glass nav pill & active section tracking
  const headerNavEl = document.querySelector('[data-header-nav]');
  const headerPillEl = headerNavEl?.querySelector('[data-nav-pill]') || null;
  const headerNavLinks = Array.from(headerNavEl?.querySelectorAll('[data-nav-tab]') || []);
  let pillVisible = false;
  let pillSnapRaf = 0;
  let isNavHovering = false;
  let activeNavKey = '';

  const moveHeaderPill = (link) => {
    if (!headerNavEl || !headerPillEl || !link) return;
    const x = link.offsetLeft;
    const y = link.offsetTop;
    const w = link.offsetWidth;
    const h = link.offsetHeight;
    if (!pillVisible) {
      headerPillEl.classList.add('is-snapping');
      setVar(headerPillEl, '--pill-x', `${x.toFixed(1)}px`);
      setVar(headerPillEl, '--pill-y', `${y.toFixed(1)}px`);
      setVar(headerPillEl, '--pill-w', `${w.toFixed(1)}px`);
      setVar(headerPillEl, '--pill-h', `${h.toFixed(1)}px`);
      cancelAnimationFrame(pillSnapRaf);
      pillSnapRaf = requestAnimationFrame(() => {
        headerPillEl.classList.remove('is-snapping');
        setVar(headerPillEl, '--pill-o', 1);
      });
      pillVisible = true;
    } else {
      setVar(headerPillEl, '--pill-x', `${x.toFixed(1)}px`);
      setVar(headerPillEl, '--pill-y', `${y.toFixed(1)}px`);
      setVar(headerPillEl, '--pill-w', `${w.toFixed(1)}px`);
      setVar(headerPillEl, '--pill-h', `${h.toFixed(1)}px`);
      setVar(headerPillEl, '--pill-o', 1);
    }
  };

  const hideHeaderPill = () => {
    if (!headerPillEl) return;
    pillVisible = false;
    cancelAnimationFrame(pillSnapRaf);
    setVar(headerPillEl, '--pill-o', 0);
  };

  const syncActiveNavPill = () => {
    let activeLink = null;
    for (const link of headerNavLinks) {
      const isMatch = Boolean(activeNavKey && link.dataset.navTab === activeNavKey);
      link.classList.toggle('is-active', isMatch);
      if (isMatch) {
        link.setAttribute('aria-current', 'location');
        activeLink = link;
      } else {
        link.removeAttribute('aria-current');
      }
    }
    if (!isNavHovering) {
      if (activeLink) moveHeaderPill(activeLink);
      else hideHeaderPill();
    }
  };

  const onNavMouseMove = (e) => {
    if (!headerNavEl || !headerPillEl) return;
    const pr = headerPillEl.getBoundingClientRect();
    if (pr.width > 0 && pr.height > 0) {
      setVar(headerPillEl, '--mouse-x', `${(e.clientX - pr.left).toFixed(1)}px`);
      setVar(headerPillEl, '--mouse-y', `${(e.clientY - pr.top).toFixed(1)}px`);
    }
  };

  const onNavMouseEnter = () => {
    isNavHovering = true;
  };

  const onNavMouseLeave = () => {
    isNavHovering = false;
    syncActiveNavPill();
  };

  const navCleanup = [];
  const reduced = Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  const isCoarse = Boolean(window.matchMedia?.('(hover: none), (pointer: coarse)').matches);

  let lenis = null;
  if (!reduced) {
    try {
      lenis = new Lenis({
        duration: 1.15,
        easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
        smoothWheel: true,
        touchMultiplier: 1.5,
        virtualScroll: ({ event }) => !event?.defaultPrevented,
      });
      lenis.scrollTo(0, { immediate: true, force: true });
      window.lenis = lenis;
    } catch (err) {
      console.warn('[lenis] fallback to native scroll:', err);
    }
  }

  let heroBgRenderer = null;
  if (heroBgCanvasEl) {
    try {
      heroBgRenderer = createHeroBgRenderer(heroBgCanvasEl, heroEl);
    } catch (err) {
      console.warn('[hero-bg] WebGL unavailable:', err);
    }
  }

  let isAutoGliding = false;
  let isNavScrolling = false;
  let autoUnlockTimer = 0;
  let navUnlockTimer = 0;
  let autoGlideToken = 0;
  let navScrollToken = 0;
  let inertiaGuardUntil = 0;
  let inertiaDir = 0;
  let lastWheelTime = 0;
  let passedBelowExpertsAt = 0;

  const cancelAutoGlide = () => {
    autoGlideToken += 1;
    clearTimeout(autoUnlockTimer);
    autoUnlockTimer = 0;
    isAutoGliding = false;
    inertiaGuardUntil = 0;
    inertiaDir = 0;
  };

  const SECTION_ROUTES = ['#top', '#about', '#my-circle', '#evidences', '#my-sense', '#recognition', '#contact'];
  const normalizeRoute = (target) => {
    if (target === 0 || target === 'top' || target === '#top') return '#top';
    if (typeof target !== 'string') return null;
    const trimmed = target.trim().toLowerCase();
    if (!trimmed) return null;
    const hash = trimmed.startsWith('#') ? trimmed : `#${trimmed}`;
    return SECTION_ROUTES.includes(hash) ? hash : null;
  };

  const scrollToTarget = (target, duration = 0.65, opts = {}) => {
    const { immediate = false, updateHash = true } = opts;
    cancelAutoGlide();
    clearTimeout(navUnlockTimer);
    navUnlockTimer = 0;

    let y = 0;
    if (typeof target === 'number') {
      y = target;
    } else if (target === '#top' || target === 'top') {
      y = 0;
    } else {
      const el =
        target === '#about'
          ? aboutEl || q('#about')
          : target === '#my-circle'
          ? myCircleEl
          : target === '#evidences'
          ? worksEl
          : target === '#my-sense'
          ? mySenseEl
          : target === '#recognition'
          ? recEl
          : target === '#contact'
          ? ctEl
          : target === '#donation'
          ? supportEl || q('#donation')
          : typeof target === 'string'
          ? document.querySelector(target)
          : target;
      if (el) {
        const baseY = el.getBoundingClientRect().top + window.scrollY;
        const isHorizPinned = vw >= 860;
        if (el === worksEl || el.id === 'evidences') y = baseY + Math.round(vh * 0.35);
        else if (el === mySenseEl || el.id === 'my-sense') y = baseY + Math.round(vh * 1.55);
        else if (el === ctEl || el.id === 'contact') {
          if (isHorizPinned) {
            const maxPin = Math.max(1, el.offsetHeight - vh);
            y = baseY + Math.round(maxPin * 0.06);
          } else {
            y = baseY;
          }
        } else if (el === supportEl || el.id === 'donation' || el.id === 'support-panel') {
          if (isHorizPinned && ctEl) {
            const ctTop = ctEl.getBoundingClientRect().top + window.scrollY;
            const maxPin = Math.max(1, ctEl.offsetHeight - vh);
            y = ctTop + Math.round(maxPin * 0.90);
          } else {
            y = baseY;
          }
        } else y = baseY;
      }
    }

    const routeHash = normalizeRoute(target);
    if (updateHash && routeHash && window.location.hash !== routeHash) {
      history.pushState({ route: routeHash }, '', routeHash);
    }

    const effectiveDuration = immediate || reduced ? 0 : duration;
    if (lenis?.scrollTo) {
      if (effectiveDuration <= 0) {
        isNavScrolling = false;
        lenis.scrollTo(y, { immediate: true, force: true });
      } else {
        const token = ++navScrollToken;
        isNavScrolling = true;
        const finishNav = () => {
          if (token !== navScrollToken) return;
          clearTimeout(navUnlockTimer);
          navUnlockTimer = 0;
          isNavScrolling = false;
        };
        navUnlockTimer = setTimeout(finishNav, Math.round(effectiveDuration * 1000) + 350);
        lenis.scrollTo(y, { duration: effectiveDuration, force: true, onComplete: finishNav });
      }
    } else {
      isNavScrolling = false;
      window.scrollTo({ top: y, behavior: immediate || reduced ? 'auto' : 'smooth' });
    }
  };

  const getCurrentRouteIndex = () => {
    if (window.scrollY < 40) return 0;
    const cr = ctEl?.getBoundingClientRect();
    if (cr && cr.top <= vh * 0.4) return SECTION_ROUTES.indexOf('#contact');
    if (activeNavKey) {
      const idx = SECTION_ROUTES.indexOf(`#${activeNavKey}`);
      if (idx !== -1) return idx;
    }
    const fromHash = normalizeRoute(window.location.hash);
    if (fromHash) {
      const idx = SECTION_ROUTES.indexOf(fromHash);
      if (idx !== -1) return idx;
    }
    return 0;
  };

  const navigateSection = (delta) => {
    const curIdx = getCurrentRouteIndex();
    const nextIdx = clamp(curIdx + delta, 0, SECTION_ROUTES.length - 1);
    if (nextIdx === curIdx && curIdx === 0 && delta < 0) {
      scrollToTarget('#top', 0.65);
      return;
    }
    scrollToTarget(SECTION_ROUTES[nextIdx], 0.65);
  };

  const onRouteSync = () => {
    const route = normalizeRoute(window.location.hash || history.state?.route) || '#top';
    scrollToTarget(route, 0.65, { updateHash: false });
  };
  window.addEventListener('hashchange', onRouteSync);
  window.addEventListener('popstate', onRouteSync);

  const onRouterKeyDown = (e) => {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
    const target = e.target;
    if (
      target instanceof HTMLElement &&
      (target.matches('input, textarea, select') || target.isContentEditable || target.closest('.cert-modal'))
    ) {
      return;
    }
    if (document.querySelector('.cert-modal')) return;
    if (e.key === 'PageDown') {
      e.preventDefault();
      navigateSection(1);
    } else if (e.key === 'PageUp') {
      e.preventDefault();
      navigateSection(-1);
    } else if (e.key === 'Home') {
      e.preventDefault();
      scrollToTarget('#top', 0.65);
    } else if (e.key === 'End') {
      e.preventDefault();
      scrollToTarget('#contact', 0.65);
    }
  };
  window.addEventListener('keydown', onRouterKeyDown);

  const aboutVideoCleanups = [];
  const reducedMotionMq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  let aboutHeaderActive = false;
  let guardAboutVideoLoop = null;

  if (aboutEl && aboutVideoEl) {
    aboutVideoEl.muted = true;
    aboutVideoEl.defaultMuted = true;
    aboutVideoEl.playsInline = true;
    aboutVideoEl.loop = true;
    aboutVideoEl.autoplay = true;

    let aboutVideoLoaded = false;
    let aboutVideoLoadPromise = null;
    let aboutVideoBlobUrl = null;
    let aboutVideoAbort = null;
    let aboutVideoDisposed = false;
    let aboutInViewport = false;
    let aboutLoopWrapping = false;

    const isReducedMotion = () => (reducedMotionMq ? reducedMotionMq.matches : reduced);

    const isAboutVisibleNow = () => {
      const ar = aboutEl.getBoundingClientRect();
      return ar.bottom > 0 && ar.top < window.innerHeight;
    };

    const loadAboutVideo = () => {
      if (aboutVideoLoaded) return Promise.resolve();
      if (aboutVideoLoadPromise) return aboutVideoLoadPromise;

      const canPlayVp9 = typeof aboutVideoEl.canPlayType === 'function'
        && aboutVideoEl.canPlayType('video/webm; codecs="vp9"') !== '';
      const assetUrl = canPlayVp9 ? 'assets/about-ocean.webm' : 'assets/about-ocean.mp4';

      aboutVideoAbort = typeof AbortController !== 'undefined' ? new AbortController() : null;
      aboutVideoLoadPromise = fetch(assetUrl, aboutVideoAbort ? { signal: aboutVideoAbort.signal } : undefined)
        .then((res) => {
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          return res.blob();
        })
        .then((blob) => {
          if (aboutVideoDisposed) return;
          aboutVideoBlobUrl = URL.createObjectURL(blob);
          aboutVideoEl.muted = true;
          aboutVideoEl.defaultMuted = true;
          aboutVideoEl.playsInline = true;
          aboutVideoEl.loop = true;
          aboutVideoEl.autoplay = true;
          for (const source of aboutVideoEl.querySelectorAll('source')) {
            source.remove();
          }
          aboutVideoEl.src = aboutVideoBlobUrl;
          aboutVideoEl.load();
          aboutVideoLoaded = true;

          if (!document.hidden && !isReducedMotion() && (aboutInViewport || isAboutVisibleNow())) {
            const p = aboutVideoEl.play();
            if (p && typeof p.catch === 'function') p.catch(() => {});
          }
        })
        .catch((err) => {
          if (aboutVideoDisposed || err?.name === 'AbortError') return;
          aboutVideoLoaded = true;
          for (const source of aboutVideoEl.querySelectorAll('source[data-src]')) {
            const src = source.getAttribute('data-src');
            if (src) {
              source.setAttribute('src', src);
              source.removeAttribute('data-src');
            }
          }
          aboutVideoEl.load();
        })
        .finally(() => {
          aboutVideoAbort = null;
          if (!aboutVideoLoaded) aboutVideoLoadPromise = null;
        });

      return aboutVideoLoadPromise;
    };

    const playAboutVideo = () => {
      if (isReducedMotion()) {
        aboutVideoEl.pause();
        return;
      }
      if (!aboutVideoLoaded) {
        loadAboutVideo();
        return;
      }
      const playPromise = aboutVideoEl.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(() => {});
      }
    };

    guardAboutVideoLoop = () => {
      if (aboutVideoDisposed || document.hidden || isReducedMotion()) return;
      if (!(aboutInViewport || isAboutVisibleNow())) return;
      if (!aboutVideoLoaded) return;

      const dur = aboutVideoEl.duration;
      if (Number.isFinite(dur) && dur > 0 && aboutVideoEl.currentTime >= dur - 0.08) {
        if (!aboutLoopWrapping) {
          aboutLoopWrapping = true;
          aboutVideoEl.currentTime = 0;
          const p = aboutVideoEl.play();
          if (p && typeof p.catch === 'function') p.catch(() => {});
        }
        return;
      }
      if (aboutLoopWrapping && Number.isFinite(dur) && dur > 0 && aboutVideoEl.currentTime < dur * 0.5) {
        aboutLoopWrapping = false;
      }
      if (aboutVideoEl.paused || aboutVideoEl.ended) {
        if (aboutVideoEl.ended) aboutVideoEl.currentTime = 0;
        const p = aboutVideoEl.play();
        if (p && typeof p.catch === 'function') p.catch(() => {});
      }
    };

    if ('IntersectionObserver' in window) {
      let prewarmSawScroll = window.scrollY > 0;
      const prewarmObserver = new IntersectionObserver(
        (entries, observer) => {
          for (const entry of entries) {
            if (!entry.isIntersecting) continue;
            if (window.scrollY <= 0 && !prewarmSawScroll) continue;
            loadAboutVideo();
            observer.unobserve(entry.target);
          }
        },
        { rootMargin: '120% 0px' }
      );
      prewarmObserver.observe(aboutEl);
      aboutVideoCleanups.push(() => prewarmObserver.disconnect());

      if (!prewarmSawScroll) {
        const onFirstScrollPrewarm = () => {
          if (window.scrollY <= 0) return;
          prewarmSawScroll = true;
          window.removeEventListener('scroll', onFirstScrollPrewarm);
          const ar = aboutEl.getBoundingClientRect();
          if (ar.top <= window.innerHeight * 2.2) {
            loadAboutVideo();
            prewarmObserver.unobserve(aboutEl);
          }
        };
        window.addEventListener('scroll', onFirstScrollPrewarm, { passive: true });
        aboutVideoCleanups.push(() => window.removeEventListener('scroll', onFirstScrollPrewarm));
      }

      const playbackObserver = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            aboutInViewport = entry.isIntersecting;
            if (aboutInViewport) {
              playAboutVideo();
            } else {
              aboutVideoEl.pause();
            }
          }
        },
        { threshold: 0 }
      );
      playbackObserver.observe(aboutEl);
      aboutVideoCleanups.push(() => playbackObserver.disconnect());
    } else {
      aboutInViewport = true;
      loadAboutVideo();
    }

    const onAboutVideoEnded = () => {
      if (aboutVideoDisposed || document.hidden || isReducedMotion()) return;
      if (!(aboutInViewport || isAboutVisibleNow())) return;
      aboutLoopWrapping = false;
      aboutVideoEl.currentTime = 0;
      playAboutVideo();
    };
    aboutVideoEl.addEventListener('ended', onAboutVideoEnded);
    aboutVideoEl.addEventListener('timeupdate', guardAboutVideoLoop);
    aboutVideoCleanups.push(() => {
      aboutVideoEl.removeEventListener('ended', onAboutVideoEnded);
      aboutVideoEl.removeEventListener('timeupdate', guardAboutVideoLoop);
    });

    const onAboutVisibilityChange = () => {
      if (document.hidden || isReducedMotion()) return;
      if (!(aboutInViewport || isAboutVisibleNow())) return;
      if (aboutVideoEl.ended) aboutVideoEl.currentTime = 0;
      if (aboutVideoEl.paused || aboutVideoEl.ended) {
        playAboutVideo();
      } else {
        guardAboutVideoLoop?.();
      }
    };
    document.addEventListener('visibilitychange', onAboutVisibilityChange);
    aboutVideoCleanups.push(() => {
      document.removeEventListener('visibilitychange', onAboutVisibilityChange);
    });

    if (reducedMotionMq) {
      const onReducedChange = (e) => {
        if (e.matches) aboutVideoEl.pause();
        else if (aboutInViewport || isAboutVisibleNow()) playAboutVideo();
      };
      reducedMotionMq.addEventListener?.('change', onReducedChange);
      aboutVideoCleanups.push(() => reducedMotionMq.removeEventListener?.('change', onReducedChange));
    }

    aboutVideoCleanups.push(() => {
      aboutVideoDisposed = true;
      aboutVideoAbort?.abort();
      aboutVideoAbort = null;
      if (aboutVideoBlobUrl) {
        URL.revokeObjectURL(aboutVideoBlobUrl);
        aboutVideoBlobUrl = null;
      }
    });
  }

  if (aboutCardEl) {
    const onCardPointerMove = (e) => {
      const rect = aboutCardEl.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const mx = clamp(e.clientX - rect.left, 0, rect.width);
      const my = clamp(e.clientY - rect.top, 0, rect.height);
      aboutCardEl.style.setProperty('--card-mx', `${mx.toFixed(1)}px`);
      aboutCardEl.style.setProperty('--card-my', `${my.toFixed(1)}px`);
      aboutCardEl.classList.add('is-hovered');
    };
    const onCardPointerEnter = (e) => {
      onCardPointerMove(e);
      aboutCardEl.classList.add('is-hovered');
    };
    const onCardPointerLeave = () => {
      aboutCardEl.classList.remove('is-hovered');
    };
    aboutCardEl.addEventListener('pointermove', onCardPointerMove, { passive: true });
    aboutCardEl.addEventListener('pointerenter', onCardPointerEnter);
    aboutCardEl.addEventListener('pointerleave', onCardPointerLeave);
    aboutVideoCleanups.push(() => {
      aboutCardEl.removeEventListener('pointermove', onCardPointerMove);
      aboutCardEl.removeEventListener('pointerenter', onCardPointerEnter);
      aboutCardEl.removeEventListener('pointerleave', onCardPointerLeave);
      aboutCardEl.classList.remove('is-hovered');
    });
  }

  if (aboutCtaBtn) {
    const onAboutCtaClick = () => {
      scrollToTarget('#my-circle', 0.65);
    };
    aboutCtaBtn.addEventListener('click', onAboutCtaClick);
    aboutVideoCleanups.push(() => aboutCtaBtn.removeEventListener('click', onAboutCtaClick));
  }

  const headerLogoLink = document.querySelector('.site-header__logo-link');
  if (headerLogoLink) {
    const onLogoClick = (e) => {
      e.preventDefault();
      scrollToTarget('#top', 0.65);
    };
    headerLogoLink.addEventListener('click', onLogoClick);
    navCleanup.push(() => headerLogoLink.removeEventListener('click', onLogoClick));
  }

  const headerMembershipBtn = document.querySelector('.site-header__membership');
  if (headerMembershipBtn) {
    const onMembershipClick = () => scrollToTarget('#contact', 0.65);
    headerMembershipBtn.addEventListener('click', onMembershipClick);
    navCleanup.push(() => headerMembershipBtn.removeEventListener('click', onMembershipClick));
  }

  const headerDonationBtn = document.querySelector('.site-header__donation');
  if (headerDonationBtn) {
    const onDonationClick = () => scrollToTarget('#donation', 0.65);
    headerDonationBtn.addEventListener('click', onDonationClick);
    navCleanup.push(() => headerDonationBtn.removeEventListener('click', onDonationClick));
  }

  const supportCardEl = supportEl?.querySelector('[data-support-card="donation"]') || null;
  const supportDispatchEl = supportEl?.querySelector('[data-support-dispatch]') || null;
  // Support (Donation & Newsletter) interactivity, 3D tilt, specular tracking & sliding pills
  const supportCleanups = [];
  if (supportEl) {
    const freqGroupEl = supportEl.querySelector('[data-support-freq]');
    const freqPillEl = supportEl.querySelector('[data-freq-pill]');
    const freqBtns = Array.from(supportEl.querySelectorAll('[data-freq-opt]'));
    const amountGroupEl = supportEl.querySelector('[data-support-amounts]');
    const amountPillEl = supportEl.querySelector('[data-amount-pill]');
    const amountBtns = Array.from(supportEl.querySelectorAll('[data-amount-opt]'));
    const customWrapEl = supportEl.querySelector('[data-custom-wrap]');
    const customInputEl = supportEl.querySelector('[data-custom-amount]');
    const donateSubmitBtn = supportEl.querySelector('[data-donate-submit]');
    const donateStatusEl = supportEl.querySelector('[data-donate-status]');

    const newsletterFormEl = supportEl.querySelector('[data-newsletter-form]');
    const newsletterEmailEl = supportEl.querySelector('[data-newsletter-email]');
    const newsletterSubmitBtn = supportEl.querySelector('[data-newsletter-submit]');
    const newsletterStatusEl = supportEl.querySelector('[data-newsletter-status]');

    const supportCards = Array.from(supportEl.querySelectorAll('[data-support-card]'));
    let donationFreq = 'one-time';
    let selectedAmountOpt = '50';
    let freqPillInit = false;
    let amountPillInit = false;
    let donateConfirmTimer = 0;
    let newsletterConfirmTimer = 0;

    // Fluid sliding liquid-glass pills
    const syncFreqPill = (instant = false) => {
      if (!freqPillEl) return;
      const activeBtn = freqBtns.find((b) => b.classList.contains('is-active')) || freqBtns[0];
      if (!activeBtn) return;
      const snap = instant || !freqPillInit || reduced;
      if (snap) freqPillEl.classList.add('is-snapping');
      freqPillEl.style.setProperty('--pill-x', `${activeBtn.offsetLeft.toFixed(1)}px`);
      freqPillEl.style.setProperty('--pill-w', `${activeBtn.offsetWidth.toFixed(1)}px`);
      if (snap) {
        freqPillEl.getBoundingClientRect();
        requestAnimationFrame(() => freqPillEl.classList.remove('is-snapping'));
      }
      freqPillInit = true;
    };

    const syncAmountPill = (instant = false) => {
      if (!amountPillEl) return;
      const activeBtn = amountBtns.find((b) => b.classList.contains('is-active')) || amountBtns[1] || amountBtns[0];
      if (!activeBtn) return;
      const snap = instant || !amountPillInit || reduced;
      if (snap) amountPillEl.classList.add('is-snapping');
      amountPillEl.style.setProperty('--pill-x', `${activeBtn.offsetLeft.toFixed(1)}px`);
      amountPillEl.style.setProperty('--pill-y', `${activeBtn.offsetTop.toFixed(1)}px`);
      amountPillEl.style.setProperty('--pill-w', `${activeBtn.offsetWidth.toFixed(1)}px`);
      amountPillEl.style.setProperty('--pill-h', `${activeBtn.offsetHeight.toFixed(1)}px`);
      if (snap) {
        amountPillEl.getBoundingClientRect();
        requestAnimationFrame(() => amountPillEl.classList.remove('is-snapping'));
      }
      amountPillInit = true;
    };

    requestAnimationFrame(() => {
      syncFreqPill(true);
      syncAmountPill(true);
    });
    const onSupportResize = () => {
      syncFreqPill(true);
      syncAmountPill(true);
    };
    window.addEventListener('resize', onSupportResize, { passive: true });
    supportCleanups.push(() => window.removeEventListener('resize', onSupportResize));

    // Damped 3D perspective card tilt + cursor specular rim
    if (!reduced && !isCoarse) {
      supportCards.forEach((card) => {
        let targetRx = 0;
        let targetRy = 0;
        let curRx = 0;
        let curRy = 0;
        let tiltRaf = 0;
        let hovering = false;

        const stepTilt = () => {
          tiltRaf = 0;
          curRx += (targetRx - curRx) * 0.16;
          curRy += (targetRy - curRy) * 0.16;
          card.style.setProperty('--tilt-rx', `${curRx.toFixed(3)}deg`);
          card.style.setProperty('--tilt-ry', `${curRy.toFixed(3)}deg`);
          if (hovering || Math.abs(targetRx - curRx) > 0.015 || Math.abs(targetRy - curRy) > 0.015) {
            tiltRaf = requestAnimationFrame(stepTilt);
          } else {
            card.classList.remove('is-tilting');
            card.style.setProperty('--tilt-rx', '0deg');
            card.style.setProperty('--tilt-ry', '0deg');
          }
        };

        const onCardMove = (e) => {
          const rect = card.getBoundingClientRect();
          if (rect.width <= 0 || rect.height <= 0) return;
          const mx = clamp(e.clientX - rect.left, 0, rect.width);
          const my = clamp(e.clientY - rect.top, 0, rect.height);
          const nx = (mx / rect.width) * 2 - 1;
          const ny = (my / rect.height) * 2 - 1;
          card.style.setProperty('--card-mx', `${mx.toFixed(1)}px`);
          card.style.setProperty('--card-my', `${my.toFixed(1)}px`);
          targetRx = clamp(-ny * 3.2, -3.5, 3.5);
          targetRy = clamp(nx * 3.2, -3.5, 3.5);
          if (!hovering) {
            hovering = true;
            card.classList.add('is-hovered', 'is-tilting');
          }
          if (!tiltRaf) tiltRaf = requestAnimationFrame(stepTilt);
        };

        const onCardLeave = () => {
          hovering = false;
          targetRx = 0;
          targetRy = 0;
          card.classList.remove('is-hovered');
          if (!tiltRaf) tiltRaf = requestAnimationFrame(stepTilt);
        };

        card.addEventListener('pointermove', onCardMove, { passive: true });
        card.addEventListener('pointerenter', onCardMove);
        card.addEventListener('pointerleave', onCardLeave);
        supportCleanups.push(() => {
          cancelAnimationFrame(tiltRaf);
          card.removeEventListener('pointermove', onCardMove);
          card.removeEventListener('pointerenter', onCardMove);
          card.removeEventListener('pointerleave', onCardLeave);
          card.classList.remove('is-hovered', 'is-tilting');
        });
      });

      // Cursor specular rim highlight on floating Unified Liquid-Glass Pill
      const dispatchPillEl = supportEl.querySelector('[data-dispatch-pill]');
      if (dispatchPillEl) {
        const onPillMove = (e) => {
          const r = dispatchPillEl.getBoundingClientRect();
          if (r.width <= 0 || r.height <= 0) return;
          dispatchPillEl.style.setProperty('--pill-mx', `${clamp(e.clientX - r.left, 0, r.width).toFixed(1)}px`);
          dispatchPillEl.style.setProperty('--pill-my', `${clamp(e.clientY - r.top, 0, r.height).toFixed(1)}px`);
          dispatchPillEl.classList.add('is-hovered');
        };
        const onPillLeave = () => {
          dispatchPillEl.classList.remove('is-hovered');
        };
        dispatchPillEl.addEventListener('pointermove', onPillMove, { passive: true });
        dispatchPillEl.addEventListener('pointerenter', onPillMove);
        dispatchPillEl.addEventListener('pointerleave', onPillLeave);
        supportCleanups.push(() => {
          dispatchPillEl.removeEventListener('pointermove', onPillMove);
          dispatchPillEl.removeEventListener('pointerenter', onPillMove);
          dispatchPillEl.removeEventListener('pointerleave', onPillLeave);
          dispatchPillEl.classList.remove('is-hovered');
        });
      }

      // Subtle magnetic hover follow (±3px) on primary CTA buttons
      const magneticBtns = Array.from(supportEl.querySelectorAll('[data-magnetic-btn]'));
      magneticBtns.forEach((btn) => {
        const onBtnMove = (e) => {
          const r = btn.getBoundingClientRect();
          if (r.width <= 0 || r.height <= 0) return;
          const dx = clamp(((e.clientX - r.left) / r.width - 0.5) * 6, -3, 3);
          const dy = clamp(((e.clientY - r.top) / r.height - 0.5) * 6, -3, 3);
          btn.style.setProperty('--btn-mx', `${dx.toFixed(2)}px`);
          btn.style.setProperty('--btn-my', `${dy.toFixed(2)}px`);
        };
        const onBtnLeave = () => {
          btn.style.setProperty('--btn-mx', '0px');
          btn.style.setProperty('--btn-my', '0px');
        };
        btn.addEventListener('pointermove', onBtnMove, { passive: true });
        btn.addEventListener('pointerleave', onBtnLeave);
        supportCleanups.push(() => {
          btn.removeEventListener('pointermove', onBtnMove);
          btn.removeEventListener('pointerleave', onBtnLeave);
        });
      });
    }

    const setStatus = (el, msg, isError = false) => {
      if (!el) return;
      if (!msg) {
        el.textContent = '';
        el.hidden = true;
        el.classList.remove('is-error');
        return;
      }
      el.textContent = msg;
      el.hidden = false;
      el.classList.toggle('is-error', isError);
    };

    const flashButtonConfirm = (btn, labelText, defaultText, timerRefSetter, prevTimer) => {
      if (!btn) return;
      if (prevTimer) clearTimeout(prevTimer);
      const lbl = btn.querySelector('[data-btn-label]');
      if (lbl && labelText) lbl.textContent = labelText;
      btn.classList.remove('is-confirmed');
      btn.getBoundingClientRect();
      btn.classList.add('is-confirmed');
      const tid = setTimeout(() => {
        btn.classList.remove('is-confirmed');
        if (lbl && defaultText) lbl.textContent = defaultText;
      }, 2600);
      timerRefSetter(tid);
    };

    const setFrequency = (freq) => {
      donationFreq = freq === 'monthly' ? 'monthly' : 'one-time';
      if (freqGroupEl) freqGroupEl.dataset.freq = donationFreq;
      freqBtns.forEach((btn) => {
        const active = btn.dataset.freqOpt === donationFreq;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
      syncFreqPill(false);
      setStatus(donateStatusEl, '');
    };

    const setAmountOption = (opt) => {
      selectedAmountOpt = opt || '50';
      const isCustom = selectedAmountOpt === 'custom';
      amountBtns.forEach((btn) => {
        const active = btn.dataset.amountOpt === selectedAmountOpt;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
      syncAmountPill(false);
      customWrapEl?.classList.toggle('is-open', isCustom);
      customWrapEl?.setAttribute('aria-hidden', isCustom ? 'false' : 'true');
      if (customInputEl) {
        customInputEl.tabIndex = isCustom ? 0 : -1;
        if (!isCustom) {
          customInputEl.classList.remove('is-invalid');
          customInputEl.removeAttribute('aria-invalid');
        }
      }
      setStatus(donateStatusEl, '');
      if (isCustom) {
        requestAnimationFrame(() => customInputEl?.focus({ preventScroll: true }));
      }
    };

    freqBtns.forEach((btn) => {
      const onFreqClick = () => setFrequency(btn.dataset.freqOpt);
      btn.addEventListener('click', onFreqClick);
      supportCleanups.push(() => btn.removeEventListener('click', onFreqClick));
    });

    amountBtns.forEach((btn) => {
      const onAmountClick = () => setAmountOption(btn.dataset.amountOpt);
      btn.addEventListener('click', onAmountClick);
      supportCleanups.push(() => btn.removeEventListener('click', onAmountClick));
    });

    if (customInputEl) {
      const onCustomInput = () => {
        customInputEl.classList.remove('is-invalid');
        customInputEl.removeAttribute('aria-invalid');
        setStatus(donateStatusEl, '');
      };
      customInputEl.addEventListener('input', onCustomInput);
      supportCleanups.push(() => customInputEl.removeEventListener('input', onCustomInput));
    }

    if (donateSubmitBtn) {
      const onDonateSubmit = () => {
        let amount = Number(selectedAmountOpt);
        if (selectedAmountOpt === 'custom') {
          const parsed = Number(String(customInputEl?.value || '').trim());
          if (!Number.isFinite(parsed) || parsed < 1) {
            customInputEl?.classList.add('is-invalid');
            customInputEl?.setAttribute('aria-invalid', 'true');
            setStatus(donateStatusEl, 'Please enter a contribution amount of $1 or more.', true);
            customInputEl?.focus({ preventScroll: true });
            return;
          }
          amount = Math.round(parsed * 100) / 100;
        }
        window.dispatchEvent(new CustomEvent('sense:donation-intent', {
          detail: { frequency: donationFreq, amount },
        }));
        const formatted = Number.isInteger(amount) ? `$${amount}` : `$${amount.toFixed(2)}`;
        const cadenceLabel = donationFreq === 'monthly' ? 'monthly' : 'one-time';
        setStatus(donateStatusEl, `Thank you — ${formatted} ${cadenceLabel} support intent recorded.`);
        flashButtonConfirm(
          donateSubmitBtn,
          'INTENT RECORDED',
          'SUPPORT SENSE',
          (id) => { donateConfirmTimer = id; },
          donateConfirmTimer
        );
      };
      donateSubmitBtn.addEventListener('click', onDonateSubmit);
      supportCleanups.push(() => {
        if (donateConfirmTimer) clearTimeout(donateConfirmTimer);
        donateSubmitBtn.removeEventListener('click', onDonateSubmit);
      });
    }

    if (newsletterEmailEl) {
      const onEmailInput = () => {
        newsletterEmailEl.classList.remove('is-invalid');
        newsletterEmailEl.removeAttribute('aria-invalid');
        newsletterFormEl?.classList.remove('is-invalid');
        setStatus(newsletterStatusEl, '');
      };
      newsletterEmailEl.addEventListener('input', onEmailInput);
      supportCleanups.push(() => newsletterEmailEl.removeEventListener('input', onEmailInput));
    }

    if (newsletterFormEl) {
      const onNewsletterSubmit = (e) => {
        e.preventDefault();
        const email = String(newsletterEmailEl?.value || '').trim();
        const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
        if (!emailValid) {
          newsletterEmailEl?.classList.add('is-invalid');
          newsletterEmailEl?.setAttribute('aria-invalid', 'true');
          newsletterFormEl.classList.add('is-invalid');
          setStatus(newsletterStatusEl, 'Please enter a valid email address.', true);
          newsletterEmailEl?.focus({ preventScroll: true });
          return;
        }
        newsletterFormEl.classList.remove('is-invalid');
        window.dispatchEvent(new CustomEvent('sense:newsletter-subscribe', {
          detail: { email },
        }));
        newsletterFormEl.reset();
        setStatus(newsletterStatusEl, 'Subscribed — welcome to The SENSE Dispatch.');
        flashButtonConfirm(
          newsletterSubmitBtn,
          'SUBSCRIBED',
          'SUBSCRIBE',
          (id) => { newsletterConfirmTimer = id; },
          newsletterConfirmTimer
        );
      };
      newsletterFormEl.addEventListener('submit', onNewsletterSubmit);
      supportCleanups.push(() => {
        if (newsletterConfirmTimer) clearTimeout(newsletterConfirmTimer);
        newsletterFormEl.removeEventListener('submit', onNewsletterSubmit);
      });
    }
  }

  // Architectural Footer links & cursor-reactive embossed logo shadow
  const footerCleanups = [];
  if (footerEl) {
    const footerScrollBtns = Array.from(footerEl.querySelectorAll('[data-footer-scroll]'));
    footerScrollBtns.forEach((btn) => {
      const onFooterScrollClick = () => {
        const target = btn.dataset.footerScroll;
        if (target) scrollToTarget(target, 0.65);
      };
      btn.addEventListener('click', onFooterScrollClick);
      footerCleanups.push(() => btn.removeEventListener('click', onFooterScrollClick));
    });

    const footerBrandEl = footerEl.querySelector('[data-footer-brand]');
    if (footerBrandEl && !reduced && !isCoarse) {
      const onBrandMove = (e) => {
        const r = footerBrandEl.getBoundingClientRect();
        if (r.width <= 0 || r.height <= 0) return;
        const nx = (e.clientX - r.left) / r.width - 0.5;
        const ny = (e.clientY - r.top) / r.height - 0.5;
        const sx = clamp(-4 - nx * 8, -10, 4);
        const sy = clamp(8 - ny * 6, 3, 14);
        footerBrandEl.style.setProperty('--shadow-x', `${sx.toFixed(1)}px`);
        footerBrandEl.style.setProperty('--shadow-y', `${sy.toFixed(1)}px`);
      };
      const onBrandLeave = () => {
        footerBrandEl.style.setProperty('--shadow-x', '-4px');
        footerBrandEl.style.setProperty('--shadow-y', '8px');
      };
      footerBrandEl.addEventListener('pointermove', onBrandMove, { passive: true });
      footerBrandEl.addEventListener('pointerleave', onBrandLeave);
      footerCleanups.push(() => {
        footerBrandEl.removeEventListener('pointermove', onBrandMove);
        footerBrandEl.removeEventListener('pointerleave', onBrandLeave);
      });
    }
  }

  if (headerNavEl && headerPillEl) {
    headerNavEl.addEventListener('mouseenter', onNavMouseEnter);
    headerNavEl.addEventListener('mousemove', onNavMouseMove);
    headerNavEl.addEventListener('mouseleave', onNavMouseLeave);
    navCleanup.push(() => {
      headerNavEl.removeEventListener('mouseenter', onNavMouseEnter);
      headerNavEl.removeEventListener('mousemove', onNavMouseMove);
      headerNavEl.removeEventListener('mouseleave', onNavMouseLeave);
    });
    for (const link of headerNavLinks) {
      const onEnter = () => {
        isNavHovering = true;
        moveHeaderPill(link);
      };
      const onFocus = () => {
        isNavHovering = true;
        moveHeaderPill(link);
      };
      const onBlur = () => {
        if (!headerNavEl.contains(document.activeElement)) {
          isNavHovering = false;
          syncActiveNavPill();
        }
      };
      const onClick = (e) => {
        e.preventDefault();
        const key = link.dataset.navTab;
        const target = key === 'about' ? '#about'
          : key === 'my-circle' ? '#my-circle'
          : key === 'evidences' ? '#evidences'
          : key === 'my-sense' ? '#my-sense'
          : key === 'recognition' ? '#recognition'
          : null;
        if (target) scrollToTarget(target, 0.65);
      };
      link.addEventListener('mouseenter', onEnter);
      link.addEventListener('focus', onFocus);
      link.addEventListener('blur', onBlur);
      link.addEventListener('click', onClick);
      navCleanup.push(() => {
        link.removeEventListener('mouseenter', onEnter);
        link.removeEventListener('focus', onFocus);
        link.removeEventListener('blur', onBlur);
        link.removeEventListener('click', onClick);
      });
    }
  }

  const propCache = new WeakMap();
  const setVar = (el, prop, val) => {
    if (!el) return;
    const s = typeof val === 'number' ? val.toFixed(4) : val;
    let map = propCache.get(el);
    if (!map) { map = {}; propCache.set(el, map); }
    if (map[prop] !== s) {
      map[prop] = s;
      el.style.setProperty(prop, s);
    }
  };

  let vw = window.innerWidth;
  let vh = window.innerHeight;
  const fitText = (container, lineEl, varName, targetW, maxPx = 1e9) => {
    if (!container || !lineEl) return;
    container.style.setProperty(varName, '100px');
    const r = document.createRange();
    r.selectNodeContents(lineEl);
    const w = r.getBoundingClientRect().width || 1;
    container.style.setProperty(varName, `${Math.min(maxPx, (100 * targetW) / w).toFixed(2)}px`);
  };

  let marqueeAnims = [];
  let marqueeDur = 0;
  let marqueeGap = 0;
  let filmH0 = 0;
  let filmH1 = 0;

  const updateLayout = () => {
    vw = window.innerWidth;
    vh = window.innerHeight;
    const grid = getGridMetrics(vw);
    const mobile = vw < 760;
    const portrait = !mobile && vh > vw * 1.1;

    if (nameEl) {
      nameEl.style.setProperty(
        '--nfs',
        `${Math.round(mobile ? Math.min(vh * 0.19, vw * 0.42) : portrait ? Math.min(vh * 0.18, vw * 0.27) : Math.min(vh * 0.29, vw * 0.2))}px`
      );
      const track = nameEl.querySelector('[data-mq]');
      const copies = track ? Array.from(track.querySelectorAll('.a13b-cp')) : [];
      if (copies.length === 2) {
        const tx0 = (() => {
          const t = getComputedStyle(copies[0]).transform;
          return t && t !== 'none' ? new DOMMatrixReadOnly(t).m41 : 0;
        })();
        const tx1 = (() => {
          const t = getComputedStyle(copies[1]).transform;
          return t && t !== 'none' ? new DOMMatrixReadOnly(t).m41 : 0;
        })();
        const step = copies[1].getBoundingClientRect().left - tx1 - (copies[0].getBoundingClientRect().left - tx0);
        const chars = copies[0].querySelectorAll('.fx-c');
        const firstC = chars[0];
        const left0 = (firstC ? firstC.getBoundingClientRect().left : copies[0].getBoundingClientRect().left) - tx0;
        const wrap = left0 + step - 1;
        if (step > vw && wrap > 0 && wrap < step && !reduced && typeof copies[0].animate === 'function') {
          const speed = mobile ? 46 : clamp(vw * 0.05, 56, 118);
          const dur = ((2 * step) / speed) * 1000;
          const o1 = wrap / (2 * step);
          const o2 = (wrap + step) / (2 * step);
          const tr = (x) => `translate3d(${x.toFixed(2)}px,0,0)`;
          const k1 = [
            { offset: 0, transform: tr(0) },
            { offset: o1, transform: tr(-wrap) },
            { offset: o1, transform: tr(2 * step - wrap) },
            { offset: 1, transform: tr(0) },
          ];
          const k2 = [
            { offset: 0, transform: tr(0) },
            { offset: o2, transform: tr(-(wrap + step)) },
            { offset: o2, transform: tr(step - wrap) },
            { offset: 1, transform: tr(0) },
          ];
          if (!marqueeAnims.length) {
            marqueeAnims = [
              copies[0].animate(k1, { duration: dur, iterations: Infinity, easing: 'linear' }),
              copies[1].animate(k2, { duration: dur, iterations: Infinity, easing: 'linear' }),
            ];
            if (!rootEl.classList.contains('a7-in')) marqueeAnims.forEach((a) => a.pause());
          } else if (Math.abs(dur - marqueeDur) > 0.5 || Math.abs(step - marqueeGap) > 0.01) {
            const prog = marqueeDur > 0 ? (Number(marqueeAnims[0].currentTime) || 0) % marqueeDur / marqueeDur : 0;
            marqueeAnims[0].effect?.setKeyframes(k1);
            marqueeAnims[1].effect?.setKeyframes(k2);
            marqueeAnims.forEach((a) => {
              a.effect?.updateTiming({ duration: dur });
              a.currentTime = prog * dur;
            });
          }
          marqueeDur = dur;
          marqueeGap = step;
        }
      }
    }

    if (worksEl && workTrackEl && workCards[0]) {
      const cardW = workCards[0].offsetWidth || vw;
      const totalShift = (workCards.length - 1) * cardW + Math.max(0, cardW - vw);
      workTrackEl.style.setProperty('--fxe', `${totalShift.toFixed(1)}px`);
      const lastCard = workCards[workCards.length - 1];
      const text0 = workCards[0].querySelector('.a12-wtext');
      const startOff = (text0 && text0.offsetWidth > 2 ? text0.offsetLeft : grid.m) - vw * 0.5;
      const endOff = lastCard.offsetLeft + vw * 0.35;
      const d1 = 0.75 * vh;
      const d2 = 0.9 * vh;
      const baseH = Math.round(((130 + (workCards.length - 1) * 100) / 100) * vh);
      let sp = 1.1;
      let outH = baseH;
      for (let it = 0; it < 5; it++) {
        const ramp = 1.2 * vh;
        filmH0 = startOff - (sp * d1 * d1) / (2 * ramp);
        filmH1 = endOff + (sp * d2 * d2) / (2 * ramp);
        outH = Math.max(baseH, Math.round((filmH1 - filmH0) / 1.1 + 1.2 * vh - vh));
        const total = outH + vh;
        sp = (filmH1 - filmH0) / Math.max(1, total - Math.min(1.2 * vh, total * 0.45));
      }
      worksEl.style.height = `${outH}px`;
    }

    fitText(helloEl, helloEl?.querySelectorAll('.a12-hl')[1] || null, '--hfs', mobile ? vw - 2 * grid.m : ((vw - 2 * grid.m) * 7.4) / 12);
    heroBgRenderer?.resize();
    syncActiveNavPill();
  };

  updateLayout();
  document.fonts?.ready?.then(updateLayout);
  let resizeTimer = 0;
  const onResizeDebounced = () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(updateLayout, 120);
  };
  window.addEventListener('resize', onResizeDebounced);

  // Crystal state (NO cursor tracking fields!)
  const L = {
    shatterKind: 0,
    wAct: 0,
    hitX: 0,
    hitY: 0,
    away: 0,
    shatterAt: 0,
    pieceAct: [0, 0, 0],
    pieceMem: 0.8,
    formAt: 0,
    frost: 1,
    split: 0,
    pt: [],
    crack: 0,
    crackGlow: 0,
    caseOn: 0,
    caseI: -1,
    caseZ: 0,
    caseVis: 1,
    caseBoth: 0,
    chipAt: 0,
    shadowK: 1,
    countTxt: '',
    memI: -1,
    memK: 0,
    hov: 0,
    turn: 0,
    turnV: 0,
    charge: 0,
    spin: 0,
    x: vw * 0.5,
    y: vh * 0.5,
    R: 0,
    mag: 1.32,
    dream: 0,
    nightK: 0,
    alpha: 0,
    dnaAlpha: 0,
    ring: 0,
    tiltX: 0,
    tiltY: 0,
    vx: 0,
    vy: 0,
    vr: 0,
  };

  const state = {
    reduced,
    L,
    sky: [SKY_PALETTE.paper, SKY_PALETTE.paper],
    night: 0,
    covered: false,
    vel: 0,
    pieceOrder: [],
    pieceSize: [],
    pieceRad: [],
    pieceRmax: [],
    pieceScr: [],
    hideRects: null,
    myCircleMode: 'before',
    activeCircleIndex: 0,
    postDisc: {
      phase: 'none',
      transitionT: 0,
      orbitOut: 0,
      worksScatter: 0,
      worksFade: 1,
    },
    runOn: false,
    geoOpen: 0,
    geoWin: 0,
    mySenseProgress: 0,
    awardsProgress: 0,
    pearlMergeProgress: 0,
    pearlMergeBtnRect: { width: 210, height: 58 },
    contactProgress: 0,
    contactRetire: 0,
    contactGlass: null,
    contactLogoEmergence: null,
    donationHelix: null,
    supportHorizProgress: 0,
    supportVisible: false,
    heroBgSync: heroBgRenderer?.getSyncState?.() || null,
    caseIce: null,
    caseCanvas: null,
    caseFrags: null,
    caseChips: null,
  };

  // Orbital 3D text ring
  const workNames = workCards.map((el) => (el.getAttribute('aria-label') || '').replace(/\s+—.*$/, ''));
  const nWorks = workCards.length;
  const ring = { radK: 1.62, shown: -2, n: 0, g: [], phi: 0, o: 0, born: 0, leaveAt: 0, font: '', drawn: false, bF: [0, 0, 0, 0], bB: [0, 0, 0, 0] };
  const ringCanvases = new Map();
  const getRingCanvas = (host) => {
    if (!host) return null;
    let entry = ringCanvases.get(host);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.round(vw * dpr);
    const h = Math.round(vh * dpr);
    if (!entry) {
      const c = document.createElement('canvas');
      c.className = 'a12-ringcv';
      host.appendChild(c);
      const x = c.getContext('2d');
      if (!x) return null;
      entry = { c, x, dpr };
      ringCanvases.set(host, entry);
    }
    if (entry.c.width !== w || entry.c.height !== h) {
      entry.c.width = w; entry.c.height = h; entry.dpr = dpr;
      ring.drawn = true;
      entry.c.style.width = `${vw}px`;
      entry.c.style.height = `${vh}px`;
    }
    return entry;
  };
  const glyphCache = new Map();
  const getRingGlyph = (ch, w, h, blur = false) => {
    const k = `${ring.font}|${ch}|${w.toFixed(1)}${blur ? '|b' : ''}`;
    let c = glyphCache.get(k);
    if (!c) {
      if (glyphCache.size > 600) glyphCache.clear();
      c = document.createElement('canvas');
      c.width = Math.max(1, Math.ceil(w * 3));
      c.height = Math.max(1, Math.ceil(h * 3));
      const g = c.getContext('2d');
      if (!g) return null;
      g.scale(3, 3);
      if (blur) g.filter = 'blur(0.75px)';
      g.font = ring.font;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = '#fff';
      g.fillText(ch, w / 2, h / 2);
      glyphCache.set(k, c);
    }
    return c;
  };

  const setRingText = (idx) => {
    if (!ringBEl || !ringFEl) return;
    ring.shown = idx;
    ring.leaveAt = 0;
    ring.born = performance.now() / 1000;
    const card = workCards[idx];
    const kind = (card?.querySelector('.a12-wk')?.textContent || '').replace(/^\s*\d+\s*—\s*/, '').trim();
    const yr = (card?.querySelectorAll('.a12-wmeta dd')[1]?.textContent || '').trim();
    const orgs = Array.from(new Set(Array.from(recEl?.querySelectorAll('.a12-rtab .org') || []).map((el) => (el.textContent || '').trim()).filter(Boolean)));
    const text =
      idx === nWorks + 1
        ? 'YOUR PROJECT  ·  THE NEXT MEMORY  ·  SAY HELLO'
        : idx === nWorks
        ? (awardTotal > 0 || orgs.length ? [`${awardTotal} AWARDS`, ...orgs].join('  ·  ').toUpperCase() : 'SEN  ·  MY SENSE  ·  ARCHIVE')
        : [workNames[idx] || '', kind, yr].filter(Boolean).join('  ·  ').toUpperCase();

    ring.radK = 0.9 * (idx === nWorks ? 1.14 : vw < 760 ? 1.12 : 1.3);
    if (vw < 760) ring.radK *= 1.0185;
    const baseR = Math.max(80, L.R || 200);
    const fs = Math.round(clamp(baseR * 0.05, 10, 13.5));
    ringFEl.style.fontSize = ringBEl.style.fontSize = `${fs}px`;
    const cs = getComputedStyle(ringFEl);
    ring.font = `${cs.fontStyle} ${vw < 760 ? 400 : 300} ${fs}px ${cs.fontFamily}`;
    const mc = document.createElement('canvas').getContext('2d');
    if (!mc) return;
    mc.font = ring.font;
    const cw = (ch) => mc.measureText(ch).width + fs * 0.24;
    const unit = `${text}     ✦     `;
    const uLen = Array.from(unit).reduce((s, ch) => s + cw(ch), 0);
    const circ = 2 * Math.PI * baseR * ring.radK;
    const reps = Math.max(1, Math.round(circ / Math.max(1, uLen)));
    const chars = Array.from(unit.repeat(reps));
    const total = chars.reduce((s, ch) => s + cw(ch), 0);
    ring.g = [];
    let acc = 0;
    for (const ch of chars) {
      const w = cw(ch);
      const a = ((acc + w / 2) / total) * Math.PI * 2;
      acc += w;
      if (ch !== ' ') ring.g.push({ ch, w, h: fs * 1.25, a });
    }
    ring.n = ring.g.length;
  };

  // My Sense section orbit state
  const mySenseOrbit = { ang: null, t0: 0, fired: false, obs: null, fit: [1, 1, 1] };

  let rafId = 0;
  let lastT = performance.now();
  const startT = lastT;
  let lastScrollY = window.scrollY;
  let enteredAt = -1;
  let recStart = -1;
  let formStarted = -1;
  let filmScroll = 0;
  let activeWork = -1;
  let activeSec = '';
  let turnBase = 0;
  let turnGoal = 0;
  let toneNow = '';
  let frameCnt = 0;
  let circleWheelY = 0;
  let circleWheelInit = false;
  let panSm = 0;

  const getTopic5CenterY = () => {
    const lastCard = workCards[nWorks - 1];
    if (!worksEl || !lastCard) return 0;
    const cardW = workCards[0]?.offsetWidth || vw;
    const totalW = (nWorks - 1) * cardW + Math.max(0, cardW - vw);
    const span = worksEl.offsetHeight + vh;
    const ramp = Math.min(1.2 * vh, span * 0.45);
    const s0 = filmH0 || -vw;
    const s1 = filmH1 || totalW + vw;
    const slope = (s1 - s0) / Math.max(1, span - ramp);
    const targetX = lastCard.offsetLeft;
    const linStart = s0 + (slope * ramp) / 2;
    const linEnd = s1 - (slope * ramp) / 2;
    let u;
    if (targetX < linStart) {
      u = Math.sqrt(Math.max(0, (2 * ramp * (targetX - s0)) / Math.max(1e-6, slope)));
    } else if (targetX > linEnd) {
      u = span - Math.sqrt(Math.max(0, (2 * ramp * (s1 - targetX)) / Math.max(1e-6, slope)));
    } else {
      u = ramp + (targetX - linStart) / Math.max(1e-6, slope);
    }
    u = clamp(u, 0, span);
    const worksDocTop = worksEl.getBoundingClientRect().top + window.scrollY;
    return Math.round(worksDocTop - vh + u);
  };

  const getMySenseRingY = () => {
    if (!mySenseEl) return 0;
    return Math.round(mySenseEl.getBoundingClientRect().top + window.scrollY + vh * 1.55);
  };

  const getChandanCenterY = () => {
    if (!recEl) return 0;
    return Math.round(recEl.getBoundingClientRect().top + window.scrollY - 4);
  };

  const getExpertsDetailsY = () => {
    if (!recEl) return 0;
    return Math.round(recEl.getBoundingClientRect().top + window.scrollY + 180);
  };

  const makePlateauEase = (fromY, midY, toY, pauseStart, pauseEnd) => {
    const total = toY - fromY;
    const midFrac = Math.abs(total) > 1 ? (midY - fromY) / total : -1;
    if (midFrac <= 0.02 || midFrac >= 0.98) return smoothCruiseEase;
    return (t) => {
      const x = clamp(t, 0, 1);
      if (x <= pauseStart) return midFrac * smoothCruiseEase(x / pauseStart);
      if (x <= pauseEnd) return midFrac;
      return midFrac + (1 - midFrac) * smoothCruiseEase((x - pauseEnd) / (1 - pauseEnd));
    };
  };

  const startAutoGlide = (targetY, dir, duration, easingFn = smoothCruiseEase) => {
    if (!lenis?.scrollTo) return;
    const token = ++autoGlideToken;
    isAutoGliding = true;
    clearTimeout(autoUnlockTimer);
    autoUnlockTimer = 0;

    const finish = (fromTimeout = false) => {
      if (token !== autoGlideToken) return;
      clearTimeout(autoUnlockTimer);
      autoUnlockTimer = 0;
      isAutoGliding = false;
      inertiaDir = dir;
      inertiaGuardUntil = performance.now() + 650;
      if (fromTimeout && lenis?.isLocked) {
        lenis.scrollTo(window.scrollY, { immediate: true, force: true });
      }
    };

    autoUnlockTimer = setTimeout(() => finish(true), Math.round(duration * 1000) + 450);
    lenis.scrollTo(targetY, {
      duration,
      easing: easingFn,
      lock: true,
      force: true,
      immediate: false,
      onComplete: () => finish(false),
    });
  };

  const tryAutoTransition = (dir, e) => {
    if (isAutoGliding || isNavScrolling || state.covered) return false;
    const topic5Y = getTopic5CenterY();
    const ringY = getMySenseRingY();
    const sy = window.scrollY;
    const now = performance.now();

    if (dir > 0) {
      if (state.myCircleMode === 'after') {
        const lastCard = workCards[nWorks - 1];
        const arrivedAtTopic5 =
          activeWork === nWorks - 1 &&
          Boolean(lastCard) &&
          filmScroll >= lastCard.offsetLeft - vw * 0.08 &&
          sy >= topic5Y - 24 &&
          sy < ringY - 24;
        const inRunway = sy > topic5Y + 16 && sy < ringY - 24;
        if (arrivedAtTopic5 || inRunway) {
          e.preventDefault();
          e.stopPropagation?.();
          startAutoGlide(ringY, 1, 3.2, smoothCruiseEase);
          return true;
        }
      }

      if (recEl) {
        const chandanY = getChandanCenterY();
        const expertsY = getExpertsDetailsY();
        if (sy >= ringY - 48 && sy < chandanY - 12) {
          e.preventDefault();
          e.stopPropagation?.();
          startAutoGlide(expertsY, 1, 3.5, makePlateauEase(sy, chandanY, expertsY, 0.73, 0.83));
          return true;
        }
        if (sy >= chandanY - 12 && sy < expertsY - 24) {
          e.preventDefault();
          e.stopPropagation?.();
          startAutoGlide(expertsY, 1, 0.65, smoothCruiseEase);
          return true;
        }
      }
    } else if (dir < 0) {
      if (recEl) {
        const recDocTop = recEl.getBoundingClientRect().top + sy;
        if (sy > recDocTop + 340) {
          passedBelowExpertsAt = now;
        }
        if (sy > ringY + 48 && sy <= recDocTop + 260) {
          if (now - passedBelowExpertsAt < 450) {
            return false;
          }
          const chandanY = getChandanCenterY();
          e.preventDefault();
          e.stopPropagation?.();
          if (sy > chandanY + 12) {
            startAutoGlide(ringY, -1, 3.2, makePlateauEase(sy, chandanY, ringY, 0.19, 0.27));
          } else {
            startAutoGlide(ringY, -1, 2.4, smoothCruiseEase);
          }
          return true;
        }
      }

      if (sy > topic5Y + 24 && sy <= ringY + 48) {
        e.preventDefault();
        e.stopPropagation?.();
        startAutoGlide(topic5Y, -1, 3.0, smoothCruiseEase);
        return true;
      }
    }
    return false;
  };

  let evidencesToMySenseWheelCleanup = null;
  if (!reduced && lenis && worksEl && mySenseEl) {
    let lastStepTime = 0;
    const onEvidencesToMySenseWheel = (e) => {
      if (isAutoGliding || isNavScrolling || state.covered) return;
      const dy = e.deltaY;
      if (Math.abs(dy) < 0.01) return;
      const sy = window.scrollY;
      const worksDocTop = worksEl.getBoundingClientRect().top + sy;
      const worksEndY = worksDocTop + Math.max(0, worksEl.offsetHeight - vh);
      const mySenseSettledY = Math.round(mySenseEl.getBoundingClientRect().top + sy + vh * 1.55);
      const span = mySenseSettledY - worksEndY;
      if (span <= 10) return;

      const dir = dy > 0 ? 1 : -1;
      const inForwardSpan = dir > 0 && sy >= worksEndY - 8 && sy < mySenseSettledY - 2;
      const inBackwardSpan = dir < 0 && sy > worksEndY + 2 && sy <= mySenseSettledY + 8;
      if (!inForwardSpan && !inBackwardSpan) return;

      e.preventDefault();
      e.stopImmediatePropagation();

      const now = performance.now();
      if (now - lastStepTime < 240) return;
      lastStepTime = now;

      const step = span / 8;
      const nextY =
        dir > 0
          ? Math.min(mySenseSettledY, sy + step)
          : Math.max(worksEndY, sy - step);

      lenis.scrollTo(nextY, { duration: 0.35, force: true });
    };
    window.addEventListener('wheel', onEvidencesToMySenseWheel, { capture: true, passive: false });
    evidencesToMySenseWheelCleanup = () => {
      window.removeEventListener('wheel', onEvidencesToMySenseWheel, { capture: true });
    };
  }

  let autoTransitionCleanup = null;
  if (!reduced && lenis && worksEl && mySenseEl && nWorks > 0) {
    let touchStartY = 0;
    let touchHandled = false;

    const onAutoWheel = (e) => {
      const now = performance.now();
      if (isAutoGliding) {
        e.preventDefault();
        e.stopPropagation();
        lastWheelTime = now;
        return;
      }
      const dy = e.deltaY;
      if (Math.abs(dy) < 0.01) return;
      const dir = dy > 0 ? 1 : -1;

      if (now < inertiaGuardUntil) {
        if (dir === inertiaDir && now - lastWheelTime <= 140) {
          e.preventDefault();
          e.stopPropagation();
          lastWheelTime = now;
          return;
        }
        inertiaGuardUntil = 0;
        inertiaDir = 0;
      }

      lastWheelTime = now;
      tryAutoTransition(dir, e);
    };

    const onAutoTouchStart = (e) => {
      if (e.touches && e.touches.length === 1) {
        touchStartY = e.touches[0].clientY;
        touchHandled = false;
        inertiaGuardUntil = 0;
        inertiaDir = 0;
      }
    };

    const onAutoTouchMove = (e) => {
      if (isAutoGliding) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      if (!e.touches || e.touches.length !== 1 || touchHandled) return;
      const dy = touchStartY - e.touches[0].clientY;
      if (Math.abs(dy) < 10) return;
      const dir = dy > 0 ? 1 : -1;
      if (tryAutoTransition(dir, e)) {
        touchHandled = true;
      }
    };

    const onAutoKeyDown = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target;
      if (target instanceof HTMLElement && (target.matches('input, textarea, select') || target.isContentEditable)) {
        return;
      }
      const isSpace = e.key === ' ' || e.code === 'Space';
      const isDown = e.key === 'ArrowDown' || e.key === 'PageDown' || (isSpace && !e.shiftKey);
      const isUp = e.key === 'ArrowUp' || e.key === 'PageUp' || (isSpace && e.shiftKey);
      if (!isDown && !isUp) return;
      if (isSpace && target instanceof HTMLElement && target.closest('button, a, summary')) {
        return;
      }
      if (isAutoGliding) {
        e.preventDefault();
        return;
      }
      inertiaGuardUntil = 0;
      inertiaDir = 0;
      tryAutoTransition(isDown ? 1 : -1, e);
    };

    window.addEventListener('wheel', onAutoWheel, { passive: false, capture: true });
    window.addEventListener('touchstart', onAutoTouchStart, { passive: true, capture: true });
    window.addEventListener('touchmove', onAutoTouchMove, { passive: false, capture: true });
    window.addEventListener('keydown', onAutoKeyDown, { capture: true });

    autoTransitionCleanup = () => {
      window.removeEventListener('wheel', onAutoWheel, { capture: true });
      window.removeEventListener('touchstart', onAutoTouchStart, { capture: true });
      window.removeEventListener('touchmove', onAutoTouchMove, { capture: true });
      window.removeEventListener('keydown', onAutoKeyDown, { capture: true });
    };
  }

  const update = (now) => {
    const dt = Math.min(0.05, (now - lastT) / 1000) || 0.016;
    lastT = now;
    const o = (now - startT) / 1000;
    const m = now / 1000;
    const sy = window.scrollY;
    state.vel = damp(state.vel, (sy - lastScrollY) / Math.max(dt, 0.001), 10, dt);
    lastScrollY = sy;

    const mobile = vw < 760;
    const minDim = Math.min(vw, vh);

    if (enteredAt < 0 && !state.covered && o > 0.25) {
      enteredAt = o;
      rootEl.classList.add('a7-in');
      marqueeAnims.forEach((a) => a.play());
    }
    const enterElapsed = enteredAt < 0 ? 0 : o - enteredAt;
    setVar(linesEl, '--lines', easeOut(clamp((enterElapsed - 0.1) / 1.4)));
    if (state.covered) return;

    if (frameCnt++ % 3 === 0) {
      for (const el of revealEls) {
        if (!el.classList.contains('in') && el.getBoundingClientRect().top < vh * 0.96) {
          el.classList.add('in');
        }
      }
    }

    const targets = [];
    const visWeight = (r) => clamp((Math.min(r.bottom, vh * 0.75) - Math.max(r.top, vh * 0.25)) / (vh * 0.5));
    let splitWant = 0;
    let pieceActs = [0, 0, 0];
    let pieceMem = 0.8;
    let crackWant = 0;
    let crackGlowWant = 0;
    let splitPositions = null;
    let turnStrength = 0;

    state.runOn = false;

    // 1. HERO (2.5D depth-map parallax, Phase 1 pinned dolly-in + UI fade, Phase 2 curtain reveal)
    if (heroEl) {
      const r = heroEl.getBoundingClientRect();
      const pinSpan = Math.max(1, heroEl.offsetHeight - vh);
      const scrolledInHero = Math.max(0, -r.top);
      const heroVisible = r.bottom > 0 && r.top < vh;
      const dollyProgress = clamp(scrolledInHero / pinSpan, 0, 1);
      const curtainOffset = clamp(scrolledInHero - pinSpan, 0, vh + 24);

      const aboutRect = aboutEl ? aboutEl.getBoundingClientRect() : null;
      const aboutStickyRect = aboutStickyEl ? aboutStickyEl.getBoundingClientRect() : aboutRect;
      const myCircleRect = myCircleEl ? myCircleEl.getBoundingClientRect() : null;
      const aboutTopNorm = aboutRect ? aboutRect.top / Math.max(1, vh) : 2;
      const aboutStageTopNorm = aboutStickyRect ? aboutStickyRect.top / Math.max(1, vh) : aboutTopNorm;
      const myCircleTopNorm = myCircleRect ? myCircleRect.top / Math.max(1, vh) : 3;
      heroBgRenderer?.setHeroBgScroll(dollyProgress, curtainOffset, heroVisible, aboutTopNorm, {
        myCircleTopNorm,
        aboutStageTopNorm,
        aboutVideoEl,
      });

      const uiFade = easeOut(clamp(dollyProgress / 0.72, 0, 1));
      const uiOpacity = 1 - uiFade;
      const uiShiftY = -20 * uiFade;
      if (heroUiEl) {
        setVar(heroUiEl, 'opacity', uiOpacity.toFixed(4));
        setVar(heroUiEl, 'transform', `translate3d(0,${uiShiftY.toFixed(2)}px,0)`);
        setVar(heroUiEl, 'pointer-events', uiOpacity < 0.05 ? 'none' : 'auto');
      } else {
        const shift = `translate3d(0,${uiShiftY.toFixed(2)}px,0)`;
        setVar(nameEl, 'transform', shift);
        setVar(heroMeta, 'transform', shift);
        setVar(heroHint, 'transform', shift);
        setVar(heroX, 'transform', shift);
      }

      if (heroStageEl) {
        setVar(heroStageEl, 'transform', curtainOffset > 0 ? `translate3d(0,${curtainOffset.toFixed(2)}px,0)` : 'none');
      }
      if (heroBgCanvasEl) {
        setVar(heroBgCanvasEl, 'transform', curtainOffset > 0 ? `translate3d(0,${(-curtainOffset * 0.38).toFixed(2)}px,0)` : 'none');
      }

      if (r.bottom > -vh) {
        const portrait = !mobile && vh > vw * 1.1;
        const midY = vh * 0.5;
        const wVis = r.bottom > vh * 0.55 ? 1 : visWeight(r);
        state.runOn = wVis > 0.6 && r.top > -vh * 0.3;
        const bobX = reduced ? 0 : Math.sin(o * 0.45) * minDim * 0.014;
        const bobY = reduced ? 0 : Math.cos(o * 0.62) * minDim * 0.018;
        targets.push({
          x: vw * 0.5 + bobX,
          y: midY - minDim * 0.03 + bobY,
          R: (mobile ? minDim * 0.28 * 1.1 : minDim * (portrait ? 0.25 : 0.275)) * 1.32,
          mag: 1.34,
          dream: 0,
          w: wVis,
          mk: 0.95,
          mi: nWorks ? Math.floor(Math.max(0, o - 1.6) / 3.6) % nWorks : -1,
          lb: 1 - smoothstep(0, vh * 0.25, -r.top),
        });
      }
    }

    // 2. ABOUT
    if (aboutEl) {
      guardAboutVideoLoop?.();
      const r = aboutEl.getBoundingClientRect();
      if (r.bottom > -vh && r.top < vh * 2) {
        const bobY = reduced ? 0 : Math.sin(o * 0.5) * 8;
        targets.push({
          x: vw * (mobile ? 0.76 : 0.74),
          y: (mobile ? vh - 170 : vh * 0.5) + bobY,
          R: minDim * (mobile ? 0.135 : 0.2) * 1.21,
          mag: 1.3,
          dream: 0,
          w: visWeight(r),
          mk: 0,
        });
      }
    }

    // 3. MY CIRCLE
    const wr = worksEl ? worksEl.getBoundingClientRect() : null;
    let exitT = 0;
    let circleDnaFade = 0;
    let circleScrollProgress = 0;
    if (myCircleEl && circleRows.length) {
      const r = myCircleEl.getBoundingClientRect();
      let bestIdx = 0;
      let circleWeight = 0;

      if (r.top > vh * 0.12) {
        state.myCircleMode = 'before';
        bestIdx = 0;
        circleDnaFade = 0;
        circleScrollProgress = 0;
        exitT = 0;
        circleWeight = 0;
      } else if (r.bottom >= vh) {
        state.myCircleMode = 'active';
        exitT = 0;
        if (r.top > 0) {
          const entryT = smoothstep(vh * 0.12, 0, r.top);
          circleDnaFade = entryT;
          circleWeight = entryT;
          circleScrollProgress = 0;
          bestIdx = 0;
        } else {
          const scrollable = Math.max(1, r.height - vh);
          circleScrollProgress = clamp(-r.top / scrollable, 0, 1);
          bestIdx = Math.min(circleRows.length - 1, Math.floor(circleScrollProgress * circleRows.length));
          circleDnaFade = 1;
          circleWeight = 1;
        }
      } else {
        state.myCircleMode = 'after';
        exitT = wr
          ? clamp((vh * 0.6 - wr.top) / Math.max(1, vh * 0.6), 0, 1)
          : clamp((vh - r.bottom) / Math.max(1, vh * 0.6), 0, 1);
        bestIdx = circleRows.length - 1;
        circleScrollProgress = 1;
        circleDnaFade = 1 - smoothstep(0.0, 0.25, exitT);
        circleWeight = r.bottom > -vh ? 1 - smoothstep(0.0, 0.75, exitT) : 0;
      }

      state.activeCircleIndex = bestIdx;
      circleRows.forEach((el, idx) => {
        const on = idx === bestIdx ? '1' : '0';
        if (el.dataset.on !== on) el.dataset.on = on;
      });

      if (r.bottom > -vh && r.top < vh * 2) {
        if (circleTrackEl) {
          const activeRow = circleRows[bestIdx];
          const wheelMid = (circleWheelEl?.clientHeight || vh) * 0.5;
          const rowMid = activeRow.offsetTop + activeRow.offsetHeight * 0.5;
          const targetWheelY = wheelMid - rowMid;
          circleWheelY = circleWheelInit && !reduced ? damp(circleWheelY, targetWheelY, 10, dt) : targetWheelY;
          circleWheelInit = true;
          setVar(circleTrackEl, 'transform', `translate3d(0,${circleWheelY.toFixed(1)}px,0)`);
        }
        if (circleWeight > 0.01) {
          if (activeSec !== 'my-circle') {
            activeSec = 'my-circle';
            turnBase = Math.round(L.turn / (Math.PI / 3)) * (Math.PI / 3) - (Math.PI / 3) * bestIdx;
          }
          turnGoal = turnBase + (Math.PI / 3) * bestIdx;
          turnStrength = Math.max(turnStrength, circleWeight);
        }
        if (circleWeight > 5e-4) {
          const activeRect = circleRows[bestIdx].getBoundingClientRect();
          targets.push({
            x: vw * (mobile ? 0.84 : 0.8),
            y: mobile ? vh - 170 : (r.top <= 0 && r.bottom >= vh ? vh * 0.5 : clamp(activeRect.top + activeRect.height / 2, vh * 0.32, vh * 0.68)),
            R: minDim * (mobile ? 0.1 : 0.18) * 1.21,
            mag: 1.3,
            dream: 0,
            w: circleWeight,
            mk: 0,
          });
        }
      }
    }

    // 4. EVIDENCES (horizontal scroll + 10-pearl spiral-out & 3D scatter)
    state.hideRects = null;
    if (state.myCircleMode !== 'after') {
      state.postDisc.phase = 'none';
      state.postDisc.transitionT = 0;
      state.postDisc.orbitOut = 0;
      state.postDisc.worksScatter = 0;
      state.postDisc.worksFade = 1;
    } else {
      let worksFade = 1;
      if (worksEl) {
        const wr = worksEl.getBoundingClientRect();
        const span = worksEl.offsetHeight + vh;
        const u = clamp(vh - wr.top, 0, span);
        worksFade = 1 - smoothstep(span - 1.05 * vh, span - 0.42 * vh, u);
      }
      const orbitOut = smoothstep(0.05, 0.55, exitT);
      const worksScatter = smoothstep(0.55, 1.0, exitT);
      state.postDisc.transitionT = Number.isFinite(exitT) ? clamp(exitT, 0, 1) : 0;
      state.postDisc.orbitOut = Number.isFinite(orbitOut) ? clamp(orbitOut, 0, 1) : 0;
      state.postDisc.worksScatter = Number.isFinite(worksScatter) ? clamp(worksScatter, 0, 1) : 0;
      state.postDisc.worksFade = Number.isFinite(worksFade) ? clamp(worksFade, 0, 1) : 1;
      state.postDisc.phase = worksScatter > 0.001 ? 'worksScatter' : (orbitOut > 0.001 ? 'orbitOut' : 'none');
    }

    if (worksEl && nWorks) {
      const r = worksEl.getBoundingClientRect();
      if (r.bottom > -vh && r.top < vh * 2) {
        const cardW = workCards[0]?.offsetWidth || vw;
        const totalW = (nWorks - 1) * cardW + Math.max(0, cardW - vw);
        const span = worksEl.offsetHeight + vh;
        const ramp = Math.min(1.2 * vh, span * 0.45);
        const s0 = filmH0 || -vw;
        const s1 = filmH1 || totalW + vw;
        const slope = (s1 - s0) / Math.max(1, span - ramp);
        const u = clamp(vh - r.top, 0, span);
        const targetScroll = u < ramp ? s0 + (slope * u * u) / (2 * ramp) : u > span - ramp ? s1 - (slope * (span - u) * (span - u)) / (2 * ramp) : s0 + (slope * ramp) / 2 + slope * (u - ramp);
        filmScroll = Math.abs(targetScroll - filmScroll) > vw * 2.5 ? targetScroll : damp(filmScroll, targetScroll, 9, dt);
        const p = filmScroll / cardW;

        if (workTrackEl) setVar(workTrackEl, 'transform', `translate3d(${(-filmScroll).toFixed(1)}px,0,0)`);
        const trFade = (() => {
          const eIn = smoothstep(0.45 * vh, 1.35 * vh, u);
          const eOut = 1 - smoothstep(span - 1.35 * vh, span - 0.45 * vh, u);
          return easeIO(eIn) * easeIO(eOut);
        })();
        if (workTrackEl) setVar(workTrackEl, 'opacity', trFade > 0.999 ? '' : trFade.toFixed(3));

        const rects = [];
        for (const el of workPlates) {
          if (rects.length >= 6) break;
          const img = el.querySelector('img');
          if (img && img.style.opacity === '0') continue;
          const rr = el.getBoundingClientRect();
          if (rr.width > 2 && rr.right > 0 && rr.left < vw && rr.bottom > 0 && rr.top < vh) {
            const k = 1 - trFade;
            if (k < 0.995) rects.push([rr.left + (rr.width / 2) * k, rr.top + (rr.height / 2) * k, rr.right - (rr.width / 2) * k, rr.bottom - (rr.height / 2) * k]);
          }
        }
        state.hideRects = rects;

        const curIdx = Math.max(0, Math.min(nWorks - 1, Math.floor(p + 0.4)));
        if (curIdx !== activeWork) {
          activeWork = curIdx;
          if (workCountEl) workCountEl.textContent = `${pad2(curIdx + 1)} / ${pad2(nWorks)}`;
          workCards.forEach((c, i) => { c.inert = i !== curIdx; });
        }

        const wVis = state.myCircleMode === 'after' ? (r.top <= 1 && r.bottom >= vh - 1 ? 1 : visWeight(r) * 0.8) : 0;
        if (wVis > 0.01) {
          if (activeSec !== 'works') {
            activeSec = 'works';
            turnBase = L.turn - ((Math.PI * 2) / 3) * p;
          }
          turnGoal = turnBase + ((Math.PI * 2) / 3) * p;
          turnStrength = Math.max(turnStrength, wVis);
        }

        targets.push({
          x: vw * 0.5,
          y: vh * 0.5,
          R: minDim * (mobile ? 0.2 : 0.21) * 1.21,
          mag: 1.3,
          dream: 0,
          w: wVis,
          mk: 0,
          mi: activeWork,
        });
      }
    }

    // 5. MY SENSE SECTION (Sky transitions to Night + Orbiting 3D Shards Portal!)
    state.geoOpen = 0;
    state.geoWin = 0;
    let mySenseProgress = 0;
    let awardsProgress = 0;
    let pearlMergeProgress = 0;
    let nightK = 0;
    let isDawn = false;
    let mySenseBaseR = mobile ? Math.min(vw * 0.25, vh * 0.135) : Math.min(vw * 0.17, vh * (vw / vh < 1.55 && vw > vh ? 0.2 : 0.26));
    let mySenseLogoIn = 0;
    let mySenseDissolveK = 0;
    let mySenseChandanIn = 0;
    if (mySenseEl && mySensePinEl) {
      const r = mySenseEl.getBoundingClientRect();
      const span = Math.max(1, (mySenseEl.offsetHeight - vh) / vh);
      const rawProg = vh > 0 ? -r.top / vh : -1;
      const prog = Number.isFinite(rawProg) ? rawProg : -1;
      const rawMySenseProg = smoothstep(-0.75, 1.55, prog);
      const rawAwardsProg = clamp((prog - 1.55) / Math.max(1, span - 1.55), 0, 1);
      mySenseProgress = Number.isFinite(rawMySenseProg) ? clamp(rawMySenseProg, 0, 1) : 0;
      awardsProgress = Number.isFinite(rawAwardsProg) ? clamp(rawAwardsProg, 0, 1) : 0;
      nightK = smoothstep(-0.95, 0.05, prog);
      const baseR = mySenseBaseR;
      const portalIn = easeIO(smoothstep(0.3, 0.62, prog)) * (1 - easeIO(smoothstep(span - 0.6, span - 0.12, prog)));
      setVar(mySensePinEl, '--wr', `${(baseR * (mobile ? 1.5 : 1.75)).toFixed(1)}px`);
      setVar(mySensePinEl, '--dy', '0px');
      setVar(mySensePinEl, '--dc', `${(vh / 2).toFixed(1)}px`);

      mySenseLogoIn = clamp(easeOut(smoothstep(0.82, 1.0, mySenseProgress)), 0, 1);
      mySenseDissolveK = clamp(easeIO(smoothstep(0.12, 0.65, awardsProgress)), 0, 1);
      mySenseChandanIn = clamp(easeOut(smoothstep(0.55, 0.99, awardsProgress)), 0, 1);

      if (r.bottom > -vh && r.top < vh * 2) {
        const orbK = easeIO(smoothstep(0.24, 0.56, prog)) * (1 - easeIO(smoothstep(span - 0.62, span - 0.16, prog)));
        state.geoOpen = orbK;
        const preCrack = Math.max(smoothstep(-0.35, 0.22, prog) * (1 - smoothstep(span - 0.2, span + 0.2, prog)), 0);
        crackWant = Math.max(crackWant, orbK > 0.001 ? 0 : preCrack);
        crackGlowWant = Math.max(crackGlowWant, orbK > 0.001 ? 0 : preCrack * smoothstep(-0.1, 0.24, prog));

        const order = state.pieceOrder;
        if (order.length) {
          const rads = state.pieceRmax || [];
          const scr = state.pieceScr || [];
          if (orbK <= 5e-4) {
            mySenseOrbit.ang = null;
            mySenseOrbit.fired = false;
          } else if (!mySenseOrbit.ang) {
            mySenseOrbit.t0 = o;
            mySenseOrbit.ang = order.map((idx, rank) => {
              const s = scr[idx];
              return s && Math.hypot(s[0], s[1]) > 0.5 ? Math.atan2(s[1], s[0]) : -Math.PI / 2 + rank * 2.4;
            });
          }
          if (orbK > 0.03 && !mySenseOrbit.fired) {
            mySenseOrbit.fired = true;
            L.shatterKind = 3;
            L.shatterAt = m;
          }
          const aSc = mobile ? 0.9 : 1;
          const ySq = mobile ? 0.78 : 0.92;
          const elapsed = mySenseOrbit.ang ? o - mySenseOrbit.t0 : 0;
          const winR = baseR * Math.max(portalIn, orbK) * 1.1;
          state.geoWin = orbK > 0.002 ? winR : 0;

          const ptArr = Array(order.length);
          order.forEach((pIdx, rank) => {
            const tier = rank < 3 ? 0 : rank < 6 ? 1 : 2;
            const subR = rank - 6;
            const sz = baseR * aSc * (tier === 0 ? [0.92, 0.823, 0.738][rank] : tier === 1 ? [0.42, 0.33, 0.26][rank - 3] : Math.max(0.035, [0.2, 0.12, 0.17, 0.07, 0.14, 0.05, 0.1, 0.04][subR % 8] * 0.93 ** Math.floor(subR / 8)));
            const ang = (mySenseOrbit.ang ? mySenseOrbit.ang[rank] : -Math.PI / 2 + rank * 2.4) + elapsed * (0.045 + tier * 0.025);
            const dist = tier === 0 ? (baseR * 1.12 + sz * 0.95) * 1.04 : tier === 1 ? baseR * 1.98 + sz : baseR * (2.42 + (subR % 3) * 0.2) + sz;
            ptArr[pIdx] = {
              x: vw / 2 + Math.cos(ang) * dist,
              y: vh / 2 + Math.sin(ang) * dist * (tier === 0 ? ySq * 0.8 : ySq),
              z: tier === 0 ? baseR * [0.2, 0.08, -0.06][rank] : tier === 1 ? -baseR * 0.15 : -baseR * 0.3,
              s: sz / ((rads[pIdx] || 0.6) * 0.8),
            };
          });
          if (orbK > 0.002 || !splitPositions) splitPositions = ptArr;
          splitWant = Math.max(splitWant, orbK);
        }

        targets.push({
          x: vw / 2,
          y: vh / 2,
          R: baseR * 1.32,
          mag: 1.06,
          dream: 0,
          mk: 0.8 * (1 - smoothstep(-0.3, 0.1, prog)),
          mi: nWorks ? Math.floor(o / 2.4) % nWorks : -1,
          w: visWeight(r) * (r.top <= 1 && r.bottom >= vh - 1 ? 1.5 : 1),
        });
      }
    }
    state.myCircleMode = state.myCircleMode === 'active' || state.myCircleMode === 'after' ? state.myCircleMode : 'before';
    state.activeCircleIndex = Number.isFinite(state.activeCircleIndex) ? state.activeCircleIndex : 0;
    state.mySenseProgress = Number.isFinite(mySenseProgress) ? clamp(mySenseProgress, 0, 1) : 0;
    state.awardsProgress = Number.isFinite(awardsProgress) ? clamp(awardsProgress, 0, 1) : 0;

    // 6. EXPERTS (Portrait, Designation, Time-Based Typing Bio + Fluid Pearl Merge -> Liquid Glass View More)
    let detailsEntered = false;
    let recScrolledPx = 0;
    let recScrollablePx = 1500;
    let contactProgress = 0;
    if (recEl) {
      const awardsRect = recEl.getBoundingClientRect();
      if (sy > awardsRect.top + sy + 340) {
        passedBelowExpertsAt = performance.now();
      }
      recScrollablePx = Math.max(1, recEl.offsetHeight - vh);
      const rawScrolledPx = Number.isFinite(awardsRect.top) ? -awardsRect.top : 0;
      recScrolledPx = clamp(rawScrolledPx, 0, recScrollablePx);

      // Beat 1 — Threshold-triggered at ~2 scrolls (120px)
      detailsEntered = recScrolledPx >= 120;
      if (detailsEntered && !detailsActive) {
        detailsActive = true;
        awardsPinEl?.classList.add('is-details');
        startBioTyping();
      } else if (!detailsEntered && detailsActive) {
        detailsActive = false;
        awardsPinEl?.classList.remove('is-details');
        stopBioTyping({ reset: true });
      }

      // Beat 2 — Fluid Pearl Merge (scrolledPx: 420 -> 1020)
      const rawMerge = clamp((recScrolledPx - 420) / 600, 0, 1);
      pearlMergeProgress = Number.isFinite(rawMerge) ? rawMerge : 0;
    } else if (detailsActive) {
      detailsActive = false;
      awardsPinEl?.classList.remove('is-details');
      stopBioTyping({ reset: true });
    }

    const ctTop = ctEl ? ctEl.getBoundingClientRect().top : vh * 2;
    const contactFade = ctEl ? clamp(1 - smoothstep(vh * 0.92, vh * 0.35, ctTop), 0, 1) : 1;
    const contactRetire = ctEl ? clamp(smoothstep(vh * 0.92, vh * 0.30, ctTop), 0, 1) : 0;
    state.pearlMergeProgress = Number.isFinite(pearlMergeProgress) ? clamp(pearlMergeProgress, 0, 1) : 0;
    if (expertsViewMoreBtn && expertsViewMoreBtn.offsetWidth > 0 && expertsViewMoreBtn.offsetHeight > 0) {
      state.pearlMergeBtnRect.width = expertsViewMoreBtn.offsetWidth;
      state.pearlMergeBtnRect.height = expertsViewMoreBtn.offsetHeight;
    }
    state.contactRetire = Number.isFinite(contactRetire) ? contactRetire : 0;

    // Beat 3 — Multi-Plane Parallax Closing Animation on #recognition Exit / CONTACT Approach
    const postRevealExit = recEl ? smoothstep(1220, Math.max(1260, recScrollablePx), recScrolledPx) : 0;
    const rawExpertsExit = detailsEntered ? clamp(Math.max(postRevealExit * 0.35, contactRetire), 0, 1) : 0;
    const expertsExitK = easeOut(rawExpertsExit);
    const motionExitK = reduced ? 0 : expertsExitK;
    const exitFade = clamp((1 - smoothstep(0.24, 0.94, expertsExitK)) * contactFade, 0, 1);
    const isExitingExperts = expertsExitK > 0.001;
    awardsPinEl?.classList.toggle('is-exiting', isExitingExperts);
    dreamLogoEl?.classList.toggle('is-exiting', isExitingExperts);

    // Interactive Button Handoff (lockstep cross-fade with damped 3D liquid-glass merge mesh)
    const mergeVisT = Number.isFinite(state.pearlMergeSm) ? state.pearlMergeSm : state.pearlMergeProgress;
    const vmIn = reduced
      ? smoothstep(0.76, 0.96, state.pearlMergeProgress)
      : smoothstep(0.82, 0.97, mergeVisT);
    const vmAlpha = clamp(vmIn * exitFade, 0, 1);
    if (expertsViewMoreBtn) {
      setVar(expertsViewMoreBtn, '--vm-opacity', vmAlpha.toFixed(4));
      setVar(expertsViewMoreBtn, '--vm-scale', (reduced ? 1 : lerp(0.985, 1.0, vmIn)).toFixed(4));
      setVar(expertsViewMoreBtn, '--vm-blur', `${(reduced ? 0 : (1 - vmIn) * 1.5).toFixed(2)}px`);
      setVar(expertsViewMoreBtn, '--vm-exit-y', `${(-20 * motionExitK).toFixed(2)}px`);
      const vmInteractive = vmAlpha > 0.35 && !isExitingExperts;
      setVar(expertsViewMoreBtn, '--vm-pe', vmInteractive ? 'auto' : 'none');
      expertsViewMoreBtn.tabIndex = vmInteractive ? 0 : -1;
    }

    const detailsK = detailsEntered ? 1 : 0;
    const textFade = 1;
    const textDriftY = 0;
    const copyOpacity = detailsEntered ? 1 : 0;
    const logoW = mySenseBaseR * (mobile ? 1.55 : 1.85);
    const chandanGap = logoW * 0.065;
    const senLeftPx = (vw - logoW) * 0.5 + logoW * 0.3092;
    const maxChandanW = Math.max(72, senLeftPx - chandanGap - Math.max(16, vw * 0.03));
    const chandanW = Math.min(logoW * 1.2912, maxChandanW);
    const wordmarkW = logoW * 0.4042 + chandanGap + chandanW;
    const targetWordmarkW = vw * (mobile ? 0.46 : 0.345);
    const targetScale = clamp(targetWordmarkW / Math.max(1, wordmarkW), 0.52, 0.86);
    const cOffsetFromCenter = -(logoW * 0.1908 + chandanGap + chandanW);
    const copyLeftPx = vw * (mobile ? 0.32 : 0.295);
    const lockupCenterY = vh * (mobile ? 0.33 : 0.36);
    const targetLockupX = copyLeftPx - vw * 0.5 - cOffsetFromCenter * targetScale;
    const targetLockupY = lockupCenterY - vh * 0.5;
    const lockupScale = 1 + (targetScale - 1) * detailsK;
    const lockupX = targetLockupX * detailsK;
    const lockupY = targetLockupY * detailsK;
    const senBottomFromCenter = logoW * (120.535 / 1950.06);
    const chandanBottomFromCenter = logoW * (6.35 / 1950.06) + chandanW * (174.42 / 2010.32) * 0.5;
    const lockupBottomPx = lockupCenterY + Math.max(senBottomFromCenter, chandanBottomFromCenter) * targetScale;

    if (dreamLogoEl) {
      const logoOpacity = clamp(mySenseLogoIn * textFade, 0, 1);
      const logoY = textDriftY;
      setVar(dreamLogoEl, '--dream-logo-w', `${logoW.toFixed(1)}px`);
      setVar(dreamLogoEl, '--dream-logo-opacity', logoOpacity);
      setVar(dreamLogoEl, '--dream-logo-visibility', logoOpacity * exitFade > 0.001 ? 'visible' : 'hidden');
      setVar(dreamLogoEl, '--dream-logo-scale', 0.92 + 0.08 * mySenseLogoIn);
      setVar(dreamLogoEl, '--dream-logo-y', `${logoY.toFixed(1)}px`);
      setVar(dreamLogoEl, '--dream-logo-blur', `${((1 - mySenseLogoIn) * 6).toFixed(2)}px`);
      setVar(dreamLogoEl, '--dream-lockup-opacity', 1);
      setVar(dreamLogoEl, '--dream-lockup-scale', lockupScale.toFixed(4));
      setVar(dreamLogoEl, '--dream-lockup-x', `${lockupX.toFixed(1)}px`);
      setVar(dreamLogoEl, '--dream-lockup-y', `${lockupY.toFixed(1)}px`);
      setVar(dreamLogoEl, '--dream-exit-y', `${(-42 * motionExitK).toFixed(2)}px`);
      setVar(dreamLogoEl, '--dream-exit-scale', (1 - 0.025 * motionExitK).toFixed(4));
      setVar(dreamLogoEl, '--dream-exit-opacity', exitFade.toFixed(4));
      setVar(dreamLogoEl, '--dream-dissolve-opacity', 1 - mySenseDissolveK);
      setVar(dreamLogoEl, '--dream-dissolve-scale', 1 - mySenseDissolveK * 0.08);
      setVar(dreamLogoEl, '--dream-dissolve-blur', `${(mySenseDissolveK * 8).toFixed(2)}px`);
      setVar(dreamLogoEl, '--dream-chandan-w', `${chandanW.toFixed(1)}px`);
      setVar(dreamLogoEl, '--dream-chandan-gap', `${chandanGap.toFixed(1)}px`);
      setVar(dreamLogoEl, '--dream-chandan-opacity', clamp(mySenseChandanIn, 0, 1));
      setVar(dreamLogoEl, '--dream-chandan-visibility', mySenseChandanIn * textFade * exitFade > 0.001 ? 'visible' : 'hidden');
      setVar(dreamLogoEl, '--dream-chandan-x', `${((1 - mySenseChandanIn) * 14).toFixed(1)}px`);
      setVar(dreamLogoEl, '--dream-chandan-blur', `${((1 - mySenseChandanIn) * 6).toFixed(2)}px`);
    }

    if (awardsPinEl) {
      const portraitX = detailsEntered ? 0 : -120;
      const subtitleY = detailsEntered ? 0 : 14;
      setVar(awardsPinEl, '--dream-portrait-opacity', detailsK);
      setVar(awardsPinEl, '--dream-portrait-visibility', detailsEntered && exitFade > 0.001 ? 'visible' : 'hidden');
      setVar(awardsPinEl, '--dream-portrait-x', `${portraitX}px`);
      setVar(awardsPinEl, '--experts-exit-portrait-x', `${(-18 * motionExitK).toFixed(2)}px`);
      setVar(awardsPinEl, '--experts-exit-portrait-y', `${(-64 * motionExitK).toFixed(2)}px`);
      setVar(awardsPinEl, '--experts-exit-portrait-scale', (1 - 0.04 * motionExitK).toFixed(4));
      setVar(awardsPinEl, '--experts-exit-portrait-opacity', exitFade.toFixed(4));
      setVar(awardsPinEl, '--dream-copy-left', `${copyLeftPx.toFixed(1)}px`);
      setVar(awardsPinEl, '--dream-lockup-bottom', `${lockupBottomPx.toFixed(1)}px`);
      setVar(awardsPinEl, '--dream-copy-opacity', copyOpacity.toFixed(4));
      setVar(awardsPinEl, '--dream-copy-y', `${textDriftY.toFixed(1)}px`);
      setVar(awardsPinEl, '--experts-exit-copy-y', `${(-34 * motionExitK).toFixed(2)}px`);
      setVar(awardsPinEl, '--experts-exit-opacity', exitFade.toFixed(4));
      setVar(awardsPinEl, '--dream-subtitle-opacity', detailsK);
      setVar(awardsPinEl, '--dream-subtitle-visibility', detailsEntered && exitFade > 0.001 ? 'visible' : 'hidden');
      setVar(awardsPinEl, '--dream-subtitle-y', `${subtitleY}px`);
      setVar(awardsPinEl, '--dream-bio-opacity', detailsK);
      setVar(awardsPinEl, '--dream-bio-visibility', detailsEntered && exitFade > 0.001 ? 'visible' : 'hidden');
    }

    // 7. CONTACT + PINNED HORIZONTAL DONATION/NEWSLETTER SHOWCASE
    const isHorizPinned = vw >= 860;
    let panRaw = 0;
    let ctRect = null;
    if (ctEl) {
      ctRect = ctEl.getBoundingClientRect();
      isDawn = ctRect.top < vh * 1.6;
      nightK *= 1 - smoothstep(vh * 0.92, vh * 0.18, ctRect.top);
      state.supportVisible = ctRect.bottom > -200 && ctRect.top < vh + 200;
      if (isHorizPinned) {
        const maxPin = Math.max(1, ctEl.offsetHeight - vh);
        const pinScrolled = clamp(-ctRect.top, 0, maxPin);
        const t = pinScrolled / maxPin;
        panRaw = smoothstep(0.14, 0.84, t);
        contactProgress = clamp((vh * 0.72 - ctRect.top) / Math.max(1, vh * 0.72), 0, 1);
      } else {
        panRaw = 0;
        contactProgress = clamp((vh * 0.85 - ctRect.top) / Math.max(1, vh * 0.85), 0, 1);
      }
    } else {
      state.supportVisible = false;
    }
    state.contactProgress = Number.isFinite(contactProgress) ? clamp(contactProgress, 0, 1) : 0;
    panSm = !isHorizPinned ? 0 : (reduced ? panRaw : damp(panSm, panRaw, 10, dt));
    if (isHorizPinned && !reduced && Math.abs(panRaw - panSm) < 0.0005) {
      panSm = panRaw;
    }
    state.supportHorizProgress = isHorizPinned ? panSm : 1;

    const splitT = clamp(state.contactProgress / 0.55, 0, 1);
    const boxT = easeOut(smoothstep(0.22, 0.62, state.contactProgress));
    const boxY = (1 - boxT) * 24;
    const uiT = easeOut(smoothstep(0.32, 0.72, state.contactProgress));
    const uiY = (1 - uiT) * 14;
    if (contactPinEl) {
      setVar(contactPinEl, '--contact-box-opacity', boxT.toFixed(4));
      setVar(contactPinEl, '--contact-box-y', `${boxY.toFixed(2)}px`);
      setVar(contactPinEl, '--contact-box-pe', boxT > 0.05 ? 'auto' : 'none');
      setVar(contactPinEl, '--signup-ui-opacity', uiT.toFixed(4));
      setVar(contactPinEl, '--signup-ui-y', `${uiY.toFixed(2)}px`);
      setVar(contactPinEl, '--support-pe', (!isHorizPinned || panSm > 0.25 || panRaw >= 0.84) ? 'auto' : 'none');
    }
    if (mdTrackEl) {
      setVar(mdTrackEl, '--md-track-x', isHorizPinned ? `${(-panSm * 100).toFixed(4)}vw` : '0vw');
    }
    if (supportCardEl) {
      const donateIn = !isHorizPinned || reduced || panRaw >= 0.84 ? 1 : easeOut(smoothstep(0.32, 0.72, panRaw));
      setVar(supportCardEl, '--donate-x', `${lerp(80, 0, donateIn).toFixed(2)}px`);
      setVar(supportCardEl, '--donate-opacity', donateIn.toFixed(4));
    }
    if (supportDispatchEl) {
      const dispatchIn = !isHorizPinned || reduced || panRaw >= 0.84 ? 1 : easeOut(smoothstep(0.46, 0.84, panRaw));
      setVar(supportDispatchEl, '--dispatch-x', `${lerp(120, 0, dispatchIn).toFixed(2)}px`);
      setVar(supportDispatchEl, '--dispatch-opacity', dispatchIn.toFixed(4));
    }
    if (headerMembershipBtn || headerDonationBtn) {
      const inCtStage = Boolean(ctRect && ctRect.top <= vh * 0.4 && ctRect.bottom > vh * 0.35);
      const isDonationPane = inCtStage && (isHorizPinned ? panSm >= 0.5 : Boolean(supportEl && supportEl.getBoundingClientRect().top <= vh * 0.5));
      headerMembershipBtn?.classList.toggle('is-active', inCtStage && !isDonationPane);
      headerDonationBtn?.classList.toggle('is-active', inCtStage && isDonationPane);
    }
    state.contactGlass?.setFlutedSplitProgress?.(splitT);
    if (state.contactProgress >= 0.45) {
      state.contactLogoEmergence?.trigger?.();
    } else if (state.contactProgress < 0.15) {
      state.contactLogoEmergence?.reset?.();
      if (signupExpanded) setSignupExpanded(false, { clearForm: true });
    }

    // Update sky & dark tone
    const skyColors = getSkyColors(nightK, isDawn);
    state.sky = skyColors;
    state.night = nightK;
    setVar(skyEl, 'background', nightK < 0.002 ? 'var(--paper)' : `linear-gradient(180deg,${rgbCss(skyColors[0])} 0%,${rgbCss(skyColors[1])} 100%)`);
    const nextTone = nightK > 0.5 ? 'dark' : 'light';
    if (nextTone !== toneNow) {
      toneNow = nextTone;
      rootEl.classList.toggle('a7-dark', nextTone === 'dark');
      document.body?.classList.toggle('a7-dark', nextTone === 'dark');
    }

    const arHeader = aboutEl?.getBoundingClientRect();
    const nextAboutHeader = Boolean(arHeader && arHeader.top <= 72 && arHeader.bottom > 72 && nextTone !== 'dark');
    if (nextAboutHeader !== aboutHeaderActive) {
      aboutHeaderActive = nextAboutHeader;
      document.body?.classList.toggle('about-header-active', nextAboutHeader);
    }

    // Active header nav pill tracking
    const nextNavKey = (() => {
      const cr = ctEl?.getBoundingClientRect();
      if (cr && cr.top <= vh * 0.4) return '';
      const rr = recEl?.getBoundingClientRect();
      if (rr && rr.top <= 1 && rr.bottom >= vh * 0.2) return 'recognition';
      const mr = mySenseEl?.getBoundingClientRect();
      if (mr && mr.top <= vh * 0.45 && mr.bottom >= vh * 0.2) return 'my-sense';
      const er = worksEl?.getBoundingClientRect();
      if (er && state.myCircleMode === 'after' && er.bottom >= vh * 0.25 && er.top <= vh * 0.6) return 'evidences';
      const dr = myCircleEl?.getBoundingClientRect();
      if (dr && (state.myCircleMode === 'active' || (dr.top <= vh * 0.35 && dr.bottom >= vh * 0.35))) return 'my-circle';
      const ar = aboutEl?.getBoundingClientRect();
      if (ar && ar.top <= vh * 0.45 && ar.bottom >= vh * 0.25) return 'about';
      return '';
    })();
    if (nextNavKey !== activeNavKey) {
      activeNavKey = nextNavKey;
      syncActiveNavPill();
    }

    // Blend crystal target across visible sections
    let wSum = 0;
    const goal = { x: 0, y: 0, R: 0, mag: 0, dream: 0, mk: 0, lb: 0 };
    let bestMk = 0;
    for (const t of targets) {
      if (t.w <= 5e-4) continue;
      wSum += t.w;
      goal.x += t.x * t.w;
      goal.y += t.y * t.w;
      goal.R += t.R * t.w;
      goal.mag += t.mag * t.w;
      goal.dream += t.dream * t.w;
      goal.mk += (t.mk || 0) * t.w;
      goal.lb += (t.lb || 0) * t.w;
      if (t.mi !== undefined && t.mi >= 0 && (t.mk || 0) * t.w > bestMk) {
        bestMk = (t.mk || 0) * t.w;
        L.memI = t.mi;
      }
    }
    if (wSum > 0) {
      goal.x /= wSum; goal.y /= wSum; goal.R /= wSum; goal.mag /= wSum;
      goal.dream /= wSum; goal.mk /= wSum; goal.lb /= wSum;
    } else {
      goal.x = L.x; goal.y = L.y; goal.R = L.R || minDim * 0.2; goal.mag = 1.3;
    }
    if (turnStrength < 0.01) activeSec = '';

    // Spring-damped crystal trajectory
    if (L.R === 0) { L.x = goal.x; L.y = goal.y; L.R = goal.R; }
    const kSp = 46;
    const dSp = 2 * Math.sqrt(kSp) * 0.94;
    L.vx += ((goal.x - L.x) * kSp - L.vx * dSp) * dt;
    L.vy += ((goal.y - L.y) * kSp - L.vy * dSp) * dt;
    L.vr += ((goal.R - L.R) * kSp - L.vr * dSp) * dt;
    L.x += L.vx * dt;
    L.y += L.vy * dt;
    L.R += L.vr * dt;
    L.mag = damp(L.mag, goal.mag, 6, dt);
    L.dream = damp(L.dream, goal.dream, 5, dt);
    L.nightK = nightK;
    L.memK = damp(L.memK, goal.mk, 3.2, dt);

    L.split = damp(L.split, splitWant, 5, dt);
    L.pieceAct = L.pieceAct.map((v, i) => damp(v, pieceActs[i] * clamp(L.split * 1.3), 5, dt));
    L.pieceMem = damp(L.pieceMem, pieceMem, 4, dt);
    if (splitPositions) L.pt = splitPositions;
    L.crack = damp(L.crack, crackWant, 8, dt);
    L.crackGlow = damp(L.crackGlow, crackGlowWant, 6, dt);

    if (turnStrength > 0.01) {
      const kT = 26 * turnStrength;
      L.turnV += ((turnGoal - L.turn) * kT - L.turnV * 2 * Math.sqrt(kT) * 0.8) * dt;
    } else {
      L.turnV += (0 - L.turnV) * 1.6 * dt;
    }
    L.turn += (L.turnV + (reduced || turnStrength > 0.5 ? 0 : clamp(state.vel * 8e-4, -1.6, 1.6))) * dt;

    // Pure velocity + organic oscillation tilt (NO cursor tilt!)
    L.tiltX = damp(L.tiltX, clamp(L.vy * 8e-4, -0.35, 0.35) + (reduced ? 0 : Math.sin(o * 0.6) * 0.05), 4, dt);
    L.tiltY = damp(L.tiltY, clamp(L.vx * 8e-4, -0.4, 0.4) + (reduced ? 0 : Math.sin(o * 0.43) * 0.06), 4, dt);

    if (formStarted < 0 && enterElapsed > 0) {
      formStarted = o;
      L.formAt = m;
    }
    L.alpha = formStarted < 0 ? 0 : 1;
    L.frost = L.formAt > 0 ? (reduced ? 1 : clamp((m - L.formAt - 0.05) / 1.2)) : 1;

    // DNA strand visibility & alignment behind the spotlight pearl in My Circle
    const dnaTarget = !state.covered ? circleDnaFade : 0;
    L.dnaAlpha = damp(L.dnaAlpha, dnaTarget, dnaTarget < L.dnaAlpha ? 10 : 6.5, dt);
    if (dnaStageEl) {
      const visAlpha = L.dnaAlpha > 0.004 ? L.dnaAlpha : 0;
      setVar(dnaStageEl, 'opacity', visAlpha.toFixed(3));
      setVar(dnaStageEl, 'visibility', visAlpha > 0 ? 'visible' : 'hidden');
      if (dnaCanvasEl && visAlpha > 0) {
        setVar(dnaCanvasEl, '--dna-x', `${L.x.toFixed(1)}px`);
        setVar(dnaCanvasEl, '--dna-y', `${L.y.toFixed(1)}px`);
        const nextProgress = circleScrollProgress.toFixed(5);
        if (dnaCanvasEl.dataset.scrollProgress !== nextProgress) {
          dnaCanvasEl.dataset.scrollProgress = nextProgress;
        }
      }
    }

    if (ringBEl && ringFEl) {
      const rGoal = state.covered || L.alpha <= 0 || L.formAt <= 0 ? 0 : clamp((L.memK - 0.3) / 0.4) * goal.lb * clamp(1 - L.split * 3) * smoothstep(0.7, 1, L.frost);
      ring.o = damp(ring.o, rGoal, 6, dt);
      const mi = L.memI;
      if (mi >= 0 && mi <= nWorks + 1 && mi !== ring.shown) {
        if (ring.shown === -2 || ring.o < 0.05) setRingText(mi);
        else if (!ring.leaveAt) ring.leaveAt = m;
        else if (m - ring.leaveAt > 0.55) { ring.leaveAt = 0; setRingText(mi); }
      }
      const cF = getRingCanvas(ringFEl);
      const cB = getRingCanvas(ringBEl);
      if (cF && cB && ring.drawn) {
        const clr = (cv, b) => {
          cv.x.setTransform(1, 0, 0, 1, 0, 0);
          if (b[2] > b[0] && b[3] > b[1]) cv.x.clearRect(Math.floor(b[0]) - 2, Math.floor(b[1]) - 2, Math.ceil(b[2] - b[0]) + 4, Math.ceil(b[3] - b[1]) + 4);
          else cv.x.clearRect(0, 0, cv.c.width, cv.c.height);
        };
        clr(cF, ring.bF);
        clr(cB, ring.bB);
        ring.drawn = false;
      }
      if (ring.o > 0.004 && ring.n > 0 && cF && cB) {
        ring.drawn = true;
        const rad = Math.max(L.R * 0.97, Math.min(L.R * ring.radK, vw - L.x - 14, L.x - 14));
        ring.phi += dt * (0.22 + Math.min(0.6, Math.abs(state.vel) * 6e-4));
        const tilt = 0.28 + 0.04 * Math.sin(o * 0.17);
        const bank = 0.42 + 0.03 * Math.sin(o * 0.11 + 1);
        const ct = Math.cos(tilt), st = Math.sin(tilt);
        const cb = Math.cos(bank), sb = Math.sin(bank);
        const dCam = 1500;
        let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
        for (let k = 0; k < 48; k++) {
          const a = (k / 48) * Math.PI * 2;
          const rx = rad * Math.sin(a), ry = -rad * Math.cos(a) * st, rz = rad * Math.cos(a) * ct;
          const s = dCam / (dCam - rz);
          const px = (rx * cb - ry * sb) * s;
          const py = -(rx * sb + ry * cb) * s;
          x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py);
        }
        const ox = L.x - (x0 + x1) / 2;
        const oy = L.y - (y0 + y1) / 2;
        const sc = cF.dpr;
        const bF = ring.bF, bB = ring.bB;
        bF[0] = bF[1] = bB[0] = bB[1] = 1e9;
        bF[2] = bF[3] = bB[2] = bB[3] = -1e9;
        const expBox = (b, a1, a2, b1, b2, px, py, w, h) => {
          const xs = [px, px + a1 * w, px + b1 * h, px + a1 * w + b1 * h];
          const ys = [py, py + a2 * w, py + b2 * h, py + a2 * w + b2 * h];
          b[0] = Math.min(b[0], ...xs); b[1] = Math.min(b[1], ...ys);
          b[2] = Math.max(b[2], ...xs); b[3] = Math.max(b[3], ...ys);
        };
        for (let i = 0; i < ring.n; i++) {
          const g = ring.g[i];
          const a = g.a + ring.phi;
          const sa = Math.sin(a), ca = Math.cos(a);
          const px = rad * sa, py = -rad * ca * st, pz = rad * ca * ct;
          const ux = ca, uy = sa * st, uz = ct;
          const rxx = px * cb - py * sb, ryy = px * sb + py * cb;
          const ux2 = ux * cb - uy * sb, uy2 = ux * sb + uy * cb;
          const vx2 = -uz * sb, vy2 = uz * cb;
          const persp = dCam / (dCam - pz);
          const cx = ox + rxx * persp, cy = oy - ryy * persp;
          const m11 = ux2 * persp, m12 = -uy2 * persp, m21 = -vx2 * persp, m22 = vy2 * persp;
          const dx = cx - (m11 * g.w + m21 * g.h) / 2;
          const dy = cy - (m12 * g.w + m22 * g.h) / 2;
          const front = smoothstep(-0.04, 0.16, ca);
          const frac = i / ring.n;
          const fadeOut = ring.leaveAt ? 1 - clamp((m - ring.leaveAt - frac * 0.3) / 0.22) : 1;
          const fadeIn = clamp((m - ring.born - frac * 0.5) / 0.5);
          const yOff = (1 - easeOut(fadeIn)) * 14 + (1 - fadeOut) * -10;
          const alpha = ring.o * fadeOut * easeOut(fadeIn);
          const aFront = alpha * front;
          const aBack = alpha * (1 - front) * 0.45;
          const gl = getRingGlyph(g.ch, g.w, g.h);
          if (gl && aFront > 0.003) {
            cF.x.globalAlpha = Math.min(1, aFront);
            cF.x.setTransform(m11 * sc, m12 * sc, m21 * sc, m22 * sc, dx * sc, (dy + yOff) * sc);
            cF.x.drawImage(gl, 0, 0, g.w, g.h);
            expBox(bF, m11 * sc, m12 * sc, m21 * sc, m22 * sc, dx * sc, (dy + yOff) * sc, g.w, g.h);
          }
          const glB = aBack > 0.003 ? getRingGlyph(g.ch, g.w, g.h, true) : null;
          if (glB) {
            cB.x.globalAlpha = Math.min(1, aBack);
            cB.x.setTransform(m11 * sc, m12 * sc, m21 * sc, m22 * sc, dx * sc, (dy + yOff) * sc);
            cB.x.drawImage(glB, 0, 0, g.w, g.h);
            expBox(bB, m11 * sc, m12 * sc, m21 * sc, m22 * sc, dx * sc, (dy + yOff) * sc, g.w, g.h);
          }
        }
      }
    }
  };

  const loop = (now) => {
    rafId = requestAnimationFrame(loop);
    lenis?.raf(now);
    update(now);
  };

  const initialRoute = normalizeRoute(window.location.hash);
  if (initialRoute && initialRoute !== '#top') {
    update(performance.now());
    scrollToTarget(initialRoute, 0, { immediate: true, updateHash: false });
    lastScrollY = window.scrollY;
  } else {
    window.scrollTo(0, 0);
    lastScrollY = 0;
  }
  update(performance.now());
  rafId = requestAnimationFrame(loop);

  return {
    state,
    scrollTo: scrollToTarget,
    router: {
      goTo: (target, duration = 0.65, opts) => scrollToTarget(target, duration, opts),
      next: () => navigateSection(1),
      prev: () => navigateSection(-1),
      getRoutes: () => [...SECTION_ROUTES],
    },
    setHeroBgScroll: (dollyProgress, curtainOffset, isVisible, aboutTopNorm, aboutMeta) => {
      heroBgRenderer?.setHeroBgScroll(dollyProgress, curtainOffset, isVisible, aboutTopNorm, aboutMeta);
    },
    triggerPulse() {
      L.turnV += 5.5;
      L.chipAt = performance.now() / 1000;
    },
    destroy() {
      cancelAnimationFrame(rafId);
      cancelAnimationFrame(pillSnapRaf);
      stopBioTyping();
      clearTimeout(resizeTimer);
      cancelAutoGlide();
      clearTimeout(navUnlockTimer);
      stopJoinTimer();
      clearJoinExitState();
      stopGuideTimer();
      clearGuideExitState();
      if (joinLeavingTimer) clearTimeout(joinLeavingTimer);
      if (popoverCloseTimer) clearTimeout(popoverCloseTimer);
      cancelAnimationFrame(popoverOpenRaf);
      dobTriggerBtn?.removeEventListener('click', onDobTriggerClick);
      genderTriggerBtn?.removeEventListener('click', onGenderTriggerClick);
      dobPopover?.removeEventListener('click', onDobPopoverClick);
      genderPopover?.removeEventListener('click', onGenderPopoverClick);
      genderPopover?.removeEventListener('keydown', onGenderPopoverKeyDown);
      joinFormScroll?.removeEventListener('scroll', onJoinFormScroll);
      document.removeEventListener('pointerdown', onJoinDocumentPointerDown);
      document.removeEventListener('keydown', onJoinDocumentKeyDown);
      joinImgErrorCleanups.forEach((fn) => fn());
      joinDotCleanups.forEach((fn) => fn());
      guideDotCleanups.forEach((fn) => fn());
      joinStepBtnCleanups.forEach((fn) => fn());
      joinSlotEl?.removeEventListener('pointerenter', onJoinSlotEnter);
      joinSlotEl?.removeEventListener('pointerleave', onJoinSlotLeave);
      joinSenseBtn?.removeEventListener('click', onJoinSenseBtnClick);
      joinExitBtn?.removeEventListener('click', onJoinExitClick);
      joinSuccessBackBtn?.removeEventListener('click', onJoinExitClick);
      joinPrevBtn?.removeEventListener('click', onJoinPrevClick);
      joinNextBtn?.removeEventListener('click', onJoinNextClick);
      joinWizardForm?.removeEventListener('submit', onJoinWizardSubmit);
      joinWizardForm?.removeEventListener('input', onJoinFieldInput);
      joinWizardForm?.removeEventListener('change', onJoinFieldInput);
      joinReviewEl?.removeEventListener('click', onJoinReviewClick);
      evidencesToMySenseWheelCleanup?.();
      autoTransitionCleanup?.();
      window.removeEventListener('hashchange', onRouteSync);
      window.removeEventListener('popstate', onRouteSync);
      window.removeEventListener('keydown', onRouterKeyDown);
      window.removeEventListener('resize', onResizeDebounced);
      expertsViewMoreBtn?.removeEventListener('pointermove', onExpertsBtnPointerMove);
      expertsViewMoreBtn?.removeEventListener('pointerleave', onExpertsBtnPointerLeave);
      signupTriggerBtn?.removeEventListener('click', onSignupTriggerClick);
      signupBackBtn?.removeEventListener('click', onSignupBackClick);
      signupEyeBtn?.removeEventListener('click', onSignupEyeClick);
      signupForm?.removeEventListener('submit', onSignupFormSubmit);
      navCleanup.forEach((fn) => fn());
      supportCleanups.forEach((fn) => fn());
      footerCleanups.forEach((fn) => fn());
      aboutVideoCleanups.forEach((fn) => fn());
      if (aboutHeaderActive) document.body?.classList.remove('about-header-active');
      marqueeAnims.forEach((a) => a.cancel());
      heroBgRenderer?.destroy();
      lenis?.destroy?.();
      if (window.lenis === lenis) delete window.lenis;
    },
  };
}
