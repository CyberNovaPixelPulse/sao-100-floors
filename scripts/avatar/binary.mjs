// ai_assisted: true, human_reviewed: false
// GLB editing limited to the approved single-skin, single-mesh profiles.
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
export const sha = (b) => createHash('sha256').update(b).digest('hex')
export function documentOf(b) {
  assert.equal(b.readUInt32LE(0), 0x46546c67, 'AVATAR-E001 GLB')
  assert.equal(b.readUInt32LE(4), 2)
  assert.equal(b.readUInt32LE(8), b.length)
  const end = 20 + b.readUInt32LE(12)
  const d = JSON.parse(b.subarray(20, end))
  assert(!d.buffers?.some((b) => b.uri) && !d.images?.some((i) => i.uri), 'AVATAR-E002 外部檔案')
  assert.equal(b.readUInt32LE(end + 4), 0x004e4942)
  const parts = [b.subarray(end + 8)]
  let size = parts[0].length
  function add(array, type, componentType, dimension, encoder) {
    if (encoder) {
      const count = array.length / 4
      const encoded = encoder.encodeGltfBuffer(array, count, 4, 'ATTRIBUTES')
      const offset = (d.buffers[1].byteLength + 3) & ~3
      const bufferView =
        d.bufferViews.push({
          buffer: 1,
          byteOffset: offset,
          byteLength: array.length,
          byteStride: 4,
          target: 34962,
          extensions: {
            EXT_meshopt_compression: {
              buffer: 0,
              byteOffset: size,
              byteLength: encoded.length,
              byteStride: 4,
              count,
              mode: 'ATTRIBUTES',
            },
          },
        }) - 1
      d.buffers[1].byteLength = offset + array.length
      parts.push(encoded, Buffer.alloc(-encoded.length & 3))
      size += (encoded.length + 3) & ~3
      return d.accessors.push({ bufferView, type, componentType, count }) - 1
    }
    const data = Buffer.from(array.buffer, array.byteOffset, array.byteLength)
    const bufferView = d.bufferViews.push({ buffer: 0, byteLength: data.length, byteOffset: size }) - 1
    parts.push(data, Buffer.alloc(-data.length & 3))
    size += (data.length + 3) & ~3
    return d.accessors.push({ bufferView, type, componentType, count: array.length / dimension }) - 1
  }
  function pack() {
    d.buffers[0].byteLength = size
    const json = Buffer.from(JSON.stringify(d)),
      n = (json.length + 3) & ~3
    const h = Buffer.alloc(28 + n, 32)
    h.writeUInt32LE(0x46546c67)
    h.writeUInt32LE(2, 4)
    h.writeUInt32LE(h.length + size, 8)
    h.writeUInt32LE(n, 12)
    h.write('JSON', 16)
    json.copy(h, 20)
    h.writeUInt32LE(size, 20 + n)
    h.writeUInt32LE(0x004e4942, 24 + n)
    return Buffer.concat([h, ...parts])
  }
  function array(index) {
    const a = d.accessors[index],
      view = d.bufferViews[a.bufferView]
    const ArrayType = { 5121: Uint8Array, 5123: Uint16Array, 5126: Float32Array }[a.componentType]
    assert(
      ArrayType && !a.sparse && !view.byteStride && !view.buffer && !view.extensions,
      'AVATAR-E202 unsupported accessor',
    )
    const count = a.count * { VEC4: 4, MAT4: 16 }[a.type]
    assert(count > 0 && count * ArrayType.BYTES_PER_ELEMENT + (a.byteOffset ?? 0) <= view.byteLength)
    return new ArrayType(
      Uint8Array.from(parts[0]).buffer,
      (view.byteOffset ?? 0) + (a.byteOffset ?? 0),
      count,
    ).slice()
  }
  return { d, add, pack, array }
}
export function savePilot(original, mesh, encoder) {
  const { d, add, pack } = documentOf(original)
  assert(d.nodes.length === 1 && d.meshes.length === 1 && d.meshes[0].primitives.length === 1)
  const bones = mesh.skeleton.bones
  for (const b of bones)
    d.nodes.push({
      name: b.name,
      translation: b.position.toArray(),
      ...(b.children.length ? { children: b.children.map((c) => bones.indexOf(c) + 1) } : {}),
    })
  d.scenes[0].nodes.push(1)
  const ibm = mesh.skeleton.boneInverses.flatMap((m) => m.clone().multiply(mesh.bindMatrix).toArray())
  d.skins = [
    {
      joints: bones.map((_, i) => i + 1),
      skeleton: 1,
      inverseBindMatrices: add(new Float32Array(ibm), 'MAT4', 5126, 16),
    },
  ]
  d.nodes[0] = { mesh: 0, skin: 0, name: mesh.name }
  const attrs = d.meshes[0].primitives[0].attributes
  attrs.JOINTS_0 = add(Uint8Array.from(mesh.geometry.attributes.skinIndex.array), 'VEC4', 5121, 4, encoder)
  const weights = mesh.geometry.attributes.skinWeight.array,
    bytes = new Uint8Array(weights.length)
  for (let i = 0; i < weights.length; i += 4) {
    let remaining = 255
    for (let k = 1; k < 4; k++) {
      bytes[i + k] = Math.round(weights[i + k] * 255)
      remaining -= bytes[i + k]
    }
    bytes[i] = remaining
  }
  attrs.WEIGHTS_0 = add(bytes, 'VEC4', 5121, 4, encoder)
  d.accessors[attrs.WEIGHTS_0].normalized = true
  return pack()
}
