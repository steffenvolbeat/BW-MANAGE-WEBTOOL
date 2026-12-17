// BW-Manage Job Importer – Service Worker (Manifest V3)
chrome.runtime.onInstalled.addListener(() => {
  console.log("[BW-Manage] Browser Extension installiert.");
});

// Ermöglicht dem Popup, Content-Scripts anzufragen
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.action === "ping") {
    sendResponse({ pong: true });
  }
  return false;
});
