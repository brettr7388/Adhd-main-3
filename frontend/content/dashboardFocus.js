// content/dashboardFocus.js

(function () {
  console.log('[DashboardFocus] loaded');

  window.enableDashboardFocusUI = function (settings) {
    console.log('[DashboardFocus] enabling dashboard UI');
    injectPriorityStrip();
    //injectDashboardSidePanel();
    showFocusModeToast();
    hideCanvasFocusPill();
    observeComingUpPanel();
    waitForComingUpPanel(injectIntoComingUpPanel);
  };

  window.disableDashboardFocusUI = function () {
    console.log('[DashboardFocus] disabling dashboard UI');
    document.body.style.marginRight = '';
    removePriorityStrip();
    //removeDashboardSidePanel();
    removeComingUpEnhancement();
  };

  let timerState = {
  mode: 'work',          // 'work' | 'break'
  duration: 25 * 60,     // seconds
  remaining: 25 * 60,
  intervalId: null,
  running: false,
  preset: { work: 25, break: 5 }
};


  function injectPriorityStrip() {
    if (document.getElementById('adhd-priority-strip')) return;

    const dashboard = document.querySelector('#dashboard, .ic-Dashboard');
    if (!dashboard) return;

    const strip = document.createElement('div');
    strip.id = 'adhd-priority-strip';
    strip.style.marginBottom = '32px';

    dashboard.prepend(strip);

    loadAndRenderPriorityAssignments();
  }

  //NEED TO CALL ENDPOINT HERE
  let allAssignments = [];

    /*async function loadAndRenderPriorityAssignments() {
    try {
    const response = await fetch('https://sd-canvas.org/api/v1/courses/:course_id/assignments');
    const rawAssignments = await response.json();

    allAssignments = normalizeAssignments(rawAssignments);
    renderPrioritySection(allAssignments);
    } catch (err) {
    console.error('[Priority] Failed to load assignments', err);
    }*/
   async function loadAndRenderPriorityAssignments() {
  // 🔧 MOCK DATA (temporary)
 const rawAssignments = [
  // COP2500
  {
    id: 'cop2500-1',
    title: 'Project 1: Basic Algorithms',
    course: 'COP2500',
    due_at: mockDue(0, 23, 59), // TODAY 11:59 PM
    completed: false,
    url: '#'
  },

  // Gambling 101
  {
    id: 'gambling-1',
    title: 'Probability Worksheet',
    course: 'Gambling 101',
    due_at: mockDue(1, 18, 0), // TOMORROW 6:00 PM
    completed: false,
    url: '#'
  },

  // HUM2020
  {
    id: 'hum2020-1',
    title: 'Reflection Essay: Ethics & Society',
    course: 'HUM2020',
    due_at: mockDue(3, 17, 0), // IN 3 DAYS 5:00 PM
    completed: false,
    url: '#'
  },

  // Minting Shitcoins
  {
    id: 'crypto-1',
    title: 'Whitepaper Critique',
    course: 'Minting Shitcoins',
    due_at: mockDue(5, 23, 59), // OUTSIDE priority window
    completed: false,
    url: '#'
  },

  // Extra to test replacement logic
  {
    id: 'cop2500-2',
    title: 'Quiz 3: Loops & Conditionals',
    course: 'COP2500',
    due_at: mockDue(2, 12, 0), // IN 2 DAYS (can bump others)
    completed: false,
    url: '#'
  }
];

  allAssignments = normalizeAssignments(rawAssignments);
  renderPrioritySection(allAssignments);
}

function normalizeAssignments(raw) {
  return raw.map(a => ({
    id: a.id,
    title: a.title,
    course: a.course,
    dueAt: a.due_at || a.dueAt || a.deadline || null,
    completed: a.completed || false,
    url: a.url
  }));
}

function daysUntil(dueAt) {
  const now = new Date();
  const due = new Date(dueAt);

  // Normalize both to midnight
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const dueDate = new Date(due.getFullYear(), due.getMonth(), due.getDate());

  const diffMs = dueDate - today;
  return Math.round(diffMs / (1000 * 60 * 60 * 24));
}


function formatDueTime(dueAt) {
  if (!dueAt) return '';

  const date = new Date(dueAt);
  if(isNaN(date)) return null;

  return date.toLocaleTimeString([], {
    hour: 'numeric',
    minute: '2-digit'
  });
}

function mockDue(daysFromNow, hour, minute = 0) {
  const d = new Date();
  d.setDate(d.getDate() + daysFromNow);
  d.setHours(hour, minute, 0, 0);
  return d.toISOString();
}


function getPriorityMeta(dueAt) {
  const days = daysUntil(dueAt);

  if (days <= 0) return { label: 'Due Today', color: 'red' };
  if (days === 1) return { label: 'Tomorrow', color: 'amber' };
  if (days <= 3) return { label: `In ${days} Days`, color: 'blue' };

  return null;
}

function getPriorityAssignments(assignments) {
  return assignments
    .filter(a => !a.completed)
    .map(a => ({ ...a, priority: getPriorityMeta(a.dueAt), dueTime: formatDueTime(a.dueAt) }))
    .filter(a => a.priority !== null)
    .sort((a, b) => new Date(a.dueAt) - new Date(b.dueAt))
    .slice(0, 3);
}

function renderPrioritySection(assignments) {
  const container = document.getElementById('adhd-priority-strip');
  if (!container) return;

  const topThree = getPriorityAssignments(assignments);

  container.innerHTML = `
    <section class="adhd-priority-section">
      <div class="priority-header">
        <h2 class="text-xl font-bold text-slate-900">
          ! Priority This Week
        </h2>
        <button class="view-all-btn">View All Tasks</button>
      </div>

      <div class="priority-grid adhd-priority-grid">
        ${topThree.map(renderPriorityCard).join('')}
      </div>
    </section>
  `;
}

function renderPriorityCard(a) {
  return `
    <div class="priority-card priority-${a.priority.color}">
      <div class="priority-card-bg"></div>

      <div class="priority-card-header">
        <span class="priority-badge">${a.priority.label} ${a.dueTime ? `• ${a.dueTime}` : ''}</span>
      </div>

      <h3 class="priority-card-title">${a.title}</h3>
      <p class="priority-card-meta">${a.course}</p>

      <button class="priority-action-btn">
        Start Working
      </button>
    </div>
  `;
}

document.addEventListener('click', e => {
  const btn = e.target.closest('.priority-action-btn');
  if (!btn) return;

  const id = btn.dataset.id;
  const assignment = allAssignments.find(a => a.id === id);
  if (!assignment) return;

  assignment.completed = true;
  renderPrioritySection(allAssignments);
});

function waitForComingUpPanel(callback) {
  const interval = setInterval(() => {
    const panel = document.querySelector('#right-side-wrapper .events_list');
    if (panel) {
      clearInterval(interval);
      callback(panel);
    }
  }, 300);
}

function initComingUpEnhancement() {
  const panel = document.querySelector('#right-side-wrapper .events_list');
  if (panel) injectIntoComingUpPanel(panel);
}

function injectIntoComingUpPanel(comingUp) {
  if (!comingUp) {
    console.warn('[DashboardFocus] Coming Up panel not found');
    return;
  }

  // Prevent double injection
  if (document.getElementById('adhd-coming-up-enhancement')) return;

  const container = document.createElement('div');
  container.id = 'adhd-coming-up-enhancement';
  container.style.marginTop = '20px';

  container.innerHTML = `
    <!-- Affirmation -->
    <div class="adhd-affirmation-card">
      <p class="adhd-affirmation-text" id="adhd-affirmation-text">
        Loading affirmation...
      </p>
      <div class="adhd-affirmation-footer">
        ✨ Daily Affirmation ✨
      </div>
    </div>

    <!-- Full Circular Timer -->
    <div class="adhd-timer-section">

      <div class="adhd-timer-circle">
        <svg viewBox="0 0 200 200">
          <circle class="adhd-timer-bg" cx="100" cy="100" r="88" />
          <circle class="adhd-timer-progress" cx="100" cy="100" r="88" />
        </svg>

        <div class="adhd-timer-text">
          <span class="time">25:00</span>
          <span class="label">WORK SESSION</span>
        </div>
      </div>

      <div class="adhd-presets">
        <button class="preset active">
          <strong>25/5</strong>
        </button>
        <button class="preset">
          <strong>50/10</strong>
        </button>
      </div>

      <div class="adhd-controls">
        <button class="adhd-primary-btn adhd-start-btn">
          Start Session
        </button>
      </div>

    </div>
  `; 

  comingUp.prepend(container);

  setupPresetButtons(container);

  container.querySelector('.adhd-start-btn').onclick = startTimer;
  resetTimer();

  /*chrome.runtime.sendMessage(
  { action: 'getDailyAffirmation' },
  response => {
    if (!response) return;

    const textEl = container.querySelector('#adhd-affirmation-text');
    if (textEl) {
      textEl.textContent = `“${response.text}”`;
    }

    const footer = container.querySelector('.adhd-affirmation-footer');
    if (footer) {
      footer.textContent = `✨ ${response.category.toUpperCase()} ✨`;
    }
  }
);*/
}

function removeComingUpEnhancement() {
  document.getElementById('adhd-coming-up-enhancement')?.remove();
}

function observeComingUpPanel() {
  const wrapper = document.querySelector('#right-side-wrapper');
  if (!wrapper) return;

  const observer = new MutationObserver(() => {
    const panel = wrapper.querySelector('.events_list');
    if (panel && !document.getElementById('adhd-coming-up-enhancement')) {
      console.log('[DashboardFocus] Re-injecting Coming Up enhancement');
      injectIntoComingUpPanel(panel);
    }
  });

  observer.observe(wrapper, {
    childList: true,
    subtree: true
  });
}


function injectDashboardSidePanel() {
  if (document.getElementById('adhd-dashboard-panel')) return;

  const sidebar =
    document.querySelector('#right-side-wrapper') ||
    document.querySelector('#right-side') ||
    document.querySelector('.ic-app-main-content__secondary');

  if (!sidebar) return;

  // Hide existing Canvas sidebar content
  Array.from(sidebar.children).forEach(child => {
    child.style.display = 'none';
    child.dataset.adhdHidden = 'true';
  });

  const panel = document.createElement('aside');
  panel.id = 'adhd-dashboard-panel';

  panel.innerHTML = `
    <div class="adhd-panel-inner">

      <!-- Affirmation Card -->
      <div class="adhd-affirmation-card">
        <p class="adhd-affirmation-text">
          “I am focused and in control”
        </p>
        <div class="adhd-affirmation-footer">
          <span>✨Daily Affirmation✨</span>
        </div>
      </div>

      <!-- Focus Timer -->
      <div class="adhd-timer-section">
        <h3 style="font-size: 30px">Focus Timer</h3>

        <div class="adhd-timer-circle">
          <svg viewBox="0 0 200 200">
            <circle class="adhd-timer-bg" cx="100" cy="100" r="88" />
            <circle class="adhd-timer-progress" cx="100" cy="100" r="88" />
          </svg>
          <div class="adhd-timer-text">
            <span class="time">25:00</span>
            <span class="label" style="background-color: #ffffff; color:#d1a41a">Work Session</span>
          </div>
        </div>
      </div>

      <!-- Presets -->
      <div class="adhd-presets">
        <button class="preset active">
          <strong>25/5</strong>
        </button>
        <button class="preset">
          <strong>50/10</strong>
        </button>
      </div>

      <!-- Start Button -->
      <div class="adhd-controls">
        <button class="adhd-primary-btn adhd-start-btn">
            Start Session
        </button>
      </div>

      <!-- Progress -->
      <div class="adhd-progress-card">
        <h4>Today’s Focus</h4>
        <div class="adhd-progress-bars">
          <span class="done"></span>
          <span class="done"></span>
          <span class="done"></span>
          <span></span>
          <span></span>
        </div>
        <p>3 of 5 sessions completed</p>
      </div>

    </div>
  `;

    sidebar.appendChild(panel);
    setupPresetButtons(panel);
    panel.querySelector('.adhd-start-btn').onclick = startTimer;
    resetTimer();

  sidebar.appendChild(panel);
}

function setupPresetButtons(panel) {
  const presets = panel.querySelectorAll('.preset');

  presets.forEach(btn => {
    btn.addEventListener('click', () => {
      presets.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');

      if (btn.textContent.includes('25/5')) {
        timerState.preset = { work: 25, break: 5 };
      } else {
        timerState.preset = { work: 50, break: 10 };
      }

      resetTimer();
    });
  });
}

function renderRunningControls(panel) {
  const container = panel.querySelector('.adhd-controls');
  if(!container) return;

  container.innerHTML = `
    <button class="adhd-primary-btn adhd-pause-btn">Pause</button>
    <button class="adhd-secondary-btn adhd-end-btn">End</button>
  `;

  container.querySelector('.adhd-pause-btn').onclick = pauseTimer;
  container.querySelector('.adhd-end-btn').onclick = endTimer;
}

function renderStartButton(panel) {
  const container = panel.querySelector('.adhd-controls');
  if (!container) return;

  container.innerHTML = `
    <button class="adhd-primary-btn adhd-start-btn">Start Session</button>
  `;

  container.querySelector('.adhd-start-btn').onclick = startTimer;
}

function startTimer() {
  if (timerState.running) return;

  timerState.running = true;
  tick(); // immediate update

  timerState.intervalId = setInterval(tick, 1000);

  const panel = document.getElementById('adhd-coming-up-enhancement');
  renderRunningControls(panel);
}

function pauseTimer() {
  clearInterval(timerState.intervalId);
  timerState.intervalId = null;
  timerState.running = false;
}

function endTimer() {
  clearInterval(timerState.intervalId);
  timerState.intervalId = null;
  timerState.running = false;

  resetTimer();

  const panel = document.getElementById('adhd-coming-up-enhancement');
  renderStartButton(panel);
}

function tick() {
  timerState.remaining--;

  updateTimerUI();

  if (timerState.remaining <= 0) {
    switchMode();
  }
}

function switchMode() {
  timerState.mode = timerState.mode === 'work' ? 'break' : 'work';

  timerState.duration =
    (timerState.mode === 'work'
      ? timerState.preset.work
      : timerState.preset.break) * 60;

  timerState.remaining = timerState.duration;

  updateTimerUI();
}

function updateTimerUI() {
  const container = document.getElementById('adhd-coming-up-enhancement');
  if (!container) return;

  const timeEl = container.querySelector('.adhd-timer-text .time');
  const labelEl = container.querySelector('.adhd-timer-text .label');

  if (!timeEl || !labelEl) return;

  const mins = Math.floor(timerState.remaining / 60);
  const secs = timerState.remaining % 60;

  timeEl.textContent =
    `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

  labelEl.textContent =
    timerState.mode === 'work' ? 'WORK SESSION' : 'BREAK';
}

function resetTimer() {
  timerState.mode = 'work';
  timerState.duration = timerState.preset.work * 60;
  timerState.remaining = timerState.duration;

  updateTimerUI();
}


function showFocusModeToast() {
  if (document.getElementById('adhd-focus-toast')) return;

  const toast = document.createElement('div');
  toast.id = 'adhd-focus-toast';
  toast.textContent = '🎯 Focus Mode Enabled';

  document.body.appendChild(toast);

  // Auto-remove after animation
  setTimeout(() => {
    toast.classList.add('hide');
    setTimeout(() => toast.remove(), 500);
  }, 2000);
}

function hideCanvasFocusPill() {
  const style = document.createElement('style');
  style.id = 'adhd-hide-canvas-focus-pill';
  style.textContent = `
    body.adhd-focus-mode [aria-label*="Focus"],
    body.adhd-focus-mode [aria-label*="focus"],
    body.adhd-focus-mode [data-testid*="focus"],
    body.adhd-focus-mode .css-1gtoopq {
      display: none !important;
    }
  `;
  document.head.appendChild(style);
}


  function removePriorityStrip() {
    document.getElementById('adhd-priority-strip')?.remove();
  }

  window.addEventListener('message', event => {
  if (event.data?.type === 'AFFIRMATION_DATA') {
    const { text, category } = event.data.data;

    const textEl = document.querySelector('#adhd-affirmation-text');
    if (textEl) {
      textEl.textContent = `“${text}”`;
    }

    const footer = document.querySelector('.adhd-affirmation-footer');
    if (footer) {
      footer.textContent = `✨ ${category.toUpperCase()} ✨`;
    }
  }
});

  function removeDashboardSidePanel() {
  const panel = document.getElementById('adhd-dashboard-panel');
  if (panel) panel.remove();

  const sidebar =
    document.querySelector('#right-side-wrapper') ||
    document.querySelector('#right-side') ||
    document.querySelector('.ic-app-main-content__secondary');

  if (!sidebar){
    console.warn('[DashboardFocus] sidebar not found');
    return;
  }

  Array.from(sidebar.children).forEach(child => {
    if (child.dataset.adhdHidden === 'true') {
      child.style.display = '';
      delete child.dataset.adhdHidden;
    }
  });

  console.log('[DashboardFocus] restored Coming Up panel');
}

})();
