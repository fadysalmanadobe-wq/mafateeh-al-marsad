// المنطق الرئيسي للعبة: إدارة الشاشات، الحفظ، التحدي بين لين ولارا، والألغاز
(function () {
  const STORAGE_KEY = 'mafateeh_marsad_save_v1';

  const state = {
    mode: 'story', // 'story' | 'challenge'
    solved: {},    // { '1-1': { time, moves } }
    clues: {},     // { '1-1': { title, text } }
    challengeWins: { lin: 0, lara: 0 },
    activeWingIdx: 0,
    activeStageIdx: 0,
    timerSec: 0,
    moves: 0,
    hintsUsed: 0,
    hintIndex: 0,
    timerId: null,
    renderer: null,
    // Challenge turn tracking
    challengePlayer: 'lin', // 'lin' -> 'lara'
    linResult: null
  };

  function loadSave() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const d = JSON.parse(raw);
        state.solved = d.solved || {};
        state.clues = d.clues || {};
        state.challengeWins = d.challengeWins || { lin: 0, lara: 0 };
      }
    } catch {}
  }

  function saveProgress() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        solved: state.solved,
        clues: state.clues,
        challengeWins: state.challengeWins
      }));
    } catch {}
  }

  function $(id) { return document.getElementById(id); }

  function showScreen(id) {
    document.querySelectorAll('.screen').forEach((s) => s.classList.remove('active'));
    $(id).classList.add('active');
  }

  function openModal(id) { $(id).classList.remove('hidden'); }
  function closeModal(id) { $(id).classList.add('hidden'); }

  function formatTime(sec) {
    const m = String(Math.floor(sec / 60)).padStart(2, '0');
    const s = String(sec % 60).padStart(2, '0');
    return `${m}:${s}`;
  }

  function updateHomeStats() {
    const solvedCount = Object.keys(state.solved).length;
    const cluesCount = Object.keys(state.clues).length;
    $('home-progress').textContent = `${solvedCount} / 25`;
    $('home-clues').textContent = `${cluesCount} / 25`;
    $('btn-sound-toggle').textContent = window.GameAudio.isEnabled() ? '🔊 الصوت: يعمل' : '🔇 الصوت: صامت';
  }

  function isStageUnlocked(wIdx, sIdx) {
    if (state.mode === 'challenge') return true; // كل المراحل متاحة للتحدي
    if (wIdx === 0 && sIdx === 0) return true;
    if (sIdx > 0) {
      const prev = window.GAME_WINGS[wIdx].stages[sIdx - 1];
      return Boolean(state.solved[prev.id]);
    }
    const prevWing = window.GAME_WINGS[wIdx - 1];
    const lastStage = prevWing.stages[prevWing.stages.length - 1];
    return Boolean(state.solved[lastStage.id]);
  }

  function renderMap() {
    const container = $('wings-container');
    container.innerHTML = '';

    if (state.mode === 'challenge') {
      $('map-title').textContent = 'اختر مرحلة للتحدي';
      $('challenge-banner').classList.remove('hidden');
      $('challenge-score-summary').textContent = `لين ${state.challengeWins.lin} 🏆 — لارا ${state.challengeWins.lara} 🏆`;
    } else {
      $('map-title').textContent = 'خريطة المرصد';
      $('challenge-banner').classList.add('hidden');
    }

    window.GAME_WINGS.forEach((wing, wIdx) => {
      const card = document.createElement('div');
      const firstUnlocked = isStageUnlocked(wIdx, 0);
      card.className = `wing-card ${firstUnlocked ? 'unlocked' : ''}`;

      const header = document.createElement('div');
      header.className = 'wing-header';
      header.innerHTML = `
        <div>
          <div class="wing-title">${wing.title}</div>
          <div class="wing-sub">${wing.subtitle}</div>
        </div>
      `;
      card.appendChild(header);

      const grid = document.createElement('div');
      grid.className = 'stages-grid';

      wing.stages.forEach((st, sIdx) => {
        const unlocked = isStageUnlocked(wIdx, sIdx);
        const isSolved = Boolean(state.solved[st.id]);
        const btn = document.createElement('button');
        btn.className = `stage-btn ${isSolved ? 'solved' : ''} ${st.mode === 'deduction' ? 'deduction' : ''} ${!unlocked ? 'locked' : ''}`;
        const icon = st.mode === 'optics' ? '💡' : st.mode === 'cipher' ? '🔢' : '🕵️';
        btn.innerHTML = `<span>${unlocked ? (isSolved ? '✓' : icon) : '🔒'}</span><span>${sIdx + 1}</span>`;
        if (unlocked) {
          btn.addEventListener('click', () => {
            window.GameAudio.click();
            if (state.mode === 'challenge') {
              state.challengePlayer = 'lin';
              state.linResult = null;
            }
            startStage(wIdx, sIdx);
          });
        }
        grid.appendChild(btn);
      });

      card.appendChild(grid);
      container.appendChild(card);
    });
  }

  function stopStage() {
    if (state.timerId) {
      clearInterval(state.timerId);
      state.timerId = null;
    }
    if (state.renderer) {
      state.renderer.destroy();
      state.renderer = null;
    }
  }

  function startStage(wIdx, sIdx) {
    stopStage();
    state.activeWingIdx = wIdx;
    state.activeStageIdx = sIdx;
    state.timerSec = 0;
    state.moves = 0;
    state.hintsUsed = 0;
    state.hintIndex = 0;

    const wing = window.GAME_WINGS[wIdx];
    const stage = wing.stages[sIdx];

    $('hud-wing-name').textContent = wing.title;
    $('hud-stage-name').textContent = `${sIdx + 1}. ${stage.name}`;
    $('hud-timer').textContent = '00:00';
    $('hud-moves').textContent = '0';
    $('clues-badge').textContent = Object.keys(state.clues).length;

    if (state.mode === 'challenge') {
      $('hud-player-badge').classList.remove('hidden');
      $('hud-player-badge').textContent = state.challengePlayer === 'lin' ? 'دور: لين 🌟' : 'دور: لارا 🌟';
    } else {
      $('hud-player-badge').classList.add('hidden');
    }

    showScreen('screen-game');

    state.timerId = setInterval(() => {
      state.timerSec++;
      $('hud-timer').textContent = formatTime(state.timerSec);
    }, 1000);

    $('canvas-wrap').classList.add('hidden');
    $('cipher-wrap').classList.add('hidden');
    $('deduction-wrap').classList.add('hidden');

    if (stage.mode === 'optics') {
      $('canvas-wrap').classList.remove('hidden');
      $('stage-instruction').textContent = stage.instruction;
      state.renderer = window.OpticsEngine.createRenderer(
        $('puzzle-canvas'),
        stage,
        () => {
          state.moves++;
          $('hud-moves').textContent = state.moves;
        },
        () => handleStageSolved(stage)
      );
    } else if (stage.mode === 'cipher') {
      renderCipherStage(stage);
    } else if (stage.mode === 'deduction') {
      renderDeductionStage(stage);
    }
  }

  function renderCipherStage(stage) {
    const wrap = $('cipher-wrap');
    wrap.classList.remove('hidden');
    const digits = new Array(stage.codeLength).fill(0);

    wrap.innerHTML = `
      <div class="cipher-story">${stage.story}</div>
      <div class="cipher-dials" id="cipher-dials"></div>
      <div id="cipher-err" class="error-msg"></div>
      <button id="btn-check-cipher" class="btn-primary full-btn">🔓 فتح القفل</button>
    `;

    const dialsBox = $('cipher-dials');
    digits.forEach((_, idx) => {
      const col = document.createElement('div');
      col.className = 'dial-col';
      col.innerHTML = `
        <button class="dial-btn" data-dir="1" data-idx="${idx}">▲</button>
        <div class="dial-val" id="dial-val-${idx}">0</div>
        <button class="dial-btn" data-dir="-1" data-idx="${idx}">▼</button>
      `;
      dialsBox.appendChild(col);
    });

    dialsBox.querySelectorAll('.dial-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const i = Number(btn.dataset.idx);
        const dir = Number(btn.dataset.dir);
        digits[i] = (digits[i] + dir + 10) % 10;
        $(`dial-val-${i}`).textContent = digits[i];
        state.moves++;
        $('hud-moves').textContent = state.moves;
        window.GameAudio.click();
      });
    });

    $('btn-check-cipher').addEventListener('click', () => {
      const code = digits.join('');
      if (code === stage.answer) {
        handleStageSolved(stage);
      } else {
        window.GameAudio.error();
        $('cipher-err').textContent = 'الرمز غير صحيح، راجع التلميح المنطقي!';
      }
    });
  }

  function renderDeductionStage(stage) {
    const wrap = $('deduction-wrap');
    wrap.classList.remove('hidden');
    const selections = new Array(stage.questions.length).fill(-1);

    wrap.innerHTML = `
      <div class="deduction-story">${stage.story}</div>
      <div id="deduction-questions"></div>
      <div id="deduction-err" class="error-msg"></div>
      <button id="btn-check-deduction" class="btn-primary full-btn">🕵️ تأكيد الاستنتاج</button>
    `;

    const qBox = $('deduction-questions');
    stage.questions.forEach((q, qIdx) => {
      const row = document.createElement('div');
      row.className = 'deduction-row';
      row.innerHTML = `<div class="deduction-label">${qIdx + 1}. ${q.label}</div>`;
      const opts = document.createElement('div');
      opts.className = 'deduction-options';

      q.options.forEach((optText, oIdx) => {
        const b = document.createElement('button');
        b.className = 'opt-btn';
        b.textContent = optText;
        b.addEventListener('click', () => {
          opts.querySelectorAll('.opt-btn').forEach((x) => x.classList.remove('selected'));
          b.classList.add('selected');
          selections[qIdx] = oIdx;
          state.moves++;
          $('hud-moves').textContent = state.moves;
          window.GameAudio.click();
        });
        opts.appendChild(b);
      });

      row.appendChild(opts);
      qBox.appendChild(row);
    });

    $('btn-check-deduction').addEventListener('click', () => {
      if (selections.includes(-1)) {
        window.GameAudio.error();
        $('deduction-err').textContent = 'اختر إجابة لكل سؤال قبل التأكيد.';
        return;
      }
      const allRight = stage.questions.every((q, i) => selections[i] === q.correct);
      if (allRight) {
        handleStageSolved(stage);
      } else {
        window.GameAudio.error();
        $('deduction-err').textContent = 'أحد الاستنتاجات غير دقيق! راجع دفتر القرائن في الأسفل.';
      }
    });
  }

  function calcScore(sec, moves, hints) {
    return Math.max(100, 1000 - sec * 3 - moves * 12 - hints * 120);
  }

  function handleStageSolved(stage) {
    stopStage();
    window.GameAudio.win();

    state.solved[stage.id] = { time: state.timerSec, moves: state.moves };
    if (stage.clue) {
      state.clues[stage.id] = stage.clue;
    }
    saveProgress();
    updateHomeStats();

    $('win-clue-unlocked').textContent = stage.clue ? `📓 قرينة جديدة: ${stage.clue.title} — ${stage.clue.text}` : '';
    $('win-stats').textContent = `⏱️ الوقت: ${formatTime(state.timerSec)}  •  🔄 الحركات: ${state.moves}`;

    const chBox = $('win-challenge-box');
    const nextBtn = $('btn-win-next');

    if (state.mode === 'challenge') {
      chBox.classList.remove('hidden');
      const score = calcScore(state.timerSec, state.moves, state.hintsUsed);
      if (state.challengePlayer === 'lin') {
        state.linResult = { score, time: state.timerSec, moves: state.moves };
        $('win-title').textContent = 'انتهى دور لين!';
        chBox.innerHTML = `نقاط لين: <strong>${score}</strong><br/>الآن أعطي الهاتف لـ <strong>لارا</strong> لتلعب نفس المرحلة!`;
        nextBtn.textContent = 'ابدأ دور لارا ⚔️';
      } else {
        const laraScore = score;
        const linScore = state.linResult ? state.linResult.score : 0;
        let msg = '';
        if (laraScore > linScore) {
          state.challengeWins.lara++;
          msg = `🏆 الفائزة في هذه الجولة: <strong>لارا</strong> (${laraScore} مقابل ${linScore})`;
        } else if (linScore > laraScore) {
          state.challengeWins.lin++;
          msg = `🏆 الفائزة في هذه الجولة: <strong>لين</strong> (${linScore} مقابل ${laraScore})`;
        } else {
          msg = `🤝 تعادل رائع! (${linScore} نقطة لكل منكما)`;
        }
        saveProgress();
        $('win-title').textContent = 'نتيجة التحدي';
        chBox.innerHTML = `${msg}<br/>الرصيد الإجمالي: لين ${state.challengeWins.lin} — لارا ${state.challengeWins.lara}`;
        nextBtn.textContent = 'تحدي مرحلة أخرى ←';
      }
    } else {
      chBox.classList.add('hidden');
      $('win-title').textContent = 'أحسنتِ! تم فتح القفل';
      const hasNext = Boolean(getNextStageCoords());
      nextBtn.textContent = hasNext ? 'المرحلة التالية ←' : '🎉 أتممتِ اللعبة بالكامل!';
    }

    openModal('modal-win');
  }

  function getNextStageCoords() {
    const wing = window.GAME_WINGS[state.activeWingIdx];
    if (state.activeStageIdx + 1 < wing.stages.length) {
      return { wIdx: state.activeWingIdx, sIdx: state.activeStageIdx + 1 };
    }
    if (state.activeWingIdx + 1 < window.GAME_WINGS.length) {
      return { wIdx: state.activeWingIdx + 1, sIdx: 0 };
    }
    return null;
  }

  function showHintModal() {
    const stage = window.GAME_WINGS[state.activeWingIdx].stages[state.activeStageIdx];
    const hints = stage.hints || ['ركّز على ربط مصدر الضوء بالأقفال خطوة بخطوة.'];
    if (state.hintIndex === 0) state.hintsUsed++;
    const text = hints[Math.min(state.hintIndex, hints.length - 1)];
    $('hint-text').textContent = text;
    $('btn-next-hint').style.display = state.hintIndex + 1 < hints.length ? 'flex' : 'none';
    openModal('modal-hint');
  }

  function renderNotebook() {
    const list = $('notebook-list');
    const entries = Object.values(state.clues);
    if (entries.length === 0) {
      list.innerHTML = '<p style="color:#94a3b8;text-align:center;">لم تكتشفي قرائن بعد. حُلّي المراحل لجمع القرائن!</p>';
    } else {
      list.innerHTML = entries.map((c) => `
        <div class="clue-item">
          <div class="clue-item-title">🔎 ${c.title}</div>
          <div>${c.text}</div>
        </div>
      `).join('');
    }
    openModal('modal-notebook');
  }

  function bindEvents() {
    $('btn-play-story').addEventListener('click', () => {
      window.GameAudio.click();
      state.mode = 'story';
      renderMap();
      showScreen('screen-map');
    });

    $('btn-play-challenge').addEventListener('click', () => {
      window.GameAudio.click();
      state.mode = 'challenge';
      renderMap();
      showScreen('screen-map');
    });

    $('btn-how-to-play').addEventListener('click', () => { window.GameAudio.click(); openModal('modal-help'); });
    $('btn-map-help').addEventListener('click', () => { window.GameAudio.click(); openModal('modal-help'); });
    $('btn-game-help').addEventListener('click', () => { window.GameAudio.click(); openModal('modal-help'); });

    $('btn-sound-toggle').addEventListener('click', () => {
      window.GameAudio.toggle();
      updateHomeStats();
      window.GameAudio.click();
    });

    $('btn-map-back').addEventListener('click', () => {
      window.GameAudio.click();
      updateHomeStats();
      showScreen('screen-home');
    });

    $('btn-game-back').addEventListener('click', () => {
      window.GameAudio.click();
      stopStage();
      renderMap();
      showScreen('screen-map');
    });

    $('btn-reset-stage').addEventListener('click', () => {
      window.GameAudio.click();
      if (state.renderer) {
        state.renderer.reset();
        state.moves = 0;
        $('hud-moves').textContent = '0';
      } else {
        startStage(state.activeWingIdx, state.activeStageIdx);
      }
    });

    $('btn-hint').addEventListener('click', () => {
      window.GameAudio.click();
      showHintModal();
    });

    $('btn-next-hint').addEventListener('click', () => {
      state.hintIndex++;
      state.hintsUsed++;
      window.GameAudio.click();
      showHintModal();
    });

    $('btn-notebook').addEventListener('click', () => {
      window.GameAudio.click();
      renderNotebook();
    });

    $('btn-win-next').addEventListener('click', () => {
      window.GameAudio.click();
      closeModal('modal-win');
      if (state.mode === 'challenge') {
        if (state.challengePlayer === 'lin') {
          state.challengePlayer = 'lara';
          startStage(state.activeWingIdx, state.activeStageIdx);
        } else {
          renderMap();
          showScreen('screen-map');
        }
      } else {
        const nxt = getNextStageCoords();
        if (nxt) startStage(nxt.wIdx, nxt.sIdx);
        else { renderMap(); showScreen('screen-map'); }
      }
    });

    $('btn-win-map').addEventListener('click', () => {
      window.GameAudio.click();
      closeModal('modal-win');
      renderMap();
      showScreen('screen-map');
    });

    document.querySelectorAll('[data-close]').forEach((el) => {
      el.addEventListener('click', () => {
        window.GameAudio.click();
        closeModal(el.dataset.close);
      });
    });
  }

  // تسجيل Service Worker للتشغيل بدون إنترنت على أندرويد
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    });
  }

  loadSave();
  updateHomeStats();
  bindEvents();
})();
