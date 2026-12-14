// The loudness outline of Dm87, the recording behind the welcome page's
// waveform. It was measured from the four stems raburt3 uploaded (Drums,
// 303, Guitar solo and Bass) with ffmpeg through the shared outline
// accumulator, as the outline backfill measures stored recordings
// (server/src/scripts/backfillOutlines.ts), and combined by taking the
// loudest stem at each point. Kept here so the signed-out page needs no
// request and no public project.

/** Dm87's outline, base64 (see shared/src/outline.ts). */
export const DM87_OUTLINE =
  '99/39/fp9/f39/ft9/fv9/fr6ffr9/b39/b39/b36ff37Pf37ev37Pf29+j39/f29/f39/f39+3w9+z39vfw9vf36vfx9/fl9/ft8fft9+v38ff39/b37ff37Pb36/H39Pf29/f39/f29+n39+v39+3r9/b39vfo9/f39vft9/f39vfq6ff29/b36Pf39/b36/f36/f37Pf39/bz9/L39/f39+z29+339+bx9/f39vfx9/f36/fr9vfm9/ft7Pf39/b38Pf39/f39/f29/fy8NLAr6OXkYeKgHd0bWloXGBTUk9LQD85MzUtJiMgGhYTDQ4CAAAAAAAAAAAAAAAAAA=='

/** Dm87's length: 1:51. */
export const DM87_DURATION_MS = 111_379
