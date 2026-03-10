// Global settings cache for MutationObserver to use
let cachedSettings = null;

// Global resize/drag handlers - defined once to prevent duplicate listeners
let globalResizeHandler = null;
let globalResizeEndHandler = null;
let globalDragHandler = null;
let globalDragEndHandler = null;

function loadDashboardFocusScript() {
  if (window.__dashboardFocusLoaded) return;

  const script = document.createElement('script');
  script.src = chrome.runtime.getURL('content/dashboardFocus.js');
  script.onload = () => {
    window.__dashboardFocusLoaded = true;
    console.log('[DashboardFocus] script injected');
  };

  document.documentElement.appendChild(script);
}

// Apply settings when page loads
(async function () {
  console.log('Canvas ADHD Extension: Content script loaded!');

  // Get all settings - explicitly get focusModeEnabled and theme
  const settings = await chrome.storage.sync.get(null);
  cachedSettings = settings; // Cache for MutationObserver
  console.log('Settings loaded:', settings);
  console.log('Focus mode enabled from storage:', settings.focusModeEnabled);
  console.log('Selected theme from storage:', settings.selectedTheme);
  console.log('Hide assignments from storage:', settings.hideAssignments);
  
  // Apply settings (this will handle focus mode and theme correctly)
  // Pass true for isInitialLoad so affirmations only show on page load
  await applySettings(settings, true);
  
  // Also send settings to content script to ensure sync
  if (settings.focusModeEnabled) {
    console.log('Focus mode was enabled, applying indicator...');
  }
  
  if (settings.selectedTheme) {
    console.log('Theme was saved, applying to Canvas:', settings.selectedTheme);
  }
  
  // Button injection removed - users access extension via Chrome extension icon only
  // Remove any existing buttons that might have been injected previously
  const existingButton = document.getElementById('adhd-extension-button');
  if (existingButton) {
    existingButton.remove();
  }
  
  // Also remove button styles if they exist
  const buttonStyles = document.getElementById('adhd-button-styles');
  if (buttonStyles) {
    buttonStyles.remove();
  }
  
  // Set up MutationObserver to handle dynamically loaded content (like Coming Up section)
  setupDynamicContentObserver();

  loadDashboardFocusScript();
})();

/**
 * Set up MutationObserver to re-apply settings when Canvas dynamically loads content
 */
function setupDynamicContentObserver() {
  // Debounce function to prevent excessive calls
  let debounceTimer = null;
  const debounceDelay = 300;
  
  const observer = new MutationObserver((mutations) => {
    // Check if any mutations affect areas we care about
    let shouldReapply = false;
    
    for (const mutation of mutations) {
      // Check for added nodes in relevant containers
      if (mutation.addedNodes.length > 0) {
        for (const node of mutation.addedNodes) {
          if (node.nodeType === Node.ELEMENT_NODE) {
            // Check if the added content is in the right sidebar or contains assignment/quiz links
            const isRelevantArea = 
              node.closest('#right-side') ||
              node.closest('#right-side-wrapper') ||
              node.closest('.coming_up') ||
              node.closest('.todo-list') ||
              node.closest('.planner-container') ||
              node.id === 'right-side' ||
              node.id === 'right-side-wrapper' ||
              node.querySelector?.('a[href*="/assignments/"]') ||
              node.querySelector?.('a[href*="/quizzes/"]');
            
            if (isRelevantArea) {
              shouldReapply = true;
              break;
            }
          }
        }
      }
      
      if (shouldReapply) break;
    }
    
    if (shouldReapply && cachedSettings) {
      // Debounce the re-application to avoid excessive calls
      if (debounceTimer) {
        clearTimeout(debounceTimer);
      }
      
      debounceTimer = setTimeout(() => {
        console.log('🔄 Dynamic content detected, re-applying focus settings...');
        applyFocusSettings(cachedSettings);
      }, debounceDelay);
    }
  });
  
  // Start observing the document body for changes
  observer.observe(document.body, {
    childList: true,
    subtree: true
  });
  
  console.log('👀 MutationObserver set up for dynamic content');
}

// Listen for settings updates and summarize requests
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  // Handle openPanel request (from extension icon click)
  if (request.action === 'openPanel') {
    openExtensionOverlay();
    sendResponse({ success: true });
    return true;
  }

  // Close the panel (e.g. after logout)
  if (request.action === 'closePanel') {
    const panel = document.getElementById('adhd-extension-panel');
    if (panel) {
      panel.style.display = 'none';
    }
    sendResponse({ success: true });
    return true;
  }
  
  // Handle theme change
  if (request.action === 'applyTheme') {
    console.log('🎨 Theme change received:', request.theme);

    // Always update the panel header color so it reflects the selected theme
    const themeAccentColors = {
      default: '#4a7fd7',
      dark: '#6b8cff',
      sage: '#6b9b7a',
      lavender: '#9b7bb8',
      rose: '#c98a8a',
      sky: '#5a9abb'
    };
    const headerColor = themeAccentColors[request.theme] || themeAccentColors.default;
    updatePanelHeaderColor(headerColor);

    // Only apply full Canvas theme if focus mode is on
    chrome.storage.sync.get(['focusModeEnabled']).then(data => {
      if (data.focusModeEnabled === true) {
        applySelectedTheme(request.theme);
        document.body.setAttribute('data-adhd-theme', request.theme);
      } else {
        console.log('🔓 Focus Mode OFF - panel header updated, Canvas theme not applied');
      }
    });
    sendResponse({ success: true });
    return true;
  }
  
  if (request.action === 'updateSettings') {
    console.log('Settings update received:', request);

    // Handle both old format (direct properties) and new format (settings object)
    let settingsToApply;
    if (request.settings) {
      settingsToApply = request.settings;
    } else {
      // Legacy format - merge request properties as settings
      settingsToApply = { ...request };
      delete settingsToApply.action;
    }
    
    // Merge with existing settings to preserve font color/size and focusModeEnabled
    chrome.storage.sync.get(['fontColor', 'fontSize', 'affirmationsEnabled', 'affirmationCategory', 'hideAssignments', 'hideQuizzes', 'hideAnnouncements', 'filterMeetingLinks', 'focusModeEnabled', 'selectedTheme']).then(existingSettings => {
      if (settingsToApply.fontSize && !settingsToApply.fontColor && existingSettings.fontColor) {
        settingsToApply.fontColor = existingSettings.fontColor;
      }
      if (settingsToApply.fontColor && !settingsToApply.fontSize && existingSettings.fontSize) {
        settingsToApply.fontSize = existingSettings.fontSize;
      }
      
      // Always ensure focusModeEnabled is present so gating works correctly
      if (settingsToApply.focusModeEnabled === undefined) {
        settingsToApply.focusModeEnabled = existingSettings.focusModeEnabled;
      }
      
      // Merge with existing settings for cache
      const mergedSettings = { ...existingSettings, ...settingsToApply };
      cachedSettings = mergedSettings; // Update cache for MutationObserver
      
      console.log('Applying settings:', settingsToApply);
      // Pass false for isInitialLoad - don't show affirmations on settings changes
      applySettings(mergedSettings, false);
    });
    
    sendResponse({ success: true });
  }
  // NEW: Handle summarize request
  if (request.action === 'summarizePage') {
    downloadPageHTML();
  }
  // Handle getCourses request
  if (request.action === 'getCourses') {
    const courses = scrapeCoursesFromPage();
    sendResponse({ courses: courses });
    return true; // Keep channel open for async response
  }

  const assignments = scrapeAssignmentsFromPage();
  sendResponse({ assignments });
  return true; // Keep channel open for async response
});

// Handle polling status updates from background
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'pollingStatus') {
    console.log(`[Background Polling] ${request.status}`, request.data || '');
    if (request.status === 'complete') {
      console.log('✅ SUMMARY RECEIVED:', request.data.content);
      alert('Summary Ready!\nCheck the extension popup or console.');
    }
    if (request.status === 'error' || request.status === 'timeout') {
      console.error('❌ Polling Failed:', request.data);
    }
  }
});

// Function to scrape courses from Canvas page
function scrapeCoursesFromPage() {
  const courses = [];

  // Try multiple selectors for course cards
  const selectors = [
    '.ic-DashboardCard',
    '.DashboardCard',
    '[class*="CourseCard"]',
    '.course-list-item'
  ];

  for (const selector of selectors) {
    const cards = document.querySelectorAll(selector);
    if (cards.length > 0) {
      cards.forEach(card => {
        const nameEl = card.querySelector('.ic-DashboardCard__header-title, .course-name, h3, h2, [class*="title"]');
        const codeEl = card.querySelector('.ic-DashboardCard__header-subtitle, .course-code, [class*="code"]');
        const linkEl = card.querySelector('a[href*="/courses/"]');

        if (nameEl) {
          const name = nameEl.textContent.trim();
          const code = codeEl ? codeEl.textContent.trim() : name.split(' ')[0];
          let courseId = null;

          if (linkEl && linkEl.href) {
            const match = linkEl.href.match(/\/courses\/(\d+)/);
            if (match) courseId = match[1];
          }

          if (name && !courses.find(c => c.name === name)) {
            courses.push({
              code: code,
              name: name,
              term: 'Current Term',
              id: courseId
            });
          }
        }
      });

      if (courses.length > 0) break;
    }
  }

  return courses;
}

// injects into coming up panel 
function getComingUpContainer() {
  return document.querySelector('#right-side .events_list.coming_up') || document.querySelector('#right-side .events_list') || document.querySelector('#right-side .coming_up');
}

function injectFocusModeIntoComingUp() {
  const container = getComingUpContainer();
  if (!container) return;

  if (container.querySelector('#focus-mode-container')) return;

  const wrapper = document.createElement('div');
  wrapper.id = 'focus-mode-container';
  wrapper.className = 'focus-mode-inline';

  wrapper.appendChild(renderAffirmations({inline: true}));
  wrapper.appendChild(renderFocusTimer({inline: true}));

  container.prepend(wrapper);
}

// Function to scrape assignments from Canvas page (best-effort, supports multiple Canvas layouts)
function scrapeAssignmentsFromPage() {
  const assignments = [];

  const pushAssignment = (a) => {
    if (!a || !a.title) return;
    const key = a.url || a.title;
    if (assignments.find(x => (x.url || x.title) === key)) return;
    assignments.push(a);
  };

  // 1) Assignments Index page (newer Canvas layouts often use ig-list / ig-row)
  const igRows = document.querySelectorAll('.ig-list .ig-row, .ig-list .ig-row.ig-published, .ig-row');
  igRows.forEach(row => {
    const link = row.querySelector('a[href*="/assignments/"]');
    if (!link) return;

    const title = (link.textContent || '').trim();
    const url = link.href;

    // Try to find due/points info nearby
    const details = row.querySelector('.ig-details, .ig-details__container, .assignment-details, .ig-info');
    const detailsText = (details?.textContent || '').replace(/\s+/g, ' ').trim();

    pushAssignment({
      title,
      url,
      meta: detailsText || null
    });
  });

  // 2) "Coming Up" / sidebar widgets often contain assignment links
  const sidebarLinks = document.querySelectorAll('#right-side a[href*="/assignments/"], #right-side-wrapper a[href*="/assignments/"], .coming_up a[href*="/assignments/"]');
  sidebarLinks.forEach(link => {
    const title = (link.textContent || '').trim();
    const url = link.href;
    if (!title) return;

    // Try to find date/points in parent container
    const container = link.closest('li, .event, .coming_up, .todo, .planner-todo, .item') || link.parentElement;
    const meta = (container?.textContent || '').replace(/\s+/g, ' ').trim();

    pushAssignment({
      title,
      url,
      meta: meta && meta !== title ? meta : null
    });
  });

  // 3) Generic fallback: any assignment links on page
  const anyLinks = document.querySelectorAll('a[href*="/assignments/"]');
  anyLinks.forEach(link => {
    const title = (link.textContent || '').trim();
    const url = link.href;
    if (!title) return;
    if (title.length > 80) return; // avoid grabbing huge blocks

    pushAssignment({
      title,
      url,
      meta: null
    });
  });

  // Limit to a reasonable number for the popup UI
  return assignments.slice(0, 10);
}

async function applySettings(settings, isInitialLoad = false) {
  if (!settings) return;

  const focusEnabled = settings.focusModeEnabled === true || settings.focusModeEnabled === 'true';

  // Always handle focus mode indicator (adds/removes class on body)
  applyFocusMode(settings);
  
  // Apply Focus Settings (hide specific content types) - this checks focusModeEnabled internally
  applyFocusSettings(settings);
  
  if (focusEnabled) {
    // ===== Focus mode ON: apply all customizations to Canvas =====
    
    // Only apply font size if explicitly provided (not undefined)
    if (settings.fontSize !== undefined) {
      applyFontSize(settings.fontSize);
    }
    
    // Only apply font color if explicitly provided (not undefined)
    if (settings.fontColor !== undefined) {
      await applyFontColor(settings.fontColor);
    }
    
    // Only apply theme if explicitly provided in settings
    if (settings.selectedTheme || settings.theme || settings.colorTheme) {
      await applySelectedTheme(settings.selectedTheme || settings.theme || settings.colorTheme);
    }
    
    // Only show affirmations on initial page load
    if (isInitialLoad && settings.affirmationsEnabled === true) {
      applyAffirmations(true, settings.affirmationCategory);
    }
  } else {
    // ===== Focus mode OFF: revert all customizations on Canvas =====
    
    // Remove font size override
    applyFontSize(null);
    
    // Remove font color override
    await applyFontColor(null);
    
    // Reset theme to default
    const existingThemeStyle = document.getElementById('adhd-theme-styles');
    if (existingThemeStyle) {
      existingThemeStyle.remove();
    }
    document.body.classList.remove('theme-default', 'theme-dark', 'theme-sage', 'theme-lavender', 'theme-rose', 'theme-sky');
    document.documentElement.removeAttribute('data-theme');
    
    console.log('🔓 Focus Mode OFF - all Canvas customizations reverted');
  }
}

/**
 * Apply Focus Settings (hide announcements, quizzes, assignments, meeting links)
 * These settings ONLY work when Focus Mode is enabled
 */
function applyFocusSettings(settings) {
  const isEnabled =
    settings && (settings.focusModeEnabled === true || settings.focusModeEnabled === 'true');

  // 🔗 Dashboard UI hook
  if (isEnabled) {
    if(window.enableDashboardFocusUI){
      window.enableDashboardFocusUI(settings);
    }
    
    getDailyAffirmation().then(data => {
      window.postMessage({
        type: 'AFFIRMATION_DATA',
        data
      }, '*');
    });
  }

  if (!isEnabled && window.disableDashboardFocusUI) {
    window.disableDashboardFocusUI();
  }

  // 🧠 Canvas focus behavior
  if (!isEnabled) {
    document.body.classList.remove('adhd-focus-mode', 'focus-active');

    // Unhide everything that was hidden by us
    document.querySelectorAll('[data-adhd-hidden]').forEach(el => {
      el.style.display = '';
      delete el.dataset.adhdHidden;
    });
    document.querySelectorAll('[data-adhd-hidden-assignment]').forEach(el => {
      el.style.display = '';
      delete el.dataset.adhdHiddenAssignment;
    });
    document.querySelectorAll('[data-adhd-hidden-quiz]').forEach(el => {
      el.style.display = '';
      delete el.dataset.adhdHiddenQuiz;
    });
    document.querySelectorAll('[data-adhd-hidden-meeting]').forEach(el => {
      el.style.display = '';
      delete el.dataset.adhdHiddenMeeting;
    });
    
    console.log('🔓 Focus Mode OFF - all hide settings reverted');
    return; // Don't apply any hide settings when focus mode is off
  }

  // Focus Mode is ON
  document.body.classList.add('adhd-focus-mode');

  if (settings.sessionStartTime) {
    document.body.classList.add('focus-active');
  } else {
    document.body.classList.remove('focus-active');
  }

  console.log('🔒 Focus Mode ON - applying hide settings');
  
  // Hide Announcements
  if (settings.hideAnnouncements !== undefined) {
    toggleElements(settings.hideAnnouncements, [
      '.ic-announcement-row',
      '[data-testid="announcement"]',
      '.announcements',
      '.announcement',
      '#dashboard_header_container .announcement'
    ]);
    console.log(`📢 Announcements ${settings.hideAnnouncements ? 'hidden' : 'shown'}`);
  }
  
  // Hide Quizzes
  if (settings.hideQuizzes !== undefined) {
    toggleElements(settings.hideQuizzes, [
      '.quiz',
      'li.quiz',
      'a[href*="/quizzes/"]',
      '.ig-row.quiz',
      '[data-item-type="quiz"]'
    ]);
    // Also hide quiz items in Coming Up
    hideItemsInComingUp(settings.hideQuizzes, '/quizzes/', 'adhdHiddenQuiz');
    console.log(`❓ Quizzes ${settings.hideQuizzes ? 'hidden' : 'shown'}`);
  }
  
  // Hide Assignments (including in Coming Up section)
  if (settings.hideAssignments !== undefined) {
    toggleElements(settings.hideAssignments, [
      '.assignment',
      'li.assignment',
      '.ig-row.assignment'
    ]);
    hideAssignmentsInComingUp(settings.hideAssignments);
    console.log(`📝 Assignments ${settings.hideAssignments ? 'hidden' : 'shown'}`);
  }
  
  // Filter Meeting Links (hide Zoom, Teams, Meet links)
  if (settings.filterMeetingLinks !== undefined) {
    filterMeetingLinks(settings.filterMeetingLinks);
    console.log(`🔗 Meeting links ${settings.filterMeetingLinks ? 'filtered' : 'shown'}`);
  }
}

/**
 * Hide/show items in Coming Up section by URL pattern
 */
function hideItemsInComingUp(shouldHide, urlPattern, dataAttribute) {
  const comingUpSelectors = [
    '#right-side',
    '#right-side-wrapper',
    '.coming_up',
    '.Sidebar__TodoListContainer',
    '.todo-list',
    '.planner-container'
  ];
  
  comingUpSelectors.forEach(containerSelector => {
    const containers = document.querySelectorAll(containerSelector);
    containers.forEach(container => {
      const links = container.querySelectorAll(`a[href*="${urlPattern}"]`);
      
      links.forEach(link => {
        const parentItem = link.closest('li, .event, .planner-item, .todo-item, div[data-testid]');
        const target = parentItem || link.parentElement;
        
        if (target) {
          if (shouldHide) {
            target.style.display = 'none';
            target.dataset[dataAttribute] = "true";
          } else {
            if (target.dataset[dataAttribute] === "true") {
              target.style.display = '';
              delete target.dataset[dataAttribute];
            }
          }
        }
      });
    });
  });
}

/**
 * Filter out meeting links (Zoom, Teams, Google Meet, etc.)
 */
function filterMeetingLinks(shouldFilter) {
  const meetingPatterns = [
    'a[href*="zoom.us"]',
    'a[href*="teams.microsoft.com"]',
    'a[href*="meet.google.com"]',
    'a[href*="webex.com"]',
    'a[href*="gotomeeting.com"]',
    'a[href*="bluejeans.com"]'
  ];
  
  meetingPatterns.forEach(selector => {
    const links = document.querySelectorAll(selector);
    links.forEach(link => {
      const parentItem = link.closest('li, .event, .planner-item, .todo-item, p, div');
      const target = parentItem || link;
      
      if (shouldFilter) {
        target.style.display = 'none';
        target.dataset.adhdHiddenMeeting = "true";
      } else {
        if (target.dataset.adhdHiddenMeeting === "true") {
          target.style.display = '';
          delete target.dataset.adhdHiddenMeeting;
        }
      }
    });
  });
}

/**
 * Apply the selected theme to Canvas pages
 * Themes: default, dark, sage, lavender, rose, sky
 */
async function applySelectedTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  if (!theme) theme = 'default';
  
  console.log('🎨 Applying selected theme:', theme);
  
  // Theme accent colors for the extension panel header
  const themeAccentColors = {
    default: '#4a7fd7',
    dark: '#6b8cff',
    sage: '#6b9b7a',
    lavender: '#9b7bb8',
    rose: '#c98a8a',
    sky: '#5a9abb'
  };
  
  // Always update the extension panel header color when theme changes
  const headerColor = themeAccentColors[theme] || themeAccentColors.default;
  updatePanelHeaderColor(headerColor);
  
  // Check if there's a font color set - if so, re-apply it with the new theme
  const settings = await chrome.storage.sync.get(['fontColor']);
  if (settings.fontColor) {
    // Re-apply font color to update palette for new theme
    await applyFontColor(settings.fontColor);
  }
  
  // Remove existing theme styles
  const existingThemeStyle = document.getElementById('adhd-theme-styles');
  if (existingThemeStyle) {
    existingThemeStyle.remove();
  }
  
  // Remove old theme classes
  document.body.classList.remove('theme-default', 'theme-dark', 'theme-sage', 'theme-lavender', 'theme-rose', 'theme-sky');
  //document.documentElement.classList.remove('adhd-dark-mode');
  
  // If default theme, just return (use Canvas defaults)
  if (theme === 'default') {
    console.log('✅ Using default Canvas theme');
    return;
  }
  
  // Add theme class
 //document.body.classList.add(`theme-${theme}`);
  
  // Define theme colors
  const themes = {
    dark: {
      bg: '#1a1a2e',
      surface: '#25253d',
      surfaceHover: '#2d2d4a',
      text: '#f1f1f1',
      textSecondary: '#a0a0b0',
      textMuted: '#6b6b80',
      border: '#3a3a50',
      borderLight: '#2d2d45',
      accent: '#6b8cff',
      accentLight: '#2a2a50'
    },
    sage: {
      bg: '#f0f4f1',
      surface: '#ffffff',
      surfaceHover: '#f5f8f6',
      text: '#2d3b32',
      textSecondary: '#5a6b5f',
      textMuted: '#8a9b8f',
      border: '#d4e0d7',
      borderLight: '#e8efe9',
      accent: '#6b9b7a',
      accentLight: '#e0efe4'
    },
    lavender: {
      bg: '#f5f3f8',
      surface: '#ffffff',
      surfaceHover: '#faf8fc',
      text: '#352d40',
      textSecondary: '#6b5a7a',
      textMuted: '#9a8aaa',
      border: '#e0d8e8',
      borderLight: '#efe8f5',
      accent: '#9b7bb8',
      accentLight: '#efe5f8'
    },
    rose: {
      bg: '#faf5f5',
      surface: '#ffffff',
      surfaceHover: '#fcf8f8',
      text: '#402d2d',
      textSecondary: '#7a5a5a',
      textMuted: '#aa8a8a',
      border: '#e8d8d8',
      borderLight: '#f5e8e8',
      accent: '#c98a8a',
      accentLight: '#f8e5e5'
    },
    sky: {
      bg: '#f3f7fa',
      surface: '#ffffff',
      surfaceHover: '#f8fafc',
      text: '#2d3540',
      textSecondary: '#5a6b7a',
      textMuted: '#8a9baa',
      border: '#d4e0e8',
      borderLight: '#e8f0f5',
      accent: '#5a9abb',
      accentLight: '#e0f0f8'
    }
  };
  
  const colors = themes[theme];
  if (!colors) {
    console.warn('Unknown theme:', theme);
    return;
  }
  
  // Create style element with theme
  const style = document.createElement('style');
  style.id = 'adhd-theme-styles';
  style.textContent = `
    /* Canvas Theme Override: ${theme} */
    body,
    #application,
    .ic-app,
    .ic-Layout-contentWrapper,
    .ic-Layout-contentMain,
    #wrapper {
      background-color: ${colors.bg} !important;
      color: ${colors.text} !important;
    }
    
    /* Dashboard header area - match page background */
    .ic-Dashboard-header__layout,
    .ic-Dashboard-header,
    #dashboard_header_container,
    .dashboard-header,
    [class*="DashboardHeader"],
    .ic-app-main-content,
    .ic-app-main-content__primary {
      background-color: ${colors.bg} !important;
      color: ${colors.text} !important;
    }
    
    /* Cards and surfaces */
    .ic-DashboardCard,
    .ic-DashboardCard__header,
    .card,
    .content-box,
    #right-side,
    #right-side-wrapper,
    .coming_up,
    .todo-list-header,
    .events_list,
    .ic-announcement-row {
      background-color: ${colors.surface} !important;
      border-color: ${colors.border} !important;
    }
    
    /* Text colors */
    body p,
    body span,
    body div,
    body li,
    body td,
    body th,
    .ic-DashboardCard__header_title,
    .ic-DashboardCard__header_subtitle,
    .ic-announcement-row__title,
    .ic-announcement-row__message,
    .ig-list .ig-title,
    .ig-list .ig-details,
    h1, h2, h3, h4, h5, h6 {
      color: ${colors.text} !important;
    }
    
    /* Secondary text */
    .text-muted,
    .secondary,
    small,
    .ig-details,
    time {
      color: ${colors.textSecondary} !important;
    }
    
    /* Links */
    a,
    .ic-app a {
      color: ${colors.accent} !important;
    }
    
    a:hover,
    .ic-app a:hover {
      color: ${colors.accent} !important;
      opacity: 0.8;
    }
    
    /* Borders */
    hr,
    .border,
    [class*="border"] {
      border-color: ${colors.border} !important;
    }
    
    /* Buttons with accent */
    .btn-primary,
    .Button--primary {
      background-color: ${colors.accent} !important;
      border-color: ${colors.accent} !important;
    }
    
    /* Input fields */
    input[type="text"],
    input[type="email"],
    input[type="password"],
    input[type="search"],
    textarea,
    select {
      background-color: ${colors.surface} !important;
      border-color: ${colors.border} !important;
      color: ${colors.text} !important;
    }
    
    /* Navigation - Keep dark background for visibility */
    .ic-app-header,
    .ic-app-header__main-navigation,
    #header,
    .ic-app-nav,
    .ic-app-header__secondary-navigation {
      background-color: ${theme === 'dark' ? '#15152a' : '#394B58'} !important;
    }
    
    /* Navigation text and icons - keep white for visibility */
    .ic-app-header__menu-list-item-link,
    .ic-app-header__menu-list-item-link span,
    .ic-app-header__menu-list-item-link .menu-item__text,
    .menu-item-icon-container,
    .ic-icon-svg,
    .ic-app-header svg,
    .ic-app-nav svg,
    .ic-app-header__menu-list-item-link svg {
      color: #ffffff !important;
      fill: #ffffff !important;
    }
    
    .ic-app-header__menu-list-item-link:hover {
      background-color: rgba(255, 255, 255, 0.1) !important;
    }
    
    /* Active/selected navigation item - use accent background so icons stay white */
    .ic-app-header__menu-list-item--active,
    .ic-app-header__menu-list-item--active > a,
    .ic-app-header__menu-list-item--active .ic-app-header__menu-list-item-link,
    .ic-app-header__menu-list-item-link.ic-app-header__menu-list-item-link--active,
    .ic-app-header__menu-list-item a[aria-current="page"],
    .menu-item--current,
    a.ic-app-header__menu-list-item-link[aria-current="page"],
    [class*="menu-item"][class*="active"],
    [class*="menu-item"][class*="current"],
    li.menu-item.ic-app-header__menu-list-item.ic-app-header__menu-list-item--active {
      background-color: ${colors.accent} !important;
      color: #ffffff !important;
    }
    
    /* Selected item text - force white */
    .ic-app-header__menu-list-item--active span,
    .ic-app-header__menu-list-item--active a span,
    .ic-app-header__menu-list-item--active .ic-app-header__menu-list-item-link span,
    .ic-app-header__menu-list-item-link.ic-app-header__menu-list-item-link--active span,
    a.ic-app-header__menu-list-item-link[aria-current="page"] span,
    .menu-item--current span,
    [class*="menu-item"][class*="active"] span,
    [class*="menu-item"][class*="current"] span {
      color: #ffffff !important;
    }
    
    /* Selected item icons - force white so they're visible on accent background */
    .ic-app-header__menu-list-item--active svg,
    .ic-app-header__menu-list-item--active a svg,
    .ic-app-header__menu-list-item--active .ic-app-header__menu-list-item-link svg,
    .ic-app-header__menu-list-item-link.ic-app-header__menu-list-item-link--active svg,
    a.ic-app-header__menu-list-item-link[aria-current="page"] svg,
    .menu-item--current svg,
    [class*="menu-item"][class*="active"] svg,
    [class*="menu-item"][class*="current"] svg {
      color: #ffffff !important;
      fill: #ffffff !important;
    }
    
    .ic-app-header__menu-list-item--active svg *,
    .ic-app-header__menu-list-item--active a svg *,
    .ic-app-header__menu-list-item--active .ic-app-header__menu-list-item-link svg *,
    a.ic-app-header__menu-list-item-link[aria-current="page"] svg *,
    .menu-item--current svg *,
    [class*="menu-item"][class*="active"] svg *,
    [class*="menu-item"][class*="current"] svg * {
      stroke: #ffffff !important;
      fill: #ffffff !important;
      color: #ffffff !important;
    }
    
    /* Force override any white backgrounds in nav to use accent */
    .ic-app-header__menu-list-item--active,
    .ic-app-header__menu-list-item--active > *,
    .ic-app-header .ic-app-header__menu-list-item--active,
    nav .ic-app-header__menu-list-item--active {
      background: ${colors.accent} !important;
      background-color: ${colors.accent} !important;
    }
    
    /* Catch-all for any nav item with white/light background - make icons dark */
    .ic-app-header__menu-list-item[style*="background: rgb(255"],
    .ic-app-header__menu-list-item[style*="background-color: rgb(255"],
    .ic-app-header__menu-list-item[style*="background: white"],
    .ic-app-header__menu-list-item[style*="background-color: white"] {
      background: ${colors.accent} !important;
      background-color: ${colors.accent} !important;
    }
    
    /* Primary navigation sidebar (left side icons) */
    #left-side,
    .ic-app-course-nav,
    nav[aria-label="Global Navigation"] {
      background-color: ${theme === 'dark' ? '#15152a' : '#394B58'} !important;
    }
    
    /* Course navigation links */
    .ic-app-course-nav a,
    .ic-app-course-nav span,
    .ic-app-course-nav svg,
    nav[aria-label="Global Navigation"] a,
    nav[aria-label="Global Navigation"] span,
    nav[aria-label="Global Navigation"] svg {
      color: #ffffff !important;
      fill: #ffffff !important;
    }
    
    /* Ensure SVG icons in navigation are white */
    .ic-app-header__menu-list svg path,
    .ic-app-header__menu-list svg circle,
    .ic-app-header__menu-list svg rect,
    .ic-app-header__menu-list svg line,
    .ic-app-header__menu-list svg polyline,
    nav[aria-label="Global Navigation"] svg path,
    nav[aria-label="Global Navigation"] svg circle,
    nav[aria-label="Global Navigation"] svg rect {
      stroke: #ffffff !important;
      fill: currentColor !important;
    }
    
    /* Primary nav items text */
    .ic-app-header__menu-list-item-link .menu-item__text,
    .ic-app-header__menu-list-item-link span:not(.screenreader-only) {
      color: #ffffff !important;
    }
    
    /* Focus mode panel background for dark theme */
    ${theme === 'dark' ? `
      #adhd-extension-panel {
        background: ${colors.bg} !important;
      }
    ` : ''}
  `;
  
  document.head.appendChild(style);
  
  // Also fix navigation items dynamically
  fixNavigationIcons(colors.accent);
  
  // Update the Focus Mode panel header color if it exists
  updatePanelHeaderColor(colors.accent);
  
  console.log('✅ Theme applied:', theme);
}

/**
 * Update the Focus Mode panel header color to match the theme
 */
function updatePanelHeaderColor(accentColor) {
  const panelHeader = document.getElementById('adhd-extension-header');
  if (panelHeader) {
    panelHeader.style.setProperty('background', accentColor, 'important');
    panelHeader.style.setProperty('background-color', accentColor, 'important');
    console.log('✅ Panel header color updated to:', accentColor);
  }
}

/**
 * Fix navigation icons that become invisible due to white backgrounds
 */
function fixNavigationIcons(accentColor) {
  // Find all active/selected navigation items
  const activeSelectors = [
    '.ic-app-header__menu-list-item--active',
    '[class*="menu-item"][class*="active"]',
    '[class*="menu-item"][class*="current"]',
    'a[aria-current="page"]'
  ];
  
  activeSelectors.forEach(selector => {
    const elements = document.querySelectorAll(selector);
    elements.forEach(el => {
      // Force accent background
      el.style.setProperty('background-color', accentColor, 'important');
      el.style.setProperty('background', accentColor, 'important');
      
      // Force white text
      el.style.setProperty('color', '#ffffff', 'important');
      
      // Fix all child spans
      el.querySelectorAll('span').forEach(span => {
        span.style.setProperty('color', '#ffffff', 'important');
      });
      
      // Fix all child SVGs and their elements
      el.querySelectorAll('svg, svg *').forEach(svg => {
        svg.style.setProperty('color', '#ffffff', 'important');
        svg.style.setProperty('fill', '#ffffff', 'important');
        svg.style.setProperty('stroke', '#ffffff', 'important');
      });
      
      // Also check parent li if this is a link
      if (el.tagName === 'A' && el.parentElement) {
        const parent = el.parentElement;
        if (parent.tagName === 'LI') {
          parent.style.setProperty('background-color', accentColor, 'important');
          parent.style.setProperty('background', accentColor, 'important');
        }
      }
    });
  });
  
  // Also run after a short delay to catch dynamically loaded content
  setTimeout(() => {
    activeSelectors.forEach(selector => {
      const elements = document.querySelectorAll(selector);
      elements.forEach(el => {
        el.style.setProperty('background-color', accentColor, 'important');
        el.style.setProperty('background', accentColor, 'important');
        el.style.setProperty('color', '#ffffff', 'important');
        
        el.querySelectorAll('span').forEach(span => {
          span.style.setProperty('color', '#ffffff', 'important');
        });
        
        el.querySelectorAll('svg, svg *').forEach(svg => {
          svg.style.setProperty('color', '#ffffff', 'important');
          svg.style.setProperty('fill', '#ffffff', 'important');
          svg.style.setProperty('stroke', '#ffffff', 'important');
        });
      });
    });
  }, 500);
}

function applyFocusMode(settings) {
  // Check if focus mode is enabled
  const isEnabled = settings && (settings.focusModeEnabled === true || settings.focusModeEnabled === 'true');

  console.log('Applying focus mode. Settings:', settings);
  console.log('Focus mode enabled?', isEnabled);

  if (!isEnabled) {
    // Remove focus mode when disabled
    console.log('Removing focus mode indicator');
    document.body.classList.remove('adhd-focus-mode', 'focus-active');
    // Reset all displays
    const allHidden = document.querySelectorAll('[data-adhd-hidden]');
    allHidden.forEach(el => {
      el.style.display = '';
      delete el.dataset.adhdHidden;
    });
    return;
  }

  // Add focus mode class when enabled
  console.log('Adding focus mode indicator');
  document.body.classList.add('adhd-focus-mode');

  // Add active state if session is running
  if (settings.sessionStartTime) {
    document.body.classList.add('focus-active');
    console.log('Focus mode active (session running)');
  } else {
    document.body.classList.remove('focus-active');
    console.log('Focus mode enabled (no active session)');
  }

  // --- UPDATED SELECTORS FOR DASHBOARD & SIDEBARS ---

  // 1. Hide Right Sidebar (To Do, Coming Up, Recent Feedback, and "Tasks" extension)
  // We treat this as part of "Hide Calendar/Sidebar" or you can make a new toggle.
  // For now, let's group it with "Hide Sidebar" for maximum focus.
  if (settings.hideSidebar) {
    toggleElements(true, [
      '#right-side-wrapper',      // The main container for the right sidebar
      '#right-side',              // Inner container
      '.ic-app-main-content__secondary', // Another common right sidebar class
      '#header',                  // The Global Navigation (Blue bar on far left)
      '#main_nav',                // Alternative selector for Global Nav
      '.ic-app-header'            // Modern selector for Global Nav
    ]);
  }

  // 2. Hide Announcements (Dashboard & Course View)
  toggleElements(settings.hideAnnouncements, [
    '.ic-announcement-row',
    '[data-testid="announcement"]',
    '.announcements',
    '#dashboard_header_container' // Often contains global announcements
  ]);

  // 3. Hide Calendar/Meeting Links
  toggleElements(settings.hideCalendarLinks, [
    '.calendar_links',
    '.events_list',
    '.todo-list'
  ]);

  // 4. Hide Quizzes
  toggleElements(settings.hideQuizzes, [
    '.quiz',
    'li.quiz',
    'a[href*="/quizzes"]'
  ]);

  // 5. Hide Assignments (including in "Coming Up" section)
  toggleElements(settings.hideAssignments, [
    '.assignment',
    'li.assignment',
    '.ic-DashboardCard__action-container' // The icons at bottom of course cards
  ]);
  
  // Also hide assignment items in the "Coming Up" sidebar section
  if (settings.hideAssignments) {
    hideAssignmentsInComingUp(true);
  } else {
    hideAssignmentsInComingUp(false);
  }

  // 6. Hide Completed/Uncompleted (Logic specific to Assignment lists)
  if (settings.hideCompleted) {
    const completed = document.querySelectorAll('.assignment.completed, [aria-label*="completed"]');
    completed.forEach(el => {
      el.style.display = 'none';
      el.dataset.adhdHidden = "true";
    });
  }

  // Verify it was added
  console.log('Body classes:', document.body.className);
}

// Helper function to toggle element visibility safely
function toggleElements(shouldHide, selectors) {
  selectors.forEach(selector => {
    // We use querySelectorAll to find ALL instances of these items
    const elements = document.querySelectorAll(selector);
    elements.forEach(el => {
      if (shouldHide) {
        el.style.display = 'none';
        el.dataset.adhdHidden = "true"; // Mark as hidden by us
      } else {
        // Only unhide if WE hid it (prevents messing up Canvas's own hiding logic)
        if (el.dataset.adhdHidden === "true") {
          el.style.display = '';
        }
      }
    });
  });
}

/**
 * Hide/show assignment items in the Canvas "Coming Up" sidebar section
 * This targets the specific structure of the Coming Up widget
 */
function hideAssignmentsInComingUp(shouldHide) {
  // Target selectors for the "Coming Up" section and right sidebar
  const comingUpSelectors = [
    '#right-side',
    '#right-side-wrapper', 
    '.coming_up',
    '.Sidebar__TodoListContainer',
    '[data-testid="coming-up"]',
    '.todo-list',
    '.planner-container'
  ];
  
  comingUpSelectors.forEach(containerSelector => {
    const containers = document.querySelectorAll(containerSelector);
    containers.forEach(container => {
      // Find all links to assignments within this container
      const assignmentLinks = container.querySelectorAll('a[href*="/assignments/"]');
      
      assignmentLinks.forEach(link => {
        // Find the parent list item or event container to hide the entire row
        const parentItem = link.closest('li, .event, .planner-item, .todo-item, [class*="todo"], [class*="event"], [class*="assignment"], div[data-testid]');
        
        if (parentItem && parentItem !== container) {
          if (shouldHide) {
            parentItem.style.display = 'none';
            parentItem.dataset.adhdHiddenAssignment = "true";
          } else {
            if (parentItem.dataset.adhdHiddenAssignment === "true") {
              parentItem.style.display = '';
              delete parentItem.dataset.adhdHiddenAssignment;
            }
          }
        } else {
          // If no parent item found, hide the link itself and its immediate parent
          const immediateParent = link.parentElement;
          if (immediateParent) {
            if (shouldHide) {
              immediateParent.style.display = 'none';
              immediateParent.dataset.adhdHiddenAssignment = "true";
            } else {
              if (immediateParent.dataset.adhdHiddenAssignment === "true") {
                immediateParent.style.display = '';
                delete immediateParent.dataset.adhdHiddenAssignment;
              }
            }
          }
        }
      });
    });
  });
  
  // Also target items that have assignment-related classes or text
  const assignmentPatterns = [
    '.assignment-list-item',
    '.todo-list-item[data-item-type="assignment"]',
    '[class*="Assignment"]',
    '.planner-item[data-plannable-type="assignment"]'
  ];
  
  assignmentPatterns.forEach(selector => {
    const items = document.querySelectorAll(selector);
    items.forEach(item => {
      if (shouldHide) {
        item.style.display = 'none';
        item.dataset.adhdHiddenAssignment = "true";
      } else {
        if (item.dataset.adhdHiddenAssignment === "true") {
          item.style.display = '';
          delete item.dataset.adhdHiddenAssignment;
        }
      }
    });
  });
  
  console.log(`🎯 Assignments in Coming Up section ${shouldHide ? 'hidden' : 'shown'}`);
}

/*function applyColorTheme(theme, settings) {
  // Support both 'theme' and 'colorTheme' property names
  const themeToApply = theme || (settings && settings.theme) || (settings && settings.colorTheme);

  console.log('🎨 Applying theme:', themeToApply);

  // Remove all theme classes
  document.body.classList.remove('theme-dark', 'theme-light', 'theme-sepia', 'theme-high-contrast', 'theme-pastel');

  // Apply the selected theme
  if (themeToApply && themeToApply !== 'default' && themeToApply !== 'pastel') {
    document.body.classList.add(`theme-${themeToApply}`);
    console.log('✅ Theme class added: theme-' + themeToApply);
  } else if (themeToApply === 'pastel') {
    // Pastel is treated as light theme
    document.body.classList.add('theme-light');
  }

  // Apply dark mode to Canvas-specific elements
  if (themeToApply === 'dark') {
    applyDarkModeToCanvas();
  } else {
    removeDarkModeFromCanvas();
  }
}*/

/**
 * Apply comprehensive dark mode to Canvas
 */
/*function applyDarkModeToCanvas() {
  console.log('🌙 Applying dark mode to Canvas...');

  // Add dark mode class to html element as well
  document.documentElement.classList.add('adhd-dark-mode');

  // Apply dark mode to common Canvas containers
  const selectors = [
    '#application',
    '#wrapper',
    '.ic-app',
    '.ic-app-main-layout',
    '.ic-Layout-contentWrapper',
    '.ic-Layout-contentMain',
    '.ic-DashboardCard',
    '.ic-DashboardCard__header',
    '.ic-DashboardCard__header_content',
    '.ic-DashboardCard__header_title',
    '.ic-DashboardCard__header_subtitle',
    '.ic-DashboardCard__action-container',
    '.ic-app-nav',
    '.ic-app-header',
    '.ic-app-header__main-navigation',
    '.ic-app-header__menu-list',
    '.ic-app-header__menu-list-item',
    '.ic-app-header__menu-list-item-link',
    '#right-side',
    '#right-side-wrapper',
    '.coming_up',
    '.todo-list',
    '.events_list',
    '.ic-announcement-row',
    '.ic-announcement-row__content',
    '.ic-announcement-row__title',
    '.ic-announcement-row__message',
    '.course-list',
    '.course-list-item',
    '.course-list-item-title',
    '.course-list-item-subtitle'
  ];

  selectors.forEach(selector => {
    const elements = document.querySelectorAll(selector);
    elements.forEach(el => {
      el.classList.add('adhd-dark-mode');
    });
  });

  // Inject dark mode styles if not already present
  if (!document.getElementById('adhd-dark-mode-styles')) {
    const style = document.createElement('style');
    style.id = 'adhd-dark-mode-styles';
    style.textContent = `
      body.theme-dark,
      body.theme-dark * {
        color-scheme: dark;
      }
      
      body.theme-dark .ic-DashboardCard {
        background: #2d3436 !important;
        border-color: #3d4448 !important;
      }
      
      body.theme-dark .ic-DashboardCard__header {
        background: #1e2128 !important;
      }
      
      body.theme-dark .ic-DashboardCard__header_title,
      body.theme-dark .ic-DashboardCard__header_subtitle {
        color: #e8eaed !important;
      }
      
      body.theme-dark #right-side,
      body.theme-dark .coming_up {
        background: #1e2128 !important;
        color: #e8eaed !important;
      }
      
      body.theme-dark .ic-app-nav {
        background: #1a1d21 !important;
      }
      
      body.theme-dark .ic-app-header__menu-list-item-link {
        color: #e8eaed !important;
      }
      
      body.theme-dark .ic-app-header__menu-list-item-link:hover {
        background: #2d3436 !important;
      }
      
      body.theme-dark .ic-app-header__menu-list-item-link.ic-app-header__menu-list-item-link--active {
        background: #3d4448 !important;
        color: #ffffff !important;
      }
    `;
    document.head.appendChild(style);
  }
}*/

/**
 * Remove dark mode from Canvas
 */
/*function removeDarkModeFromCanvas() {
  document.documentElement.classList.remove('adhd-dark-mode');

  const darkElements = document.querySelectorAll('.adhd-dark-mode');
  darkElements.forEach(el => {
    el.classList.remove('adhd-dark-mode');
  });
}*/

function applyFontSize(size) {
  // Remove existing font size style if it exists
  let styleEl = document.getElementById('adhd-font-size-styles');
  if (styleEl) {
    styleEl.remove();
  }

  if (!size || size === null || size === undefined) {
    // Reset to default if no size specified - styles already removed above
    console.log('📝 Removing font size override - resetting to Canvas default');
    return;
  }

  // Convert size to pixels (assuming size is already in pixels from font settings)
  const fontSize = typeof size === 'number' ? size : parseInt(size);
  
  if (isNaN(fontSize) || fontSize < 10 || fontSize > 30) {
    console.warn('Invalid font size:', size);
    return;
  }

  console.log('📝 Applying font size:', fontSize + 'px');

  // Calculate base scale factor (assuming default Canvas font size is ~14px)
  const baseSize = 14;
  const scaleFactor = fontSize / baseSize;

  // Create or update style element
  styleEl = document.createElement('style');
  styleEl.id = 'adhd-font-size-styles';
  styleEl.textContent = `
    /* Apply font size to main content areas */
    body,
    #application,
    .ic-app,
    .ic-Layout-contentWrapper,
    .ic-Layout-contentMain {
      font-size: ${fontSize}px !important;
    }
    
    /* Apply to text elements */
    body p,
    body span:not(.ic-icon),
    body div:not([class*="icon"]):not([class*="Icon"]),
    body a,
    body li,
    body td,
    body th,
    .ic-DashboardCard__header_title,
    .ic-DashboardCard__header_subtitle,
    .ic-announcement-row__title,
    .ic-announcement-row__message,
    .ig-list .ig-title,
    .ig-list .ig-details,
    .user_content,
    .user_content p,
    .user_content span,
    .user_content div {
      font-size: ${fontSize}px !important;
    }
    
    /* Scale headings proportionally */
    body h1 { font-size: ${fontSize * 1.75}px !important; }
    body h2 { font-size: ${fontSize * 1.5}px !important; }
    body h3 { font-size: ${fontSize * 1.25}px !important; }
    body h4 { font-size: ${fontSize * 1.1}px !important; }
    body h5 { font-size: ${fontSize * 1.05}px !important; }
    body h6 { font-size: ${fontSize}px !important; }
    
    /* Scale form elements */
    input[type="text"],
    input[type="email"],
    input[type="password"],
    textarea,
    select {
      font-size: ${fontSize}px !important;
    }
    
    /* Scale buttons */
    button,
    .btn,
    .Button {
      font-size: ${fontSize}px !important;
    }
    
    /* ===== INJECTED ELEMENTS - Priority Section ===== */
    .adhd-priority-section,
    .priority-header,
    .priority-title {
      font-size: ${fontSize * 1.33}px !important;
    }
    
    .priority-card-title {
      font-size: ${fontSize * 1.2}px !important;
    }
    
    .priority-card-meta {
      font-size: ${fontSize}px !important;
    }
    
    .priority-badge {
      font-size: ${fontSize * 0.71}px !important;
    }
    
    .priority-action-btn {
      font-size: ${fontSize * 0.87}px !important;
    }
    
    .view-all-btn {
      font-size: ${fontSize * 0.93}px !important;
    }
    
    /* ===== INJECTED ELEMENTS - Affirmation Card ===== */
    .adhd-affirmation-text {
      font-size: ${fontSize * 1.2}px !important;
    }
    
    .adhd-affirmation-footer {
      font-size: ${fontSize * 0.71}px !important;
    }
    
    .affirm-text {
      font-size: ${fontSize * 1.07}px !important;
    }
    
    .affirm-label {
      font-size: ${fontSize * 0.8}px !important;
    }
    
    /* ===== INJECTED ELEMENTS - Timer Section ===== */
    .adhd-timer-section h3 {
      font-size: ${fontSize * 0.86}px !important;
    }
    
    .adhd-timer-text .time {
      font-size: ${fontSize * 2.57}px !important;
    }
    
    .adhd-timer-text .label {
      font-size: ${fontSize * 0.71}px !important;
    }
    
    .mini-time .time {
      font-size: ${fontSize * 1.87}px !important;
    }
    
    .mini-time .label {
      font-size: ${fontSize * 0.8}px !important;
    }
    
    /* ===== INJECTED ELEMENTS - Presets ===== */
    .preset span {
      font-size: ${fontSize * 0.71}px !important;
    }
    
    .preset strong {
      font-size: ${fontSize}px !important;
    }
    
    /* ===== INJECTED ELEMENTS - Buttons ===== */
    .adhd-start-btn {
      font-size: ${fontSize * 1.2}px !important;
    }
    
    .adhd-primary-btn {
      font-size: ${fontSize * 1.07}px !important;
    }
    
    .adhd-secondary-btn {
      font-size: ${fontSize * 1.07}px !important;
    }
    
    /* ===== INJECTED ELEMENTS - Progress Card ===== */
    .adhd-progress-card h4 {
      font-size: ${fontSize * 0.79}px !important;
    }
    
    .adhd-progress-card p {
      font-size: ${fontSize * 0.86}px !important;
    }
    
    /* ===== INJECTED ELEMENTS - Coming Up Enhancement ===== */
    #adhd-coming-up-enhancement,
    #adhd-coming-up-enhancement * {
      font-size: inherit !important;
    }
    
    #adhd-coming-up-enhancement .adhd-affirmation-text {
      font-size: ${fontSize * 1.07}px !important;
    }
    
    #adhd-coming-up-enhancement .adhd-affirmation-footer {
      font-size: ${fontSize * 0.8}px !important;
    }
    
    #adhd-coming-up-enhancement .adhd-timer-text .time {
      font-size: ${fontSize * 2.57}px !important;
    }
    
    #adhd-coming-up-enhancement .adhd-timer-text .label {
      font-size: ${fontSize * 0.71}px !important;
    }
    
    #adhd-coming-up-enhancement .preset strong {
      font-size: ${fontSize}px !important;
    }
    
    #adhd-coming-up-enhancement .adhd-start-btn {
      font-size: ${fontSize * 1.07}px !important;
    }
  `;
  document.head.appendChild(styleEl);
}

async function applyFontColor(color) {
  // Remove existing font color style if it exists
  let styleEl = document.getElementById('adhd-font-color-styles');
  if (styleEl) {
    styleEl.remove();
  }

  // "blue" means reset to Canvas original/default colors
  if (!color || color === null || color === undefined || color === 'blue') {
    // Reset to default if no color specified or "blue" selected - styles already removed above
    console.log('🎨 Removing font color override - resetting to Canvas default');
    return;
  }

  // Get current theme to adapt colors accordingly
  const settings = await chrome.storage.sync.get(['selectedTheme'], (data) => {
  const theme = data.selectedTheme || 'default';
  document.body.setAttribute('data-adhd-theme', theme);
  });
  
  const isWhite = color === 'white';
  const fontColor = isWhite ? '#ffffff' : '#000000';
  
  // Define dark color palettes for each theme (used when white font is selected)
  const darkThemePalettes = {
    default: {
      bg: '#1e293b',
      card: '#2d3748',
      cardHeader: '#374151',
      border: '#4b5563',
      accent: '#93c5fd',
      accentHover: '#bfdbfe'
    },
    dark: {
      bg: '#0f0f1a',
      card: '#1a1a2e',
      cardHeader: '#25253d',
      border: '#3a3a50',
      accent: '#8b9eff',
      accentHover: '#a8b4ff'
    },
    sage: {
      bg: '#1a2e1f',
      card: '#243328',
      cardHeader: '#2d3b32',
      border: '#3d4d42',
      accent: '#8bc49a',
      accentHover: '#a8d4b4'
    },
    lavender: {
      bg: '#1f1a2e',
      card: '#2a2438',
      cardHeader: '#352d40',
      border: '#4a3d5a',
      accent: '#b89fd8',
      accentHover: '#c9b4e4'
    },
    rose: {
      bg: '#2e1a1a',
      card: '#382424',
      cardHeader: '#402d2d',
      border: '#5a3d3d',
      accent: '#e8a8a8',
      accentHover: '#f0bfbf'
    },
    sky: {
      bg: '#1a2533',
      card: '#243040',
      cardHeader: '#2d3b4a',
      border: '#3d4d5f',
      accent: '#7ec4e8',
      accentHover: '#a0d4f0'
    }
  };
  
  // Define light color palettes for each theme (used when black font is selected)
  const lightThemePalettes = {
    default: {
      bg: '#ffffff',
      card: '#ffffff',
      cardHeader: '#f8f9fa',
      border: '#e5e7eb',
      accent: '#0066cc',
      accentHover: '#004499'
    },
    dark: {
      bg: '#f5f5f8',
      card: '#ffffff',
      cardHeader: '#f0f0f5',
      border: '#d8d8e0',
      accent: '#4a5dc8',
      accentHover: '#3a4ab0'
    },
    sage: {
      bg: '#f0f4f1',
      card: '#ffffff',
      cardHeader: '#e8efe9',
      border: '#d4e0d7',
      accent: '#4a7a5a',
      accentHover: '#3a6248'
    },
    lavender: {
      bg: '#f5f3f8',
      card: '#ffffff',
      cardHeader: '#efe8f5',
      border: '#e0d8e8',
      accent: '#7a5a98',
      accentHover: '#624880'
    },
    rose: {
      bg: '#faf5f5',
      card: '#ffffff',
      cardHeader: '#f5e8e8',
      border: '#e8d8d8',
      accent: '#a85a5a',
      accentHover: '#904848'
    },
    sky: {
      bg: '#f3f7fa',
      card: '#ffffff',
      cardHeader: '#e8f0f5',
      border: '#d4e0e8',
      accent: '#3a7a9a',
      accentHover: '#2a6280'
    }
  };
  
  // Select the appropriate palette
  const palette = isWhite 
    ? (darkThemePalettes[currentTheme] || darkThemePalettes.default)
    : (lightThemePalettes[currentTheme] || lightThemePalettes.default);

  console.log('🎨 Applying font color:', color, 'with theme:', currentTheme);

  // Create or update style element
  styleEl = document.createElement('style');
  styleEl.id = 'adhd-font-color-styles';
  styleEl.textContent = `
    /* Apply font color to main content areas */
    body,
    #application,
    .ic-app,
    .ic-Layout-contentWrapper,
    .ic-Layout-contentMain,
    #wrapper,
    #content {
      color: ${fontColor} !important;
      background-color: ${palette.bg} !important;
    }
    
    /* Dashboard header area - match page background */
    .ic-Dashboard-header__layout,
    .ic-Dashboard-header,
    #dashboard_header_container,
    .dashboard-header,
    [class*="DashboardHeader"],
    .ic-app-main-content,
    .ic-app-main-content__primary {
      background-color: ${palette.bg} !important;
      color: ${fontColor} !important;
    }
    
    /* Course cards - adapt to theme */
    .ic-DashboardCard,
    .ic-DashboardCard__box {
      background-color: ${palette.card} !important;
      border-color: ${palette.border} !important;
    }
    
    /* Card header/content areas */
    .ic-DashboardCard__header_content,
    .ic-DashboardCard__action-container {
      background-color: ${palette.cardHeader} !important;
    }
    
    /* Right sidebar */
    #right-side,
    #right-side-wrapper,
    .coming_up,
    .todo-list-header,
    .events_list,
    .Sidebar__TodoListContainer {
      background-color: ${palette.card} !important;
      color: ${fontColor} !important;
    }
    
    /* Content boxes and cards */
    .content-box,
    .card,
    .module,
    .item-group-container,
    .ig-list,
    .assignment-list,
    .discussion-list {
      background-color: ${palette.card} !important;
      border-color: ${palette.border} !important;
    }
    
    /* Apply to text elements */
    body p,
    body span:not(.ic-icon):not([class*="icon"]),
    body div:not([class*="icon"]):not([class*="Icon"]),
    body li,
    body td,
    body th,
    .ic-DashboardCard__header_title,
    .ic-DashboardCard__header_subtitle,
    .ic-DashboardCard__header-button,
    .ic-announcement-row__title,
    .ic-announcement-row__message,
    .ig-list .ig-title,
    .ig-list .ig-details,
    .user_content,
    .user_content p,
    .user_content span,
    .user_content div,
    .coming_up a,
    .todo-list a,
    #right-side a,
    #right-side span,
    #right-side div {
      color: ${fontColor} !important;
    }
    
    /* Apply to headings */
    body h1,
    body h2,
    body h3,
    body h4,
    body h5,
    body h6,
    .ic-DashboardCard__header_title,
    .ic-DashboardCard__header_subtitle {
      color: ${fontColor} !important;
    }
    
    /* Links with theme-appropriate accent color */
    body a,
    .ic-app a {
      color: ${palette.accent} !important;
    }
    
    body a:hover,
    .ic-app a:hover {
      color: ${palette.accentHover} !important;
    }
    
    /* Adjust form elements */
    input[type="text"],
    input[type="email"],
    input[type="password"],
    input[type="search"],
    textarea,
    select {
      color: ${fontColor} !important;
      background-color: ${palette.cardHeader} !important;
      border-color: ${palette.border} !important;
    }
    
    /* Adjust buttons */
    button:not(.ic-DashboardCard__header-button),
    .btn,
    .Button {
      color: ${fontColor} !important;
    }
    
    /* Tables */
    table,
    table th,
    table td,
    .ic-Table {
      background-color: ${palette.card} !important;
      border-color: ${palette.border} !important;
      color: ${fontColor} !important;
    }
    
    /* Breadcrumbs and navigation text */
    .ic-app-crumbs,
    .ic-app-crumbs a,
    nav[aria-label="breadcrumbs"] a {
      color: ${palette.accent} !important;
    }
  `;
  document.head.appendChild(styleEl);
}

// Handle request for daily affirmation
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'getDailyAffirmation') {
    getDailyAffirmation().then(data => {
      sendResponse(data);
    });
    return true; // IMPORTANT for async response
  }
  if (request.action === 'refreshAffirmation') {
  getDailyAffirmation().then(data => {
    window.postMessage({
      type: 'AFFIRMATION_DATA',
      data
    }, '*');
  });

  return true;
}
});

async function getDailyAffirmation() {
  const settings = await chrome.storage.sync.get([
    'affirmationCategory'
  ]);

  const category = settings.affirmationCategory || 'productivity';

  const affirmations = {
    motivation: [
      "You have the power to create change.",
      "Every step forward is progress.",
      "Your potential is limitless.",
      "Believe in yourself and all that you are.",
      "You are capable of amazing things.",
      "Today is full of possibilities."
    ],
    productivity: [
      "I am capable of achieving everything I set my mind to today.",
      "One task at a time. I've got this.",
      "My focus is sharp and my mind is clear.",
      "I accomplish great things when I stay focused.",
      "Progress, not perfection.",
      "I am productive and efficient."
    ],
    selfcare: [
      "I deserve rest and relaxation.",
      "Taking breaks makes me more effective.",
      "I am kind to myself today.",
      "My well-being is a priority.",
      "I listen to what my body needs.",
      "It's okay to take things slowly."
    ],
    confidence: [
      "I trust myself to make good decisions.",
      "I am worthy of success.",
      "My ideas and contributions matter.",
      "I am confident in my abilities.",
      "I embrace challenges as opportunities.",
      "I am stronger than I think."
    ],
    gratitude: [
      "I am grateful for this opportunity to learn.",
      "Every day brings new blessings.",
      "I appreciate the small moments.",
      "Gratitude turns what I have into enough.",
      "I am thankful for my journey.",
      "I find joy in the present moment."
    ],
    dailyzen: [
      "Breathe. You are exactly where you need to be.",
      "Peace begins with a calm mind.",
      "Let go of what you cannot control.",
      "Be present in this moment.",
      "Inner calm leads to outer success.",
      "Simplicity brings clarity."
    ]
  };

  const today = new Date().toDateString();
  const stored = await chrome.storage.local.get(['dailyAffirmation']);

  // If today's affirmation already exists → reuse it
  if (stored.dailyAffirmation && stored.dailyAffirmation.date === today) {
    return stored.dailyAffirmation;
  }

  const list = affirmations[category] || affirmations.productivity;
  const randomIndex = Math.floor(Math.random() * list.length);

  const daily = {
    text: list[randomIndex],
    category,
    date: today
  };

  await chrome.storage.local.set({ dailyAffirmation: daily });

  return daily;
}


async function downloadPageHTML() {
  try {
    // OLD: const fullHTML = document.documentElement.outerHTML;
    // NEW: Get clean text content to reduce payload size
    const pageContent = getPageTextContent();

    console.log('Sending page content to background script... Length:', pageContent.length);

    const response = await chrome.runtime.sendMessage({
      action: 'summarizePageToServer',
      html: pageContent, // We still call it 'html' for the contract, but it's cleaned text
      url: window.location.href
    });

    if (response && response.success) {
      console.log('Background script reported success:', response.result);
    } else {
      console.error('Background script reported failure:', response?.error);
    }

  } catch (error) {
    console.error('Error communicating with background script:', error);
  }
}

/**
 * Extracts clean text content from the page to reduce payload size.
 * Removes scripts, styles, and hidden elements.
 */
function getPageTextContent() {
  try {
    // Clone the body to avoid modifying the actual page
    const clone = document.body.cloneNode(true);

    // Remove unwanted elements
    const unwantedSelectors = [
      'script', 'style', 'noscript', 'iframe', 'svg',
      'nav', 'footer', 'header', '.ad', '.ads', '.advertisement',
      '[aria-hidden="true"]'
    ];

    unwantedSelectors.forEach(selector => {
      const elements = clone.querySelectorAll(selector);
      elements.forEach(el => el.remove());
    });

    // Get text content
    let text = clone.innerText || clone.textContent;

    // Clean up whitespace
    text = text.replace(/\s+/g, ' ').trim();

    // Add title for context
    const title = document.title;

    return `Title: ${title}\n\nContent:\n${text}`;
  } catch (e) {
    console.error('Error cleaning page content:', e);
    // Fallback to basic innerText
    return document.body.innerText;
  }
}

/**
 * Open extension as draggable panel on Canvas page
 */
async function openExtensionOverlay() {
  console.log('🎯 openExtensionOverlay called');

  // Check if panel already exists
  let existingPanel = document.getElementById('adhd-extension-panel');

  // If panel exists, save its position and state, then remove it completely
  // This ensures we always start fresh and avoid stale iframe issues
  let savedPosition = null;
  let savedSize = null;

  if (existingPanel) {
    console.log('Panel exists - removing and will restore from storage');

    // Always load position from storage when reopening
    // Position was saved when panel was closed or moved
    const panelStorageData = await chrome.storage.local.get(['panelPosition', 'panelSize']);
    if (panelStorageData.panelPosition) {
      savedPosition = panelStorageData.panelPosition;
      console.log('Loaded saved position from storage:', savedPosition);
    }
    if (panelStorageData.panelSize) {
      savedSize = panelStorageData.panelSize;
      console.log('Loaded saved size from storage:', savedSize);
    }

    // Remove the entire panel
    existingPanel.remove();
  }

  // Load saved position and size (use saved from existing panel if available, otherwise from storage)
  const storageData = await chrome.storage.local.get(['panelPosition', 'panelSize']);
  const finalSavedPosition = savedPosition || storageData.panelPosition;
  const finalSavedSize = savedSize || storageData.panelSize;

  // Determine initial position
  let topPos, rightPos, leftPos, bottomPos;

  if (finalSavedPosition) {
    // Use saved position - check both right and left
    if (finalSavedPosition.right && finalSavedPosition.right !== 'auto') {
      // Use saved right position
      topPos = finalSavedPosition.top || '20px';
      rightPos = finalSavedPosition.right;
      leftPos = 'auto';
      bottomPos = finalSavedPosition.bottom || 'auto';
    } else if (finalSavedPosition.left && finalSavedPosition.left !== 'auto') {
      // Use saved left position
      topPos = finalSavedPosition.top || '20px';
      leftPos = finalSavedPosition.left;
      rightPos = 'auto';
      bottomPos = finalSavedPosition.bottom || 'auto';
    } else {
      // Invalid saved position, use default
      topPos = '20px';
      rightPos = '20px';
      leftPos = 'auto';
      bottomPos = 'auto';
    }
  } else {
    // No saved position, use default on right side
    topPos = '20px';
    rightPos = '20px';
    leftPos = 'auto';
    bottomPos = 'auto';
  }

  console.log('Panel position restored:', { topPos, rightPos, leftPos, bottomPos, finalSavedPosition });

  // Determine initial size
  const defaultWidth = 380;
  const defaultHeight = 600;
  const panelWidth = finalSavedSize?.width || defaultWidth;
  const panelHeight = finalSavedSize?.height || defaultHeight;

  // Create panel container (no backdrop, just floating panel)
  panel = document.createElement('div');
  panel.id = 'adhd-extension-panel';
  panel.style.cssText = `
    position: fixed !important;
    top: ${topPos} !important;
    right: ${rightPos} !important;
    left: ${leftPos} !important;
    bottom: ${bottomPos} !important;
    width: ${panelWidth}px !important;
    height: ${panelHeight}px !important;
    min-width: 300px !important;
    min-height: 400px !important;
    max-width: calc(100vw - 40px) !important;
    max-height: calc(100vh - 40px) !important;
    background: #f5f7fa !important;
    border-radius: 16px !important;
    box-shadow: 0 20px 60px rgba(0, 0, 0, 0.3), 0 0 0 1px rgba(0, 0, 0, 0.1) !important;
    display: flex !important;
    flex-direction: column !important;
    z-index: 999999 !important;
    overflow: hidden !important;
    animation: slideInRight 0.3s ease !important;
    user-select: none !important;
    resize: none !important;
  `;

  // Get saved theme color for header
  const themeColors = {
    default: '#4a7fd7',
    dark: '#6b8cff',
    sage: '#6b9b7a',
    lavender: '#9b7bb8',
    rose: '#c98a8a',
    sky: '#5a9abb'
  };
  const savedSettings = await chrome.storage.sync.get(['selectedTheme']);
  const savedTheme = savedSettings.selectedTheme || 'default';
  const headerColor = themeColors[savedTheme] || '#4a7fd7';

  // Create draggable header
  header = document.createElement('div');
  header.id = 'adhd-extension-header';
  header.style.cssText = `
    background: ${headerColor} !important;
    color: white !important;
    padding: 12px 16px !important;
    display: flex !important;
    align-items: center !important;
    justify-content: space-between !important;
    cursor: move !important;
    user-select: none !important;
    border-radius: 16px 16px 0 0 !important;
  `;

  // Header title
  const headerTitle = document.createElement('div');
  headerTitle.style.cssText = `
    display: flex !important;
    align-items: center !important;
    gap: 8px !important;
    font-weight: 600 !important;
    font-size: 15px !important;
  `;
  headerTitle.innerHTML = `
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
      <rect x="3" y="3" width="7" height="7" rx="1"/>
      <rect x="14" y="3" width="7" height="7" rx="1"/>
      <rect x="3" y="14" width="7" height="7" rx="1"/>
      <circle cx="17.5" cy="17.5" r="3.5"/>
    </svg>
    <span>Focus Mode</span>
  `;

  // Header buttons container
  const headerButtons = document.createElement('div');
  headerButtons.style.cssText = `
    display: flex !important;
    align-items: center !important;
    gap: 8px !important;
  `;

  // Close button
  const closeBtn = document.createElement('button');
  closeBtn.innerHTML = '×';
  closeBtn.setAttribute('aria-label', 'Close');
  closeBtn.style.cssText = `
    width: 28px !important;
    height: 28px !important;
    background: rgba(255, 255, 255, 0.2) !important;
    border: none !important;
    border-radius: 6px !important;
    color: white !important;
    font-size: 24px !important;
    font-weight: 300 !important;
    cursor: pointer !important;
    display: flex !important;
    align-items: center !important;
    justify-content: center !important;
    transition: all 0.2s ease !important;
    line-height: 1 !important;
    padding: 0 !important;
  `;
  closeBtn.addEventListener('mouseenter', () => {
    closeBtn.style.background = 'rgba(255, 255, 255, 0.3)';
  });
  closeBtn.addEventListener('mouseleave', () => {
    closeBtn.style.background = 'rgba(255, 255, 255, 0.2)';
  });
  closeBtn.addEventListener('click', async (e) => {
    e.stopPropagation();
    // Save position and size before closing - use right positioning if on right side
    const rect = panel.getBoundingClientRect();
    const windowWidth = window.innerWidth;
    const panelWidth = rect.width;

    let positionToSave;
    if (rect.left > windowWidth / 2) {
      // Panel is on right side, save as right positioning
      const rightValue = windowWidth - rect.left - panelWidth;
      positionToSave = {
        top: `${rect.top}px`,
        right: `${Math.max(0, rightValue)}px`,
        left: 'auto',
        bottom: 'auto'
      };
    } else {
      // Panel is on left side, save as left positioning
      positionToSave = {
        top: `${rect.top}px`,
        right: 'auto',
        left: `${rect.left}px`,
        bottom: 'auto'
      };
    }

    await chrome.storage.local.set({
      panelPosition: positionToSave,
      panelSize: {
        width: rect.width,
        height: rect.height
      }
    });
    console.log('Position saved on close:', positionToSave);
    panel.style.display = 'none';
  });

  // Assemble header
  headerButtons.appendChild(closeBtn);
  header.appendChild(headerTitle);
  header.appendChild(headerButtons);

  // Create content container
  const content = document.createElement('div');
  content.id = 'adhd-extension-content';
  content.style.cssText = `
    flex: 1 !important;
    overflow: hidden !important;
    display: flex !important;
    flex-direction: column !important;
  `;

  // Create iframe to load extension
  const iframe = document.createElement('iframe');
  const extensionUrl = chrome.runtime.getURL('extension/extension.html');
  console.log('Creating iframe with URL:', extensionUrl);

  iframe.style.cssText = `
    width: 100% !important;
    height: 100% !important;
    border: none !important;
    background: #f5f7fa !important;
    flex: 1 !important;
  `;
  iframe.setAttribute('allowtransparency', 'true');

  // Add load and error handlers BEFORE setting src
  let loadTimeout;
  iframe.addEventListener('load', () => {
    console.log('Extension iframe loaded successfully on initial creation');
    if (loadTimeout) clearTimeout(loadTimeout);
  });

  iframe.addEventListener('error', (e) => {
    console.error('Extension iframe failed to load on initial creation:', e);
    if (loadTimeout) clearTimeout(loadTimeout);
    // Retry loading after a short delay
    setTimeout(() => {
      if (iframe && iframe.parentNode) {
        console.log('🔄 Retrying iframe load...');
        iframe.src = '';
        setTimeout(() => {
          if (iframe && iframe.parentNode) {
            iframe.src = extensionUrl;
          }
        }, 100);
      }
    }, 500);
  });

  // Set timeout to detect if iframe never loads
  loadTimeout = setTimeout(() => {
    console.warn('⚠️ Iframe load timeout - checking if content loaded');
    try {
      if (iframe.contentDocument && iframe.contentDocument.body) {
        console.log('Iframe content detected');
      } else {
        console.warn('Iframe appears blank, forcing reload');
        iframe.src = '';
        setTimeout(() => {
          if (iframe && iframe.parentNode) {
            iframe.src = extensionUrl;
          }
        }, 100);
      }
    } catch (e) {
      console.log('Cannot check iframe content (CORS), assuming it loaded');
    }
  }, 3000);

  // Create invisible resize handles (edges and corners)
  const createResizeHandle = (position, cursor) => {
    const handle = document.createElement('div');
    handle.className = `resize-handle resize-${position}`;
    
    // Invisible handles - only cursor changes
    const isCorner = ['nw', 'ne', 'sw', 'se'].includes(position);
    const isVertical = ['n', 's'].includes(position);
    const isHorizontal = ['e', 'w'].includes(position);
    
    handle.style.cssText = `
      position: absolute !important;
      background: transparent !important;
      z-index: 1000000 !important;
      cursor: ${cursor} !important;
    `;
    
    // Size and position based on type
    if (isCorner) {
      handle.style.width = '12px';
      handle.style.height = '12px';
    } else if (isVertical) {
      handle.style.width = 'calc(100% - 24px)';
      handle.style.height = '8px';
      handle.style.left = '12px';
    } else if (isHorizontal) {
      handle.style.width = '8px';
      handle.style.height = 'calc(100% - 24px)';
      handle.style.top = '12px';
    }
    
    // Position
    if (position.includes('n') || position === 'n') handle.style.top = '0';
    if (position.includes('s') || position === 's') handle.style.bottom = '0';
    if (position.includes('w') || position === 'w') handle.style.left = '0';
    if (position.includes('e') || position === 'e') handle.style.right = '0';
    
    return handle;
  };

  // Corner handles
  const resizeHandleTopLeft = createResizeHandle('nw', 'nw-resize');
  const resizeHandleTopRight = createResizeHandle('ne', 'ne-resize');
  const resizeHandleBottomLeft = createResizeHandle('sw', 'sw-resize');
  const resizeHandleBottomRight = createResizeHandle('se', 'se-resize');
  
  // Edge handles
  const resizeHandleTop = createResizeHandle('n', 'n-resize');
  const resizeHandleBottom = createResizeHandle('s', 's-resize');
  const resizeHandleLeft = createResizeHandle('w', 'w-resize');
  const resizeHandleRight = createResizeHandle('e', 'e-resize');

  // Resize functionality - use panel dataset to track state to avoid stale closures
  panel.dataset.isResizing = 'false';
  panel.dataset.resizeDirection = '';
  panel.dataset.resizeStartX = '0';
  panel.dataset.resizeStartY = '0';
  panel.dataset.resizeStartWidth = '0';
  panel.dataset.resizeStartHeight = '0';
  panel.dataset.resizeStartLeft = '0';
  panel.dataset.resizeStartTop = '0';

  const startResize = (e, direction) => {
    e.preventDefault();
    e.stopPropagation();
    
    const rect = panel.getBoundingClientRect();
    panel.dataset.isResizing = 'true';
    panel.dataset.resizeDirection = direction;
    panel.dataset.resizeStartX = e.clientX;
    panel.dataset.resizeStartY = e.clientY;
    panel.dataset.resizeStartWidth = rect.width;
    panel.dataset.resizeStartHeight = rect.height;
    panel.dataset.resizeStartLeft = rect.left;
    panel.dataset.resizeStartTop = rect.top;
    
    panel.style.transition = 'none';
    document.body.style.cursor = direction + '-resize';
    document.body.style.userSelect = 'none';
    
    // Disable pointer events on iframe during resize so mouse events aren't captured
    iframe.style.pointerEvents = 'none';
  };

  // Global resize handler that checks panel state
  const resize = (e) => {
    const targetPanel = document.getElementById('adhd-extension-panel');
    if (!targetPanel || targetPanel.dataset.isResizing !== 'true') return;
    
    e.preventDefault();
    
    const resizeDirection = targetPanel.dataset.resizeDirection;
    const resizeStartX = parseFloat(targetPanel.dataset.resizeStartX);
    const resizeStartY = parseFloat(targetPanel.dataset.resizeStartY);
    const resizeStartWidth = parseFloat(targetPanel.dataset.resizeStartWidth);
    const resizeStartHeight = parseFloat(targetPanel.dataset.resizeStartHeight);
    const resizeStartLeft = parseFloat(targetPanel.dataset.resizeStartLeft);
    const resizeStartTop = parseFloat(targetPanel.dataset.resizeStartTop);
    
    const deltaX = e.clientX - resizeStartX;
    const deltaY = e.clientY - resizeStartY;

    let newWidth = resizeStartWidth;
    let newHeight = resizeStartHeight;
    let newLeft = resizeStartLeft;
    let newTop = resizeStartTop;

    // Handle different resize directions
    if (resizeDirection.includes('e')) {
      newWidth = Math.max(300, Math.min(resizeStartWidth + deltaX, window.innerWidth - resizeStartLeft));
    }
    if (resizeDirection.includes('w')) {
      newWidth = Math.max(300, Math.min(resizeStartWidth - deltaX, resizeStartLeft + resizeStartWidth));
      newLeft = resizeStartLeft + (resizeStartWidth - newWidth);
    }
    if (resizeDirection.includes('s')) {
      newHeight = Math.max(400, Math.min(resizeStartHeight + deltaY, window.innerHeight - resizeStartTop));
    }
    if (resizeDirection.includes('n')) {
      newHeight = Math.max(400, Math.min(resizeStartHeight - deltaY, resizeStartTop + resizeStartHeight));
      newTop = resizeStartTop + (resizeStartHeight - newHeight);
    }

    // Apply constraints
    newWidth = Math.max(300, Math.min(newWidth, window.innerWidth - 20));
    newHeight = Math.max(400, Math.min(newHeight, window.innerHeight - 20));

    // Update panel size and position
    targetPanel.style.width = `${newWidth}px`;
    targetPanel.style.height = `${newHeight}px`;
    
    if (resizeDirection.includes('w')) {
      targetPanel.style.left = `${Math.max(0, newLeft)}px`;
      targetPanel.style.right = 'auto';
    }
    if (resizeDirection.includes('n')) {
      targetPanel.style.top = `${Math.max(0, newTop)}px`;
      targetPanel.style.bottom = 'auto';
    }
  };

  const endResize = () => {
    const targetPanel = document.getElementById('adhd-extension-panel');
    if (!targetPanel) return;
    
    // Always clean up cursor and user-select even if not resizing (safety)
    document.body.style.cursor = '';
    document.body.style.userSelect = '';
    
    // Re-enable pointer events on iframe
    const targetIframe = targetPanel.querySelector('iframe');
    if (targetIframe) {
      targetIframe.style.pointerEvents = '';
    }
    
    if (targetPanel.dataset.isResizing !== 'true') return;
    
    targetPanel.dataset.isResizing = 'false';
    targetPanel.style.transition = '';
    
    // Save size and position - use right positioning if on right side
    const rect = targetPanel.getBoundingClientRect();
    const windowWidth = window.innerWidth;
    const panelWidth = rect.width;
    
    let positionToSave;
    if (rect.left > windowWidth / 2) {
      // Panel is on right side, save as right positioning
      const rightValue = windowWidth - rect.left - panelWidth;
      positionToSave = {
        top: `${rect.top}px`,
        right: `${Math.max(0, rightValue)}px`,
        left: 'auto',
        bottom: 'auto'
      };
    } else {
      // Panel is on left side, save as left positioning
      positionToSave = {
        top: `${rect.top}px`,
        right: 'auto',
        left: `${rect.left}px`,
        bottom: 'auto'
      };
    }
    
    chrome.storage.local.set({
      panelSize: {
        width: rect.width,
        height: rect.height
      },
      panelPosition: positionToSave
    });
  };

  // Attach resize handlers - corners
  resizeHandleTopLeft.addEventListener('mousedown', (e) => startResize(e, 'nw'));
  resizeHandleTopRight.addEventListener('mousedown', (e) => startResize(e, 'ne'));
  resizeHandleBottomLeft.addEventListener('mousedown', (e) => startResize(e, 'sw'));
  resizeHandleBottomRight.addEventListener('mousedown', (e) => startResize(e, 'se'));
  
  // Attach resize handlers - edges
  resizeHandleTop.addEventListener('mousedown', (e) => startResize(e, 'n'));
  resizeHandleBottom.addEventListener('mousedown', (e) => startResize(e, 's'));
  resizeHandleLeft.addEventListener('mousedown', (e) => startResize(e, 'w'));
  resizeHandleRight.addEventListener('mousedown', (e) => startResize(e, 'e'));

  // Remove old handlers if they exist to prevent accumulation
  if (globalResizeHandler) {
    document.removeEventListener('mousemove', globalResizeHandler);
    window.removeEventListener('mousemove', globalResizeHandler);
  }
  if (globalResizeEndHandler) {
    document.removeEventListener('mouseup', globalResizeEndHandler);
    window.removeEventListener('mouseup', globalResizeEndHandler);
    window.removeEventListener('blur', globalResizeEndHandler);
    document.removeEventListener('mouseleave', globalResizeEndHandler);
  }
  
  // Store and add new handlers - use window for better event capture
  globalResizeHandler = resize;
  globalResizeEndHandler = endResize;
  window.addEventListener('mousemove', globalResizeHandler);
  window.addEventListener('mouseup', globalResizeEndHandler);
  
  // Safety: End resize if window loses focus (user clicked outside browser)
  window.addEventListener('blur', globalResizeEndHandler);
  
  // Safety: End resize if mouse leaves the document
  document.addEventListener('mouseleave', globalResizeEndHandler);

  // Drag functionality
  let isDragging = false;
  let startX;
  let startY;
  let startLeft;
  let startTop;

  header.addEventListener('mousedown', dragStart);
  
  // Remove old drag handlers if they exist
  if (globalDragHandler) {
    document.removeEventListener('mousemove', globalDragHandler);
    window.removeEventListener('mousemove', globalDragHandler);
  }
  if (globalDragEndHandler) {
    document.removeEventListener('mouseup', globalDragEndHandler);
    window.removeEventListener('mouseup', globalDragEndHandler);
    window.removeEventListener('blur', globalDragEndHandler);
    document.removeEventListener('mouseleave', globalDragEndHandler);
  }

  function dragStart(e) {
    if (e.target.closest('button')) return; // Don't drag if clicking buttons
    if (e.target.closest('.resize-handle')) return; // Don't drag if clicking resize handles
    const targetPanel = document.getElementById('adhd-extension-panel');
    if (targetPanel && targetPanel.dataset.isResizing === 'true') return; // Don't drag if resizing
    
    const rect = panel.getBoundingClientRect();
    startX = e.clientX;
    startY = e.clientY;
    startLeft = rect.left;
    startTop = rect.top;

    if (e.target === header || header.contains(e.target)) {
      isDragging = true;
      header.style.cursor = 'grabbing';
      panel.style.transition = 'none'; // Disable transitions while dragging
      // Disable pointer events on iframe during drag
      iframe.style.pointerEvents = 'none';
    }
  }

  function drag(e) {
    const targetPanel = document.getElementById('adhd-extension-panel');
    const isResizingNow = targetPanel && targetPanel.dataset.isResizing === 'true';
    
    if (isDragging && !isResizingNow) {
      e.preventDefault();
      const deltaX = e.clientX - startX;
      const deltaY = e.clientY - startY;

      const newLeft = startLeft + deltaX;
      const newTop = startTop + deltaY;

      // Keep panel within viewport bounds
      const maxLeft = window.innerWidth - panel.offsetWidth;
      const maxTop = window.innerHeight - panel.offsetHeight;

      const constrainedLeft = Math.max(0, Math.min(newLeft, maxLeft));
      const constrainedTop = Math.max(0, Math.min(newTop, maxTop));

      panel.style.left = `${constrainedLeft}px`;
      panel.style.top = `${constrainedTop}px`;
      panel.style.right = 'auto';
      panel.style.bottom = 'auto';
    }
  }

  function dragEnd(e) {
    // Re-enable pointer events on iframe
    iframe.style.pointerEvents = '';
    
    if (isDragging) {
      isDragging = false;
      header.style.cursor = 'move';
      panel.style.transition = ''; // Re-enable transitions

      // Save position - use right positioning if on right side
      const rect = panel.getBoundingClientRect();
      const windowWidth = window.innerWidth;
      const panelWidth = rect.width;

      let positionToSave;
      if (rect.left > windowWidth / 2) {
        // Panel is on right side, save as right positioning
        const rightValue = windowWidth - rect.left - panelWidth;
        positionToSave = {
          top: `${rect.top}px`,
          right: `${Math.max(0, rightValue)}px`,
          left: 'auto',
          bottom: 'auto'
        };
      } else {
        // Panel is on left side, save as left positioning
        positionToSave = {
          top: `${rect.top}px`,
          right: 'auto',
          left: `${rect.left}px`,
          bottom: 'auto'
        };
      }

      chrome.storage.local.set({
        panelPosition: positionToSave
      });
    }
  }
  
  // Store and add drag handlers - use window for better event capture
  globalDragHandler = drag;
  globalDragEndHandler = dragEnd;
  window.addEventListener('mousemove', globalDragHandler);
  window.addEventListener('mouseup', globalDragEndHandler);
  
  // Safety: End drag if window loses focus
  window.addEventListener('blur', globalDragEndHandler);
  
  // Safety: End drag if mouse leaves the document  
  document.addEventListener('mouseleave', globalDragEndHandler);

  // Close on Escape key
  const handleEscape = (e) => {
    if (e.key === 'Escape' && panel.style.display !== 'none') {
      panel.style.display = 'none';
    }
  };
  document.addEventListener('keydown', handleEscape);

  // Assemble panel - append to DOM FIRST, then set iframe src
  content.appendChild(iframe);
  panel.appendChild(header);
  panel.appendChild(content);
  
  // Add resize handles - corners
  panel.appendChild(resizeHandleTopLeft);
  panel.appendChild(resizeHandleTopRight);
  panel.appendChild(resizeHandleBottomLeft);
  panel.appendChild(resizeHandleBottomRight);
  
  // Add resize handles - edges
  panel.appendChild(resizeHandleTop);
  panel.appendChild(resizeHandleBottom);
  panel.appendChild(resizeHandleLeft);
  panel.appendChild(resizeHandleRight);
  
  // Append panel to DOM first
  document.body.appendChild(panel);

  // Save initial position after panel is in DOM (so first spawn position is saved)
  setTimeout(async () => {
    const rect = panel.getBoundingClientRect();
    const windowWidth = window.innerWidth;
    const panelWidth = rect.width;

    let positionToSave;
    if (rect.left > windowWidth / 2) {
      // Panel is on right side, save as right positioning
      const rightValue = windowWidth - rect.left - panelWidth;
      positionToSave = {
        top: `${rect.top}px`,
        right: `${Math.max(0, rightValue)}px`,
        left: 'auto',
        bottom: 'auto'
      };
    } else {
      // Panel is on left side, save as left positioning
      positionToSave = {
        top: `${rect.top}px`,
        right: 'auto',
        left: `${rect.left}px`,
        bottom: 'auto'
      };
    }

    await chrome.storage.local.set({
      panelPosition: positionToSave,
      panelSize: {
        width: rect.width,
        height: rect.height
      }
    });
  }, 100);

  // Wait a tick to ensure panel is in DOM, then set iframe src with cache bust
  await new Promise(resolve => setTimeout(resolve, 10));
  iframe.src = extensionUrl + '?t=' + Date.now();
  console.log('Iframe src set after panel added to DOM');


  // Add animations and styles
  if (!document.getElementById('adhd-panel-styles')) {
    const style = document.createElement('style');
    style.id = 'adhd-panel-styles';
    style.textContent = `
      @keyframes slideInRight {
        from {
          opacity: 0;
          transform: translateX(100%);
        }
        to {
          opacity: 1;
          transform: translateX(0);
        }
      }
      
      #adhd-extension-panel.minimized {
        height: auto !important;
      }
      
      #adhd-extension-panel.minimized #adhd-extension-content {
        display: none !important;
      }
      
      #adhd-extension-panel.minimized .resize-handle {
        display: none !important;
      }
    `;
    document.head.appendChild(style);
  }
}

/**
 * Inject extension button into Canvas page
 * REMOVED: Users now access extension via Chrome extension icon only
 */
function injectExtensionButton() {
  // Function removed - button injection disabled
  // Users should access the extension by clicking the extension icon in Chrome's toolbar
}