/* ==========================================================================
   FleetPulse UI Utilities: Toasts, Modals, Confirm Dialogs, Formatters
   ========================================================================== */

(function (global) {
  'use strict';

  const UI = {
    escapeHtml(str) {
      if (str === null || str === undefined) return '';
      return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    },

    initials(name) {
      return String(name || 'FP')
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((part) => part[0]?.toUpperCase() || '')
        .join('') || 'FP';
    },

    formatNumber(num) {
      return Number(num || 0).toLocaleString('en-IN');
    },

    formatDistance(kmVal) {
      const unit = global.FleetStore.getState().preferences.distanceUnit || 'km';
      const val = unit === 'mi' ? Math.round(Number(kmVal || 0) * 0.621371) : Math.round(Number(kmVal || 0));
      return `${val.toLocaleString('en-IN')} ${unit}`;
    },

    formatCurrency(amount) {
      const currency = global.FleetStore.getState().preferences.currency || '₹';
      const locale = currency === '₹' ? 'en-IN' : 'en-US';
      return `${currency}${Number(amount || 0).toLocaleString(locale)}`;
    },

    daysUntil(dateStr) {
      const target = new Date(dateStr + 'T00:00:00');
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      return Math.round((target - today) / (1000 * 60 * 60 * 24));
    },

    statusBadge(status) {
      const map = {
        Active: 'badge-success',
        Available: 'badge-success',
        Completed: 'badge-success',
        'On Trip': 'badge-info',
        Scheduled: 'badge-info',
        Idle: 'badge-neutral',
        'Off Duty': 'badge-neutral',
        'In Progress': 'badge-warning',
        Maintenance: 'badge-danger',
        Overdue: 'badge-danger'
      };
      const cls = map[status] || 'badge-neutral';
      return `<span class="badge ${cls}">${this.escapeHtml(status)}</span>`;
    },

    fuelClass(level, threshold = 20) {
      const n = Number(level);
      if (n <= threshold) return 'critical';
      if (n <= 40) return 'low';
      if (n <= 70) return 'mid';
      return 'high';
    },

    toast(title, message = '', type = 'info', silent = false) {
      if (!silent) global.FleetSound?.play(type);
      const container = document.getElementById('toastContainer');
      if (!container) return;
      const el = document.createElement('div');
      el.className = `toast ${type}`;
      el.innerHTML = `
        <div style="flex:1;">
          <div class="toast-title">${this.escapeHtml(title)}</div>
          ${message ? `<div class="toast-msg">${this.escapeHtml(message)}</div>` : ''}
        </div>
      `;
      container.appendChild(el);
      setTimeout(() => {
        el.style.opacity = '0';
        el.style.transform = 'translateX(20px)';
        el.style.transition = 'all 200ms ease';
        setTimeout(() => el.remove(), 220);
      }, 3400);
    },

    openModal(id) {
      const backdrop = document.getElementById(id);
      if (backdrop) backdrop.classList.add('open');
    },

    closeModal(id) {
      const backdrop = document.getElementById(id);
      if (backdrop) backdrop.classList.remove('open');
    },

    confirm({ title, message, confirmLabel = 'Delete', onConfirm }) {
      const backdrop = document.getElementById('confirmModalBackdrop');
      const titleEl = document.getElementById('confirmTitle');
      const msgEl = document.getElementById('confirmMessage');
      const cancelBtn = document.getElementById('confirmCancelBtn');
      const proceedBtn = document.getElementById('confirmProceedBtn');

      titleEl.textContent = title || 'Confirm Action';
      msgEl.textContent = message || 'Are you sure you want to continue?';
      proceedBtn.textContent = confirmLabel;
      global.FleetSound?.play('warning');

      const cleanup = () => {
        backdrop.classList.remove('open');
        proceedBtn.onclick = null;
        cancelBtn.onclick = null;
      };

      cancelBtn.onclick = cleanup;
      proceedBtn.onclick = () => {
        cleanup();
        if (typeof onConfirm === 'function') onConfirm();
      };

      backdrop.classList.add('open');
    }
  };

  global.FleetUI = UI;
})(window);
