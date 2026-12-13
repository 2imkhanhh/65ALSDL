(() => {
  const STATION_COORDS = [
    { x: 85, y: 425 },   // Trạm 1: Cảng Palos (Tây Ban Nha)
    { x: 255, y: 540 },  // Trạm 2: Quần đảo Canary
    { x: 525, y: 345 },  // Trạm 3: Đại Tây Dương
    { x: 795, y: 556 },  // Trạm 4: Đảo Guanahani
    { x: 985, y: 340 },  // Trạm 5: Đảo Cuba
    { x: 1110, y: 520 }  // Trạm 6: Đảo Hispaniola (Đích)
  ];

  // ================= ÂM THANH WEB AUDIO API (CHẠY OFFLINE 100%) =================
  class SoundFX {
    constructor() {
      this.enabled = true;
      this.ctx = null;
    }

    _ensureCtx() {
      if (!this.enabled) return null;
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) this.ctx = new AudioCtx();
      }
      if (this.ctx && this.ctx.state === "suspended") {
        this.ctx.resume();
      }
      return this.ctx;
    }

    _playTone(freq, duration, type = "sine", startTimeOffset = 0, volume = 0.14) {
      const ctx = this._ensureCtx();
      if (!ctx) return;
      const now = ctx.currentTime + startTimeOffset;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(volume, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + duration);
    }

    click() {
      this._playTone(520, 0.08, "triangle", 0, 0.1);
    }

    sail() {
      this._playTone(330, 0.12, "sine", 0, 0.08);
      this._playTone(440, 0.16, "sine", 0.09, 0.08);
    }

    correct() {
      this._playTone(523.25, 0.14, "triangle", 0, 0.14);
      this._playTone(659.25, 0.14, "triangle", 0.1, 0.14);
      this._playTone(783.99, 0.25, "triangle", 0.2, 0.16);
    }

    wrong() {
      this._playTone(280, 0.16, "sawtooth", 0, 0.08);
      this._playTone(220, 0.22, "sawtooth", 0.12, 0.08);
    }

    victory() {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((n, idx) => {
        this._playTone(n, 0.24, "triangle", idx * 0.12, 0.16);
      });
      this._playTone(1046.5, 0.55, "sine", 0.5, 0.18);
    }
  }

  const sfx = new SoundFX();

  // ================= TRẠNG THÁI GAME =================
  let questions = loadQuestions();
  const TOTAL_STATIONS = questions.length;
  let currentStation = 0; // 0 = chưa bắt đầu, 1..6 = trạm câu hỏi
  let score = 0;
  let firstTryCount = 0;
  let hadWrongOnCurrent = false;
  let isSailing = false;
  let stationLengths = [];
  let totalRouteLength = 0;

  // ================= DOM ELEMENTS =================
  const routeBase = document.getElementById("route-base");
  const routeMaskPath = document.getElementById("route-mask-path");
  const boatGroup = document.getElementById("boat-group");
  const progressPills = document.getElementById("progress-pills");
  const scoreValue = document.getElementById("score-value");
  const statusToast = document.getElementById("status-toast");
  const btnReopenQuestion = document.getElementById("btn-reopen-question");

  const startOverlay = document.getElementById("start-overlay");
  const questionModal = document.getElementById("question-modal");
  const victoryOverlay = document.getElementById("victory-overlay");

  const qStationBadge = document.getElementById("q-station-badge");
  const qPointsHint = document.getElementById("q-points-hint");
  const qText = document.getElementById("q-text");
  const qOptions = document.getElementById("q-options");
  const qFeedback = document.getElementById("q-feedback");
  const qFeedbackTitle = document.getElementById("q-feedback-title");
  const qExplanation = document.getElementById("q-explanation");
  const btnNextSail = document.getElementById("btn-next-sail");
  const btnCloseQuestion = document.getElementById("btn-close-question");

  const btnStart = document.getElementById("btn-start");
  const btnCloseStart = document.getElementById("btn-close-start");
  const btnFloatingStart = document.getElementById("btn-floating-start");
  const btnSound = document.getElementById("btn-sound");
  const btnRestartTop = document.getElementById("btn-restart-top");
  const btnPlayAgain = document.getElementById("btn-play-again");
  const btnCloseVictory = document.getElementById("btn-close-victory");

  // ================= KHỞI TẠO ĐƯỜNG ĐI SVG =================
  function computeStationLengths() {
    totalRouteLength = routeBase.getTotalLength();
    const samples = 400;
    stationLengths = STATION_COORDS.map((coord) => {
      let bestLen = 0;
      let bestDist = Infinity;
      for (let i = 0; i <= samples; i++) {
        const len = (i / samples) * totalRouteLength;
        const pt = routeBase.getPointAtLength(len);
        const d = Math.hypot(pt.x - coord.x, pt.y - coord.y);
        if (d < bestDist) {
          bestDist = d;
          bestLen = len;
        }
      }
      return bestLen;
    });

    routeMaskPath.style.strokeDasharray = `${totalRouteLength}`;
    routeMaskPath.style.strokeDashoffset = `${totalRouteLength}`;
  }

  function loadQuestions() {
    return JSON.parse(JSON.stringify(window.DEFAULT_QUESTIONS));
  }

  function renderProgressPills() {
    progressPills.innerHTML = "";
    for (let i = 1; i <= TOTAL_STATIONS; i++) {
      const dot = document.createElement("div");
      dot.className = "p-dot";
      if (i < currentStation) dot.classList.add("done");
      else if (i === currentStation) dot.classList.add("current");
      dot.textContent = i < currentStation ? "✓" : String(i);
      progressPills.appendChild(dot);
    }
  }

  function updateStationHighlight() {
    for (let i = 1; i <= TOTAL_STATIONS; i++) {
      const el = document.getElementById(`station-${i}`);
      if (!el) continue;
      el.classList.remove("active-station", "completed-station");
      if (i < currentStation) el.classList.add("completed-station");
      else if (i === currentStation) el.classList.add("active-station");
    }
  }

  function setBoatPositionAtLength(len) {
    const pt = routeBase.getPointAtLength(len);
    const useAhead = len < totalRouteLength - 4;
    const ptRef = useAhead
      ? routeBase.getPointAtLength(len + 4)
      : routeBase.getPointAtLength(Math.max(0, len - 4));
    const dx = useAhead ? ptRef.x - pt.x : pt.x - ptRef.x;
    const dy = useAhead ? ptRef.y - pt.y : pt.y - ptRef.y;
    const facing = dx >= 0 ? 1 : -1;
    const tilt = Math.max(-7, Math.min(7, dy * 1.1)) * facing;
    boatGroup.setAttribute("transform", `translate(${pt.x.toFixed(1)}, ${pt.y.toFixed(1)}) scale(${(facing * 1.06).toFixed(2)}, 1.06) rotate(${tilt.toFixed(1)})`);
    const offset = Math.max(0, totalRouteLength - len);
    routeMaskPath.style.strokeDashoffset = `${offset.toFixed(1)}`;
  }

  // ================= DI CHUYỂN THUYỀN GIỮA CÁC TRẠM =================
  function sailToStation(targetIndex, onArrived) {
    if (isSailing) return;
    isSailing = true;
    const startLen = stationLengths[Math.max(0, currentStation - 1)] || 0;
    const endLen = stationLengths[Math.max(0, targetIndex - 1)] || totalRouteLength;
    const segLen = Math.abs(endLen - startLen);
    const duration = Math.max(3000, Math.round(segLen * 11.5)); // Tàu lướt chậm rãi
    const startTime = performance.now();

    sfx.sail();
    statusToast.textContent = `⛵ Đoàn tàu đang tiến tới Trạm ${targetIndex}: ${questions[targetIndex - 1].stationName}`;
    statusToast.classList.remove("hidden");

    function step(now) {
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / duration);
      // Ease in-out cubic
      const eased = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      const curLen = startLen + (endLen - startLen) * eased;
      setBoatPositionAtLength(curLen);

      if (t < 1) {
        requestAnimationFrame(step);
      } else {
        isSailing = false;
        currentStation = targetIndex;
        statusToast.classList.add("hidden");
        renderProgressPills();
        updateStationHighlight();
        if (onArrived) onArrived();
      }
    }

    requestAnimationFrame(step);
  }

  // ================= HIỂN THỊ CÂU HỎI =================
  function openQuestionModal(stationIndex) {
    const q = questions[stationIndex - 1];
    hadWrongOnCurrent = false;

    qStationBadge.textContent = `Trạm ${stationIndex} / ${TOTAL_STATIONS} • ${q.stationName}`;
    qPointsHint.textContent = "+100 điểm";
    qText.textContent = q.question;

    qFeedback.classList.add("hidden");
    qFeedback.classList.remove("is-correct", "is-wrong");
    btnNextSail.classList.add("hidden");

    const letters = ["A", "B", "C", "D"];
    qOptions.innerHTML = "";
    q.options.forEach((optText, idx) => {
      const btn = document.createElement("button");
      btn.className = "option-btn";
      btn.innerHTML = `<span class="option-letter">${letters[idx]}</span><span>${optText}</span>`;
      btn.addEventListener("click", () => handleAnswer(idx, btn));
      qOptions.appendChild(btn);
    });

    btnReopenQuestion.classList.add("hidden");
    questionModal.classList.remove("hidden");
  }

  function closeQuestionModal() {
    sfx.click();
    questionModal.classList.add("hidden");
    if (currentStation >= 1 && currentStation <= TOTAL_STATIONS) {
      btnReopenQuestion.textContent = `📋 Mở lại câu hỏi Trạm ${currentStation}`;
      btnReopenQuestion.classList.remove("hidden");
    }
  }

  function reopenCurrentQuestion() {
    if (isSailing || currentStation < 1 || currentStation > TOTAL_STATIONS) return;
    sfx.click();
    btnReopenQuestion.classList.add("hidden");
    questionModal.classList.remove("hidden");
  }

  function handleAnswer(selectedIndex, btnEl) {
    const q = questions[currentStation - 1];
    const isCorrect = selectedIndex === q.correctIndex;

    if (isCorrect) {
      sfx.correct();
      btnEl.classList.add("correct");
      // Khóa tất cả các nút đáp án
      Array.from(qOptions.children).forEach((b) => { b.disabled = true; });

      const earned = hadWrongOnCurrent ? 50 : 100;
      if (!hadWrongOnCurrent) firstTryCount += 1;
      score += earned;
      scoreValue.textContent = String(score);

      qFeedback.classList.remove("hidden", "is-wrong");
      qFeedback.classList.add("is-correct");
      qFeedbackTitle.textContent = `🎉 Chính xác! (+${earned} điểm)`;
      qExplanation.textContent = q.explanation || "Tuyệt vời! Hãy tiếp tục hành trình khám phá đại dương.";

      btnNextSail.textContent = currentStation < TOTAL_STATIONS ? "⛵ Ra khơi tiếp ➔" : "🏆 Hoàn thành hành trình!";
      btnNextSail.classList.remove("hidden");
    } else {
      sfx.wrong();
      hadWrongOnCurrent = true;
      btnEl.classList.add("wrong");
      btnEl.disabled = true;
      qPointsHint.textContent = "+50 điểm";

      qFeedback.classList.remove("hidden", "is-correct");
      qFeedback.classList.add("is-wrong");
      qFeedbackTitle.textContent = "🌊 Chưa chính xác rồi! Hãy thử chọn lại nhé.";
      qExplanation.textContent = "Gợi ý: Đọc kỹ lại câu hỏi Địa lý và thử một đáp án khác.";
    }
  }

  // ================= VỀ ĐÍCH & PHÁO HOA =================
  function showVictory() {
    sfx.victory();
    document.getElementById("final-score").textContent = String(score);
    document.getElementById("final-first-try").textContent = `${firstTryCount} / ${TOTAL_STATIONS}`;

    victoryOverlay.classList.remove("hidden");
    launchConfetti();
  }

  function launchConfetti() {
    const canvas = document.getElementById("confetti-canvas");
    const ctx = canvas.getContext("2d");
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;

    const colors = ["#facc15", "#f97316", "#38bdf8", "#4ade80", "#f43f5e", "#a855f7"];
    const pieces = Array.from({ length: 110 }, () => ({
      x: Math.random() * canvas.width,
      y: Math.random() * -canvas.height,
      w: 8 + Math.random() * 8,
      h: 6 + Math.random() * 6,
      color: colors[Math.floor(Math.random() * colors.length)],
      vy: 2.5 + Math.random() * 3.5,
      vx: -1.5 + Math.random() * 3,
      rot: Math.random() * Math.PI * 2,
      vRot: -0.1 + Math.random() * 0.2
    }));

    let frames = 0;
    function draw() {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      pieces.forEach((p) => {
        p.x += p.vx;
        p.y += p.vy;
        p.rot += p.vRot;
        if (p.y > canvas.height + 20) {
          p.y = -20;
          p.x = Math.random() * canvas.width;
        }
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.restore();
      });
      frames++;
      if (!victoryOverlay.classList.contains("hidden") && frames < 360) {
        requestAnimationFrame(draw);
      } else {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      }
    }
    requestAnimationFrame(draw);
  }

  // ================= KHỞI ĐỘNG LẠI GAME =================
  function resetGame(showStart = false) {
    currentStation = 0;
    score = 0;
    firstTryCount = 0;
    hadWrongOnCurrent = false;
    isSailing = false;
    scoreValue.textContent = "0";
    setBoatPositionAtLength(0);
    renderProgressPills();
    updateStationHighlight();
    questionModal.classList.add("hidden");
    victoryOverlay.classList.add("hidden");
    statusToast.classList.add("hidden");
    btnReopenQuestion.classList.add("hidden");
    btnFloatingStart.classList.add("hidden");
    if (showStart) {
      startOverlay.classList.remove("hidden");
    } else {
      startOverlay.classList.add("hidden");
      currentStation = 1;
      renderProgressPills();
      updateStationHighlight();
      openQuestionModal(1);
    }
  }

  // ================= SỰ KIỆN NÚT BẤM =================
  function startJourney() {
    sfx.click();
    startOverlay.classList.add("hidden");
    btnFloatingStart.classList.add("hidden");
    currentStation = 1;
    renderProgressPills();
    updateStationHighlight();
    openQuestionModal(1);
  }

  btnStart.addEventListener("click", startJourney);
  btnFloatingStart.addEventListener("click", startJourney);

  btnCloseStart.addEventListener("click", () => {
    sfx.click();
    startOverlay.classList.add("hidden");
    btnFloatingStart.classList.remove("hidden");
  });

  btnNextSail.addEventListener("click", () => {
    sfx.click();
    questionModal.classList.add("hidden");
    btnReopenQuestion.classList.add("hidden");
    if (currentStation < TOTAL_STATIONS) {
      sailToStation(currentStation + 1, () => openQuestionModal(currentStation));
    } else {
      showVictory();
    }
  });

  btnCloseQuestion.addEventListener("click", closeQuestionModal);
  btnReopenQuestion.addEventListener("click", reopenCurrentQuestion);

  for (let i = 1; i <= TOTAL_STATIONS; i++) {
    const stationEl = document.getElementById(`station-${i}`);
    if (stationEl) {
      stationEl.addEventListener("click", () => {
        if (!isSailing && currentStation === i && questionModal.classList.contains("hidden") && victoryOverlay.classList.contains("hidden")) {
          reopenCurrentQuestion();
        }
      });
    }
  }

  btnSound.addEventListener("click", () => {
    sfx.enabled = !sfx.enabled;
    btnSound.textContent = sfx.enabled ? "🔊 Âm thanh" : "🔇 Đã tắt";
    if (sfx.enabled) sfx.click();
  });

  btnRestartTop.addEventListener("click", () => {
    sfx.click();
    resetGame(true);
  });

  btnPlayAgain.addEventListener("click", () => {
    sfx.click();
    resetGame(false);
  });

  btnCloseVictory.addEventListener("click", () => {
    sfx.click();
    victoryOverlay.classList.add("hidden");
  });

  // ================= KHỞI CHẠY =================
  computeStationLengths();
  setBoatPositionAtLength(0);
  renderProgressPills();
  updateStationHighlight();
})();

