// Calf raise ladder: form data for every level. Keyframes come from calf.gen.js (see tools/author-calf.mjs).
import GEN from './calf.gen.js';
import { TOE_RULE } from '../../data.js';

const SRC = [
  'NSCA, Essentials of Strength Training and Conditioning: standing calf raise technique',
  'Kassiano et al. (2023), Journal of Strength and Conditioning Research: greater gastrocnemius hypertrophy from long-length calf training',
];

const mk = (i, extra) => {
  const { wrong = {}, ...rest } = GEN[i];
  const cues = extra.cues;
  const mistakes = cues.mistakes.map(({ wp, ...o }) => (wp ? { ...o, wrongPose: wrong[wp] } : o));
  return { loop: true, ...rest, ...extra, cues: { ...cues, mistakes } };
};

const M_SHALLOW = {
  wp: 'shallow',
  mistake: 'You bounce at the bottom or stop when your heels are only level with the book.',
  fix: 'Drop your heels all the way below the book edge and hold a calm 2-second stretch before rising.',
  highlight: ['ankle_L', 'heel_L'],
};
const M_KNEE = {
  wp: 'knee',
  mistake: 'Your knee bends as you rise, taking tension off the calf.',
  fix: 'Keep your knee straight (not locked hard) so all movement comes from your ankle.',
  highlight: ['knee_L', 'ankle_L'],
};
const M_LEAN = {
  wp: 'lean',
  mistake: 'You pitch forward at the hips instead of pressing straight up.',
  fix: 'Stack your ears, shoulders, and hips over your forefoot. Lightly touch a wall for balance.',
  highlight: ['spine', 'hip_L'],
};

const STOP = (easier) => ({
  sign: `Sharp Achilles, foot arch, or big-toe pain that does not settle. ${TOE_RULE}`,
  easier,
});

export default {
  0: mk(0, {
    tempo: { point: 'heel_L', axis: 1, lower: 2, press: 1 },
    cues: {
      setup: [
        'Place the balls of both feet on a sturdy book stack or step beside a wall, with your heels hanging free.',
        'Stand tall with knees straight and fingertips lightly on the wall for balance.',
      ],
      movement: [
        'Breathe in and lower your heels slowly for 2 seconds until you feel a deep stretch in your calves.',
        'Pause for 2 seconds in the bottom stretch — do not bounce.',
        'Breathe out and press straight up onto the balls of your feet in 1 second, squeezing at the top.',
      ],
      mistakes: [M_SHALLOW, M_KNEE, M_LEAN],
      stopIf: STOP('Flat-floor calf raise (no book) with a smaller range of motion.'),
    },
    sources: SRC,
  }),
  1: mk(1, {
    tempo: { point: 'heel_L', axis: 1, lower: 2, press: 1 },
    cues: {
      setup: [
        'Stand with the ball of one foot on the book edge and your free foot tucked behind your ankle.',
        'Keep your standing knee straight and rest your free hand lightly on a wall for balance.',
      ],
      movement: [
        'Breathe in and lower your heel smoothly for 2 seconds into a deep bottom stretch.',
        'Hold the stretch for 2 seconds at the bottom without bouncing.',
        'Breathe out and drive straight up to full height in 1 second. Finish all reps, then switch legs.',
      ],
      mistakes: [M_SHALLOW, M_KNEE, M_LEAN],
      stopIf: STOP('Calf raise off a book (both legs, 2s stretch).'),
    },
    sources: SRC,
  }),
  2: mk(2, {
    tempo: { point: 'heel_L', axis: 1, lower: 3, press: 1 },
    cues: {
      setup: [
        'Stand on one foot on the book edge with your free foot tucked behind and fingertips on a wall.',
        'Keep your standing knee straight and your hips level.',
      ],
      movement: [
        'Breathe in and lower your heel for a slow count of 3 seconds until your calf is fully stretched.',
        'Hold that deep bottom stretch for 2 full seconds — keep the muscle active, do not bounce.',
        'Breathe out and rise smoothly to full height in 1 second. Finish all reps, then switch legs.',
      ],
      mistakes: [M_SHALLOW, M_KNEE, M_LEAN],
      stopIf: STOP('Single-leg calf raise off a book (2s down).'),
    },
    sources: SRC,
  }),
  3: mk(3, {
    tempo: { point: 'heel_L', axis: 1, lower: 2, press: 1 },
    cues: {
      setup: [
        'Stand on one foot on the book edge and hold the kettlebell in the hand on the same side.',
        'Use your free hand lightly on a wall for balance. Keep your shoulders level.',
      ],
      movement: [
        'Breathe in and lower your heel for 2 seconds into a deep bottom stretch.',
        'Pause for 2 seconds at the bottom while keeping your standing knee straight.',
        'Breathe out and drive straight up to full height in 1 second. Finish all reps, then switch sides.',
      ],
      mistakes: [M_SHALLOW, M_KNEE, M_LEAN],
      stopIf: STOP('Slow single-leg calf raise (no bell).'),
    },
    sources: SRC,
  }),
};
