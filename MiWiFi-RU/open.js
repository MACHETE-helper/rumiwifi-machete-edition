// The fragment identifies a browser tab. No page URL or router token is copied.
async function openEditor(tab) {
  if (typeof tab.id !== "number") return;
  const url = chrome.runtime.getURL("panel.html") + "#" + tab.id;
  const current = (await chrome.runtime.getContexts({contextTypes:["TAB"]}))
    .find(c => c.documentUrl === url);
  if (current) {
    await chrome.tabs.update(current.tabId, { active: true });
    await chrome.windows.update(current.windowId, { focused: true });
  } else {
    await chrome.tabs.create({url, openerTabId: tab.id});
  }
}
chrome.action.onClicked.addListener(openEditor);
