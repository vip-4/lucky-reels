/* ============================================================
   Lucky Reels — 老虎機娛樂演示引擎
   單純前端展示：虛擬幣、無真實金錢交易、無伺服器依賴。
   狀態機：IDLE → SPINNING → STOPPING → EVALUATING → IDLE
   ============================================================ */
(() => {
  'use strict';

  /* ─── 常數與設定 ──────────────────────────────────────── */
  const START_BALANCE = 1000;
  const CANVAS_W = 600;
  const CANVAS_H = 380;
  const REEL_COUNT = 3;
  const REEL_GAP = 20;
  const REEL_PAD = 30;
  const REEL_W = (CANVAS_W - REEL_PAD * 2 - REEL_GAP * (REEL_COUNT - 1)) / REEL_COUNT;
  const REEL_H = 230;
  const REEL_Y = 58;

  // 符號表：weight 控制出現機率，payout 為中三連時的倍數。
  const SYMBOLS = [
    { id: 'seven',   glyph: '7',  emoji: false, color: '#ff4d6d', weight: 1, payout: 50 },
    { id: 'diamond', glyph: '💎', emoji: true,  color: '#67e8f9', weight: 2, payout: 20 },
    { id: 'bell',    glyph: '🔔', emoji: true,  color: '#f5c451', weight: 3, payout: 10 },
    { id: 'cherry',  glyph: '🍒', emoji: true,  color: '#f87171', weight: 4, payout: 5  },
    { id: 'lemon',   glyph: '🍋', emoji: true,  color: '#fde047', weight: 5, payout: 0  },
    { id: 'bar',     glyph: 'BAR',emoji: false, color: '#a78bfa', weight: 6, payout: 0  },
  ];
  const TOTAL_WEIGHT = SYMBOLS.reduce((sum, s) => sum + s.weight, 0);

  // 轉軸停止時間（毫秒），依序停止製造節奏感。
  const STOP_TIMES = [700, 1100, 1500];
  const REDUCED_STOP_TIMES = [180, 300, 420];

  /* ─── DOM 參照 ────────────────────────────────────────── */
  const canvas = document.getElementById('slotCanvas');
  const ctx = canvas.getContext('2d', { alpha: false });
  const balanceEl = document.getElementById('balance');
  const betEl = document.getElementById('betDisplay');
  const lastWinEl = document.getElementById('lastWin');
  const statusEl = document.getElementById('gameStatus');
  const spinBtn = document.getElementById('spinBtn');
  const resetBtn = document.getElementById('resetBtn');
  const betBtns = Array.from(document.querySelectorAll('.bet-btn'));

  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ─── 遊戲狀態 ────────────────────────────────────────── */
  let state = 'IDLE';
  let balance = START_BALANCE;
  let bet = 10;
  let spinStart = 0;
  let finalReels = [0, 0, 0];      // 存放最終結果的符號索引
  let displayReels = [0, 0, 0];    // 目前畫面顯示的符號索引
  let locked = [true, true, true]; // 各轉軸是否已停止
  let lastTick = [0, 0, 0];        // 各轉軸上次換幀時間
  let shakeUntil = 0;
  let needsRedraw = true;
  let lastFrame = performance.now();
  let audioCtx = null;

  /* ─── 粒子系統（物件池）───────────────────────────────── */
  const particles = [];
  const particlePool = [];
  function acquireParticle() {
    return particlePool.pop() || { x: 0, y: 0, vx: 0, vy: 0, life: 0, size: 0, hue: 0 };
  }
  function releaseParticle(p) {
    if (particlePool.length < 120) particlePool.push(p);
  }
  function spawnCoins(count) {
    if (prefersReducedMotion) return;
    for (let i = 0; i < count; i++) {
      const p = acquireParticle();
      p.x = CANVAS_W / 2 + (Math.random() - 0.5) * 180;
      p.y = REEL_Y + REEL_H / 2;
      p.vx = (Math.random() - 0.5) * 9;
      p.vy = -Math.random() * 9 - 3;
      p.life = 1;
      p.size = 4 + Math.random() * 5;
      p.hue = 38 + Math.random() * 16;
      particles.push(p);
    }
  }
  function updateParticles(dt) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.vy += 0.32;               // 重力
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= 0.014 * dt;
      if (p.life <= 0 || p.y > CANVAS_H + 20) {
        particles.splice(i, 1);
        releaseParticle(p);
      } else {
        needsRedraw = true;
      }
    }
  }

  /* ─── 音效（Web Audio API，首次互動解鎖）──────────────── */
  function ensureAudio() {
    if (audioCtx) {
      if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
      return;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) audioCtx = new AC();
    } catch (_) {
      audioCtx = null; // 不支援音效時靜默降級
    }
  }
  function playTone(freq, duration, type = 'sine', volume = 0.06) {
    if (!audioCtx || audioCtx.state !== 'running') return;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(volume, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + duration);
    osc.connect(gain).connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + duration);
  }
  function playSpinTick() { playTone(320, 0.04, 'square', 0.025); }
  function playWin(amount) {
    const base = amount >= bet * 10 ? 660 : 520;
    playTone(base, 0.12, 'triangle', 0.07);
    setTimeout(() => playTone(base * 1.25, 0.14, 'triangle', 0.06), 110);
    setTimeout(() => playTone(base * 1.5, 0.2, 'triangle', 0.05), 220);
  }
  function playLose() { playTone(180, 0.16, 'sine', 0.04); }

  /* ─── 隨機數與結算 ────────────────────────────────────── */
  function pickSymbolIndex() {
    let r = Math.random() * TOTAL_WEIGHT;
    for (let i = 0; i < SYMBOLS.length; i++) {
      r -= SYMBOLS[i].weight;
      if (r <= 0) return i;
    }
    return SYMBOLS.length - 1;
  }
  function evaluate(indices) {
    const [a, b, c] = indices;
    if (a === b && b === c) {
      return SYMBOLS[a].payout * bet;
    }
    // 櫻桃任意兩枚即為 2 倍
    const cherries = [a, b, c].filter(i => SYMBOLS[i].id === 'cherry').length;
    if (cherries >= 2) return 2 * bet;
    return 0;
  }

  /* ─── 繪圖 ────────────────────────────────────────────── */
  function roundRect(x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }
  function drawReel(index, now) {
    const x = REEL_PAD + index * (REEL_W + REEL_GAP);
    const sym = SYMBOLS[displayReels[index]];

    // 轉軸底色
    roundRect(x, REEL_Y, REEL_W, REEL_H, 18);
    ctx.fillStyle = '#0e1430';
    ctx.fill();
    ctx.strokeStyle = locked[index] ? 'rgba(245,196,81,.45)' : 'rgba(245,196,81,.18)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // 旋轉中顯示動態條紋
    if (!locked[index]) {
      ctx.save();
      roundRect(x, REEL_Y, REEL_W, REEL_H, 18);
      ctx.clip();
      ctx.fillStyle = 'rgba(245,196,81,.04)';
      for (let y = REEL_Y + ((now / 6) % 24); y < REEL_Y + REEL_H; y += 24) {
        ctx.fillRect(x, y, REEL_W, 2);
      }
      ctx.restore();
    }

    // 符號
    const cx = x + REEL_W / 2;
    const cy = REEL_Y + REEL_H / 2;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (sym.emoji) {
      ctx.font = '78px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
      ctx.fillText(sym.glyph, cx, cy + 4);
    } else {
      ctx.font = '900 62px system-ui,sans-serif';
      ctx.shadowColor = sym.color;
      ctx.shadowBlur = 24;
      ctx.fillStyle = sym.color;
      ctx.fillText(sym.glyph, cx, cy);
      ctx.shadowBlur = 0;
    }
    ctx.restore();

    // 上下遮罩，製造轉軸窗口感
    const grad = ctx.createLinearGradient(0, REEL_Y, 0, REEL_Y + 34);
    grad.addColorStop(0, 'rgba(10,15,34,.95)');
    grad.addColorStop(1, 'rgba(10,15,34,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(x, REEL_Y, REEL_W, 34);
    const grad2 = ctx.createLinearGradient(0, REEL_Y + REEL_H - 34, 0, REEL_Y + REEL_H);
    grad2.addColorStop(0, 'rgba(10,15,34,0)');
    grad2.addColorStop(1, 'rgba(10,15,34,.95)');
    ctx.fillStyle = grad2;
    ctx.fillRect(x, REEL_Y + REEL_H - 34, REEL_W, 34);
  }
  function drawParticles() {
    for (const p of particles) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.fillStyle = `hsl(${p.hue} 90% 60%)`;
      ctx.shadowColor = `hsl(${p.hue} 90% 60%)`;
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
  function draw(now) {
    if (!needsRedraw) return;
    needsRedraw = false;

    ctx.save();
    // 螢幕震動（Big Win 效果）
    if (now < shakeUntil) {
      const mag = 7 * ((shakeUntil - now) / 420);
      ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
    }

    ctx.fillStyle = '#0a0f22';
    ctx.fillRect(-12, -12, CANVAS_W + 24, CANVAS_H + 24);

    // 標題列
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '700 13px system-ui,sans-serif';
    ctx.fillStyle = 'rgba(245,196,81,.75)';
    ctx.fillText('✦  L U C K Y   R E E L S  ✦', CANVAS_W / 2, 28);

    for (let i = 0; i < REEL_COUNT; i++) drawReel(i, now);
    drawParticles();

    // 底部提示線
    ctx.fillStyle = 'rgba(255,255,255,.08)';
    ctx.fillRect(REEL_PAD, REEL_Y + REEL_H + 18, CANVAS_W - REEL_PAD * 2, 1);
    ctx.font = '12px system-ui,sans-serif';
    ctx.fillStyle = 'rgba(167,176,208,.8)';
    ctx.fillText('娛樂演示 · 虛擬幣 · 無真實金錢交易', CANVAS_W / 2, REEL_Y + REEL_H + 38);

    ctx.restore();
  }

  /* ─── 狀態更新 ────────────────────────────────────────── */
  function update(now) {
    if (state === 'SPINNING' || state === 'STOPPING') {
      const times = prefersReducedMotion ? REDUCED_STOP_TIMES : STOP_TIMES;
      let allLocked = true;
      for (let i = 0; i < REEL_COUNT; i++) {
        if (!locked[i]) {
          if (now >= spinStart + times[i]) {
            locked[i] = true;
            displayReels[i] = finalReels[i];
            playTone(480 + i * 60, 0.08, 'sine', 0.05);
          } else {
            allLocked = false;
            if (now - lastTick[i] > 55) {
              displayReels[i] = Math.floor(Math.random() * SYMBOLS.length);
              lastTick[i] = now;
              playSpinTick();
            }
          }
        }
      }
      if (allLocked) {
        state = 'EVALUATING';
        evaluateAndFinish();
      }
      needsRedraw = true;
    }
    if (particles.length) updateParticles(1);
  }

  function evaluateAndFinish() {
    const win = evaluate(finalReels);
    if (win > 0) {
      balance += win;
      lastWinEl.textContent = '+' + win.toLocaleString('zh-Hant');
      setStatus(`恭喜中獎！獲得 ${win} 虛擬幣。`, 'win');
      shakeUntil = performance.now() + 420;
      spawnCoins(win >= bet * 10 ? 48 : 22);
      playWin(win);
    } else {
      lastWinEl.textContent = '0';
      setStatus('沒有中獎，再試一次吧！', 'lose');
      playLose();
    }
    updateBalance();
    state = 'IDLE';
    spinBtn.disabled = false;
    needsRedraw = true;
  }

  function setStatus(text, kind = '') {
    statusEl.textContent = text;
    statusEl.classList.remove('is-win', 'is-lose');
    if (kind) statusEl.classList.add('is-' + kind);
  }
  function updateBalance() {
    balanceEl.textContent = balance.toLocaleString('zh-Hant');
  }
  function updateBet() {
    betEl.textContent = bet.toLocaleString('zh-Hant');
  }

  /* ─── 事件處理 ────────────────────────────────────────── */
  function startSpin() {
    ensureAudio();
    if (state !== 'IDLE') return;
    if (balance < bet) {
      setStatus('籌碼不足，請按「重設」補充虛擬幣。', 'lose');
      return;
    }
    balance -= bet;
    updateBalance();
    lastWinEl.textContent = '—';
    setStatus('轉軸旋轉中…');
    spinBtn.disabled = true;

    finalReels = [pickSymbolIndex(), pickSymbolIndex(), pickSymbolIndex()];
    locked = [false, false, false];
    state = 'SPINNING';
    spinStart = performance.now();
    lastTick = [0, 0, 0];
    needsRedraw = true;
  }

  spinBtn.addEventListener('click', startSpin);
  resetBtn.addEventListener('click', () => {
    ensureAudio();
    balance = START_BALANCE;
    updateBalance();
    lastWinEl.textContent = '—';
    setStatus('籌碼已重設為 1,000。');
    needsRedraw = true;
  });
  betBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      ensureAudio();
      if (state !== 'IDLE') return;
      bet = Number(btn.dataset.bet) || 10;
      betBtns.forEach(b => {
        const active = b === btn;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-pressed', String(active));
      });
      updateBet();
    });
  });

  // 頁面.hidden 時暫停重繪，節省行動裝置電量。
  document.addEventListener('visibilitychange', () => {
    lastFrame = performance.now();
    needsRedraw = true;
  });

  /* ─── 主迴圈 ──────────────────────────────────────────── */
  function loop(now) {
    if (!document.hidden) {
      update(now);
      draw(now);
    }
    requestAnimationFrame(loop);
  }

  /* ─── 初始化 ──────────────────────────────────────────── */
  updateBalance();
  updateBet();
  requestAnimationFrame(loop);
})();
