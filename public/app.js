// BMU CGPA Studio — Core Reactive Application Controller

import { BMU_PROGRAMS, RELATIVE_PRESETS } from './curriculum.js';
import {
  computeGradeCutoffs,
  evaluateGrade,
  calculateCohortStats,
  normalPDF,
  standardNormalCDF
} from './relative-engine.js';
import {
  calculateSGPA,
  calculateUpdatedCGPA,
  calculateRequiredSGPA,
  solveEndSemMarks
} from './endsem-solver.js';
import { BMUAIAdvisor } from './ai-advisor.js';
import { api } from './api.js';

const STORAGE_KEY = 'bmu_cgpa_studio_state';
const THEME_KEY = 'bmu_theme';
const DEGREE_CREDITS = 172;

// SVG Icon Helpers (Consistent 1.75px Lucide-style stroke icons)
const ICONS = {
  trash: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>',
  alert: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>',
  check: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>',
  user: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>',
  save: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/></svg>',
  folder: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>',
  logout: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>'
};

const STATE = {
  currentCGPA: 7.82,
  completedCredits: 42,
  targetCGPA: 8.50,
  programId: 'cse',
  semester: 3,
  relativePreset: 'moderate',
  isAbsolute: false,
  mean: 62,
  sd: 14,
  courses: [],
  cutoffs: [],
  activeTab: 'courses',
  selectedInspectCourseIndex: 0,
  solverStrategy: 'credit_priority',
  wizardStep: 1,
  modalWizardStep: 1,
  theme: 'light',
  geminiApiKey: '',
  currentUser: null,
  loadedPlanId: null,
  loadedPlanName: null,
  userPlans: [],
  pendingDeletePlanId: null,
  planSearchQuery: ''
};

const aiAdvisor = new BMUAIAdvisor();
let toastTimer = null;
let lastFocusedElement = null;

// Initialize App
document.addEventListener('DOMContentLoaded', () => {
  loadSavedState();
  initCurriculumCourses();
  updateCutoffs();
  setupEventListeners();
  renderAll();
  renderWizard(false, 1);
  renderWizard(true, 1);
  renderBellCurve();
  updateCopilotModeLabel();
  checkAuthStatus();
  checkBackendHealth();
});

// Load saved state & theme preference
function loadSavedState() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (parsed.currentCGPA !== undefined) STATE.currentCGPA = clamp(Number(parsed.currentCGPA), 0, 10);
      if (parsed.completedCredits !== undefined) STATE.completedCredits = clamp(Math.round(Number(parsed.completedCredits)), 0, DEGREE_CREDITS);
      if (parsed.targetCGPA !== undefined) STATE.targetCGPA = clamp(Number(parsed.targetCGPA), 0, 10);
      if (parsed.semester !== undefined) STATE.semester = Number(parsed.semester);
      if (parsed.programId !== undefined) STATE.programId = parsed.programId;
      if (parsed.relativePreset !== undefined) {
        STATE.relativePreset = parsed.relativePreset;
        STATE.isAbsolute = parsed.relativePreset === 'absolute';
      }
      if (parsed.mean !== undefined) STATE.mean = clamp(Number(parsed.mean), 30, 95);
      if (parsed.sd !== undefined) STATE.sd = clamp(Number(parsed.sd), 4, 30);
      if (parsed.geminiApiKey) {
        STATE.geminiApiKey = parsed.geminiApiKey;
        aiAdvisor.setApiKey(parsed.geminiApiKey);
      }
    }
    const savedTheme = localStorage.getItem(THEME_KEY) || 'light';
    applyTheme(savedTheme);
  } catch (err) {
    console.warn('Could not load saved workspace:', err);
  }
}

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      currentCGPA: STATE.currentCGPA,
      completedCredits: STATE.completedCredits,
      targetCGPA: STATE.targetCGPA,
      programId: STATE.programId,
      semester: STATE.semester,
      relativePreset: STATE.relativePreset,
      mean: STATE.mean,
      sd: STATE.sd,
      geminiApiKey: STATE.geminiApiKey
    }));
  } catch (err) {
    console.warn('Could not save workspace:', err);
  }
}

function applyTheme(theme) {
  STATE.theme = theme === 'dark' ? 'dark' : 'light';
  document.documentElement.setAttribute('data-theme', STATE.theme);
  const sunIcon = document.getElementById('themeIconSun');
  const moonIcon = document.getElementById('themeIconMoon');
  const toggleBtn = document.getElementById('themeToggleBtn');
  if (sunIcon && moonIcon) {
    sunIcon.style.display = STATE.theme === 'dark' ? 'block' : 'none';
    moonIcon.style.display = STATE.theme === 'dark' ? 'none' : 'block';
  }
  if (toggleBtn) {
    toggleBtn.setAttribute('aria-label', STATE.theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme');
    toggleBtn.setAttribute('title', STATE.theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme');
  }
}

// Initialize Curriculum Courses
function initCurriculumCourses() {
  const prog = BMU_PROGRAMS[STATE.programId] || BMU_PROGRAMS.cse;
  const semData = prog.semesters[STATE.semester] || prog.semesters[3] || prog.semesters[1];

  STATE.courses = semData.courses.map((c) => {
    const defInternal = Math.round(c.maxInternal * 0.74);
    const defEndSem = Math.round(c.maxEndSem * 0.78);
    return {
      code: c.code,
      name: c.name,
      credits: c.credits,
      type: c.type,
      maxInternal: c.maxInternal,
      maxEndSem: c.maxEndSem,
      internalMarks: defInternal,
      endSemMarks: defEndSem,
      gradeObj: null
    };
  });
}

function updateCutoffs() {
  STATE.cutoffs = computeGradeCutoffs(STATE.mean, STATE.sd, STATE.isAbsolute);
  STATE.courses.forEach((c) => {
    const total = Number(c.internalMarks || 0) + Number(c.endSemMarks || 0);
    c.gradeObj = evaluateGrade(total, STATE.cutoffs);
  });
}

// Event Listeners & Global Bindings
function setupEventListeners() {
  // Mobile menu drawer toggle
  const mobileNavBtn = document.getElementById('mobileNavToggleBtn');
  const headerMenu = document.getElementById('headerNavMenu');
  if (mobileNavBtn && headerMenu) {
    mobileNavBtn.addEventListener('click', () => {
      const isOpen = headerMenu.classList.toggle('open');
      mobileNavBtn.setAttribute('aria-expanded', String(isOpen));
    });
  }

  // Hero CTAs
  document.getElementById('heroPrimaryCta')?.addEventListener('click', () => {
    switchTab('solver');
    document.getElementById('main-workspace')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  document.getElementById('heroSecondaryCta')?.addEventListener('click', () => {
    switchTab('curve');
    document.getElementById('main-workspace')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  // Tab bar click + Left/Right keyboard accessibility
  const tabBtns = Array.from(document.querySelectorAll('.tab-btn'));
  tabBtns.forEach((btn, idx) => {
    btn.addEventListener('click', () => switchTab(btn.getAttribute('data-tab')));
    btn.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        const next = tabBtns[(idx + 1) % tabBtns.length];
        next.focus();
        switchTab(next.getAttribute('data-tab'));
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        const prev = tabBtns[(idx - 1 + tabBtns.length) % tabBtns.length];
        prev.focus();
        switchTab(prev.getAttribute('data-tab'));
      }
    });
  });

  // Validated baseline inputs
  bindNumericField('inputCurrentCGPA', 'errCurrentCGPA', 0, 10, false, (val) => {
    STATE.currentCGPA = val;
  });
  bindNumericField('inputCompletedCredits', 'errCompletedCredits', 0, DEGREE_CREDITS, true, (val) => {
    STATE.completedCredits = val;
  });
  bindNumericField('inputTargetCGPA', 'errTargetCGPA', 0, 10, false, (val) => {
    STATE.targetCGPA = val;
  });

  const programSemSelect = document.getElementById('selectProgramSemester');
  if (programSemSelect) {
    syncProgramSelectValue();
    programSemSelect.addEventListener('change', (e) => {
      const val = e.target.value;
      if (val === 'custom') {
        renderAll();
        return;
      }
      const [prog, sem] = val.split('-');
      STATE.programId = prog;
      STATE.semester = parseInt(sem, 10);
      initCurriculumCourses();
      updateCutoffs();
      saveState();
      renderAll();
      renderBellCurve();
    });
  }

  // Courses tab toolbar
  document.getElementById('btnAddCourse')?.addEventListener('click', openAddCourseModal);
  document.getElementById('btnResetCurriculum')?.addEventListener('click', resetToCurriculumDefault);
  document.getElementById('btnFillSample')?.addEventListener('click', fillSampleScores);
  document.getElementById('btnGoToSolver')?.addEventListener('click', () => switchTab('solver'));

  // Curve preset buttons
  document.querySelectorAll('.preset-btn').forEach((btn) => {
    btn.addEventListener('click', () => setRelativePreset(btn.getAttribute('data-preset')));
  });

  // Curve Mean & SD sliders + number inputs
  const curveMeanRange = document.getElementById('curveMeanRange');
  const curveMeanInput = document.getElementById('curveMeanInput');
  const curveSDRange = document.getElementById('curveSDRange');
  const curveSDInput = document.getElementById('curveSDInput');

  if (curveMeanRange && curveMeanInput) {
    const onMeanChange = (raw) => {
      const num = parseFloat(raw);
      if (Number.isNaN(num)) return;
      STATE.mean = clamp(num, 30, 95);
      curveMeanRange.value = STATE.mean;
      curveMeanInput.value = STATE.mean;
      STATE.relativePreset = 'custom';
      STATE.isAbsolute = false;
      syncCurveControlsState();
      saveState();
      renderAll();
      renderBellCurve();
    };
    curveMeanRange.addEventListener('input', (e) => onMeanChange(e.target.value));
    curveMeanInput.addEventListener('input', (e) => onMeanChange(e.target.value));
    curveMeanInput.addEventListener('blur', () => { curveMeanInput.value = STATE.mean; });
  }

  if (curveSDRange && curveSDInput) {
    const onSDChange = (raw) => {
      const num = parseFloat(raw);
      if (Number.isNaN(num)) return;
      STATE.sd = clamp(num, 4, 30);
      curveSDRange.value = STATE.sd;
      curveSDInput.value = STATE.sd;
      STATE.relativePreset = 'custom';
      STATE.isAbsolute = false;
      syncCurveControlsState();
      saveState();
      renderAll();
      renderBellCurve();
    };
    curveSDRange.addEventListener('input', (e) => onSDChange(e.target.value));
    curveSDInput.addEventListener('input', (e) => onSDChange(e.target.value));
    curveSDInput.addEventListener('blur', () => { curveSDInput.value = STATE.sd; });
  }

  document.getElementById('inspectCourseSelect')?.addEventListener('change', updateCurveInspection);
  document.getElementById('btnProcessCohort')?.addEventListener('click', processCohortInput);
  document.getElementById('btnSimulateCohort')?.addEventListener('click', generateSimulatedCohort);

  // Solver strategy selector
  document.getElementById('solverStrategySelect')?.addEventListener('change', recalculateSolver);

  // Copilot chat & chips
  document.getElementById('chatForm')?.addEventListener('submit', handleChatSubmit);
  document.getElementById('btnConfigApiKey')?.addEventListener('click', openApiKeyModal);
  document.querySelectorAll('.chip-btn').forEach((chip) => {
    chip.addEventListener('click', () => sendQuickPrompt(chip.getAttribute('data-prompt')));
  });

  // Header utilities
  document.getElementById('themeToggleBtn')?.addEventListener('click', () => {
    const next = STATE.theme === 'dark' ? 'light' : 'dark';
    applyTheme(next);
    localStorage.setItem(THEME_KEY, next);
    renderBellCurve();
  });
  document.getElementById('exportPlanBtn')?.addEventListener('click', () => window.print());
  document.getElementById('openWizardBtn')?.addEventListener('click', openWizardModal);

  // Modals: Auth
  document.getElementById('authTabLogin')?.addEventListener('click', () => switchAuthTab('login'));
  document.getElementById('authTabRegister')?.addEventListener('click', () => switchAuthTab('register'));
  document.getElementById('loginForm')?.addEventListener('submit', handleLoginSubmit);
  document.getElementById('registerForm')?.addEventListener('submit', handleRegisterSubmit);

  // Modals: Save & Cloud Plans
  document.getElementById('savePlanForm')?.addEventListener('submit', handleSavePlanSubmit);
  document.getElementById('updateLoadedPlanBtn')?.addEventListener('click', handleUpdatePlanClick);
  document.getElementById('btnRefreshPlans')?.addEventListener('click', refreshUserPlans);
  document.getElementById('planSearchInput')?.addEventListener('input', (e) => {
    STATE.planSearchQuery = e.target.value.trim().toLowerCase();
    renderCloudPlansList();
  });

  // Modals: Add Custom Course & API Key
  document.getElementById('addCourseForm')?.addEventListener('submit', handleAddCustomCourseSubmit);
  document.getElementById('apiKeyForm')?.addEventListener('submit', handleApiKeySubmit);
  document.getElementById('clearApiKeyBtn')?.addEventListener('click', handleClearApiKey);

  // Generic modal close buttons & backdrop click + Escape key
  document.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', () => closeModalById(btn.getAttribute('data-close-modal')));
  });
  document.querySelectorAll('.modal-overlay').forEach((overlay) => {
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) closeModalById(overlay.id);
    });
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      const openModal = document.querySelector('.modal-overlay.open');
      if (openModal) closeModalById(openModal.id);
    }
  });

  // Responsive canvas observer
  const canvas = document.getElementById('bellCurveCanvas');
  if (canvas && typeof ResizeObserver !== 'undefined') {
    const observer = new ResizeObserver(() => {
      if (STATE.activeTab === 'curve') renderBellCurve();
    });
    observer.observe(canvas);
  }
  window.addEventListener('resize', () => {
    if (STATE.activeTab === 'curve') renderBellCurve();
  });

  syncCurveControlsState();
}

function bindNumericField(inputId, errorId, min, max, isInteger, onValid) {
  const input = document.getElementById(inputId);
  const errorEl = document.getElementById(errorId);
  if (!input) return;

  input.value = STATE[inputId === 'inputCurrentCGPA' ? 'currentCGPA' : inputId === 'inputCompletedCredits' ? 'completedCredits' : 'targetCGPA'];

  input.addEventListener('input', () => {
    const raw = input.value.trim();
    const parsed = isInteger ? parseInt(raw, 10) : parseFloat(raw);
    if (raw === '' || Number.isNaN(parsed)) {
      input.classList.add('is-invalid');
      if (errorEl) errorEl.textContent = `Enter a value between ${min} and ${max}.`;
      return;
    }
    if (parsed < min || parsed > max) {
      input.classList.add('is-invalid');
      if (errorEl) errorEl.textContent = `Must be between ${min} and ${max}.`;
      return;
    }

    input.classList.remove('is-invalid');
    if (errorEl) errorEl.textContent = '';
    onValid(parsed);
    saveState();
    renderAll();
  });

  input.addEventListener('blur', () => {
    const key = inputId === 'inputCurrentCGPA' ? 'currentCGPA' : inputId === 'inputCompletedCredits' ? 'completedCredits' : 'targetCGPA';
    input.value = STATE[key];
    input.classList.remove('is-invalid');
    if (errorEl) errorEl.textContent = '';
  });
}

function syncProgramSelectValue() {
  const select = document.getElementById('selectProgramSemester');
  if (!select) return;
  const targetVal = `${STATE.programId}-${STATE.semester}`;
  const hasOption = Array.from(select.options).some((opt) => opt.value === targetVal);
  select.value = hasOption ? targetVal : 'custom';
}

// Master Render
function renderAll() {
  updateCutoffs();
  renderKPIs();
  renderCoursesTable();
  renderCutoffsList();
  renderSolverTab();
  populateInspectDropdown();
  updateCurveInspection();
}

// Render Live Academic Ledger
function renderKPIs() {
  const currentC = STATE.currentCGPA;
  const compCr = STATE.completedCredits;
  const targetC = STATE.targetCGPA;
  const totalSemCredits = STATE.courses.reduce((sum, c) => sum + (Number(c.credits) || 0), 0);

  const reqResult = calculateRequiredSGPA(currentC, compCr, targetC, totalSemCredits);
  const semSGPA = calculateSGPA(STATE.courses);
  const projCGPA = calculateUpdatedCGPA(currentC, compCr, semSGPA, totalSemCredits);
  const delta = targetC - currentC;

  setText('kpiCurrentCGPA', currentC.toFixed(2));
  setText('kpiCompletedCreditsText', `${compCr} / ${DEGREE_CREDITS} credits`);
  setText('kpiTargetCGPA', targetC.toFixed(2));

  const elDelta = document.getElementById('kpiDeltaCGPA');
  if (elDelta) {
    if (delta > 0) {
      elDelta.textContent = `+${delta.toFixed(2)} increase needed`;
    } else if (delta < 0) {
      elDelta.textContent = `${delta.toFixed(2)} buffer below current`;
    } else {
      elDelta.textContent = 'Maintain current standing';
    }
  }

  setText('kpiRequiredSGPA', reqResult.requiredSGPA.toFixed(2));

  const elFeasBadge = document.getElementById('kpiFeasibilityBadge');
  const elFeasDesc = document.getElementById('kpiFeasibilityDesc');
  if (elFeasBadge && elFeasDesc) {
    const labelMap = {
      GUARANTEED: { text: 'Guaranteed', cls: 'status-info' },
      ACHIEVABLE: { text: 'Achievable', cls: 'status-success' },
      CHALLENGING: { text: 'Challenging', cls: 'status-warning' },
      EXTREME: { text: 'Extreme', cls: 'status-warning' },
      IMPOSSIBLE_THIS_SEM: { text: 'Unreachable', cls: 'status-danger' }
    };
    const meta = labelMap[reqResult.feasibility] || { text: reqResult.feasibility, cls: 'status-neutral' };
    elFeasBadge.textContent = meta.text;
    elFeasBadge.className = `status-badge ${meta.cls}`;
    elFeasDesc.textContent = reqResult.statusMessage;
  }

  setText('kpiProjectedCGPA', projCGPA.toFixed(2));
  setText('kpiCurrentSemSGPA', semSGPA.toFixed(2));
  setText('kpiPercentage', `${(projCGPA * 10).toFixed(1)}%`);

  const progressPct = Math.min(100, Math.round(((compCr + totalSemCredits) / DEGREE_CREDITS) * 100));
  setText('kpiDegreeProgress', `${progressPct}% of ${DEGREE_CREDITS} cr degree`);

  setText('simSemSGPADisplay', semSGPA.toFixed(2));
  setText('simCGPADisplay', projCGPA.toFixed(2));
  setText('currentSemCreditsBadge', `${totalSemCredits} credits total`);
}

// Render Courses Table (Tab 1) with Synced Sliders + Numeric Inputs
function renderCoursesTable() {
  const tbody = document.getElementById('coursesTableBody');
  if (!tbody) return;
  tbody.innerHTML = '';

  STATE.courses.forEach((c, idx) => {
    const internal = Number(c.internalMarks || 0);
    const endSem = Number(c.endSemMarks || 0);
    const total = internal + endSem;
    const grade = c.gradeObj || evaluateGrade(total, STATE.cutoffs);
    const gradeClass = getGradeBadgeClass(grade.grade);
    const hasEndSem = Number(c.maxEndSem) > 0;

    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td data-label="Code" class="course-code-cell">${escapeHtml(c.code)}</td>
      <td class="cell-primary">
        <div class="course-name-title">${escapeHtml(c.name)}</div>
        <div class="course-type-sub">${escapeHtml(c.type)} · ${escapeHtml(c.code)}</div>
      </td>
      <td data-label="Credits">
        <span class="meta-pill">${c.credits} cr</span>
      </td>
      <td data-label="Internal">
        <div class="slider-pair">
          <input
            type="range"
            class="range-slider"
            min="0"
            max="${c.maxInternal}"
            step="1"
            value="${internal}"
            aria-label="Internal marks slider for ${escapeHtml(c.name)}"
            data-course-idx="${idx}"
            data-field="internal"
          />
          <input
            type="number"
            class="mark-inline-input"
            min="0"
            max="${c.maxInternal}"
            step="1"
            value="${internal}"
            aria-label="Internal marks value for ${escapeHtml(c.name)}"
            data-course-idx="${idx}"
            data-field="internal"
          />
          <span class="mark-max-suffix">/${c.maxInternal}</span>
        </div>
      </td>
      <td data-label="End-Sem">
        ${hasEndSem ? `
          <div class="slider-pair">
            <input
              type="range"
              class="range-slider"
              min="0"
              max="${c.maxEndSem}"
              step="1"
              value="${endSem}"
              aria-label="End-sem marks slider for ${escapeHtml(c.name)}"
              data-course-idx="${idx}"
              data-field="endSem"
            />
            <input
              type="number"
              class="mark-inline-input"
              min="0"
              max="${c.maxEndSem}"
              step="1"
              value="${endSem}"
              aria-label="End-sem marks value for ${escapeHtml(c.name)}"
              data-course-idx="${idx}"
              data-field="endSem"
            />
            <span class="mark-max-suffix">/${c.maxEndSem}</span>
          </div>
        ` : `<span class="meta-pill">Internal evaluation only</span>`}
      </td>
      <td data-label="Total">
        <strong>${total}</strong> <span class="mark-max-suffix">/100</span>
      </td>
      <td data-label="Grade">
        <span class="grade-badge ${gradeClass}">${grade.grade}</span>
        <span class="mark-max-suffix" style="margin-left: 4px;">${grade.points} pts</span>
      </td>
      <td data-label="Action">
        <button
          type="button"
          class="btn btn-danger-ghost btn-icon btn-sm"
          aria-label="Remove ${escapeHtml(c.name)}"
          title="Remove course"
          data-delete-idx="${idx}"
        >
          ${ICONS.trash}
        </button>
      </td>
    `;
    tbody.appendChild(tr);
  });

  // Attach listeners to course inputs without re-rendering full table while dragging slider
  tbody.querySelectorAll('input[data-course-idx]').forEach((el) => {
    el.addEventListener('input', (e) => {
      const idx = parseInt(el.getAttribute('data-course-idx'), 10);
      const field = el.getAttribute('data-field');
      const course = STATE.courses[idx];
      if (!course) return;

      const maxVal = field === 'internal' ? course.maxInternal : course.maxEndSem;
      const numeric = clamp(parseFloat(e.target.value) || 0, 0, maxVal);
      if (field === 'internal') course.internalMarks = numeric;
      else course.endSemMarks = numeric;

      // Sync sibling input/slider in same cell & update row total/grade in-place for smooth interaction
      const row = el.closest('tr');
      const cell = el.closest('td');
      cell?.querySelectorAll(`input[data-field="${field}"]`).forEach((sibling) => {
        if (sibling !== el) sibling.value = numeric;
      });

      const total = Number(course.internalMarks || 0) + Number(course.endSemMarks || 0);
      course.gradeObj = evaluateGrade(total, STATE.cutoffs);
      const totalCell = row?.querySelector('td[data-label="Total"]');
      if (totalCell) totalCell.innerHTML = `<strong>${total}</strong> <span class="mark-max-suffix">/100</span>`;

      const gradeCell = row?.querySelector('td[data-label="Grade"]');
      if (gradeCell) {
        const gradeClass = getGradeBadgeClass(course.gradeObj.grade);
        gradeCell.innerHTML = `<span class="grade-badge ${gradeClass}">${course.gradeObj.grade}</span> <span class="mark-max-suffix" style="margin-left: 4px;">${course.gradeObj.points} pts</span>`;
      }

      renderKPIs();
      renderSolverTab();
      updateCurveInspection();
      if (STATE.activeTab === 'curve') renderBellCurve();
    });
  });

  tbody.querySelectorAll('button[data-delete-idx]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = parseInt(btn.getAttribute('data-delete-idx'), 10);
      deleteCourse(idx);
    });
  });
}

window.deleteCourse = function (idx) {
  if (STATE.courses.length <= 1) {
    showToast('At least one course must remain in the semester.', 'error');
    return;
  }
  const removed = STATE.courses.splice(idx, 1)[0];
  renderAll();
  renderBellCurve();
  showToast(`Removed ${removed.code} from this semester.`, 'info');
};

window.resetToCurriculumDefault = function () {
  initCurriculumCourses();
  renderAll();
  renderBellCurve();
  showToast('Restored official BMU semester curriculum.', 'info');
};

window.fillSampleScores = function () {
  STATE.courses.forEach((c) => {
    c.internalMarks = Math.round(c.maxInternal * 0.88);
    c.endSemMarks = Math.round(c.maxEndSem * 0.86);
  });
  renderAll();
  renderBellCurve();
  showToast('Applied high-score simulation across courses.', 'info');
};

// Custom Course Modal (Replaces sequential browser prompts)
function openAddCourseModal() {
  const errEl = document.getElementById('addCourseError');
  if (errEl) errEl.style.display = 'none';
  document.getElementById('customCourseCode').value = `CSE${STATE.courses.length + 3}01`;
  document.getElementById('customCourseName').value = '';
  document.getElementById('customCourseCredits').value = '4';
  document.getElementById('customCourseMaxInt').value = '50';
  document.getElementById('customCourseMaxEnd').value = '50';
  openModalById('addCourseModal', 'customCourseName');
}

function handleAddCustomCourseSubmit(e) {
  e.preventDefault();
  const code = document.getElementById('customCourseCode')?.value.trim().toUpperCase();
  const name = document.getElementById('customCourseName')?.value.trim();
  const credits = parseInt(document.getElementById('customCourseCredits')?.value, 10);
  const maxInternal = parseInt(document.getElementById('customCourseMaxInt')?.value, 10);
  const maxEndSem = parseInt(document.getElementById('customCourseMaxEnd')?.value, 10);
  const errEl = document.getElementById('addCourseError');

  if (!code || !name) {
    if (errEl) {
      errEl.textContent = 'Please provide both a course code and course name.';
      errEl.style.display = 'block';
    }
    return;
  }

  if (maxInternal + maxEndSem !== 100) {
    if (errEl) {
      errEl.textContent = 'Max Internal + Max End-Sem must sum to 100.';
      errEl.style.display = 'block';
    }
    return;
  }

  STATE.courses.push({
    code,
    name,
    credits: clamp(credits || 3, 1, 12),
    type: 'Elective / Custom',
    maxInternal,
    maxEndSem,
    internalMarks: Math.round(maxInternal * 0.72),
    endSemMarks: Math.round(maxEndSem * 0.76),
    gradeObj: null
  });

  closeModalById('addCourseModal');
  renderAll();
  renderBellCurve();
  showToast(`Added ${code}: ${name}.`, 'success');
}

// Render Cutoffs Sidebar (Tab 2)
function renderCutoffsList() {
  const container = document.getElementById('cutoffTableContainer');
  if (!container) return;
  container.innerHTML = '';

  STATE.cutoffs.forEach((item) => {
    const gradeClass = getGradeBadgeClass(item.grade);
    const row = document.createElement('div');
    row.className = 'cutoff-row';
    row.innerHTML = `
      <div style="display: flex; align-items: center; gap: 8px;">
        <span class="grade-badge ${gradeClass}">${item.grade}</span>
        <span>${item.points} pts</span>
      </div>
      <strong>${escapeHtml(item.displayRange)}</strong>
    `;
    container.appendChild(row);
  });
}

// Relative Curve Presets
window.setRelativePreset = function (presetKey) {
  STATE.relativePreset = presetKey;
  if (presetKey === 'absolute') {
    STATE.isAbsolute = true;
  } else {
    STATE.isAbsolute = false;
    const p = RELATIVE_PRESETS[presetKey] || RELATIVE_PRESETS.moderate;
    STATE.mean = p.mean;
    STATE.sd = p.sd;
  }

  syncCurveControlsState();
  saveState();
  renderAll();
  renderBellCurve();
};

function syncCurveControlsState() {
  const meanRange = document.getElementById('curveMeanRange');
  const meanInput = document.getElementById('curveMeanInput');
  const sdRange = document.getElementById('curveSDRange');
  const sdInput = document.getElementById('curveSDInput');
  const notice = document.getElementById('absoluteScaleNotice');
  const modeBadge = document.getElementById('activeCurveModeBadge');

  if (meanRange) { meanRange.value = STATE.mean; meanRange.disabled = STATE.isAbsolute; }
  if (meanInput) { meanInput.value = STATE.mean; meanInput.disabled = STATE.isAbsolute; }
  if (sdRange) { sdRange.value = STATE.sd; sdRange.disabled = STATE.isAbsolute; }
  if (sdInput) { sdInput.value = STATE.sd; sdInput.disabled = STATE.isAbsolute; }
  if (notice) notice.style.display = STATE.isAbsolute ? 'block' : 'none';

  if (modeBadge) {
    if (STATE.isAbsolute) {
      modeBadge.textContent = 'Absolute Scale (<30 students)';
      modeBadge.className = 'status-badge status-warning';
    } else {
      const p = RELATIVE_PRESETS[STATE.relativePreset];
      modeBadge.textContent = p ? p.label : `Custom N(μ=${STATE.mean}, σ=${STATE.sd})`;
      modeBadge.className = 'status-badge status-success';
    }
  }

  document.querySelectorAll('.preset-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.getAttribute('data-preset') === STATE.relativePreset);
  });
}

// Curve Course Inspector
function populateInspectDropdown() {
  const select = document.getElementById('inspectCourseSelect');
  if (!select) return;

  const prevVal = select.value;
  select.innerHTML = '';

  STATE.courses.forEach((c, idx) => {
    const opt = document.createElement('option');
    opt.value = idx;
    opt.textContent = `${c.code}: ${c.name} (${c.credits} cr)`;
    select.appendChild(opt);
  });

  if (prevVal !== '' && STATE.courses[prevVal]) {
    select.value = prevVal;
    STATE.selectedInspectCourseIndex = parseInt(prevVal, 10);
  } else {
    select.value = '0';
    STATE.selectedInspectCourseIndex = 0;
  }
}

window.updateCurveInspection = function () {
  const select = document.getElementById('inspectCourseSelect');
  const details = document.getElementById('inspectedScoreDetails');
  if (!select || !details) return;

  const idx = parseInt(select.value, 10) || 0;
  STATE.selectedInspectCourseIndex = idx;
  const c = STATE.courses[idx];
  if (!c) return;

  const total = Number(c.internalMarks || 0) + Number(c.endSemMarks || 0);
  const grade = c.gradeObj || evaluateGrade(total, STATE.cutoffs);
  const gradeClass = getGradeBadgeClass(grade.grade);

  let standingText = 'Absolute scale';
  if (!STATE.isAbsolute && STATE.sd > 0) {
    const z = (total - STATE.mean) / STATE.sd;
    const pct = Math.round(standardNormalCDF(z) * 100);
    standingText = `${pct}th percentile (${z >= 0 ? '+' : ''}${z.toFixed(2)}σ)`;
  }

  details.innerHTML = `
    <div>
      <div>Total: <strong>${total}/100</strong></div>
      <div style="font-size: 0.75rem; color: var(--text-muted);">${standingText}</div>
    </div>
    <span class="grade-badge ${gradeClass}">${grade.grade} (${grade.points} pts)</span>
  `;

  if (STATE.activeTab === 'curve') renderBellCurve();
};

// Cohort Batch Modeler (with clean inline feedback banner)
window.processCohortInput = function () {
  const input = document.getElementById('cohortRawInput');
  const banner = document.getElementById('cohortResultBanner');
  if (!input || !input.value.trim()) {
    showCohortBanner('Enter or paste at least 3 scores between 0 and 100 separated by commas or spaces.', 'error');
    return;
  }

  const raw = input.value.split(/[\s,]+/);
  const stats = calculateCohortStats(raw);
  if (stats.count < 3) {
    showCohortBanner('Could not find at least 3 valid numeric scores between 0 and 100.', 'error');
    return;
  }

  STATE.mean = clamp(stats.mean, 30, 95);
  STATE.sd = clamp(stats.sd, 4, 30);
  STATE.relativePreset = 'custom';
  STATE.isAbsolute = false;

  syncCurveControlsState();
  saveState();
  renderAll();
  renderBellCurve();

  showCohortBanner(
    `<strong>Cohort calibrated (N = ${stats.count}):</strong> Mean μ = <strong>${stats.mean}</strong> · Std Dev σ = <strong>${stats.sd}</strong> · Median = <strong>${stats.median}</strong> · Range: ${stats.min}–${stats.max}`,
    'success'
  );
  if (banner) banner.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
};

window.generateSimulatedCohort = function () {
  const marks = [];
  for (let i = 0; i < 60; i++) {
    const u = Math.max(0.0001, Math.random());
    const v = Math.random();
    const z = Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);
    const score = clamp(Math.round(63 + z * 13.5), 25, 99);
    marks.push(score);
  }
  const input = document.getElementById('cohortRawInput');
  if (input) {
    input.value = marks.join(', ');
    processCohortInput();
  }
};

function showCohortBanner(html, type) {
  const banner = document.getElementById('cohortResultBanner');
  if (!banner) return;
  banner.className = `inline-feedback ${type}`;
  banner.innerHTML = html;
  banner.style.display = 'block';
}

// Render Clean Bell Curve or Absolute Scale Band Diagram on Canvas
function renderBellCurve() {
  const canvas = document.getElementById('bellCurveCanvas');
  if (!canvas) return;
  const width = canvas.clientWidth;
  if (!width) return;

  const height = canvas.clientHeight || 320;
  const dpr = window.devicePixelRatio || 1;
  canvas.width = width * dpr;
  canvas.height = height * dpr;

  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);

  const isDark = STATE.theme === 'dark';
  const inkColor = isDark ? '#F4F4F5' : '#0A0A0A';
  const mutedInk = isDark ? '#A1A1AA' : '#52525B';
  const gridColor = isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(10, 10, 10, 0.07)';
  const accentColor = '#FF6EB8';

  ctx.clearRect(0, 0, width, height);

  const padL = 32;
  const padR = 24;
  const padT = 36;
  const padB = 40;
  const graphW = width - padL - padR;
  const graphH = height - padT - padB;
  const toX = (x) => padL + (clamp(x, 0, 100) / 100) * graphW;

  // Vertical X-axis grid lines & numeric ticks
  ctx.strokeStyle = gridColor;
  ctx.lineWidth = 1;
  for (let x = 0; x <= 100; x += 10) {
    const sx = toX(x);
    ctx.beginPath();
    ctx.moveTo(sx, padT);
    ctx.lineTo(sx, padT + graphH);
    ctx.stroke();

    ctx.fillStyle = mutedInk;
    ctx.font = '600 10px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(String(x), sx, padT + graphH + 18);
  }

  // Axis label
  ctx.fillStyle = mutedInk;
  ctx.font = '700 10px "JetBrains Mono", monospace';
  ctx.textAlign = 'right';
  ctx.fillText('TOTAL SCORE (/100)', padL + graphW, padT + graphH + 34);

  const zoneFills = {
    'A+': 'rgba(0, 229, 153, 0.40)',
    'A':  'rgba(56, 189, 248, 0.36)',
    'B+': 'rgba(129, 140, 248, 0.32)',
    'B':  'rgba(255, 230, 0, 0.42)',
    'C+': 'rgba(251, 146, 60, 0.34)',
    'C':  'rgba(248, 113, 113, 0.34)',
    'D':  'rgba(203, 213, 225, 0.42)',
    'F':  'rgba(239, 68, 68, 0.28)'
  };

  const mean = STATE.mean;
  const sd = STATE.sd;
  const peakY = normalPDF(mean, mean, sd) || 0.03;
  const toY = (pdfVal) => padT + graphH - (pdfVal / (peakY * 1.15)) * graphH;

  // Draw shaded grade zones
  for (const c of STATE.cutoffs) {
    const startX = Math.max(0, c.minMarks);
    const endX = Math.min(100, c.maxMarks + 0.99);
    if (startX >= endX) continue;

    ctx.beginPath();
    ctx.fillStyle = zoneFills[c.grade] || 'rgba(128,128,128,0.18)';

    if (STATE.isAbsolute) {
      const barTop = padT + graphH * 0.28;
      ctx.rect(toX(startX), barTop, toX(endX) - toX(startX), padT + graphH - barTop);
      ctx.fill();
    } else {
      let first = true;
      for (let x = startX; x <= endX; x += 0.5) {
        const sx = toX(x);
        const sy = toY(normalPDF(x, mean, sd));
        if (first) {
          ctx.moveTo(sx, padT + graphH);
          ctx.lineTo(sx, sy);
          first = false;
        } else {
          ctx.lineTo(sx, sy);
        }
      }
      ctx.lineTo(toX(endX), padT + graphH);
      ctx.closePath();
      ctx.fill();
    }

    // Grade cutoff divider & label
    ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.3)' : 'rgba(10,10,10,0.32)';
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(toX(startX), padT + 14);
    ctx.lineTo(toX(startX), padT + graphH);
    ctx.stroke();
    ctx.setLineDash([]);

    const midX = (startX + endX) / 2;
    if (midX >= 3 && midX <= 97 && endX - startX >= 4) {
      ctx.fillStyle = inkColor;
      ctx.font = '800 11px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      const labelY = STATE.isAbsolute ? padT + graphH * 0.28 + 18 : padT + 22;
      ctx.fillText(c.grade, toX(midX), labelY);
    }
  }

  // Draw Bell Curve stroke OR Absolute Header
  if (!STATE.isAbsolute) {
    ctx.beginPath();
    ctx.strokeStyle = inkColor;
    ctx.lineWidth = 2.5;
    let first = true;
    for (let x = 0; x <= 100; x += 0.5) {
      const sx = toX(x);
      const sy = toY(normalPDF(x, mean, sd));
      if (first) { ctx.moveTo(sx, sy); first = false; }
      else { ctx.lineTo(sx, sy); }
    }
    ctx.stroke();

    // Class Mean Marker
    const meanX = toX(mean);
    ctx.strokeStyle = isDark ? '#FFE600' : '#B45309';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(meanX, padT);
    ctx.lineTo(meanX, padT + graphH);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = isDark ? '#FFE600' : '#92400E';
    ctx.font = '700 10px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`MEAN μ = ${mean}`, meanX, padT + 8);
  } else {
    ctx.fillStyle = mutedInk;
    ctx.font = '700 11px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText('FIXED ABSOLUTE CUTOFF SCALE (<30 COHORT)', padL, padT + 14);
  }

  // Baseline axis
  ctx.strokeStyle = inkColor;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(padL, padT + graphH);
  ctx.lineTo(padL + graphW, padT + graphH);
  ctx.stroke();

  // Inspected Course Marker
  const course = STATE.courses[STATE.selectedInspectCourseIndex];
  if (course) {
    const score = clamp(Number(course.internalMarks || 0) + Number(course.endSemMarks || 0), 0, 100);
    const sx = toX(score);
    const sy = STATE.isAbsolute ? padT + graphH * 0.55 : toY(normalPDF(score, mean, sd));

    ctx.strokeStyle = '#D63384';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(sx, Math.max(padT + 20, sy - 20));
    ctx.lineTo(sx, padT + graphH);
    ctx.stroke();

    ctx.fillStyle = accentColor;
    ctx.beginPath();
    ctx.arc(sx, sy, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = inkColor;
    ctx.lineWidth = 2;
    ctx.stroke();

    const callout = `${course.code}: ${score}/100`;
    ctx.font = '700 11px "JetBrains Mono", monospace';
    const boxW = ctx.measureText(callout).width + 16;
    const boxX = clamp(sx - boxW / 2, padL, padL + graphW - boxW);
    const boxY = Math.max(padT + 2, sy - 34);

    ctx.fillStyle = accentColor;
    ctx.fillRect(boxX, boxY, boxW, 22);
    ctx.strokeStyle = inkColor;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(boxX, boxY, boxW, 22);

    ctx.fillStyle = '#0A0A0A';
    ctx.textAlign = 'left';
    ctx.fillText(callout, boxX + 8, boxY + 15);
  }
}

// Render Reverse Solver Tab (Tab 3)
function renderSolverTab() {
  const targetC = STATE.targetCGPA;
  const currentC = STATE.currentCGPA;
  const compCr = STATE.completedCredits;
  const strategy = document.getElementById('solverStrategySelect')?.value || STATE.solverStrategy;

  setText('solverTargetCGPAText', targetC.toFixed(2));

  const result = solveEndSemMarks({
    currentCGPA: currentC,
    completedCredits: compCr,
    targetCGPA: targetC,
    courses: STATE.courses,
    cutoffs: STATE.cutoffs,
    strategy
  });

  const alertBox = document.getElementById('solverAlertBox');
  if (alertBox) {
    if (result.feasibility === 'IMPOSSIBLE_THIS_SEM') {
      alertBox.className = 'feasibility-banner banner-danger';
      alertBox.innerHTML = `
        <div style="display: flex; gap: 12px; align-items: flex-start;">
          <div class="text-danger" style="margin-top: 2px;">${ICONS.alert}</div>
          <div>
            <div class="text-danger" style="font-weight: 700; margin-bottom: 4px;">
              Unreachable within one semester (Required SGPA: ${result.requiredSGPA.toFixed(2)})
            </div>
            <p style="font-size: 0.875rem; color: var(--text-secondary);">
              A cumulative ${targetC.toFixed(2)} exceeds the maximum possible 10.00 semester SGPA. Scoring straight A+ across all courses raises your CGPA to <strong>${result.maxAttainableCGPA.toFixed(2)}</strong> this term; aim for 9.5+ SGPA to reach ${targetC.toFixed(2)} over two semesters.
            </p>
          </div>
        </div>
      `;
    } else {
      const isWarning = result.feasibility === 'EXTREME' || result.feasibility === 'CHALLENGING';
      alertBox.className = `feasibility-banner ${isWarning ? 'banner-warning' : 'banner-success'}`;
      const badgeCls = isWarning ? 'status-warning' : 'status-success';
      alertBox.innerHTML = `
        <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 16px;">
          <div>
            <span class="status-badge ${badgeCls}" style="margin-bottom: 6px;">${escapeHtml(result.feasibility)}</span>
            <div style="font-family: var(--font-display); font-size: 1.35rem; font-weight: 700;">
              Required Semester SGPA: <span class="accent-text">${result.requiredSGPA.toFixed(2)}</span>
            </div>
            <p style="font-size: 0.875rem; color: var(--text-secondary); margin-top: 2px;">${escapeHtml(result.statusMessage)}</p>
          </div>
          <div>
            <div style="font-size: 0.75rem; font-weight: 600; color: var(--text-muted); text-transform: uppercase;">Active load</div>
            <div style="font-family: var(--font-display); font-size: 1.35rem; font-weight: 700;">${result.totalSemCredits} Credits</div>
          </div>
        </div>
      `;
    }
  }

  const tbody = document.getElementById('solverTableBody');
  if (tbody) {
    tbody.innerHTML = '';
    result.subjectPlans.forEach((s) => {
      const gradeClass = getGradeBadgeClass(s.targetGrade);
      const riskMeta = getRiskBadgeMeta(s.riskLevel);

      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td class="cell-primary">
          <div class="course-name-title">${escapeHtml(s.name)}</div>
          <div class="course-type-sub">${escapeHtml(s.code)} · ${escapeHtml(s.type)}</div>
        </td>
        <td data-label="Credits"><span class="meta-pill">${s.credits} cr</span></td>
        <td data-label="Internal"><strong>${s.internal}</strong><span class="mark-max-suffix">/${s.maxInternal}</span></td>
        <td data-label="Target grade">
          <span class="grade-badge ${gradeClass}">${s.targetGrade}</span>
          <span class="mark-max-suffix" style="margin-left: 4px;">${s.targetGP} pts</span>
        </td>
        <td data-label="Min End-Sem">
          ${s.maxEndSem > 0
            ? `<strong style="font-size: 1rem;">${s.requiredEndSem}</strong><span class="mark-max-suffix">/${s.maxEndSem}</span>`
            : `<span class="meta-pill">Internal only</span>`}
        </td>
        <td data-label="Buffer">
          <span>+${s.safetyBuffer} pts</span>
        </td>
        <td data-label="Risk">
          <span class="status-badge ${riskMeta.cls}">${riskMeta.label}</span>
        </td>
        <td data-label="Note" style="color: var(--text-secondary); font-size: 0.8125rem;">
          ${escapeHtml(s.note || 'Consistent revision recommended.')}
        </td>
      `;
      tbody.appendChild(tr);
    });
  }

  const recList = document.getElementById('solverRecommendationsList');
  if (recList) {
    const analysis = aiAdvisor.generateComprehensiveAnalysis({
      currentCGPA: currentC,
      completedCredits: compCr,
      targetCGPA: targetC,
      semester: STATE.semester,
      courses: STATE.courses,
      cutoffs: STATE.cutoffs,
      presetId: STATE.relativePreset
    });

    recList.innerHTML = analysis.recommendations.map((r) => `<li>${formatMarkdown(r)}</li>`).join('');

    const aiSummary = document.getElementById('aiSummaryBox');
    if (aiSummary) {
      aiSummary.innerHTML = `
        <p style="margin-bottom: 12px;">${formatMarkdown(analysis.assessmentSummary)}</p>
        <ul class="directives-list">${analysis.recommendations.map((r) => `<li>${formatMarkdown(r)}</li>`).join('')}</ul>
      `;
    }
  }
}

window.recalculateSolver = function () {
  const sel = document.getElementById('solverStrategySelect');
  if (sel) STATE.solverStrategy = sel.value;
  renderSolverTab();
};

// Shared 5-Step Guided Wizard Renderer (Eliminates duplication between Tab 4 & Modal)
function renderWizard(isModal, step) {
  if (isModal) STATE.modalWizardStep = step;
  else STATE.wizardStep = step;

  const indicatorsId = isModal ? 'modalWizardIndicators' : 'wizardIndicators';
  const contentId = isModal ? 'modalStepContent' : 'wizardStepContent';
  updateWizardDots(indicatorsId, step);

  const container = document.getElementById(contentId);
  if (!container) return;

  const prefix = isModal ? 'mwiz' : 'iwiz';

  if (step === 1) {
    container.innerHTML = `
      <div class="wizard-step-eyebrow">Step 1 of 5 · Academic Baseline</div>
      <h3 class="wizard-question">What is your current CGPA and completed credits?</h3>
      <p class="wizard-desc">These figures anchor how strongly this semester moves your cumulative GPA.</p>
      <div class="two-field-row">
        <div class="field-group">
          <label class="field-label" for="${prefix}CurrentCGPA">Current CGPA (0–10)</label>
          <input type="number" id="${prefix}CurrentCGPA" class="field-input" step="0.01" min="0" max="10" value="${STATE.currentCGPA}" />
        </div>
        <div class="field-group">
          <label class="field-label" for="${prefix}CompletedCredits">Completed credits</label>
          <input type="number" id="${prefix}CompletedCredits" class="field-input" step="1" min="0" max="${DEGREE_CREDITS}" value="${STATE.completedCredits}" />
        </div>
      </div>
      <div class="wizard-footer-nav" style="justify-content: flex-end;">
        <button type="button" class="btn btn-primary btn-sm" data-wiz-next="2">Next: Target CGPA</button>
      </div>
    `;
  } else if (step === 2) {
    container.innerHTML = `
      <div class="wizard-step-eyebrow">Step 2 of 5 · Semester Goal</div>
      <h3 class="wizard-question">What target CGPA are you aiming for?</h3>
      <p class="wizard-desc">Set the cumulative standing you want after this semester's grades publish.</p>
      <div class="field-group" style="max-width: 260px;">
        <label class="field-label" for="${prefix}TargetCGPA">Desired Target CGPA</label>
        <input type="number" id="${prefix}TargetCGPA" class="field-input" step="0.01" min="0" max="10" value="${STATE.targetCGPA}" />
      </div>
      <div class="wizard-footer-nav">
        <button type="button" class="btn btn-secondary btn-sm" data-wiz-next="1">Back</button>
        <button type="button" class="btn btn-primary btn-sm" data-wiz-next="3">Next: Confirm subjects</button>
      </div>
    `;
  } else if (step === 3) {
    container.innerHTML = `
      <div class="wizard-step-eyebrow">Step 3 of 5 · Registered Coursework</div>
      <h3 class="wizard-question">Verify this semester's courses and credit weights</h3>
      <p class="wizard-desc">Preloaded for BMU Semester ${STATE.semester}. You can add or remove courses in the Courses tab.</p>
      <div class="wizard-scroll-list">
        ${STATE.courses.map((c) => `
          <div class="wizard-course-item">
            <span><strong>${escapeHtml(c.code)}</strong> · ${escapeHtml(c.name)}</span>
            <span class="meta-pill">${c.credits} cr</span>
          </div>
        `).join('')}
      </div>
      <div class="wizard-footer-nav">
        <button type="button" class="btn btn-secondary btn-sm" data-wiz-next="2">Back</button>
        <button type="button" class="btn btn-primary btn-sm" data-wiz-next="4">Next: Internal marks</button>
      </div>
    `;
  } else if (step === 4) {
    container.innerHTML = `
      <div class="wizard-step-eyebrow">Step 4 of 5 · Internal Assessment</div>
      <h3 class="wizard-question">Enter your internal marks scored so far</h3>
      <p class="wizard-desc">Include continuous evaluation, quizzes, labs, and mid-semester marks.</p>
      <div class="wizard-scroll-list">
        ${STATE.courses.map((c, i) => `
          <div class="wizard-slider-item">
            <div style="display: flex; justify-content: space-between; font-size: 0.85rem; font-weight: 600; margin-bottom: 6px;">
              <span>${escapeHtml(c.code)} · ${escapeHtml(c.name)}</span>
              <span data-wiz-val="${i}">${c.internalMarks} / ${c.maxInternal}</span>
            </div>
            <input type="range" class="range-slider" min="0" max="${c.maxInternal}" value="${c.internalMarks}" data-wiz-course="${i}" aria-label="Internal marks for ${escapeHtml(c.name)}" />
          </div>
        `).join('')}
      </div>
      <div class="wizard-footer-nav">
        <button type="button" class="btn btn-secondary btn-sm" data-wiz-next="3">Back</button>
        <button type="button" class="btn btn-primary btn-sm" data-wiz-next="5">Next: Grading curve</button>
      </div>
    `;
    container.querySelectorAll('input[data-wiz-course]').forEach((slider) => {
      slider.addEventListener('input', () => {
        const idx = parseInt(slider.getAttribute('data-wiz-course'), 10);
        const course = STATE.courses[idx];
        if (!course) return;
        course.internalMarks = Number(slider.value);
        const label = container.querySelector(`[data-wiz-val="${idx}"]`);
        if (label) label.textContent = `${course.internalMarks} / ${course.maxInternal}`;
      });
    });
  } else if (step === 5) {
    container.innerHTML = `
      <div class="wizard-step-eyebrow">Step 5 of 5 · Relative Grading Curve</div>
      <h3 class="wizard-question">Select expected section exam difficulty</h3>
      <p class="wizard-desc">BMU scales grades relative to section performance (10-point scale: A+ 10 down to D 4).</p>
      <div class="preset-group">
        <button type="button" class="btn btn-secondary btn-sm ${STATE.relativePreset === 'moderate' ? 'preset-btn active' : ''}" data-wiz-preset="moderate">Moderate (μ ~62)</button>
        <button type="button" class="btn btn-secondary btn-sm ${STATE.relativePreset === 'tough' ? 'preset-btn active' : ''}" data-wiz-preset="tough">Tough paper (μ ~48)</button>
        <button type="button" class="btn btn-secondary btn-sm ${STATE.relativePreset === 'easy' ? 'preset-btn active' : ''}" data-wiz-preset="easy">High-scoring (μ ~75)</button>
      </div>
      <div class="spec-list">
        <div class="spec-row"><dt>A+ (10 pts) threshold</dt><dd>≥ ${STATE.cutoffs.find((c) => c.grade === 'A+')?.minMarks || 83} / 100</dd></div>
        <div class="spec-row"><dt>A (9 pts) threshold</dt><dd>≥ ${STATE.cutoffs.find((c) => c.grade === 'A')?.minMarks || 76} / 100</dd></div>
        <div class="spec-row"><dt>B+ (8 pts) threshold</dt><dd>≥ ${STATE.cutoffs.find((c) => c.grade === 'B+')?.minMarks || 69} / 100</dd></div>
        <div class="spec-row"><dt>B (7 pts) threshold</dt><dd>≥ ${STATE.cutoffs.find((c) => c.grade === 'B')?.minMarks || 59} / 100</dd></div>
      </div>
      <div class="wizard-footer-nav">
        <button type="button" class="btn btn-secondary btn-sm" data-wiz-next="4">Back</button>
        <button type="button" class="btn btn-primary btn-sm" data-wiz-finish="true">Calculate end-sem targets</button>
      </div>
    `;
    container.querySelectorAll('[data-wiz-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        setRelativePreset(btn.getAttribute('data-wiz-preset'));
        renderWizard(isModal, 5);
      });
    });
  }

  container.querySelectorAll('[data-wiz-next]').forEach((btn) => {
    btn.addEventListener('click', () => {
      commitWizardInputs(isModal, step);
      renderWizard(isModal, parseInt(btn.getAttribute('data-wiz-next'), 10));
    });
  });

  container.querySelector('[data-wiz-finish]')?.addEventListener('click', () => {
    commitWizardInputs(isModal, step);
    saveState();
    renderAll();
    renderBellCurve();
    if (isModal) closeModalById('wizardModal');
    switchTab('solver');
    showToast('End-sem target plan calculated from your inputs.', 'success');
  });
}

function commitWizardInputs(isModal, step) {
  const prefix = isModal ? 'mwiz' : 'iwiz';
  if (step === 1) {
    const cg = parseFloat(document.getElementById(`${prefix}CurrentCGPA`)?.value);
    const cr = parseInt(document.getElementById(`${prefix}CompletedCredits`)?.value, 10);
    if (!Number.isNaN(cg)) STATE.currentCGPA = clamp(cg, 0, 10);
    if (!Number.isNaN(cr)) STATE.completedCredits = clamp(cr, 0, DEGREE_CREDITS);
    const curInp = document.getElementById('inputCurrentCGPA');
    const crInp = document.getElementById('inputCompletedCredits');
    if (curInp) curInp.value = STATE.currentCGPA;
    if (crInp) crInp.value = STATE.completedCredits;
  } else if (step === 2) {
    const t = parseFloat(document.getElementById(`${prefix}TargetCGPA`)?.value);
    if (!Number.isNaN(t)) STATE.targetCGPA = clamp(t, 0, 10);
    const tInp = document.getElementById('inputTargetCGPA');
    if (tInp) tInp.value = STATE.targetCGPA;
  }
  saveState();
  renderAll();
}

function updateWizardDots(containerId, activeStep) {
  const container = document.getElementById(containerId);
  if (!container) return;
  container.querySelectorAll('.step-segment').forEach((seg, idx) => {
    const stepNum = idx + 1;
    seg.className = 'step-segment';
    if (stepNum < activeStep) seg.classList.add('completed');
    else if (stepNum === activeStep) seg.classList.add('active');
  });
}

// Accessible Modal Helpers
function openModalById(modalId, focusTargetId = null) {
  const modal = document.getElementById(modalId);
  if (!modal) return;
  lastFocusedElement = document.activeElement;
  modal.hidden = false;
  requestAnimationFrame(() => {
    modal.classList.add('open');
    const focusEl = focusTargetId ? document.getElementById(focusTargetId) : modal.querySelector('input, button, select');
    focusEl?.focus();
  });
}

function closeModalById(modalId) {
  const modal = document.getElementById(modalId);
  if (!modal) return;
  modal.classList.remove('open');
  modal.hidden = true;
  if (lastFocusedElement && typeof lastFocusedElement.focus === 'function') {
    lastFocusedElement.focus();
  }
}

window.openWizardModal = function () {
  renderWizard(true, 1);
  openModalById('wizardModal', 'mwizCurrentCGPA');
};

window.closeWizardModal = function () {
  closeModalById('wizardModal');
};

// Tab Switching
window.switchTab = function (tabKey) {
  STATE.activeTab = tabKey;

  document.querySelectorAll('.tab-btn').forEach((btn) => {
    const active = btn.getAttribute('data-tab') === tabKey;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', String(active));
  });

  document.querySelectorAll('.tab-panel').forEach((panel) => {
    const active = panel.id === `tab-${tabKey}`;
    panel.classList.toggle('active', active);
    panel.hidden = !active;
  });

  if (tabKey === 'curve') {
    requestAnimationFrame(renderBellCurve);
  } else if (tabKey === 'solver') {
    renderSolverTab();
  } else if (tabKey === 'advisor') {
    renderWizard(false, STATE.wizardStep);
  }
};

// Copilot Chat
window.handleChatSubmit = async function (e) {
  e.preventDefault();
  const input = document.getElementById('chatInput');
  if (!input || !input.value.trim()) return;

  const query = input.value.trim();
  input.value = '';
  appendChatMessage('user', query);

  const loadingBubble = appendChatMessage('ai', '<em>Analyzing your course weights...</em>');

  try {
    const reply = await aiAdvisor.askAdvisor(query, {
      currentCGPA: STATE.currentCGPA,
      completedCredits: STATE.completedCredits,
      targetCGPA: STATE.targetCGPA,
      semester: STATE.semester,
      courses: STATE.courses,
      cutoffs: STATE.cutoffs,
      presetId: STATE.relativePreset
    });
    loadingBubble.innerHTML = formatMarkdown(reply);
  } catch (err) {
    loadingBubble.textContent = `Could not generate advice: ${err.message}`;
  }
};

window.sendQuickPrompt = function (promptText) {
  const input = document.getElementById('chatInput');
  if (input && promptText) {
    input.value = promptText;
    document.getElementById('chatForm')?.dispatchEvent(new Event('submit'));
  }
};

function appendChatMessage(sender, htmlOrText) {
  const container = document.getElementById('chatMessages');
  if (!container) return null;
  const bubble = document.createElement('div');
  bubble.className = `message-bubble ${sender === 'user' ? 'message-user' : 'message-ai'}`;
  bubble.innerHTML = sender === 'user' ? escapeHtml(htmlOrText) : htmlOrText;
  container.appendChild(bubble);
  container.scrollTop = container.scrollHeight;
  return bubble;
}

// API Key Modal (Replaces prompt)
function openApiKeyModal() {
  const input = document.getElementById('geminiKeyInput');
  if (input) input.value = STATE.geminiApiKey || '';
  openModalById('apiKeyModal', 'geminiKeyInput');
}

function handleApiKeySubmit(e) {
  e.preventDefault();
  const val = document.getElementById('geminiKeyInput')?.value.trim() || '';
  STATE.geminiApiKey = val;
  aiAdvisor.setApiKey(val);
  saveState();
  updateCopilotModeLabel();
  closeModalById('apiKeyModal');
  showToast(val ? 'Gemini API key saved in local browser storage.' : 'Switched back to local BMU rule engine.', 'info');
}

function handleClearApiKey() {
  STATE.geminiApiKey = '';
  aiAdvisor.setApiKey('');
  saveState();
  updateCopilotModeLabel();
  closeModalById('apiKeyModal');
  showToast('Gemini API key cleared. Using local BMU rule engine.', 'info');
}

function updateCopilotModeLabel() {
  const label = document.getElementById('copilotModeLabel');
  if (label) {
    label.textContent = STATE.geminiApiKey ? 'Gemini API enabled' : 'Local rule engine';
  }
}

// Utilities
function getGradeBadgeClass(grade) {
  const map = {
    'A+': 'grade-A_plus',
    'A': 'grade-A',
    'B+': 'grade-B_plus',
    'B': 'grade-B',
    'C+': 'grade-C_plus',
    'C': 'grade-C',
    'D': 'grade-D',
    'F': 'grade-F'
  };
  return map[grade] || 'grade-D';
}

function getRiskBadgeMeta(level) {
  const map = {
    CRITICAL: { label: 'Critical', cls: 'status-danger' },
    HIGH: { label: 'High', cls: 'status-warning' },
    MODERATE: { label: 'Moderate', cls: 'status-warning' },
    LOW: { label: 'Low', cls: 'status-success' },
    SAFE: { label: 'Secured', cls: 'status-info' }
  };
  return map[level] || { label: level, cls: 'status-neutral' };
}

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = String(text ?? '');
  return div.innerHTML;
}

function formatMarkdown(text) {
  if (!text) return '';
  const safe = escapeHtml(text);
  return safe
    .replace(/^#### (.*$)/gim, '<h4>$1</h4>')
    .replace(/^### (.*$)/gim, '<h3>$1</h3>')
    .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.*?)\*/g, '<em>$1</em>')
    .replace(/`(.*?)`/g, '<code style="background:var(--surface-primary);padding:1px 5px;border:1px solid var(--border-subtle);border-radius:3px;font-size:0.82em;">$1</code>')
    .replace(/\n\n/g, '<br><br>')
    .replace(/\n/g, '<br>');
}

function clamp(val, min, max) {
  return Math.min(max, Math.max(min, val));
}

function setText(id, value) {
  const el = document.getElementById(id);
  if (el) el.textContent = value;
}

// ==========================================
// FULL-STACK BACKEND, AUTH & MONGODB CRUD
// ==========================================

export function showToast(message, type = 'info') {
  const toast = document.getElementById('toastNotification');
  if (!toast) return;

  toast.textContent = message;
  toast.className = `toast-banner show ${type}`;

  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toast.className = 'toast-banner';
  }, 4000);
}
window.showToast = showToast;

async function checkBackendHealth() {
  const footerStatus = document.getElementById('footerDbStatus');
  if (!footerStatus) return;
  try {
    const res = await api.health.check();
    if (res && res.success) {
      footerStatus.textContent = res.database === 'connected'
        ? 'API & database connected'
        : `API running (${res.database})`;
    }
  } catch {
    footerStatus.textContent = 'Offline local calculator mode';
  }
}

async function checkAuthStatus() {
  try {
    const res = await api.auth.getMe();
    if (res && res.success && res.data) {
      STATE.currentUser = res.data;
      await loadUserPlans();
    } else {
      STATE.currentUser = null;
    }
  } catch {
    STATE.currentUser = null;
  } finally {
    renderAuthUI();
  }
}

function renderAuthUI() {
  const container = document.getElementById('authNavContainer');
  if (!container) return;

  if (STATE.currentUser) {
    const activeChip = STATE.loadedPlanName
      ? `<span class="status-badge status-info" title="Loaded cloud plan">${escapeHtml(STATE.loadedPlanName)}</span>`
      : '';

    container.innerHTML = `
      <span class="user-account-chip" title="${escapeHtml(STATE.currentUser.email)}">
        ${ICONS.user}
        <span>${escapeHtml(STATE.currentUser.name)}</span>
      </span>
      ${activeChip}
      <button type="button" class="btn btn-mint btn-sm" id="navSavePlanBtn">
        ${ICONS.save}
        <span>Save plan</span>
      </button>
      <button type="button" class="btn btn-secondary btn-sm" id="navMyPlansBtn">
        ${ICONS.folder}
        <span>Plans (<span id="plansCountBadge">${STATE.userPlans.length}</span>)</span>
      </button>
      <button type="button" class="btn btn-secondary btn-icon btn-sm" id="navLogoutBtn" title="Sign out" aria-label="Sign out">
        ${ICONS.logout}
      </button>
    `;

    document.getElementById('navSavePlanBtn')?.addEventListener('click', openSavePlanModal);
    document.getElementById('navMyPlansBtn')?.addEventListener('click', openCloudPlansModal);
    document.getElementById('navLogoutBtn')?.addEventListener('click', handleLogout);
  } else {
    container.innerHTML = `
      <span class="meta-pill">Guest session</span>
      <button type="button" class="btn btn-mint btn-sm" id="navSignInBtn">
        ${ICONS.user}
        <span>Sign in</span>
      </button>
    `;
    document.getElementById('navSignInBtn')?.addEventListener('click', () => openAuthModal('login'));
  }
}

window.openAuthModal = function (initialTab = 'login') {
  switchAuthTab(initialTab);
  openModalById('authModal', initialTab === 'login' ? 'loginEmail' : 'regName');
};

window.closeAuthModal = function () {
  closeModalById('authModal');
};

window.switchAuthTab = function (mode) {
  const tabLogin = document.getElementById('authTabLogin');
  const tabRegister = document.getElementById('authTabRegister');
  const formLogin = document.getElementById('loginForm');
  const formRegister = document.getElementById('registerForm');
  const alertBox = document.getElementById('authAlertBox');

  if (alertBox) alertBox.style.display = 'none';

  const isLogin = mode === 'login';
  tabLogin?.classList.toggle('active', isLogin);
  tabLogin?.setAttribute('aria-selected', String(isLogin));
  tabRegister?.classList.toggle('active', !isLogin);
  tabRegister?.setAttribute('aria-selected', String(!isLogin));

  if (formLogin) formLogin.style.display = isLogin ? 'block' : 'none';
  if (formRegister) formRegister.style.display = isLogin ? 'none' : 'block';
};

window.handleLoginSubmit = async function (event) {
  event.preventDefault();
  const email = document.getElementById('loginEmail')?.value.trim();
  const password = document.getElementById('loginPassword')?.value;
  const alertBox = document.getElementById('authAlertBox');
  const submitBtn = document.getElementById('loginSubmitBtn');

  if (!email || !password) {
    showAuthAlert('Please enter both your email address and password.');
    return;
  }

  if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = 'Signing in...'; }

  try {
    const res = await api.auth.login(email, password);
    if (res.success) {
      STATE.currentUser = res.data;
      closeModalById('authModal');
      await loadUserPlans();
      renderAuthUI();
      showToast(`Signed in as ${res.data.name}.`, 'success');
    }
  } catch (error) {
    showAuthAlert(error.message);
  } finally {
    if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = 'Sign in to sync plans'; }
  }
};

window.handleRegisterSubmit = async function (event) {
  event.preventDefault();
  const name = document.getElementById('regName')?.value.trim();
  const email = document.getElementById('regEmail')?.value.trim();
  const password = document.getElementById('regPassword')?.value;
  const submitBtn = document.getElementById('registerSubmitBtn');

  if (!name || !email || !password || password.length < 6) {
    showAuthAlert('Enter your name, valid email, and a password of at least 6 characters.');
    return;
  }

  if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = 'Creating account...'; }

  try {
    const res = await api.auth.register(name, email, password);
    if (res.success) {
      STATE.currentUser = res.data;
      closeModalById('authModal');
      await loadUserPlans();
      renderAuthUI();
      showToast(`Account created. Welcome, ${res.data.name}.`, 'success');
    }
  } catch (error) {
    showAuthAlert(error.message);
  } finally {
    if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = 'Create account'; }
  }
};

function showAuthAlert(msg) {
  const alertBox = document.getElementById('authAlertBox');
  if (alertBox) {
    alertBox.textContent = msg;
    alertBox.style.display = 'block';
  }
}

window.handleLogout = async function () {
  try {
    await api.auth.logout();
    STATE.currentUser = null;
    STATE.loadedPlanId = null;
    STATE.loadedPlanName = null;
    STATE.userPlans = [];
    renderAuthUI();
    showToast('Signed out. Local calculator remains active.', 'info');
  } catch (error) {
    showToast(`Sign out error: ${error.message}`, 'error');
  }
};

async function loadUserPlans() {
  if (!STATE.currentUser) return;
  try {
    const res = await api.plans.getAll();
    if (res.success && Array.isArray(res.data)) {
      STATE.userPlans = res.data;
      const badge = document.getElementById('plansCountBadge');
      if (badge) badge.textContent = STATE.userPlans.length;
    }
  } catch (err) {
    console.warn('Could not load cloud plans:', err);
  }
}

window.openSavePlanModal = function () {
  if (!STATE.currentUser) {
    openAuthModal('login');
    showToast('Sign in to save your semester plan to the cloud.', 'info');
    return;
  }

  setText('saveModalCurrentCGPA', STATE.currentCGPA.toFixed(2));
  setText('saveModalCredits', STATE.completedCredits);
  setText('saveModalTargetCGPA', STATE.targetCGPA.toFixed(2));
  setText('saveModalSemester', STATE.semester);
  setText('saveModalCourseCount', STATE.courses.length);
  setText('saveModalPreset', STATE.relativePreset);
  setText('saveModalMean', STATE.mean);
  setText('saveModalSD', STATE.sd);

  const titleInput = document.getElementById('planTitleInput');
  const updateBtn = document.getElementById('updateLoadedPlanBtn');
  if (STATE.loadedPlanId && STATE.loadedPlanName) {
    if (titleInput) titleInput.value = STATE.loadedPlanName;
    if (updateBtn) updateBtn.style.display = 'inline-flex';
  } else {
    if (titleInput) titleInput.value = `Semester ${STATE.semester} Plan (${STATE.targetCGPA.toFixed(2)} Target)`;
    if (updateBtn) updateBtn.style.display = 'none';
  }

  openModalById('savePlanModal', 'planTitleInput');
};

window.closeSavePlanModal = function () {
  closeModalById('savePlanModal');
};

function buildPlanPayload(planName) {
  return {
    name: planName,
    currentCGPA: STATE.currentCGPA,
    completedCredits: STATE.completedCredits,
    targetCGPA: STATE.targetCGPA,
    semester: STATE.semester,
    programId: STATE.programId,
    relativePreset: STATE.relativePreset,
    mean: STATE.mean,
    sd: STATE.sd,
    courses: STATE.courses.map((c) => ({
      code: c.code || '',
      name: c.name || '',
      credits: Number(c.credits) || 3,
      type: c.type || 'Core',
      internalMarks: Number(c.internalMarks) || 0,
      maxInternal: Number(c.maxInternal) || 50,
      maxEndSem: Number(c.maxEndSem) || 50,
      endSemMarks: Number(c.endSemMarks) || 0
    }))
  };
}

window.handleSavePlanSubmit = async function (event) {
  event.preventDefault();
  const planName = document.getElementById('planTitleInput')?.value.trim() || `Semester ${STATE.semester} Plan`;
  const saveBtn = document.getElementById('saveNewPlanBtn');
  if (saveBtn) { saveBtn.disabled = true; saveBtn.textContent = 'Saving...'; }

  try {
    const res = await api.plans.create(buildPlanPayload(planName));
    if (res.success && res.data) {
      STATE.loadedPlanId = res.data._id;
      STATE.loadedPlanName = res.data.name;
      closeModalById('savePlanModal');
      await loadUserPlans();
      renderAuthUI();
      showToast(`Saved "${res.data.name}" to your account.`, 'success');
    }
  } catch (error) {
    showToast(`Could not save plan: ${error.message}`, 'error');
  } finally {
    if (saveBtn) { saveBtn.disabled = false; saveBtn.textContent = 'Save as new plan'; }
  }
};

window.handleUpdatePlanClick = async function () {
  if (!STATE.loadedPlanId) return;
  const planName = document.getElementById('planTitleInput')?.value.trim() || STATE.loadedPlanName;
  const updateBtn = document.getElementById('updateLoadedPlanBtn');
  if (updateBtn) { updateBtn.disabled = true; updateBtn.textContent = 'Updating...'; }

  try {
    const res = await api.plans.update(STATE.loadedPlanId, buildPlanPayload(planName));
    if (res.success && res.data) {
      STATE.loadedPlanName = res.data.name;
      closeModalById('savePlanModal');
      await loadUserPlans();
      renderAuthUI();
      showToast(`Updated "${res.data.name}".`, 'success');
    }
  } catch (error) {
    showToast(`Could not update plan: ${error.message}`, 'error');
  } finally {
    if (updateBtn) { updateBtn.disabled = false; updateBtn.textContent = 'Update active plan'; }
  }
};

window.openCloudPlansModal = async function () {
  if (!STATE.currentUser) {
    openAuthModal('login');
    return;
  }
  STATE.pendingDeletePlanId = null;
  STATE.planSearchQuery = '';
  const searchInput = document.getElementById('planSearchInput');
  if (searchInput) searchInput.value = '';
  openModalById('cloudPlansModal');
  await refreshUserPlans();
};

window.closeCloudPlansModal = function () {
  closeModalById('cloudPlansModal');
};

window.refreshUserPlans = async function () {
  const container = document.getElementById('cloudPlansListContainer');
  if (container) {
    container.innerHTML = '<div class="empty-state-box">Loading saved plans...</div>';
  }
  await loadUserPlans();
  renderCloudPlansList();
};

function renderCloudPlansList() {
  const container = document.getElementById('cloudPlansListContainer');
  const searchWrap = document.getElementById('plansSearchWrapper');
  if (!container) return;

  if (searchWrap) {
    searchWrap.style.display = STATE.userPlans.length > 0 ? 'block' : 'none';
  }

  if (STATE.userPlans.length === 0) {
    container.innerHTML = `
      <div class="empty-state-box">
        <p style="font-weight: 700; margin-bottom: 6px;">No saved plans yet</p>
        <p style="font-size: 0.875rem; color: var(--text-muted); margin-bottom: 16px;">
          Save your current coursework and grade targets to compare multiple semester scenarios.
        </p>
        <button type="button" class="btn btn-primary btn-sm" id="emptySavePlanBtn">
          Save current workspace
        </button>
      </div>
    `;
    document.getElementById('emptySavePlanBtn')?.addEventListener('click', () => {
      closeModalById('cloudPlansModal');
      openSavePlanModal();
    });
    return;
  }

  const query = STATE.planSearchQuery;
  const filtered = query
    ? STATE.userPlans.filter((p) =>
        `${p.name} sem ${p.semester} ${p.programId}`.toLowerCase().includes(query)
      )
    : STATE.userPlans;

  if (filtered.length === 0) {
    container.innerHTML = `
      <div class="empty-state-box">
        <p style="font-weight: 700; margin-bottom: 4px;">No plans matching "${escapeHtml(query)}"</p>
        <p style="font-size: 0.875rem; color: var(--text-muted); margin-bottom: 12px;">Try clearing your filter query.</p>
        <button type="button" class="btn btn-secondary btn-sm" id="clearPlanSearchBtn">Clear search</button>
      </div>
    `;
    document.getElementById('clearPlanSearchBtn')?.addEventListener('click', () => {
      STATE.planSearchQuery = '';
      const searchInput = document.getElementById('planSearchInput');
      if (searchInput) searchInput.value = '';
      renderCloudPlansList();
    });
    return;
  }

  container.innerHTML = '';
  filtered.forEach((plan) => {
    const updatedDate = new Date(plan.updatedAt || plan.createdAt).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    });
    const isLoaded = STATE.loadedPlanId === plan._id;
    const isConfirmingDelete = STATE.pendingDeletePlanId === plan._id;

    const item = document.createElement('div');
    item.className = 'plan-card-item';
    item.innerHTML = `
      <div>
        <div class="plan-card-title">
          <span>${escapeHtml(plan.name)}</span>
          ${isLoaded ? '<span class="status-badge status-info">Active</span>' : ''}
        </div>
        <div class="plan-card-meta">
          Sem ${plan.semester} (${escapeHtml((plan.programId || 'cse').toUpperCase())}) · Target ${Number(plan.targetCGPA || 8).toFixed(2)} CGPA · ${plan.courses ? plan.courses.length : 0} courses · Updated ${updatedDate}
        </div>
      </div>
      <div class="plan-card-actions">
        ${isConfirmingDelete ? `
          <span class="text-danger" style="font-size: 0.78rem; font-weight: 700;">Delete permanently?</span>
          <button type="button" class="btn btn-danger-ghost btn-sm" data-confirm-delete="${plan._id}">Confirm</button>
          <button type="button" class="btn btn-secondary btn-sm" data-cancel-delete="true">Cancel</button>
        ` : `
          <button type="button" class="btn btn-mint btn-sm" data-load-plan="${plan._id}">Load plan</button>
          <button type="button" class="btn btn-danger-ghost btn-icon btn-sm" data-ask-delete="${plan._id}" aria-label="Delete ${escapeHtml(plan.name)}" title="Delete plan">
            ${ICONS.trash}
          </button>
        `}
      </div>
    `;
    container.appendChild(item);
  });

  container.querySelectorAll('[data-load-plan]').forEach((btn) => {
    btn.addEventListener('click', () => loadCloudPlan(btn.getAttribute('data-load-plan')));
  });
  container.querySelectorAll('[data-ask-delete]').forEach((btn) => {
    btn.addEventListener('click', () => {
      STATE.pendingDeletePlanId = btn.getAttribute('data-ask-delete');
      renderCloudPlansList();
    });
  });
  container.querySelectorAll('[data-cancel-delete]').forEach((btn) => {
    btn.addEventListener('click', () => {
      STATE.pendingDeletePlanId = null;
      renderCloudPlansList();
    });
  });
  container.querySelectorAll('[data-confirm-delete]').forEach((btn) => {
    btn.addEventListener('click', () => deleteCloudPlan(btn.getAttribute('data-confirm-delete')));
  });
}

window.loadCloudPlan = async function (planId) {
  try {
    const res = await api.plans.getById(planId);
    if (!res.success || !res.data) throw new Error('Plan could not be retrieved');

    const plan = res.data;
    STATE.currentCGPA = Number(plan.currentCGPA) || 7.0;
    STATE.completedCredits = Number(plan.completedCredits) || 0;
    STATE.targetCGPA = Number(plan.targetCGPA) || 8.5;
    STATE.semester = Number(plan.semester) || 3;
    STATE.programId = plan.programId || 'cse';
    STATE.relativePreset = plan.relativePreset || 'moderate';
    STATE.isAbsolute = STATE.relativePreset === 'absolute';
    STATE.mean = Number(plan.mean) || 62;
    STATE.sd = Number(plan.sd) || 14;

    if (Array.isArray(plan.courses) && plan.courses.length > 0) {
      STATE.courses = plan.courses.map((c) => ({
        code: c.code || '',
        name: c.name || 'Untitled Course',
        credits: Number(c.credits) || 3,
        type: c.type || 'Core',
        internalMarks: Number(c.internalMarks) || 0,
        maxInternal: Number(c.maxInternal) || 50,
        maxEndSem: Number(c.maxEndSem) ?? 50,
        endSemMarks: Number(c.endSemMarks) || 0,
        gradeObj: null
      }));
    }

    STATE.loadedPlanId = plan._id;
    STATE.loadedPlanName = plan.name;

    const curInp = document.getElementById('inputCurrentCGPA');
    const crInp = document.getElementById('inputCompletedCredits');
    const targetInp = document.getElementById('inputTargetCGPA');
    if (curInp) curInp.value = STATE.currentCGPA;
    if (crInp) crInp.value = STATE.completedCredits;
    if (targetInp) targetInp.value = STATE.targetCGPA;

    syncProgramSelectValue();
    syncCurveControlsState();
    saveState();
    renderAll();
    renderBellCurve();
    renderAuthUI();
    closeModalById('cloudPlansModal');
    showToast(`Loaded "${plan.name}".`, 'success');
  } catch (error) {
    showToast(`Failed to load plan: ${error.message}`, 'error');
  }
};

window.deleteCloudPlan = async function (planId) {
  try {
    const res = await api.plans.delete(planId);
    if (res.success) {
      if (STATE.loadedPlanId === planId) {
        STATE.loadedPlanId = null;
        STATE.loadedPlanName = null;
      }
      STATE.pendingDeletePlanId = null;
      await refreshUserPlans();
      renderAuthUI();
      showToast('Saved plan deleted.', 'info');
    }
  } catch (error) {
    showToast(`Failed to delete plan: ${error.message}`, 'error');
  }
};
