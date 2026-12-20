// ai_assisted: true, human_reviewed: false
const { chromium } = require('playwright')
const fs = require('fs'),
  http = require('http'),
  path = require('path'),
  assert = require('node:assert/strict')
const server = http.createServer((req, res) => {
  const p = path.join(process.cwd(), new URL(req.url, 'http://localhost').pathname)
  const f = p.endsWith('/') ? p + 'index.html' : p
  if (!f.startsWith(process.cwd() + '/docs/') || !fs.existsSync(f)) {
    res.writeHead(404)
    res.end()
    return
  }
  res.setHeader(
    'content-type',
    {
      js: 'text/javascript',
      mjs: 'text/javascript',
      html: 'text/html',
      css: 'text/css',
      json: 'application/json',
      jpg: 'image/jpeg',
      webp: 'image/webp',
    }[f.split('.').at(-1)] || 'application/octet-stream',
  )
  fs.createReadStream(f).pipe(res)
})
;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const b = await chromium.launch({
    executablePath: process.env.CHROME_BIN,
    headless: true,
    args: [
      '--mute-audio',
      '--enable-unsafe-swiftshader',
      '--use-angle=swiftshader',
      '--disable-background-networking',
    ],
  })
  try {
    const p = await b.newPage({ viewport: { width: 1400, height: 920 }, reducedMotion: 'reduce' })
    const errors = []
    p.on('pageerror', (e) => {
      console.log('pageerror', e.message)
      errors.push(e.message)
    })
    p.on('console', (m) => {
      if (m.type() === 'error') {
        console.log('error', m.text().slice(0, 220))
        errors.push(m.text())
      }
    })
    p.on('response', (r) => {
      if (r.status() >= 400) console.log('missing', r.url())
    })
    p.setDefaultTimeout(30000)
    const addr = process.env.AVATAR_OFFLINE
      ? require('node:url').pathToFileURL(process.env.AVATAR_OFFLINE).href
      : 'http://127.0.0.1:' + server.address().port + '/docs/shared/avatar/studio.html'
    const shot = async (name) => {
      if (process.env.AVATAR_SCREENSHOTS)
        await p.screenshot({ path: process.env.AVATAR_SCREENSHOTS + '/' + name + '.png' })
    }
    if (process.env.AVATAR_OFFLINE) await p.context().setOffline(true)
    await p.goto(addr)

    const ready = async () => {
      await p.waitForSelector('#status[hidden]', { state: 'attached' })
      await p.waitForTimeout(250)
    }
    await ready()
    await p.locator('#seek').evaluate((el) => {
      el.value = 345
      el.dispatchEvent(new Event('input'))
    })
    await shot('studio')
    await p.locator('#lock').click()
    assert.ok(await p.locator('#lock').evaluate((b) => b.classList.contains('on')))
    await p.locator('#lock').click()
    for (const name of [
      'Jump',
      'LandHard',
      'BlacksmithHammer',
      'TalkPoint',
      'Slash1',
      'ShieldGuard',
      'StopBrake',
      'WalkStart',
      'Sprint',
      'Idle',
      'Run',
    ]) {
      await p.locator('[data-name=' + name + ']').click()
      await p.locator('#next').click()
      assert.ok(Number(await p.locator('#seek').inputValue()) > 0)
    }
    await p.locator('#bones').click()
    await shot('bones')
    await p.locator('#bones').click()
    for (const id of ['hero_asuna', 'npc_town_gate_guard', 'npc_kob_shield_guard', 'hero_kirito']) {
      await p.selectOption('#right', id)
      await ready()
      await p.locator('[data-name=Walk]').click()
      for (let k = 0; k < 5; k++) await p.locator('#next').click()
      await shot(id)
    }
    if (process.env.AVATAR_OFFLINE) {
      for (const k of ['gauge', 'hair']) {
        await p.locator('#' + k).click()
        await ready()
        await p.locator('#seek').evaluate((el) => {
          el.value = 340
          el.dispatchEvent(new Event('input'))
        })
        await shot(k)
      }
    }
    await p.locator('#source').click()
    await ready()
    assert.match(await p.locator('#a').innerText(), /內嵌/)
    await p.setViewportSize({ width: 390, height: 844 })
    await shot('phone')
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    await p.locator('[data-page=select]').click()
    await p.selectOption('#role', 'talk')
    await shot('scene')
    await p.locator('[data-page=matrix]').click()
    assert.equal(await p.locator('#table tbody tr').count(), 29)
    await p.locator('#table button').first().click()
    assert.match(await p.locator('#detail').innerText(), /變形/)
    console.log('OK', errors.length)
    assert.equal(errors.length, 0)
  } finally {
    await b.close()
  }
})()
  .catch((e) => {
    console.error(e)
    process.exitCode = 1
  })
  .finally(() => server.close())
