// ─── Offscreen document for persistent audio playback ───
let offscreenCreating = null;

async function ensureOffscreenDocument() {
  // Check if offscreen document already exists
  const existingContexts = await chrome.runtime.getContexts({
    contextTypes: ['OFFSCREEN_DOCUMENT'],
    documentUrls: [chrome.runtime.getURL('extension/offscreen.html')]
  });

  if (existingContexts.length > 0) {
    return; // Already exists
  }

  // Prevent race conditions when creating
  if (offscreenCreating) {
    await offscreenCreating;
    return;
  }

  offscreenCreating = chrome.offscreen.createDocument({
    url: 'extension/offscreen.html',
    reasons: ['AUDIO_PLAYBACK'],
    justification: 'Play ambient focus sounds that persist across page navigations'
  });

  await offscreenCreating;
  offscreenCreating = null;
  console.log('Offscreen audio document created');
}

// Forward audio control messages from popup/content to offscreen document
async function sendAudioCommand(command) {
  await ensureOffscreenDocument();
  return chrome.runtime.sendMessage({ ...command, target: 'offscreen-audio' });
}

// Handle extension icon click - open draggable panel on current page
chrome.action.onClicked.addListener(async (tab) => {
  console.log('Extension icon clicked, opening panel on tab:', tab.id);

  // Send message to content script to open the panel
  try {
    await chrome.tabs.sendMessage(tab.id, { action: 'openPanel' });
    console.log('Message sent to content script');
  } catch (error) {
    console.log('Could not send message to content script:', error);
    // If content script isn't ready or page doesn't match, inject it
    try {
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: ['content/content.js']
      });
      // Wait a bit then send message
      setTimeout(async () => {
        try {
          await chrome.tabs.sendMessage(tab.id, { action: 'openPanel' });
        } catch (e) {
          console.log('Still could not open panel:', e);
        }
      }, 500);
    } catch (injectError) {
      console.log('Could not inject content script:', injectError);
    }
  }
});

chrome.runtime.onInstalled.addListener(() => {
  console.log('Canvas ADHD Extension installed');

  // Create alarm for daily reminders
  chrome.alarms.create('dailyReminder', {
    delayInMinutes: 1,
    periodInMinutes: 1440 // Once per day
  });

  // Re-inject content script into already-open Canvas tabs (important after reload/update)
  reinjectIntoMatchingTabs().catch(err => console.log('Reinject failed:', err));
});

// Also try reinject on browser startup (covers service worker restarts)
chrome.runtime.onStartup?.addListener(() => {
  reinjectIntoMatchingTabs().catch(err => console.log('Reinject failed on startup:', err));
});

async function reinjectIntoMatchingTabs() {
  if (!chrome.tabs?.query || !chrome.scripting?.executeScript) return;

  const tabs = await chrome.tabs.query({});
  const isMatchingUrl = (url = '') => {
    return url.startsWith('http://') || url.startsWith('https://');
  };

  const matching = tabs.filter(t => t.id && t.url && isMatchingUrl(t.url));
  for (const tab of matching) {
    try {
      // Ensure CSS is present
      if (chrome.scripting.insertCSS) {
        await chrome.scripting.insertCSS({
          target: { tabId: tab.id },
          files: ['content/focus.css']
        });
      }

      // Re-run the content script (it will re-create/replace the Focus button)
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: ['content/content.js']
      });
    } catch (e) {
      // Some chrome:// or restricted pages will fail—ignore
      console.log('Could not reinject into tab', tab.id, e);
    }
  }
}

// Handle alarms
chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === 'dailyReminder') {
    const settings = await chrome.storage.sync.get(['dueDateReminders', 'smartReminders']);

    if (settings.dueDateReminders || settings.smartReminders) {
      chrome.notifications.create({
        type: 'basic',
        iconUrl: 'icons/icon48.png',
        title: 'Canvas ADHD Helper',
        message: 'Don\'t forget to check your assignments! 📚',
        priority: 1
      });
    }
  }
});

// Listen for messages from content script
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  // Skip messages targeted at the offscreen document
  if (request.target === 'offscreen-audio') return;

  // ─── Audio control messages from popup/extension.js ───
  if (request.action === 'audioControl') {
    (async () => {
      try {
        const result = await sendAudioCommand(request.command);
        sendResponse(result);
      } catch (err) {
        console.error('Audio control error:', err);
        sendResponse({ success: false, error: err.message });
      }
    })();
    return true; // async
  }

  if (request.action === 'notification') {
    chrome.notifications.create({
      type: 'basic',
      iconUrl: 'icons/icon48.png',
      title: request.title,
      message: request.message,
      priority: 1
    });
  }

  if (request.action === 'openDashboard') {
    // Open dashboard in new tab
    chrome.tabs.create({
      url: chrome.runtime.getURL('extension/dashboard.html')
    });
    sendResponse({ success: true });
  }

  if (request.action === 'loginSuccess') {
    console.log('Background: Login success reported');
  }

  if (request.action === 'openExtension') {
    // Open extension in a small popup window (like the extension popup)
    try {
      const url = chrome.runtime.getURL('extension/extension.html');
      console.log('Background: Opening extension popup at', url);

      chrome.windows.create({
        url: url,
        type: 'popup',
        width: 420,
        height: 600,
        focused: true
      }, (window) => {
        if (chrome.runtime.lastError) {
          console.error('Background: Error creating popup:', chrome.runtime.lastError);
          // Fallback to tab if popup fails
          chrome.tabs.create({
            url: url
          }, (tab) => {
            if (chrome.runtime.lastError) {
              sendResponse({ success: false, error: chrome.runtime.lastError.message });
            } else {
              sendResponse({ success: true, tabId: tab.id, type: 'tab' });
            }
          });
        } else {
          console.log('Background: Extension popup opened successfully');
          sendResponse({ success: true, windowId: window.id, type: 'popup' });
        }
      });
      return true; // Keep channel open for async response
    } catch (error) {
      console.error('Background: Exception:', error);
      sendResponse({ success: false, error: error.message });
      return true;
    }
  }

  if (request.action === 'summarizePageToServer') {
    (async () => {
      try {
        console.log('Background: Received summarize request');

        // CHECK AUTH
        const storage = await chrome.storage.sync.get(['accessToken']);
        const token = storage.accessToken;

        if (!token) {
          console.warn('Background: No access token found. Opening login...');
          chrome.tabs.create({ url: chrome.runtime.getURL('extension/login.html') });
          sendResponse({ success: false, error: 'Auth required. Please log in.' });
          return;
        }

        const formData = new FormData();
        // Create a blob from the HTML string
        const blob = new Blob([request.html], { type: 'text/html' });
        formData.append('file', blob, 'page_summary.html');
        formData.append('url', request.url);

        // API URL
        const apiUrl = 'https://gateway.delightfulhill-32f3d4b4.eastus.azurecontainerapps.io/api/summarize';

        const response = await fetch(apiUrl, {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${token}`
          },
          body: formData
        });

        if (response.status === 401 || response.status === 403) {
          console.warn('Background: Token invalid or expired. Opening login...');
          chrome.tabs.create({ url: chrome.runtime.getURL('extension/login.html') });
          throw new Error('Authentication expired. Please log in again.');
        }

        if (!response.ok) throw new Error(`Server status: ${response.status}`);
        const result = await response.json();

        console.log('Background: Upload success', result);
        sendResponse({ success: true, result });

        // Start polling if we got a UUID
        if (result.uuid) {
          console.log('Background: Starting polling for UUID', result.uuid);
          // Pass the tab ID so we can send logs back to the page console
          pollForSummary(result.uuid, sender?.tab?.id, token);
        }

      } catch (error) {
        console.error('Background: Upload failed', error);
        sendResponse({ success: false, error: error.toString() });

        chrome.notifications.create({
          type: 'basic',
          iconUrl: 'icons/icon48.png',
          title: 'Upload Failed',
          message: error.message || 'Could not connect to Gateway.',
          priority: 1
        });
      }
    })();
    return true; // Keep channel open
  }

  return true; // Keep channel open for async responses
});

async function pollForSummary(uuid, tabId, token) {
  // POLLING URL
  const pollUrl = `https://gateway.delightfulhill-32f3d4b4.eastus.azurecontainerapps.io/user/summarize/${uuid}`;
  const maxAttempts = 30; // 1 minute (assuming 2s interval)

  const logToTab = (status, data) => {
    const msg = {
      action: 'pollingStatus',
      status: status,
      data: data
    };

    // Send to the content script/tab that initiated it
    if (tabId) {
      chrome.tabs.sendMessage(tabId, msg).catch(() => { });
    }

    // Also send to the runtime (popup) if it's open
    chrome.runtime.sendMessage(msg).catch(() => {
      // Expected error if popup is closed
    });
  };

  logToTab('started', { uuid, url: pollUrl });
  console.log(`Background: Starting poll loop for ${pollUrl}`);

  for (let i = 0; i < maxAttempts; i++) {
    try {
      console.log(`Background: Polling attempt ${i + 1}/${maxAttempts} for UUID: ${uuid}`);

      const response = await fetch(pollUrl, {
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });
      console.log(`Background: Poll response status: ${response.status}`);

      if (!response.ok) {
        const errorText = await response.text();
        console.warn(`Background: Polling failed with status ${response.status}: ${errorText}`);

        if (response.status === 401) {
          logToTab('error', { error: 'Auth expired during polling' });
          return;
        }

        logToTab('retrying', { attempt: i + 1, error: `Status ${response.status}` });
        // throw new Error(`Polling status: ${response.status}`); // Don't throw, just retry
      } else {

        const text = await response.text();
        // console.log('Background: Poll response text:', text.substring(0, 100) + '...');

        let data;
        try {
          data = JSON.parse(text);
        } catch (e) {
          console.error('Background: JSON parse error:', e);
          throw e;
        }

        if (data.isReady) {
          console.log('Summary Ready:', data.documentContent ? data.documentContent.substring(0, 50) + '...' : 'No content?');
          logToTab('complete', { content: data.documentContent });

          // Notify user
          chrome.notifications.create({
            type: 'basic',
            iconUrl: 'icons/icon48.png',
            title: 'Summary Ready! 🚀',
            message: 'Your document summary is ready.',
            priority: 2
          });

          // Save to storage for popup to display
          chrome.storage.local.set({
            lastSummary: {
              uuid: uuid,
              content: data.documentContent,
              timestamp: Date.now()
            }
          });

          return;
        } else {
          console.log('Background: Summary not ready yet.');
          logToTab('waiting', { attempt: i + 1 });
        }
      }

      // Wait 2 seconds before next attempt
      await new Promise(resolve => setTimeout(resolve, 2000));

    } catch (error) {
      console.error('Background: Polling error:', error);
      logToTab('error_retrying', { error: error.toString() });
      // Wait longer on error
      await new Promise(resolve => setTimeout(resolve, 5000));
    }
  }

  // Timeout
  console.warn('Background: Polling timed out after max attempts.');
  logToTab('timeout', {});
  chrome.notifications.create({
    type: 'basic',
    iconUrl: 'icons/icon48.png',
    title: 'Summary Timeout',
    message: 'The summary took too long to generate.',
    priority: 1
  });
}