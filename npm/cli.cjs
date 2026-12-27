#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const {randomUUID} = require('node:crypto');
const {resolve, dirname, join} = require('node:path');
const {render, view} = require('./index.cjs');

const help = `Bloo3D-Ray
  bloo3d-ray --view input.3draft output.html
  bloo3d-ray input.3draft output.png [width] [samples] [yaw] [pitch]
  Defaults: 960 8 36 9`;

function main(args) {
  if (args[0] === '--version' || args[0] === '-v') return console.log(require('../package.json').version);
  if (args[0] === '--help' || args[0] === '-h') return console.log(help);
  const html = args[0] === '--view';
  if (html) args.shift();
  const [input, output, ...values] = args;
  if (!input || !output?.endsWith(html ? '.html' : '.png') ||
      values.length > (html ? 0 : 4) || resolve(input) === resolve(output)) {
    console.error(help);
    process.exitCode = 2;
    return;
  }
  const [width, samples, yaw, pitch] = values.map(Number);
  const scene = fs.readFileSync(input);
  const data = html ? view(scene) : render(scene, {width, samples, yaw, pitch});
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
