import type { Buffer } from 'node:buffer';

export type Scene = string | Buffer | object;
export interface RenderOptions {
  width?: number;
  samples?: number;
  yaw?: number;
  pitch?: number;
}

/** Synchronously render a 16:9 PNG from a parsed scene, JSON string or buffer. */
export function render(scene: Scene, options?: RenderOptions): Buffer;
/** Return a standalone WebGL 2 HTML document. */
export function view(scene: Scene): string;
