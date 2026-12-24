/**
 * Lattice Boltzmann lattices used by the 2D CFD solver.
 * Lattice coordinates: +x = right, +y = up (opposite to canvas/grid row direction).
 */

// D2Q9 (flow)
export const EX9 = new Float32Array([0, 1, 0, -1, 0, 1, -1, -1, 1]);
export const EY9 = new Float32Array([0, 0, 1, 0, -1, 1, 1, -1, -1]);
export const W9 = new Float32Array([4 / 9, 1 / 9, 1 / 9, 1 / 9, 1 / 9, 1 / 36, 1 / 36, 1 / 36, 1 / 36]);
export const OPP9 = new Int8Array([0, 3, 4, 1, 2, 7, 8, 5, 6]);

// D2Q5 (passive thermal scalar)
export const EX5 = new Float32Array([0, 1, 0, -1, 0]);
export const EY5 = new Float32Array([0, 0, 1, 0, -1]);
export const W5 = new Float32Array([1 / 3, 1 / 6, 1 / 6, 1 / 6, 1 / 6]);
export const OPP5 = new Int8Array([0, 3, 4, 1, 2]);
