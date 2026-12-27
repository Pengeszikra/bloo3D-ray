'use strict';
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
let compiled;

// Blood only imports stdin, stdout, stderr and process exit. Keep these in
// memory, with an isolated WASM instance per job and no host filesystem.
function run(input, view, options = {}) {
  const {width = 960, samples = 8, yaw = 36, pitch = 9, path = false, light = 1, sun = [], raw = false, worn = 0} = options;
  if (!Number.isInteger(width) || width < 16 || width > 4096 ||
      !Number.isInteger(samples) || samples < 1 || samples > 4096 ||
      !Number.isFinite(yaw) || Math.abs(yaw) > 3600 ||
      !Number.isFinite(pitch) || pitch <= 0 || pitch >= 90 ||
      typeof path !== 'boolean' || typeof raw !== 'boolean' || !(worn >= 0 && worn <= 1) ||
      !Array.isArray(sun) || ![0, 2].includes(sun.length) || !sun.every(Number.isFinite) ||
      (sun.length && (sun[0] < -5 || sun[0] > 90 || Math.abs(sun[1]) > 3600)) || !(light >= 0 && light <= 100)) {
    throw new RangeError('Expected width 16..4096, samples 1..4096, yaw ±3600, 0 < pitch < 90, light and worn 0..100 and 0..1, sun [-5..90, ±3600], path and raw true or false');
  }
  const scene = typeof input === 'string' || Buffer.isBuffer(input) ? JSON.parse(input.toString()) : input;
  if (scene?.format !== '3draft-scene' || scene.version !== 3) {
    throw new TypeError('Expected a 3draft-scene v3 document');
  }
  const request = Buffer.from(JSON.stringify({scene, view, width, samples, yaw, pitch, path, light, sun, raw, worn}));
  if (request.length >= 128 * 1024 * 1024) throw new RangeError('Request exceeds the 128 MiB limit');
  compiled ??= new WebAssembly.Module(readFileSync(join(__dirname, '..', 'ray.wasm')));
  let offset = 0;
  const output = [], errors = [];
  function transfer(fd, ptr, count, result) {
    const bytes = Buffer.from(instance.exports.memory.buffer);
    let total = 0;
    for (let i = 0; i < count; i++) {
      const start = bytes.readUInt32LE(ptr + i * 8);
      const size = bytes.readUInt32LE(ptr + i * 8 + 4);
      if (fd === 0) {
        const n = request.copy(bytes, start, offset, offset + size);
        offset += n;
        total += n;
        if (n < size) break;
      } else {
        const chunk = Buffer.from(bytes.subarray(start, start + size));
        (fd === 1 ? output : errors).push(chunk);
        total += chunk.length;
      }
    }
    bytes.writeUInt32LE(total, result);
    return 0;
  }
  const exit = {};
  const instance = new WebAssembly.Instance(compiled, {wasi_snapshot_preview1: {
    fd_read: transfer,
    fd_write: transfer,
    proc_exit(code) { exit.code = code; throw exit; }
  }});
  try { instance.exports._start(); }
  catch (error) { if (error !== exit) throw error; }
  if (exit.code || !output.length) {
    throw new Error(Buffer.concat(errors).toString().trim() || 'Render failed. Check mesh indices, material runs and scene format.');
  }
  return Buffer.concat(output);
}

exports.render = (scene, options) => run(scene, false, options);
exports.view = scene => run(scene, true).toString('utf8');
