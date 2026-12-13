// Verify the installed iOS launch resources agree across both app entry points.
const assert = require('node:assert/strict');
const { readFile } = require('node:fs/promises');
const path = require('node:path');
const { chromium } = require('playwright');

const root = path.resolve(__dirname, '..');
const sizes = [
  [375, 667, 2], [375, 812, 3], [390, 844, 3], [393, 852, 3],
  [402, 874, 3], [414, 896, 2], [414, 896, 3], [428, 926, 3],
  [430, 932, 3], [440, 956, 3],
];

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_EXECUTABLE || undefined,
    args: ['--no-sandbox'],
  });
  try {
    const page = await browser.newPage();
    const results = [];
    for (const entry of ['index.html', 'mobile.html']) {
      const markup = await readFile(path.join(root, entry), 'utf8');
      const links = await page.evaluate(html =>
        [...new DOMParser().parseFromString(html, 'text/html').querySelectorAll('head link[rel="apple-touch-startup-image"]')]
          .map(link => ({ href: link.getAttribute('href'), media: link.media })),
      markup);
      assert.equal(links.length, sizes.length, entry);
      for (const [width, height, dpr] of sizes) {
        const asset = `assets/startup/iphone-${width}x${height}-${dpr}x.png`;
        const candidates = links.filter(link => link.href?.split('?')[0] === asset);
        assert.equal(candidates.length, 1, `${entry}: ${asset} must appear once`);
        assert.match(candidates[0].href.slice(asset.length), /^\?v=[\w.-]+$/, 'version launch art to avoid stale iOS caches');
        assert.equal(candidates[0].media,
          `(device-width: ${width}px) and (device-height: ${height}px) and (-webkit-device-pixel-ratio: ${dpr}) and (orientation: portrait)`);
      }
      results.push(links.sort((a, b) => a.href.localeCompare(b.href)));
    }
    assert.deepEqual(results[0], results[1], 'both entry points select exactly the same launch images and versions');

    for (const [width, height, dpr] of sizes) {
      const asset = `assets/startup/iphone-${width}x${height}-${dpr}x.png`;
      const png = await readFile(path.join(root, asset));
      assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', asset);
      const dimensions = await page.evaluate(async data => {
        const image = new Image();
        image.src = 'data:image/png;base64,' + data;
        await image.decode();
        return [image.naturalWidth, image.naturalHeight];
      }, png.toString('base64'));
      assert.deepEqual(dimensions, [width * dpr, height * dpr], asset);
    }
    console.log('Both entry points agree; all ten portrait iOS launch images decode at their declared sizes.');
  } finally {
    await browser.close();
  }
})().catch(err => { console.error(err); process.exitCode = 1; });
