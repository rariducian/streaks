// Editorial Studio video manifest for Form Guide levels.
// Drop looping .mp4 / .webm clips (from Veo/Kling using tools/studio-prompts.md) into assets/form/
// and register them here to enable the STUDIO / 3D toggle for that level:
//   squat: { 0: { type: 'video', src: 'assets/form/squat-0.mp4', botT: 2.0, topT: 0.0 } }
export const FORM_MEDIA = {};

export const getFormMedia = (moveId, level) => (FORM_MEDIA[moveId] && FORM_MEDIA[moveId][level]) || null;
