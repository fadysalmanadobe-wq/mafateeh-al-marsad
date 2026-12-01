// نظام المؤثرات الصوتية المدمج (Web Audio API بدون ملفات خارجية)
window.GameAudio = (function () {
  let ctx = null;
  let enabled = localStorage.getItem('marsad_sound') !== 'off';

  function getCtx() {
    if (!enabled) return null;
    if (!ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) ctx = new AudioCtx();
    }
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function tone(freq, duration, type = 'sine', vol = 0.08, delay = 0) {
    const c = getCtx();
    if (!c) return;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, c.currentTime + delay);
    gain.gain.setValueAtTime(0.001, c.currentTime + delay);
    gain.gain.exponentialRampToValueAtTime(vol, c.currentTime + delay + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, c.currentTime + delay + duration);
    osc.connect(gain);
    gain.connect(c.destination);
    osc.start(c.currentTime + delay);
    osc.stop(c.currentTime + delay + duration + 0.02);
  }

  return {
    isEnabled: () => enabled,
    toggle: () => {
      enabled = !enabled;
      localStorage.setItem('marsad_sound', enabled ? 'on' : 'off');
      return enabled;
    },
    click: () => tone(520, 0.07, 'triangle', 0.06),
    rotate: () => tone(660, 0.09, 'sine', 0.07),
    error: () => {
      tone(220, 0.12, 'sawtooth', 0.05, 0);
      tone(180, 0.16, 'sawtooth', 0.05, 0.1);
    },
    win: () => {
      tone(523.25, 0.14, 'sine', 0.08, 0);
      tone(659.25, 0.14, 'sine', 0.08, 0.1);
      tone(783.99, 0.18, 'sine', 0.09, 0.2);
      tone(1046.5, 0.32, 'triangle', 0.09, 0.32);
    }
  };
})();
