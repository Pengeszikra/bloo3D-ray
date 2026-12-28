#!/usr/bin/env node
// People from Spider-Paint's figure generator (editor/spider/src/figures) as version 3 scenes the renderer reads.
//   node editor/figure.mjs 'burly bomber-olive jeans pose-crossed' guard.3draft
//   node editor/figure.mjs --cast cast.json FOLDER     { "name": "words", ... } -> FOLDER/name.3draft
//   node editor/figure.mjs --words [topic]             the vocabulary
// --rig: the skeleton goes into metadata.rig, so a program can bend a standing figure (pose-stand): joints
// { name, parent (index, -1 for the root), at }, and for each object three joints and weights a point.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { figureScene, figureParts } from './spider/src/figures/figure.mjs'
import { figureOf, wordsOf, figureGuide } from './spider/src/figures/words.mjs'

const REACH = 3 // joints a point follows
export function figureFile(words, { name = 'figure', rig = false } = {}) {
  const spec = figureOf(words), made = figureScene(spec, { name: 'f' })
  const objects = made.objects.map((o) => {
    const mats = [], faceMats = []
    for (const { mat } of o.mesh.faces) {
      let slot = mats.indexOf(mat)
      if (slot < 0) slot = mats.push(mat) - 1
      if (faceMats.at(-2) === slot) faceMats[faceMats.length - 1]++
      else faceMats.push(slot, 1)
    }
    return { name: o.name.slice(2), mesh: { pos: o.mesh.positions.flat().map((v) => Math.round(v * 1e4) / 1e4), faces: o.mesh.faces.map((f) => f.v), mats, faceMats } }
  })
  const metadata = { figure: wordsOf(spec) }
  if (rig) {
    const fig = figureParts(spec)
    if (!fig.rig || !fig.hanging) throw Error(`${name}: only a standing figure has a skeleton: give it pose-stand`)
    const { joints, skin } = fig.rig(), at = new Map(fig.parts.map((p, i) => [p.name, skin[i]]))
    metadata.rig = {
      joints: joints.map((j) => ({ name: j.name, parent: joints.findIndex((q) => q.name === j.parent), at: j.at.map((v) => Math.round(v * 1e4) / 1e4) })),
      skin: objects.map((o) => {
        const j = [], w = []
        for (const point of at.get(o.name)) {
          const near = [...point].sort((a, b) => b[1] - a[1]).slice(0, REACH), sum = near.reduce((s, [, v]) => s + v, 0)
          for (let i = 0; i < REACH; i++) (j.push(near[i]?.[0] ?? 0), w.push(Math.round(((near[i]?.[1] ?? 0) / sum) * 100) / 100))
        }
        return { object: o.name, joints: j, weights: w }
      }),
    }
  }
  return { format: '3draft-scene', version: 3, name, unit: 'm', palette: made.palette, objects, metadata, view: made.view }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), rig = args.includes('--rig'), [a, b, c] = args.filter((x) => x !== '--rig')
  try {
    if (a === '--words') console.log(figureGuide(b))
    else if (a === '--cast' && b && c) {
      mkdirSync(c, { recursive: true })
      const cast = Object.entries(JSON.parse(readFileSync(b, 'utf8')))
      for (const [name, words] of cast) {
        if (name !== basename(name)) throw Error(`not a file name: ${name}`)
        try { writeFileSync(join(c, `${name}.3draft`), JSON.stringify(figureFile(words, { name, rig }))) } catch (e) { throw Error(`${name}: ${e.message}`) }
      }
      console.log(`${cast.length} figures in ${c}`)
    } else if (a && b?.endsWith('.3draft')) writeFileSync(b, JSON.stringify(figureFile(a, { name: basename(b, '.3draft'), rig })))
    else throw Error("node editor/figure.mjs 'WORDS' out.3draft | --cast cast.json FOLDER | --words [topic]   (--rig: with the skeleton)")
  } catch (e) {
    console.error(e.message)
    process.exit(1)
  }
}
