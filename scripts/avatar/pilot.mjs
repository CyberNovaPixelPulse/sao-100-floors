// ai_assisted: true, human_reviewed: false
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { catalog, decode } from './headless.mjs'
import { savePilot, sha } from './binary.mjs'
import assert from 'node:assert/strict'
const { bindPilot, pilots } = await import('../../docs/shared/avatar/adapt.mjs')
const { MeshoptEncoder } = await import(process.env.AVATAR_ENCODER || 'meshoptimizer').catch((error) => {
  if (error.code === 'ERR_MODULE_NOT_FOUND')
    throw Error('請先執行 npm ci --prefix scripts/avatar --ignore-scripts，或核對 AVATAR_ENCODER。', {
      cause: error,
    })
  throw error
})
await MeshoptEncoder.ready
const dir = process.argv[2]
assert(dir, 'Provide an empty local output directory')
mkdirSync(dir, { recursive: true })
for (const id of pilots.slice(2)) {
  const a = catalog.assets.find((x) => x.path.endsWith('/' + id + '.glb'))
  const input = readFileSync(a.path)
  assert.equal(sha(input), a.sha256)
  const skin = bindPilot((await decode(input)).scene, id)
  const result = savePilot(input, skin, MeshoptEncoder)
  const output = await decode(result)
  output.scene.updateMatrixWorld(true)
  const sk = output.scene.getObjectByName(id)
  assert.equal(sk.skeleton.bones.length, 24)
  assert(result.length <= 3145728, 'AVATAR-E203 exceeds GLB budget')
  writeFileSync(join(dir, id + '.glb'), result, { flag: 'wx' })
  writeFileSync(
    join(dir, id + '.json'),
    JSON.stringify(
      {
        source: a.path,
        credit: a.contributor,
        commit: a.revision,
        license: a.license,
        sourceSha: a.sha256,
        outputSha: sha(result),
        edit: 'AVATAR P3 spatial skin weights and 24 joints',
        human_reviewed: false,
      },
      null,
      2,
    ),
    { flag: 'wx' },
  )
  console.log(id, result.length, sk.skeleton.bones.length)
}
