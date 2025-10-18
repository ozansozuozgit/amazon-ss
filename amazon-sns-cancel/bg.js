// bg.js - Background service worker for Amazon S&S cancellation queue management
const KEY = {
  ACTIVE: 'sns_active',
  QUEUE: 'sns_queue',
  INDEX: 'sns_index',
  SKIP: 'sns_skip',       // URLs to keep (don't cancel)
  REASON: 'sns_reason'    // preferred reason label
};

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg?.type === 'sns:setQueue') {
    chrome.storage.local.set({
      [KEY.QUEUE]: msg.queue,
      [KEY.INDEX]: 0,
      [KEY.SKIP]: msg.skip || [],
      [KEY.ACTIVE]: true
    }, () => sendResponse({ ok: true }));
    return true;
  }

  if (msg?.type === 'sns:getState') {
    chrome.storage.local.get(Object.values(KEY), (st) => sendResponse(st));
    return true;
  }

  if (msg?.type === 'sns:stop') {
    chrome.storage.local.set({ [KEY.ACTIVE]: false }, () => sendResponse({ ok: true }));
    return true;
  }

  if (msg?.type === 'sns:setReason') {
    chrome.storage.local.set({ [KEY.REASON]: msg.reason }, () => sendResponse({ ok: true }));
    return true;
  }

  if (msg?.type === 'sns:advance') {
    chrome.storage.local.get(Object.values(KEY), async (st) => {
      try {
        const queue = (st[KEY.QUEUE] || []).filter(u => !(st[KEY.SKIP] || []).includes(u));
        let idx = (st[KEY.INDEX] ?? 0) + 1;

        console.log(`SNS BG: Advancing from index ${st[KEY.INDEX] ?? 0} to ${idx}, queue length: ${queue.length}`);

        if (idx >= queue.length) {
          console.log('SNS BG: All items processed, stopping');
          chrome.storage.local.set({ [KEY.ACTIVE]: false }, async () => {
            try {
              await chrome.notifications.create({
                type: 'basic',
                iconUrl: 'icons/128.png',
                title: 'Amazon S&S',
                message: `All cancellations processed. Completed ${queue.length} items.`
              });
              console.log('SNS BG: Completion notification sent');
            } catch (error) {
              console.error('SNS BG: Failed to send notification:', error);
            }
          });
        } else {
          console.log(`SNS BG: Navigating to next URL: ${queue[idx]}`);
          chrome.storage.local.set({ [KEY.INDEX]: idx }, async () => {
            try {
              // Use sender.tab.id if available, otherwise find the active tab
              const tabId = sender?.tab?.id;
              if (tabId) {
                await chrome.tabs.update(tabId, { url: queue[idx] });
                console.log(`SNS BG: Updated tab ${tabId} to ${queue[idx]}`);
              } else {
                // Fallback: find Amazon tabs or create new navigation
                const amazonTabs = await chrome.tabs.query({ url: "https://www.amazon.com/*" });
                if (amazonTabs.length > 0) {
                  await chrome.tabs.update(amazonTabs[0].id, { url: queue[idx], active: true });
                  console.log(`SNS BG: Updated Amazon tab ${amazonTabs[0].id} to ${queue[idx]}`);
                } else {
                  // Last resort: create new tab
                  await chrome.tabs.create({ url: queue[idx] });
                  console.log(`SNS BG: Created new tab for ${queue[idx]}`);
                }
              }
            } catch (error) {
              console.error('SNS BG: Failed to navigate to next URL:', error);
            }
          });
        }
        sendResponse({ ok: true });
      } catch (error) {
        console.error('SNS BG: Error in advance handler:', error);
        sendResponse({ ok: false, error: error.message });
      }
    });
    return true;
  }
});
