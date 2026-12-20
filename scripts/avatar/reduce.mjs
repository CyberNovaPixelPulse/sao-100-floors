// ai_assisted: true, human_reviewed: false
import assert from 'node:assert/strict'
import { documentOf, sha } from './binary.mjs'
import { reference } from './reference.mjs'
import { catalog, decode } from './headless.mjs'
import { readFileSync } from 'node:fs'
const allow = catalog.assets.filter((a) => !a.low && /hero_(asuna|yuuki)\.glb$/.test(a.path))
export function reduce(b, cap, protectedNames = []) {
  const source = sha(b),
    calibration = source === sha(reference())
  assert(calibration || allow.some((a) => source === a.sha256), 'AVATAR-E201 未核准來源，請先建立固定映射')
  const { d, add, array, pack } = documentOf(b)
  assert(
    !d.animations?.length &&
      d.skins.length === 1 &&
      d.meshes.length === 1 &&
      d.meshes[0].primitives.length === 1,
  )
  const skin = d.skins[0],
    nodes = d.nodes,
    attrs = d.meshes[0].primitives[0].attributes
  const joints = skin.joints,
    ibm = array(skin.inverseBindMatrices),
    idx = array(attrs.JOINTS_0),
    wt = array(attrs.WEIGHTS_0)
  assert(Number.isInteger(cap) && cap > 0 && cap < joints.length, 'AVATAR-E204 上限必須為小於來源的正整數')
  const names = joints.map((n) => nodes[n].name)
  const keep = new Set(protectedNames)
  for (const n of keep) assert(names.includes(n), 'AVATAR-E103 缺少 ' + n)
  const parent = new Map()
  for (const [i, n] of nodes.entries()) for (const c of n.children ?? []) parent.set(c, i)
  const removed = new Set()
  const eligible = (n) =>
    calibration ? /^(Trim\d+|(UpperTwist|ThighTwist|CalfTwist|Twist)[LR])$/.test(n) : /^(Mane|Lock)/.test(n)
  for (let i = joints.length - 1; i >= 0 && joints.length - removed.size > cap; i--) {
    const n = joints[i]
    if (eligible(names[i]) && !keep.has(names[i]) && (nodes[n].children ?? []).every((c) => removed.has(c)))
      removed.add(n)
  }
  assert(joints.length - removed.size <= cap, 'AVATAR-E205 保留必要能力後無法符合上限')
  const left = joints.filter((j) => !removed.has(j))
  const remap = joints.map((n) => {
    while (removed.has(n)) n = parent.get(n)
    return left.indexOf(n)
  })
  assert(remap.every((i) => i >= 0))
  for (let i = 0; i < idx.length; i += 4) {
    const w = new Map()
    for (let k = i; k < i + 4; k++) {
      const j = remap[idx[k]]
      w.set(j, (w.get(j) ?? 0) + wt[k])
    }
    const entries = [...w].sort((a, b) => b[1] - a[1])
    const total = entries.reduce((s, p) => s + p[1], 0)
    for (let k = 0; k < 4; k++) {
      const [j, weight] = entries[k] ?? [0, 0]
      idx[i + k] = j
      wt[i + k] = weight / total
    }
  }
  attrs.JOINTS_0 = add(idx, 'VEC4', 5121, 4)
  attrs.WEIGHTS_0 = add(wt, 'VEC4', 5126, 4)
  skin.inverseBindMatrices = add(
    new Float32Array(
      left.flatMap((n) => {
        const i = joints.indexOf(n)
        return Array.from(ibm.subarray(i * 16, i * 16 + 16))
      }),
    ),
    'MAT4',
    5126,
    16,
  )
  const lookup = nodes.map((_, i) => i).filter((i) => !removed.has(i))
  const rewrite = (xs) => xs.filter((n) => !removed.has(n)).map((n) => lookup.indexOf(n))
  skin.joints = rewrite(left)
  if (skin.skeleton != null) skin.skeleton = lookup.indexOf(skin.skeleton)
  d.nodes = lookup.map((i) => nodes[i])
  for (const n of d.nodes)
    if (n.children) {
      n.children = rewrite(n.children)
      if (!n.children.length) delete n.children
    }
  for (const scene of d.scenes) scene.nodes = rewrite(scene.nodes)
  const losses = [...removed].map((n) => nodes[n].name)
  const out = pack()
  return {
    out,
    report: {
      source,
      cap,
      retained: [...keep].sort(),
      before: joints.length,
      after: left.length,
      losses,
      output: sha(out),
      profile: calibration ? 'technical-fixture' : 'hair-simplified',
      version: 'p3-rc1',
      human_reviewed: false,
    },
  }
}
export function inspectSkin(scene) {
  let count = 0
  const used = new Set()
  scene.updateMatrixWorld(true)
  scene.traverse((o) => {
    if (!o.isSkinnedMesh) return
    count++
    const { skinIndex: j, skinWeight: w } = o.geometry.attributes
    assert(
      j && w && j.count === w.count && w.count === o.geometry.attributes.position.count,
      'AVATAR-E109 缺權重',
    )
    const n = o.skeleton.bones.length
    assert(
      o.skeleton.boneInverses.length === n &&
        o.skeleton.boneInverses.every(
          (m) => Number.isFinite(m.determinant()) && Math.abs(m.determinant()) > 1e-10,
        ),
      'AVATAR-E110 反綁定矩陣錯誤',
    )
    for (let i = 0; i < j.count; i++) {
      let total = 0
      for (let k = 0; k < 4; k++) {
        const bone = j.getComponent(i, k),
          weight = w.getComponent(i, k)
        if (!Number.isInteger(bone) || bone < 0 || bone >= n || !(weight >= 0 && weight <= 1))
          throw Error('AVATAR-E111 頂點 ' + i)
        if (weight > 0) used.add(o.skeleton.bones[bone])
        total += weight
      }
      if (Math.abs(total - 1) > 0.005) throw Error('AVATAR-E112 權重總和 ' + i)
    }
  })
  assert(count, 'AVATAR-E113 未綁骨')
  return used.size
}
