/**
 * PolicyCheck Background Service Worker
 * Handles badge updates and communication between content script and popup.
 */

// Listen for messages from content scripts (via ISOLATED world bridge)
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'POLICYCHECK_STATUS') {
    const tabId = sender.tab?.id;
    if (!tabId) return;

    if (message.registered) {
      // Green badge — tool registered
      chrome.action.setBadgeBackgroundColor({ color: '#00d2a0', tabId });
      chrome.action.setBadgeText({ text: '✓', tabId });
      chrome.action.setTitle({
        title: 'PolicyCheck: Trust verification active on this page',
        tabId,
      });
    } else if (message.isEcommerce) {
      // Yellow badge — e-commerce detected but WebMCP not available
      chrome.action.setBadgeBackgroundColor({ color: '#ffc845', tabId });
      chrome.action.setBadgeText({ text: '!', tabId });
      chrome.action.setTitle({
        title: 'PolicyCheck: E-commerce detected, but WebMCP not available',
        tabId,
      });
    }

    // Store status for popup
    chrome.storage.session.set({
      [`tab_${tabId}`]: {
        registered: message.registered,
        isEcommerce: message.isEcommerce,
        hasWebMCP: message.hasWebMCP,
        url: message.url,
        timestamp: Date.now(),
      },
    });
  }

  if (message.type === 'POLICYCHECK_RESULT') {
    const tabId = sender.tab?.id;
    if (!tabId) return;

    const riskLevel = message.data?.risk_level || 'unknown';
    const colors = {
      low: '#00d2a0',
      medium: '#ffc845',
      high: '#ff6b6b',
      critical: '#ff0000',
    };

    chrome.action.setBadgeBackgroundColor({
      color: colors[riskLevel] || '#6c5ce7',
      tabId,
    });

    const factorCount = message.data?.risk_factors?.length || 0;
    chrome.action.setBadgeText({
      text: factorCount > 0 ? String(factorCount) : '✓',
      tabId,
    });

    // Store result for popup
    chrome.storage.session.set({
      [`result_${tabId}`]: {
        ...message.data,
        timestamp: Date.now(),
      },
    });
  }

  return true;
});

// Clear badge when navigating to new page
chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.status === 'loading') {
    chrome.action.setBadgeText({ text: '', tabId });
    chrome.storage.session.remove([`tab_${tabId}`, `result_${tabId}`]);
  }
});
