const {test} = require("node:test");
const assert = require("node:assert/strict");
const {language, readable, split, translateRuns} = require("../extension/reader.js");

test("reading and captions share the same language choices and aliases", () => {
  const core = require("../extension/core.js");
  assert.equal(require("../extension/reader.js").languages,core.languages);
  assert.equal(language,core.language);
});

test("canonicalize language tags without confusing Traditional and Simplified Chinese", () => {
  for (const tag of ["zh-Hant", "zh-HK", "zh-TW"]) assert.equal(language(tag),"zh-Hant");
  assert.equal(language("zh-CN"),"zh");
  assert.equal(language("pt-BR"),"pt");
  for (const tag of ["und","!!","",undefined,null,"constructor"]) assert.equal(language(tag),"");
});
test("skip target-language text, punctuation, URLs and counters but keep short headings", () => {
  assert.equal(readable("受付終了","ja","zh"),true);
  assert.equal(readable("受付終了","ja","zh-Hant"),true);
  assert.equal(readable("今日已结束","en","zh"),false);
  for (const text of ["这一段已经是中文。","今天是 2026 年。","...","42.8","https://example.com/hello","page.js","dir/readme.md"]) {
    assert.equal(readable(text,"en","zh"),false);
  }
  assert.equal(readable("今日の天気","ja","zh"),true);
  assert.equal(readable("序言","zh","zh-Hant"),true);
  assert.equal(readable("Go","en","zh"),true);
  assert.equal(readable("שלום עולם!","en","he"),false);
  assert.equal(readable("مرحبا بالعالم","he","ar"),false);
  assert.equal(readable("עברית","he","ar"),true);
  assert.equal(readable("Read more","he","en"),false);
  assert.equal(readable("Read more","sv","en"),true);
});
test("preserve short names when a model loops or emits only punctuation", async () => {
  for (const answer of ["小可,小可,小可,小可,小可,小可","______________","非常非常非常非常"]) {
    assert.deepEqual(await translateRuns([{text:"Koe"}],"en",async()=>answer),["Koe"]);
  }
  assert.deepEqual(await translateRuns([{text:"Again"}],"en",async()=>"一遍又一遍"),["一遍又一遍"]);
});
test("long paragraphs split at sentence boundaries without losing any text", async () => {
  const text = "First sentence. " + "💡".repeat(50) + " End. " + "Long text. ".repeat(2000);
  const parts = split(text,"en",31);
  assert.equal(parts[0],"First sentence. ");
  assert.equal(parts.join(""),text);
  assert.ok(parts.every(part=>part.length<=31 && part.isWellFormed()));
  const runs = [{text:"a".repeat(5000) + "末尾"}], inputs = [];
  const [out] = await translateRuns(runs,"en",async s=>{ inputs.push(s); return s; });
  assert.equal(out,runs[0].text);
  assert.ok(inputs.every(s=>s.length<=1200));
});
const parts = [{text:"Read "},{text:"the guide"},{text:" with "},{text:"Ctrl+F",literal:true},{text:" today."}];
test("translate a whole linked sentence once without sending inline code", async () => {
  let calls = 0;
  const results = await translateRuns(parts,"en",async text=>{
    calls++;
    assert.equal(text,"Read [1]the guide[2] with [3] today.");
    return "阅读[1]这份指南[2]，使用[3] 搜索。";
  });
  assert.equal(calls,1);
  assert.deepEqual(results,["阅读","这份指南","，使用","Ctrl+F","搜索。"]);
});
test("missing, duplicate, reordered and fabricated markers never move a link or code sample", async () => {
  for (const corrupt of ["坏结果","x[1]y[1]z[3]","x[3]y[2]z[1]","x[1]y[2]z[3][4]","x[1][2]z[3]x"]) {
    const results = await translateRuns(parts,"en",async text=>{
      assert.ok(!text.includes("Ctrl+F"));
      return text.includes("[") ? corrupt : "译"+text;
    });
    assert.deepEqual(results,["译Read","译the guide","译with","Ctrl+F","译today."]);
  }
});
test("literal footnotes survive, translation that returns nothing is retryable", async () => {
  const out = await translateRuns([{text:"See [1] "},{text:"somewhere"}],"en",async t=>t);
  assert.deepEqual(out,["See [1]","somewhere"]);
  await assert.rejects(translateRuns([{text:"retry"}],"en",async()=>""),/empty/);
});

test("term corrections are literal, longest-first, reversible and non-recursive", () => {
  const {glossary} = require("../extension/reader.js");
  const terms = new Map([["字段","野外"],["字段指南","图鉴"],["图鉴","手册"],["[a]+","$&"],["x.y","$1"]]);
  assert.equal(glossary(terms)("字段指南 字段 [a]+ x.y x-y"), "图鉴 野外 $& $1 x-y");
  terms.clear();
  assert.equal(glossary(terms)("字段指南"), "字段指南");
});

test("footnote numbers stay attached without triggering per-link translation", async () => {
  let calls=0;
  const runs = [{text:"See "},{text:"the article"},{literal:true,text:"[1]"},{text:" for details."}];
  const result = await translateRuns(runs,"en",async input=>{
    calls++;
    assert.equal(input,"See [1]the article[2] for details.");
    return "请参阅[1]该文章[2]了解详情。";
  });
  assert.equal(calls,1);
  assert.deepEqual(result,["请参阅","该文章","[1]","了解详情。"]);
});

test("spaced alignment markers keep the original link without a second request", async () => {
  const {translateParagraph} = require("../extension/reader.js");
  const runs = [{text:"Read "},{text:"the guide",anchor:{}},{text:" for details."}];
  const calls = [];
  const result = await translateParagraph(runs,"en",async text => {
    calls.push(text);
    return calls.length === 1 ? "请阅读[ 1 ]指南[\u00a02\u00a0]了解详情。" : "请阅读指南。";
  });
  assert.deepEqual(calls,["Read [1]the guide[2] for details."]);
  assert.equal(result.display,runs);
  assert.deepEqual(result.values,["请阅读","指南","了解详情。"]);
});

test("fall back when a spaced marker leaves a word with only punctuation", async () => {
  const runs = [{text:"Read "},{text:"the guide",anchor:{}},{text:" now."}];
  assert.equal(await translateRuns(runs,"en",async () => "立即阅读[ 1 ]指南[ 2 ]。",true),null);
  const code = [{text:"Run "},{text:"ls",literal:true},{text:" now."}];
  assert.deepEqual(await translateRuns(code,"en",async text =>
    text.includes("[") ? "立即执行[ 1 ]。" : "译"+text),["译Run","ls","译now."]);
});

test("spaces do not excuse duplicate, reordered or noncanonical marker numbers", async () => {
  for (const answer of ["甲[ 1 ]乙[ 1 ]丙","甲[ 2 ]乙[ 1 ]丙","甲[ 01 ]乙[ 2 ]丙"]) {
    const runs = [{text:"Read "},{text:"the guide",anchor:{}},{text:" for details."}];
    assert.equal(await translateRuns(runs,"en",async () => answer,true),null);
  }
});
