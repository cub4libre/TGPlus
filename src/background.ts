chrome.runtime.onInstalled.addListener((details) => {
  if (details.reason === 'install') {
    chrome.storage.local.set({
      installTime: Math.floor(Date.now() / 1000),
      version: chrome.runtime.getManifest().version,
    });
  }
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type === 'OPEN_STANDALONE_WINDOW') {
    chrome.windows.create(
      {
        url: chrome.runtime.getURL('popup.html?window=1'),
        type: 'popup',
        width: 760,
        height: 640,
        focused: true,
      },
      (win) => {
        sendResponse({ ok: true, windowId: win?.id });
      }
    );
    return true;
  }
  return false;
});
