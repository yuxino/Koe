// Run the shipped reading scripts against real layout and input events. Only the
// local model and shadow visibility are test doubles. No remote pages or packs.
const {chromium} = require(process.env.PLAYWRIGHT_PATH || "playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const fixture = fs.readFileSync(path.join(__dirname, "fixture/reading.html"), "utf8");
const scripts = ["core","reader","page-dom","source-pool","page-session","lookup","page"];
const options = {from:"en", to:"zh", mode:"dual", scope:"article"};
const line = "[data-koe-line]";
const waitForCount = (page, n) => page.waitForFunction(n => document.querySelectorAll("[data-koe-line]").length === n, n);

async function setup(browser, html = fixture, locale = "en-US", width = 1000) {
  const page = await browser.newPage({locale, viewport:{width,height:1080},colorScheme:width < 400 ? "dark" : "light"});
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.route("**/*", route => route.request().url() === "https://koe.test/"
    ? route.fulfill({contentType:"text/html; charset=utf-8", body:html}) : route.abort());
  await page.goto("https://koe.test/");
  await page.evaluate(() => {
    const attach = Element.prototype.attachShadow;
    Element.prototype.attachShadow = function(init) {
      return attach.call(this,this.matches("[data-koe-reader],[data-koe-lookup]") ? {mode:"open"} : init);
    };
    window.log = [];
    window.created = 0;
    window.destroyed = 0;
    window.pack = "available";
    window.Translator = {
      availability:async () => window.pack,
      create:async () => {
        window.created++;
        return {
          translate:async text => {
            window.log.push(text);
            if (window.hold === text) await new Promise(resolve => { window.finish = resolve; });
            if (window.fail && text.startsWith(window.fail)) throw Error("test");
            return "译 " + text.replace("field guide","字段指南");
          },
          destroy:() => window.destroyed++
        };
      }
    };
  });
  for (const name of scripts) await page.addScriptTag({path:path.join(__dirname,"extension",name + ".js")});
  return {
    page,
    start: config => page.evaluate(value => KoeStartPage(value),{...options,...config}),
    click: name => page.getByRole("button",{name,exact:true}).click(),
    close:async () => { assert.deepEqual(errors,[]); await page.close(); }
  };
}

async function reading(browser) {
  const {page:p,start,click,close} = await setup(browser);
  const initial = await p.locator("article").innerHTML();
  await p.evaluate(() => {
    window.originalLink = document.querySelector("#rich a");
    originalLink.addEventListener("click", e => { e.preventDefault(); window.followed = true; });
  });
  assert.ok((await start()).ok);
  await waitForCount(p,7);
  const inputs = await p.evaluate(() => window.log);
  assert.equal(inputs.length,7);
  assert.ok(inputs.includes("Once you open the window, listen for the first bird."));
  assert.doesNotMatch(inputs.join(" "),/Ctrl|Field notes|My own draft|must stay|中文/);
  assert.match(await p.locator("#rich " + line).innerText(),/字段指南.+Ctrl \+ F/);
  await click("Terms");
  await p.evaluate(() => {
    window.playerKeys = [];
    for (const kind of ["keydown","keypress","keyup"]) {
      document.addEventListener(kind, e => {
        if (["KeyK","Space"].includes(e.code)) window.playerKeys.push(kind);
      });
    }
  });
  await p.keyboard.press("k");
  await p.keyboard.press("Space");
  assert.equal(await p.getByLabel("Translated word").inputValue(), "k ");
  assert.deepEqual(await p.evaluate(() => window.playerKeys), []);
  await p.getByLabel("Translated word").evaluate(input => input.dispatchEvent(
    new KeyboardEvent("keydown",{key:"Escape",isComposing:true,bubbles:true,composed:true})));
  assert.equal(await p.getByLabel("Translated word").evaluate(input => input.matches(":focus")), true);
  await p.getByLabel("Translated word").fill("字段指南");
  await p.keyboard.press("Alt+j");
  assert.equal(await p.locator(line).count(),7);
  await p.getByLabel("Replace with").fill("观鸟图鉴");
  await click("Apply");
  if (process.env.KOE_SCREENSHOTS) await p.screenshot({path:"dist/terms.png"});
  await click("Translation");
  assert.equal(await p.locator("#rich a").innerText(),"观鸟图鉴");
  await p.locator("#rich a").click();
  assert.ok(await p.evaluate(() => window.followed && window.originalLink === document.querySelector("#rich a")));
  assert.equal(await p.locator("#rich code").innerText(),"Ctrl + F");
  await p.keyboard.press("Alt+j");
  assert.equal(await p.locator("article").innerHTML(),initial);
  await p.keyboard.press("Alt+j");
  assert.equal(await p.locator("#rich a").innerText(),"观鸟图鉴");
  await p.locator(".terms button").click();
  assert.equal(await p.locator("#rich a").innerText(),"字段指南");
  await click("Both");
  assert.equal(await p.evaluate(() => window.log.length),7);
  await click("Terms");
  await click("Change the observation");
  await click("Add a note");
  await click("Add a note");
  await waitForCount(p,9);
  assert.match(await p.locator("#live " + line).innerText(),/flown away/);
  assert.equal(await p.evaluate(() => window.log.length),9);
  await p.locator(".logo").click();
  await p.locator(".reopen").click();
  await click("Restore page and stop");
  assert.equal(await p.locator(line).count(),0);
  assert.equal(await p.locator("#live").innerText(),"The bird has flown away.");
  assert.equal(await p.locator("#notes p").count(),2);
  assert.equal(await p.evaluate(() => window.destroyed),1);
  await close();
  console.log("PASS whole sentences, original links and events, code, glossary, undo, shortcuts, mutations, cache and stop");
}

async function rebuilt(browser) {
  // Some page scripts append to an article by serializing its existing DOM.
  // A copied translation is neither new source text nor a site edit.
  const prose = '<p id="intro">A <em>quiet</em> walk.</p><p id="rich">See <a href="#intro">the guide</a>.</p>';
  const addition = '<p id="more">Later that day.</p>';
  for (const mode of ["dual","only"]) {
    const {page:p,start,close} = await setup(browser,
      '<main><article>' + prose + '</article></main><input value="unrelated"><aside><span data-koe-line="site">Keep</span></aside>');
    await start({mode});
    await p.waitForFunction(() => KoePage.state().count === 2);
    await p.evaluate(addition => {
      const input = document.querySelector("input");
      input.focus();
      input.value = "draft";
      input.setSelectionRange(1,3);
      const editor = document.createElement("div");
      editor.contentEditable = "true";
      editor.id = "editor";
      editor.innerHTML = document.querySelector("#intro").outerHTML;
      document.body.append(editor);
      window.pasted = editor.innerHTML;
      document.querySelector("article").innerHTML += addition;
    },addition);
    await p.waitForFunction(() => KoePage.state().count === 3 && document.querySelector("#more").innerText.includes("译"));
    assert.equal(await p.locator("article " + line).count(),mode === "dual" ? 3 : 0);
    assert.equal(await p.evaluate(() => window.log.length),3);
    await p.evaluate(() => KoePage.switchMode("original"));
    assert.equal(await p.locator("article").innerHTML(),prose+addition);
    await p.evaluate(mode => {
      KoePage.switchMode(mode);
      const article = document.querySelector("article");
      const copy = article.cloneNode(true);
      copy.querySelector("#more").firstChild.data = "Site edit";
      article.replaceWith(copy);
      KoePage.stop(); // Same task, before the mutation observer can run.
    },mode);
    assert.equal(await p.locator("article").innerHTML(),prose + '<p id="more">Site edit</p>');
    assert.equal(await p.locator("aside").innerText(),"Keep");
    assert.equal(await p.evaluate(() => document.querySelector("#editor").innerHTML === pasted),true);
    assert.deepEqual(await p.evaluate(() => {
      const field = document.activeElement;
      return [field.value,field.selectionStart,field.selectionEnd];
    }),["draft",1,3]);
    await close();
  }
  console.log("PASS copied article markup, both reading modes, immediate stop, form selection and site edits");
}

async function readingPosition(browser) {
  const html = '<style>html{overflow-anchor:none}p{margin:0;line-height:30px}</style><main>' +
    Array.from({length:180},(_,i)=>'<p id="p'+i+'">A line of text number '+i+'.</p>').join("") + '</main>';
  const {page:p,start,close} = await setup(browser,html);
  const initial = await p.evaluate(() => {
    const paragraph = document.getElementById("p90");
    paragraph.scrollIntoView({block:"start"});
    return paragraph.getBoundingClientRect().top;
  });
  await start();
  await p.locator("#p90 " + line).waitFor();
  await p.locator("#p89 " + line).waitFor({state:"attached"});
  for (const mode of ["dual","original","dual","only","dual","stop"]) {
    const top = await p.evaluate(mode => {
      if (mode === "stop") KoePage.stop();
      else KoePage.switchMode(mode);
      return document.getElementById("p90").getBoundingClientRect().top;
    },mode);
    assert.ok(Math.abs(top - initial) <= 2, mode + " shifted by " + (top - initial));
  }
  await close();
  console.log("PASS reading position across prefetch, mode changes and stop without native scroll anchoring");
}

async function replacedArticle(browser) {
  const prose = Array.from({length:170}, () => '<p>The same sentence appears throughout this article.</p>').join("");
  const html = '<!doctype html><style>html{overflow-anchor:none}p{margin:0;line-height:30px}</style>' +
    '<input style="position:fixed;right:0" value=""><main><article>' + prose + '</article></main>';
  const {page:p,start,close} = await setup(browser,html);
  await p.evaluate(() => {
    const field = document.querySelector("input");
    field.value = "Unsent draft";
    field.focus();
    field.setSelectionRange(2,7);
    window.index = 80;
    window.anchor = () => document.querySelector("article").children[window.index];
    window.position = () => anchor().getBoundingClientRect().top;
    anchor().scrollIntoView({block:"start"});
  });
  await start();
  await p.evaluate(() => {
    const meter = document.querySelector("[data-koe-reader]").shadowRoot.querySelector(".meter");
    // The last count can still be visible while the new page starts rendering.
    window.reported = true;
    new MutationObserver(() => { window.reported = true; }).observe(meter,{childList:true});
    window.finished = () => window.reported && KoePage.state().count > 0 && !meter.textContent.includes("…");
    window.settled = () => finished() && anchor().querySelector("[data-koe-line]") &&
      anchor().previousElementSibling.querySelector("[data-koe-line]");
  });
  await p.waitForFunction(() => settled());
  for (const kind of ["copy","replace","clean","shorter"]) {
    if (kind === "shorter") {
      await p.evaluate(() => {
        window.index = 129;
        anchor().scrollIntoView({block:"start"});
      });
      await p.waitForFunction(() => settled());
    }
    const initial = await p.evaluate(() => position());
    assert.ok(Math.abs(initial) <= 2,kind + " shifted the paragraph before the rebuild to " + initial);
    await p.evaluate(({kind,prose}) => {
      window.reported = false;
      const article = document.querySelector("article");
      if (kind === "copy") article.innerHTML += "<p>A new paragraph.</p>";
      if (kind === "replace") article.replaceWith(article.cloneNode(true));
      if (kind === "clean" || kind === "shorter") article.innerHTML = prose;
    },{kind,prose});
    await p.waitForFunction(() => settled());
    const state = await p.evaluate(() => {
      const field = document.activeElement;
      return {top:position(),draft:[field.value,field.selectionStart,field.selectionEnd],
        lines:anchor().querySelectorAll("[data-koe-line]").length};
    });
    assert.ok(Math.abs(state.top - initial) <= 2,kind + " moved the reading position by " + (state.top-initial));
    assert.deepEqual(state.draft,["Unsent draft",2,7]);
    assert.equal(state.lines,1);
  }
  await p.evaluate(() => {
    window.reported = false;
    const article = document.querySelector("article");
    article.innerHTML = article.innerHTML;
    scrollTo(0,document.scrollingElement.scrollHeight);
  });
  await p.waitForFunction(() => finished());
  assert.ok(await p.evaluate(() => position() < -50));
  await p.evaluate(() => {
    window.reported = false;
    const article = document.querySelector("article");
    article.innerHTML = article.innerHTML;
    scrollTo(0,0);
  });
  await p.locator("article p:first-child " + line).waitFor();
  await p.waitForFunction(() => finished());
  assert.equal(await p.evaluate(() => scrollY),0);
  // Same words, different article or route. Leave the site's offset alone.
  for (const kind of ["article","route"]) {
    await p.evaluate(index => {
      window.index = index;
      anchor().scrollIntoView({block:"start"});
    },kind === "article" ? 80 : 30);
    await p.waitForFunction(() => settled());
    await p.evaluate(({kind,prose}) => {
      window.reported = false;
      const article = document.querySelector("article");
      if (kind === "article") {
        const other = article.cloneNode(false);
        other.id = "second";
        other.innerHTML = prose;
        article.replaceWith(other);
      } else {
        history.pushState({}, "", "/chapter-two");
        article.innerHTML = prose;
      }
    },{kind,prose});
    await p.waitForFunction(() => finished() && document.querySelector("article [data-koe-line]"));
    assert.ok(await p.evaluate(() => position() < -50),kind + " incorrectly restored the old paragraph");
  }
  await p.evaluate(() => KoePage.stop());
  assert.equal(await p.locator("article").innerHTML(),prose);
  await close();
  console.log("PASS full article rebuilds, repeated text, draft selection, explicit scrolling and route changes");
}

async function reconnect(browser) {
  const {page:p,start,click,close} = await setup(browser);
  await p.evaluate(() => {
    const create = Translator.create;
    Translator.create = async () => {
      const engine = await create();
      const translate = engine.translate;
      if (window.created === 1) engine.translate = text => {
        if (window.interrupt) throw new DOMException("Translator destroyed","AbortError");
        return translate(text);
      };
      return engine;
    };
  });
  await start();
  await waitForCount(p,7);
  await p.evaluate(() => {
    window.kept = document.querySelector("#intro [data-koe-line]");
    window.interrupt = true;
  });
  await click("Add a note");
  await p.getByText(/Translation stopped/).waitFor();
  await click("Add a note");
  await p.evaluate(() => { window.pack = "downloadable"; });
  await click("Retry");
  await p.getByRole("button",{name:"Start translation"}).waitFor();
  assert.equal(await p.evaluate(() => window.created),1);
  assert.equal(await p.locator(line).count(),7);
  await click("Start translation");
  await waitForCount(p,9);
  assert.ok(await p.evaluate(() => kept === document.querySelector("#intro [data-koe-line]")));
  assert.equal(await p.evaluate(() => window.created),2);
  assert.equal(await p.evaluate(() => window.log.length),8);
  await click("Restore page and stop");
  assert.equal(await p.locator(line).count(),0);
  assert.equal(await p.locator("#notes p").count(),2);
  await close();
  console.log("PASS interrupted model, explicit pack consent and resume without reloading completed paragraphs");
}

async function races(browser) {
  const {page:p,start,click,close} = await setup(browser,"<main><p>First sentence</p></main>");
  await p.evaluate(() => { window.hold = "First sentence"; });
  await start();
  await p.waitForFunction(() => Boolean(window.finish));
  await p.evaluate(() => {
    document.querySelector("p").firstChild.data = "Second sentence";
    window.finish();
  });
  await waitForCount(p,1);
  assert.equal(await p.locator(line).innerText(),"译 Second sentence");
  await click("Translation");
  await p.evaluate(() => {
    document.querySelector("p").firstChild.data = "Site update";
    KoePage.stop();
  });
  assert.equal(await p.locator("p").innerText(),"Site update");
  await p.evaluate(() => { window.hold = "Site update"; window.finish = null; });
  await start();
  await p.waitForFunction(() => Boolean(window.finish));
  await p.evaluate(() => { KoePage.stop(); window.finish(); });
  await start({mode:"only"});
  await p.evaluate(() => { window.finish(); window.hold = null; });
  await p.waitForFunction(() => document.querySelector("p").textContent === "译 Site update");
  await p.evaluate(() => {
    const body = document.createElement("body");
    const paragraph = document.createElement("p");
    paragraph.textContent = "New document";
    body.append(paragraph);
    document.body.replaceWith(body);
  });
  await p.waitForFunction(() => document.querySelector("p").textContent === "译 New document");
  await click("Restore page and stop");
  assert.equal(await p.locator("p").innerText(),"New document");
  await close();
  console.log("PASS late results, stop during work, concurrent page edits and body replacement");
}

async function scopeAndDownload(browser) {
  const {page:p,start,click,close} = await setup(browser,fixture,"zh-CN",360);
  assert.equal((await start({scope:"selection"})).ok,false);
  await p.evaluate(() => {
    window.pack = "downloadable";
    const text = document.querySelector("#intro em").firstChild;
    getSelection().setBaseAndExtent(text,0,text,text.length);
  });
  await start({scope:"selection"});
  await p.getByRole("button",{name:"开始翻译"}).waitFor();
  assert.match(await p.locator(".detail").innerText(), /需要时下载语言包/);
  assert.equal(await p.evaluate(() => window.created),0);
  await p.evaluate(() => {
    const create = window.Translator.create;
    window.Translator.create = async () => {
      window.Translator.create = create;
      throw new Error("translation service crashed");
    };
  });
  await click("开始翻译");
  await p.getByText(/继续阅读原文/).waitFor();
  assert.doesNotMatch(await p.locator(".detail").innerText(), /网络|磁盘|下载失败/);
  assert.equal(await p.locator(line).count(),0);
  // The user already agreed to set up this pair on this page.
  await click("重试");
  await waitForCount(p,1);
  assert.equal(await p.locator("#intro " + line).count(),1);
  assert.equal(await p.evaluate(() => window.log.length),1);
  await click("译词");
  if (process.env.KOE_SCREENSHOTS) await p.screenshot({path:"dist/narrow.png"});
  assert.ok(await p.locator(".editor").evaluate(el => el.getBoundingClientRect().right <= innerWidth && el.getBoundingClientRect().left >= 0));
  await p.keyboard.press("Escape");
  await click("恢复网页并停止翻译");
  await p.evaluate(() => { window.pack = "available"; window.fail = "Field notes"; });
  await start({scope:"page"});
  await p.getByRole("button",{name:"重试"}).waitFor();
  await p.evaluate(() => { window.fail = null; });
  await click("重试");
  await p.locator("nav " + line).first().waitFor();
  await click("恢复网页并停止翻译");
  for (const mode of ["dual","only"]) {
    await start({mode});
    await p.waitForFunction(mode => mode === "only"
      ? document.querySelector("#live").textContent.startsWith("译")
      : document.querySelector("#live [data-koe-line]"),mode);
    await p.evaluate(mode => {
      const text = document.querySelector(mode === "only" ? "#live" : "#live [data-koe-line]").firstChild;
      getSelection().setBaseAndExtent(text,0,text,2);
    },mode);
    // The toolbar injects the scripts again before starting a new selection.
    for (const name of scripts) await p.addScriptTag({path:path.join(__dirname,"extension",name + ".js")});
    assert.ok((await start({scope:"selection"})).ok);
    await p.locator("#live " + line).waitFor();
    assert.equal(await p.locator(line).count(),1);
    await click("恢复网页并停止翻译");
    assert.equal(await p.locator("#live").innerText(),"The small grey bird under the tree is singing.");
  }
  await p.evaluate(() => { window.Translator = undefined; });
  await start();
  await p.getByText(/请在支持本地翻译/).waitFor();
  assert.equal(await p.locator(line).count(),0);
  await close();
  console.log("PASS explicit pack consent, selected paragraph, full page, retry, unavailable API, narrow dark layout");
}

async function selectionEdges(browser) {
  const {page:p,start,close} = await setup(browser,
    '<main style="white-space:pre-wrap"><p>Above.  </p><p id="middle">Read this paragraph.</p><p>  Below.</p></main>');
  const initial = await p.locator("main").innerHTML();
  for (const reopen of [false,true]) for (const padding of [0,2]) {
    if (reopen) {
      assert.ok((await start({mode:"only"})).ok);
      await p.waitForFunction(() => KoePage.state().count === 3);
    }
    // Touch the adjacent Text nodes at their exact endpoints, then select
    // their outer spaces backwards. The range contains just one prose block.
    await p.evaluate(padding => {
      const [before,,after] = document.querySelectorAll("main p");
      const a = before.firstChild, b = after.firstChild;
      const selection = getSelection();
      if (padding) selection.setBaseAndExtent(b,padding,a,a.length-padding);
      else selection.setBaseAndExtent(a,a.length,b,0);
      const range = selection.getRangeAt(0);
      if (!range.intersectsNode(a) || !range.intersectsNode(b) ||
          range.toString().trim() !== document.querySelector("#middle").textContent) throw Error("Invalid boundary fixture");
      window.log = [];
    },padding);
    assert.ok((await start({scope:"selection"})).ok);
    await p.locator("#middle " + line).waitFor();
    await p.waitForFunction(() => KoePage.state().count > 0);
    assert.deepEqual(await p.evaluate(() => window.log),["Read this paragraph."]);
    assert.equal(await p.locator(line).count(),1);
    assert.equal(await p.locator(line).getAttribute("dir"),"auto");
    await p.evaluate(() => { KoePage.stop(); getSelection().removeAllRanges(); });
    assert.equal(await p.locator("main").innerHTML(),initial);
  }
  await close();
  console.log("PASS empty and whitespace range edges in both directions, including translation-only reentry");
}

async function lookup(browser) {
  const {page:p,close} = await setup(browser,
    '<main><p>The quiet <em>garden</em> is open.</p><p>We found a willow near the stream.</p></main>');
  const initial = await p.locator("main").innerHTML();
  const card = p.locator("[data-koe-lookup]");
  const status = card.locator('p[role="status"]');
  const open = () => p.evaluate(() => KoeLookup.open({from:"en",to:"zh"},window.Translator));
  const empty = await open();
  assert.equal(empty.ok,false);
  assert.ok(empty.reason);
  // The popup and the inline lookup both perform this check before reading.
  assert.deepEqual(await p.evaluate(() => {
    const result = [];
    const label = document.querySelector("em");
    const first = document.querySelector("main p").firstChild;
    for (const [attr,value] of [["data-private",""],["role","combobox"],["role","spinbutton"]]) {
      label.setAttribute(attr,value);
      getSelection().setBaseAndExtent(label.firstChild,0,label.firstChild,3);
      result.push(KoeLookup.read().ok);
      getSelection().setBaseAndExtent(first,0,label.firstChild,3);
      result.push(KoeLookup.read().ok);
      label.removeAttribute(attr);
    }
    return result;
  }),[false,false,false,false,false,false]);
  await p.evaluate(() => {
    const node = document.querySelector("main p").firstChild;
    getSelection().setBaseAndExtent(node,3,node,4);
  });
  assert.equal(await p.evaluate(() => getSelection().toString())," ");
  assert.equal((await open()).ok,false);
  assert.equal(await p.evaluate(() => KoeStartPage({from:"en",to:"zh",mode:"dual",scope:"selection"}).ok),false);
  assert.equal(await p.locator("[data-koe-reader]").count(),0);
  await p.evaluate(() => {
    const first = document.querySelector("main p");
    const end = first.querySelector("em").firstChild;
    getSelection().setBaseAndExtent(first.firstChild,4,end,end.length);
  });
  assert.equal(await p.evaluate(() => window.created),0);
  assert.equal(await card.count(),0);
  assert.ok((await open()).ok);
  await status.filter({hasText:"译 quiet garden"}).waitFor();
  assert.equal(await card.locator("blockquote").innerText(),"quiet garden");
  assert.equal(await p.evaluate(() => getSelection().toString()),"quiet garden");
  assert.deepEqual(await p.evaluate(() => window.log),["quiet garden"]);
  await status.evaluate(el => getSelection().selectAllChildren(el));
  await p.evaluate(() => new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  assert.equal(await p.evaluate(() => getSelection().toString()),"译 quiet garden");
  assert.equal(await card.count(),1);
  assert.equal(await p.locator("main").innerHTML(),initial);
  await p.keyboard.press("Escape");
  await card.waitFor({state:"detached"});

  const selectWord = word => p.evaluate(word => {
    const node = document.querySelector("main p:last-child").firstChild;
    const start = node.data.indexOf(word);
    getSelection().setBaseAndExtent(node,start,node,start+word.length);
  },word);
  await p.evaluate(() => { window.hold = "willow"; });
  await selectWord("willow");
  assert.ok((await open()).ok);
  await p.waitForFunction(() => Boolean(window.finish));
  await selectWord("stream");
  await card.waitFor({state:"detached"});
  assert.ok((await open()).ok);
  await status.filter({hasText:"译 stream"}).waitFor();
  await p.evaluate(() => window.finish());
  assert.equal(await card.count(),1);
  assert.equal(await card.locator("blockquote").innerText(),"stream");
  assert.equal(await status.innerText(),"译 stream");
  assert.deepEqual(await p.evaluate(() => window.log),["quiet garden","willow","stream"]);
  await card.locator("button.close").click();
  await card.waitFor({state:"detached"});
  assert.equal(await p.locator("main").innerHTML(),initial);
  await p.evaluate(() => KoeLookup.watch({from:"en",to:"zh"},window.Translator));
  await selectWord("stream");
  await p.keyboard.press("Shift+ArrowLeft");
  await card.locator("button.lookup").waitFor();
  await p.keyboard.press("Shift+ArrowRight");
  await p.waitForFunction(() => document.querySelector("[data-koe-lookup]")?.shadowRoot.querySelector("blockquote").textContent === "stream");
  assert.deepEqual(await p.evaluate(() => window.log),["quiet garden","willow","stream"]);
  await card.locator("button.lookup").click();
  await status.filter({hasText:"译 stream"}).waitFor();
  await p.evaluate(() => KoeLookup.stop());
  await card.waitFor({state:"detached"});
  await close();
  console.log("PASS exact cross-node lookup, keyboard reselection, output selection, Escape, close and late replies");
}

async function slowCheck(browser) {
  const {page:p,start,click,close} = await setup(browser,"<main><p>A delayed language check</p></main>");
  await p.clock.install();
  await p.evaluate(() => {
    Translator.availability = () => new Promise(resolve => { window.resumeCheck = resolve; });
  });
  await start();
  await p.clock.fastForward(12500);
  await p.getByText(/wait or retry/).waitFor();
  assert.equal(await p.evaluate(() => window.created),0);
  await p.evaluate(() => { Translator.availability = async () => "available"; });
  await click("Try again");
  await waitForCount(p,1);
  await p.evaluate(() => window.resumeCheck("downloadable"));
  await p.clock.fastForward(15000);
  assert.equal(await p.evaluate(() => window.created),1);
  assert.equal(await p.locator(".detail").isVisible(),false);
  await click("Restore page and stop");
  await close();
  console.log("PASS stalled availability, explicit retry and late pack response");
}

async function responsiveText(browser) {
  const {page:p,start,click,close} = await setup(browser,`
    <style>
      .short { display:none }
      @media (max-width:700px) {
        .short { display:inline }
        .full { display:none }
      }
    </style>
    <main><p>Meet at <span class="full">the north gate.</span><span class="short">gate A.</span></p></main>`);
  const original = await p.locator("main").innerHTML();
  const translation = p.locator("main " + line);
  await start();
  await translation.waitFor();
  assert.equal(await translation.innerText(),"译 Meet at the north gate.");
  await p.setViewportSize({width:500,height:1080});
  await translation.filter({hasText:"译 Meet at gate A."}).waitFor();
  await p.setViewportSize({width:1000,height:1080});
  await translation.filter({hasText:"译 Meet at the north gate."}).waitFor();
  assert.deepEqual(await p.evaluate(() => window.log),["Meet at the north gate.","Meet at gate A."]);
  await click("Restore page and stop");
  assert.equal(await p.locator("main").innerHTML(),original);
  await close();
  console.log("PASS responsive inline text, cached resize and restore (mock Translator)");
}

async function longPage(browser) {
  const body = '<main><p hidden>private</p><div contenteditable="true"><p>private</p></div>' +
    '<form><p>private</p></form><p aria-hidden="true">private</p><pre>private</pre>' +
    '<p class="notranslate">private</p><p style="display:none">private</p>' +
    '<h2 style="position:absolute;clip:rect(0,0,0,0);overflow:hidden;width:1px;height:1px">private title</h2>' +
    '<div id="later" hidden><p>Revealed paragraph</p></div>' +
    Array.from({length:600},(_,i)=>'<p style="margin:24px 0">A paragraph with number ' + i + '</p>').join("") + "</main>";
  const {page:p,start,click,close} = await setup(browser,body);
  const html = await p.locator("main").innerHTML();
  await start();
  await p.locator(line).first().waitFor();
  await p.evaluate(() => { document.querySelector("#later").hidden = false; });
  await p.locator("#later " + line).waitFor();
  await p.evaluate(() => document.querySelectorAll("main > p")[300].scrollIntoView({behavior:"instant"}));
  await p.waitForFunction(() => log.some(t => t.includes("number 300")));
  const log = await p.evaluate(() => window.log);
  assert.ok(log.length < 120);
  assert.ok(!log.some(t => t.includes("private") || t.endsWith("599")));
  await click("Translation");
  await click("Original");
  await p.evaluate(() => { document.querySelector("#later").hidden = true; });
  await click("Restore page and stop");
  assert.equal(await p.locator("main").innerHTML(),html);
  for (const blocks of [1, 2]) {
    await p.evaluate(count => {
      const paragraphs = document.querySelectorAll("main > p[style^='margin']");
      paragraphs[300].scrollIntoView({block:"center"});
      getSelection().setBaseAndExtent(paragraphs[300].firstChild, 2, paragraphs[299 + count].firstChild, 7);
      window.log = [];
      window.observed = [];
      window.originalObserve ||= IntersectionObserver.prototype.observe;
      IntersectionObserver.prototype.observe = function(el) {
        window.observed.push(el);
        return window.originalObserve.call(this,el);
      };
    }, blocks);
    assert.ok((await start({scope:"selection"})).ok);
    await waitForCount(p,blocks);
    assert.equal(await p.evaluate(() => window.observed.length),blocks);
    assert.deepEqual(await p.evaluate(() => window.log),Array.from({length:blocks},(_,i) => "A paragraph with number " + (300 + i)));
    await click("Restore page and stop");
    assert.equal(await p.locator("main").innerHTML(),html);
  }
  await close();
  console.log("PASS long page, viewport priority, hidden and editable text, reveal and exact restoration");
}

async function inline(browser) {
  const {page:p,start,click,close} = await setup(browser,
    '<main><p>Use <span translate="no">Koe</span> for <a href="#guide">reading</a> today.</p></main>');
  const html = await p.locator("main").innerHTML();
  await start();
  await waitForCount(p,1);
  assert.equal(await p.locator(line).innerText(),"译 Use Koe for reading today.");
  assert.deepEqual(await p.evaluate(() => window.log),["Use [1] for [2]reading[3] today."]);
  await click("Translation");
  assert.equal(await p.locator("span[translate=no]").innerText(),"Koe");
  await click("Restore page and stop");
  assert.equal(await p.locator("main").innerHTML(),html);
  await close();
  console.log("PASS inline opt-out remains in place without sending its text to the model");
}

async function links(browser) {
  const {page:p,start,click,close} = await setup(browser,
    '<main><p>File listing</p><article><h1>Article</h1><p id="lang"><a href="#en">Website</a> · <a href="#zh">简体中文</a></p>' +
    '<p id="long">Listen to <a href="#birds">the song</a> of the <a href="#bird">bird</a>.</p><p>Next paragraph</p></article></main>');
  const html = await p.locator("main").innerHTML();
  await p.evaluate(() => {
    Translator.create = async () => ({translate:async text => {
      window.log.push(text);
      if (text.startsWith("Listen")) return "听听鸟儿的歌声。";
      return text.replace("Website","网站").replace("Article","文章").replace("Next paragraph","下一段");
    }});
  });
  await start({mode:"only"});
  await p.locator("#long " + line).waitFor();
  assert.equal(await p.locator("#long "+line).innerText(),"听听鸟儿的歌声。");
  assert.equal(await p.locator("#long a").first().innerText(),"the song");
  assert.equal(await p.locator("#lang").innerText(),"网站 · 简体中文");
  const sent = await p.evaluate(() => window.log);
  assert.ok(sent.includes("Listen to the song of the bird."));
  assert.ok(!sent.some(s=>s === "of the" || s.includes("简体中文") || s.includes("File listing")));
  await click("Both");
  await click("Restore page and stop");
  assert.equal(await p.locator("main").innerHTML(),html);
  await close();
  console.log("PASS article focus, existing localized links and coherent retry after a model drops markers");
}

async function preview(browser) {
  const {execFileSync} = require("node:child_process");
  const {pathToFileURL} = require("node:url");
  const file = execFileSync(process.execPath,["scripts/build-reader-demo.cjs"],{encoding:"utf8"}).trim();
  const source = fs.readFileSync(file,"utf8");
  for (const name of scripts) assert.ok(source.includes(fs.readFileSync("extension/"+name+".js","utf8")));
  assert.doesNotMatch(source,/\b(?:fetch|XMLHttpRequest|WebSocket)\s*\(/);
  for (const [locale,width] of [["zh-CN",390],["en-US",1080]]) {
    const page = await browser.newPage({locale,viewport:{width,height:930}});
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    page.setDefaultTimeout(5000);
    await page.goto(pathToFileURL(file).href);
    assert.equal(await page.locator("[data-koe-reader]").count(),0);
    await page.locator("#sample").click();
    await waitForCount(page,7);
    assert.equal(await page.locator("#sample").getAttribute("aria-pressed"),"true");
    assert.equal(await page.locator("#local").getAttribute("aria-pressed"),"false");
    assert.match(await page.locator("#feedback").innerText(),/预写译文|Hand-written sample/);
    const translated = "下次散步前，翻一翻野外指南。按 Ctrl + F 搜索鸟名。";
    assert.equal(await page.locator("#rich "+line).innerText(),translated);
    assert.equal(await page.locator("#rich "+line+" code").evaluate(el=>el.getClientRects().length),1);
    if (process.env.KOE_SCREENSHOTS) await page.screenshot({path:"dist/reader-"+width+".png"});
    await page.evaluate(()=>KoePage.switchMode("only"));
    assert.equal(await page.locator("#rich").innerText(),translated);
    await page.evaluate(()=>KoePage.switchMode("dual"));
    await page.locator("#update").click();
    await page.locator("#more").click();
    await waitForCount(page,8);
    assert.match(await page.locator("#live "+line).innerText(),/飞走/);
    assert.match(await page.locator("#notes "+line).innerText(),/筑巢/);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.keyboard.press("Alt+j");
    assert.equal(await page.locator(line).count(),0);
    await page.keyboard.press("Alt+j");
    await waitForCount(page,8);
    await page.evaluate(()=>KoePage.stop());
    assert.equal(await page.locator("#sample").getAttribute("aria-pressed"),"false");
    assert.doesNotMatch(await page.locator("#feedback").innerText(),/预写译文|Hand-written sample/);
    assert.deepEqual(errors,[]);
    await page.close();
  }
  console.log("PASS offline reader, exact scripts, dynamic example, Alt+J and narrow and wide layouts");
}

async function disclosures(browser) {
  const {page:p,start,click,close} = await setup(browser,`
    <style>
      .closed .more {display:none}
      .clipped {display:inline-block;overflow:hidden}
      .fade {opacity:0;transition:opacity .08s linear}
      .open .fade {opacity:1}
      .crop {height:0;overflow:hidden}
      .open .crop {height:88px}
      .slide {transition:height .08s linear}
    </style>
    <main class="closed">
      <p>Morning. <span class="more">Later train.</span></p>
      <p><span style="display:none">Bridge</span></p>
      <p style="visibility:hidden">Tickets</p>
      <p><span class="clipped" style="max-height:0">Shuttle</span></p>
      <p class="fade">Departures</p>
      <div style="opacity:0"><p style="display:contents">Notice</p></div>
      <details>
        <p style="display:contents">Closed notice.</p>
        <summary>More</summary>North exit<br><span>South exit</span>
        <figure style="display:contents">Hidden figure label.</figure>
        <summary style="display:contents">Second summary</summary>
        <details><summary>Schedule</summary><figure style="display:contents">Late train.</figure></details>
        <span contenteditable="true">Draft</span>
      </details>
      <figure>Platform map<figcaption>Credit</figcaption></figure>
      <div class="crop"><p style="margin:0">Flat notice.</p></div>
      <div class="crop"><figure style="margin:0">Picture.</figure></div>
      <div class="crop slide"><p>Animated notice.</p></div>
      <div class="crop"><figure data-private style="margin:0">Private picture.</figure></div>
      <div style="height:0;overflow:visible"><p style="margin:0">Outside the box.</p></div>
      <p style="overflow:hidden;height:0">Keep hidden</p>
      <p style="overflow-y:clip;height:0">Collapsed on one axis</p>
      <p style="overflow:auto;height:0">Empty scrollport</p>
      <p data-private>Private</p>
    </main>`);
  const initial = ["Morning.","More","Platform map","Credit","Outside the box."].sort();
  const expanded = ["Morning. Later train.","Bridge","Tickets","Shuttle","Departures","Notice",
    "More","North exit","South exit","Closed notice.","Hidden figure label.","Second summary","Schedule",
    "Platform map","Credit","Flat notice.","Picture.","Animated notice.","Outside the box."].sort();
  const expectLines = async expected => {
    await waitForCount(p,expected.length);
    assert.deepEqual((await p.locator(line).allTextContents()).sort(),expected.map(s => "译 " + s));
  };
  const expectClosedTranslation = async () => {
    await p.waitForFunction(() => document.querySelector("main p").innerText.trim() === "译 Morning.");
    await p.waitForFunction(() => !document.querySelector(".slide").clientHeight &&
      document.querySelector(".slide p").textContent === "Animated notice.");
    assert.deepEqual(await p.locator(".crop > *").allTextContents(),
      ["Flat notice.","Picture.","Animated notice.","Private picture."]);
    assert.deepEqual(await p.locator("details p,details figure,[contenteditable]").allTextContents(),
      ["Closed notice.","Hidden figure label.","Late train.","Draft"]);
  };
  const reveal = on => p.evaluate(on => {
    const main = document.querySelector("main");
    main.className = on ? "open" : "closed";
    main.querySelector("p:nth-child(2) span").style.display = on ? "inline" : "none";
    main.querySelector("p:nth-child(3)").style.visibility = on ? "visible" : "hidden";
    main.querySelector(".clipped").style.maxHeight = on ? "100px" : "0px";
    main.querySelector("div").style.opacity = on ? "1" : "0";
    main.querySelector("details").open = on;
  },on);
  const source = await p.locator("main").innerText();
  await start({scope:"page"});
  await expectLines(initial);
  assert.deepEqual((await p.evaluate(() => window.log)).sort(),initial);
  await reveal(true);
  await expectLines(expanded);
  // Cosmetic changes must not remove and rebuild an existing line.
  assert.ok(await p.evaluate(async () => {
    const node = document.querySelector("main p"), before = node.querySelector("[data-koe-line]");
    node.classList.add("highlight");
    node.style.transform = "translateX(1px)";
    await new Promise(resolve => requestAnimationFrame(resolve));
    return before.isConnected;
  }));
  await reveal(false);
  await expectLines(initial);
  await reveal(true);
  await expectLines(expanded);
  assert.deepEqual((await p.evaluate(() => window.log)).sort(),[...expanded,"Morning."].sort());
  // Closing the outer disclosure wins over a pending inner translation.
  await p.evaluate(() => {
    window.hold = "Late train.";
    document.querySelector("details details").open = true;
  });
  await p.waitForFunction(() => Boolean(window.finish));
  await reveal(false);
  await p.evaluate(() => { window.hold = null; window.finish(); });
  await expectLines(initial);
  await click("Translation");
  await expectClosedTranslation();
  await click("Both");
  await reveal(true);
  await expectLines([...expanded,"Late train."].sort());
  await p.evaluate(() => {
    window.finish = null;
    window.hold = "Pending picture.";
    document.querySelector(".crop figure").textContent = window.hold;
  });
  await p.waitForFunction(() => Boolean(window.finish));
  await reveal(false);
  await p.evaluate(() => { window.hold = null; window.finish(); });
  await expectLines(initial);
  assert.equal(await p.locator(".crop figure").first().textContent(),"Pending picture.");
  await p.evaluate(() => { document.querySelector(".crop figure").textContent = "Picture."; });
  await reveal(true);
  await expectLines([...expanded,"Late train."].sort());
  await click("Translation");
  await reveal(false);
  await expectClosedTranslation();
  await click("Restore page and stop");
  assert.equal(await p.locator("main").innerText(),source);
  assert.equal(await p.locator(line).count(),0);
  await close();
  console.log("PASS inline reveal, CSS transitions, closed details, figures and hidden owners (mock Translator)");
}

async function articleQuotes(browser) {
  const html = `<!doctype html><html lang="en-US"><main>
    <p lang="fr-CA"><q lang="en-GB">The west gate closes at five.</q></p>
    <p lang="cy"><a href="#hours"><q lang="en-GB"><em>The west gate closes at five.</em></q></a></p>
    <p lang="cy"><a href="#map"><q lang="en">View the map.</q> </a></p>
    <p lang="fr"><a href="#book"><em><q lang="en">Reserve a ticket.</q></em></a></p>
    <p><a href="#gate">Read this. <em><q lang="en">Keep your ticket.</q></em> Show it at the gate.</a></p>
    <p lang="cy">Amseroedd <cite lang="en">Opening hours</cite></p>
    <p lang="fr-CA"><a href="#entry"><cite lang="en-GB">Opening hours</cite></a></p>
    <p lang="cy"><a href="#visit"><em><cite lang="en-GB">Opening hours</cite></em> </a></p>
    <p lang="en"><span>Check the <em>map</em>. <q lang="zh-CN">请保留中文</q> Follow the signs.</span></p>
    <p><span lang="fr">20e Janvier 2016</span></p>
  </main></html>`;
  const {page:p,start,click,close} = await setup(browser,html);
  const original = await p.locator("main").innerHTML();
  await p.evaluate(() => {
    window.Translator.create = async ({sourceLanguage:from}) => ({
      async translate(text) { const result = from + " · " + text; window.log.push(result); return result; },
      destroy() {}
    });
  });
  assert.ok((await start()).ok);
  const gate = "en · The west gate closes at five.";
  const expected = [gate,gate,"en · View the map.","en · Reserve a ticket.",
    "en · Read this.","en · Keep your ticket.","en · Show it at the gate.",
    ...Array(3).fill("en · Opening hours"),"en · Check the map.","en · Follow the signs.","fr · 20e Janvier 2016"];
  await waitForCount(p,expected.length);
  assert.deepEqual(await p.locator(line).allTextContents(),expected);
  assert.equal(await p.locator("main :is(q,a) " + line).count(),0);
  assert.deepEqual(await p.locator('q[lang="en-GB"]').allTextContents(),Array(2).fill("The west gate closes at five."));
  assert.deepEqual((await p.evaluate(() => window.log)).sort(),[...new Set(expected)].sort());
  await click("Translation");
  assert.equal(await p.locator('q[lang="zh-CN"]').textContent(),"请保留中文");
  assert.equal(await p.locator('a[href="#gate"]').textContent(),"en · Read this. en · Keep your ticket. en · Show it at the gate.");
  assert.deepEqual(await p.locator("a cite").allTextContents(),Array(2).fill("en · Opening hours"));
  await p.locator('a[href="#visit"]').click();
  assert.equal(new URL(p.url()).hash,"#visit");
  await click("Both");
  assert.deepEqual(await p.locator("a cite").allTextContents(),Array(2).fill("Opening hours"));
  assert.deepEqual(await p.locator(line).allTextContents(),expected);
  assert.equal(await p.locator("main :is(q,a) " + line).count(),0);
  assert.equal(await p.locator('a[href="#gate"]').textContent(),"Read this. Keep your ticket. Show it at the gate.");
  assert.equal(await p.evaluate(() => window.log.length),new Set(expected).size);
  await click("Restore page and stop");
  assert.equal(await p.locator("main").innerHTML(),original);
  await p.locator("main").evaluate(main => {
    main.innerHTML = '<a href="#card"><h2>Train times.</h2><p>Read more.</p><q lang="zh" hidden>保留</q></a>';
  });
  assert.ok((await start()).ok);
  await waitForCount(p,2);
  assert.deepEqual(await p.locator(line).evaluateAll(lines => lines.map(l => l.parentElement.localName)),["h2","p"]);
  await click("Restore page and stop");
  await close();
}

async function batchedLanguage(browser) {
  const {page:p,start,click,close} = await setup(browser,
    '<!doctype html><html lang="ja-JP"><meta charset="utf-8"><main><h1>入場整理券</h1></main></html>');
  await p.evaluate(() => history.replaceState(null,"","#/tokyo"));
  assert.ok((await start({from:"ja"})).ok);
  await waitForCount(p,1);
  await p.evaluate(() => {
    const html = document.documentElement;
    // Restore the URL and language before the observer runs, but leave the
    // new article in place. It must never reach the previous translator.
    history.replaceState(null,"","#/beijing");
    html.lang = "zh-CN";
    document.querySelector("main").outerHTML = "<main><h1>本馆周一闭馆</h1></main>";
    history.replaceState(null,"","#/tokyo");
    html.lang = "ja-JP";
  });
  const resume = p.getByRole("button",{name:/^Resume · /});
  await resume.waitFor();
  assert.equal(await p.evaluate(() => KoePage.state().needsSource),true);
  await waitForCount(p,0);
  await p.evaluate(() => {
    document.documentElement.lang = "ja";
    document.documentElement.lang = "ja";
    document.querySelector("main").outerHTML = "<main><h1>当日券完売</h1></main>";
  });
  assert.deepEqual(await p.evaluate(() => [KoePage.state().needsSource,...window.log]),[true,"入場整理券"]);
  await resume.click();
  await waitForCount(p,1);
  await p.evaluate(() => {
    document.documentElement.lang = "ja-JP";
    document.documentElement.lang = "ja-JP";
    document.querySelector("main").outerHTML = "<main><h1>本館入口</h1></main>";
  });
  await waitForCount(p,1);
  assert.deepEqual(await p.evaluate(() => [KoePage.state().needsSource,KoePage.state().to,...window.log]),
    [false,"zh","入場整理券","当日券完売","本館入口"]);
  await click("Restore page and stop");
  assert.equal(await p.locator("main").innerHTML(),"<h1>本館入口</h1>");
  await close();
}

async function multilingualFeed(browser) {
  const html = fs.readFileSync(path.join(__dirname,"fixture/feed.html"),"utf8");
  const {page:p,start,click,close} = await setup(browser,html,"en-US",1200);
  await p.evaluate(() => {
    const players = document.createElement("div");
    players.innerHTML = '<div class="plyr__captions"><span class="plyr__caption">Do not translate this cue</span></div>' +
      '<div class="vjs-text-track-display"><div class="vjs-text-track-cue">Leave captions to the player</div></div>';
    document.querySelector("aside").append(players);
    // Kanji-only quotes can be Japanese even inside an English article.
    const quotes = document.createElement("p");
    quotes.lang = "en";
    quotes.innerHTML = '<q lang="ja-JP">東京都美術館 休館日</q> <cite lang="ja">本館入口</cite>' +
      '<span lang="ja"><q lang="zh-CN" data-skip>周一不开放</q></span>';
    document.querySelector("main").prepend(quotes);
    const nested = document.createElement("p");
    nested.id = "mixed-quote";
    nested.lang = "ja";
    nested.innerHTML = '<span>開場時刻 <q lang="zh-CN">中文说明沿用原文</q> 閉場<em>時刻</em></span>';
    quotes.after(nested);
  });
  const initial = await p.locator("body").innerHTML();
  const source = await p.evaluate(() => {
    // Synthetic source labels prove routing, not native translation quality.
    // The mock holds Spanish startup until the test releases it.
    const audit = window.feedAudit = {checks:[],starts:[],requests:[],stops:[]};
    window.Translator = {
      async availability({sourceLanguage:from,targetLanguage:to}) {
        audit.checks.push(from + ">" + to);
        return from === "es" ? "downloadable" : "available";
      },
      async create({sourceLanguage:from,targetLanguage:to,monitor}) {
        audit.starts.push(from + ">" + to);
        if (from === "es") {
          monitor({addEventListener(type,fn) { if (type === "downloadprogress") fn({loaded:.4}); }});
          await new Promise(resolve => { window.finishPack = resolve; });
        }
        return {
          async translate(text) {
            audit.requests.push(from + " · " + text);
            return text === "Share" ? text : from + " · " + text;
          },
          destroy() { audit.stops.push(from); }
        };
      }
    };
    return Object.fromEntries([...document.querySelectorAll("[data-check]")].map(el => [el.dataset.check,el.textContent]));
  });
  const expected = Object.entries(source).map(([id,text]) => (["ja","es"].includes(id) ? id : "en") + " · " + text);
  expected.push("ja · 東京都美術館 休館日","ja · 本館入口");
  expected.push("ja · 開場時刻","ja · 閉場時刻");
  const translated = expected.filter(s => s !== "en · Share").sort();
  const spanish = p.getByRole("button",{name:"Español",exact:true});
  assert.ok((await start({scope:"page"})).ok);
  await spanish.waitFor();
  await waitForCount(p,translated.length - 1);
  assert.equal(await p.locator('[data-check="ja"] ' + line).textContent(),"ja · 受付終了");
  assert.deepEqual(await p.locator("#mixed-quote " + line + ", #mixed-quote q").allTextContents(),
    ["ja · 開場時刻","中文说明沿用原文","ja · 閉場時刻"]);
  assert.equal(await p.locator('[data-check="es"]').textContent(),source.es);
  assert.equal(await p.locator('[data-check="share"]').textContent(),"Share");
  assert.equal(await p.locator("[data-skip] " + line).count(),0);
  await spanish.evaluate(button => button.click()); // A script cannot grant consent.
  const before = await p.evaluate(() => window.feedAudit);
  assert.deepEqual(before.checks.sort(),["en>zh","es>zh","ja>zh"]);
  assert.deepEqual(before.starts.sort(),["en>zh","ja>zh"]);
  assert.deepEqual(before.requests.sort(),expected.filter(s => !s.startsWith("es · ")).sort());

  await spanish.click();
  await p.locator(".packs [role=status]").filter({hasText:"40%"}).waitFor();
  assert.ok(await spanish.isDisabled());
  assert.equal(await p.locator('[data-check="es"]').textContent(),source.es);
  await p.evaluate(() => window.finishPack());
  await spanish.waitFor({state:"hidden"});
  await waitForCount(p,translated.length);
  await p.waitForFunction(n => KoePage.state().count === n && KoePage.state().unchanged === 1,translated.length);
  assert.deepEqual((await p.locator(line + '[lang="zh"]').allTextContents()).sort(),translated);

  // A virtual list reuses one element. The site can change only lang, even
  // when the spelling is identical across two languages.
  async function recycle(lang, text, result) {
    await p.locator("#replace").evaluate((node,{lang,text}) => {
      if (node.lang !== lang) node.lang = lang;
      if (text) node.textContent = text;
    },{lang,text});
    await p.waitForFunction(result => {
      const lines = document.querySelectorAll("#replace [data-koe-line]");
      return result ? lines.length === 1 && lines[0].textContent === result : !lines.length;
    },result);
  }
  for (let i=0; i<4; i++) {
    await recycle("en","Canal","en · Canal");
    await recycle("es",null,"es · Canal");
    await recycle("zh",null,null);
    await recycle("fa","فارسی",null);
    await p.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    assert.equal(await p.locator("#replace").textContent(),"فارسی");
    await recycle("en",source.replace,"en · " + source.replace);
  }
  await click("Original");
  assert.equal(await p.locator("body").innerHTML(),initial);
  await click("Both");
  assert.deepEqual((await p.locator(line).allTextContents()).sort(),translated);
  await click("Translation");
  assert.equal(await p.locator('[data-check="ja"]').textContent(),"ja · 受付終了");
  assert.equal(await p.locator("q[data-skip]").textContent(),"周一不开放");
  assert.equal(await p.locator("#mixed-quote q").textContent(),"中文说明沿用原文");
  assert.equal(await p.evaluate(() => KoePage.state().to),"zh");
  assert.equal(await p.locator('[data-check="es"]').textContent(),"es · " + source.es);
  await click("Restore page and stop");
  assert.equal(await p.locator("body").innerHTML(),initial);
  assert.equal(await p.locator("[data-koe-reader],[data-koe-lookup],[data-koe-line]").count(),0);
  const after = await p.evaluate(() => window.feedAudit);
  assert.deepEqual(after.checks.sort(),["en>zh","es>zh","es>zh","ja>zh"]);
  assert.deepEqual(after.starts.sort(),["en>zh","es>zh","ja>zh"]);
  assert.deepEqual(after.requests.sort(),[...expected,"en · Canal","es · Canal"].sort());
  assert.deepEqual(after.stops.sort(),["en","es","ja"]);

  // A model that echoes everything must not produce duplicate lines or a
  // misleading count of successful translations.
  await p.evaluate(() => {
    window.Translator.availability = async () => "available";
    window.Translator.create = async () => ({translate:async text => text});
  });
  assert.ok((await start({scope:"page"})).ok);
  await p.waitForFunction(n => KoePage.state().count === 0 && KoePage.state().unchanged === n,expected.length);
  await p.locator(".detail [role=status]").filter({hasText:/returned the original text/i}).waitFor();
  assert.equal(await p.locator("body").innerHTML(),initial);
  await click("Restore page and stop");
  await close();
  console.log("PASS synthetic multilingual feed, explicit pack consent, recycled nodes and clean restoration (mock Translator)");
}

(async () => {
  const browser = await chromium.launch({headless:true, executablePath:process.env.CHROME_TEST || chromium.executablePath()});
  try {
    for (const check of [reading,rebuilt,readingPosition,replacedArticle,reconnect,races,scopeAndDownload,selectionEdges,lookup,slowCheck,responsiveText,longPage,inline,links,disclosures,articleQuotes,batchedLanguage,multilingualFeed,preview]) await check(browser);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
