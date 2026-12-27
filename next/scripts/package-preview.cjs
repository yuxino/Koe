const assert = require('node:assert/strict');
const {execFileSync} = require('node:child_process');
const {createHash} = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const source = path.join(root, 'extension');
const dist = path.join(root, 'dist');
const manifest = require('../extension/manifest.json');
assert.equal(manifest.manifest_version, 3);
assert.equal(manifest.name, 'Koe Beta');
assert.match(manifest.version, /^\d+\.\d+\.\d+$/);
assert.equal(manifest.version, require('../package.json').version);
assert.deepEqual(manifest.permissions, ['activeTab', 'scripting']);
assert.deepEqual(manifest.optional_host_permissions, ['https://api.cognitive.microsofttranslator.com/*'], 'Unexpected optional host');
assert.equal(manifest.content_security_policy.extension_pages,
  "script-src 'self'; object-src 'none'; connect-src https://api.cognitive.microsofttranslator.com; base-uri 'none'; form-action 'none'");
for (const field of ['host_permissions', 'optional_permissions',
  'content_scripts', 'background', 'key', 'update_url']) {
  assert.ok(!(field in manifest), 'Unexpected beta manifest field: ' + field);
}

const files = [
  'manifest.json', 'core.js', 'content.js', 'reader.js', 'page-dom.js','source-pool.js', 'page-session.js', 'lookup.js', 'page.js',
  'popup.html', 'popup.css', 'popup.js', 'azure.js', 'azure-popup.js',
  'icons/icon-16.png', 'icons/icon-32.png', 'icons/icon-48.png', 'icons/icon-128.png'
];
const review = process.argv.includes('--caption-review');
const filename = review ? 'Koe-CC-Review.zip' : 'Koe-Beta-' + manifest.version + '.zip';
fs.mkdirSync(dist, {recursive: true});
const stage = fs.mkdtempSync(path.join(dist, '.build-'));
try {
  // Normalize ZIP metadata in a fresh directory. Leave the checkout untouched.
  fs.mkdirSync(path.join(stage, 'icons'));
  for (const name of files) {
    const input = path.join(source, name);
    const output = path.join(stage, name);
    const stat = fs.lstatSync(input);
    assert.ok(stat.isFile() && stat.size > 0, 'Invalid extension file: ' + name);
    if (review && name==='manifest.json') {
      const label='Koe · Caption Review';
      fs.writeFileSync(output, JSON.stringify({...manifest, name:label, version_name:'Unreleased · bacfb92',
        action:{...manifest.action, default_title:label}},null,2)+'\n');
    } else fs.copyFileSync(input, output);
    fs.chmodSync(output, 0o644);
    fs.utimesSync(output, 946684800, 946684800); // 2000-01-01 UTC
  }
  execFileSync('zip', ['-q', '-X', '-MM', filename, ...files], {
    cwd: stage, env: {...process.env, TZ: 'UTC', ZIP: '', ZIPOPT: ''}
  });
  const archive = path.join(stage, filename);
  const digest = createHash('sha256').update(fs.readFileSync(archive)).digest('hex');
  const dest = path.join(dist, filename);
  fs.writeFileSync(archive + '.sha256', digest + '  ' + filename + '\n');
  fs.renameSync(archive, dest);
  fs.renameSync(archive + '.sha256', dest + '.sha256');
  console.log(dest + '\nSHA256 ' + digest);
} finally {
  fs.rmSync(stage, {recursive: true, force: true});
}
