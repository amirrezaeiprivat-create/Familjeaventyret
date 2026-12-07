const assert = require('node:assert/strict');
const { chromium, devices } = require('playwright');
const { spawn } = require('node:child_process');
const path = require('node:path');
const origin = 'http://127.0.0.1:8809';

(async () => {
  const server = spawn('python3', ['-m', 'http.server', '8809', '--bind', '127.0.0.1'], {
    cwd: path.join(__dirname, '..'), stdio: 'ignore'
  });
  let browser;
  try {
    let ready;
    for (let i = 0; i < 60 && !ready; i++) {
      ready = await fetch(origin).then(r => r.ok, () => false);
      if (!ready) await new Promise(resolve => setTimeout(resolve, 50));
    }
    assert.ok(ready);
    browser = await chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE || undefined, args: ['--no-sandbox'] });
    const check = async (device, phone, rotates, legacy = false) => {
      const page = await browser.newPage(device);
      await page.route('**/*', route => route.request().url().startsWith(origin + '/') ? route.continue() : route.abort());
      if (legacy) await page.addInitScript(() => {
        window.testPhoneAngle = 0;
        Object.defineProperty(window, 'orientation', { configurable: true, get: () => window.testPhoneAngle });
      });
      const cdp = await page.context().newCDPSession(page);
      const screen = device.screen || device.viewport;
      const resize = async (width, height, type = 'portraitPrimary', angle = 0) => {
        await cdp.send('Emulation.setDeviceMetricsOverride', {
          width, height, screenWidth: screen.width, screenHeight: screen.height, deviceScaleFactor: 1,
          mobile: Boolean(device.isMobile), screenOrientation: { type, angle: (angle + 360) % 360 }
        });
        if (legacy) await page.evaluate(a => {
          window.testPhoneAngle = a;
          window.dispatchEvent(new Event('orientationchange'));
        }, angle);
      };
      if (!legacy) await resize(device.viewport.width, device.viewport.height,
        phone ? 'portraitPrimary' : 'landscapePrimary', phone ? 0 : 90);
      await page.goto(origin);
      const note = page.getByRole('heading', { name: 'Vänd mobilen' });
      await note.waitFor({ state: 'hidden', timeout: 5000 });
      const manifestUrl = await page.locator('link[rel="manifest"]').getAttribute('href');
      const manifest = await (await page.request.get(new URL(manifestUrl, origin).href)).json();
      assert.equal(manifest.display, 'standalone');
      assert.equal(manifest.orientation, 'portrait-primary');
      for (const icon of manifest.icons) {
        const response = await page.request.get(new URL(icon.src, origin).href);
        assert.equal(response.status(), 200);
        const png = await response.body();
        assert.equal(icon.sizes, `${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`);
      }
      if (rotates) {
        await resize(390, 350); // A keyboard-sized viewport isn't physical rotation.
        await note.waitFor({ state: 'hidden', timeout: 5000 });
        const draft = await page.evaluate(() => {
          const field = document.createElement('input');
          field.id = 'orientation-test-draft';
          field.value = 'Påbörjat utkast';
          document.querySelector('.app-shell').append(field);
          return field.value;
        });
        for (const [type, angle] of [['landscapePrimary', 90], ['landscapeSecondary', 270]]) {
          await resize(844, 390, type, legacy && angle === 270 ? -90 : angle);
          await note.waitFor({ state: 'visible', timeout: 5000 });
          assert.equal(await page.locator('.app-shell').isVisible(), false);
          await resize(390, 844);
          await note.waitFor({ state: 'hidden', timeout: 5000 });
          assert.equal(await page.locator('#orientation-test-draft').inputValue(), draft);
        }
      }
      await page.close();
    };
    await check(devices['iPhone 13'], true, true, true);
    await check(devices['Pixel 7'], true, true);
    await check({viewport: {width: 1280, height: 800}}, false, false);
    await check({...devices['iPad Pro 11'], viewport: {width: 1194, height: 834}}, false, false);
    console.log('Passed: manifest, both phone rotation directions, keyboard, preserved draft, desktop and tablet.');
  } finally { await browser?.close(); server.kill(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
