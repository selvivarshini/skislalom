(() => {
  "use strict";

  const W = 1000, H = 620, PLAYER_Y = 484, CENTER = W / 2;
  const LEVELS = [
    { name: "Alpine Intro", title: "First Tracks", subtitle: "A welcoming warm-up with room to find your edge.", gates: 8, spacing: 238, width: 146, time: 52, baseSpeed: 164, maxSpeed: 302, obstacleCount: 7, fog: 0.02, ice: false, color: ["#b6dce7", "#edf8f7", "#a9cbd4"], icon: "❄", difficulty: "ROOKIE", layout: [0, -110, 82, -105, 94, -75, 110, -90] },
    { name: "Pine Needle", title: "Pine Needle", subtitle: "Tighter gates. Moving hazards. Keep your eyes up.", gates: 10, spacing: 218, width: 118, time: 38, baseSpeed: 183, maxSpeed: 326, obstacleCount: 12, fog: 0.08, ice: false, color: ["#9ecbd6", "#dceef0", "#8db7c1"], icon: "♧", difficulty: "ADVANCED", layout: [-90, 118, -130, 102, -65, 135, -120, 84, -110, 75] },
    { name: "Whiteout Ridge", title: "Whiteout Ridge", subtitle: "A steep, low-visibility line with snowballs on the roll.", gates: 12, spacing: 204, width: 99, time: 35, baseSpeed: 199, maxSpeed: 344, obstacleCount: 17, fog: 0.22, ice: false, color: ["#a9c8d3", "#e7f2f4", "#9abac7"], icon: "▲", difficulty: "EXPERT", layout: [100, -130, 140, -150, 100, -90, 145, -135, 120, -150, 110, -90] },
    { name: "Summit Cup", title: "Summit Cup", subtitle: "The championship course. Ice, speed, and no room for error.", gates: 14, spacing: 190, width: 82, time: 34, baseSpeed: 210, maxSpeed: 365, obstacleCount: 21, fog: 0.12, ice: true, color: ["#93bfce", "#e8f6f7", "#84aebb"], icon: "♛", difficulty: "CHAMPION", layout: [-120, 145, -155, 155, -130, 165, -145, 130, -165, 145, -125, 160, -140, 95] }
  ];

  const $ = id => document.getElementById(id);
  const canvas = $("game-canvas");
  const ctx = canvas.getContext("2d");
  const screens = [...document.querySelectorAll(".view")];
  const state = {
    screen: "start-screen", level: 0, score: 0, totalScore: 0, bestScore: Number(localStorage.getItem("whiteoutBest") || 0),
    unlocked: Math.max(0, Math.min(4, Number(localStorage.getItem("whiteoutUnlocked") || 0))),
    running: false, paused: false, lastFrame: 0, elapsed: 0, speed: 0, stamina: 100, balance: 100,
    skierX: 0, steer: 0, keys: new Set(), lives: 3, gates: [], hazards: [], particles: [], trails: [],
    passed: 0, combo: 0, timeLeft: 0, finishY: -10000, crashTimer: 0, invulnerable: 0,
    noticeTimer: 0, iceTimer: 0, icePatch: null, soundOn: true,
    audio: null, musicTimer: null, lastWarning: 0, snow: [], courseScroll: 0, finishTriggered: false, finalRush: false, loopToken: 0
  };
  $("best-score").textContent = state.bestScore.toLocaleString();

  function showScreen(id) {
    state.loopToken++;
    state.running = false;
    state.paused = false;
    $("pause-overlay").classList.add("hidden");
    $("pause-button").innerHTML = "Ⅱ <span>PAUSE</span>";
    state.screen = id;
    screens.forEach(s => s.classList.toggle("active", s.id === id));
    if (id === "levels-screen") renderLevels();
    if (id === "game-screen") {
      state.running = true;
      state.lastFrame = performance.now();
      const token = state.loopToken;
      requestAnimationFrame(now => loop(now, token));
    }
  }
  function updateBest(value) {
    if (value > state.bestScore) {
      state.bestScore = value;
      localStorage.setItem("whiteoutBest", String(value));
      $("best-score").textContent = value.toLocaleString();
    }
  }
  function renderLevels() {
    $("level-grid").innerHTML = LEVELS.map((level, i) => {
      const unlocked = i <= state.unlocked;
      const done = i < state.unlocked;
      return `<article class="level-card ${unlocked ? "current" : "locked"}"><span class="level-number">RUN 0${i + 1}</span><span class="level-icon">${unlocked ? level.icon : "⌑"}</span><h3>${level.title}</h3><p>${level.subtitle}</p><div class="level-meta"><span>${level.difficulty}</span><span>${level.gates} GATES</span></div><span class="level-cta">${done ? "✓ CLEARED" : unlocked ? "RACE →" : "LOCKED 🔒"}</span><button aria-label="${unlocked ? "Start " + level.title : "Locked " + level.title}" ${unlocked ? "" : "disabled"} data-level="${i}"></button></article>`;
    }).join("");
    $("level-grid").querySelectorAll("button[data-level]").forEach(button => button.addEventListener("click", () => startLevel(Number(button.dataset.level))));
  }
  function startLevel(index) {
    state.level = index;
    state.score = 0;
    state.elapsed = 0;
    state.timeLeft = LEVELS[index].time;
    state.speed = LEVELS[index].baseSpeed;
    state.stamina = 100;
    state.balance = 100;
    state.skierX = 0;
    state.lives = 3;
    state.passed = 0;
    state.combo = 0;
    state.crashTimer = 0;
    state.invulnerable = 0;
    state.noticeTimer = 0;
    state.courseScroll = 0;
    state.finishTriggered = false;
    state.finalRush = false;
    state.gates = [];
    state.hazards = [];
    state.trails = [];
    state.particles = [];
    state.iceTimer = 0;
    state.icePatch = null;
    state.lastWarning = 0;
    const config = LEVELS[index];
    for (let i = 0; i < config.gates; i++) {
      state.gates.push({ x: config.layout[i], y: -70 - i * config.spacing, width: config.width, resolved: false, perfect: false, index: i });
    }
    state.finishY = -70 - (config.gates - 1) * config.spacing - config.spacing * 0.86;
    populateHazards(config);
    state.snow = Array.from({ length: 115 }, () => ({ x: Math.random() * W, y: Math.random() * H, r: Math.random() * 2.2 + .5, v: Math.random() * 45 + 20 }));
    showScreen("game-screen");
    updateHUD();
    notice(config.name.toUpperCase() + "  ·  " + config.time + " SECONDS");
    initAudio();
  }
  function populateHazards(config) {
    const types = ["tree", "rock", ...(state.level > 0 ? ["moving", "snowball"] : [])];
    for (let i = 0; i < config.obstacleCount; i++) {
      const y = -300 - Math.random() * (config.gates * config.spacing + 1100);
      const type = types[Math.floor(Math.random() * types.length)];
      const gateIndex = Math.max(0, Math.min(config.gates - 1, Math.round((-y - 70) / config.spacing)));
      const gateX = config.layout[gateIndex] || 0;
      let x = (Math.random() * 2 - 1) * 155;
      if (Math.abs(x - gateX) < 120) x = gateX > 0 ? -140 : 140;
      state.hazards.push({ x, baseX: x, y, type, r: type === "tree" ? 22 : type === "snowball" ? 19 : 17, phase: Math.random() * Math.PI * 2, frequency: 1.1 + Math.random() * 1.3, amplitude: 45 + Math.random() * 45, passed: false });
    }
    for (let i = 0; i < config.gates - 1; i += state.level >= 1 ? 3 : 4) {
      const y = -200 - i * config.spacing - config.spacing * .45;
      const x = (i % 2 ? -1 : 1) * (130 + Math.random() * 30);
      state.hazards.push({ x, baseX: x, y, type: state.level >= 2 ? "snowball" : "moving", r: 19, phase: i, frequency: 1.7, amplitude: 55, passed: false });
    }
  }
  function initAudio() {
    if (!state.audio) {
      const Audio = window.AudioContext || window.webkitAudioContext;
      if (!Audio) return;
      state.audio = new Audio();
    }
    if (state.audio.state === "suspended") state.audio.resume();
    if (state.soundOn && !state.musicTimer) {
      const notes = [196, 246.94, 293.66, 246.94, 220, 293.66, 329.63, 293.66];
      let n = 0;
      state.musicTimer = window.setInterval(() => {
        if (!state.soundOn || !state.audio || state.audio.state !== "running") return;
        const osc = state.audio.createOscillator(), gain = state.audio.createGain();
        osc.type = "sine"; osc.frequency.value = notes[n++ % notes.length];
        gain.gain.setValueAtTime(.0001, state.audio.currentTime);
        gain.gain.exponentialRampToValueAtTime(.018, state.audio.currentTime + .12);
        gain.gain.exponentialRampToValueAtTime(.0001, state.audio.currentTime + 1.1);
        osc.connect(gain); gain.connect(state.audio.destination); osc.start(); osc.stop(state.audio.currentTime + 1.15);
      }, 1200);
    }
  }
  function sound(type) {
    if (!state.soundOn || !state.audio || state.audio.state !== "running") return;
    const osc = state.audio.createOscillator(), gain = state.audio.createGain();
    const now = state.audio.currentTime;
    osc.type = type === "crash" ? "sawtooth" : "triangle";
    osc.frequency.setValueAtTime(type === "gate" ? 600 : type === "crash" ? 115 : 310, now);
    osc.frequency.exponentialRampToValueAtTime(type === "gate" ? 1050 : type === "crash" ? 48 : 190, now + .18);
    gain.gain.setValueAtTime(type === "crash" ? .13 : .055, now);
    gain.gain.exponentialRampToValueAtTime(.0001, now + (type === "crash" ? .55 : .22));
    osc.connect(gain); gain.connect(state.audio.destination); osc.start(now); osc.stop(now + .6);
  }
  function notice(text) {
    const el = $("course-notice");
    el.textContent = text; el.classList.add("show"); state.noticeTimer = 1.3;
  }
  function addScore(points) {
    state.score = Math.max(0, state.score + points);
    updateBest(state.totalScore + state.score);
  }
  function updateHUD() {
    const config = LEVELS[state.level];
    $("hud-level-name").textContent = `0${state.level + 1}  /  ${config.name.toUpperCase()}`;
    $("hud-score").textContent = String(state.score).padStart(5, "0");
    const secs = Math.max(0, Math.ceil(state.timeLeft));
    $("hud-time").textContent = `00:${String(secs).padStart(2, "0")}`;
    $("hud-time").classList.toggle("urgent", secs <= 10);
    $("hud-gates").textContent = `${state.passed} / ${config.gates - state.passed}`;
    $("hud-total-score").textContent = String(state.totalScore + state.score).padStart(5, "0");
    $("hud-lives").textContent = `${"♥ ".repeat(state.lives).trim()}${"♡ ".repeat(3 - state.lives).trim()}`;
    $("hud-speed").textContent = String(Math.round(state.speed * .34));
    $("stamina-meter").style.width = `${Math.max(0, state.stamina)}%`;
    $("balance-meter").style.width = `${Math.max(0, state.balance)}%`;
    $("combo-label").textContent = state.combo >= 2 ? `PERFECT ×${state.combo}  ·  +${(state.combo - 1) * 50} COMBO` : "CLEAN RUN. STAY SHARP.";
  }
  function loop(now, token) {
    if (token !== state.loopToken || !state.running || state.paused) return;
    const dt = Math.min(.035, Math.max(0, (now - state.lastFrame) / 1000));
    state.lastFrame = now;
    update(dt);
    draw();
    updateHUD();
    if (state.running && !state.paused) requestAnimationFrame(next => loop(next, token));
  }
  function update(dt) {
    const cfg = LEVELS[state.level];
    state.elapsed += dt;
    state.timeLeft -= dt;
    state.courseScroll = (state.courseScroll + state.speed * dt) % 150;
    const left = state.keys.has("ArrowLeft") || state.keys.has("a") || state.keys.has("A");
    const right = state.keys.has("ArrowRight") || state.keys.has("d") || state.keys.has("D");
    const up = state.keys.has("ArrowUp") || state.keys.has("w") || state.keys.has("W");
    const down = state.keys.has("ArrowDown") || state.keys.has("s") || state.keys.has("S");
    const input = (right ? 1 : 0) - (left ? 1 : 0);
    const ice = cfg.ice && state.iceTimer > 0;
    state.iceTimer = Math.max(0, state.iceTimer - dt);
    if (up && state.stamina > 0 && !state.crashTimer) {
      state.speed += 76 * dt;
      state.stamina = Math.max(0, state.stamina - 18 * dt);
    } else state.stamina = Math.min(100, state.stamina + (down ? 8 : 10) * dt);
    if (down) state.speed -= 132 * dt;
    state.speed += (cfg.baseSpeed - state.speed) * dt * .22;
    if (state.level === 3 && state.finalRush) state.speed += 42 * dt;
    state.speed = Math.max(cfg.baseSpeed * .65, Math.min(cfg.maxSpeed, state.speed));
    const grip = ice ? .43 : 1;
    const targetSteer = input * (ice ? 1.5 : 1);
    state.steer += (targetSteer - state.steer) * Math.min(1, dt * (ice ? 2.1 : 7));
    if (!state.crashTimer) state.skierX += state.steer * (250 + state.speed * .27) * grip * dt;
    state.skierX = Math.max(-165, Math.min(165, state.skierX));
    if (input) state.balance = Math.max(0, state.balance - (Math.abs(state.steer) > .72 ? 14 : 6) * (ice ? 1.5 : 1) * dt);
    else state.balance = Math.min(100, state.balance + 11 * dt);
    if (state.balance <= 0 && !state.crashTimer) crash("LOST YOUR EDGE");
    if (state.crashTimer > 0) state.crashTimer = Math.max(0, state.crashTimer - dt);
    if (state.invulnerable > 0) state.invulnerable -= dt;
    const travel = state.speed * dt;
    state.gates.forEach(g => {
      if (g.resolved) return;
      const previous = g.y;
      g.y += travel;
      if (previous < PLAYER_Y && g.y >= PLAYER_Y) resolveGate(g);
    });
    if (state.level === 3 && !state.finalRush && state.passed >= cfg.gates - 3) {
      state.finalRush = true;
      notice("FINAL DROP  ·  FULL SEND");
    }
    state.hazards.forEach(h => {
      const previousY = h.y;
      h.y += travel;
      if (h.type === "moving" || h.type === "snowball") h.x = h.baseX + Math.sin(state.elapsed * h.frequency + h.phase) * h.amplitude;
      if (!h.passed && state.invulnerable <= 0 && state.crashTimer <= 0 && Math.abs(h.y - PLAYER_Y) < h.r + 15 && Math.abs(h.x - state.skierX) < h.r + 15) {
        h.passed = true;
        crash(h.type === "snowball" ? "SNOWBALL WIPEOUT" : "OBSTACLE HIT");
      }
      if (previousY > PLAYER_Y + 45) h.passed = true;
    });
    state.hazards = state.hazards.filter(h => h.y < H + 100);
    const previousFinishY = state.finishY;
    state.finishY += travel;
    if (state.passed >= cfg.gates && previousFinishY < PLAYER_Y && state.finishY >= PLAYER_Y) finishLevel();
    if (state.lives <= 0 && state.crashTimer <= 0) { endGame(); return; }
    if (state.timeLeft <= 0 && state.running) endGame();
    if (state.noticeTimer > 0) {
      state.noticeTimer -= dt;
      if (state.noticeTimer <= 0) $("course-notice").classList.remove("show");
    }
    if (cfg.ice && state.iceTimer <= 0 && Math.random() < dt * .055) {
      state.iceTimer = 2.6;
      notice("ICE PATCH AHEAD  ·  LIGHTEN YOUR TURN");
    }
    if (state.iceTimer > 0 && !state.icePatch) state.icePatch = { y: -60, x: (Math.random() * 2 - 1) * 200, width: 190 };
    if (state.icePatch) {
      state.icePatch.y += travel;
      if (state.icePatch.y > PLAYER_Y + 120) state.icePatch = null;
    }
    if (state.hazards.some(h => h.y > 70 && h.y < 240) && state.elapsed - state.lastWarning > 4) {
      state.lastWarning = state.elapsed;
      notice("HAZARD AHEAD  ·  PICK YOUR LINE");
    }
    state.snow.forEach(s => {
      s.y += (s.v + state.speed * .12) * dt; s.x -= state.speed * .035 * dt;
      if (s.y > H) { s.y = -4; s.x = Math.random() * W; }
      if (s.x < 0) s.x = W;
    });
    state.trails.push({ x: projectX(state.skierX, PLAYER_Y) - CENTER, y: PLAYER_Y + 13, age: 0 });
    state.trails.forEach(t => { t.y += travel * .38; t.age += dt; });
    state.trails = state.trails.filter(t => t.age < 1.7);
    if (state.crashTimer > 0) for (let i = 0; i < 2; i++) state.particles.push({ x: CENTER + state.skierX + Math.random() * 36 - 18, y: PLAYER_Y + Math.random() * 22, vx: (Math.random() - .5) * 150, vy: -Math.random() * 150, life: .8, color: "#effbff" });
    state.particles.forEach(p => { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 75 * dt; p.life -= dt; });
    state.particles = state.particles.filter(p => p.life > 0);
  }
  function resolveGate(gate) {
    gate.resolved = true;
    state.passed++;
    const relative = Math.abs(state.skierX - gate.x);
    if (relative <= gate.width * .31) {
      gate.perfect = true;
      state.combo++;
      const bonus = state.combo > 1 ? (state.combo - 1) * 50 : 0;
      addScore(100 + bonus);
      notice(state.combo > 1 ? `PERFECT GATE  ·  COMBO ×${state.combo}  +${100 + bonus}` : "PERFECT GATE  ·  +100");
      sound("gate");
      for (let i = 0; i < 16; i++) state.particles.push({ x: CENTER + gate.x + (Math.random() - .5) * 90, y: PLAYER_Y, vx: (Math.random() - .5) * 150, vy: -Math.random() * 100, life: .8, color: "#b8f5ff" });
    } else if (relative <= gate.width / 2 - 10) {
      state.combo = 0;
      addScore(50);
      notice("GATE CLEARED  ·  +50");
    } else {
      state.combo = 0;
      addScore(-100);
      notice("MISSED GATE  ·  −100");
    }
  }
  function crash(message) {
    state.lives--;
    state.combo = 0;
    state.crashTimer = 1.35;
    state.invulnerable = 1.6;
    state.balance = Math.max(40, state.balance);
    addScore(-150);
    notice(`${message}  ·  −150`);
    sound("crash");
  }
  function finishLevel() {
    if (state.finishTriggered) return;
    state.finishTriggered = true;
    state.running = false;
    const timeBonus = Math.max(0, Math.floor(state.timeLeft) * 25);
    addScore(timeBonus);
    state.totalScore += state.score;
    updateBest(state.totalScore);
    state.unlocked = Math.max(state.unlocked, Math.min(4, state.level + 1));
    localStorage.setItem("whiteoutUnlocked", String(state.unlocked));
    $("complete-kicker").textContent = `RUN 0${state.level + 1} COMPLETE`;
    $("complete-title").textContent = state.level === 3 ? "Championship won." : "Clean skiing.";
    $("complete-copy").textContent = `You cleared ${state.passed} gates and finished with ${Math.ceil(state.timeLeft)} seconds left.`;
    $("complete-score").textContent = state.score.toLocaleString();
    $("complete-bonus").textContent = `+${timeBonus.toLocaleString()} TIME BONUS  ·  TOTAL ${state.totalScore.toLocaleString()}`;
    $("complete-next").innerHTML = state.level === 3 ? "SEE THE PODIUM <span>→</span>" : "NEXT RUN <span>→</span>";
    $("complete-next").style.display = "";
    updateBest(state.totalScore);
    window.setTimeout(() => {
      if (state.level === 3) showVictory();
      else showScreen("complete-screen");
    }, 850);
  }
  function showVictory() {
    $("victory-score").textContent = state.totalScore.toLocaleString();
    $("victory-best").textContent = state.totalScore >= state.bestScore ? "NEW PERSONAL BEST" : `PERSONAL BEST  ${state.bestScore.toLocaleString()}`;
    showScreen("victory-screen");
  }
  function endGame() {
    if (!state.running) return;
    state.running = false;
    $("failed-score").textContent = state.score.toLocaleString();
    $("failed-gates").textContent = `${state.passed} / ${LEVELS[state.level].gates} GATES CLEARED  ·  CHAMPIONSHIP ${state.totalScore.toLocaleString()}`;
    showScreen("gameover-screen");
  }
  function draw() {
    const cfg = LEVELS[state.level], g = ctx;
    g.clearRect(0, 0, W, H);
    const sky = g.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, cfg.color[0]); sky.addColorStop(.52, cfg.color[1]); sky.addColorStop(1, cfg.color[2]);
    g.fillStyle = sky; g.fillRect(0, 0, W, H);
    drawMountains(cfg);
    g.fillStyle = "#eff8f5"; g.beginPath(); g.moveTo(0, 0); g.lineTo(140, 0); g.lineTo(420, H); g.lineTo(0, H); g.closePath(); g.fill();
    g.beginPath(); g.moveTo(W, 0); g.lineTo(W - 130, 0); g.lineTo(580, H); g.lineTo(W, H); g.closePath(); g.fill();
    g.fillStyle = "#d9eced"; g.beginPath(); g.moveTo(140, 0); g.lineTo(W - 130, 0); g.lineTo(580, H); g.lineTo(420, H); g.closePath(); g.fill();
    g.save();
    g.beginPath(); g.moveTo(140, 0); g.lineTo(W - 130, 0); g.lineTo(580, H); g.lineTo(420, H); g.closePath(); g.clip();
    for (let i = -1; i < 7; i++) {
      const y = ((i * 150 + state.courseScroll) % (H + 150)) - 40;
      g.strokeStyle = i % 2 ? "#b3d2d9" : "#c2dce0"; g.lineWidth = 2;
      g.beginPath(); g.moveTo(164 + (y / H) * 220, y); g.lineTo(835 - (y / H) * 225, y); g.stroke();
    }
    g.restore();
    drawTrees();
    if (state.icePatch) drawIce();
    state.gates.forEach(drawGate);
    state.hazards.forEach(drawHazard);
    if (state.passed >= cfg.gates) drawFinish();
    drawTrails();
    drawSkier();
    drawParticles();
    drawSnow();
    if (cfg.fog > 0) {
      const fog = g.createLinearGradient(0, 0, 0, H);
      fog.addColorStop(0, `rgba(236,248,249,${cfg.fog})`); fog.addColorStop(.5, `rgba(239,249,249,${cfg.fog * 1.3})`); fog.addColorStop(1, `rgba(239,249,249,${cfg.fog * .3})`);
      g.fillStyle = fog; g.fillRect(0, 0, W, H);
    }
  }
  function drawMountains(cfg) {
    const g = ctx;
    g.fillStyle = cfg.color[0];
    g.beginPath(); g.moveTo(0, 0); g.lineTo(0, 220); g.lineTo(118, 101); g.lineTo(192, 172); g.lineTo(312, 41); g.lineTo(423, 167); g.lineTo(520, 66); g.lineTo(657, 181); g.lineTo(783, 57); g.lineTo(938, 191); g.lineTo(1000, 102); g.lineTo(1000, 0); g.closePath(); g.fill();
    g.fillStyle = "#eff8fa";
    [[118,101,30],[312,41,38],[520,66,33],[783,57,38]].forEach(([x,y,s])=>{g.beginPath();g.moveTo(x-s,y+s);g.lineTo(x,y);g.lineTo(x+s,y+s);g.lineTo(x+4,y+s*.68);g.lineTo(x,y+s*.78);g.lineTo(x-7,y+s*.62);g.closePath();g.fill();});
  }
  function drawTrees() {
    const g = ctx;
    for (let i = 0; i < 14; i++) {
      const side = i % 2 ? -1 : 1, row = Math.floor(i / 2);
      let y = ((row * 110 + state.courseScroll * (1 + row * .045)) % (H + 60)) - 25;
      let x = CENTER + side * (385 + (y / H) * 95 + (i % 3) * 23);
      if (x < 0 || x > W) continue;
      const size = 14 + (y / H) * 14;
      g.fillStyle = "#668b8a"; g.fillRect(x - 2, y, 4, size * .72);
      g.fillStyle = i % 3 ? "#23524f" : "#34645c";
      g.beginPath(); g.moveTo(x, y - size); g.lineTo(x - size * .62, y + size * .58); g.lineTo(x + size * .62, y + size * .58); g.closePath(); g.fill();
      g.fillStyle = "#d9eff0"; g.beginPath(); g.moveTo(x, y - size); g.lineTo(x - size * .3, y - size * .18); g.lineTo(x + size * .15, y - size * .25); g.closePath(); g.fill();
    }
  }
  function projectX(x, y) { return CENTER + x * (.48 + Math.max(0, y) / H * .48); }
  function drawGate(gate) {
    if (gate.y < -100 || gate.y > H + 70) return;
    const g = ctx, scale = .43 + Math.max(0, gate.y) / H * .58;
    const x = projectX(gate.x, gate.y), half = gate.width * scale / 2;
    const poleH = 43 * scale, poleW = 7 * scale;
    if (gate.y > -20) {
      g.strokeStyle = "rgba(255,255,255,.52)"; g.lineWidth = 1.5;
      g.beginPath(); g.moveTo(x - half, gate.y); g.lineTo(x + half, gate.y); g.stroke();
    }
    drawPole(x - half, gate.y, poleH, poleW, "#f05e61");
    drawPole(x + half, gate.y, poleH, poleW, "#398ede");
    if (gate.y > 0 && gate.y < H) {
      g.fillStyle = "#17384b"; g.font = `700 ${Math.max(9, 12 * scale)}px Arial`; g.textAlign = "center";
      g.fillText(String(gate.index + 1).padStart(2, "0"), x, gate.y - poleH - 5);
    }
  }
  function drawPole(x, y, h, w, color) {
    const g = ctx;
    g.fillStyle = "rgba(31,67,81,.16)"; g.beginPath(); g.ellipse(x + 2, y + 2, w * 1.3, w * .7, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = color; g.fillRect(x - w / 2, y - h, w, h);
    g.fillStyle = "#f4fbfb"; g.fillRect(x - w / 2, y - h * .69, w, h * .2);
    g.fillStyle = "#fff"; g.beginPath(); g.arc(x, y - h, w * .68, 0, Math.PI * 2); g.fill();
  }
  function drawHazard(h) {
    if (h.y < -70 || h.y > H + 80) return;
    const g = ctx, x = projectX(h.x, h.y), scale = .45 + Math.max(0, h.y) / H * .6, r = h.r * scale;
    if (h.type === "tree") {
      g.fillStyle = "#204d49"; g.beginPath(); g.moveTo(x, h.y - r * 1.6); g.lineTo(x - r, h.y + r * .8); g.lineTo(x + r, h.y + r * .8); g.closePath(); g.fill();
      g.fillStyle = "#32685f"; g.beginPath(); g.moveTo(x, h.y - r); g.lineTo(x - r * .8, h.y + r * .55); g.lineTo(x + r * .8, h.y + r * .55); g.closePath(); g.fill();
      g.fillStyle = "#dff2ef"; g.beginPath(); g.moveTo(x, h.y - r * 1.6); g.lineTo(x - r * .28, h.y - r * .65); g.lineTo(x + r * .22, h.y - r * .78); g.closePath(); g.fill();
    } else if (h.type === "snowball") {
      g.fillStyle = "#558092"; g.beginPath(); g.arc(x + 2, h.y + 3, r, 0, Math.PI * 2); g.fill();
      const grad = g.createRadialGradient(x - r * .35, h.y - r * .4, 1, x, h.y, r);
      grad.addColorStop(0, "#fff"); grad.addColorStop(1, "#9ec9d5"); g.fillStyle = grad; g.beginPath(); g.arc(x, h.y, r * .88, 0, Math.PI * 2); g.fill();
      g.strokeStyle = "#6e9ead"; g.lineWidth = Math.max(1, 2 * scale); g.beginPath(); g.arc(x, h.y, r * .55, .4, 2.4); g.stroke();
    } else {
      g.fillStyle = "#7b8587"; g.beginPath(); g.moveTo(x - r, h.y + r * .4); g.lineTo(x - r * .55, h.y - r * .6); g.lineTo(x + r * .3, h.y - r); g.lineTo(x + r, h.y - r * .1); g.lineTo(x + r * .55, h.y + r * .65); g.closePath(); g.fill();
      g.fillStyle = "#aebfc0"; g.beginPath(); g.moveTo(x - r * .4, h.y - r * .45); g.lineTo(x + r * .3, h.y - r); g.lineTo(x + r * .08, h.y - r * .12); g.closePath(); g.fill();
    }
  }
  function drawIce() {
    const p = state.icePatch, g = ctx;
    if (p.y < -130 || p.y > H + 100) return;
    const x = projectX(p.x, p.y), w = p.width * (.45 + Math.max(0, p.y) / H * .6);
    g.save(); g.globalAlpha = .63; g.fillStyle = "#87e8fa"; g.beginPath(); g.ellipse(x, p.y, w, 38 * (.5 + Math.max(0, p.y) / H), -.12, 0, Math.PI * 2); g.fill();
    g.strokeStyle = "#f0ffff"; g.lineWidth = 2; g.beginPath(); g.moveTo(x - w * .6, p.y + 8); g.lineTo(x + w * .15, p.y - 7); g.lineTo(x + w * .55, p.y + 2); g.stroke(); g.restore();
  }
  function drawFinish() {
    if (state.finishY < -50 || state.finishY > H + 50) return;
    const g = ctx, y = state.finishY, perspective = .6 + y / H * .4, left = CENTER - 290 * perspective, right = CENTER + 290 * perspective;
    g.fillStyle = "#fff"; g.fillRect(left, y - 9 * perspective, right - left, 18 * perspective);
    const tile = 23 * perspective;
    for (let x = left, n = 0; x < right; x += tile, n++) {
      g.fillStyle = n % 2 ? "#142d40" : "#e95d5e"; g.fillRect(x, y - 9 * perspective, tile, 18 * perspective);
    }
    g.fillStyle = "#102b3c"; g.font = `800 ${16 * perspective + 6}px Arial`; g.textAlign = "center"; g.fillText("FINISH", CENTER, y - 20 * perspective);
  }
  function drawTrails() {
    const g = ctx;
    state.trails.forEach((t, i) => {
      const alpha = Math.max(0, .24 * (1 - t.age / 1.7));
      g.strokeStyle = `rgba(255,255,255,${alpha})`; g.lineWidth = 2.2;
      g.beginPath(); g.moveTo(CENTER + t.x - 6, t.y); g.lineTo(CENTER + t.x - 9 + Math.sin(t.age * 4) * 2, t.y + 12); g.stroke();
      g.beginPath(); g.moveTo(CENTER + t.x + 6, t.y); g.lineTo(CENTER + t.x + 9 + Math.sin(t.age * 4) * 2, t.y + 12); g.stroke();
    });
  }
  function drawSkier() {
    const g = ctx, x = projectX(state.skierX, PLAYER_Y), crash = state.crashTimer > 0;
    if (state.invulnerable > 0 && Math.floor(state.elapsed * 12) % 2 === 0) g.globalAlpha = .45;
    g.save(); g.translate(x, PLAYER_Y); g.rotate(crash ? Math.sin(state.elapsed * 35) * .75 : state.steer * .22);
    g.fillStyle = "rgba(41,81,92,.2)"; g.beginPath(); g.ellipse(4, 14, 18, 30, 0, 0, Math.PI * 2); g.fill();
    g.strokeStyle = "#19384b"; g.lineWidth = 5; g.lineCap = "round";
    g.beginPath(); g.moveTo(-8, -18); g.lineTo(-13, 27); g.moveTo(8, -18); g.lineTo(13, 27); g.stroke();
    g.strokeStyle = "#f4fbff"; g.lineWidth = 2; g.beginPath(); g.moveTo(-8, -18); g.lineTo(-13, 27); g.moveTo(8, -18); g.lineTo(13, 27); g.stroke();
    g.fillStyle = crash ? "#e76d62" : "#f06d56"; g.beginPath(); g.moveTo(-10, -12); g.lineTo(10, -12); g.lineTo(12, 15); g.lineTo(-12, 15); g.closePath(); g.fill();
    g.fillStyle = "#e7bda4"; g.beginPath(); g.arc(0, -19, 8, 0, Math.PI * 2); g.fill();
    g.fillStyle = "#f5f7f3"; g.beginPath(); g.arc(0, -22, 8, Math.PI, Math.PI * 2); g.fill(); g.fillRect(-8, -22, 16, 3);
    g.strokeStyle = "#173b50"; g.lineWidth = 2;
    g.beginPath(); g.moveTo(-11, -4); g.lineTo(-20, 13); g.moveTo(11, -4); g.lineTo(20, 13); g.stroke();
    g.restore(); g.globalAlpha = 1;
  }
  function drawParticles() {
    const g = ctx;
    state.particles.forEach(p => { g.globalAlpha = Math.min(1, p.life); g.fillStyle = p.color; g.beginPath(); g.arc(p.x, p.y, 2 + (1 - p.life) * 2, 0, Math.PI * 2); g.fill(); });
    g.globalAlpha = 1;
  }
  function drawSnow() {
    const g = ctx;
    g.fillStyle = "rgba(255,255,255,.75)";
    state.snow.forEach(s => { g.globalAlpha = .25 + s.r / 3; g.beginPath(); g.arc(s.x, s.y, s.r, 0, Math.PI * 2); g.fill(); });
    g.globalAlpha = 1;
  }
  function setPaused(paused) {
    if (!state.running && !paused) return;
    state.paused = paused;
    $("pause-overlay").classList.toggle("hidden", !paused);
    $("pause-button").innerHTML = paused ? "▶ <span>RESUME</span>" : "Ⅱ <span>PAUSE</span>";
    if (!paused) {
      state.lastFrame = performance.now();
      const token = state.loopToken;
      requestAnimationFrame(now => loop(now, token));
    }
  }

  $("play-button").addEventListener("click", () => { initAudio(); showScreen("instructions-screen"); });
  $("instructions-continue").addEventListener("click", () => showScreen("levels-screen"));
  document.querySelectorAll("[data-screen]").forEach(button => button.addEventListener("click", () => showScreen(button.dataset.screen)));
  $("brand-home").addEventListener("click", event => { event.preventDefault(); showScreen("start-screen"); });
  $("pause-button").addEventListener("click", () => setPaused(!state.paused));
  $("resume-button").addEventListener("click", () => setPaused(false));
  $("restart-button").addEventListener("click", () => startLevel(state.level));
  $("retry-button").addEventListener("click", () => startLevel(state.level));
  $("gameover-menu").addEventListener("click", () => showScreen("levels-screen"));
  $("complete-menu").addEventListener("click", () => showScreen("levels-screen"));
  $("complete-next").addEventListener("click", () => state.level === 3 ? showVictory() : showScreen("levels-screen"));
  $("victory-menu").addEventListener("click", () => showScreen("levels-screen"));
  $("victory-replay").addEventListener("click", () => { state.totalScore = 0; startLevel(0); });
  $("sound-button").addEventListener("click", () => {
    state.soundOn = !state.soundOn;
    $("sound-label").textContent = state.soundOn ? "SOUND ON" : "SOUND OFF";
    $("sound-button").setAttribute("aria-label", state.soundOn ? "Mute sound" : "Enable sound");
    if (state.soundOn) initAudio();
  });
  window.addEventListener("keydown", event => {
    if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", " "].includes(event.key)) event.preventDefault();
    state.keys.add(event.key);
    if (event.repeat) return;
    if ((event.key === "Escape" || event.key === " ") && state.screen === "game-screen") setPaused(!state.paused);
    if ((event.key === "r" || event.key === "R") && state.screen === "game-screen") startLevel(state.level);
  });
  window.addEventListener("keyup", event => state.keys.delete(event.key));
  window.addEventListener("blur", () => { state.keys.clear(); if (state.screen === "game-screen" && !state.paused) setPaused(true); });
  document.addEventListener("visibilitychange", () => { if (document.hidden && state.screen === "game-screen" && !state.paused) setPaused(true); });

  renderLevels();
  updateHUD();
})();
