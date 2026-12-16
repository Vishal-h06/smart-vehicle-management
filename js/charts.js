/* ==========================================================================
   FleetPulse Custom Canvas Chart Engine (Theme-Aware & Interactive)
   ========================================================================== */

(function (global) {
  'use strict';

  const tooltipEl = () => document.getElementById('chartTooltip');

  function getThemeColors() {
    const styles = getComputedStyle(document.documentElement);
    return {
      text: styles.getPropertyValue('--text-primary').trim() || '#0f172a',
      muted: styles.getPropertyValue('--chart-axis').trim() || '#64748b',
      grid: styles.getPropertyValue('--chart-grid').trim() || '#e2e8f0',
      surface: styles.getPropertyValue('--bg-surface').trim() || '#ffffff',
      primary: styles.getPropertyValue('--primary').trim() || '#2563eb',
      primaryLight: styles.getPropertyValue('--primary-light').trim() || '#3b82f6',
      success: styles.getPropertyValue('--success').trim() || '#10b981',
      warning: styles.getPropertyValue('--warning').trim() || '#f59e0b',
      danger: styles.getPropertyValue('--danger').trim() || '#ef4444',
      info: styles.getPropertyValue('--info').trim() || '#0ea5e9'
    };
  }

  function setupCanvas(canvas) {
    if (!canvas) return null;
    const rect = canvas.parentElement.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = rect.width * dpr;
    canvas.height = rect.height * dpr;
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, width: rect.width, height: rect.height };
  }

  function attachHover(canvas, hitRegions) {
    const tip = tooltipEl();
    if (!canvas || !tip) return;

    canvas.onmousemove = (e) => {
      const rect = canvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;

      const match = hitRegions.find((r) => r.hit(x, y));
      if (match) {
        tip.innerHTML = match.label;
        tip.style.left = `${e.clientX + 12}px`;
        tip.style.top = `${e.clientY - 34}px`;
        tip.classList.add('visible');
        canvas.style.cursor = 'pointer';
      } else {
        tip.classList.remove('visible');
        canvas.style.cursor = 'default';
      }
    };

    canvas.onmouseleave = () => {
      tip.classList.remove('visible');
      canvas.style.cursor = 'default';
    };
  }

  function drawRoundedRect(ctx, x, y, w, h, r) {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + w - radius, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
    ctx.lineTo(x + w, y + h);
    ctx.lineTo(x, y + h);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
    ctx.closePath();
  }

  const Charts = {
    drawBarChart(canvasId, labels, values, unitLabel = '', accentColor = null) {
      const canvas = document.getElementById(canvasId);
      const setup = setupCanvas(canvas);
      if (!setup) return;

      const { ctx, width, height } = setup;
      const colors = getThemeColors();
      const pad = { top: 20, right: 18, bottom: 38, left: 52 };
      const plotW = width - pad.left - pad.right;
      const plotH = height - pad.top - pad.bottom;
      const maxVal = Math.max(...values, 10) * 1.15;

      ctx.clearRect(0, 0, width, height);
      ctx.font = '500 11px Inter, sans-serif';

      // Grid lines
      const steps = 4;
      for (let i = 0; i <= steps; i++) {
        const y = pad.top + (plotH / steps) * i;
        const val = Math.round(maxVal * (1 - i / steps));
        ctx.strokeStyle = colors.grid;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(pad.left, y);
        ctx.lineTo(width - pad.right, y);
        ctx.stroke();

        ctx.fillStyle = colors.muted;
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.fillText(val.toLocaleString(), pad.left - 8, y);
      }

      const slotW = plotW / Math.max(labels.length, 1);
      const barW = Math.min(40, slotW * 0.56);
      const hitRegions = [];

      labels.forEach((lbl, idx) => {
        const v = values[idx];
        const barH = (v / maxVal) * plotH;
        const x = pad.left + slotW * idx + (slotW - barW) / 2;
        const y = pad.top + plotH - barH;

        const grad = ctx.createLinearGradient(0, y, 0, pad.top + plotH);
        const topCol = accentColor || colors.primaryLight;
        const botCol = accentColor || colors.primary;
        grad.addColorStop(0, topCol);
        grad.addColorStop(1, botCol);

        ctx.fillStyle = grad;
        drawRoundedRect(ctx, x, y, barW, Math.max(barH, 2), 6);
        ctx.fill();

        // X-axis label
        ctx.fillStyle = colors.muted;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        const shortLbl = lbl.length > 10 ? lbl.slice(0, 9) + '…' : lbl;
        ctx.fillText(shortLbl, pad.left + slotW * idx + slotW / 2, pad.top + plotH + 10);

        hitRegions.push({
          label: `<strong>${lbl}</strong><br>${v.toLocaleString()} ${unitLabel}`,
          hit: (mx, my) => mx >= x - 4 && mx <= x + barW + 4 && my >= y && my <= pad.top + plotH
        });
      });

      attachHover(canvas, hitRegions);
    },

    drawLineChart(canvasId, labels, values, unitLabel = '', lineColor = null) {
      const canvas = document.getElementById(canvasId);
      const setup = setupCanvas(canvas);
      if (!setup) return;

      const { ctx, width, height } = setup;
      const colors = getThemeColors();
      const stroke = lineColor || colors.primary;
      const pad = { top: 22, right: 20, bottom: 36, left: 48 };
      const plotW = width - pad.left - pad.right;
      const plotH = height - pad.top - pad.bottom;
      const maxVal = Math.max(...values, 10) * 1.15;
      const minVal = Math.max(0, Math.min(...values) * 0.75);
      const range = Math.max(maxVal - minVal, 1);

      ctx.clearRect(0, 0, width, height);
      ctx.font = '500 11px Inter, sans-serif';

      // Grid lines
      for (let i = 0; i <= 4; i++) {
        const y = pad.top + (plotH / 4) * i;
        const val = Math.round(maxVal - (range / 4) * i);
        ctx.strokeStyle = colors.grid;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(pad.left, y);
        ctx.lineTo(width - pad.right, y);
        ctx.stroke();

        ctx.fillStyle = colors.muted;
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.fillText(val.toLocaleString(), pad.left - 8, y);
      }

      const points = labels.map((lbl, idx) => {
        const x = pad.left + (labels.length > 1 ? (plotW / (labels.length - 1)) * idx : plotW / 2);
        const y = pad.top + plotH - ((values[idx] - minVal) / range) * plotH;
        return { x, y, lbl, val: values[idx] };
      });

      // Area gradient fill
      if (points.length > 1) {
        const areaGrad = ctx.createLinearGradient(0, pad.top, 0, pad.top + plotH);
        areaGrad.addColorStop(0, stroke + '38');
        areaGrad.addColorStop(1, stroke + '02');
        ctx.beginPath();
        ctx.moveTo(points[0].x, pad.top + plotH);
        points.forEach((p) => ctx.lineTo(p.x, p.y));
        ctx.lineTo(points[points.length - 1].x, pad.top + plotH);
        ctx.closePath();
        ctx.fillStyle = areaGrad;
        ctx.fill();
      }

      // Line stroke
      ctx.beginPath();
      points.forEach((p, idx) => {
        if (idx === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      });
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 2.8;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.stroke();

      // Points & X labels
      const hitRegions = [];
      points.forEach((p) => {
        ctx.beginPath();
        ctx.arc(p.x, p.y, 4.5, 0, Math.PI * 2);
        ctx.fillStyle = colors.surface;
        ctx.fill();
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = stroke;
        ctx.stroke();

        ctx.fillStyle = colors.muted;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillText(p.lbl, p.x, pad.top + plotH + 10);

        hitRegions.push({
          label: `<strong>${p.lbl}</strong><br>${p.val.toLocaleString()} ${unitLabel}`,
          hit: (mx, my) => Math.hypot(mx - p.x, my - p.y) <= 14
        });
      });

      attachHover(canvas, hitRegions);
    },

    drawDonutChart(canvasId, segments, unitPrefix = '₹') {
      const canvas = document.getElementById(canvasId);
      const setup = setupCanvas(canvas);
      if (!setup) return;

      const { ctx, width, height } = setup;
      const colors = getThemeColors();
      const palette = [colors.primary, colors.info, colors.warning, colors.success, colors.danger];
      const total = segments.reduce((sum, s) => sum + s.value, 0) || 1;
      const numLocale = unitPrefix === '₹' ? 'en-IN' : 'en-US';

      ctx.clearRect(0, 0, width, height);

      const legendWidth = width > 380 ? 165 : 120;
      const cx = (width - legendWidth) / 2 + 10;
      const cy = height / 2;
      const outerR = Math.min(cx - 16, cy - 16, 102);
      const innerR = outerR * 0.6;

      let startAngle = -Math.PI / 2;
      const hitRegions = [];

      segments.forEach((seg, idx) => {
        const sliceAngle = (seg.value / total) * Math.PI * 2;
        const endAngle = startAngle + sliceAngle;
        const color = palette[idx % palette.length];

        ctx.beginPath();
        ctx.arc(cx, cy, outerR, startAngle, endAngle);
        ctx.arc(cx, cy, innerR, endAngle, startAngle, true);
        ctx.closePath();
        ctx.fillStyle = color;
        ctx.fill();

        const sA = startAngle;
        const eA = endAngle;
        const pct = Math.round((seg.value / total) * 100);
        hitRegions.push({
          label: `<strong>${seg.label}</strong><br>${unitPrefix}${seg.value.toLocaleString(numLocale)} (${pct}%)`,
          hit: (mx, my) => {
            const dx = mx - cx;
            const dy = my - cy;
            const dist = Math.hypot(dx, dy);
            if (dist < innerR || dist > outerR) return false;
            let angle = Math.atan2(dy, dx);
            if (angle < -Math.PI / 2) angle += Math.PI * 2;
            return angle >= sA && angle <= eA;
          }
        });

        startAngle = endAngle;
      });

      // Center total text
      ctx.fillStyle = colors.text;
      ctx.font = '700 16px Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${unitPrefix}${total.toLocaleString(numLocale)}`, cx, cy - 6);

      ctx.fillStyle = colors.muted;
      ctx.font = '500 11px Inter, sans-serif';
      ctx.fillText('Total Spend', cx, cy + 12);

      // Legend on right
      const legendX = width - legendWidth + 8;
      let legendY = Math.max(28, cy - (segments.length * 26) / 2);

      segments.forEach((seg, idx) => {
        const color = palette[idx % palette.length];
        ctx.fillStyle = color;
        drawRoundedRect(ctx, legendX, legendY, 10, 10, 3);
        ctx.fill();

        ctx.fillStyle = colors.text;
        ctx.font = '600 12px Inter, sans-serif';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        const lbl = seg.label.length > 16 ? seg.label.slice(0, 15) + '…' : seg.label;
        ctx.fillText(lbl, legendX + 18, legendY - 2);

        ctx.fillStyle = colors.muted;
        ctx.font = '500 11px Inter, sans-serif';
        ctx.fillText(`${unitPrefix}${seg.value.toLocaleString(numLocale)}`, legendX + 18, legendY + 13);

        legendY += 36;
      });

      attachHover(canvas, hitRegions);
    }
  };

  global.FleetCharts = Charts;
})(window);
