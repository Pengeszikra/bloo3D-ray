// The Homebrew package: the complete native Studio with the editor. See release/homebrew.mjs in the tap.
import {join} from 'node:path';

/** The formula puts Homebrew's own path in place of this. */
const SDL = '@rpath/libSDL2-2.0.0.dylib';
export const libraries = [SDL];

export function pack({folder, run, read, copy}) {
  run(process.execPath, ['native/build.mjs']);
  // The program looks for editor/ beside itself, and the editor for the program and package.json above it.
  for (const path of ['bloo3d-ray', 'editor', 'package.json', 'KIT.md']) copy(path);
  const program = join(folder, 'bloo3d-ray');
  const sdl = /^\s+(\S*libSDL2\S*\.dylib) /m.exec(read('otool', ['-L', program]))[1];
  run('install_name_tool', ['-change', sdl, SDL, program]);
  run('codesign', ['--force', '--sign', '-', program]);
}
