const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const {setImmediate:flush} = require("node:timers/promises");
const KoeNativeCore = require("../extension/core.js");
const context = vm.createContext({
  KoeNativeCore,
  setTimeout:(...args) => setTimeout(...args),
  clearTimeout:id => clearTimeout(id)
});
vm.runInContext(fs.readFileSync(require.resolve("../extension/source-pool.js"),"utf8"), context);
const {create} = context.KoeSourcePool;

function fixture() {
  const checks = [], starts = [], live = new Set(), destroyed = [], calls = [];
  const model = {
    async availability({sourceLanguage,targetLanguage}) {
      checks.push([sourceLanguage,targetLanguage]);
      return "available";
    },
    async create({sourceLanguage:code}) {
      starts.push(code);
      const engine = {
        async translate(text) { calls.push([code,text]); return code + " translation"; },
        destroy() { assert.ok(live.delete(engine)); destroyed.push(code); }
      };
      live.add(engine);
      return engine;
    }
  };
  const primary = {dispose() { assert.fail("the owner disposes the primary"); }};
  const pool = create({model,primary,from:"en",to:"zh"});
  return {pool,primary,model,checks,starts,live,destroyed,calls};
}

test("primary and extra source aliases share engines and per-language caches", async () => {
  const {pool,primary,checks,starts,calls,destroyed} = fixture();
  assert.equal(await pool.acquire("en-US"),primary);
  assert.equal(await pool.confirm("en"),primary);
  await assert.rejects(pool.acquire("zh-Hans"),{code:"same"});
  await assert.rejects(pool.acquire("unknown"),{code:"invalid"});
  const [a,b] = await Promise.all([pool.acquire("ja-JP"),pool.acquire("ja")]);
  assert.equal(a,b);
  for (let i=0; i<1000; i++) assert.equal(await pool.acquire("ja"),a);
  assert.equal(await a.translate("受付終了"),"ja translation");
  assert.equal(await b.translate("受付終了"),"ja translation");
  const other = await pool.acquire("ko");
  assert.equal(await other.translate("受付終了"),"ko translation");
  assert.deepEqual(checks,[["ja","zh"],["ko","zh"]]);
  assert.deepEqual(starts,["ja","ko"]);
  assert.equal(calls.length,2);
  pool.dispose();
  pool.dispose();
  assert.deepEqual(destroyed,["ja","ko"]);
  await assert.rejects(pool.acquire("en"),{code:"aborted"});
  await assert.rejects(pool.confirm("fr"),{code:"aborted"});
});

test("a third language needs manual approval to replace the least recently used engine", async () => {
  const {pool,live,destroyed,starts,checks} = fixture();
  const ja = await pool.acquire("ja");
  const fr = await pool.acquire("fr");
  for (let i=0;i<100;i++) {
    assert.equal(await pool.acquire("fr"),fr);
    assert.equal(await pool.acquire("ja"),ja);
    await assert.rejects(pool.acquire("de"),{code:"capacity"});
  }
  assert.equal(checks.length,2);
  assert.deepEqual(destroyed,[]);
  await pool.confirm("de");
  assert.equal(live.size,2);
  assert.deepEqual(destroyed,["fr"]);
  await assert.rejects(pool.acquire("fr"),{code:"capacity"});
  assert.equal(checks.length,3);
  await pool.confirm("fr");
  assert.deepEqual(starts,["ja","fr","de","fr"]);
  assert.deepEqual(destroyed,["fr","ja"]);
  pool.dispose();
  assert.equal(live.size,0);
});

test("a click during an automatic check waits for its result, then permits download", async () => {
  const {pool,model,starts} = fixture();
  let checks = 0;
  model.availability = async () => { checks++; return "downloadable"; };
  const automatic = pool.acquire("ja");
  const approved = pool.confirm("ja");
  await assert.rejects(automatic,{code:"confirm"});
  assert.equal(await approved,await pool.acquire("ja"));
  assert.equal(checks,2);
  assert.deepEqual(starts,["ja"]);
  pool.dispose();
});

test("download failures are cached until the reader clicks again", async () => {
  const {pool,model} = fixture();
  const start = model.create;
  let attempts = 0;
  model.availability = async () => "downloadable";
  model.create = async () => {
    attempts++;
    throw Object.assign(Error("private text"),{name:attempts===1 ? "NotAllowedError" : "NetworkError"});
  };
  for (const code of ["activation","download"]) {
    await assert.rejects(pool.confirm("ja"),{code});
    await assert.rejects(pool.acquire("ja"),{code});
  }
  assert.equal(attempts,2);
  model.create = start;
  assert.equal(await pool.confirm("ja"),await pool.acquire("ja"));
  pool.dispose();
});

for (const method of ["availability","create"]) {
  test("automatic " + method + " timeout releases its slot and cannot overwrite a retry", async t => {
    t.mock.timers.enable({apis:["setTimeout"]});
    const {pool,model,starts} = fixture();
    const gate = Promise.withResolvers(), original = model[method];
    let attempts = 0, destroyed = 0, signal;
    model[method] = options => {
      attempts++;
      signal = options.signal;
      return gate.promise;
    };
    const check = pool.acquire("ja");
    await flush();
    t.mock.timers.tick(4000);
    await assert.rejects(check,{code:"timeout"});
    if (method==="create") assert.equal(signal.aborted,true);
    await assert.rejects(pool.acquire("ja"),{code:"timeout"});
    assert.equal(attempts,1);
    model[method] = original;
    await pool.acquire("de");
    const ja = await pool.confirm("ja");
    gate.resolve(method==="availability" ? "available" : {destroy() { destroyed++; }});
    await flush();
    assert.equal(destroyed,method==="create" ? 1 : 0);
    assert.equal(await pool.acquire("ja"),ja);
    assert.deepEqual(starts,["de","ja"]);
    pool.dispose();
  });
}

test("a confirmed download continues beyond the automatic timeout", async t => {
  t.mock.timers.enable({apis:["setTimeout"]});
  const {pool,model} = fixture();
  const gate = Promise.withResolvers(), progress = [], start = model.create;
  let notify;
  model.availability = async () => "downloadable";
  model.create = async options => {
    options.monitor({addEventListener(type,fn) { notify = fn; }});
    await gate.promise;
    return start(options);
  };
  const approved = pool.confirm("ja",n => progress.push(n));
  await flush();
  notify({loaded:.1});
  t.mock.timers.tick(15000);
  notify({loaded:.9});
  gate.resolve();
  assert.equal(await approved,await pool.acquire("ja"));
  assert.deepEqual(progress,[.1,.9]);
  pool.dispose();
});

for (const state of ["downloadable","downloading"]) {
  test(state + " waits for explicit confirmation and forwards progress once", async () => {
    const {pool,model,starts} = fixture();
    let probes = 0;
    model.availability = async () => { probes++; return state; };
    for (let i=0; i<100; i++) await assert.rejects(pool.acquire("ja"),{code:"confirm",state});
    assert.equal(probes,1);
    assert.equal(starts.length,0);
    const start = model.create;
    model.create = options => {
      options.monitor({addEventListener(type,fn) { if (type==="downloadprogress") fn({loaded:.6}); }});
      return start(options);
    };
    const progress = [];
    const [ja,b,c] = await Promise.all([pool.confirm("ja",n => progress.push(n)),pool.confirm("ja"),pool.acquire("ja")]);
    assert.equal(ja,b);
    assert.equal(b,c);
    assert.equal(await pool.acquire("ja"),ja);
    assert.deepEqual(progress,[.6]);
    assert.equal(probes,2);
    assert.deepEqual(starts,["ja"]);
    pool.dispose();
  });
}

test("probe and creation failures stay separate, sanitized and cached until manual retry", async () => {
  const unsupported = create({from:"en",to:"zh",primary:{},model:null});
  await assert.rejects(unsupported.acquire("ja"),{code:"unsupported"});
  unsupported.dispose();
  const {pool,model} = fixture();
  let checks = 0;
  model.availability = async ({sourceLanguage:code}) => {
    checks++;
    if (code==="de") throw Error("private text");
    return code==="it" ? "unavailable" : "available";
  };
  const start = model.create;
  model.create = async () => { throw Error("private text"); };
  for (const [lang,code] of [["de","check"],["it","unavailable"],["fr","start"]]) {
    for (let i=0;i<2;i++) await assert.rejects(pool.acquire(lang), error => {
      assert.equal(error.code,code);
      assert.doesNotMatch(String(error) + JSON.stringify(error),/private/);
      return true;
    });
  }
  assert.equal(checks,3);
  await assert.rejects(pool.confirm("fr"),{code:"start"});
  model.create = start;
  await assert.rejects(pool.acquire("fr"),{code:"start"});
  assert.equal(checks,4);
  const fr = await pool.confirm("fr");
  assert.equal(await pool.acquire("fr"),fr);
  assert.equal(checks,5);
  pool.dispose();
});

test("Stop releases callers while availability is pending and prevents a late create", async () => {
  const {pool,model,starts} = fixture();
  const gate = Promise.withResolvers();
  model.availability = () => gate.promise;
  const requests = [pool.acquire("ja"),pool.confirm("fr"),pool.confirm("de"),pool.acquire("ja")];
  pool.dispose();
  await Promise.all(requests.map(p => assert.rejects(p,{code:"aborted"})));
  gate.resolve("available");
  await flush();
  assert.deepEqual(starts,[]);
});

test("Stop invalidates pending translations even if one native engine fails to close", async () => {
  const {pool,model} = fixture();
  const gate = Promise.withResolvers(), destroyed = [];
  model.create = async ({sourceLanguage:code}) => ({
    translate:() => gate.promise,
    destroy() {
      destroyed.push(code);
      if (code==="ja") throw Error("private text");
    }
  });
  await pool.acquire("ja");
  const fr = await pool.acquire("fr");
  const result = fr.translate("bonjour");
  await flush();
  pool.dispose();
  gate.resolve("late translation");
  assert.equal(await result,"");
  assert.deepEqual(destroyed,["ja","fr"]);
});

test("Stop aborts a download, ignores late progress and destroys a late engine", async () => {
  const {pool,model} = fixture();
  const gate = Promise.withResolvers();
  let signal,notify,destroyed = 0;
  const progress = [];
  model.availability = async () => "downloadable";
  model.create = options => {
    signal = options.signal;
    options.monitor({addEventListener(type,fn){notify=fn;}});
    return gate.promise;
  };
  const job = pool.confirm("ja",n=>progress.push(n));
  await flush();
  notify({loaded:.2});
  pool.dispose();
  assert.equal(signal.aborted,true);
  await assert.rejects(job,{code:"aborted"});
  notify({loaded:.8});
  gate.resolve({destroy(){destroyed++;}});
  await flush();
  assert.deepEqual(progress,[.2]);
  assert.equal(destroyed,1);
});
