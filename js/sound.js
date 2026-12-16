/* ==========================================================================
   FleetPulse Web Audio Sound Engine (Zero-dependency UI & Telemetry Sounds)
   ========================================================================== */

(function (global) {
  'use strict';

  const SOUND_KEY = 'fleetpulse_sound_enabled';
  let audioCtx = null;

  function isEnabled() {
    try {
      const val = localStorage.getItem(SOUND_KEY);
      return val === null ? true : val === 'true';
    } catch (e) {
      return true;
    }
  }

  function setEnabled(enabled) {
    try {
      localStorage.setItem(SOUND_KEY, enabled ? 'true' : 'false');
    } catch (e) {}
    return enabled;
  }

  function getContext() {
    const Ctx = global.AudioContext || global.webkitAudioContext;
    if (!Ctx) return null;
    if (!audioCtx) {
      audioCtx = new Ctx();
    }
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function playTone(freq, duration, { type = 'sine', volume = 0.06, delay = 0, slideTo = null } = {}) {
    const ctx = getContext();
    if (!ctx) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) {
      osc.frequency.exponentialRampToValueAtTime(slideTo, now + duration);
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  const Sound = {
    isEnabled,

    setEnabled(val) {
      const state = setEnabled(Boolean(val));
      if (state) this.play('success');
      return state;
    },

    toggle() {
      return this.setEnabled(!isEnabled());
    },

    play(kind = 'nav') {
      if (!isEnabled()) return;
      try {
        switch (kind) {
          case 'nav':
            playTone(540, 0.055, { type: 'sine', volume: 0.035, slideTo: 660 });
            break;

          case 'success':
            playTone(587.33, 0.11, { type: 'triangle', volume: 0.055, delay: 0 });
            playTone(880, 0.16, { type: 'triangle', volume: 0.055, delay: 0.075 });
            break;

          case 'warning':
            playTone(440, 0.11, { type: 'triangle', volume: 0.055, delay: 0 });
            playTone(392, 0.14, { type: 'triangle', volume: 0.05, delay: 0.1 });
            break;

          case 'danger':
            playTone(330, 0.12, { type: 'sawtooth', volume: 0.035, delay: 0, slideTo: 220 });
            break;

          case 'theme':
            playTone(480, 0.14, { type: 'sine', volume: 0.045, slideTo: 720 });
            break;

          case 'ping':
            playTone(1046.5, 0.12, { type: 'sine', volume: 0.04, slideTo: 880 });
            break;

          case 'notify':
            playTone(784, 0.09, { type: 'sine', volume: 0.045, delay: 0 });
            playTone(1046.5, 0.13, { type: 'sine', volume: 0.045, delay: 0.08 });
            break;

          case 'info':
          default:
            playTone(659.25, 0.09, { type: 'sine', volume: 0.04 });
            break;
        }
      } catch (e) {
        // Silently ignore browser audio restrictions
      }
    }
  };

  global.FleetSound = Sound;
})(window);
