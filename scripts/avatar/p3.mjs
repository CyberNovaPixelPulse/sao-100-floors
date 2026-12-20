// ai_assisted: true, human_reviewed: false
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { catalog as m } from './headless.mjs'
import { matrix, recommend, roles } from '../../docs/shared/avatar/profile.mjs'
import { prepare, transition, resolveScene } from './variants.mjs'
import { validate, contract } from './standard.mjs'
import { reference } from './reference.mjs'
import { documentOf, sha } from './binary.mjs'
const [op, arg, b, c, d, ...tail] = process.argv.slice(2)
const evidence = () =>
  JSON.parse(readFileSync(new URL('../../docs/shared/avatar/evidence.json', import.meta.url)))
async function run() {
  if (op === 'resolve') return resolveScene(arg, JSON.parse(readFileSync(b)), c, evidence())
  if (op === 'check') return validate(readFileSync(arg))
  if (op === 'matrix')
    return matrix(m, evidence()).filter((r) => (!arg || r.id === arg) && (!b || b === r.motion))
  if (op === 'choose') {
    const request = roles[arg] ?? JSON.parse(readFileSync(arg))
    return recommend(m, evidence(), { ...request, ...(b ? { family: b } : {}) })
  }
  if (op === 'reduce') return prepare(arg, b, Number(c), d, tail)
  if (op === 'accept-test' || op === 'withdraw-test')
    return transition(arg, b, op === 'accept-test' ? 'isolated-accepted' : 'withdrawn')
  if (op === 'kit') {
    mkdirSync(arg, { recursive: true })
    const glb = reference(false),
      bad = documentOf(glb)
    bad.d.nodes.find((o) => o.name === 'HandR').name = 'UnmappedHand'
    const files = {
      'standard.json': Buffer.from(JSON.stringify(contract, null, 2)),
      'valid.glb': glb,
      'missing-hand.glb': bad.pack(),
      'gauge110.glb': reference(),
    }
    const hashes = {}
    for (const [name, data] of Object.entries(files)) {
      writeFileSync(join(arg, name), data, { flag: 'wx' })
      hashes[name] = sha(data)
    }
    writeFileSync(join(arg, 'sha256.json'), JSON.stringify(hashes, null, 2), { flag: 'wx' })
    return hashes
  }
  throw Error(
    'Use kit DIR | check FILE | matrix [ID] [avatar@2/Run] | choose crowd|guard|talk|smith|REQUEST.json [ID] | reduce DIR ID CAP OWNER [KEEP...] | accept-test DIR HASH | withdraw-test DIR HASH',
  )
}
try {
  console.log(JSON.stringify(await run(), null, 2))
} catch (e) {
  console.error(JSON.stringify({ error: e.message, fix: 'docs/shared/avatar/P3.md' }))
  process.exitCode = 1
}
