const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const vm = require('node:vm');
const {execFileSync} = require('node:child_process');

function build(t) {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'koe-demo-'));
  t.after(() => fs.rmSync(cwd, {recursive:true, force:true}));
  for (const file of ['scripts/build-demo.cjs', 'extension', 'fixture']) {
    fs.cpSync(path.resolve(__dirname, '..', file), path.join(cwd, file), {recursive:true});
  }
  execFileSync(process.execPath, ['scripts/build-demo.cjs'], {cwd});
  return fs.readFileSync(path.join(cwd, 'dist', 'Koe-Beta-Try.html'), 'utf8');
}

test('the offline demo embeds the exact extension scripts, original media and both tracks', t => {
  const html = build(t);
  const read = (name, encoding) => fs.readFileSync(path.join(__dirname, '..', name), encoding);
  for (const file of ['core.js', 'content.js']) {
    assert.ok(html.includes(read('extension/' + file, 'utf8')), file);
  }
  for (const file of ['fixture.mp4', 'fixture.webp', 'en.vtt', 'zh.vtt']) {
    assert.ok(html.includes(read('fixture/' + file, 'base64')), file);
  }
  const icon = size => 'data:image/png;base64,' + read('extension/icons/icon-' + size + '.png', 'base64');
  assert.ok(html.includes(`<link rel="icon" type="image/png" sizes="32x32" href="${icon(32)}">`), 'embedded favicon');
  assert.ok(html.includes(`<header><img src="${icon(128)}" width="36" height="36"`), 'high-density brand mark');
  assert.equal(html.match(/Content-Security-Policy" content="([^"]+)"/)?.[1],
    "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; media-src blob:; base-uri 'none'; form-action 'none'");
  assert.doesNotMatch(html, /(?:src|href|poster)="(?!data:)|\b(?:fetch|XMLHttpRequest|WebSocket)\s*\(/i);
});

test('opening the file starts neither a session nor a model and leaves mode switches to the user', async t => {
  const scripts = [...build(t).matchAll(/<script>([\s\S]+?)<\/script>/g)].map(m => new vm.Script(m[1]));
  assert.equal(scripts.length, 2);
  const clicks = {};
  const actions = [];
  const video = {
    querySelector: () => ({}),
    requestFullscreen: () => actions.push('video'),
    requestPictureInPicture: () => actions.push('pip')
  };
  const nodes = {
    video, '#player': {requestFullscreen: () => actions.push('player')},
    '#feedback': {}, aside: {}
  };
  const document = {
    documentElement: {}, addEventListener() {},
    querySelectorAll: () => [],
    querySelector: id => nodes[id] || {addEventListener: (_, click) => { clicks[id] = click; }}
  };
  const context = vm.createContext({
    document, navigator: {language:'zh-CN'}, location: {hostname:''},
    URL: {createObjectURL: blob => 'blob:' + blob.type}, Blob, atob,
    MutationObserver: class {observe() {}},
    Translator: {create: () => assert.fail('unexpected language model request')}
  });
  for (const script of scripts) script.runInContext(context);
  assert.equal(document.documentElement.lang, 'zh-CN');
  assert.equal(video.src, 'blob:video/mp4');
  assert.equal(context.KoeNativeSession, undefined);
  assert.deepEqual(actions, []);
  for (const id of ['#player-full', '#video-full', '#pip']) await clicks[id]();
  assert.deepEqual(actions, ['player', 'video', 'pip']);
  delete video.requestPictureInPicture;
  await clicks['#pip']();
  assert.match(nodes['#feedback'].textContent, /画中画/);
  clicks['#open'](); // No tracks exposed by this minimal DOM.
  assert.match(nodes['#feedback'].textContent, /未找到字幕/);
});
