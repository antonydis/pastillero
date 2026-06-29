/* ============================================
   Pastillero — App Logic
   ============================================ */

(function () {
  'use strict';

  // ---- IndexedDB Setup ----
  const DB_NAME = 'pastillero';
  const DB_VERSION = 1;
  let db;

  function openDB() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = (e) => {
        const d = e.target.result;
        if (!d.objectStoreNames.contains('medications')) {
          d.createObjectStore('medications', { keyPath: 'id' });
        }
        if (!d.objectStoreNames.contains('doseLogs')) {
          const store = d.createObjectStore('doseLogs', { keyPath: 'id' });
          store.createIndex('byDate', 'date');
          store.createIndex('byMed', 'medicationId');
          store.createIndex('byDateMed', ['date', 'medicationId']);
        }
        if (!d.objectStoreNames.contains('settings')) {
          d.createObjectStore('settings', { keyPath: 'key' });
        }
      };
      req.onsuccess = () => { db = req.result; resolve(db); };
      req.onerror = () => reject(req.error);
    });
  }

  function dbGetAll(store) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(store, 'readonly');
      const req = tx.objectStore(store).getAll();
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  function dbGet(store, key) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(store, 'readonly');
      const req = tx.objectStore(store).get(key);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  function dbPut(store, value) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(store, 'readwrite');
      const req = tx.objectStore(store).put(value);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  function dbDelete(store, key) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(store, 'readwrite');
      const req = tx.objectStore(store).delete(key);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  }

  function dbGetByIndex(store, indexName, key) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(store, 'readonly');
      const idx = tx.objectStore(store).index(indexName);
      const req = idx.getAll(key);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  // ---- Helpers ----
  const $ = (sel, ctx = document) => ctx.querySelector(sel);
  const $$ = (sel, ctx = document) => [...ctx.querySelectorAll(sel)];
  const uid = () => crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2);

  const DAY_NAMES_SHORT = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
  const DAY_NAMES_LONG = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
  const MONTH_NAMES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const DAY_KEYS = ['dom', 'lun', 'mar', 'mie', 'jue', 'vie', 'sab'];

  const MED_COLORS = ['#5B7FE8', '#4CAF82', '#E8A940', '#D45D5D', '#9B6FD4', '#E87FA0', '#45B7C4', '#8D8D8D'];

  const GRACE_MINUTES = 120;

  function dateStr(d) {
    const dd = d || new Date();
    return dd.getFullYear() + '-' + String(dd.getMonth() + 1).padStart(2, '0') + '-' + String(dd.getDate()).padStart(2, '0');
  }

  function formatTime(hhmm) {
    const [h, m] = hhmm.split(':').map(Number);
    const ampm = h >= 12 ? 'pm' : 'am';
    const h12 = h === 0 ? 12 : h > 12 ? h - 12 : h;
    return h12 + ':' + String(m).padStart(2, '0') + ' ' + ampm;
  }

  function formatDateLong(d) {
    return DAY_NAMES_LONG[d.getDay()] + ' ' + d.getDate() + ' de ' + MONTH_NAMES[d.getMonth()];
  }

  function formatDateShort(d) {
    return d.getDate() + ' ' + MONTH_NAMES[d.getMonth()].slice(0, 3);
  }

  function todayDayKey() {
    return DAY_KEYS[new Date().getDay()];
  }

  function dayKeyForDate(d) {
    return DAY_KEYS[d.getDay()];
  }

  function timeToMinutes(hhmm) {
    const [h, m] = hhmm.split(':').map(Number);
    return h * 60 + m;
  }

  function nowMinutes() {
    const n = new Date();
    return n.getHours() * 60 + n.getMinutes();
  }

  function isToday(d) {
    return dateStr(d) === dateStr(new Date());
  }

  // ---- State ----
  let medications = [];
  let currentView = 'today';
  let viewDate = new Date();
  let editingMedId = null;
  let undoTimeout = null;
  let undoData = null;

  // ---- SVG Icons ----
  const ICONS = {
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>',
    clock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>',
    alert: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>',
    plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>',
    x: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>',
    home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9l9-7 9 7v11a2 2 0 01-2 2H5a2 2 0 01-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>',
    chart: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>',
    list: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></svg>',
    settings: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 010 2.83 2 2 0 01-2.83 0l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-4 0v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83-2.83l.06-.06A1.65 1.65 0 004.68 15a1.65 1.65 0 00-1.51-1H3a2 2 0 010-4h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 012.83-2.83l.06.06A1.65 1.65 0 009 4.68a1.65 1.65 0 001-1.51V3a2 2 0 014 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 2.83l-.06.06A1.65 1.65 0 0019.4 9a1.65 1.65 0 001.51 1H21a2 2 0 010 4h-.09a1.65 1.65 0 00-1.51 1z"/></svg>',
    share: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12v8a2 2 0 002 2h12a2 2 0 002-2v-8"/><polyline points="16 6 12 2 8 6"/><line x1="12" y1="2" x2="12" y2="15"/></svg>',
    chevronLeft: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>',
    chevronRight: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>',
    camera: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M23 19a2 2 0 01-2 2H3a2 2 0 01-2-2V8a2 2 0 012-2h4l2-3h6l2 3h4a2 2 0 012 2z"/><circle cx="12" cy="13" r="4"/></svg>',
    edit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>',
    trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2"/></svg>',
    download: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>',
    calendar: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>',
    pill: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4.5" y="4.5" width="15" height="15" rx="7.5"/><line x1="4.5" y1="12" x2="19.5" y2="12"/></svg>',
    fire: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2c.5 3.5-1.5 6-1.5 6S13 10 13 13c0 2-1.5 3.5-3 4 1-1 1.5-2.5 1-4-1 1.5-3 2-4.5 1 2-.5 3-2 3-4C9.5 8 8 6 8 6s1.5-.5 2-2c.5 1.5 1.5 2 2 2z"/><path d="M16 18c-1.5.5-3 .5-4 0 3-1 4-4 4-4s1.5 1 2.5 0c-1 2-2.5 4-2.5 4z"/></svg>',
  };

  // ---- Render Helpers ----

  function statusIcon(status) {
    if (status === 'taken') return ICONS.check;
    if (status === 'missed') return ICONS.alert;
    return ICONS.clock;
  }

  function progressRingSVG(fraction, size = 64, strokeWidth = 6) {
    const r = (size - strokeWidth) / 2;
    const circ = 2 * Math.PI * r;
    const offset = circ * (1 - fraction);
    return `<svg class="progress-ring" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
      <circle class="progress-ring-bg" cx="${size/2}" cy="${size/2}" r="${r}"/>
      <circle class="progress-ring-fill" cx="${size/2}" cy="${size/2}" r="${r}"
        stroke-dasharray="${circ}" stroke-dashoffset="${offset}"
        style="stroke: ${fraction >= 1 ? 'var(--green)' : fraction > 0 ? 'var(--yellow)' : 'var(--bg-hover)'}"/>
    </svg>`;
  }

  // ---- Dose Status Computation ----

  function computeDoseStatus(log, isViewToday) {
    if (log.takenAt) return 'taken';
    if (!isViewToday) return 'missed';
    const scheduledMin = timeToMinutes(log.scheduledTime);
    const now = nowMinutes();
    if (now > scheduledMin + GRACE_MINUTES) return 'missed';
    return 'pending';
  }

  // ---- Generate Dose Logs for a Date ----

  async function ensureDoseLogsForDate(date) {
    const ds = dateStr(date);
    const existing = await dbGetByIndex('doseLogs', 'byDate', ds);
    const dayKey = dayKeyForDate(date);

    const needed = [];
    for (const med of medications) {
      for (const sched of med.schedules) {
        if (sched.days.includes(dayKey)) {
          const logId = med.id + '_' + ds + '_' + sched.time;
          if (!existing.find(l => l.id === logId)) {
            needed.push({
              id: logId,
              medicationId: med.id,
              date: ds,
              scheduledTime: sched.time,
              takenAt: null,
              status: 'pending'
            });
          }
        }
      }
    }

    for (const log of needed) {
      await dbPut('doseLogs', log);
    }

    return dbGetByIndex('doseLogs', 'byDate', ds);
  }

  // ---- Navigation ----

  function switchView(name) {
    currentView = name;
    $$('.view').forEach(v => v.classList.remove('active'));
    const target = $(`#view-${name}`);
    if (target) target.classList.add('active');
    $$('.nav-item').forEach(n => {
      n.classList.toggle('active', n.dataset.view === name);
    });

    if (name === 'today') renderTodayView();
    else if (name === 'dashboard') renderDashboard();
    else if (name === 'history') renderHistory();
    else if (name === 'settings') renderSettings();
  }

  // ---- TODAY VIEW ----

  async function renderTodayView() {
    const logs = await ensureDoseLogsForDate(viewDate);
    const isTdy = isToday(viewDate);

    // Update status for all logs
    for (const log of logs) {
      const newStatus = computeDoseStatus(log, isTdy);
      if (log.status !== newStatus && log.status !== 'taken') {
        log.status = newStatus;
        await dbPut('doseLogs', log);
      }
    }

    logs.sort((a, b) => timeToMinutes(a.scheduledTime) - timeToMinutes(b.scheduledTime));

    const taken = logs.filter(l => l.status === 'taken').length;
    const total = logs.length;
    const fraction = total > 0 ? taken / total : 0;

    // Header date
    const dateLabel = isTdy ? 'Hoy' : formatDateLong(viewDate);
    $('#header-date').textContent = dateLabel;

    // Date nav
    const dateNav = $('#date-nav');
    dateNav.querySelector('.date-nav-label').textContent = formatDateLong(viewDate);

    // Progress
    const progContainer = $('#day-progress');
    if (total === 0) {
      progContainer.classList.add('hidden');
    } else {
      progContainer.classList.remove('hidden');
      progContainer.querySelector('.progress-ring-container').innerHTML =
        progressRingSVG(fraction) + `<div class="progress-ring-text">${taken}/${total}</div>`;

      const infoH2 = progContainer.querySelector('.day-progress-info h2');
      const infoP = progContainer.querySelector('.day-progress-info p');

      if (fraction >= 1) {
        infoH2.textContent = 'Día completo';
        infoP.textContent = 'Todas las tomas registradas';
      } else if (taken > 0) {
        infoH2.textContent = `${taken} de ${total} tomadas`;
        infoP.textContent = `Faltan ${total - taken} por tomar`;
      } else {
        infoH2.textContent = `${total} tomas hoy`;
        infoP.textContent = 'Ninguna registrada aún';
      }
    }

    // Dose list
    const listEl = $('#dose-list');

    if (total === 0) {
      listEl.innerHTML = `
        <div class="empty-state">
          ${ICONS.pill}
          <h2>Sin tomas para hoy</h2>
          <p>${medications.length === 0 ? 'Agrega tu primer medicamento para empezar' : 'No hay medicamentos programados para este día'}</p>
          ${medications.length === 0 ? '<button class="btn-primary" onclick="document.getElementById(\'fab\').click()" style="max-width:240px">Agregar medicamento</button>' : ''}
        </div>`;
      return;
    }

    // Day complete message
    let html = '';
    if (fraction >= 1 && isTdy) {
      html += `<div class="day-complete-msg">
        <h3>Bien hecho</h3>
        <p>Tomaste todo lo de hoy</p>
      </div>`;
    }

    for (const log of logs) {
      const med = medications.find(m => m.id === log.medicationId);
      if (!med) continue;

      const timeLabel = formatTime(log.scheduledTime);
      let btnHTML = '';
      let takenLabel = '';

      const statusLabels = { pending: 'pendiente', taken: 'tomada', missed: 'no tomada' };

      if (log.status === 'pending') {
        btnHTML = `<button class="dose-take-btn" data-log-id="${log.id}" aria-label="Marcar ${med.name} como tomada">Tomar</button>`;
      } else if (log.status === 'taken') {
        const takenTime = new Date(log.takenAt);
        const tt = takenTime.getHours() + ':' + String(takenTime.getMinutes()).padStart(2, '0');
        takenLabel = `<div class="dose-taken-time">Tomada a las ${formatTime(tt)}</div>`;
        btnHTML = `<button class="dose-take-btn" data-log-id="${log.id}" aria-label="Desmarcar ${med.name}">${ICONS.check}</button>`;
      } else {
        btnHTML = `<button class="dose-take-btn" data-log-id="${log.id}" aria-label="Marcar ${med.name} como tomada tarde">Tomar tarde</button>`;
      }

      html += `
        <div class="dose-card" data-status="${log.status}" data-log-id="${log.id}" role="listitem" aria-label="${med.name}, ${med.dose} a las ${timeLabel}, ${statusLabels[log.status]}">
          <div class="dose-status-icon" aria-hidden="true">${statusIcon(log.status)}</div>
          <div class="dose-info">
            <div class="dose-name" style="color: ${med.color || 'var(--text)'}">${med.name}</div>
            <div class="dose-detail">${med.dose} · ${timeLabel}</div>
            ${takenLabel}
          </div>
          ${btnHTML}
        </div>`;
    }

    // Share button (only for today)
    if (isTdy && taken > 0) {
      html += `<div class="mt-lg">
        <button class="share-btn" id="share-day-btn">${ICONS.share} Compartir mi resumen</button>
      </div>`;
    }

    listEl.innerHTML = html;

    // Bind take buttons
    listEl.querySelectorAll('.dose-take-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        handleTakeDose(btn.dataset.logId);
      });
    });

    const shareBtn = $('#share-day-btn');
    if (shareBtn) shareBtn.addEventListener('click', shareDaySummary);
  }

  async function handleTakeDose(logId) {
    const log = await dbGet('doseLogs', logId);
    if (!log) return;

    if (log.status === 'taken') {
      // Undo
      log.takenAt = null;
      log.status = 'pending';
      await dbPut('doseLogs', log);
      renderTodayView();
      return;
    }

    const prevStatus = log.status;
    log.takenAt = new Date().toISOString();
    log.status = 'taken';
    await dbPut('doseLogs', log);

    renderTodayView();
    showUndo(logId, prevStatus);
  }

  function showUndo(logId, prevStatus) {
    clearTimeout(undoTimeout);
    undoData = { logId, prevStatus };

    const toast = $('#undo-toast');
    toast.classList.add('show');

    undoTimeout = setTimeout(() => {
      toast.classList.remove('show');
      undoData = null;
    }, 5000);
  }

  async function handleUndo() {
    if (!undoData) return;
    const log = await dbGet('doseLogs', undoData.logId);
    if (!log) return;

    log.takenAt = null;
    log.status = undoData.prevStatus;
    await dbPut('doseLogs', log);

    const toast = $('#undo-toast');
    toast.classList.remove('show');
    clearTimeout(undoTimeout);
    undoData = null;

    renderTodayView();
  }

  // ---- DASHBOARD ----

  async function renderDashboard() {
    const container = $('#dashboard-cards');
    const today = new Date();
    const todayLogs = await ensureDoseLogsForDate(today);
    const isTdy = true;

    for (const log of todayLogs) {
      const newStatus = computeDoseStatus(log, isTdy);
      if (log.status !== newStatus && log.status !== 'taken') {
        log.status = newStatus;
        await dbPut('doseLogs', log);
      }
    }

    const taken = todayLogs.filter(l => l.status === 'taken').length;
    const missed = todayLogs.filter(l => l.status === 'missed').length;
    const pending = todayLogs.filter(l => l.status === 'pending').length;
    const total = todayLogs.length;

    // Streak
    const streak = await calculateStreak();

    // Week adherence
    const weekData = await getWeekAdherence();

    let html = '';

    // Today summary
    html += `<div class="dash-card">
      <h3>Hoy</h3>
      <div style="display:flex;gap:var(--space-lg);align-items:center">
        <div class="progress-ring-container" style="width:80px;height:80px">
          ${progressRingSVG(total > 0 ? taken / total : 0, 80, 7)}
          <div class="progress-ring-text" style="font-size:var(--text-base)">${taken}/${total}</div>
        </div>
        <div>
          ${taken > 0 ? `<div style="color:var(--green);font-weight:600">${taken} tomada${taken > 1 ? 's' : ''}</div>` : ''}
          ${pending > 0 ? `<div style="color:var(--yellow);font-weight:600">${pending} pendiente${pending > 1 ? 's' : ''}</div>` : ''}
          ${missed > 0 ? `<div style="color:var(--red);font-weight:600">${missed} sin tomar</div>` : ''}
          ${total === 0 ? '<div style="color:var(--text-muted)">Sin tomas programadas</div>' : ''}
        </div>
      </div>
    </div>`;

    // Streak
    html += `<div class="dash-card">
      <h3>Racha</h3>
      <div class="dash-streak">
        <div class="dash-streak-number">${streak}</div>
        <div class="dash-streak-label">día${streak !== 1 ? 's' : ''} seguido${streak !== 1 ? 's' : ''}<br>sin fallar</div>
      </div>
    </div>`;

    // Week
    html += `<div class="dash-card">
      <h3>Esta semana</h3>
      <div class="week-bars">
        ${weekData.map(d => {
          const pct = d.total > 0 ? Math.round((d.taken / d.total) * 100) : 0;
          const cls = d.total === 0 ? 'zero' : pct === 100 ? '' : 'partial';
          return `<div class="week-bar-item">
            <div class="week-bar"><div class="week-bar-fill ${cls}" style="height:${d.total > 0 ? Math.max(4, pct) : 4}%"></div></div>
            <div class="week-bar-label">${d.label}</div>
          </div>`;
        }).join('')}
      </div>
    </div>`;

    container.innerHTML = html;
  }

  async function calculateStreak() {
    let streak = 0;
    const d = new Date();
    d.setDate(d.getDate() - 1); // Start from yesterday

    for (let i = 0; i < 365; i++) {
      const logs = await dbGetByIndex('doseLogs', 'byDate', dateStr(d));
      if (logs.length === 0) { d.setDate(d.getDate() - 1); continue; }
      const allTaken = logs.every(l => l.status === 'taken');
      if (!allTaken) break;
      streak++;
      d.setDate(d.getDate() - 1);
    }

    // Check today too
    const todayLogs = await dbGetByIndex('doseLogs', 'byDate', dateStr(new Date()));
    if (todayLogs.length > 0 && todayLogs.every(l => l.status === 'taken')) {
      streak++;
    }

    return streak;
  }

  async function getWeekAdherence() {
    const result = [];
    const today = new Date();
    const dayOfWeek = today.getDay();
    const monday = new Date(today);
    monday.setDate(today.getDate() - ((dayOfWeek + 6) % 7));

    for (let i = 0; i < 7; i++) {
      const d = new Date(monday);
      d.setDate(monday.getDate() + i);
      const logs = await dbGetByIndex('doseLogs', 'byDate', dateStr(d));
      result.push({
        label: DAY_NAMES_SHORT[d.getDay()].charAt(0).toUpperCase(),
        taken: logs.filter(l => l.status === 'taken').length,
        total: logs.length,
        date: dateStr(d)
      });
    }
    return result;
  }

  // ---- HISTORY ----

  async function renderHistory() {
    const container = $('#history-list');
    const medFilter = $('#history-med-filter');
    const selectedMed = medFilter ? medFilter.value : 'all';

    // Populate filter
    if (medFilter) {
      const currentVal = medFilter.value;
      medFilter.innerHTML = '<option value="all">Todos</option>';
      medications.forEach(m => {
        medFilter.innerHTML += `<option value="${m.id}">${m.name}</option>`;
      });
      medFilter.value = currentVal || 'all';
    }

    // Get logs for the last 30 days
    let html = '';
    const exportLogs = [];

    for (let i = 0; i < 30; i++) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const ds = dateStr(d);
      let logs = await dbGetByIndex('doseLogs', 'byDate', ds);

      if (selectedMed !== 'all') {
        logs = logs.filter(l => l.medicationId === selectedMed);
      }

      if (logs.length === 0) continue;

      logs.sort((a, b) => timeToMinutes(a.scheduledTime) - timeToMinutes(b.scheduledTime));

      html += `<div class="history-day">
        <div class="history-day-header">${i === 0 ? 'Hoy' : i === 1 ? 'Ayer' : formatDateLong(d)}</div>`;

      for (const log of logs) {
        const med = medications.find(m => m.id === log.medicationId);
        const name = med ? med.name : 'Desconocido';
        const timeStr = formatTime(log.scheduledTime);
        let detail = timeStr;
        if (log.status === 'taken' && log.takenAt) {
          const t = new Date(log.takenAt);
          detail += ` → tomada ${t.getHours()}:${String(t.getMinutes()).padStart(2, '0')}`;
        } else if (log.status === 'missed') {
          detail += ' · no tomada';
        }

        html += `<div class="history-item">
          <div class="history-dot ${log.status}"></div>
          <div class="history-item-info">
            <div class="history-item-name">${name}</div>
            <div class="history-item-time">${detail}</div>
          </div>
        </div>`;

        exportLogs.push({
          fecha: ds,
          medicamento: name,
          dosis: med ? med.dose : '',
          hora_programada: log.scheduledTime,
          hora_tomada: log.takenAt ? new Date(log.takenAt).toLocaleTimeString('es') : '',
          estado: log.status === 'taken' ? 'Tomada' : log.status === 'missed' ? 'No tomada' : 'Pendiente'
        });
      }

      html += '</div>';
    }

    if (!html) {
      html = `<div class="empty-state">
        ${ICONS.list}
        <h2>Sin registros</h2>
        <p>El historial aparecerá cuando marques tus tomas</p>
      </div>`;
    }

    container.innerHTML = html;

    // Store for export
    window._exportLogs = exportLogs;
  }

  function exportCSV() {
    const logs = window._exportLogs || [];
    if (logs.length === 0) return;

    const headers = ['fecha', 'medicamento', 'dosis', 'hora_programada', 'hora_tomada', 'estado'];
    const rows = [headers.join(',')];
    for (const l of logs) {
      rows.push(headers.map(h => `"${(l[h] || '').replace(/"/g, '""')}"`).join(','));
    }

    const blob = new Blob(['﻿' + rows.join('\n')], { type: 'text/csv;charset=utf-8' });
    downloadBlob(blob, `pastillero_${dateStr()}.csv`);
  }

  function exportPDF() {
    const logs = window._exportLogs || [];
    if (logs.length === 0) return;

    // Simple HTML-based printable PDF
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Pastillero - Historial</title>
    <style>body{font-family:system-ui,sans-serif;padding:20px;font-size:12px}
    h1{font-size:18px;margin-bottom:4px}
    p{color:#666;margin-bottom:16px}
    table{width:100%;border-collapse:collapse}
    th,td{border:1px solid #ddd;padding:6px 8px;text-align:left}
    th{background:#f5f5f5;font-weight:600}
    .taken{color:#4CAF82}.missed{color:#D45D5D}.pending{color:#E8A940}
    </style></head><body>
    <h1>Pastillero · Historial</h1>
    <p>Generado el ${formatDateLong(new Date())}</p>
    <table><thead><tr>
    <th>Fecha</th><th>Medicamento</th><th>Dosis</th><th>Hora programada</th><th>Hora tomada</th><th>Estado</th>
    </tr></thead><tbody>
    ${logs.map(l => `<tr>
      <td>${l.fecha}</td><td>${l.medicamento}</td><td>${l.dosis}</td>
      <td>${l.hora_programada}</td><td>${l.hora_tomada}</td>
      <td class="${l.estado === 'Tomada' ? 'taken' : l.estado === 'No tomada' ? 'missed' : 'pending'}">${l.estado}</td>
    </tr>`).join('')}
    </tbody></table></body></html>`;

    const w = window.open('', '_blank');
    w.document.write(html);
    w.document.close();
    setTimeout(() => w.print(), 300);
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  // ---- SHARE ----

  async function shareDaySummary() {
    const logs = await dbGetByIndex('doseLogs', 'byDate', dateStr(new Date()));
    const taken = logs.filter(l => l.status === 'taken').length;
    const total = logs.length;
    const missed = logs.filter(l => l.status === 'missed');
    const streak = await calculateStreak();

    const userName = (await dbGet('settings', 'userName'))?.value || '';
    const nameLabel = userName ? ` · ${userName}` : '';
    const dayLabel = formatDateLong(new Date());

    let text = `Pastillero${nameLabel} · ${dayLabel}\n`;
    text += `Tomadas: ${taken} de ${total}\n`;

    if (missed.length > 0) {
      const missedNames = missed.map(l => {
        const m = medications.find(med => med.id === l.medicationId);
        return m ? `${m.name} (${formatTime(l.scheduledTime)})` : '';
      }).filter(Boolean);
      text += `Faltó: ${missedNames.join(', ')}\n`;
    }

    if (streak > 0) {
      text += `Racha: ${streak} día${streak > 1 ? 's' : ''} seguido${streak > 1 ? 's' : ''}\n`;
    }

    if (navigator.share) {
      try {
        await navigator.share({ text });
      } catch (e) { /* user cancelled */ }
    } else {
      const encoded = encodeURIComponent(text);
      window.open(`https://wa.me/?text=${encoded}`, '_blank');
    }
  }

  // ---- SETTINGS VIEW ----

  async function renderSettings() {
    const listEl = $('#med-list');
    if (!listEl) return;

    const userName = (await dbGet('settings', 'userName'))?.value || '';
    const nameInput = $('#settings-name');
    if (nameInput && nameInput.value !== userName) nameInput.value = userName;

    if (medications.length === 0) {
      listEl.innerHTML = `<p style="color:var(--text-muted);text-align:center;padding:var(--space-lg)">
        No hay medicamentos aún</p>`;
      return;
    }

    listEl.innerHTML = medications.map(med => {
      const schedLabel = med.schedules.map(s => formatTime(s.time)).join(', ');
      return `<div class="med-list-item">
        <div class="med-color-dot" style="background:${med.color || 'var(--accent)'}"></div>
        <div class="med-list-info">
          <div class="med-list-name">${med.name}</div>
          <div class="med-list-schedule">${med.dose} · ${schedLabel}</div>
        </div>
        <div class="med-list-actions">
          <button data-edit="${med.id}">${ICONS.edit}</button>
          <button data-delete="${med.id}">${ICONS.trash}</button>
        </div>
      </div>`;
    }).join('');

    listEl.querySelectorAll('[data-edit]').forEach(btn => {
      btn.addEventListener('click', () => openMedPanel(btn.dataset.edit));
    });

    listEl.querySelectorAll('[data-delete]').forEach(btn => {
      btn.addEventListener('click', () => confirmDeleteMed(btn.dataset.delete));
    });
  }

  // ---- ADD/EDIT MEDICATION PANEL ----

  function openMedPanel(medId = null) {
    editingMedId = medId;
    const panel = $('#med-panel');
    const form = $('#med-form');

    const med = medId ? medications.find(m => m.id === medId) : null;

    // Title
    panel.querySelector('.panel-header h2').textContent = med ? 'Editar medicamento' : 'Nuevo medicamento';

    $('#med-name').value = med ? med.name : '';

    // Dose builder
    if (med && med.dose) {
      const doseMatch = med.dose.match(/^([\d.,]+)\s*(.+)$/);
      if (doseMatch) {
        $('#med-dose-qty').value = doseMatch[1];
        const unitSel = $('#med-dose-unit');
        const unitVal = doseMatch[2].replace(/\(.*\)/, '').trim().toLowerCase()
          .replace(/s$/, '').replace(/es$/, '').replace(/cápsula/, 'cápsula')
          .replace(/pastilla/, 'pastilla');
        const matchOpt = [...unitSel.options].find(o => unitVal.includes(o.value.toLowerCase()));
        if (matchOpt) {
          unitSel.value = matchOpt.value;
          $('#med-dose-custom').classList.add('hidden');
        } else {
          unitSel.value = 'otro';
          $('#med-dose-custom').value = doseMatch[2];
          $('#med-dose-custom').classList.remove('hidden');
        }
      } else {
        $('#med-dose-qty').value = 1;
        $('#med-dose-unit').value = 'pastilla';
        $('#med-dose-custom').classList.add('hidden');
      }
    } else {
      $('#med-dose-qty').value = 1;
      $('#med-dose-unit').value = 'pastilla';
      $('#med-dose-custom').classList.add('hidden');
    }
    $('#med-notes').value = med ? med.notes || '' : '';

    // Time slots
    renderTimeSlots(med ? med.schedules.map(s => s.time) : ['08:00']);

    // Day chips
    const selectedDays = med ? med.schedules[0]?.days || DAY_KEYS : DAY_KEYS;
    $$('#day-chips .day-chip').forEach(chip => {
      chip.classList.toggle('selected', selectedDays.includes(chip.dataset.day));
    });

    // Delete button
    const deleteBtn = $('#med-delete-btn');
    if (deleteBtn) deleteBtn.classList.toggle('hidden', !med);

    // Show panel
    panel.classList.add('open');
  }

  function renderTimeSlots(times) {
    const container = $('#time-slots');
    container.innerHTML = '';

    times.forEach((t, i) => {
      const slot = document.createElement('div');
      slot.className = 'time-slot';
      slot.innerHTML = `
        <input type="time" value="${t}" data-index="${i}">
        ${times.length > 1 ? `<button class="remove-time" data-index="${i}">${ICONS.x}</button>` : ''}`;
      container.appendChild(slot);
    });

    // Add button
    const addBtn = document.createElement('button');
    addBtn.className = 'add-time-btn';
    addBtn.innerHTML = `${ICONS.plus} Otra hora`;
    addBtn.addEventListener('click', () => {
      const current = getCurrentTimes();
      const lastTime = current[current.length - 1] || '08:00';
      const [h] = lastTime.split(':').map(Number);
      const nextH = (h + 8) % 24;
      current.push(String(nextH).padStart(2, '0') + ':00');
      renderTimeSlots(current);
    });
    container.appendChild(addBtn);

    // Remove handlers
    container.querySelectorAll('.remove-time').forEach(btn => {
      btn.addEventListener('click', () => {
        const times = getCurrentTimes();
        times.splice(parseInt(btn.dataset.index), 1);
        renderTimeSlots(times);
      });
    });
  }

  function getCurrentTimes() {
    return [...$('#time-slots').querySelectorAll('input[type="time"]')].map(i => i.value).filter(Boolean);
  }

  function applyPreset(count) {
    const presets = {
      1: ['08:00'],
      2: ['08:00', '20:00'],
      3: ['08:00', '14:00', '21:00']
    };
    renderTimeSlots(presets[count] || ['08:00']);
  }

  async function saveMedication() {
    const name = $('#med-name').value.trim();
    if (!name) { $('#med-name').focus(); return; }

    const times = getCurrentTimes();
    if (times.length === 0) return;

    const days = $$('#day-chips .day-chip.selected').map(c => c.dataset.day);
    if (days.length === 0) return;

    const existingMed = editingMedId ? medications.find(m => m.id === editingMedId) : null;
    const color = existingMed ? existingMed.color : MED_COLORS[medications.length % MED_COLORS.length];

    // Compose dose from builder
    const qty = parseFloat($('#med-dose-qty').value) || 1;
    const unitSel = $('#med-dose-unit');
    let unit = unitSel.value;
    if (unit === 'otro') {
      unit = $('#med-dose-custom').value.trim() || 'dosis';
    } else if (qty !== 1) {
      const plurals = {
        pastilla: 'pastillas', cápsula: 'cápsulas', comprimido: 'comprimidos',
        gota: 'gotas', cucharada: 'cucharadas', cucharadita: 'cucharaditas',
        sobre: 'sobres', parche: 'parches', inhalación: 'inhalaciones'
      };
      unit = plurals[unit] || unit;
    }
    const dose = `${qty} ${unit}`;

    const med = {
      id: editingMedId || uid(),
      name,
      dose,
      color,
      notes: $('#med-notes').value.trim(),
      schedules: times.map(t => ({ time: t, days: [...days] })),
      createdAt: existingMed ? existingMed.createdAt : new Date().toISOString()
    };

    await dbPut('medications', med);
    await loadMedications();

    // Generate today's dose logs
    await ensureDoseLogsForDate(new Date());

    closeMedPanel();
    showSuccessToast(editingMedId ? 'Medicamento actualizado' : 'Medicamento agregado');
    switchView(currentView);
  }

  function showSuccessToast(msg) {
    let toast = $('#success-toast');
    if (!toast) {
      toast = document.createElement('div');
      toast.className = 'success-toast';
      toast.id = 'success-toast';
      toast.setAttribute('role', 'status');
      document.body.appendChild(toast);
    }
    toast.textContent = msg;
    requestAnimationFrame(() => {
      toast.classList.add('show');
      setTimeout(() => toast.classList.remove('show'), 2500);
    });
  }

  function closeMedPanel() {
    $('#med-panel').classList.remove('open');
    editingMedId = null;
  }

  async function confirmDeleteMed(medId) {
    const med = medications.find(m => m.id === medId);
    if (!med) return;

    const overlay = $('#confirm-dialog');
    overlay.querySelector('h3').textContent = 'Eliminar medicamento';
    overlay.querySelector('p').textContent = `¿Eliminar ${med.name}? Se borrará su historial.`;

    const confirmBtn = overlay.querySelector('[data-action="confirm"]');
    const cancelBtn = overlay.querySelector('[data-action="cancel"]');

    overlay.classList.add('open');

    const cleanup = () => {
      overlay.classList.remove('open');
      confirmBtn.replaceWith(confirmBtn.cloneNode(true));
      cancelBtn.replaceWith(cancelBtn.cloneNode(true));
    };

    overlay.querySelector('[data-action="confirm"]').addEventListener('click', async () => {
      await dbDelete('medications', medId);
      // Delete associated logs
      const allLogs = await dbGetAll('doseLogs');
      for (const log of allLogs) {
        if (log.medicationId === medId) await dbDelete('doseLogs', log.id);
      }
      await loadMedications();
      cleanup();
      renderSettings();
    });

    overlay.querySelector('[data-action="cancel"]').addEventListener('click', cleanup);
  }

  // ---- In-app Alarm ----

  let alarmAudioCtx = null;
  const dismissedAlarms = new Set();

  function playAlarmSound() {
    try {
      if (!alarmAudioCtx) alarmAudioCtx = new (window.AudioContext || window.webkitAudioContext)();
      const ctx = alarmAudioCtx;
      [0, 350, 700].forEach(delay => {
        setTimeout(() => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.value = 880;
          gain.gain.value = 0.15;
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start();
          osc.stop(ctx.currentTime + 0.25);
        }, delay);
      });
    } catch (e) { /* audio not available */ }
    if (navigator.vibrate) navigator.vibrate([200, 100, 200, 100, 200]);
  }

  function showAlarmBanner(med, log) {
    const banner = $('#alarm-banner');
    if (!banner) return;
    $('#alarm-banner-detail').textContent = `${med.name} · ${med.dose} · ${formatTime(log.scheduledTime)}`;
    banner.classList.add('show');
    banner.dataset.logId = log.id;
    playAlarmSound();

    if ('Notification' in window && Notification.permission === 'granted') {
      new Notification('Pastillero', {
        body: `Es hora de tomar ${med.name} (${med.dose})`,
        tag: log.id
      });
    }
  }

  function hideAlarmBanner() {
    const banner = $('#alarm-banner');
    if (banner) banner.classList.remove('show');
  }

  function checkLocalAlarms() {
    const now = nowMinutes();
    const today = dateStr(new Date());

    dbGetByIndex('doseLogs', 'byDate', today).then(logs => {
      for (const log of logs) {
        if (log.status !== 'pending') continue;
        if (dismissedAlarms.has(log.id)) continue;
        const schedMin = timeToMinutes(log.scheduledTime);
        if (now >= schedMin && now <= schedMin + 2) {
          const med = medications.find(m => m.id === log.medicationId);
          if (med) showAlarmBanner(med, log);
        }
      }
    });
  }

  function requestNotificationPermission() {
    if ('Notification' in window && Notification.permission === 'default') {
      Notification.requestPermission();
    }
  }

  function updateAlarmsStatus() {
    const statusEl = $('#alarms-status');
    if (!statusEl) return;
    if (!('Notification' in window)) {
      statusEl.textContent = 'Tu navegador no soporta notificaciones, pero la alarma en pantalla funciona igual mientras la app está abierta.';
    } else if (Notification.permission === 'granted') {
      statusEl.textContent = 'Alarmas activadas.';
    } else {
      statusEl.textContent = 'Las alarmas en pantalla siempre funcionan mientras tienes la app abierta. Actívalas para recibir también un aviso del sistema.';
    }
  }

  // ---- Onboarding ----

  let onboardMeds = [];

  function renderOnboardTimeSlots(times) {
    const container = $('#onboard-time-slots');
    container.innerHTML = '';
    times.forEach((t, i) => {
      const slot = document.createElement('div');
      slot.className = 'time-slot';
      slot.innerHTML = `
        <input type="time" value="${t}" data-index="${i}">
        ${times.length > 1 ? `<button class="remove-time" data-index="${i}">${ICONS.x}</button>` : ''}`;
      container.appendChild(slot);
    });
    const addBtn = document.createElement('button');
    addBtn.className = 'add-time-btn';
    addBtn.innerHTML = `${ICONS.plus} Otra hora`;
    addBtn.addEventListener('click', () => {
      const current = getOnboardTimes();
      const lastTime = current[current.length - 1] || '08:00';
      const [h] = lastTime.split(':').map(Number);
      const nextH = (h + 8) % 24;
      current.push(String(nextH).padStart(2, '0') + ':00');
      renderOnboardTimeSlots(current);
    });
    container.appendChild(addBtn);
    container.querySelectorAll('.remove-time').forEach(btn => {
      btn.addEventListener('click', () => {
        const times = getOnboardTimes();
        times.splice(parseInt(btn.dataset.index), 1);
        renderOnboardTimeSlots(times);
      });
    });
  }

  function getOnboardTimes() {
    return [...$('#onboard-time-slots').querySelectorAll('input[type="time"]')].map(i => i.value).filter(Boolean);
  }

  function renderOnboardMedList() {
    const listEl = $('#onboard-med-list');
    if (!listEl) return;
    listEl.innerHTML = onboardMeds.map((m, i) => `
      <div class="onboard-med-item">
        <div class="onboard-med-item-info">
          <div class="onboard-med-item-name">${m.name}</div>
          <div class="onboard-med-item-detail">${m.dose} · ${m.schedules.map(s => formatTime(s.time)).join(', ')}</div>
        </div>
        <button data-remove-onboard="${i}" aria-label="Quitar">${ICONS.trash}</button>
      </div>`).join('');
    listEl.querySelectorAll('[data-remove-onboard]').forEach(btn => {
      btn.addEventListener('click', () => {
        onboardMeds.splice(parseInt(btn.dataset.removeOnboard), 1);
        renderOnboardMedList();
      });
    });
  }

  function resetOnboardMedForm() {
    $('#onboard-med-name').value = '';
    $('#onboard-med-dose-qty').value = 1;
    $('#onboard-med-dose-unit').value = 'pastilla';
    $('#onboard-med-dose-custom').value = '';
    $('#onboard-med-dose-custom').classList.add('hidden');
    renderOnboardTimeSlots(['08:00']);
    $$('#onboard-day-chips .day-chip').forEach(chip => chip.classList.add('selected'));
    $$('[data-onboard-count]').forEach(b => b.classList.toggle('active', b.dataset.onboardCount === '1'));
  }

  async function finishOnboarding() {
    const name = $('#onboard-name').value.trim();
    const age = $('#onboard-age').value.trim();

    await dbPut('settings', { key: 'userName', value: name });
    await dbPut('settings', { key: 'profile', value: { name, age, onboarded: true } });

    for (const m of onboardMeds) {
      await dbPut('medications', m);
    }
    await loadMedications();
    await ensureDoseLogsForDate(new Date());

    $('#onboarding').classList.add('hidden');
    switchView('today');
  }

  function initOnboarding() {
    onboardMeds = [];
    renderOnboardTimeSlots(['08:00']);
    $('#onboarding').classList.remove('hidden');

    $('#onboard-profile-next').addEventListener('click', () => {
      $('#onboard-step-profile').classList.remove('active');
      $('#onboard-step-meds').classList.add('active');
    });

    $$('[data-onboard-count]').forEach(btn => {
      btn.addEventListener('click', () => {
        $$('[data-onboard-count]').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        const presets = { 1: ['08:00'], 2: ['08:00', '20:00'], 3: ['08:00', '14:00', '21:00'] };
        renderOnboardTimeSlots(presets[btn.dataset.onboardCount] || ['08:00']);
      });
    });

    $$('#onboard-day-chips .day-chip').forEach(chip => {
      chip.addEventListener('click', () => chip.classList.toggle('selected'));
    });

    $('#onboard-dose-qty-minus').addEventListener('click', () => {
      const input = $('#onboard-med-dose-qty');
      const v = parseFloat(input.value) || 1;
      if (v > 0.5) input.value = v - 0.5;
    });
    $('#onboard-dose-qty-plus').addEventListener('click', () => {
      const input = $('#onboard-med-dose-qty');
      const v = parseFloat(input.value) || 0;
      input.value = v + 0.5;
    });
    $('#onboard-med-dose-unit').addEventListener('change', () => {
      const custom = $('#onboard-med-dose-custom');
      if ($('#onboard-med-dose-unit').value === 'otro') {
        custom.classList.remove('hidden');
        custom.focus();
      } else {
        custom.classList.add('hidden');
      }
    });

    $('#onboard-add-med-btn').addEventListener('click', () => {
      const name = $('#onboard-med-name').value.trim();
      if (!name) { $('#onboard-med-name').focus(); return; }

      const times = getOnboardTimes();
      if (times.length === 0) return;

      const days = $$('#onboard-day-chips .day-chip.selected').map(c => c.dataset.day);
      if (days.length === 0) return;

      const qty = parseFloat($('#onboard-med-dose-qty').value) || 1;
      const unitSel = $('#onboard-med-dose-unit');
      let unit = unitSel.value;
      if (unit === 'otro') {
        unit = $('#onboard-med-dose-custom').value.trim() || 'dosis';
      } else if (qty !== 1) {
        const plurals = {
          pastilla: 'pastillas', cápsula: 'cápsulas', comprimido: 'comprimidos',
          gota: 'gotas', cucharada: 'cucharadas', cucharadita: 'cucharaditas',
          sobre: 'sobres', parche: 'parches', inhalación: 'inhalaciones'
        };
        unit = plurals[unit] || unit;
      }
      const dose = `${qty} ${unit}`;
      const color = MED_COLORS[onboardMeds.length % MED_COLORS.length];

      onboardMeds.push({
        id: uid(),
        name,
        dose,
        color,
        notes: '',
        schedules: times.map(t => ({ time: t, days: [...days] })),
        createdAt: new Date().toISOString()
      });

      renderOnboardMedList();
      resetOnboardMedForm();
      showSuccessToast('Medicamento agregado a la lista');
    });

    $('#onboard-finish-btn').addEventListener('click', finishOnboarding);
    $('#onboard-skip-btn').addEventListener('click', finishOnboarding);
  }

  // ---- Load & Init ----

  async function loadMedications() {
    medications = await dbGetAll('medications');
  }

  async function init() {
    await openDB();
    await loadMedications();

    // Deep link handling
    const params = new URLSearchParams(window.location.search);
    const irMed = params.get('ir');
    if (irMed) {
      viewDate = new Date();
      window.history.replaceState({}, '', window.location.pathname);
    }

    // Bind navigation
    $$('.nav-item').forEach(item => {
      item.addEventListener('click', () => switchView(item.dataset.view));
    });

    // FAB
    $('#fab').addEventListener('click', () => openMedPanel());

    // Med panel
    $('#med-panel .panel-close').addEventListener('click', closeMedPanel);
    $('#med-save-btn').addEventListener('click', saveMedication);

    // Delete button in panel
    const delBtn = $('#med-delete-btn');
    if (delBtn) {
      delBtn.addEventListener('click', () => {
        if (editingMedId) {
          closeMedPanel();
          confirmDeleteMed(editingMedId);
        }
      });
    }

    // Presets
    $$('.preset-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        $$('.preset-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        applyPreset(parseInt(btn.dataset.count));
      });
    });

    // Day chips
    $$('#day-chips .day-chip').forEach(chip => {
      chip.addEventListener('click', () => chip.classList.toggle('selected'));
    });

    // Undo toast
    $('#undo-btn').addEventListener('click', handleUndo);

    // Date navigation
    $('#date-prev').addEventListener('click', () => {
      viewDate.setDate(viewDate.getDate() - 1);
      renderTodayView();
    });
    $('#date-next').addEventListener('click', () => {
      viewDate.setDate(viewDate.getDate() + 1);
      renderTodayView();
    });
    $('#date-today-btn').addEventListener('click', () => {
      viewDate = new Date();
      renderTodayView();
    });

    // Dose builder
    $('#dose-qty-minus').addEventListener('click', () => {
      const input = $('#med-dose-qty');
      const v = parseFloat(input.value) || 1;
      if (v > 0.5) input.value = v - 0.5;
    });
    $('#dose-qty-plus').addEventListener('click', () => {
      const input = $('#med-dose-qty');
      const v = parseFloat(input.value) || 0;
      input.value = v + 0.5;
    });
    $('#med-dose-unit').addEventListener('change', () => {
      const custom = $('#med-dose-custom');
      if ($('#med-dose-unit').value === 'otro') {
        custom.classList.remove('hidden');
        custom.focus();
      } else {
        custom.classList.add('hidden');
      }
    });

    // History filter
    const histFilter = $('#history-med-filter');
    if (histFilter) histFilter.addEventListener('change', renderHistory);

    // Export buttons
    $('#export-csv')?.addEventListener('click', exportCSV);
    $('#export-pdf')?.addEventListener('click', exportPDF);

    // Settings name
    const nameInput = $('#settings-name');
    if (nameInput) {
      nameInput.addEventListener('change', async () => {
        await dbPut('settings', { key: 'userName', value: nameInput.value.trim() });
      });
    }

    // Alarms
    $('#enable-alarms-btn')?.addEventListener('click', () => {
      requestNotificationPermission();
      setTimeout(updateAlarmsStatus, 300);
    });
    updateAlarmsStatus();

    $('#alarm-banner-dismiss')?.addEventListener('click', () => {
      const logId = $('#alarm-banner').dataset.logId;
      if (logId) dismissedAlarms.add(logId);
      hideAlarmBanner();
    });

    // Check alarms every 30 seconds
    setInterval(checkLocalAlarms, 30000);
    checkLocalAlarms();

    // Auto-refresh today view every minute
    setInterval(() => {
      if (currentView === 'today' && isToday(viewDate)) renderTodayView();
    }, 60000);

    // Onboarding or start
    const profile = await dbGet('settings', 'profile');
    if (!profile || !profile.onboarded) {
      initOnboarding();
    } else {
      switchView('today');
    }
  }

  // Expose for inline handlers
  window.Pastillero = { init, exportCSV, exportPDF };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
