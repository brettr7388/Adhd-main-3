/**
 * Focus Mode Extension
 * Clean, Calm, ADHD-Friendly
 */

const GATEWAY_URL = 'https://gateway.delightfulhill-32f3d4b4.eastus.azurecontainerapps.io';
const ALLOWED_ORIGINS = new Set([
  'http://localhost:5046',
  GATEWAY_URL
]);

document.addEventListener('DOMContentLoaded', async () => {
  const { accessToken } = await chrome.storage.sync.get(['accessToken']);

  if (accessToken) {
    bootExtension();
  } else {
    showScreen('login');
    initializeLogin();
  }
});

function bootExtension() {
  showScreen('main');
  initializeNavigation();
  initializeFocusToggle();
  initializeSettings();
  initializeAssignments();
  loadSavedState();
}

/**
 * Login flow — runs inside the same extension.html page
 */
function initializeLogin() {
  const loginBtn = document.getElementById('login-btn');
  const statusEl = document.getElementById('login-status');

  window.addEventListener('message', async (event) => {
    if (!ALLOWED_ORIGINS.has(event.origin)) return;

    if (event.data?.type === 'oauth_result' && (event.data.accessToken || event.data.token)) {
      const token = event.data.accessToken || event.data.token;

      try {
        await chrome.storage.sync.set({
          accessToken: token,
          refreshToken: event.data.refreshToken,
          accessTokenExpiresIn: event.data.accessTokenExpiresIn,
          refreshTokenExpiresIn: event.data.refreshTokenExpiresIn,
          issueTimeInUnix: event.data.issueTimeInUnix,
          loginTimestamp: Date.now()
        });

        if (statusEl) {
          statusEl.textContent = 'Login successful!';
          statusEl.className = 'login-status success';
        }

        chrome.runtime.sendMessage({ action: 'loginSuccess' });

        setTimeout(() => bootExtension(), 600);
      } catch (e) {
        console.error('Storage error:', e);
        if (statusEl) {
          statusEl.textContent = 'Error saving login state.';
          statusEl.className = 'login-status error';
        }
      }
    }
  });

  if (loginBtn) {
    loginBtn.addEventListener('click', async () => {
      try {
        loginBtn.disabled = true;
        if (statusEl) {
          statusEl.textContent = 'Connecting to Canvas...';
          statusEl.className = 'login-status';
        }

        const resp = await fetch(`${GATEWAY_URL}/login`, {
          method: 'GET',
          headers: { 'Accept': 'application/json' }
        });

        if (!resp.ok) throw new Error(`Request failed: ${resp.status}`);

        const data = await resp.json();
        const width = 600, height = 700;
        const left = (screen.width - width) / 2;
        const top = (screen.height - height) / 2;

        window.open(data.url, 'CanvasLogin',
          `width=${width},height=${height},top=${top},left=${left}`);

        if (statusEl) {
          statusEl.textContent = 'Waiting for login to complete...';
          statusEl.className = 'login-status';
        }
      } catch (error) {
        console.error('Login error:', error);
        if (statusEl) {
          statusEl.textContent = 'Failed to connect. Please try again.';
          statusEl.className = 'login-status error';
        }
        loginBtn.disabled = false;
      }
    });
  }
}

/**
 * Screen Navigation
 */
function initializeNavigation() {
  // Screen buttons
  const btnProgress = document.getElementById('btn-progress');
  if (btnProgress) {
    btnProgress.addEventListener('click', () => showScreen('progress'));
  }

  const btnStats = document.getElementById('btn-stats');
  if (btnStats) {
    btnStats.addEventListener('click', () => showScreen('progress'));
  }

  const btnFeedback = document.getElementById('btn-feedback');
  if (btnFeedback) {
    btnFeedback.addEventListener('click', () => showScreen('feedback'));
  }

  const btnSettings = document.getElementById('btn-settings');
  if (btnSettings) {
    btnSettings.addEventListener('click', () => showScreen('settings'));
  }

  // Back buttons
  document.querySelectorAll('[data-back]').forEach(btn => {
    btn.addEventListener('click', () => showScreen('main'));
  });

  // Dashboard button
  const btnDashboard = document.getElementById('btn-dashboard');
  if (btnDashboard) {
    btnDashboard.addEventListener('click', () => {
      try {
        // Open the dashboard HTML page (path relative to extension root)
        chrome.tabs.create({ url: chrome.runtime.getURL('extension/dashboard.html') });
      } catch (e) {
        console.log('Could not open dashboard:', e);
        // Fallback: open Canvas login
        chrome.tabs.create({ url: 'https://www.instructure.com/canvas/login' });
      }
    });
  }

  // Summarize button
  const btnSummarize = document.getElementById('btn-summarize');
  if (btnSummarize) {
    btnSummarize.addEventListener('click', async () => {
      showScreen('summary');
      setSummaryState('loading', 'Analyzing page content...');
      sendToContentScript({ action: 'summarizePage' });
    });
  }

  // Copy Summary button
  const btnCopy = document.getElementById('btn-copy-summary');
  if (btnCopy) {
    btnCopy.addEventListener('click', () => {
      const text = document.getElementById('summary-text').innerText;
      navigator.clipboard.writeText(text);
      btnCopy.textContent = 'Copied!';
      setTimeout(() => btnCopy.textContent = 'Copy', 2000);
    });
  }

  // Canvas button
  const btnCanvas = document.getElementById('btn-canvas');
  if (btnCanvas) {
    btnCanvas.addEventListener('click', () => {
      chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        if (tabs[0]) window.close();
      });
    });
  }

  // Feedback submit
  const btnSubmitFeedback = document.getElementById('btn-submit-feedback');
  if (btnSubmitFeedback) {
    btnSubmitFeedback.addEventListener('click', handleFeedbackSubmit);
  }

  // Logout button
  const btnLogout = document.getElementById('btn-logout');
  if (btnLogout) {
    btnLogout.addEventListener('click', handleLogout);
  }

  // Reset to Default button
  const btnResetDefault = document.getElementById('btn-reset-default');
  if (btnResetDefault) {
    btnResetDefault.addEventListener('click', handleResetToDefault);
  }

  // Font Settings handlers
  initializeFontSettings();

  // Listen for summary updates from background
  chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === 'pollingStatus') {
      if (request.status === 'started') {
        setSummaryState('loading', 'Started processing...');
      }
      if (request.status === 'waiting') {
        setSummaryState('loading', `Thinking... (Attempt ${request.data.attempt})`);
      }
      if (request.status === 'complete') {
        setSummaryState('success', request.data.content);
      }
      if (request.status === 'error') {
        setSummaryState('error');
      }
    }

    if (request.action === 'authRequired') {
      showScreen('login');
      initializeLogin();
    }
  });
}

function showScreen(screenId) {
  document.querySelectorAll('.screen').forEach(screen => {
    screen.classList.remove('active');
  });
  document.getElementById(`screen-${screenId}`)?.classList.add('active');
}

function setSummaryState(state, data) {
  const loading = document.getElementById('summary-loading');
  const content = document.getElementById('summary-content');
  const errorEl = document.getElementById('summary-error');
  const statusText = document.querySelector('.summary-status-text');
  const summaryText = document.getElementById('summary-text');

  // Hide all first
  if (loading) loading.style.display = 'none';
  if (content) content.style.display = 'none';
  if (errorEl) errorEl.style.display = 'none';

  if (state === 'loading') {
    if (loading) loading.style.display = 'flex';
    if (statusText && data) statusText.textContent = data;
  } else if (state === 'success') {
    if (content) content.style.display = 'block';
    if (summaryText) summaryText.innerText = data || 'No summary available.';
  } else if (state === 'error') {
    if (errorEl) errorEl.style.display = 'flex';
  }
}

/**
 * Focus Toggle
 */
function initializeFocusToggle() {
  const toggle = document.getElementById('focus-toggle');
  const focusCard = document.getElementById('focus-card');

  if (!toggle) {
    console.warn('Focus toggle not found');
    return;
  }

  toggle.addEventListener('change', async (e) => {
    const enabled = e.target.checked;

    try {
      await chrome.storage.sync.set({
        focusModeEnabled: enabled,
        sessionStartTime: enabled ? Date.now() : null
      });

      // Get all current settings to send complete state
      const allSettings = await chrome.storage.sync.get(null);

      // Visual feedback
      if (enabled) {
        focusCard?.style.setProperty('border', '2px solid #4a7fd7');
        focusCard?.style.setProperty('background', '#f8faff');
      } else {
        focusCard?.style.removeProperty('border');
        focusCard?.style.removeProperty('background');
        
        // Pause ambient audio when focus mode is turned off
        if (isAudioPlaying) {
          try {
            await sendAudioCommand({ action: 'pause' });
          } catch (e) {
            console.log('Could not pause offscreen audio:', e);
          }
          isAudioPlaying = false;
          const playPauseBtn = document.getElementById('play-pause-btn');
          playPauseBtn?.classList.remove('playing');
          await chrome.storage.sync.set({ isAudioPlaying: false });
        }
      }

      // Notify content script with all settings (content script will
      // apply or revert changes based on focusModeEnabled)
      sendToContentScript({
        action: 'updateSettings',
        settings: {
          ...allSettings,
          focusModeEnabled: enabled,
          sessionStartTime: enabled ? Date.now() : null
        }
      });
    } catch (error) {
      console.error('Error saving focus state:', error);
    }
  });

  // Also make the whole card clickable
  if (focusCard) {
    focusCard.addEventListener('click', (e) => {
      // Don't trigger if clicking the toggle itself
      if (e.target.closest('.toggle') || e.target.closest('input')) return;
      toggle.checked = !toggle.checked;
      toggle.dispatchEvent(new Event('change'));
    });
  }
}

/**
 * Helper: check if focus mode is currently enabled
 */
async function isFocusModeEnabled() {
  const { focusModeEnabled } = await chrome.storage.sync.get(['focusModeEnabled']);
  return focusModeEnabled === true;
}

/**
 * Settings
 */
function initializeSettings() {
  // Theme - save always, only apply to Canvas if focus mode on
  document.querySelectorAll('input[name="theme"]').forEach(radio => {
    radio.addEventListener('change', async (e) => {
      const theme = e.target.value;
      const allSettings = await chrome.storage.sync.get(null);

      // Save theme (always)
      await chrome.storage.sync.set({
        ...allSettings,
        theme: theme,
        colorTheme: theme // Also save as colorTheme for compatibility
      });

      console.log('Theme changed to:', theme);

      // Only apply to Canvas if focus mode is enabled
      if (await isFocusModeEnabled()) {
        const updatedSettings = {
          ...allSettings,
          theme: theme,
          colorTheme: theme
        };

        sendToContentScript({
          action: 'updateSettings',
          settings: updatedSettings
        });
      }
    });
  });

  // Focus options - save always, only apply to Canvas if focus mode on
  document.getElementById('setting-block')?.addEventListener('change', async (e) => {
    await chrome.storage.sync.set({ blockSites: e.target.checked });
    if (await isFocusModeEnabled()) {
      sendToContentScript({ action: 'updateSettings', blockSites: e.target.checked });
    }
  });

  document.getElementById('setting-reminders')?.addEventListener('change', (e) => {
    chrome.storage.sync.set({ dueReminders: e.target.checked });
  });

  document.getElementById('setting-ai')?.addEventListener('change', (e) => {
    chrome.storage.sync.set({ aiBreakdown: e.target.checked });
  });

  // Personalization buttons
  document.getElementById('btn-themes')?.addEventListener('click', () => {
    showScreen('themes');
  });

  document.getElementById('btn-font-size')?.addEventListener('click', () => {
    showScreen('font-settings');
  });

  document.getElementById('btn-music')?.addEventListener('click', () => {
    showScreen('ambient');
    // Re-initialize to ensure button handlers are set up
    initializeAmbientScreen();
  });

  document.getElementById('btn-affirmations')?.addEventListener('click', () => {
    showScreen('affirmations');
  });

  // Initialize new screens
  initializeThemesScreen();
  initializeAmbientScreen();
  initializeAffirmationsScreen();

  // Focus Settings checkboxes - save always, only apply to Canvas if focus mode is on
  document.getElementById('setting-hide-announcements')?.addEventListener('change', async (e) => {
    await chrome.storage.sync.set({ hideAnnouncements: e.target.checked });
    if (await isFocusModeEnabled()) {
      sendToContentScript({ action: 'updateSettings', hideAnnouncements: e.target.checked });
    }
  });

  document.getElementById('setting-hide-quizzes')?.addEventListener('change', async (e) => {
    await chrome.storage.sync.set({ hideQuizzes: e.target.checked });
    if (await isFocusModeEnabled()) {
      sendToContentScript({ action: 'updateSettings', hideQuizzes: e.target.checked });
    }
  });

  document.getElementById('setting-hide-assignments')?.addEventListener('change', async (e) => {
    await chrome.storage.sync.set({ hideAssignments: e.target.checked });
    if (await isFocusModeEnabled()) {
      sendToContentScript({ action: 'updateSettings', hideAssignments: e.target.checked });
    }
  });

  document.getElementById('setting-filter-meetings')?.addEventListener('change', async (e) => {
    await chrome.storage.sync.set({ filterMeetingLinks: e.target.checked });
    if (await isFocusModeEnabled()) {
      sendToContentScript({ action: 'updateSettings', filterMeetingLinks: e.target.checked });
    }
  });

  // Notifications checkboxes - save always, only apply if focus mode is on
  document.getElementById('setting-due-dates')?.addEventListener('change', async (e) => {
    await chrome.storage.sync.set({ dueDates: e.target.checked });
  });

  document.getElementById('setting-smart-reminders')?.addEventListener('change', async (e) => {
    await chrome.storage.sync.set({ smartReminders: e.target.checked });
  });

  document.getElementById('setting-affirmations')?.addEventListener('change', async (e) => {
    await chrome.storage.sync.set({ affirmationsEnabled: e.target.checked });
    if (await isFocusModeEnabled()) {
      sendToContentScript({ 
        action: 'updateSettings', 
        affirmationsEnabled: e.target.checked 
      });
    }
  });

  // Ambient sounds
  document.getElementById('setting-lofi')?.addEventListener('change', (e) => {
    chrome.storage.sync.set({ ambientLofi: e.target.checked });
    if (e.target.checked) {
      document.getElementById('setting-rain').checked = false;
      chrome.storage.sync.set({ ambientRain: false });
    }
  });

  document.getElementById('setting-rain')?.addEventListener('change', (e) => {
    chrome.storage.sync.set({ ambientRain: e.target.checked });
    if (e.target.checked) {
      document.getElementById('setting-lofi').checked = false;
      chrome.storage.sync.set({ ambientLofi: false });
    }
  });

  // Accessibility
  document.getElementById('setting-motion')?.addEventListener('change', (e) => {
    chrome.storage.sync.set({ reduceMotion: e.target.checked });
    document.documentElement.setAttribute('data-motion', e.target.checked ? 'reduced' : 'normal');
  });
}


/**
 * Load saved state
 */
async function loadSavedState() {
  try {
    const settings = await chrome.storage.sync.get([
      'focusModeEnabled',
      'theme',
      'selectedTheme',
      'blockSites',
      'dueReminders',
      'aiBreakdown',
      'ambientLofi',
      'ambientRain',
      'reduceMotion',
      'fontSize',
      'fontColor',
      'assignmentsDone',
      'dayStreak',
      'hideAnnouncements',
      'hideQuizzes',
      'hideAssignments',
      'filterMeetingLinks',
      'dueDates',
      'smartReminders',
      'affirmations'
    ]);
    
    // Apply saved theme immediately
    const newTheme = settings.selectedTheme || 'default';
    applyTheme(newTheme);

    // Focus toggle - load saved state
    const toggle = document.getElementById('focus-toggle');
    const focusCard = document.getElementById('focus-card');
    if (toggle) {
      // Explicitly check if focus mode is enabled (default to false if undefined)
      const isEnabled = settings.focusModeEnabled === true;
      toggle.checked = isEnabled;

      if (isEnabled) {
        focusCard?.style.setProperty('border', '2px solid #4a7fd7');
        focusCard?.style.setProperty('background', '#f8faff');
      } else {
        focusCard?.style.removeProperty('border');
        focusCard?.style.removeProperty('background');
      }

      console.log('Focus toggle loaded. Enabled:', isEnabled);
    }

    // Toggles
    const blockSites = document.getElementById('setting-block');
    if (blockSites) blockSites.checked = settings.blockSites !== false;

    const reminders = document.getElementById('setting-reminders');
    if (reminders) reminders.checked = settings.dueReminders !== false;

    const ai = document.getElementById('setting-ai');
    if (ai) ai.checked = settings.aiBreakdown !== false;

    const lofi = document.getElementById('setting-lofi');
    if (lofi) lofi.checked = settings.ambientLofi || false;

    const rain = document.getElementById('setting-rain');
    if (rain) rain.checked = settings.ambientRain || false;

    const motion = document.getElementById('setting-motion');
    if (motion) motion.checked = settings.reduceMotion || false;

    // Font size
    const fontSlider = document.getElementById('setting-fontsize');
    if (fontSlider && settings.fontSize) {
      fontSlider.value = settings.fontSize;
      document.documentElement.style.setProperty('font-size', `${settings.fontSize}px`);
    }

    // Focus Settings checkboxes
    const hideAnnouncements = document.getElementById('setting-hide-announcements');
    if (hideAnnouncements) hideAnnouncements.checked = settings.hideAnnouncements || false;

    const hideQuizzes = document.getElementById('setting-hide-quizzes');
    if (hideQuizzes) hideQuizzes.checked = settings.hideQuizzes || false;

    const hideAssignments = document.getElementById('setting-hide-assignments');
    if (hideAssignments) hideAssignments.checked = settings.hideAssignments || false;

    const filterMeetings = document.getElementById('setting-filter-meetings');
    if (filterMeetings) filterMeetings.checked = settings.filterMeetingLinks !== false; // Default to true

    // Notifications checkboxes
    const dueDates = document.getElementById('setting-due-dates');
    if (dueDates) dueDates.checked = settings.dueDates !== false; // Default to true

    const smartReminders = document.getElementById('setting-smart-reminders');
    if (smartReminders) smartReminders.checked = settings.smartReminders || false;

    const affirmationsToggle = document.getElementById('setting-affirmations');
    if (affirmationsToggle) affirmationsToggle.checked = settings.affirmationsEnabled === true; // Default to off

    // Stats (mock data for now)
    // In real implementation, fetch from storage or API

  } catch (error) {
    console.error('Error loading state:', error);
  }
}

/**
 * Feedback
 */
function handleFeedbackSubmit() {
  const category = document.getElementById('feedback-category')?.value;
  const message = document.getElementById('feedback-message')?.value;

  if (!message?.trim()) {
    alert('Please enter your feedback');
    return;
  }

  // In real implementation, send to server
  console.log('Feedback:', { category, message });

  // Clear and go back
  document.getElementById('feedback-message').value = '';
  showScreen('main');

  // Show confirmation (could be a toast in full implementation)
  alert('Thank you for your feedback!');
}

/**
 * Font Settings
 */
function initializeFontSettings() {
  // Font color radio buttons - save & preview always, apply to Canvas only if focus mode on
  document.querySelectorAll('input[name="font-color"]').forEach(radio => {
    radio.addEventListener('change', async (e) => {
      const color = e.target.value;
      await chrome.storage.sync.set({ fontColor: color });
      
      // Update visual selection (always)
      document.querySelectorAll('.font-color-circle').forEach(circle => {
        circle.classList.remove('selected');
      });
      e.target.closest('.font-color-option').querySelector('.font-color-circle').classList.add('selected');
      
      updateFontPreview();
      
      // Only apply on Canvas if focus mode is enabled
      if (await isFocusModeEnabled()) {
        const currentSettings = await chrome.storage.sync.get(['fontSize', 'fontColor']);
        sendToContentScript({ 
          action: 'updateSettings', 
          fontColor: color,
          fontSize: currentSettings.fontSize 
        });
      }
    });
  });

  // Font size buttons - save & preview always, apply to Canvas only if focus mode on
  document.querySelectorAll('.font-size-btn').forEach(btn => {
    btn.addEventListener('click', async (e) => {
      // Remove active class from all buttons
      document.querySelectorAll('.font-size-btn').forEach(b => b.classList.remove('active'));
      // Add active class to clicked button
      btn.classList.add('active');
      
      const size = btn.dataset.value;
      await chrome.storage.sync.set({ fontSize: parseInt(size) });
      updateFontPreview();
      
      // Only apply on Canvas if focus mode is enabled
      if (await isFocusModeEnabled()) {
        const currentSettings = await chrome.storage.sync.get(['fontSize', 'fontColor']);
        sendToContentScript({ 
          action: 'updateSettings', 
          fontSize: parseInt(size),
          fontColor: currentSettings.fontColor 
        });
      }
    });
  });

  // Default button - reset to Canvas defaults
  document.getElementById('btn-font-default')?.addEventListener('click', async () => {
    // Remove font settings from storage to reset to Canvas defaults
    await chrome.storage.sync.remove(['fontColor', 'fontSize']);
    
    // Reset UI - font color (select "blue" / original)
    document.querySelectorAll('input[name="font-color"]').forEach(radio => {
      radio.checked = radio.value === 'blue';
    });
    document.querySelectorAll('.font-color-circle').forEach(circle => {
      circle.classList.remove('selected');
    });
    document.querySelector('.font-color-circle.blue')?.classList.add('selected');
    
    // Reset UI - font size (remove active from all)
    document.querySelectorAll('.font-size-btn').forEach(btn => {
      btn.classList.remove('active');
    });
    
    // Reset preview to default appearance
    const preview = document.getElementById('font-live-preview');
    const previewText = preview?.querySelector('.preview-text');
    if (preview && previewText) {
      previewText.style.color = '';
      previewText.style.fontSize = '';
      preview.style.background = '';
      preview.style.color = '';
    }
    
    // Only apply on Canvas if focus mode is enabled
    if (await isFocusModeEnabled()) {
      sendToContentScript({ 
        action: 'updateSettings', 
        fontColor: null,
        fontSize: null
      });
    }
    
    console.log('Font settings reset to Canvas defaults');
  });

  // Footer links
  document.getElementById('btn-font-help')?.addEventListener('click', () => {
    // Could open help screen or external link
    console.log('Help clicked');
  });

  document.getElementById('btn-font-feedback')?.addEventListener('click', () => {
    showScreen('feedback');
  });

  // Load saved font settings
  loadFontSettings();
}

function updateFontPreview() {
  const preview = document.getElementById('font-live-preview');
  const previewText = preview?.querySelector('.preview-text');
  if (!preview || !previewText) return;

  const colorRadio = document.querySelector('input[name="font-color"]:checked');
  const sizeBtn = document.querySelector('.font-size-btn.active');
  
  if (colorRadio) {
    const color = colorRadio.value;
    if (color === 'white') {
      previewText.style.color = '#ffffff';
      preview.style.background = '#1e293b';
    } else if (color === 'black') {
      previewText.style.color = '#000000';
      preview.style.background = '#ffffff';
    } else {
      // "blue" / original - Canvas default colors
      previewText.style.color = '#2d3b45';
      preview.style.background = '#f5f5f5';
    }
  }
  
  if (sizeBtn) {
    const size = sizeBtn.dataset.value;
    previewText.style.fontSize = `${size}px`;
  }
}

async function loadFontSettings() {
  try {
    const settings = await chrome.storage.sync.get(['fontColor', 'fontSize']);
    
    // Load font color - default to "blue" (original) if not set
    const fontColor = settings.fontColor || 'blue';
    const colorRadio = document.querySelector(`input[name="font-color"][value="${fontColor}"]`);
    if (colorRadio) {
      colorRadio.checked = true;
      // Update visual selection
      document.querySelectorAll('.font-color-circle').forEach(circle => {
        circle.classList.remove('selected');
      });
      colorRadio.closest('.font-color-option').querySelector('.font-color-circle').classList.add('selected');
    }
    
    // Load font size
    if (settings.fontSize) {
      const sizeBtn = document.querySelector(`.font-size-btn[data-value="${settings.fontSize}"]`);
      if (sizeBtn) {
        document.querySelectorAll('.font-size-btn').forEach(btn => btn.classList.remove('active'));
        sizeBtn.classList.add('active');
      }
    }
    
    updateFontPreview();
  } catch (error) {
    console.error('Error loading font settings:', error);
  }
}

/**
 * Themes Screen
 */
function initializeThemesScreen() {
  const themeCards = document.querySelectorAll('.theme-card');
  
  themeCards.forEach(card => {
    card.addEventListener('click', async () => {
      // Remove selected from all
      themeCards.forEach(c => c.classList.remove('selected'));
      // Add selected to clicked
      card.classList.add('selected');
      
      const theme = card.dataset.theme;
      
      // Apply theme to extension popup immediately (always)
      applyTheme(theme);
      
      // Save to storage (always)
      await chrome.storage.sync.set({ selectedTheme: theme });
      
      // Always send to content script so the panel header color updates.
      // The content script will only apply Canvas-wide theme changes
      // if focus mode is enabled.
      sendToContentScript({ 
        action: 'applyTheme', 
        theme: theme 
      });
    });
  });
  
  // Load saved theme
  loadThemesSettings();
}

function applyTheme(theme) {
  // Apply theme to the document
  document.documentElement.setAttribute('data-theme', theme);
  document.body.setAttribute('data-theme', theme);
  console.log('Theme applied:', theme);
}

async function loadThemesSettings() {
  try {
    const settings = await chrome.storage.sync.get(['selectedTheme']);
    const theme = settings.selectedTheme || 'default';
    
    // Apply theme on load
    applyTheme(theme);
    
    // Update UI to show selected theme
    const themeCard = document.querySelector(`.theme-card[data-theme="${theme}"]`);
    if (themeCard) {
      document.querySelectorAll('.theme-card').forEach(c => c.classList.remove('selected'));
      themeCard.classList.add('selected');
    }
  } catch (error) {
    console.error('Error loading themes settings:', error);
  }
}

/**
 * Ambient Sound Screen
 * Audio playback is delegated to a persistent offscreen document via the
 * background service worker so that music keeps playing across page navigations.
 */
let isAudioPlaying = false;

// Store sound file mappings and names at module level
const soundFiles = {
  rainfall: chrome.runtime.getURL('extension/audio/rain.mp3'),
  whitenoise: chrome.runtime.getURL('extension/audio/whitenoise.mp3')
};

const soundNames = {
  rainfall: 'Rainfall',
  whitenoise: 'White Noise'
};

// Play/pause button click handler (defined once to avoid duplicate listeners)
let playPauseHandler = null;
let soundCardHandlers = new Map();

/**
 * Send an audio command to the offscreen document via the background script.
 * Returns the response from the offscreen document.
 */
async function sendAudioCommand(command) {
  return chrome.runtime.sendMessage({ action: 'audioControl', command });
}

function initializeAmbientScreen() {
  const soundCards = document.querySelectorAll('.sound-card');
  const playPauseBtn = document.getElementById('play-pause-btn');
  const volumeSlider = document.getElementById('volume-slider');
  
  // Sound card selection - use data attribute to track if handler is attached
  soundCards.forEach(card => {
    // Skip if already initialized
    if (card.dataset.initialized === 'true') {
      return;
    }
    
    const handler = async () => {
      // Remove selected from all
      document.querySelectorAll('.sound-card').forEach(c => c.classList.remove('selected'));
      // Add selected to clicked
      card.classList.add('selected');
      
      const sound = card.dataset.sound;
      await chrome.storage.sync.set({ selectedSound: sound });
      
      // Update preview text
      const previewText = document.getElementById('playing-sound-name');
      if (previewText) {
        previewText.textContent = soundNames[sound] || sound;
      }
      
      // Tell the offscreen document to switch sound
      if (soundFiles[sound]) {
        await sendAudioCommand({
          action: 'setSound',
          src: soundFiles[sound],
          soundKey: sound
        });
      }
      
      if (await isFocusModeEnabled()) {
        sendToContentScript({ 
          action: 'updateSettings', 
          selectedSound: sound 
        });
      }
    };
    
    card.addEventListener('click', handler);
    soundCardHandlers.set(card, handler);
    card.dataset.initialized = 'true';
  });
  
  // Play/Pause button - remove old listener if exists, then add new one
  if (playPauseBtn) {
    // Remove existing listener if it exists
    if (playPauseHandler) {
      playPauseBtn.removeEventListener('click', playPauseHandler);
    }
    
    // Create new handler
    playPauseHandler = async () => {
      try {
        // Only allow play/pause when focus mode is enabled
        if (!(await isFocusModeEnabled())) {
          console.log('Focus mode is off - ambient sound disabled');
          return;
        }
        
        const settings = await chrome.storage.sync.get(['selectedSound', 'soundVolume']);
        const sound = settings.selectedSound || 'rainfall';
        const volume = settings.soundVolume !== undefined ? settings.soundVolume : 50;
        
        if (isAudioPlaying) {
          // Pause
          const result = await sendAudioCommand({ action: 'pause' });
          if (result && result.success !== false) {
            isAudioPlaying = false;
            playPauseBtn.classList.remove('playing');
            await chrome.storage.sync.set({ isAudioPlaying: false });
          }
        } else {
          // Play
          const result = await sendAudioCommand({
            action: 'play',
            src: soundFiles[sound],
            soundKey: sound,
            volume: volume
          });
          if (result && result.success !== false) {
            isAudioPlaying = true;
            playPauseBtn.classList.add('playing');
            await chrome.storage.sync.set({ isAudioPlaying: true });
          } else {
            throw new Error(result?.error || 'Failed to play audio');
          }
        }
      } catch (e) {
        console.error('Play/pause error:', e);
        // Reset state on error
        isAudioPlaying = false;
        playPauseBtn.classList.remove('playing');
        alert('Failed to play audio. Please check if the audio files are available.');
      }
    };
    
    // Add the new listener
    playPauseBtn.addEventListener('click', playPauseHandler);
  }
  
  // Volume slider
  volumeSlider?.addEventListener('input', async (e) => {
    const volume = e.target.value;
    await chrome.storage.sync.set({ soundVolume: parseInt(volume) });
    
    // Update audio volume in real-time via offscreen document
    await sendAudioCommand({ action: 'setVolume', volume: parseInt(volume) });
  });
  
  // Load saved sound settings
  loadAmbientSettings();
}

async function loadAmbientSettings() {
  try {
    const settings = await chrome.storage.sync.get(['selectedSound', 'soundVolume', 'isAudioPlaying']);
    const sound = settings.selectedSound || 'rainfall';
    const volume = settings.soundVolume !== undefined ? settings.soundVolume : 50;
    
    const soundCard = document.querySelector(`.sound-card[data-sound="${sound}"]`);
    if (soundCard) {
      document.querySelectorAll('.sound-card').forEach(c => c.classList.remove('selected'));
      soundCard.classList.add('selected');
    }
    
    // Update preview text
    const previewText = document.getElementById('playing-sound-name');
    if (previewText) {
      previewText.textContent = soundNames[sound] || sound;
    }
    
    const volumeSlider = document.getElementById('volume-slider');
    if (volumeSlider) {
      volumeSlider.value = volume;
    }

    // Ask the offscreen document for the real playback status
    // (it may still be playing from before)
    const playPauseBtn = document.getElementById('play-pause-btn');
    try {
      const status = await sendAudioCommand({ action: 'getStatus' });
      if (status && status.playing) {
        isAudioPlaying = true;
        playPauseBtn?.classList.add('playing');
      } else {
        isAudioPlaying = false;
        playPauseBtn?.classList.remove('playing');
      }
    } catch (e) {
      // Offscreen doc may not exist yet, fall back to stored state
      console.log('Could not query offscreen audio status:', e);
      isAudioPlaying = false;
      playPauseBtn?.classList.remove('playing');
    }
  } catch (error) {
    console.error('Error loading ambient settings:', error);
  }
}

/**
 * Affirmations Screen
 */
function initializeAffirmationsScreen() {
  const affirmationCards = document.querySelectorAll('.affirmation-card');
  
  // Category selection - save & preview always, apply to Canvas only if focus mode on
  affirmationCards.forEach(card => {
    card.addEventListener('click', async () => {
      // Remove selected from all
      affirmationCards.forEach(c => c.classList.remove('selected'));
      // Add selected to clicked
      card.classList.add('selected');
      
      const category = card.dataset.category;
      await chrome.storage.sync.set({ affirmationCategory: category });

      // Clear cached daily affirmation so a new one generates
      await chrome.storage.local.remove('dailyAffirmation');

      // Always update preview in extension popup
      updateAffirmationPreview(category);

      // Only push to Canvas if focus mode is enabled
      if (await isFocusModeEnabled()) {
        sendToContentScript({ action: 'refreshAffirmation' });
      }
    });
  });
  
  // Load saved affirmations settings
  loadAffirmationsSettings();
}

const affirmationQuotes = {
  motivation: {
    quote: '"The only way to do great work is to love what you do."',
    source: 'MOTIVATION PACK'
  },
  productivity: {
    quote: '"I am capable of achieving everything I set my mind to today."',
    source: 'PRODUCTIVITY PACK'
  },
  selfcare: {
    quote: '"I deserve rest, peace, and all things wonderful."',
    source: 'SELF-CARE PACK'
  },
  confidence: {
    quote: '"I believe in my abilities and express my true self with ease."',
    source: 'CONFIDENCE PACK'
  },
  gratitude: {
    quote: '"I am thankful for the abundance that flows into my life."',
    source: 'GRATITUDE PACK'
  },
  dailyzen: {
    quote: '"In this moment, I am exactly where I need to be."',
    source: 'DAILY ZEN PACK'
  }
};

function updateAffirmationPreview(category) {
  const quoteText = document.getElementById('affirmation-quote-text');
  const quoteSource = document.querySelector('.quote-source');
  
  if (quoteText && affirmationQuotes[category]) {
    quoteText.textContent = affirmationQuotes[category].quote;
  }
  if (quoteSource && affirmationQuotes[category]) {
    quoteSource.textContent = '— ' + affirmationQuotes[category].source;
  }
}

async function loadAffirmationsSettings() {
  try {
    const settings = await chrome.storage.sync.get(['affirmationCategory', 'affirmationsEnabled']);
    const category = settings.affirmationCategory || 'productivity';
    
    const affirmationCard = document.querySelector(`.affirmation-card[data-category="${category}"]`);
    if (affirmationCard) {
      document.querySelectorAll('.affirmation-card').forEach(c => c.classList.remove('selected'));
      affirmationCard.classList.add('selected');
    }
    
    updateAffirmationPreview(category);
  } catch (error) {
    console.error('Error loading affirmations settings:', error);
  }
}

/**
 * Reset to Default
 */
async function handleResetToDefault() {
  try {
    // Clear customization settings (keep some like focusModeEnabled)
    await chrome.storage.sync.remove([
      'selectedTheme',
      'fontColor',
      'fontSize',
      'selectedSound',
      'soundVolume',
      'isAudioPlaying',
      'affirmationCategory',
      'theme',
      'colorTheme'
    ]);
    
    // Set affirmations to disabled by default
    await chrome.storage.sync.set({ affirmationsEnabled: false });
    
    // Reset theme to default
    applyTheme('default');
    
    // Update theme UI
    document.querySelectorAll('.theme-card').forEach(c => c.classList.remove('selected'));
    document.querySelector('.theme-card[data-theme="default"]')?.classList.add('selected');
    
    // Reset font settings UI
    document.querySelectorAll('input[name="font-color"]').forEach(radio => {
      radio.checked = false;
    });
    document.querySelectorAll('.font-color-circle').forEach(circle => {
      circle.classList.remove('selected');
    });
    document.querySelectorAll('.font-size-btn').forEach(btn => {
      btn.classList.remove('active');
    });
    document.querySelector('.font-size-btn[data-size="default"]')?.classList.add('active');
    
    // Reset sound settings UI
    document.querySelectorAll('.sound-card').forEach(c => c.classList.remove('selected'));
    document.querySelector('.sound-card[data-sound="rainfall"]')?.classList.add('selected');
    
    // Stop and reset audio playback via offscreen document
    try {
      await sendAudioCommand({ action: 'stop' });
    } catch (e) {
      console.log('Could not stop offscreen audio:', e);
    }
    isAudioPlaying = false;
    const playPauseBtn = document.getElementById('play-pause-btn');
    playPauseBtn?.classList.remove('playing');
    
    const playingSoundName = document.getElementById('playing-sound-name');
    if (playingSoundName) {
      playingSoundName.textContent = 'Rainfall';
    }
    
    const volumeSlider = document.getElementById('volume-slider');
    if (volumeSlider) {
      volumeSlider.value = 50;
    }
    
    // Reset affirmation settings UI
    document.querySelectorAll('.affirmation-card').forEach(c => c.classList.remove('selected'));
    document.querySelector('.affirmation-card[data-category="productivity"]')?.classList.add('selected');
    
    // Reset affirmations toggle on main screen
    const settingAffirmations = document.getElementById('setting-affirmations');
    if (settingAffirmations) settingAffirmations.checked = false;

    // Always reset the panel header color back to default blue
    sendToContentScript({ 
      action: 'applyTheme', 
      theme: 'default' 
    });

    // Reset Canvas styles if focus mode is on
    if (await isFocusModeEnabled()) {
      sendToContentScript({ 
        action: 'updateSettings', 
        fontColor: null,
        fontSize: null
      });
    }
    
    console.log('All settings reset to default');
    
  } catch (error) {
    console.error('Error resetting settings:', error);
    alert('An error occurred while resetting. Please try again.');
  }
}

/**
 * Logout
 */
async function handleLogout() {
  if (!confirm('Are you sure you want to logout?')) {
    return;
  }

  try {
    await chrome.storage.sync.clear();
    await chrome.storage.local.clear();
    alert('Logout successful.');
    sendToContentScript({ action: 'closePanel' });
  } catch (error) {
    console.error('Error during logout:', error);
  }
}

/**
 * Send message to content script
 */
async function sendToContentScript(message) {
  try {
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tabs[0]) {
      chrome.tabs.sendMessage(tabs[0].id, message).catch(() => { });
    } else {
      console.warn('No active tab found to send message to');
    }
  } catch (error) {
    console.error('Error sending to content script:', error);
  }
}

async function requestFromContentScript(message) {
  try {
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tabs[0]) return null;
    return await chrome.tabs.sendMessage(tabs[0].id, message);
  } catch (error) {
    console.error('Error requesting from content script:', error);
    return null;
  }
}

function initializeAssignments() {
  const refreshBtn = document.getElementById('btn-assignments-refresh');
  refreshBtn?.addEventListener('click', () => loadAssignments());

  // Load once on open
  loadAssignments();
}

async function loadAssignments() {
  const listEl = document.getElementById('assignments-list');
  const emptyEl = document.getElementById('assignments-empty');
  const subEl = document.getElementById('assignments-sub');
  const refreshBtn = document.getElementById('btn-assignments-refresh');

  if (!listEl) return;
  if (refreshBtn) refreshBtn.disabled = true;
  if (subEl) subEl.textContent = 'Loading...';

  // Clear existing items (keep empty placeholder node if present)
  Array.from(listEl.querySelectorAll('.assignment-item')).forEach(n => n.remove());

  const resp = await requestFromContentScript({ action: 'getAssignments' });
  const assignments = resp?.assignments || [];

  if (refreshBtn) refreshBtn.disabled = false;

  if (!assignments.length) {
    if (subEl) subEl.textContent = 'From this Canvas page';
    if (emptyEl) emptyEl.style.display = 'block';
    return;
  }

  if (emptyEl) emptyEl.style.display = 'none';
  if (subEl) subEl.textContent = `Showing ${assignments.length}`;

  assignments.forEach(a => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'assignment-item';
    btn.innerHTML = `
      <div class="assignment-title"></div>
      <div class="assignment-meta"></div>
    `;
    btn.querySelector('.assignment-title').textContent = a.title || 'Untitled';
    btn.querySelector('.assignment-meta').textContent = a.meta || (a.url ? 'Open in Canvas' : '');

    if (a.url) {
      btn.addEventListener('click', () => {
        chrome.tabs.create({ url: a.url });
      });
    }

    listEl.appendChild(btn);
  });
}

// Helper code for endpoint tester
const azureUrl = 'https://llmendpoint-g0h6ebe7gac9aaaf.eastus2-01.azurewebsites.net/api/generate';
const statusBaseUrl = 'https://llmendpoint-g0h6ebe7gac9aaaf.eastus2-01.azurewebsites.net/api/status';

const btnEndpointTester = document.getElementById('btn-endpoint-tester');
if (btnEndpointTester) {
  btnEndpointTester.addEventListener('click', async () => {
    console.log('Testing Endpoint: Sending task to Gateway...');

    try {
      const response = await fetch(azureUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt_type: "summary",
          content: "If this works, I have successfully implemented Managed Identity!"
        })
      });

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Gateway Error ${response.status}: ${errorText}`);
      }

      const result = await response.json();
      const taskId = result.task_id; // The UUID we added to the Python code

      console.log(`Task queued! ID: ${taskId}. Waiting for AI...`);

      // Start polling for the result
      await pollForSummary(statusBaseUrl, taskId);

    } catch (error) {
      console.error('Endpoint Tester Failed:', error);
      alert("Failed to send task. Check console.");
    }
  });
}

/**
 * Helper: Polls the status endpoint with exponential backoff to keep costs low.
 */
async function pollForSummary(baseUrl, taskId) {
  let attempts = 0;
  const maxAttempts = 15; // Total wait time approx 45-60 seconds
  let delay = 2000;      // Start with 2 seconds

  while (attempts < maxAttempts) {
    attempts++;
    console.log(`Polling attempt ${attempts}...`);

    try {
      const pollResponse = await fetch(`${baseUrl}?task_id=${taskId}`);

      if (pollResponse.status === 200) {
        const data = await pollResponse.json();
        console.log('Success! AI Response:', data.LLMResponse);
        alert("AI Summary Received:\n" + data.LLMResponse);
        return; // Stop polling
      }

      // If 202, it's still pending. Wait and try again.
      console.log('Still processing...');

    } catch (err) {
      console.warn('Poll request failed, retrying...', err);
    }

    // Exponential backoff: Wait longer each time to save on transaction costs
    // 2s, 3s, 4s... up to 10s max
    await new Promise(resolve => setTimeout(resolve, delay));
    delay = Math.min(delay + 1000, 10000);
  }

  alert("Polling timed out. The AI is taking longer than expected.");
}
