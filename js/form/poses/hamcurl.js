// Hamstring curl ladder: form data for every level. Keyframes come from hamcurl.gen.js (see tools/author-hamcurl.mjs).
import GEN from './hamcurl.gen.js';

const SRC_TOWEL = [
  'NSCA, Essentials of Strength Training and Conditioning: supine sliding leg curl technique',
  'ACE Exercise Library: Stability-ball and sliding floor hamstring curl',
];
const SRC_NORDIC = [
  'Van Dyk et al. (2019), British Journal of Sports Medicine: Nordic hamstring exercise protocol and injury reduction',
  'NSCA, Essentials of Strength Training and Conditioning: eccentric Nordic hamstring lowering',
];

const mk = (i, extra) => {
  const { wrong = {}, ...rest } = GEN[i];
  const cues = extra.cues;
  const mistakes = cues.mistakes.map(({ wp, ...o }) => (wp ? { ...o, wrongPose: wrong[wp] } : o));
  return { loop: true, ...rest, ...extra, cues: { ...cues, mistakes } };
};

const M_SAG = {
  wp: 'sag',
  mistake: 'Your hips drop toward the floor as your heels slide out.',
  fix: 'Squeeze your glutes and keep a straight line from shoulders to knees through the whole slide.',
  highlight: ['hip_L', 'hip_R', 'spine'],
};
const M_ARCH = {
  wp: 'arch',
  mistake: 'Your lower back arches up instead of your hips lifting from the glutes.',
  fix: 'Tuck your ribs slightly down and brace your belly so your pelvis moves as one unit.',
  highlight: ['spine', 'chest'],
};
const M_PIKE = {
  wp: 'pike',
  mistake: 'You bend at the hips and stick your bottom back, taking tension off the hamstrings.',
  fix: 'Squeeze your glutes to lock hips straight from knees to shoulders. Use a shorter range if needed.',
  highlight: ['hip_L', 'hip_R', 'spine'],
};
const M_ROUND = {
  wp: 'round',
  mistake: 'Your upper back rounds forward instead of hinging from the knees.',
  fix: 'Keep your chest tall and ribs stacked over your pelvis as you lower.',
  highlight: ['spine', 'chest'],
};

const STOP_TOWEL = (easier) => ({
  sign: 'Sharp cramp that will not release, or pinching pain behind the knee or in your lower back.',
  easier,
});
const STOP_NORDIC = (easier) => ({
  sign: 'Sharp pain behind the knee, hamstring pull, or losing control and dropping fast.',
  easier,
});

export default {
  0: mk(0, {
    tempo: { point: 'root', axis: 1, lower: 2.5, press: 1 },
    cues: {
      setup: [
        'Lie on your back on a smooth floor with both heels on a folded towel and palms flat beside your hips.',
        'Lift your hips into a bridge so your shoulders, hips, and knees form a straight line.',
      ],
      movement: [
        'Breathe in and slide your heels out slowly for 2 to 3 seconds under full tension while keeping your hips off the floor.',
        'Breathe out and pull your heels back toward your glutes in about 1 second, squeezing your hamstrings at the top.',
      ],
      mistakes: [M_SAG, M_ARCH],
      stopIf: STOP_TOWEL('Glute bridge march (hips up, small alternating steps).'),
    },
    sources: SRC_TOWEL,
  }),
  1: mk(1, {
    tempo: { point: 'root', axis: 1, lower: 3, press: 1 },
    cues: {
      setup: [
        'Lie on your back with both heels on a towel and palms pressed into the floor for stability.',
        'Bridge your hips high and brace your ribs down.',
      ],
      movement: [
        'Breathe in and slide your heels out for a slow, steady count of 3 seconds until your legs are nearly straight.',
        'Keep your hips elevated the whole time. Breathe out and pull your heels back in 1 second.',
      ],
      mistakes: [M_SAG, M_ARCH],
      stopIf: STOP_TOWEL('Towel leg curl (both legs, normal tempo).'),
    },
    sources: SRC_TOWEL,
  }),
  2: mk(2, {
    tempo: { point: 'root', axis: 1, lower: 2.5, press: 1 },
    cues: {
      setup: [
        'Lie on your back with one heel on the towel and the other leg lifted off the floor.',
        'Press your palms down and lift your hips into a level single-leg bridge.',
      ],
      movement: [
        'Breathe in and slide your working heel out slowly for 2 to 3 seconds without letting your hips drop or twist.',
        'Breathe out and pull your heel back in 1 second. Finish all reps, then switch legs.',
      ],
      mistakes: [M_SAG, M_ARCH],
      stopIf: STOP_TOWEL('Towel leg curl, slow return (both legs).'),
    },
    sources: SRC_TOWEL,
  }),
  3: mk(3, {
    tempo: { point: 'head_top', axis: 1, lower: 3.5, press: 1.5 },
    cues: {
      setup: [
        'Kneel on a folded cushion with your ankles anchored securely under a heavy couch or held by a partner.',
        'Squeeze your glutes so your body is straight from knees to shoulders, hands ready in front of your chest.',
      ],
      movement: [
        'Breathe in and brace. Lower your torso forward slowly for 3 to 4 seconds through the top third of the range, resisting with your hamstrings.',
        'Keep your hips straight. Breathe out as you pull or push smoothly back up to tall kneeling.',
      ],
      mistakes: [M_PIKE, M_ROUND],
      stopIf: STOP_NORDIC('Single-leg towel curl.'),
    },
    sources: SRC_NORDIC,
  }),
  4: mk(4, {
    tempo: { point: 'head_top', axis: 1, lower: 4, press: 1.5 },
    cues: {
      setup: [
        'Kneel on a cushion with your ankles anchored securely under a heavy couch or held by a partner.',
        'Lock your hips straight by squeezing your glutes, with hands ready to catch at the bottom.',
      ],
      movement: [
        'Breathe in and brace. Lower your entire body forward as one straight plank for 4 seconds, fighting gravity all the way down.',
        'Catch yourself softly with your hands, breathe out, and push gently back to tall kneeling.',
      ],
      mistakes: [M_PIKE, M_ROUND],
      stopIf: STOP_NORDIC('Nordic negatives, short range.'),
    },
    sources: SRC_NORDIC,
  }),
};
