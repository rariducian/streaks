// Levels whose 3D form guide has not been authored yet: all 42 levels across all 8 ladders are now authored.
// tests/form.test.mjs checks this list both ways: nothing listed here may have a pose, and every un-authored level must be listed here.
export const GUIDE_PENDING = {};
export const isGuidePending = (moveId, level) => (GUIDE_PENDING[moveId] || []).includes(level);
