// ai_assisted: true, human_reviewed: false
import * as T from 'three'
import { getSmartGltfLoader } from '../models/rig-loader.js'
import { rest, bindPilot, pilots, adapt, examples, stancePreview } from './adapt.mjs'
import { matrix, keyOf, roles, recommend } from './profile.mjs'
const $ = (id) => document.getElementById(id)
const offline = globalThis.avatarOffline
const path = (p) => (offline ? offline.url(p) : '../../' + p.slice(5))
const loadJSON = async (name) => (await fetch('./' + name + '.json')).json()
const m = offline?.data ?? (await loadJSON('catalog')),
  e = offline?.evidence ?? (await loadJSON('evidence'))
if (offline) $('back').href = offline.lab
const loader = getSmartGltfLoader()
const allowed = m.assets.filter((a) => e.tests[keyOf(a)] && e.assets[keyOf(a)]?.sha === a.sha256)
const hasExtra = !!offline?.extras
if (hasExtra) allowed.push(...offline.extras)
const clips = examples.map((n) => m.clips.find((c) => c.name === n))
const rows = matrix(m, e)
const title = (a) => a.zh.split(/[（(／]/)[0] + (a.low ? ' · 遠距' : '')
function save(name, value) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' }))
  a.download = name + '.json'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 5000)
}
function table(dest, titles, records) {
  const table = document.createElement('table')
  const header = table.createTHead().insertRow()
  for (const t of titles) {
    const th = document.createElement('th')
    th.textContent = t
    header.append(th)
  }
  const body = table.createTBody()
  for (const record of records) {
    const r = body.insertRow()
    for (const val of record) {
      const cell = r.insertCell()
      cell.append(val)
    }
  }
  $(dest).replaceChildren(table)
}
function btn(label, fn) {
  const b = document.createElement('button')
  b.textContent = label
  b.onclick = fn
  return b
}
const assets = m.assets.filter((a) => ['players', 'npcs'].includes(a.type))
$('filter').add(new Option('12 段基準動作', ''))
m.clips.forEach((c) => $('filter').add(new Option(c.zh, c.key)))
function showTable() {
  const list = $('filter').value ? m.clips.filter((c) => c.key === $('filter').value) : clips
  table(
    'table',
    ['角色', ...list.map((c) => c.zh)],
    assets.map((a) => [
      title(a),
      ...list.map((c) => {
        const row = rows.find((r) => r.id === keyOf(a) && r.motion === c.key)
        return row.frames
          ? btn(row.frames + ' 樣本', () => {
              $('detail').textContent = title(a) + ' · ' + c.name + ' · ' + row.mode + ' · ' + row.reason
            })
          : row.reason
      }),
    ]),
  )
}
$('filter').onchange = showTable
$('all').onclick = () => save('avatar-matrix', rows)
for (const [k, r] of Object.entries(roles)) $('role').add(new Option(r.title, k))
function choose() {
  const r = roles[$('role').value]
  const result = recommend(m, e, {
    ...r,
    count: $('people').valueAsNumber,
    cap: $('cap').valueAsNumber,
    hard: $('hard').value === '1',
  })
  $('choice').textContent =
    r.detail +
    '。' +
    (result.preview ? '試看候選 ' + result.preview : '沒有通過所有條件的候選') +
    '。' +
    result.status
  $('json').onclick = () => save('avatar-selection', result)
  table(
    'ranking',
    ['角色', '關節', '總三角面', '評估'],
    result.ranked.map((x) => [
      x.block.length
        ? x.title
        : btn(x.title, () => {
            $('right').value = x.id
            page('compare')
            loadPair(r.motions[0])
          }),
      String(x.joints ?? '—'),
      x.triangles.toLocaleString(),
      [...x.block, ...x.warnings].join(' · ') || '可試看',
    ]),
  )
}
$('role').onchange = () => {
  const r = roles[$('role').value]
  $('people').value = r.count
  $('cap').value = r.cap
  $('hard').value = r.hard ? '1' : '0'
  choose()
}
document.querySelector('form').onsubmit = (ev) => {
  ev.preventDefault()
  choose()
}
$('role').onchange()
showTable()
function page(id) {
  for (const s of document.querySelectorAll('main section')) s.hidden = s.id !== id
  for (const b of document.querySelectorAll('nav button')) b.classList.toggle('on', b.dataset.page === id)
}
for (const b of document.querySelectorAll('nav button')) b.onclick = () => page(b.dataset.page)
const stage = $('stage'),
  scene = new T.Scene(),
  camera = new T.PerspectiveCamera(34, 1, 0.01, 100)
const light = new T.DirectionalLight(0xfff5e9, 2.1)
light.position.set(3, 5, 4)
const grid = new T.GridHelper(20, 80, 0x8aa9c4, 0xb6c7d9)
grid.material.transparent = true
grid.material.opacity = 0.35
scene.add(new T.HemisphereLight(0xfffaff, 0xc6d8ed, 2.1), light, grid)
let renderer,
  zoom = 1,
  angle = 0,
  anchor,
  showBones = false,
  smiling = false,
  slots = [],
  epoch = 0,
  embedded = false
let current = clips.find((c) => c.name === 'Run'),
  playing = !matchMedia('(prefers-reduced-motion: reduce)').matches,
  seconds = 0
const fail = (err) => {
  $('status').hidden = false
  $('status').textContent = '3D 預覽暫停 · ' + err.message
  console.error(err)
}
function resize() {
  if (!renderer || !stage.clientWidth) return
  renderer.setSize(stage.clientWidth, stage.clientHeight, false)
  camera.aspect = stage.clientWidth / stage.clientHeight
  camera.position.set(0, 1.13, Math.max(4.12, 5.5 / camera.aspect) * zoom)
  camera.lookAt(0, 0.89, 0)
  camera.updateProjectionMatrix()
}
try {
  renderer = new T.WebGLRenderer({ alpha: true, antialias: true })
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.7))
  const canvas = renderer.domElement
  stage.append(canvas)
  canvas.onpointerdown = (ev) => {
    anchor = ev.clientX
    canvas.setPointerCapture(ev.pointerId)
  }
  canvas.onpointermove = (ev) => {
    if (anchor !== undefined) {
      angle += (ev.clientX - anchor) * 0.013
      anchor = ev.clientX
    }
  }
  canvas.onlostpointercapture = () => (anchor = undefined)
  canvas.onwheel = (ev) => {
    ev.preventDefault()
    zoom = T.MathUtils.clamp(zoom * Math.exp(ev.deltaY * 0.001), 0.55, 1.65)
    resize()
  }
  new ResizeObserver(resize).observe(stage)
  resize()
} catch (err) {
  fail(err)
}
const lib = renderer ? await loader.loadAsync(path(m.library.path)).catch(fail) : null
const source = lib && rest(lib.scene)
function release(slot) {
  slot.mixer.stopAllAction()
  slot.mixer.uncacheRoot(slot.object)
  scene.remove(slot.holder)
  slot.holder.traverse((n) => {
    n.geometry?.dispose()
    n.skeleton?.dispose()
    for (const mat of [n.material].flat().filter(Boolean)) {
      for (const t of Object.values(mat)) if (t?.isTexture) t.dispose()
      mat.dispose()
    }
  })
}
async function loadSlot(id, side) {
  const a = allowed.find((x) => keyOf(x) === id)
  const raw = await loader.loadAsync(path(a.path)),
    object = raw.scene
  if (id.startsWith('npc_')) bindPilot(object, id)
  object.traverse((o) => {
    if (o.isSkinnedMesh) o.frustumCulled = false
  })
  const target = rest(object)
  const holder = new T.Group()
  holder.add(object)
  holder.position.x = side ? 0.72 : -0.72
  const skeleton = new T.SkeletonHelper(object)
  skeleton.material.depthTest = false
  skeleton.renderOrder = 10
  skeleton.visible = showBones
  holder.add(skeleton)
  const shadow = new T.Mesh(
    new T.CircleGeometry(1, 48),
    new T.MeshBasicMaterial({ color: 0x325675, transparent: true, opacity: 0.15 }),
  )
  shadow.rotation.x = -Math.PI / 2
  shadow.scale.set(0.43, 0.24, 1)
  shadow.position.y = 0.002
  holder.add(shadow)
  return { a, id, raw, object, target, holder, skeleton, mixer: new T.AnimationMixer(object) }
}
function pose() {
  $('smile').disabled = !slots.some((s) => s.a.expressions?.includes('Smile'))
  for (const s of slots) {
    s.skeleton.visible = showBones
    s.object.traverse((o) => {
      const n = o.morphTargetDictionary?.Smile
      if (n != null) o.morphTargetInfluences[n] = smiling ? 1 : 0
    })
  }
}
function action(name) {
  current = clips.find((x) => x.name === name)
  seconds = 0
  for (const b of $('motions').children) b.classList.toggle('on', b.dataset.name === name)
  $('motionTitle').textContent = current.zh + '　' + name
  $('info').textContent =
    (current.loop ? '循環' : '單次') +
    ' · ' +
    current.duration.toFixed(3) +
    ' 秒 · ' +
    (embedded ? '左側內嵌，右側共用庫' : '兩側皆為共用動作庫')
  for (const [i, s] of slots.entries()) {
    s.mixer.stopAllAction()
    const native = embedded && !i
    const motion = native
      ? s.raw.animations.find((c) => c.name === name)
      : lib.animations.find((c) => c.name === name)
    const result = native ? { clip: motion, skipped: [] } : adapt(source, s.target, motion)
    if (s.active) s.mixer.uncacheClip(s.active)
    s.object.position.set(0, 0, 0)
    s.active = result.clip
    s.preview = stancePreview(s.object, s.target, s.active)
    s.skipped = result.skipped
    const ac = s.mixer.clipAction(result.clip)
    ac.setLoop(T.LoopOnce, 1)
    ac.clampWhenFinished = true
    ac.reset().play()
    $(i ? 'b' : 'a').textContent =
      (native ? '內嵌' : s.id.startsWith('npc') ? '即時試綁' : '共用庫') + ' · ' + s.target.size + ' 骨'
  }
  if (slots.some((s) => s.id === 'gauge60')) $('info').textContent += ' · 技術樣件合併 45 個飾邊和 5 個扭轉骨'
  if (slots.some((s) => s.id === 'hero_asuna40'))
    $('info').textContent += ' · 合併 15 個髮束骨，失去獨立髮束控制'
  pose()
  sync()
  diagnostics()
}
function diagnostics() {
  const rows = slots.flatMap((s, i) =>
    embedded && !i ? [] : (e.contacts ?? []).filter((r) => r.id === s.id && r.motion === current.name),
  )
  $('diagnostic').textContent = rows.length
    ? '支撐期估算 · 最大腳端水平偏移 ' +
      Math.max(...rows.map((x) => (locked ? x.previewDriftMm : x.driftMm))) +
      ' mm，垂直差 ' +
      Math.max(...rows.map((x) => (locked ? x.previewGapMm : x.gapMm))) +
      ' mm。' +
      (rows.some((x) => (locked ? x.previewReview : x.review)) ? '待複查。' : '') +
      (embedded ? '只計共用庫。' : '')
    : '尚無此組合的接地量測。'
}
let locked = false
$('lock').onclick = () => {
  locked = !locked
  $('lock').classList.toggle('on', locked)
  sync()
  diagnostics()
}
function sync() {
  $('lock').disabled = !slots.some((s) => s.preview)
  $('play').textContent = playing ? '暫停' : '播放'
  $('time').value = seconds.toFixed(2) + ' / ' + current.duration.toFixed(2) + ' s'
  $('seek').value = (seconds / current.duration) * 1000
  for (const s of slots) {
    s.mixer.setTime(Math.min(seconds, s.active.duration - 1e-6))
    s.object.position.copy(locked && s.preview ? s.preview.offset(seconds) : new T.Vector3())
  }
}
async function loadPair(name = current.name, builtin = false) {
  if (!lib) return
  const ticket = ++epoch
  embedded = builtin
  $('status').hidden = false
  $('status').textContent = '載入模型…'
  const out = await Promise.allSettled([loadSlot($('left').value, 0), loadSlot($('right').value, 1)])
  const good = out.filter((x) => x.status === 'fulfilled').map((x) => x.value)
  if (ticket !== epoch || good.length < 2) {
    good.forEach(release)
    if (ticket === epoch) fail(out.find((x) => x.status === 'rejected').reason)
    return
  }
  slots.forEach(release)
  slots = good
  for (const s of slots) scene.add(s.holder)
  action(name)
  $('status').hidden = true
}
for (const id of ['left', 'right']) {
  for (const a of allowed) $(id).add(new Option(title(a), keyOf(a)))
  $(id).onchange = () => loadPair().catch(fail)
}
$('left').value = 'player-run'
$('right').value = pilots[2]
for (const c of clips) {
  const b = btn(c.zh, () => {
    embedded = false
    action(c.name)
  })
  b.dataset.name = c.name
  const note = document.createElement('small')
  note.textContent = c.duration.toFixed(2) + ' s'
  b.append(note)
  $('motions').append(b)
}
$('play').onclick = () => {
  if (seconds >= current.duration) seconds = 0
  playing = !playing
  sync()
}
function seek(t) {
  playing = false
  seconds = T.MathUtils.clamp(t, 0, current.duration)
  sync()
}
$('seek').oninput = () => seek(($('seek').valueAsNumber / 1000) * current.duration)
$('prev').onclick = () => seek(seconds - 1 / 24)
$('next').onclick = () => seek(seconds + 1 / 24)
function compare(left, right, anim = 'Run', embed = false) {
  $('left').value = left
  $('right').value = right
  loadPair(anim, embed).catch(fail)
}
$('source').onclick = () => compare('player-run', 'player-run', 'Run', true)
$('idle').onclick = () => compare('player-run', 'player-run', 'Idle', true)
if (hasExtra) {
  $('variants').hidden = false
  $('gauge').onclick = () => compare('gauge110', 'gauge60')
  $('hair').onclick = () => compare('hero_asuna', 'hero_asuna40')
}
$('export').onclick = () =>
  save('avatar-comparison', {
    motion: current.key,
    seconds,
    stancePreview: locked,
    library: m.library.sha256,
    models: slots.map((s, i) => ({
      id: s.id,
      referenceSpeed: s.preview?.speed,
      sha: s.a.sha256,
      source: embedded && !i ? 'embedded' : 'library',
      skipped: s.skipped,
      measurements: embedded && !i ? null : e.tests[s.id].find((t) => t.name === current.name),
    })),
  })
$('front').onclick = () => {
  zoom = 1
  angle = 0
  resize()
}
$('side').onclick = () => (angle = Math.PI / 2)
$('bones').onclick = () => {
  showBones = !showBones
  $('bones').classList.toggle('on', showBones)
  pose()
}
$('smile').onclick = () => {
  smiling = !smiling
  $('smile').classList.toggle('on', smiling)
  pose()
}
let last = performance.now()
function tick(t) {
  requestAnimationFrame(tick)
  const dt = (t - last) * 0.001
  last = t
  if ($('compare').hidden || document.hidden || !slots.length) return
  if (playing) {
    seconds += Math.min(dt, 0.15) * parseFloat($('speed').value)
    if (seconds >= current.duration) {
      if (current.loop) seconds %= current.duration
      else {
        playing = false
        seconds = current.duration
      }
    }
    sync()
  }
  for (const s of slots) s.holder.rotation.y = angle
  renderer.render(scene, camera)
}
if (lib) {
  await loadPair().catch(fail)
  requestAnimationFrame(tick)
}
