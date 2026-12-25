const status = document.querySelector("#status");
const start = document.querySelector("#start");
const stop = document.querySelector("#stop");
const zh = /^zh(?:-|$)/i.test(navigator.language);
if (zh) {
  document.documentElement.lang = "zh-CN";
  for (const el of document.querySelectorAll("[data-zh]")) el.textContent = el.dataset.zh;
}

async function onTab(message, action) {
  start.disabled = stop.disabled = true;
  status.textContent = message;
  try {
    const [tab] = await chrome.tabs.query({active: true, currentWindow: true});
    if (!Number.isInteger(tab?.id) || tab.id < 0) {
      status.textContent = zh ? "请先打开视频页面。" : "Open a video tab first.";
      return;
    }
    status.textContent = await action({tabId: tab.id});
  } catch {
    status.textContent = zh
      ? "Koe 无法访问此页。请在普通标签页里打开视频再试。"
      : "Koe can’t access this page. Open the video in a regular tab and try again.";
  } finally {
    start.disabled = stop.disabled = false;
  }
}

start.addEventListener("click", () => onTab(zh ? "正在查找字幕…" : "Looking for captions…", async target => {
  await chrome.scripting.executeScript({target, files: ["core.js"]});
  const [frame] = await chrome.scripting.executeScript({target, files: ["content.js"]});
  if (frame?.result?.ok) return zh ? "Koe 已打开，请在视频面板中选择语言。" : "Koe is open. Choose languages in the video panel.";
  return frame?.result?.reason || (zh ? "请在播放器里开启字幕再试。" : "Turn on captions in the player and try again.");
}));

stop.addEventListener("click", () => onTab(zh ? "正在停止 Koe…" : "Stopping Koe…", async target => {
  const [frame] = await chrome.scripting.executeScript({target, func: () => {
    if (!globalThis.KoeNativeSession) return false;
    globalThis.KoeNativeSession.stop();
    return true;
  }});
  if (frame?.result) return zh ? "Koe 已停止。" : "Koe stopped.";
  return zh ? "此页没有运行 Koe。" : "Koe isn’t running on this tab.";
}));
