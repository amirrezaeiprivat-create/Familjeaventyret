// Run with Playwright and optional CHROMIUM_EXECUTABLE. No backend requests.
const assert = require('node:assert/strict');
const { readFile } = require('node:fs/promises');
const path = require('node:path');
const { chromium, devices } = require('playwright');

const root = path.resolve(__dirname, '..');
const { createServer } = require('node:http');
const files = {
  '/': ['index.html', 'text/html'],
  '/mobile.html': ['mobile.html', 'text/html'],
  '/favicon.ico': ['favicon.ico', 'image/x-icon'],
  '/assets/favicon.svg': ['assets/favicon.svg', 'image/svg+xml'],
};

(async () => {
  const ico = await readFile(path.join(root, 'favicon.ico'));
  assert.ok(ico.length >= 6);
  assert.equal(ico.readUInt32LE(0), 0x00010000, 'valid ICO signature');
  const count = ico.readUInt16LE(4);
  assert.equal(count, 3, 'three directory entries');
  assert.ok(ico.length >= 6 + count * 16);
  const sizes = [];
  for (let i = 0; i < count; i++) {
    const entry = 6 + i * 16;
    const size = ico.readUInt32LE(entry + 8);
    const offset = ico.readUInt32LE(entry + 12);
    assert.equal(ico[entry], ico[entry + 1], 'each icon is square');
    assert.ok(size > 0 && offset >= 6 + count * 16 && offset + size <= ico.length);
    sizes.push(ico[entry]);
  }
  assert.deepEqual(sizes.sort((a, b) => a - b), [16, 32, 48]);

  const server = createServer(async (req, res) => {
    const file = files[new URL(req.url, 'http://localhost').pathname];
    if (!file) return res.writeHead(404).end();
    try {
      const body = await readFile(path.join(root, file[0]));
      res.writeHead(200, { 'Content-Type': file[1] }).end(body);
    } catch {
      res.writeHead(500).end();
    }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = 'http://127.0.0.1:' + server.address().port;
  let browser;
  try {
    browser = await chromium.launch({
      executablePath: process.env.CHROMIUM_EXECUTABLE || undefined,
      args: ['--no-sandbox'],
    });
    for (const [pathname, options] of [
      ['/', { viewport: { width: 1280, height: 900 } }],
      ['/mobile.html', devices['iPhone 13']],
    ]) {
      const page = await browser.newPage(options);
      try {
        await page.route('**/*', route =>
          route.request().url().startsWith(origin + '/') ? route.continue() : route.abort());
        await page.goto(origin + pathname, { waitUntil: 'domcontentloaded' });
        const icons = await page.locator('head link[rel~="icon"]').evaluateAll(links =>
          links.map(link => ({ href: link.href, sizes: link.getAttribute('sizes'), type: link.getAttribute('type') }))
        );
        assert.deepEqual(icons, [
          { href: origin + '/favicon.ico', sizes: '16x16 32x32 48x48', type: null },
          { href: origin + '/assets/favicon.svg', sizes: 'any', type: 'image/svg+xml' },
        ]);
        for (const icon of icons) {
          const [assetPath, type] = files[new URL(icon.href).pathname];
          const bytes = await readFile(path.join(root, assetPath));
          const dimensions = await page.evaluate(async src => {
            const img = new Image();
            img.src = src;
            await img.decode();
            return [img.naturalWidth, img.naturalHeight];
          }, 'data:' + type + ';base64,' + bytes.toString('base64'));
          assert.equal(dimensions[0], dimensions[1]);
          assert.ok(icon.type ? dimensions[0] === 64 : sizes.includes(dimensions[0]));
        }
        console.log(pathname + ': SVG and ICO decoded; icon links verified.');
      } finally {
        await page.close();
      }
    }
  } finally {
    try { await browser?.close(); } finally { server.close(); }
  }
})().catch(err => { console.error(err); process.exitCode = 1; });
