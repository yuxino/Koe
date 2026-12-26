const {test} = require('node:test');
const assert = require('node:assert/strict');
const {execFileSync} = require('node:child_process');
const {createHash} = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

test('the toolbar, popup and preview pages use the same Koe artwork at the right sizes', () => {
  const read = name => fs.readFileSync(path.join(__dirname, '..', name));
  const manifest = require('../extension/manifest.json');
  for (const size of [16, 32, 48, 128]) {
    const name = manifest.icons[size];
    const png = read('extension/' + name);
    assert.equal(png.toString('hex', 0, 8), '89504e470d0a1a0a');
    assert.equal(png.readUInt32BE(16), size);
    assert.equal(png.readUInt32BE(20), size);
    if (size <= 32) assert.equal(manifest.action.default_icon[size], name);
  }
  assert.match(read('extension/popup.html').toString(), /src="icons\/icon-128\.png"/);
  assert.deepEqual(read('site/assets/koe-favicon.png'), read('extension/icons/icon-32.png'));
  assert.deepEqual(read('site/assets/koe-icon.png'), read('extension/icons/icon-128.png'));
  for (const site of ['site/index.html', 'site/zh/index.html']) {
    assert.match(read(site).toString(), /assets\/koe-favicon\.png/);
    assert.match(read(site).toString(), /assets\/koe-icon\.png/);
  }
});

function fixture(t) {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'koe-beta-test-'));
  t.after(() => fs.rmSync(cwd, {recursive: true, force: true}));
  for (const name of ['extension', 'package.json', 'scripts/package-preview.cjs']) {
    fs.cpSync(path.resolve(__dirname, '..', name), path.join(cwd, name), {recursive: true});
  }
  const build = () => execFileSync(process.execPath, ['scripts/package-preview.cjs'], {cwd, stdio: 'pipe'});
  return {cwd, build};
}

test('beta ZIP contains the exact extension and is reproducible across checkouts', t => {
  const {cwd, build} = fixture(t);
  const extension = path.join(cwd, 'extension');
  const manifest = require('../extension/manifest.json');
  assert.equal(manifest.action.default_title, 'Koe Beta');
  const name = 'Koe-Beta-' + manifest.version + '.zip';
  const archive = path.join(cwd, 'dist', name);
  const files = fs.readdirSync(extension, {recursive: true, withFileTypes: true})
    .filter(entry => entry.isFile() && !entry.name.startsWith('.'))
    .map(entry => path.relative(extension, path.join(entry.parentPath, entry.name))).sort();
  fs.writeFileSync(path.join(extension, 'qa-worker.js'), 'throw Error("QA only")');
  build();
  const bytes = fs.readFileSync(archive);
  const digest = createHash('sha256').update(bytes).digest('hex');
  assert.equal(fs.readFileSync(archive + '.sha256', 'utf8'), digest + '  ' + name + '\n');
  const entries = execFileSync('unzip', ['-Z1', archive], {encoding: 'utf8'}).trim().split('\n');
  assert.deepEqual(entries.sort(), files);
  for (const entry of entries) {
    assert.deepEqual(execFileSync('unzip', ['-p', archive, entry]), fs.readFileSync(path.join(extension, entry)));
  }
  const popup = path.join(extension, 'popup.js');
  fs.utimesSync(popup, 1234567890, 1234567890);
  fs.chmodSync(popup, 0o755);
  build();
  assert.deepEqual(fs.readFileSync(archive), bytes);
});

test('beta packaging rejects QA host grants and missing required files', t => {
  const {cwd, build} = fixture(t);
  const manifestPath = path.join(cwd, 'extension', 'manifest.json');
  const manifest = fs.readFileSync(manifestPath, 'utf8');
  fs.writeFileSync(manifestPath, JSON.stringify({...JSON.parse(manifest), host_permissions: ['http://127.0.0.1/*']}));
  assert.throws(build, /host_permissions/);
  fs.writeFileSync(manifestPath, JSON.stringify({...JSON.parse(manifest), optional_host_permissions: ['https://*/*']}));
  assert.throws(build, /Unexpected optional host/);
  fs.writeFileSync(manifestPath, JSON.stringify({...JSON.parse(manifest), content_security_policy: {extension_pages:"script-src 'self'"}}));
  assert.throws(build, /connect-src/);
  fs.writeFileSync(manifestPath, manifest);
  fs.unlinkSync(path.join(cwd, 'extension', 'popup.js'));
  assert.throws(build, /popup\.js/);
  assert.deepEqual(fs.readdirSync(path.join(cwd, 'dist')), []);
});
