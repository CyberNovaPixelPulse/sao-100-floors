// ai_assisted: true, human_reviewed: false
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { catalog as m, decode } from '../../../../scripts/avatar/headless.mjs'
import { contract, validate } from '../../../../scripts/avatar/standard.mjs'
import { layout, reference } from '../../../../scripts/avatar/reference.mjs'
import { reduce, inspectSkin } from '../../../../scripts/avatar/reduce.mjs'
import { documentOf } from '../../../../scripts/avatar/binary.mjs'
import { prepare, transition, resolveScene } from '../../../../scripts/avatar/variants.mjs'
import { matrix, recommend, roles } from '../profile.mjs'
const e = JSON.parse(readFileSync(new URL('../evidence.json', import.meta.url)))
test('65 reference and negative controls', async () => {
  const bytes = reference(false)
  assert.equal((await validate(bytes)).used, 65)
  assert.equal(contract.bones.length, 65)
  for (const [code, fn] of [
    [/E103/, (o) => (o.name = 'NoHand')],
    [/E116/, (o) => (o.translation[0] += 0.06)],
    [/E117/, (o) => (o.rotation = [0, 0, 1, 0])],
    [/E118/, (o) => (o.scale = [1, 1, 2])],
  ]) {
    const doc = documentOf(bytes)
    fn(doc.d.nodes.find((n) => n.name === 'HandR'))
    await assert.rejects(validate(doc.pack()), code)
  }
  const { scene } = await decode(bytes),
    mesh = scene.getObjectByName('Gauge')
  mesh.geometry.attributes.skinIndex.setX(0, 99)
  assert.throws(() => inspectSkin(scene), /E111/)
  mesh.geometry.attributes.skinIndex.setX(0, 0)
  mesh.geometry.attributes.skinWeight.setX(0, 0)
  assert.throws(() => inspectSkin(scene), /E112/)
})
test('110 to 60, preserved capabilities take precedence over budget', async () => {
  const input = reference(),
    result = reduce(input, 60)
  assert.equal(inspectSkin((await decode(input)).scene), 110)
  assert.equal(inspectSkin((await decode(result.out)).scene), 60)
  assert.equal(result.report.losses.length, 50)
  assert.throws(
    () =>
      reduce(
        input,
        60,
        layout().map((b) => b.name),
      ),
    /E205/,
  )
  assert.throws(() => reduce(reference(false), 60), /E201/)
})
test('matrix covers all models and distinguishes observed motion', () => {
  const rows = matrix(m, e)
  assert.equal(rows.filter((r) => !r.low).length, 1846)
  assert.equal(rows.filter((r) => r.low).length, 213)
  assert.equal(rows.filter((r) => r.frames).length, 120)
  assert(!rows.some((r) => r.motion.startsWith('legacy')))
  assert(!matrix(m, { ...e, library: 'expired' }).some((r) => r.frames))
})
test('selection respects family, hard cap, optional budget and unknown sockets', () => {
  const r = roles.talk
  assert.equal(recommend(m, e, { ...r, cap: 40, family: 'hero_asuna' }).preview, null)
  assert.match(recommend(m, e, { ...r, cap: 40, hard: false, family: 'hero_asuna' }).preview, /hero_asuna/)
  assert.equal(recommend(m, e, roles.guard).preview, null)
  assert.equal(recommend(m, e, roles.smith).preview, null)
  assert.equal(recommend(m, e, roles.crowd).preview, 'npc_town_gate_guard')
  assert.throws(() => recommend(m, e, { ...r, motions: ['M11'] }), /E301/)
})
test('isolated return, deduplication, invalidation, withdrawal', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'avatar-p3-'))
  try {
    for (const [family, cap] of [
      ['hero_asuna', 40],
      ['gauge110', 60],
    ]) {
      const create = (owner) => prepare(dir, family, cap, owner)
      const r = await create('first')
      assert.equal(r.after, cap)
      assert.equal((await create('next')).state, 'pending-review')
      await transition(dir, r.id, 'isolated-accepted')
      const reused = await create('second')
      assert.equal(reused.conversions, 0)
      assert.equal(reused.output, r.output)
      const p = join(dir, r.id + '.json'),
        original = readFileSync(p),
        record = JSON.parse(original)
      for (const [key, value, code] of [
        ['license', 'no sharing', /E401/],
        ['id', '0'.repeat(64), /E404/],
        ['owner', 'changed', /E404/],
        ['version', 'p3-rc0', /E404/],
      ]) {
        writeFileSync(p, JSON.stringify({ ...record, [key]: value }))
        await assert.rejects(create('third'), code)
      }
      const fake = join(dir, '0'.repeat(64) + '.json')
      writeFileSync(fake, JSON.stringify({ ...record, id: '0'.repeat(64) }))
      writeFileSync(p, original)
      await assert.rejects(create('third'), /E404/)
      rmSync(fake)
      record.source = 'expired'
      writeFileSync(p, JSON.stringify(record))
      await assert.rejects(create('third'), /E404/)
      writeFileSync(p, original)
      await transition(dir, r.id, 'withdrawn')
      await assert.rejects(create('third'), /E404/)
    }
    await assert.rejects(prepare(dir, 'unknown', 40, 'no'), /E401/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('a fresh scene request uses the approved derivative without another reduction', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'avatar-scene-'))
  try {
    const r = { ...roles.talk, cap: 40, family: 'hero_asuna' }
    const sample = await resolveScene(dir, r, 'alpha', e)
    assert.equal(sample.state, 'candidate')
    assert.ok(sample.samples.TalkPoint > 0)
    await transition(dir, sample.id, 'isolated-accepted')
    const second = await resolveScene(dir, r, 'beta', e)
    assert.equal(second.output, sample.output)
    assert.equal(second.conversions, 0)
    assert.equal((await resolveScene(dir, { ...r, socket: true }, 'beta', e)).state, 'blocked')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('approved records reject renamed IDs and incompatible license changes on a new resolve', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'avatar-review-'))
  try {
    const scene = { ...roles.talk, cap: 40, family: 'hero_asuna' }
    const candidate = await resolveScene(dir, scene, 'author', e)
    const p = join(dir, candidate.id + '.json')
    const original = readFileSync(p)
    const refuse = () =>
      writeFileSync(p, JSON.stringify({ ...JSON.parse(readFileSync(p)), license: 'no sharing' }))
    refuse()
    await assert.rejects(transition(dir, candidate.id, 'isolated-accepted'), /E401/)
    writeFileSync(p, original)
    await transition(dir, candidate.id, 'isolated-accepted')
    const approved = JSON.parse(readFileSync(p))
    refuse()
    await assert.rejects(resolveScene(dir, scene, 'next', e), /E401/)
    const id = '0'.repeat(64)
    rmSync(p)
    writeFileSync(join(dir, id + '.json'), JSON.stringify({ ...approved, id }))
    await assert.rejects(resolveScene(dir, scene, 'next', e), /E404/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('blacksmith boot cuffs and exposed shins follow their calf throughout locomotion', async () => {
  const { T } = await import('../../../../scripts/avatar/headless.mjs')
  const { adapt, bindPilot, rest } = await import('../adapt.mjs')
  const id = 'npc_female_blacksmith_classic'
  const { scene } = await decode(m.assets.find((a) => a.path.endsWith('/' + id + '.glb')).path)
  const rig = bindPilot(scene, id)
  const target = rest(scene)
  const lib = await decode(m.library.path)
  const source = rest(lib.scene)
  const attr = rig.geometry.attributes.position
  const height = new T.Box3().setFromObject(rig).max.y
  const samples = []
  const p = new T.Vector3()
  for (let i = 0; i < attr.count; i++) {
    rig.getVertexPosition(i, p).applyMatrix4(rig.matrixWorld)
    // Below the innermost hem there is no cloth to obscure a stretched shin.
    if (p.y / height < 0.10 || p.y / height > 0.149) continue
    const bone = target.get(p.x > 0 ? 'CalfL' : 'CalfR').node
    samples.push({ i, bone, local: bone.worldToLocal(p.clone()) })
  }
  for (const side of ['L', 'R'])
    assert.ok(samples.filter((s) => s.bone.name === 'Calf' + side).length > 100)
  const mixer = new T.AnimationMixer(scene)
  const expected = new T.Vector3()
  for (const name of ['Walk', 'Run', 'Sprint']) {
    const { clip } = adapt(source, target, lib.animations.find((c) => c.name === name))
    mixer.clipAction(clip).play()
    for (let frame = 0; frame < 24; frame++) {
      mixer.setTime((frame * clip.duration) / 24)
      scene.updateMatrixWorld(true)
      rig.skeleton.update()
      for (const { i, bone, local } of samples) {
        rig.getVertexPosition(i, p).applyMatrix4(rig.matrixWorld)
        expected.copy(local).applyMatrix4(bone.matrixWorld)
        assert.ok(p.distanceToSquared(expected) < 1e-6, name + ' detached shin at vertex ' + i)
      }
    }
    mixer.stopAllAction()
  }
})
