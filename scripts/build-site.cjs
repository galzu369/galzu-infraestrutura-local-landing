const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const root = path.resolve(__dirname, '..');
const out = path.join(root, 'public');
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out);
for (const name of fs.readdirSync(root)) {
  if (/\.(html|css|js|ico)$/.test(name) || ['assets', 'academy', 'legal', 'robots.txt', 'sitemap.xml'].includes(name)) {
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

if (process.env.VERCEL_TARGET_ENV === 'studio-sandbox' &&
    process.env.VERCEL_GIT_COMMIT_REF === 'studio-verified-preview') {
  const {execFileSync} = require('node:child_process');
  execFileSync(process.execPath, ['--test', 'tests/studio-brief.test.cjs', 'tests/studio-orders.test.cjs'], {cwd: root, stdio:'inherit'});
  if (process.env.VERCEL_GIT_COMMIT_MESSAGE?.startsWith('Verificar a ligação Studio em leitura')) {
    execFileSync(process.execPath, ['scripts/check-studio-readonly.cjs'], {cwd: root, stdio:'inherit'});
  }
  if (process.env.STUDIO_RUN_DATABASE_CHECK === '1') {
    execFileSync(process.execPath, ['scripts/verify-studio-sandbox.cjs'], {cwd: root, stdio:'inherit'});
  } else {
    console.log('Studio visual preview: database check skipped');
  }
}
