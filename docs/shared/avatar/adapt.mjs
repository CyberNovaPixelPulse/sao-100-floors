// SPDX-License-Identifier: MIT
// ai_assisted: true, human_reviewed: false
import * as T from 'three'

export const examples = [
  'Idle',
  'Walk',
  'Run',
  'Sprint',
  'WalkStart',
  'StopBrake',
  'Jump',
  'LandHard',
  'Slash1',
  'ShieldGuard',
  'TalkPoint',
  'BlacksmithHammer',
]
export const pilots = [
  'hero_kirito',
  'hero_asuna',
  'npc_female_blacksmith_classic',
  'npc_town_gate_guard',
  'npc_kob_shield_guard',
]
export const core = [
  'Root',
  'Pelvis',
  'Spine',
  'Chest',
  'Neck',
  'Head',
  ...['L', 'R'].flatMap((s) =>
    ['Clavicle', 'Arm', 'Forearm', 'Hand', 'Thigh', 'Calf', 'Foot', 'Toe'].map((n) => n + s),
  ),
]
const v = (...a) => new T.Vector3(...a),
  q = () => new T.Quaternion()
const world = (o) => o.getWorldPosition(v())
const rot = (o) => o?.getWorldQuaternion(q()) ?? q()
const clean = (n) => n.replaceAll('.', '')
export function rigMap(scene) {
  scene.updateMatrixWorld(true)
  const map = new Map()
  scene.traverse((o) => {
    if (!o.isBone && !core.includes(clean(o.name)) && !/^(Front|Back|Side|Twist|Fingers|Thumb)/u.test(o.name))
      return
    const id = clean(o.name)
    if (map.has(id)) throw Error('AVATAR-E101 重複骨位 ' + id)
    map.set(id, o)
  })
  return map
}
// Only for the three catalogued, upright A-pose meshes. Units are metres.
export function bindPilot(scene, id) {
  if (!pilots.slice(2).includes(id)) throw Error('AVATAR-E104 未核准的綁骨設定')
  let mesh
  scene.traverse((o) => {
    if (o.isMesh) {
      if (mesh || o.isSkinnedMesh) throw Error('AVATAR-E105 需要單一靜態網格')
      mesh = o
    }
  })
  scene.updateMatrixWorld(true)
  const geo = mesh.geometry,
    height = new T.Box3().setFromObject(mesh).max.y
  const bones = [],
    points = {},
    segments = []
  function add(name, parent, x, y, z) {
    const b = new T.Bone()
    b.name = name
    const pos = v(x, y, z).multiplyScalar(height)
    b.position.copy(pos).sub(points[parent] ?? v())
    points[name] = pos
    if (parent) bones.find((j) => j.name === parent).add(b)
    bones.push(b)
  }
  add('Root', null, 0, 0, 0)
  add('Pelvis', 'Root', 0, 0.505, 0)
  add('Spine', 'Pelvis', 0, 0.57, 0)
  add('Chest', 'Spine', 0, 0.68, 0)
  add('Neck', 'Chest', 0, 0.802, 0)
  add('Head', 'Neck', 0, 0.844, 0)
  for (const side of ['L', 'R']) {
    const s = side === 'L' ? 1 : -1
    const leg = id === pilots[3] ? 0.081 : 0.066
    const limb = (n, parent, x, y, z = 0) =>
      add(n + side, ['Pelvis', 'Chest'].includes(parent) ? parent : parent + side, s * x, y, z)
    limb('Clavicle', 'Chest', 0.026, 0.774)
    limb('Arm', 'Clavicle', 0.101, 0.76)
    limb('Forearm', 'Arm', 0.176, 0.617)
    limb('Hand', 'Forearm', 0.227, 0.498, 0.008)
    limb('Fingers', 'Hand', 0.244, 0.465, 0.012)
    limb('Thigh', 'Pelvis', 0.054, 0.506)
    limb('Calf', 'Thigh', leg, 0.278, 0.007)
    limb('Foot', 'Calf', leg + 0.006, 0.055, -0.012)
    limb('Toe', 'Foot', leg + 0.008, 0.025, 0.059)
  }
  for (const [i, b] of bones.entries()) {
    if (!i) continue
    const a = points[b.name],
      end = points[b.children[0]?.name] ?? a.clone().add(v(0, b.name === 'Head' ? 0.22 : -0.035, 0))
    const d = end.clone().sub(a)
    segments.push({
      i,
      a,
      d,
      inv: 1 / Math.max(1e-8, d.lengthSq()),
      arm: /Arm|Forearm|Hand|Fingers/.test(b.name),
      leg: /Thigh|Calf|Foot|Toe/.test(b.name),
    })
  }
  const count = geo.attributes.position.count,
    idx = new Uint16Array(count * 4),
    weights = new Float32Array(count * 4),
    p = v(),
    temp = v()
  for (let i = 0; i < count; i++) {
    p.fromBufferAttribute(geo.attributes.position, i).applyMatrix4(mesh.matrixWorld)
    const y = p.y / height,
      ax = Math.abs(p.x) / height
    // Separate the A-pose sleeves from the coat, with a continuous shoulder blend.
    const boundary = (id === pilots[3] ? 0.101 : id === pilots[4] ? 0.127 : 0.122) + (0.635 - y) * 0.4
    const mask = Math.min((ax - boundary) * height, (y - 0.388) * height, (0.824 - y) * height)
    // Pelvis baseline for the apron and cape. Refine the long skirt after smoothing.
    const cloth =
      id === pilots[2]
        ? Math.min(y - 0.123, 0.5 - y)
        : id === pilots[4]
          ? Math.min(y - 0.072, 0.57 - y, Math.max((-p.z - 0.094) / height, ax - 0.137))
          : -1
    const dst = [Infinity, Infinity, Infinity, Infinity]
    for (const m of segments) {
      if ((m.leg && y > 0.62) || (!m.leg && y < 0.33 && m.i !== 1)) continue
      temp.subVectors(p, m.a)
      const t = T.MathUtils.clamp(temp.dot(m.d) * m.inv, 0, 1)
      const distance = temp.addScaledVector(m.d, -t).lengthSq()
      let ds = distance + Math.max(0, m.arm ? -mask : mask) * (y > 0.69 ? 0.12 : 1.4)
      if (cloth > -0.02 && y < 0.51 && !m.arm && mask < 0) {
        const factor = T.MathUtils.smoothstep(cloth, -0.02, 0.015)
        ds = T.MathUtils.lerp(ds, m.i === 1 ? 0.002 : 0.05, factor)
      }
      if (ds >= dst[3]) continue
      let k = 3
      while (k > 0 && ds < dst[k - 1]) {
        dst[k] = dst[k - 1]
        idx[4 * i + k] = idx[4 * i + k - 1]
        k--
      }
      dst[k] = ds
      idx[4 * i + k] = m.i
    }
    let sum = 0
    for (let j = 0; j < 4; j++) sum += weights[4 * i + j] = Math.exp((dst[0] - dst[j]) / 0.003)
    for (let j = 0; j < 4; j++) weights[4 * i + j] /= sum
  }
  smoothSkin(geo, bones.length, idx, weights)
  if (id === pilots[2]) bindLongSkirt(mesh, height, bones, idx, weights)
  geo.setAttribute('skinIndex', new T.BufferAttribute(idx, 4))
  geo.setAttribute('skinWeight', new T.BufferAttribute(weights, 4))
  const skin = new T.SkinnedMesh(geo, mesh.material)
  skin.name = id
  // Preserve the static mesh dequantization as the skin bind matrix.
  skin.position.copy(mesh.position)
  skin.quaternion.copy(mesh.quaternion)
  skin.scale.copy(mesh.scale)
  scene.remove(mesh)
  scene.add(skin, bones[0])
  scene.updateMatrixWorld(true)
  skin.bind(new T.Skeleton(bones))
  skin.frustumCulled = false
  return skin
}
// On this mesh the apron and shins overlap in height. Follow triangles from
// each boot below the hips, joining duplicate vertices at UV seams only in
// the lookup. The original geometry, texture coordinates and indices stay intact.
function bindLongSkirt(mesh, height, bones, indices, weights) {
  const { position } = mesh.geometry.attributes
  const faces = mesh.geometry.index.array
  const parent = new Int32Array(position.count).fill(-1)
  const seams = new Map()
  const p = v()
  const point = (i) => p.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld).divideScalar(height)
  const root = (i) => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]]
      i = parent[i]
    }
    return i
  }
  const boots = [-1, -1]
  for (let i = 0; i < position.count; i++) {
    point(i)
    if (p.y >= 0.405) continue
    const key = p.x + ',' + p.y + ',' + p.z
    parent[i] = seams.get(key) ?? i
    seams.set(key, i)
    if (p.y < 0.075) boots[p.x > 0 ? 0 : 1] = i
  }
  for (let i = 0; i < faces.length; i++) {
    const a = faces[i]
    const b = faces[i % 3 === 2 ? i - 2 : i + 1]
    if (parent[a] >= 0 && parent[b] >= 0) parent[root(a)] = root(b)
  }
  if (boots.includes(-1) || root(boots[0]) === root(boots[1]))
    throw Error('AVATAR-E105 找不到獨立的左右靴網格')
  const legs = boots.map(root)
  const joint = (name) => bones.findIndex((b) => b.name === name)
  const joints = ['CalfL', 'CalfR', 'ThighL', 'ThighR'].map(joint)
  const ease = T.MathUtils.smoothstep
  for (let i = 0; i < position.count; i++) {
    if (parent[i] < 0 || point(i).y < 0.055) continue
    const side = legs.indexOf(root(i))
    const k = 4 * i
    const knee = ease(p.y, 0.235, 0.321)
    const waist = ease(p.y, 0.34, 0.405)
    if (side >= 0 && p.y < 0.10) {
      // Fade the existing foot/toe binding into the calf at the boot cuff.
      const calf = joints[side]
      let slot = k
      while (slot < k + 4 && indices[slot] !== calf) slot++
      if (slot === k + 4) throw Error('AVATAR-E105 靴口缺少小腿權重')
      const ankle = ease(p.y, 0.055, 0.10)
      for (let j = k; j < k + 4; j++) weights[j] *= 1 - ankle
      weights[slot] += ankle
    } else {
      // Keep each shin on one leg. Only cloth spans both at the centre fold.
      const left = side < 0 ? ease(p.x, -0.024, 0.024) : 1 - side
      if (waist > 0) {
        indices.set([joints[2], joints[3], 1, 0], k)
        weights.set([left * (1 - waist), (1 - left) * (1 - waist), waist, 0], k)
      } else {
        indices.set(joints, k)
        weights.set([left * (1 - knee), (1 - left) * (1 - knee), left * knee, (1 - left) * knee], k)
      }
    }
  }
}
export function rest(scene) {
  const map = rigMap(scene)
  for (const n of core) if (!map.has(n)) throw Error('AVATAR-E103 缺少 ' + n)
  const result = new Map()
  for (const [name, b] of map) {
    const parent = rot(b.parent)
    result.set(name, {
      node: b,
      local: b.quaternion.clone(),
      position: b.position.clone(),
      parent,
      world: rot(b),
      point: world(b),
      parentName: clean(b.parent?.name ?? ''),
    })
  }
  return result
}
// Transfer the motion delta in the parent rest frame. Never copy source bone lengths.
export function adapt(source, target, clip) {
  const ratio = target.get('Pelvis').point.y / source.get('Pelvis').point.y
  const output = [],
    skipped = []
  for (const n of core.slice(1))
    if (
      source.get(n).parentName !== target.get(n).parentName &&
      !(
        n === 'Chest' &&
        target.get('Chest').parentName === 'Spine3' &&
        target.get('Spine3')?.parentName === 'Spine2' &&
        target.get('Spine2')?.parentName === 'Spine'
      )
    )
      throw Error('AVATAR-E106 父鏈不符 ' + n)
  for (const tr of clip.tracks) {
    const dot = tr.name.lastIndexOf('.'),
      name = clean(tr.name.slice(0, dot)),
      prop = tr.name.slice(dot + 1)
    const a = source.get(name),
      b = target.get(name)
    if (!a || !b) {
      if (!skipped.includes(name)) skipped.push(name)
      continue
    }
    if (prop === 'scale' || (prop === 'position' && !['Root', 'Pelvis'].includes(name))) continue
    const t = tr.clone()
    t.name = b.node.name + '.' + prop
    const left = b.parent.clone().invert().multiply(a.parent)
    const right = a.world.clone().invert().multiply(b.world)
    if (prop === 'quaternion') {
      for (let i = 0; i < t.values.length; i += 4)
        q().fromArray(t.values, i).premultiply(left).multiply(right).normalize().toArray(t.values, i)
    } else if (prop === 'position') {
      for (let i = 0; i < t.values.length; i += 3)
        v()
          .fromArray(t.values, i)
          .sub(a.position)
          .applyQuaternion(left)
          .multiplyScalar(ratio)
          .add(b.position)
          .toArray(t.values, i)
    } else continue
    output.push(t)
  }
  if (!output.length) throw Error('AVATAR-E107 沒有可用軌道')
  return { clip: new T.AnimationClip(clip.name, clip.duration, output), skipped }
}

// Blur across triangle edges, never across disconnected surfaces that happen to touch.
function smoothSkin(geo, n, indices, weights) {
  const faces = geo.index.array,
    count = weights.length / 4
  const degree = new Uint32Array(count)
  let input = new Float32Array(count * n),
    out = new Float32Array(count * n)
  for (let i = 0; i < weights.length; i++) input[(i >> 2) * n + indices[i]] += weights[i]
  for (const k of faces) degree[k]++
  for (let step = 0; step < 7; step++) {
    out.fill(0)
    for (let i = 0; i < faces.length; i++) {
      const k = faces[i] * n,
        j = faces[i % 3 === 2 ? i - 2 : i + 1] * n
      for (let c = 0; c < n; c++) out[k + c] += input[j + c]
    }
    for (let k = 0; k < count; k++)
      for (let c = k * n; c < (k + 1) * n; c++)
        out[c] = degree[k] ? input[c] * 0.35 + out[c] * (0.65 / degree[k]) : input[c]
    const swap = input
    input = out
    out = swap
  }
  weights.fill(0)
  for (let k = 0; k < count; k++) {
    const first = 4 * k
    for (let c = 0; c < n; c++) {
      const value = input[k * n + c]
      if (value <= weights[first + 3]) continue
      let i = first + 3
      while (i > first && value > weights[i - 1]) {
        weights[i] = weights[i - 1]
        indices[i] = indices[i - 1]
        i--
      }
      weights[i] = value
      indices[i] = c
    }
    const total = weights[first] + weights[first + 1] + weights[first + 2] + weights[first + 3]
    for (let j = 0; j < 4; j++) weights[first + j] /= total
  }
}

// Estimate one stance interval per foot. Lock only the preview root, never gameplay displacement.
export function stancePreview(object, target, clip) {
  if (!['Walk', 'Run', 'Sprint'].includes(clip.name)) return null
  const mixer = new T.AnimationMixer(object),
    action = mixer.clipAction(clip)
  const frames = Math.ceil(clip.duration * 60)
  const table = Array.from({ length: frames }, () => ({ offset: v(), weight: 0 }))
  const tracks = []
  action.play()
  for (const side of ['L', 'R']) {
    const toe = target.get('Toe' + side),
      samples = []
    for (let i = 0; i < frames; i++) {
      mixer.setTime((i * clip.duration) / frames)
      const point = world(toe.node)
      object.worldToLocal(point)
      samples.push({ i, point })
    }
    const floor = Math.min(...samples.map((x) => x.point.y))
    let span = [],
      best = []
    for (const s of samples.concat(samples)) {
      if (s.point.y <= floor + 0.02) {
        span.push(s)
        if (span.length > frames) span.shift()
      } else span = []
      if (span.length > best.length) best = span.slice()
    }
    tracks.push({ best, toe })
  }
  mixer.stopAllAction()
  mixer.uncacheRoot(object)
  // When both feet exchange support without a flight gap, the two
  // contact endpoints must agree on displacement of the common root.
  const coverage = tracks.reduce((n, t) => n + t.best.length, 0) / frames
  const exchange = T.MathUtils.smoothstep(coverage, 0.75, 1)
  const slope =
    tracks.reduce((s, { best }) => {
      if (best.length < 2) return s
      const mid = (best.length - 1) / 2
      const fit =
        best.reduce((sum, r, i) => sum + (i - mid) * r.point.z, 0) /
        best.reduce((sum, _, i) => sum + (i - mid) ** 2, 0)
      const displacement = (best.at(-1).point.z - best[0].point.z) / (best.length - 1)
      return s + T.MathUtils.lerp(fit, displacement, exchange)
    }, 0) / 2
  for (const { best, toe } of tracks) {
    if (best.length < 3 || best.length === frames) continue
    const mean = best.reduce((p, r) => p.add(r.point), v()).multiplyScalar(1 / best.length)
    best.forEach(({ point, i }, k) => {
      const off = v(mean.x, toe.point.y, mean.z + (k - (best.length - 1) / 2) * slope).sub(point)
      const w = 1 / Math.max(0.002, point.y - toe.point.y + 0.012)
      table[i].offset.addScaledVector(off, w)
      table[i].weight += w
    })
  }
  for (const t of table) if (t.weight) t.offset.divideScalar(t.weight)
  const find = (i, step) => {
    for (let k = 1; k < frames; k++) {
      const t = table[(i + k * step + frames) % frames]
      if (t.weight) return [t.offset, k]
    }
    return [v(), 1]
  }
  table.forEach((t, i) => {
    if (!t.weight) {
      const [a, left] = find(i, -1),
        [b, right] = find(i, 1)
      t.offset.lerpVectors(a, b, T.MathUtils.smoothstep(left / (left + right), 0, 1))
    }
    t.offset.clampLength(0, 0.1)
  })
  return {
    speed: (-slope * frames) / clip.duration,
    offset(t) {
      const f = (t / clip.duration) * frames,
        k = Math.floor(f)
      return table[k % frames].offset.clone().lerp(table[(k + 1) % frames].offset, f - k)
    },
  }
}
