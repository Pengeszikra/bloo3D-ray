import type { Buffer } from 'node:buffer';

export type Scene = string | Buffer | object;
export interface RenderOptions {
  width?: number;
  samples?: number;
  yaw?: number;
  pitch?: number;
  /** Path tracing: light between surfaces, glowing faces as lamps. Slower; use 64 samples or so. */
  path?: boolean;
  /** Strength of the studio light for path tracing, 0 to 100. */
  light?: number;
  /** Open sky in place of the studio: the sun's height (-5 to 90) and direction (0 is +Z, 90 is +X) in degrees. */
  sun?: [number, number];
  /** How used things look when path traced, 0 to 1: bare edges, scratches, dust. Materials may say it themselves with `wear`, `scratch` and `dust`. */
  worn?: number;
  /** Path tracing without the denoiser. */
  raw?: boolean;
}

/** Synchronously render a 16:9 PNG from a parsed scene, JSON string or buffer. */
export function render(scene: Scene, options?: RenderOptions): Buffer;
/** Return a standalone WebGL 2 HTML document. */
export function view(scene: Scene): string;
