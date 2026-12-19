const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const root = path.resolve(__dirname, '..');
const out = path.join(root, 'public');
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out);
for (const name of fs.readdirSync(root)) {
  if (/\.(html|css|js|ico)$/.test(name) || ['assets', 'academy', 'legal', 'robots.txt', 'sitemap.xml', 'cbcaef46350d2bfab2a8300a5555ae20.txt'].includes(name)) {
    fs.cpSync(path.join(root, name), path.join(out, name), { recursive: true });
  }
}
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'source-media/manifest.json')));
for (const item of manifest) {
  const bytes = Buffer.concat(item.parts.map(p => fs.readFileSync(path.join(root, 'source-media', p))));
  const hash = crypto.createHash('sha256').update(bytes).digest('hex');
  if (hash !== item.sha256 || bytes.length !== item.bytes) throw new Error(`Video integrity failed: ${item.output}`);
  const target = path.join(out, item.output);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, bytes);
  console.log(`Verified ${item.output} (${bytes.length} bytes)`);
}
