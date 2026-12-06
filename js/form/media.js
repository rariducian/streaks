// Editorial Studio media manifest for Form Guide levels.
// Any level listed here opens in Concept 3 Studio mode (with a 1-tap "3D" toggle for 360° orbit and red mistake overlays).
// Levels not listed here automatically fall back to the 3D biomechanics stage.
//
// Supported entries:
//   { type: 'video', src: 'assets/form/<move>-<level>.mp4', botT: 2.0, topT: 0.0 }
//   { type: 'image', src: 'assets/form/<move>-<level>.jpg' }
export const FORM_MEDIA = {
  squat: {
    0: { type: 'image', src: 'assets/form/squat-0.jpg' },
  },
};

export const getFormMedia = (moveId, level) => (FORM_MEDIA[moveId] && FORM_MEDIA[moveId][level]) || null;
