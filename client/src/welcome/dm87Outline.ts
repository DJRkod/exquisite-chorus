// The loudness outline of Dm87, the recording behind the welcome page's
// waveform. It was measured from the four stems raburt3 uploaded (Drums,
// 303, Guitar solo and Bass) with ffmpeg through the shared outline
// accumulator, as the outline backfill measures stored recordings
// (server/src/scripts/backfillOutlines.ts), and mixed the way the app mixes
// stems (mixOutline), each at a quarter level so the four loud stems don't
// saturate into a flat block and the arrangement's build stays visible.
// Kept here so the signed-out page needs no request and no public project.

/** Dm87's outline, base64 (see shared/src/outline.ts). */
export const DM87_OUTLINE =
  'xKzLy8vDzMvPzc3GzM7Jzs7Gw87Gz87Pzc/MzczNxM3Nw87OxsTNw8/PzsPPz8/Oz87Pzs7X1tHV2tHY1tfT2NfY0dfU2dfQ1tXT09jS2dXZ1NrX19bY0tbV0NXW0dXW1tnW19jY197b2tXc2tjc2tXT2dzc3t7Z3uHf39vX3t7d3t7V1drc3tra0djY397e2N3f2t3c19zg4N3c3dvf4N3f29jd4Nnb3dXd3d/d3d7Z3t7h3N/Z3d3Y3NzY09jW3Nze3N3g39zd29zZ2NfGw6mbj4V8dm1nXVRPR0JBNjcqJiIYDQwGAAIAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=='

/** Dm87's length: 1:51. */
export const DM87_DURATION_MS = 111_379
