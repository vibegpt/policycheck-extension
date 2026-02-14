/**
 * PolicyCheck Bridge Script (ISOLATED world)
 * 
 * Relays messages between the MAIN world content script
 * and the extension's background service worker.
 */

window.addEventListener('message', (event) => {
  if (event.source !== window) return;

  if (event.data?.type === 'POLICYCHECK_STATUS') {
    chrome.runtime.sendMessage(event.data);
  }

  if (event.data?.type === 'POLICYCHECK_RESULT') {
    chrome.runtime.sendMessage(event.data);
  }
});

// Listen for custom events from the MAIN world tool execution
window.addEventListener('policycheck-result', (event) => {
  chrome.runtime.sendMessage({
    type: 'POLICYCHECK_RESULT',
    data: event.detail,
  });
});
