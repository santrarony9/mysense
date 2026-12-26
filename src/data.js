export const EVIDENCES = [
  {
    id: 'evidence-01',
    slug: 'evidence-topic-01',
    index: '01',
    category: '01 — EVIDENCE BRIEF',
    title: 'EVIDENCE TOPIC 01',
    meta: {
      scope: 'Clinical Synthesis',
      cadence: '2026',
    },
    summary: 'Evidence brief placeholder for Topic 01 — structured for SENSE research & wellness summaries.',
    ctaLabel: 'EXPLORE EVIDENCE →',
    banner: '',
  },
  {
    id: 'evidence-02',
    slug: 'evidence-topic-02',
    index: '02',
    category: '02 — EVIDENCE BRIEF',
    title: 'EVIDENCE TOPIC 02',
    meta: {
      scope: 'Randomized Trials',
      cadence: '2026',
    },
    summary: 'Evidence brief placeholder for Topic 02 — structured for SENSE research & wellness summaries.',
    ctaLabel: 'EXPLORE EVIDENCE →',
    banner: '',
  },
  {
    id: 'evidence-03',
    slug: 'evidence-topic-03',
    index: '03',
    category: '03 — EVIDENCE BRIEF',
    title: 'EVIDENCE TOPIC 03',
    meta: {
      scope: 'Regional Rigour',
      cadence: '2026',
    },
    summary: 'Evidence brief placeholder for Topic 03 — structured for SENSE research & wellness summaries.',
    ctaLabel: 'EXPLORE EVIDENCE →',
    banner: '',
  },
  {
    id: 'evidence-04',
    slug: 'evidence-topic-04',
    index: '04',
    category: '04 — EVIDENCE BRIEF',
    title: 'EVIDENCE TOPIC 04',
    meta: {
      scope: 'Longevity Habits',
      cadence: '2026',
    },
    summary: 'Evidence brief placeholder for Topic 04 — structured for SENSE research & wellness summaries.',
    ctaLabel: 'EXPLORE EVIDENCE →',
    banner: '',
  },
  {
    id: 'evidence-05',
    slug: 'evidence-topic-05',
    index: '05',
    category: '05 — EVIDENCE BRIEF',
    title: 'EVIDENCE TOPIC 05',
    meta: {
      scope: 'Annual Synthesis',
      cadence: '2026',
    },
    summary: 'Evidence brief placeholder for Topic 05 — structured for SENSE research & wellness summaries.',
    ctaLabel: 'EXPLORE EVIDENCE →',
    banner: '',
  },
];

export const AWARDS = [
  /* Custom Section Placeholder: formerly (05) AWARDS */
];

export const MY_CIRCLE = [
  {
    t: 'Curated Oasis',
    d: 'An invitation-only, non-commercial sanctuary for adults 50+ seeking evidence-led clarity. Intentionally capped below 100 participants per pilot city, it convenes scientists, clinicians, and members without promotional noise or fees.',
  },
  {
    t: 'Graded Evidence',
    d: 'Every claim is weighed against strict scientific proof—from preclinical work to randomized trials. Each brief yields one clear verdict: Act on guidance, Discuss with your clinician, or No change yet.',
  },
  {
    t: 'Distilled Science',
    d: 'Landmark findings from NEJM, BMJ, JAMA, and The Lancet are distilled into plain-language briefs, stripping away hype to state what was studied, effect sizes, and remaining scientific uncertainty.',
  },
  {
    t: 'Living Compendia',
    d: 'A continuously updated evidence library of daily-living habits and annual syntheses. Every entry links to its primary citation, flags contested findings, logs corrections transparently, and evolves with the literature.',
  },
  {
    t: 'Regional Rigour',
    d: 'Because Western cohorts underrepresent South Asians—just 3.2% in recent cardiovascular trials—every brief discloses when evidence is global rather than Indian-specific, integrating local benchmarks like ICMR-NIN guidelines.',
  },
  {
    t: 'Dual Stewardship',
    d: 'Two visible expert roles guide translation: International Scientists explain study design and statistical weight, while India-Registered Clinicians contextualize safety and local practice—strictly as educators, never diagnostic substitutes.',
  },
  {
    t: 'Unbought Science',
    d: 'Membership is permanently free, and funding never buys a verdict. Sponsors hold no editorial seat, cannot block publication, and never access member data; named recusal prevents conflicts of interest.',
  },
  {
    t: 'Measured Cadence',
    d: 'Built for reliability over rapid scale, the circle follows a five-year horizon—piloting in one city first and answering non-urgent member inquiries with human-authored replies within seven calendar days.',
  },
  {
    t: 'Personal Folio',
    d: 'Each member gets a private workspace (My SENSE Page and Today) to track baselines and prepare clinician questions—free from algorithmic feeds and unmonitored unless deliberately submitted for review.',
  },
  {
    t: 'Four Boundaries',
    d: 'Strict architectural separation isolates applicant records, private writing, community discussions, and clinical systems via least-privilege access, encryption, and scrubbing—ensuring data is never shared or used to train AI.',
  },
];

export const ABOUT_STATEMENT = [
  'I design and build websites',
  'that stay with you like',
  'a |memory| — where web,',
  '3D, motion and interaction',
  'become one experience.',
].map((line) =>
  line.split(' ').map((word) =>
    word.startsWith('|') ? { t: word.replace(/\|/g, ''), i: true } : { t: word, i: false }
  )
);

export const BIO = {
  en: 'I work across the digital fields of web design, UI/UX, 3D, interaction, and motion, shaping experiences that harmonize functionality with creativity. Beyond mere visual expression, I strive to craft refined websites that leave a lasting impression on users’ senses and memory.',
  ja: 'Webデザイン、UI/UX、3D、インタラクション、モーションのデジタル領域を横断し、機能性と創造性を調和させた体験を設計しています。単なる視覚表現にとどまらず、使う人の感覚や記憶に深く残るような洗練されたウェブサイトを追求しています。',
};

export const HERO_TEXT = [
  { t: 'Sites for ', it: false },
  { t: 'waking.', it: true },
  { t: ' Worlds for ', it: false },
  { t: 'dreaming.', it: true },
];

export const HERO_KERN = {
  We: -0.04, eb: 0.009, bs: 0.013, si: 0.011, it: 0.025, te: -0.012, es: 0.026,
  fo: -0.006, or: 0.008, th: 0.019, he: 0.008, wa: -0.003, ak: -0.007, ki: 0.044,
  ng: 0.008, 'g,': -0.022, wo: -0.008, rl: 0.033, ld: 0.009, ds: 0.01,
  'i:dr': 0.004, 'i:re': -0.027, 'i:ea': 0.027, 'i:am': 0.004, 'i:mi': 0.004,
  'i:ng': -0.001, 'i:g.': -0.045, Wo: -0.045, re: 0.013, Si: 0.011, 'g.': -0.006,
  ea: 0.028,
};

export const TITLE_KERN = {
  PO: 0.012, OR: -0.004, RT: 0.03, TF: 0.012, FO: 0.006, OL: -0.004, LI: 0.012,
  IO: -0.002, V2: 0.03, V1: 0.035, IN: -0.008, EP: -0.004, PT: 0.024, TU: 0.008,
  UR: -0.01, RE: 0.016,
};

export const SVG_MARKS = {
  aday: `<svg width="106" height="106" viewBox="-53 -53 106 106" fill="#ffffff" xmlns="http://www.w3.org/2000/svg"><path transform="rotate(0)" d="M0 -7.5C-9.5 -15 -19.5 -27 -16.5 -40.5C-15 -46.5 -9.5 -50.5 -4.6 -49.6L0 -42.8L4.6 -49.6C9.5 -50.5 15 -46.5 16.5 -40.5C19.5 -27 9.5 -15 0 -7.5Z"/><path transform="rotate(72)" d="M0 -7.5C-9.5 -15 -19.5 -27 -16.5 -40.5C-15 -46.5 -9.5 -50.5 -4.6 -49.6L0 -42.8L4.6 -49.6C9.5 -50.5 15 -46.5 16.5 -40.5C19.5 -27 9.5 -15 0 -7.5Z"/><path transform="rotate(144)" d="M0 -7.5C-9.5 -15 -19.5 -27 -16.5 -40.5C-15 -46.5 -9.5 -50.5 -4.6 -49.6L0 -42.8L4.6 -49.6C9.5 -50.5 15 -46.5 16.5 -40.5C19.5 -27 9.5 -15 0 -7.5Z"/><path transform="rotate(216)" d="M0 -7.5C-9.5 -15 -19.5 -27 -16.5 -40.5C-15 -46.5 -9.5 -50.5 -4.6 -49.6L0 -42.8L4.6 -49.6C9.5 -50.5 15 -46.5 16.5 -40.5C19.5 -27 9.5 -15 0 -7.5Z"/><path transform="rotate(288)" d="M0 -7.5C-9.5 -15 -19.5 -27 -16.5 -40.5C-15 -46.5 -9.5 -50.5 -4.6 -49.6L0 -42.8L4.6 -49.6C9.5 -50.5 15 -46.5 16.5 -40.5C19.5 -27 9.5 -15 0 -7.5Z"/><circle r="3.1"/></svg>`,
  v2: `<svg width="89" height="117" viewBox="45.5 31.6 89 116.8" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M49.4473 65.3511L90.0001 35.7723L130.553 65.3511V114.649L90.0001 144.228L49.4473 114.649V65.3511Z" stroke="white" stroke-width="10.5" stroke-linejoin="round"/><path d="M49.4473 114.649H57.5578C102.166 114.649 77.8343 65.3511 122.442 65.3511H130.553" stroke="white" stroke-width="10.5"/></svg>`,
  incepture: `<svg width="32" height="32" viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M17 12.2676L23.1338 1.64355L24.8662 2.64355L18.7314 13.2676L29.3564 7.13379L30.3564 8.86621L19.7314 15H32V17H19.7324L30.3564 23.1338L29.3564 24.8662L18.7314 18.7314L24.8662 29.3564L23.1338 30.3564L17 19.7314V32H15V19.7314L8.86621 30.3564L7.13379 29.3564L13.2666 18.7324L2.64355 24.8662L1.64355 23.1338L12.2666 17H0V15H12.2676L1.64355 8.86621L2.64355 7.13379L13.2666 13.2666L7.13379 2.64355L8.86621 1.64355L15 12.2676V0H17V12.2676Z" fill="#ffffff"/></svg>`,
};

export function markKeyForTitle() {
  return '';
}

export const CRYSTAL_ASSETS = {
  n: 'https://framerusercontent.com/assets/oWNvEJc2bgGrWSkrUcybtAPRlAM.webp',
  m: 'https://framerusercontent.com/assets/aZdnPA8rRlTXGf63IeKxXTxwh84.webp',
  glb: 'https://framerusercontent.com/assets/Ubm5c8hW7LOGySZX7BlP0JaScU.glb',
  bn: 'https://framerusercontent.com/assets/QhARDtDqQNVTkt1Y6qdyGYh18.webp',
  bm: 'https://framerusercontent.com/assets/IfFTDt8Qu4cF0K9XbVivhEikAc.webp',
};
