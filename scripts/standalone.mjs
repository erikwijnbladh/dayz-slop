import { build } from 'vite'
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { extname } from 'node:path'
import assert from 'node:assert/strict'

// Produce one portable document with no external requests. The regular site
// keeps its lazy chunks, cacheable textures and multiplayer client.
const { output } = await build({
  configFile: false,
  mode: 'standalone',
  build: {
    write: false,
    modulePreload: false,
    assetsInlineLimit: 10000000,
    cssCodeSplit: false,
    rolldownOptions: { output: { codeSplitting: false } },
  },
})
const chunks = output.filter((o) => o.type === 'chunk')
assert.equal(chunks.length, 1)
const code = chunks[0].code
const styles = output.find((o) => o.fileName.endsWith('.css')).source
const page = output.find((o) => o.fileName === 'index.html').source
const mime = {
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.mp3': 'audio/mpeg',
  '.svg': 'image/svg+xml',
}
function encode(path) {
  const type = mime[extname(path)]
  assert.ok(type, 'Unrecognized asset ' + path)
  return 'data:' + type + ';base64,' + readFileSync('public' + path).toString('base64')
}
const embedded = {}
for (const folder of ['terrain', 'sound']) {
  for (const name of readdirSync('public/' + folder).sort()) {
    if (name.startsWith('.')) continue
    const path = '/' + folder + '/' + name
    embedded[path] = encode(path)
  }
}
const css = styles
  .replaceAll('url(/art/greyhaven.png)', () => 'url(' + encode('/art/greyhaven.png') + ')')
  .replaceAll('url(/wear.svg)', 'var(--type-wear)')
assert.doesNotMatch(css, /url\((?!['"]?data:)/)
const sheet = '<style>:root{--type-wear:url(' + encode('/wear.svg') + ')}' + css + '</style>'
// Use functions for replacement so minified code containing a dollar sign is literal.
const html = page
  .replace('href="/mark.svg"', () => 'href="' + encode('/mark.svg') + '"')
  .replace(/<link rel="preload"[^>]+>/, '')
  .replace(/<link rel="stylesheet"[^>]+>/, () => sheet)
  .replace(
    /<script type="module"[^>]+><\/script>/,
    () =>
      '<script type="module">window.greyhavenAssets=' +
      JSON.stringify(embedded) +
      ';\n' +
      code.replace(/<\/script/gi, '<\\/script') +
      '</script>',
  )
  .replace(
    '</body>',
    () =>
      '<template id="third-party-notices">' +
      readFileSync('public/notices.txt', 'utf8').replaceAll('&', '&amp;').replaceAll('<', '&lt;') +
      '</template></body>',
  )
assert.doesNotMatch(html, /<(?:script|link) [^>]*(?:src|href)="\//)
mkdirSync('portable', { recursive: true })
const name = 'portable/Greyhaven.html'
writeFileSync(name, html)
console.log(name + ' ready, ' + (Buffer.byteLength(html) / 1048576).toFixed(2) + ' MiB')
