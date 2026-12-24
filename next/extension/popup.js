const status=document.querySelector("#status");
const start=document.querySelector("#start");
const stop=document.querySelector("#stop");
async function tabId() {
  const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
  if (!tab?.id) throw new Error("Open a video tab first.");
  return tab.id;
}
start.addEventListener("click",async()=>{
  start.disabled=true;
  try {
    const id=await tabId();
    await chrome.scripting.executeScript({target:{tabId:id},files:["core.js"]});
    const [result]=await chrome.scripting.executeScript({target:{tabId:id},files:["content.js"]});
    status.textContent=result?.result?.ok ? "Koe is open. Choose languages over your video." : result?.result?.reason || "No supported subtitles found.";
  } catch { status.textContent="This page cannot be accessed. Try a normal video tab."; }
  finally {start.disabled=false;}
});
stop.addEventListener("click", async()=>{
  try { const id=await tabId(); await chrome.scripting.executeScript({target:{tabId:id},func:()=>globalThis.KoeNativeSession?.stop()});status.textContent="Koe stopped."; }
  catch {status.textContent="No accessible tab.";}
});
