#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const {randomUUID} = require('node:crypto');
const {resolve, dirname, join} = require('node:path');
const {render, view} = require('./index.cjs');

const help = `Bloo3D-Ray
  bloo3d-ray --view input.3draft output.html
  bloo3d-ray input.3draft output.png [width] [samples] [yaw] [pitch]
  bloo3d-ray --path input.3draft output.png [width] [samples] [yaw] [pitch] [--light N] [--sun HEIGHT DIRECTION] [--worn 0..1] [--raw]
  Defaults: 960 8 36 9, with --path 64 samples and light 1`;

function main(args) {
  if (args[0] === '--version' || args[0] === '-v') return console.log(require('../package.json').version);
  if (args[0] === '--help' || args[0] === '-h') return console.log(help);
  const html = args[0] === '--view';
  const path = args[0] === '--path';
  if (html || path) args.shift();
  const at = path ? args.indexOf('--light') : -1;
  const light = at < 0 ? 1 : Number(args.splice(at, 2)[1]);
  const old = path ? args.indexOf('--worn') : -1;
  const worn = old < 0 ? 0 : Number(args.splice(old, 2)[1]);
  const sky = path ? args.indexOf('--sun') : -1;
  const sun = sky < 0 ? [] : args.splice(sky, 3).slice(1).map(Number);
  const bare = path ? args.indexOf('--raw') : -1;
  const raw = bare >= 0 && args.splice(bare, 1).length > 0;
  const [input, output, ...values] = args;
  if (!input || !output?.endsWith(html ? '.html' : '.png') ||
      values.length > (html ? 0 : 4) || resolve(input) === resolve(output)) {
    console.error(help);
    process.exitCode = 2;
    return;
  }
  const [width, samples = path ? 64 : 8, yaw, pitch] = values.map(Number);
  const scene = fs.readFileSync(input);
  const data = html ? view(scene) : render(scene, {width, samples, yaw, pitch, path, light, sun, raw, worn});
  const tmp = join(dirname(output), '.bloo3d-' + randomUUID());
  try {
    fs.writeFileSync(tmp, data, {flag: 'wx'});
    fs.renameSync(tmp, output);
  } finally {
    fs.rmSync(tmp, {force:true});
  }
  console.log('Saved ' + output);
}

try { main(process.argv.slice(2)); }
catch (error) {
  console.error('bloo3d-ray: ' + error.message);
  process.exitCode = 1;
}
