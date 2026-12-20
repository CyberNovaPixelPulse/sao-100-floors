// ai_assisted: true, human_reviewed: false
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { catalog, decode } from './headless.mjs'
import { sha } from './binary.mjs'
import { inspectSkin, reduce } from './reduce.mjs'
import { reference } from './reference.mjs'
export function getAsset(family) {
  if (family === 'gauge110') return { bytes: reference(), credit: 'AVATAR calibration', license: 'test-only' }
  const a = catalog.assets.find((a) => a.path.endsWith('/' + family + '.glb') && !a.low)
  assert(a?.license === 'CC BY-SA 4.0', 'AVATAR-E401 未確認可修改及分享，請先查原始授權')
  const bytes = readFileSync(a.path)
  assert.equal(sha(bytes), a.sha256, 'AVATAR-E402 來源變更')
  return { bytes, credit: a.contributor, license: a.license, path: a.path, revision: a.revision }
}
const valid = (s) => typeof s === 'string' && /^[a-zA-Z0-9_-]+$/.test(s)
const hash = (v) => sha(Buffer.from(JSON.stringify(v)))
function entries(dir) {
  return !existsSync(dir)
    ? []
    : readdirSync(dir)
        .filter((n) => /^[0-9a-f]{64}\.json$/.test(n))
        .map((n) => {
          const record = JSON.parse(readFileSync(join(dir, n)))
          assert.equal(record.id + '.json', n, 'AVATAR-E404 登記檔名與 ID 不一致')
          return record
        })
}
// A local receipt catches accidental metadata drift; it does not establish authorship.
function verifyRecord(record, origin, digest) {
  const { family, cap, source, retained, version, receipt, ...rest } = record
  assert.equal(source, digest, 'AVATAR-E404 來源已變更')
  assert.equal(version, 'p3-rc1', 'AVATAR-E404 轉換版本已過期')
  assert.equal(hash({ family, cap, source, retained, version }), record.id, 'AVATAR-E404 衍生識別不符')
  for (const [key, value] of Object.entries(origin))
    assert.equal(record[key], value, 'AVATAR-E401 來源或權利紀錄不一致 ' + key)
  assert(/^[a-f0-9]{64}$/.test(record.output), 'AVATAR-E405 輸出指紋不合法')
  if (record.state === 'isolated-accepted')
    assert.equal(
      receipt,
      hash({ family, cap, source, retained, version, ...rest }),
      'AVATAR-E404 驗收紀錄失效，請重新核對',
    )
}
function safeRecord(dir, record, request) {
  return (
    record.state === 'isolated-accepted' &&
    record.family === request.family &&
    record.source === request.source &&
    record.version === request.version &&
    record.after <= request.cap &&
    request.retained.every((n) => record.retained.includes(n)) &&
    /^[a-f0-9]{64}$/.test(record.output) &&
    sha(readFileSync(join(dir, record.output + '.glb'))) === record.output
  )
}
export async function prepare(dir, family, cap, owner, retained = []) {
  assert(
    valid(owner) && valid(family) && Number.isInteger(cap) && cap > 0,
    'AVATAR-E403 family / cap / owner',
  )
  const { bytes, ...origin } = getAsset(family)
  const request = {
    family,
    cap,
    source: sha(bytes),
    retained: [...new Set(retained)].sort(),
    version: 'p3-rc1',
  }
  const id = hash(request)
  const matches = entries(dir)
  for (const record of matches) {
    if (
      record.id === id ||
      (record.family === family && record.state === 'isolated-accepted' && record.after <= cap)
    )
      verifyRecord(record, origin, request.source)
  }
  const reuse = matches.find((x) => safeRecord(dir, x, request))
  if (reuse) return { id: reuse.id, output: reuse.output, conversions: 0, state: 'reused' }
  const old = matches.find((x) => x.id === id)
  if (old) {
    assert(old.state === 'candidate', 'AVATAR-E404 已撤回或失效，請查明原因並改版')
    assert.equal(sha(readFileSync(join(dir, old.output + '.glb'))), old.output, 'AVATAR-E405 檔案已變')
    return { id, output: old.output, conversions: 0, state: 'pending-review' }
  }
  const { out, report } = reduce(bytes, cap, request.retained)
  const used = inspectSkin((await decode(out)).scene)
  assert(out.length <= 3145728 && used <= cap)
  const record = { ...request, ...origin, ...report, used, id, owner, state: 'candidate' }
  mkdirSync(dir, { recursive: true })
  const file = join(dir, record.output + '.glb')
  if (!existsSync(file)) writeFileSync(file, out, { flag: 'wx' })
  assert.equal(sha(readFileSync(file)), record.output)
  writeFileSync(join(dir, id + '.json'), JSON.stringify(record, null, 2), { flag: 'wx' })
  writeFileSync(
    join(dir, id + '.md'),
    [
      '# AVATAR 衍生版候選 ' + family,
      '',
      '僅供本機驗證，尚未提交。',
      '來源 ' + (origin.path ?? '隔離測試件') + ' @ ' + request.source,
      '原始紀錄 ' + origin.credit + ' / ' + origin.license,
      '負責人 ' + owner,
      '合併附加骨、轉移權重及重建關節索引。',
      report.before + ' → ' + report.after + ' 關節，移除 ' + report.losses.join('、'),
      '提交前逐項確認來源及署名、權利、表情、接地、動畫及裝置成本。未確認不得公開。',
    ].join('\n'),
    { flag: 'wx' },
  )
  return {
    id,
    output: record.output,
    conversions: 1,
    state: 'candidate',
    after: report.after,
    losses: report.losses,
  }
}
// No publication or approval of upstream assets. Test isolated lifecycle only.
export async function transition(dir, id, state) {
  assert(/^[0-9a-f]{64}$/.test(id))
  const path = join(dir, id + '.json'),
    r = JSON.parse(readFileSync(path))
  assert.equal(r.id, id)
  if (state === 'isolated-accepted') {
    assert.equal(r.state, 'candidate')
    const { bytes, ...origin } = getAsset(r.family)
    verifyRecord(r, origin, sha(bytes))
    const canonical = reduce(bytes, r.cap, r.retained).report
    assert.equal(
      id,
      hash({ family: r.family, cap: r.cap, source: sha(bytes), retained: r.retained, version: 'p3-rc1' }),
    )
    assert.equal(canonical.output, r.output)
    assert.equal(sha(readFileSync(join(dir, r.output + '.glb'))), canonical.output)
    for (const [key, value] of Object.entries(canonical)) assert.deepEqual(r[key], value)
    assert(valid(r.owner))
    assert.equal(r.used, inspectSkin((await decode(readFileSync(join(dir, r.output + '.glb')))).scene))
  } else assert.equal(state, 'withdrawn')
  r.state = state
  delete r.receipt
  if (state === 'isolated-accepted') {
    const { family, cap, source, retained, version, ...rest } = r
    r.receipt = hash({ family, cap, source, retained, version, ...rest })
  }
  writeFileSync(path, JSON.stringify(r, null, 2))
  return { id, state, public: false }
}

// A conversion creates a candidate only. Evidence from the original cannot approve a derivative.
export async function resolveScene(dir, request, owner, evidence) {
  const { recommend } = await import('../../docs/shared/avatar/profile.mjs')
  const selected = recommend(catalog, evidence, request)
  if (selected.preview) return { ...selected, conversions: 0, state: 'original-preview' }
  const base = selected.ranked.find((r) => r.id === request.family)
  if (
    !request.hard ||
    !base ||
    base.block.length !== 1 ||
    !base.block[0].startsWith('超過 ') ||
    !['hero_asuna', 'hero_yuuki'].includes(request.family)
  )
    return { ...selected, conversions: 0, state: 'blocked' }
  const variant = await prepare(dir, request.family, request.cap, owner, request.keep ?? [])
  const bytes = readFileSync(join(dir, variant.output + '.glb'))
  const { scene } = await decode(bytes)
  const { rest, adapt } = await import('../../docs/shared/avatar/adapt.mjs')
  const { T } = await import('./headless.mjs')
  const source = await decode(catalog.library.path)
  const a = rest(source.scene),
    b = rest(scene)
  const samples = {}
  let skin
  scene.traverse((o) => {
    if (o.isSkinnedMesh) skin = o
  })
  assert(skin.skeleton.bones.length <= request.cap)
  if (request.face) for (const expr of ['Blink', 'Smile']) assert(skin.morphTargetDictionary?.[expr] != null)
  for (const name of request.motions) {
    const { clip } = adapt(
      a,
      b,
      source.animations.find((c) => c.name === name),
    )
    const mixer = new T.AnimationMixer(scene)
    mixer.clipAction(clip).play()
    const count = Math.ceil(clip.duration * 60)
    for (let i = 0; i < count; i++) {
      mixer.setTime((i * clip.duration) / count)
      scene.updateMatrixWorld(true)
      skin.skeleton.update()
      assert(skin.skeleton.boneMatrices.every(Number.isFinite))
    }
    mixer.stopAllAction()
    samples[name] = count
  }
  return {
    ...selected,
    ...variant,
    samples,
    used: inspectSkin(scene),
    review: '隔離庫技術樣件，人工視覺、真機成本及公開投稿尚未核准',
  }
}
