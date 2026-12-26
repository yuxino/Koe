const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

// Run the release script without a real fetch, a browser or any credentials.
const file = path.join(__dirname, "../extension/azure.js");
const source = fs.readFileSync(file, "utf8");
function load(overrides = {}) {
  const context = {AbortSignal, ...overrides};
  vm.runInNewContext(source, context);
  return context.KoeAzure;
}
const {translate, languages} = load();
const key = "A".repeat(32);
const input = Object.freeze({key, text:"  Demo & <b>only</b>\n🌿  ", from:"en", to:"zh"});
const ok = (text = "示例") => ({status:200, json:async () => [{translations:[{text}]}]});

async function rejects(promise, code) {
  await assert.rejects(promise, error => {
    assert.equal(error.name,"Error");
    assert.equal(error.message,"");
    assert.equal(error.cause,undefined);
    assert.equal(JSON.stringify(error), JSON.stringify({code}));
    return true;
  });
}

test("the frozen language map covers Koe's 39 choices and has distinct names in both UIs", () => {
  const api = load();
  assert.deepEqual(Object.keys(api).sort(), ["languages","translate"]);
  assert.ok(Object.isFrozen(api) && Object.isFrozen(api.languages));
  const required = "en zh zh-Hant ja ko fr de es it pt nl ru uk pl tr ar hi id th vi bg bn cs da el fi he hr hu kn lt mr no ro sk sl sv ta te".split(" ");
  for (const code of required) {
    const expected = code === "zh" ? "zh-Hans" : code === "no" ? "nb" : code;
    assert.equal(languages[code], expected);
  }
  const codes = Object.keys(languages);
  assert.equal(codes.length, 129);
  assert.equal(new Set(Object.values(languages)).size, codes.length);
  assert.deepEqual(Intl.getCanonicalLocales(codes), codes);
  for (const locale of ["en","zh-CN"]) {
    const display = new Intl.DisplayNames(locale, {type:"language",fallback:"none"});
    const names = codes.map(code => display.of(code));
    assert.ok(names.every(Boolean));
    assert.equal(new Set(names).size, codes.length);
  }
});

test("one global POST contains exactly the selection and no metadata or ambient credentials", async () => {
  let calls = 0;
  const api = load({fetch:async (url, init) => {
    calls++;
    assert.equal(url, "https://api.cognitive.microsofttranslator.com/translate?api-version=3.0&from=en&to=zh-Hans&textType=plain");
    assert.equal(init.method, "POST");
    assert.equal(init.credentials, "omit");
    assert.equal(init.redirect, "error");
    assert.equal(init.referrerPolicy, "no-referrer");
    assert.equal(init.cache, "no-store");
    assert.ok(init.signal instanceof AbortSignal);
    assert.deepEqual({...init.headers}, {
      "Content-Type":"application/json; charset=utf-8", "Ocp-Apim-Subscription-Key":key
    });
    assert.deepEqual(JSON.parse(init.body), [{Text:input.text}]);
    assert.ok(!init.body.includes(key));
    return ok("  原样返回  ");
  }});
  assert.equal(await api.translate({...input, url:"https://example.invalid/", context:"unrelated"}), "  原样返回  ");
  assert.equal(calls, 1);
});

test("the request is plain text, length is counted by code point and language tags are explicit", async () => {
  const text = "🌿".repeat(2000);
  for (const [from,to,expected] of [
    ["zh-Hant","no","from=zh-Hant&to=nb"], ["pt-PT","zh","from=pt-pt&to=zh-Hans"],
    ["no","ja","from=nb&to=ja"], ["ar","zh-Hant","from=ar&to=zh-Hant"]
  ]) {
    assert.equal(await translate({key:"B".repeat(84),text,from,to},async (url, init) => {
      assert.ok(url.endsWith("&"+expected+"&textType=plain"));
      assert.equal(JSON.parse(init.body)[0].Text, text);
      return ok();
    }), "示例");
  }
});

test("empty, malformed, overlong selections, bad keys and unlisted languages never leave the popup", async () => {
  let calls = 0;
  const request = async () => {calls++;return ok();};
  const bad = (change, code) => rejects(translate({...input, ...change}, request),code);
  for (const value of ["", "  ", null, 7, "x\u0000y", "x\ud800", "\udfff"]) await bad({text:value},"text");
  await bad({text:"selected "+key},"text");
  for (const value of ["a".repeat(2001), "🌿".repeat(2001)]) await bad({text:value},"length");
  for (const value of ["", "short", null, {}, key+"\r\n", key+" ", key+"添", key+"===", "x".repeat(129)]) {
    await bad({key:value},"key");
  }
  for (const value of [null, "", "constructor", "toString", "__proto__", ["es"], "ja&to=fr", "auto", "en"]) {
    await bad({to:value},"language");
  }
  await bad({from:"en?key=invalid"},"language");
  assert.equal(calls,0);
});

test("no automatic retry, error body, reflected key or transport error escapes", async () => {
  let calls = 0, reads = 0;
  const secret = key + input.text;
  const statuses = [[400,"service"],[401,"key"],[403,"forbidden"],[408,"timeout"],
    [413,"length"],[429,"rate"],[503,"service"],[302,"service"]];
  for (const [status,code] of statuses) {
    await rejects(translate(input,async () => {
      calls++;
      return {status,json:async () => {reads++;throw Error(secret);}};
    }), code);
  }
  assert.equal(calls,statuses.length);
  assert.equal(reads,0);
  await rejects(translate(input, async () => {throw Error(secret);}), "network");
  for (const result of [
    null, {...ok(), redirected:true}, ok("  "), ok(secret), ok(null), ok({}),
    {status:200,json:async () => {throw Error(secret);}},
    {status:200,json:async () => ({error:{message:secret}})},
    {status:200,json:async () => [{translations:[{text:"1"},{text:"2"}]}]}
  ]) await rejects(translate(input, async () => result), "response");
});

test("abort before dispatch, while fetching and after a late body keeps the reason private", async () => {
  const controller = new AbortController();
  const options = {...input,signal:controller.signal};
  let calls = 0;
  let fetchSignal;
  const request = async (_, init) => {
    calls++;
    fetchSignal = init.signal;
    controller.abort(Error(key));
    throw init.signal.reason;
  };
  await rejects(translate(options,request), "aborted");
  assert.equal(fetchSignal.aborted,true);
  await rejects(translate(options,request), "aborted");
  assert.equal(calls,1);
  const body = new AbortController();
  await rejects(translate({...input,signal:body.signal}, async () => ({
    status:200, json:async () => {body.abort();return ok().json();}
  })), "aborted");
});

test("the deadline covers response decoding even when the caller supplies a signal", async () => {
  const timer = new AbortController();
  const api = load({AbortSignal:{
    timeout(ms) {assert.equal(ms,20000);return timer.signal;},
    any:signals => AbortSignal.any(signals)
  }});
  const caller = new AbortController();
  let fetchSignal;
  await rejects(api.translate({...input,signal:caller.signal}, async (_, init) => ({
    status:200, json:async () => {
      fetchSignal = init.signal;
      timer.abort();
      throw Error(key);
    }
  })), "timeout");
  assert.equal(fetchSignal.aborted,true);
  assert.equal(caller.signal.aborted,false);
});
