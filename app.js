// Интерактивные тренажёры и генератор понятного текстового отчёта (.txt) для стенда ОАО «МАЗ»

(function () {
  "use strict";

  const BASE = window.MAZ_STUDY_DATA;
  const S = window.MAZStats;

  function fmt(val, digits = 2, plus = false) {
    if (val === null || val === undefined || Number.isNaN(val)) return "–";
    const s = Math.abs(val).toFixed(digits).replace(".", ",");
    if (val < -1e-12) return "−" + s;
    if (plus && val > 1e-12) return "+" + s;
    return s;
  }

  function fmtP(p) {
    if (p === null || p === undefined || Number.isNaN(p)) return "–";
    return p < 0.001 ? "< 0,001" : fmt(p, 3);
  }

  function randNorm(mu = 0, sigma = 1) {
    const u1 = Math.max(1e-9, Math.random());
    const u2 = Math.random();
    return mu + sigma * Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  }

  function randPoisson(lambda) {
    const L = Math.exp(-lambda);
    let k = 0;
    let p = 1;
    do {
      k++;
      p *= Math.random();
    } while (p > L);
    return k - 1;
  }

  let state = {};
  let weldPlotTransform = null;

  function initStudyState() {
    state = {
      shifts: BASE.task1_2.shifts_data.map((r) => r.slice()),
      baseShifts: 19,
      weldI: BASE.task3.I_data.slice(),
      weldF: BASE.task3.F_data.slice(),
      testedPoint: { I: 9.8, F: 8.22 },
      testedHistory: [],
      zipCounts: BASE.task4.monthly_counts.slice(),
      zipInterTimes: BASE.task4.inter_times.slice(),
      gearsBefore: BASE.task5.before_data.slice(),
      gearsAfter: BASE.task5.after_data.slice(),
      mcOutcomes: [],
      cache: {}
    };

    document.getElementById("rngCncOffset").value = "0";
    document.getElementById("rngCncTol").value = "15";
    document.getElementById("txtCncRaw").value = state.shifts
      .map((r) => r.map((v) => v.toFixed(2)).join("  "))
      .join("\n");

    document.getElementById("rngWeldCurrent").value = "9.8";
    document.getElementById("rngWeldWear").value = "0";

    document.getElementById("rngZipStock").value = "4";
    document.getElementById("chkZipChangeover").checked = true;

    document.getElementById("rngGearsN").value = "25";
    document.getElementById("rngGearsDelta").value = "4.0";
  }

  function prepCanvas(id) {
    const cv = document.getElementById(id);
    const dpr = window.devicePixelRatio || 1;
    const rect = cv.getBoundingClientRect();
    const w = Math.max(280, rect.width || 560);
    const h = Math.max(170, rect.height || 250);
    cv.width = Math.round(w * dpr);
    cv.height = Math.round(h * dpr);
    const ctx = cv.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    return { cv, ctx, w, h };
  }

  function drawAxes(ctx, pad, w, h, xMin, xMax, yMin, yMax, xLabel, yLabel, xTicks = 6, yTicks = 4) {
    const plotW = w - pad.l - pad.r;
    const plotH = h - pad.t - pad.b;
    const sx = (v) => pad.l + ((v - xMin) / (xMax - xMin || 1)) * plotW;
    const sy = (v) => pad.t + plotH - ((v - yMin) / (yMax - yMin || 1)) * plotH;

    ctx.strokeStyle = "#eef2f8";
    ctx.lineWidth = 1;
    for (let i = 0; i <= yTicks; i++) {
      const py = sy(yMin + ((yMax - yMin) * i) / yTicks);
      ctx.beginPath();
      ctx.moveTo(pad.l, py);
      ctx.lineTo(w - pad.r, py);
      ctx.stroke();
    }

    ctx.strokeStyle = "#334155";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(pad.l, pad.t);
    ctx.lineTo(pad.l, pad.t + plotH);
    ctx.lineTo(pad.l + plotW, pad.t + plotH);
    ctx.stroke();

    ctx.fillStyle = "#5c6f87";
    ctx.font = '11px "Segoe UI", sans-serif';
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    for (let i = 0; i <= yTicks; i++) {
      const yv = yMin + ((yMax - yMin) * i) / yTicks;
      const dig = (yMax - yMin) < 1 ? 2 : ((yMax - yMin) < 12 ? 1 : 0);
      ctx.fillText(fmt(yv, dig), pad.l - 6, sy(yv));
    }

    if (xTicks > 0) {
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      for (let i = 0; i <= xTicks; i++) {
        const xv = xMin + ((xMax - xMin) * i) / xTicks;
        const dig = (xMax - xMin) < 8 ? 1 : 0;
        ctx.fillText(fmt(xv, dig), sx(xv), pad.t + plotH + 6);
      }
    }

    ctx.fillStyle = "#142235";
    ctx.font = '600 11.5px "Segoe UI", sans-serif';
    if (xLabel) {
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.fillText(xLabel, pad.l + plotW / 2, h - 16);
    }
    if (yLabel) {
      ctx.save();
      ctx.translate(14, pad.t + plotH / 2);
      ctx.rotate(-Math.PI / 2);
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.fillText(yLabel, 0, 0);
      ctx.restore();
    }

    return { sx, sy, plotW, plotH, pad, xMin, xMax, yMin, yMax };
  }

  // =========================================================================
  // 1. ТОЧНОСТЬ СТАНКА
  // =========================================================================
  function renderCNC() {
    const offset = parseFloat(document.getElementById("rngCncOffset").value) || 0;
    const tol = parseFloat(document.getElementById("rngCncTol").value) || 15;
    document.getElementById("valCncOffset").textContent = fmt(offset, 1, true) + " мкм";
    document.getElementById("valCncTol").textContent = "±" + fmt(tol, 0) + " мкм";
    document.getElementById("lblLslEdge").textContent = "−" + fmt(tol, 0) + " мкм";
    document.getElementById("lblUslEdge").textContent = "+" + fmt(tol, 0) + " мкм";

    const res = S.analyzeSPC(state.shifts, {
      LSL: -tol,
      USL: tol,
      baseShifts: state.baseShifts,
      offsetAfterBase: offset,
      targetCpk: 1.33
    });
    state.cache.cnc = { res, offset, tol };

    const curCap = res.capAfter || res.capTotal;
    const curMean = curCap.mean;

    const normPos = 50 + (curMean / tol) * 38;
    const clampedPos = Math.max(4, Math.min(96, normPos));
    const dot = document.getElementById("cncCaliperDot");
    dot.style.left = clampedPos.toFixed(1) + "%";
    dot.style.background = Math.abs(curMean) > tol ? "#e03131" : (Math.abs(curMean) > tol * 0.18 ? "#d97706" : "#0ca678");
    document.getElementById("cncCaliperCaption").textContent =
      `Среднее отклонение сейчас: ${fmt(curMean, 2, true)} мкм от идеала`;

    document.getElementById("kpiCncCpk").textContent = fmt(curCap.Cpk, 2);
    document.getElementById("kpiCncCpk").style.color = curCap.Cpk >= 1.33 ? "#0ca678" : (curCap.Cpk >= 1.0 ? "#d97706" : "#e03131");
    document.getElementById("kpiCncCpkHint").textContent = curCap.Cpk >= 1.33 ? "Запас точности отличный!" : `Нужно снизить дрожание резца до ${fmt(res.sigmaMaxForTarget, 2)} мкм`;

    document.getElementById("kpiCncPpm").textContent = `${Math.round(curCap.ppm)} шт.`;
    document.getElementById("kpiCncPpmHint").textContent = curCap.ppm <= 63 ? "В рамках нормы завода (≤ 63)" : "Многовато (желательно ≤ 63)";

    document.getElementById("kpiCncCount").textContent = `${state.shifts.length} / ${res.N}`;
    document.getElementById("kpiCncActualOut").textContent = `Реально вышло в брак: ${res.capTotal.actualOut} шт.`;

    const box = document.getElementById("cncStatusBox");
    if (res.out3SigmaX.length > 0) {
      box.className = "status-pill-box danger";
      box.innerHTML = `<strong>🚨 Станок сильно сбился!</strong>На смене № ${res.out3SigmaX[0]} размер ушёл за красную черту. Скоро пойдёт откровенный брак — нажми кнопку «Выровнять в центр»!`;
    } else if (res.run8Shifts.length > 0) {
      box.className = "status-pill-box warn";
      box.innerHTML = `<strong>⚠️ Внимание: резец тихо сместился!</strong>Бракованных деталей пока 0, но 8 смен подряд станок точит крупнее нормы (видно на смене № ${res.run8Shifts[0]}). Нажми «Выровнять в центр», чтобы подкрутить станок заранее.`;
    } else if (curCap.Cpk < 1.33) {
      box.className = "status-pill-box warn";
      box.innerHTML = `<strong>🔧 Станок бьёт ровно в центр, но слегка «гуляет»</strong>Уход резца устранён, но разброс самого станка чуть шире идеала для коридора ±${fmt(tol, 0)} мкм (индекс ${fmt(curCap.Cpk, 2)} при норме 1,33). Поможет более жёсткое крепление детали или охлаждение.`;
    } else {
      box.className = "status-pill-box ok";
      box.innerHTML = `<strong>✅ Станок работает образцово!</strong>Размер держится ровно по центру, сбоев нет, риск случайного брака минимальный.`;
    }

    const hb = document.getElementById("homeBadgeCnc");
    hb.textContent = res.run8Shifts.length || res.out3SigmaX.length ? "Резец чуть сместился" : "Станок выровнен";
    hb.className = "badge " + (curCap.Cpk >= 1.33 && !res.run8Shifts.length ? "badge-ok" : "badge-warn");

    document.getElementById("tblCncDetails").innerHTML = `
      <tr><td>Среднее / медиана (${res.N} деталей)</td><td class="num">${fmt(res.mean, 2, true)} / ${fmt(res.median, 2, true)} мкм</td></tr>
      <tr><td>Разброс (ст. отклонение s)</td><td class="num">${fmt(res.sd, 2)} мкм</td></tr>
      <tr><td>Проверка нормальности (Шапиро – Уилк)</td><td class="num">W = ${fmt(res.normality.W, 3)}; p = ${fmtP(res.normality.p)}</td></tr>
      <tr><td>Сравнение смен до и после 19-й (Уэлч)</td><td class="num">${res.welch ? "t = " + fmt(res.welch.t, 2) + "; p = " + fmtP(res.welch.p) : "–"}</td></tr>
      <tr><td>Контрольный коридор средних смен</td><td class="num">${fmt(res.LCL_x, 2, true)} … ${fmt(res.UCL_x, 2, true)} мкм</td></tr>
      <tr><td>Индексы точности Cp / Cpk</td><td class="num">${fmt(curCap.Cp, 2)} / ${fmt(curCap.Cpk, 2)}</td></tr>
    `;

    drawCncChart(res);
    drawCncHistogram(res);
  }

  function drawCncChart(res) {
    const { ctx, w, h } = prepCanvas("cvCncChart");
    const K = res.shiftMeans.length;
    const pad = { l: 48, r: 18, t: 20, b: 36 };
    const yMin = Math.min(res.LCL_x, ...res.shiftMeans) - 2.2;
    const yMax = Math.max(res.UCL_x, ...res.shiftMeans) + 2.2;
    const ax = drawAxes(ctx, pad, w, h, 1, K, yMin, yMax, "Номер рабочей смены", "Среднее отклонение, мкм", Math.min(10, K - 1), 5);

    const hLine = (yv, col, dash = []) => {
      ctx.save();
      ctx.strokeStyle = col;
      ctx.setLineDash(dash);
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(pad.l, ax.sy(yv));
      ctx.lineTo(w - pad.r, ax.sy(yv));
      ctx.stroke();
      ctx.restore();
    };
    hLine(res.CL_x, "#0f213a");
    hLine(res.UCL_x, "#e03131", [6, 4]);
    hLine(res.LCL_x, "#e03131", [6, 4]);

    if (res.baseShifts < K) {
      const bx = ax.sx(res.baseShifts + 0.5);
      ctx.save();
      ctx.strokeStyle = "#64748b";
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(bx, pad.t);
      ctx.lineTo(bx, pad.t + ax.plotH);
      ctx.stroke();
      ctx.fillStyle = "#64748b";
      ctx.font = '11px "Segoe UI", sans-serif';
      ctx.textAlign = "left";
      ctx.fillText("с 20-й смены новая партия заготовок →", bx + 5, pad.t + 8);
      ctx.restore();
    }

    ctx.strokeStyle = "#0057b8";
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    res.shiftMeans.forEach((v, i) => {
      if (i === 0) ctx.moveTo(ax.sx(i + 1), ax.sy(v));
      else ctx.lineTo(ax.sx(i + 1), ax.sy(v));
    });
    ctx.stroke();

    res.shiftMeans.forEach((v, i) => {
      const sNum = i + 1;
      const px = ax.sx(sNum), py = ax.sy(v);
      const isOut = res.out3SigmaX.includes(sNum);
      const isRun = res.run8Shifts.includes(sNum);
      ctx.fillStyle = isOut ? "#e03131" : (isRun ? "#d97706" : "#0057b8");
      ctx.beginPath();
      ctx.arc(px, py, isOut || isRun ? 4.8 : 3.4, 0, 2 * Math.PI);
      ctx.fill();
      if (isOut || isRun) {
        ctx.strokeStyle = isOut ? "#e03131" : "#d97706";
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(px, py, 8.5, 0, 2 * Math.PI);
        ctx.stroke();
      }
    });
  }

  function drawCncHistogram(res) {
    const { ctx, w, h } = prepCanvas("cvCncHist");
    const pad = { l: 48, r: 18, t: 16, b: 36 };
    const xMin = Math.min(res.LSL - 4, res.min - 2);
    const xMax = Math.max(res.USL + 4, res.max + 2);

    const nBins = 13;
    const bMin = Math.min(res.min, res.LSL + 1);
    const bMax = Math.max(res.max, res.USL - 1);
    const bw = (bMax - bMin) / nBins || 1;
    const counts = new Array(nBins).fill(0);
    res.allValues.forEach((v) => {
      let idx = Math.floor((v - bMin) / bw);
      if (idx < 0) idx = 0;
      if (idx >= nBins) idx = nBins - 1;
      counts[idx]++;
    });
    const dens = counts.map((c) => c / (res.N * bw));
    const yMax = Math.max(...dens, S.normPdf(res.mean, res.mean, res.sd)) * 1.18;

    const ax = drawAxes(ctx, pad, w, h, xMin, xMax, 0, yMax, "Отклонение от идеала 90,000 мм, мкм", "Доля деталей", 6, 4);

    for (let i = 0; i < nBins; i++) {
      const x0 = bMin + i * bw;
      const px0 = ax.sx(x0), px1 = ax.sx(x0 + bw);
      const py = ax.sy(dens[i]), py0 = ax.sy(0);
      ctx.fillStyle = "#dbeafe";
      ctx.strokeStyle = "#3b82f6";
      ctx.lineWidth = 1;
      ctx.fillRect(px0, py, Math.max(1, px1 - px0), py0 - py);
      ctx.strokeRect(px0, py, Math.max(1, px1 - px0), py0 - py);
    }

    ctx.strokeStyle = "#0f213a";
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    for (let k = 0; k <= 120; k++) {
      const xv = xMin + ((xMax - xMin) * k) / 120;
      const yv = S.normPdf(xv, res.mean, res.sd);
      if (k === 0) ctx.moveTo(ax.sx(xv), ax.sy(yv));
      else ctx.lineTo(ax.sx(xv), ax.sy(yv));
    }
    ctx.stroke();

    [res.LSL, res.USL].forEach((lim) => {
      ctx.save();
      ctx.strokeStyle = "#e03131";
      ctx.setLineDash([6, 4]);
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(ax.sx(lim), pad.t);
      ctx.lineTo(ax.sx(lim), pad.t + ax.plotH);
      ctx.stroke();
      ctx.restore();
    });
  }

  // =========================================================================
  // 2. ПРОЧНОСТЬ СВАРКИ КАБИНЫ
  // =========================================================================
  function updateWeldPreviewOnly() {
    const I0 = parseFloat(document.getElementById("rngWeldCurrent").value) || 9.8;
    const wearPct = parseFloat(document.getElementById("rngWeldWear").value) || 0;
    document.getElementById("valWeldCurrent").textContent = fmt(I0, 1) + " кА";
    document.getElementById("valWeldWear").textContent =
      wearPct === 0 ? "Новый (0 %)" : (wearPct < 50 ? `Слегка сношен (${wearPct} %)` : `Сильно расплющен (${wearPct} %)`);

    const effI = I0 - wearPct * 0.011;
    const dMm = I0 > 11.5 ? 4.3 : Math.max(3.2, Math.min(6.6, 1.3 + 0.43 * effI));
    const core = document.getElementById("weldNuggetCore");
    core.style.width = Math.round(dMm * 6.5) + "px";
    core.style.height = Math.round(dMm * 3.4) + "px";
    core.style.background = I0 > 11.5
      ? "radial-gradient(circle, #ef4444 0%, #991b1b 80%)"
      : "radial-gradient(circle, #fb923c 0%, #ea580c 70%, #9a3412 100%)";

    document.getElementById("lblNuggetMm").textContent = "~" + fmt(dMm, 1) + " мм";
    document.getElementById("lblNuggetNote").textContent =
      I0 > 11.5
        ? "Слишком горячо! Металл выплёскивается наружу"
        : (wearPct >= 50 ? "Жало расплющилось — металл прогревается хуже" : "Хороший прогрев металла");
  }

  function simulateWeldPullTest() {
    const I0 = parseFloat(document.getElementById("rngWeldCurrent").value) || 9.8;
    const wearPct = parseFloat(document.getElementById("rngWeldWear").value) || 0;
    let fSim;
    if (I0 > 11.5) {
      fSim = 0.75 + 0.76 * 11.4 - (I0 - 11.5) * 1.9 + randNorm(0, 0.35);
    } else {
      const wearLoss = (wearPct / 100) * 0.88;
      fSim = 0.75 + 0.763 * I0 - wearLoss + randNorm(0, 0.21);
    }
    fSim = Number(Math.max(4.5, fSim).toFixed(2));
    state.testedPoint = { I: I0, F: fSim };
    state.testedHistory.push({ I: I0, F: fSim });
    if (state.testedHistory.length > 12) state.testedHistory.shift();
    renderWeld();
  }

  function renderWeld() {
    updateWeldPreviewOnly();
    const pt = state.testedPoint;
    constwearVal = parseFloat(document.getElementById("rngWeldWear").value) || 0;
    const res = S.analyzeRegression(state.weldI, state.weldF, {
      I0: pt.I,
      F_min: 6.80,
      confLevel: 0.95,
      F_actual: pt.F
    });
    state.cache.weld = { res, pt, wearPct: constwearVal };

    document.getElementById("kpiWeldLast").textContent = `${fmt(pt.F, 2)} кН`;
    document.getElementById("kpiWeldCorridor").textContent = `Норма при ${fmt(pt.I, 1)} кА: ${fmt(res.piSingle0[0], 2)}…${fmt(res.piSingle0[1], 2)} кН`;
    document.getElementById("kpiWeldImin").textContent = `${fmt(res.I_min_pi, 2)} кА`;
    document.getElementById("kpiWeldR2").textContent = `${fmt(res.R2 * 100, 1)} %`;
    document.getElementById("kpiWeldCount").textContent = `Проверено ${res.N} образцов`;

    const sBox = document.getElementById("weldStatusBox");
    if (pt.I > 11.5) {
      sBox.className = "status-pill-box danger";
      sBox.innerHTML = `<strong>💥 Пережог металла (${fmt(pt.I, 1)} кА)!</strong>При токе выше 11,5 кА расплав вылетает брызгами из-под клещей, и шов теряет прочность (${fmt(pt.F, 2)} кН). Убавь ток до 9–10,5 кА.`;
    } else if (pt.F < 6.80) {
      sBox.className = "status-pill-box danger";
      sBox.innerHTML = `<strong>❌ Слишком слабая сварка (${fmt(pt.F, 2)} кН при норме от 6,80 кН)!</strong>Листы кабины могут разойтись от тряски на дороге. Поставь ток не ниже ${fmt(res.I_min_pi, 2)} кА и проверь чистоту электрода.`;
    } else if (pt.F < res.piSingle0[0]) {
      sBox.className = "status-pill-box warn";
      sBox.innerHTML = `<strong>🔧 Пора зачистить электрод (${fmt(pt.F, 2)} кН ниже обычных ${fmt(res.piSingle0[0], 2)} кН)!</strong>Сварка пока держит минимальную норму 6,80 кН, но для тока ${fmt(pt.I, 1)} кА шов подозрительно слабый: медное жало сплющилось.`;
    } else {
      sBox.className = "status-pill-box ok";
      sBox.innerHTML = `<strong>✅ Крепкая и надёжная точка (${fmt(pt.F, 2)} кН)!</strong>Шов легко выдержал проверку и попал точно в расчётный коридор исправного сварочного поста.`;
    }

    document.getElementById("tblWeldDetails").innerHTML = `
      <tr><td>Формула зависимости прочности от тока</td><td class="num">F = ${fmt(res.b0, 3)} + ${fmt(res.b1, 3)}·I</td></tr>
      <tr><td>Ток по среднему (риск 50 %) / с запасом 95 %</td><td class="num">${fmt(res.I_min_mean, 2)} кА / <strong>${fmt(res.I_min_pi, 2)} кА</strong></td></tr>
      <tr><td>Средняя ошибка прогноза sₑ</td><td class="num">${fmt(res.s_e, 3)} кН (R² = ${fmt(res.R2, 3)})</td></tr>
      <tr><td>Проверка остатков (Шапиро – Уилк)</td><td class="num">W = ${fmt(res.normRes.W, 3)}; p = ${fmtP(res.normRes.p)}</td></tr>
      <tr><td>Постоянство разброса (Бройш – Паган)</td><td class="num">LM = ${fmt(res.bp_LM, 2)}; p = ${fmtP(res.bp_p)}</td></tr>
    `;

    drawWeldChart(res);
    drawWeldResiduals(res);
  }

  let constwearVal = 0;

  function drawWeldChart(res) {
    const { ctx, w, h } = prepCanvas("cvWeldReg");
    const pad = { l: 48, r: 18, t: 18, b: 38 };
    const xMin = 7.1, xMax = 12.3;
    const yMin = Math.min(5.2, res.F_actual - 0.4);
    const yMax = Math.max(10.3, res.F_actual + 0.4);
    const ax = drawAxes(ctx, pad, w, h, xMin, xMax, yMin, yMax, "Сила сварочного тока, кА", "Нагрузка разрыва точки, кН", 8, 5);
    weldPlotTransform = ax;

    const xExp = ax.sx(11.5);
    ctx.fillStyle = "rgba(224, 49, 49, 0.07)";
    ctx.fillRect(xExp, pad.t, w - pad.r - xExp, ax.plotH);

    ctx.fillStyle = "rgba(0, 87, 184, 0.09)";
    ctx.beginPath();
    const steps = 60;
    for (let k = 0; k <= steps; k++) {
      const gx = 7.5 + (4.0 * k) / steps;
      const hw = res.tCrit * res.s_e * Math.sqrt(1 + 1 / res.N + Math.pow(gx - res.mI, 2) / res.Sxx);
      const gy = res.b0 + res.b1 * gx + hw;
      if (k === 0) ctx.moveTo(ax.sx(gx), ax.sy(gy));
      else ctx.lineTo(ax.sx(gx), ax.sy(gy));
    }
    for (let k = steps; k >= 0; k--) {
      const gx = 7.5 + (4.0 * k) / steps;
      const hw = res.tCrit * res.s_e * Math.sqrt(1 + 1 / res.N + Math.pow(gx - res.mI, 2) / res.Sxx);
      const gy = res.b0 + res.b1 * gx - hw;
      ctx.lineTo(ax.sx(gx), ax.sy(gy));
    }
    ctx.closePath();
    ctx.fill();

    ctx.save();
    ctx.strokeStyle = "#e03131";
    ctx.setLineDash([5, 4]);
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(pad.l, ax.sy(res.F_min));
    ctx.lineTo(w - pad.r, ax.sy(res.F_min));
    ctx.stroke();
    ctx.fillStyle = "#e03131";
    ctx.font = '600 11px "Segoe UI", sans-serif';
    ctx.textAlign = "left";
    ctx.fillText("Минимальная норма прочности 6,80 кН", pad.l + 6, ax.sy(res.F_min) - 14);
    ctx.restore();

    [-1, 1].forEach((sgn) => {
      ctx.save();
      ctx.strokeStyle = "#0057b8";
      ctx.setLineDash([5, 4]);
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      for (let k = 0; k <= steps; k++) {
        const gx = 7.5 + (4.0 * k) / steps;
        const hw = res.tCrit * res.s_e * Math.sqrt(1 + 1 / res.N + Math.pow(gx - res.mI, 2) / res.Sxx);
        const gy = res.b0 + res.b1 * gx + sgn * hw;
        if (k === 0) ctx.moveTo(ax.sx(gx), ax.sy(gy));
        else ctx.lineTo(ax.sx(gx), ax.sy(gy));
      }
      ctx.stroke();
      ctx.restore();
    });

    ctx.strokeStyle = "#0f213a";
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.moveTo(ax.sx(7.5), ax.sy(res.b0 + res.b1 * 7.5));
    ctx.lineTo(ax.sx(11.5), ax.sy(res.b0 + res.b1 * 11.5));
    ctx.stroke();

    ctx.fillStyle = "rgba(30, 41, 59, 0.52)";
    for (let i = 0; i < state.weldI.length; i++) {
      ctx.beginPath();
      ctx.arc(ax.sx(state.weldI[i]), ax.sy(state.weldF[i]), 2.7, 0, 2 * Math.PI);
      ctx.fill();
    }

    if (res.I_min_pi) {
      ctx.save();
      ctx.strokeStyle = "#0ca678";
      ctx.setLineDash([3, 3]);
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(ax.sx(res.I_min_pi), pad.t);
      ctx.lineTo(ax.sx(res.I_min_pi), pad.t + ax.plotH);
      ctx.stroke();
      ctx.fillStyle = "#087f5b";
      ctx.font = '700 11px "Segoe UI", sans-serif';
      ctx.fillText(`Безопасно от ${fmt(res.I_min_pi, 2)} кА`, ax.sx(res.I_min_pi) + 4, pad.t + 6);
      ctx.restore();
    }

    state.testedHistory.forEach((hPt) => {
      ctx.fillStyle = "rgba(217, 119, 6, 0.42)";
      ctx.beginPath();
      ctx.arc(ax.sx(hPt.I), ax.sy(hPt.F), 4.0, 0, 2 * Math.PI);
      ctx.fill();
    });

    const px = ax.sx(state.testedPoint.I);
    const py = ax.sy(state.testedPoint.F);
    const bad = state.testedPoint.I > 11.5 || state.testedPoint.F < 6.80;
    const worn = !bad && state.testedPoint.F < res.piSingle0[0];
    ctx.fillStyle = bad ? "#e03131" : (worn ? "#d97706" : "#0ca678");
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(px, py - 8);
    ctx.lineTo(px + 8, py);
    ctx.lineTo(px, py + 8);
    ctx.lineTo(px - 8, py);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  function drawWeldResiduals(res) {
    const el = document.getElementById("cvWeldResid");
    if (!el || el.offsetParent === null) return;
    const { ctx, w, h } = prepCanvas("cvWeldResid");
    const pad = { l: 46, r: 14, t: 12, b: 32 };
    const xMin = Math.min(...res.fitted) - 0.1;
    const xMax = Math.max(...res.fitted) + 0.1;
    const mAbs = Math.max(0.65, ...res.resid.map(Math.abs)) * 1.15;
    const ax = drawAxes(ctx, pad, w, h, xMin, xMax, -mAbs, mAbs, "Ожидаемая прочность, кН", "Отклонение, кН", 5, 4);

    ctx.strokeStyle = "#0f213a";
    ctx.beginPath();
    ctx.moveTo(pad.l, ax.sy(0));
    ctx.lineTo(w - pad.r, ax.sy(0));
    ctx.stroke();

    ctx.fillStyle = "#0057b8";
    res.resid.forEach((e, i) => {
      ctx.beginPath();
      ctx.arc(ax.sx(res.fitted[i]), ax.sy(e), 2.5, 0, 2 * Math.PI);
      ctx.fill();
    });
  }

  // =========================================================================
  // 3. СКЛАД ЗАПЧАСТЕЙ
  // =========================================================================
  function simulateNew48Months() {
    const withSpikes = document.getElementById("chkZipChangeover").checked;
    const newCounts = [];
    const newInter = [];
    for (let m = 0; m < 48; m++) {
      let rate = 1.78;
      if (withSpikes) {
        const isPeak = (m >= 24 && m <= 31) || m === 7 || m === 41;
        rate = isPeak ? 3.05 : 1.38;
      }
      const c = randPoisson(rate);
      newCounts.push(c);
      for (let j = 0; j < c; j++) {
        newInter.push(Math.max(4, Number((-(330 / Math.max(0.5, rate)) * Math.log(Math.max(1e-6, Math.random()))).toFixed(1))));
      }
    }
    state.zipCounts = newCounts;
    if (newInter.length >= 5) state.zipInterTimes = newInter;
    renderZip();
  }

  function renderZip() {
    const stock = parseInt(document.getElementById("rngZipStock").value, 10) || 4;
    document.getElementById("valZipStock").textContent = `${stock} шт.`;

    const res = S.analyzeReliability(state.zipCounts, state.zipInterTimes, {
      hoursPerMonth: 330,
      weekHours: 80,
      targetCoverage: 0.95
    });

    const okMonths = state.zipCounts.filter((c) => c <= stock).length;
    const failMonths = 48 - okMonths;
    const okPct = (okMonths / 48) * 100;
    state.cache.zip = { res, stock, okMonths, failMonths, okPct };

    document.getElementById("kpiZipOkMonths").textContent = `${okMonths} из 48 (${fmt(okPct, 1)} %)`;
    document.getElementById("kpiZipOkMonths").style.color = okPct >= 95 ? "#0ca678" : (okPct >= 88 ? "#d97706" : "#e03131");
    document.getElementById("kpiZipShortages").textContent = `${failMonths} мес.`;
    document.getElementById("kpiZipT0").textContent = `${fmt(res.T0, 1)} ч`;
    document.getElementById("kpiZipWeekProb").textContent = `Шанс недели без поломок: ${Math.round(res.R_week * 100)} %`;

    const grid = document.getElementById("zipCalendarGrid");
    grid.innerHTML = state.zipCounts.map((c, idx) => {
      const cls = c > stock ? "fail" : (c === stock ? "tight" : "ok");
      return `<div class="month-cell ${cls}" data-m="${idx}" title="Месяц № ${idx + 1}: поломок — ${c}, на складе — ${stock} шт. Нажми, чтобы изменить!">${c} пол.<span>мес. ${idx + 1}</span></div>`;
    }).join("");

    grid.querySelectorAll(".month-cell").forEach((cell) => {
      cell.addEventListener("click", () => {
        const mi = parseInt(cell.dataset.m, 10);
        state.zipCounts[mi] = (state.zipCounts[mi] + 1) % 8;
        renderZip();
      });
    });

    const zBox = document.getElementById("zipStatusBox");
    if (failMonths === 0 && stock >= 6) {
      zBox.className = "status-pill-box ok";
      zBox.innerHTML = `<strong>📦 Простоев нет, но куплено лишнее (${stock} шт.)</strong>Конвейер ни разу не встал, но лишние запчасти зря замораживают деньги завода. Попробуй поставить 5 штук!`;
    } else if (okPct >= 95) {
      zBox.className = "status-pill-box ok";
      zBox.innerHTML = `<strong>✅ Золотая середина найдена (${stock} шт. в месяц)!</strong>Запчастей хватило в ${fmt(okPct, 1)} % всех месяцев — конвейер защищён от простоев без переплаты за лишний склад.`;
    } else {
      zBox.className = "status-pill-box danger";
      zBox.innerHTML = `<strong>🚨 Запчастей не хватило в ${failMonths} мес. из 48!</strong>При запасе ${stock} шт. цех защищён лишь на ${fmt(okPct, 1)} %. Когда завод перестраивает линию под новую модель, поломки идут кучно — подними запас до 5 штук!`;
    }

    document.getElementById("tblZipDetails").innerHTML = `
      <tr><td>Всего поломок / в среднем за месяц</td><td class="num">${res.nFailures} шт. / ${fmt(res.lambda, 2)} шт.</td></tr>
      <tr><td>Согласие с формулой Пуассона (χ²)</td><td class="num">χ² = ${fmt(res.chi2Gof, 2)}; p = ${fmtP(res.pGof)}</td></tr>
      <tr><td>Показатель кучности поломок (I = s²/x̄)</td><td class="num"><strong>${fmt(res.dispIdx, 2)}</strong> (p = ${fmtP(res.pDisp)})</td></tr>
      <tr><td>Обеспеченность при ${stock} шт. (Формула / Факт)</td><td class="num">${fmt(S.poissonCdf(stock, res.lambda) * 100, 1)} % / ${fmt(okPct, 1)} %</td></tr>
    `;

    drawZipBars(res);
    drawZipCdf(res);
  }

  function drawZipBars(res) {
    const { ctx, w, h } = prepCanvas("cvZipBars");
    const pad = { l: 44, r: 18, t: 22, b: 36 };
    const maxK = Math.max(6, ...state.zipCounts);
    const obs = [], exp = [];
    for (let k = 0; k <= maxK; k++) {
      obs.push(state.zipCounts.filter((c) => c === k).length);
      exp.push(res.M * S.poissonPmf(k, res.lambda));
    }
    const yMax = Math.max(...obs, ...exp) * 1.2;
    const ax = drawAxes(ctx, pad, w, h, -0.6, maxK + 0.6, 0, yMax, "Поломок за один месяц", "Сколько было таких месяцев", 0, 4);

    const stepW = ax.plotW / (maxK + 1.2);
    const bw = Math.min(18, stepW * 0.35);
    ctx.font = '11px "Segoe UI", sans-serif';
    ctx.textAlign = "center";

    for (let k = 0; k <= maxK; k++) {
      const cx = ax.sx(k);
      ctx.fillStyle = "#5c6f87";
      ctx.fillText(String(k), cx, pad.t + ax.plotH + 6);

      const py0 = ax.sy(0);
      const pyObs = ax.sy(obs[k]);
      ctx.fillStyle = "#0057b8";
      ctx.fillRect(cx - bw - 1, pyObs, bw, py0 - pyObs);

      const pyExp = ax.sy(exp[k]);
      ctx.fillStyle = "#e2e8f0";
      ctx.strokeStyle = "#334155";
      ctx.lineWidth = 1;
      ctx.fillRect(cx + 1, pyExp, bw, py0 - pyExp);
      ctx.strokeRect(cx + 1, pyExp, bw, py0 - pyExp);
    }

    ctx.textAlign = "left";
    ctx.font = '600 11px "Segoe UI", sans-serif';
    ctx.fillStyle = "#0057b8";
    ctx.fillText("■ Как было в цехе", w - 225, 6);
    ctx.fillStyle = "#475569";
    ctx.fillText("□ По ровной формуле", w - 115, 6);
  }

  function drawZipCdf(res) {
    const el = document.getElementById("cvZipCdf");
    if (!el || el.offsetParent === null) return;
    const { ctx, w, h } = prepCanvas("cvZipCdf");
    const pad = { l: 44, r: 14, t: 12, b: 32 };
    const xMax = Math.max(...res.tSorted) * 1.05;
    const ax = drawAxes(ctx, pad, w, h, 0, xMax, 0, 1.02, "Часов между поломками", "Доля отказов", 5, 4);

    ctx.save();
    ctx.strokeStyle = "#e03131";
    ctx.setLineDash([5, 4]);
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    for (let k = 0; k <= 100; k++) {
      const tx = (xMax * k) / 100;
      const fy = 1 - Math.exp(-tx / res.T0);
      if (k === 0) ctx.moveTo(ax.sx(tx), ax.sy(fy));
      else ctx.lineTo(ax.sx(tx), ax.sy(fy));
    }
    ctx.stroke();
    ctx.restore();

    ctx.strokeStyle = "#0057b8";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    let pyPrev = 0;
    ctx.moveTo(ax.sx(0), ax.sy(0));
    res.tSorted.forEach((tv, i) => {
      const ny = (i + 1) / res.tSorted.length;
      ctx.lineTo(ax.sx(tv), ax.sy(pyPrev));
      ctx.lineTo(ax.sx(tv), ax.sy(ny));
      pyPrev = ny;
    });
    ctx.stroke();
  }

  // =========================================================================
  // 4. ЗАКАЛКА ШЕСТЕРЁН В ПЕЧИ
  // =========================================================================
  function run100MonteCarlo(nPerBatch, trueDelta, s1 = 14.18, s2 = 7.14) {
    const outcomes = [];
    let wins = 0;
    for (let t = 0; t < 100; t++) {
      const g1 = [], g2 = [];
      for (let i = 0; i < nPerBatch; i++) {
        g1.push(randNorm(45.7, s1));
        g2.push(randNorm(45.7 - trueDelta, s2));
      }
      const m1 = S.mean(g1), m2 = S.mean(g2);
      const v1 = Math.pow(S.sd(g1, 1), 2) / nPerBatch;
      const v2 = Math.pow(S.sd(g2, 1), 2) / nPerBatch;
      const tStat = (m1 - m2) / Math.sqrt(v1 + v2);
      const df = Math.pow(v1 + v2, 2) / ((v1 * v1 + v2 * v2) / (nPerBatch - 1));
      const pTwoSided = 2 * (1 - S.tCdf(Math.abs(tStat), df));
      const detected = pTwoSided < 0.05 && m2 < m1;
      if (detected) wins++;
      outcomes.push(detected);
    }
    state.mcOutcomes = outcomes;
    return wins;
  }

  function renderGears(triggerNewMC = false) {
    const nSim = parseInt(document.getElementById("rngGearsN").value, 10) || 25;
    const delta = parseFloat(document.getElementById("rngGearsDelta").value) || 4.0;
    document.getElementById("valGearsN").textContent = `${nSim} шт.`;
    document.getElementById("valGearsDelta").textContent = `${fmt(delta, 1)} мкм`;

    const baseAB = S.analyzeABTest(state.gearsBefore, state.gearsAfter, {
      alpha: 0.05,
      targetPower: 0.80,
      targetDelta: delta
    });

    const theoPower = S.calcTwoSamplePower(delta, baseAB.sPool, nSim, 0.05);
    if (triggerNewMC || state.mcOutcomes.length !== 100) {
      run100MonteCarlo(nSim, delta, baseAB.s1, baseAB.s2);
    }
    const wins = state.mcOutcomes.filter(Boolean).length;
    state.cache.gears = { baseAB, nSim, delta, theoPower, wins };

    document.getElementById("lblMcScore").textContent = `${wins} из 100`;
    document.getElementById("gearsMcGrid").innerHTML = state.mcOutcomes
      .map((ok, i) => `<div class="mc-dot ${ok ? "detected" : "missed"}" title="Проверка № ${i + 1}: ${ok ? "польза ремонта доказана!" : "улучшение списали на случайность"}"></div>`)
      .join("");

    document.getElementById("kpiGearsPower").textContent = `${fmt(theoPower * 100, 1)} %`;
    document.getElementById("kpiGearsPower").style.color = theoPower >= 0.80 ? "#0ca678" : "#d97706";
    document.getElementById("kpiGearsNeeded").textContent = `${baseAB.nNeeded} шт.`;
    document.getElementById("homeBadgeGears").textContent = `Для проверки нужно ${baseAB.nNeeded} шт.`;

    const gBox = document.getElementById("gearsStatusBox");
    if (theoPower >= 0.80) {
      gBox.className = "status-pill-box ok";
      gBox.innerHTML = `<strong>✅ Партии по ${nSim} шт. полностью хватает!</strong>В ${wins} проверках из 100 комиссия чётко видит, что печь стала работать лучше. Теперь полезную настройку точно примут в работу!`;
    } else {
      gBox.className = "status-pill-box warn";
      gBox.innerHTML = `<strong>⚠️ ${nSim} деталей — это слишком мало!</strong>Печь на самом деле стала меньше гнуть металл на ${fmt(delta, 1)} мкм, но на малой пробе в ${100 - wins} случаях из 100 это спишут на простое везение. Возьми по ${baseAB.nNeeded} шт.!`;
    }

    document.getElementById("tblGearsDetails").innerHTML = `
      <tr><td>Неровность до ремонта / после ремонта</td><td class="num">${fmt(baseAB.m1, 2)} ± ${fmt(baseAB.s1, 2)} мкм → ${fmt(baseAB.m2, 2)} ± ${fmt(baseAB.s2, 2)} мкм</td></tr>
      <tr><td>Сжатие разброса (критерий Левена)</td><td class="num">F = ${fmt(baseAB.levene.F, 2)}; <strong>p = ${fmtP(baseAB.levene.p)}</strong> (детали вдвое стабильнее!)</td></tr>
      <tr><td>Проверка сдвига среднего (критерий Уэлча)</td><td class="num">t = ${fmt(baseAB.welch.t, 2)}; p = ${fmtP(baseAB.welch.p)}</td></tr>
      <tr><td>Ранговая проверка Манна – Уитни</td><td class="num">U = ${Math.round(baseAB.mw.U)}; p = ${fmtP(baseAB.mw.p)}</td></tr>
    `;

    drawGearsPower(baseAB, nSim, delta);
    drawGearsBox();
  }

  function drawGearsPower(baseAB, nSim, delta) {
    const { ctx, w, h } = prepCanvas("cvGearsPower");
    const pad = { l: 46, r: 16, t: 22, b: 38 };
    const xMax = Math.max(12, delta * 2.2);
    const ax = drawAxes(ctx, pad, w, h, 0, xMax, 0, 1.02, "На сколько улучшилась печь, мкм", "Шанс доказать (от 0 до 1)", 6, 5);

    ctx.save();
    ctx.strokeStyle = "#e03131";
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(pad.l, ax.sy(0.8));
    ctx.lineTo(w - pad.r, ax.sy(0.8));
    ctx.stroke();
    ctx.fillStyle = "#e03131";
    ctx.font = '600 10.5px "Segoe UI", sans-serif';
    ctx.textAlign = "right";
    ctx.fillText("Надёжный порог 80 %", w - pad.r - 4, ax.sy(0.8) - 13);
    ctx.restore();

    ctx.strokeStyle = "#0057b8";
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    for (let k = 0; k <= 60; k++) {
      const dx = (xMax * k) / 60;
      const pw = S.calcTwoSamplePower(dx, baseAB.sPool, nSim, 0.05);
      if (k === 0) ctx.moveTo(ax.sx(dx), ax.sy(pw));
      else ctx.lineTo(ax.sx(dx), ax.sy(pw));
    }
    ctx.stroke();

    if (nSim !== 25) {
      ctx.save();
      ctx.strokeStyle = "#94a3b8";
      ctx.setLineDash([4, 4]);
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      for (let k = 0; k <= 60; k++) {
        const dx = (xMax * k) / 60;
        const pw = S.calcTwoSamplePower(dx, baseAB.sPool, 25, 0.05);
        if (k === 0) ctx.moveTo(ax.sx(dx), ax.sy(pw));
        else ctx.lineTo(ax.sx(dx), ax.sy(pw));
      }
      ctx.stroke();
      ctx.restore();
    }

    const curP = S.calcTwoSamplePower(delta, baseAB.sPool, nSim, 0.05);
    ctx.fillStyle = curP >= 0.8 ? "#0ca678" : "#d97706";
    ctx.beginPath();
    ctx.arc(ax.sx(delta), ax.sy(curP), 5.5, 0, 2 * Math.PI);
    ctx.fill();

    ctx.font = '600 11px "Segoe UI", sans-serif';
    ctx.textAlign = "left";
    ctx.fillStyle = "#0057b8";
    ctx.fillText(`— Партия по ${nSim} шт.`, pad.l + 4, 6);
  }

  function drawGearsBox() {
    const { ctx, w, h } = prepCanvas("cvGearsBox");
    const pad = { l: 46, r: 16, t: 18, b: 38 };
    const all = state.gearsBefore.concat(state.gearsAfter);
    const yMin = Math.min(...all) - 4;
    const yMax = Math.max(...all) + 4;
    const ax = drawAxes(ctx, pad, w, h, 0.3, 2.7, yMin, yMax, "", "Неровность шестерни, мкм", 0, 5);

    ctx.fillStyle = "#142235";
    ctx.font = '600 11.5px "Segoe UI", sans-serif';
    ctx.textAlign = "center";
    ctx.fillText("До ремонта", ax.sx(1), pad.t + ax.plotH + 10);
    ctx.fillText("После ремонта", ax.sx(2), pad.t + ax.plotH + 10);

    function drawBox(arr, xVal, fillCol, strokeCol) {
      const s = arr.slice().sort((a, b) => a - b);
      const q1 = s[Math.floor((s.length - 1) * 0.25)];
      const med = S.median(s);
      const q3 = s[Math.floor((s.length - 1) * 0.75)];
      const lo = s[0], hi = s[s.length - 1];
      const cx = ax.sx(xVal);
      const bw = 48;

      ctx.strokeStyle = strokeCol;
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(cx, ax.sy(lo));
      ctx.lineTo(cx, ax.sy(q1));
      ctx.moveTo(cx, ax.sy(q3));
      ctx.lineTo(cx, ax.sy(hi));
      ctx.moveTo(cx - 12, ax.sy(lo));
      ctx.lineTo(cx + 12, ax.sy(lo));
      ctx.moveTo(cx - 12, ax.sy(hi));
      ctx.lineTo(cx + 12, ax.sy(hi));
      ctx.stroke();

      ctx.fillStyle = fillCol;
      ctx.fillRect(cx - bw / 2, ax.sy(q3), bw, ax.sy(q1) - ax.sy(q3));
      ctx.strokeRect(cx - bw / 2, ax.sy(q3), bw, ax.sy(q1) - ax.sy(q3));

      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(cx - bw / 2, ax.sy(med));
      ctx.lineTo(cx + bw / 2, ax.sy(med));
      ctx.stroke();

      ctx.fillStyle = strokeCol;
      arr.forEach((v, idx) => {
        const jit = (((idx * 29) % 15) - 7) * 0.9;
        ctx.beginPath();
        ctx.arc(cx + bw / 2 + 14 + jit, ax.sy(v), 2.4, 0, 2 * Math.PI);
        ctx.fill();
      });
    }

    drawBox(state.gearsBefore, 1, "rgba(0, 87, 184, 0.15)", "#0057b8");
    drawBox(state.gearsAfter, 2, "rgba(12, 166, 120, 0.18)", "#0ca678");
  }

  // =========================================================================
  // ФОРМИРОВАНИЕ ПОНЯТНОГО ТЕКСТОВОГО ОТЧЁТА (.TXT)
  // =========================================================================
  function generateReadableTxtReport() {
    const now = new Date();
    const dateStr = now.toLocaleDateString("ru-RU") + " " + now.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });

    const c = state.cache.cnc;
    const w = state.cache.weld;
    const z = state.cache.zip;
    const g = state.cache.gears;

    const curCap = c.res.capAfter || c.res.capTotal;
    const cncStateText = (c.res.out3SigmaX.length || c.res.run8Shifts.length)
      ? `Обнаружено скрытое смещение резца (средний размер после 19-й смены ушёл на ${fmt(curCap.mean, 2, true)} мкм от идеала). Хотя все проверенные детали пока уложились в допуск ±${fmt(c.tol, 0)} мкм, серия из 8 смен подряд выше нормы предупреждает о скором браке.`
      : `Настройка станка выровнена около центра (среднее отклонение ${fmt(curCap.mean, 2, true)} мкм при допуске ±${fmt(c.tol, 0)} мкм), систематического ухода резца нет.`;

    let weldStateText;
    if (w.pt.I > 11.5) {
      weldStateText = `Выбран слишком высокий ток (${fmt(w.pt.I, 1)} кА): металл перегревается и выплёскивается, из-за чего точка выдержала ${fmt(w.pt.F, 2)} кН. Рекомендуется работать в диапазоне 8,6–10,5 кА.`;
    } else if (w.pt.F < 6.80) {
      weldStateText = `Испытанный образец при токе ${fmt(w.pt.I, 1)} кА порвался при нагрузке ${fmt(w.pt.F, 2)} кН — это ниже заводской нормы прочности 6,80 кН. Такой шов ненадёжен.`;
    } else if (w.pt.F < w.res.piSingle0[0]) {
      weldStateText = `Образец выдержал ${fmt(w.pt.F, 2)} кН (выше минимума 6,80 кН), но оказался слабее обычного коридора (${fmt(w.res.piSingle0[0], 2)}…${fmt(w.res.piSingle0[1], 2)} кН) для тока ${fmt(w.pt.I, 1)} кА. Это верный признак того, что медный электрод сплющился и его пора зачистить.`;
    } else {
      weldStateText = `При токе ${fmt(w.pt.I, 1)} кА сварная точка выдержала ${fmt(w.pt.F, 2)} кН — это отличный результат внутри нормального коридора (${fmt(w.res.piSingle0[0], 2)}…${fmt(w.res.piSingle0[1], 2)} кН) и заметно выше минимального порога 6,80 кН.`;
    }

    const lines = [
      "========================================================================",
      "ОТЧЁТ О ПРОВЕДЁННОМ ИССЛЕДОВАНИИ И МОДЕЛИРОВАНИИ НА СТЕНДЕ ОАО «МАЗ»",
      "========================================================================",
      `Дата формирования: ${dateStr}`,
      "Авторы работы: Азарко А.А., Ермалюгин Д.С., Бондаренко З.Д., Хацкевич А.Д.",
      "Учебное заведение: БНТУ, ФИТР, группа 10702325",
      "Предприятие (объект исследования): ОАО «МАЗ» – управляющая компания холдинга «БЕЛАВТОМАЗ»",
      "",
      "О ЧЁМ ЭТА РАБОТА ПРОСТЫМИ СЛОВАМИ:",
      "На автомобильном заводе нельзя проверять качество «на глаз»: размеры деталей,",
      "крепкость сварки и поломки станков всегда немного колеблются от случая к случаю.",
      "В этом отчёте собраны итоги проверки четырёх производственных участков завода",
      "с помощью методов теории вероятностей и математической статистики.",
      "",
      "------------------------------------------------------------------------",
      "1. УЧАСТОК МЕХАНООБРАБОТКИ (ТОКАРНЫЙ СТАНОК С ЧПУ)",
      "------------------------------------------------------------------------",
      "Что проверяли: вытачивание стальной посадочной оси колеса диаметром ровно 90,000 мм.",
      `Заданные вами настройки: разрешённая погрешность ±${fmt(c.tol, 0)} мкм, поправка резца ${fmt(c.offset, 1, true)} мкм.`,
      `Объём проверки: ${state.shifts.length} рабочих смен (${c.res.N} деталей).`,
      "",
      "Понятный итог:",
      cncStateText,
      `• Текущий запас точности станка (индекс Cpk): ${fmt(curCap.Cpk, 2)} (в автопроме стремятся к 1,33 и выше).`,
      `• Ожидаемый риск брака при такой работе: около ${Math.round(curCap.ppm)} деталей на 1 миллион штук.`,
      `• Что делать мастеру: выставить резец в ноль и следить, чтобы собственный разброс станка не превышал ${fmt(c.res.sigmaMaxForTarget, 2)} мкм.`,
      "",
      "------------------------------------------------------------------------",
      "2. УЧАСТОК СБОРКИ КАБИН (ТОЧЕЧНАЯ СВАРКА СТАЛЬНЫХ ЛИСТОВ)",
      "------------------------------------------------------------------------",
      "Что проверяли: при какой силе тока сварная точка гарантированно удержит листы кабины",
      "толщиной 1,2 + 1,2 мм (по норме точка должна держать на разрыв не меньше 6,80 кН).",
      `Ваш последний опыт на стенде: ток ${fmt(w.pt.I, 1)} кА, износ электрода ${w.wearPct} %, усилие разрыва ${fmt(w.pt.F, 2)} кН.`,
      "",
      "Понятный итог:",
      weldStateText,
      `• Главная находка: если смотреть только на среднюю линию, кажется, что хватит тока ${fmt(w.res.I_min_mean, 2)} кА,`,
      "  но тогда каждая вторая точка будет слабее нормы! Чтобы надёжными были минимум 95 % всех точек,",
      `  ток нельзя опускать ниже ${fmt(w.res.I_min_pi, 2)} кА.`,
      "",
      "------------------------------------------------------------------------",
      "3. СБОРОЧНО-СВАРОЧНЫЙ КОНВЕЙЕР (РАСЧЁТ СКЛАДА ЗАПЧАСТЕЙ)",
      "------------------------------------------------------------------------",
      "Что проверяли: журнал внеплановых поломок сварочных полуавтоматов и зажимов за 4 года (48 месяцев).",
      `Всего зафиксировано поломок: ${z.res.nFailures} шт. (в среднем ${fmt(z.res.lambda, 2)} поломки в месяц, или раз в ${fmt(z.res.T0, 1)} раб. ч).`,
      `Выбранный вами запас на складе: ${z.stock} комплекта(ов) запчастей на каждый месяц.`,
      "",
      "Понятный итог:",
      `• При запасе ${z.stock} шт. в месяц цех отработал без остановок ${z.okMonths} из 48 месяцев (${fmt(z.okPct, 1)} %).`,
      `• Остановок конвейера из-за пустого склада: ${z.failMonths} мес.`,
      "• Почему так вышло: в обычные месяцы хватает 3–4 запчастей, но когда цех перестраивают под выпуск",
      "  новой модели автобуса, поломки идут «пачками» до 5–6 раз в месяц. Поэтому на время переналадок",
      "  запас выгодно временно увеличивать до 5 комплектов.",
      "",
      "------------------------------------------------------------------------",
      "4. УЧАСТОК ЗАКАЛКИ ШЕСТЕРЁН В ПЕЧИ (СКОЛЬКО ДЕТАЛЕЙ НУЖНО ДЛЯ ПРОВЕРКИ)",
      "------------------------------------------------------------------------",
      "Что проверяли: после настройки печи шестерни заднего моста стало меньше коробить (на ~4 мкм),",
      "но когда проверили всего по 25 шестерён до и после ремонта, комиссия сочла разницу случайной.",
      `Ваши настройки проверки: по ${g.nSim} шестерён в партии при реальном улучшении печи на ${fmt(g.delta, 1)} мкм.`,
      "",
      "Понятный итог:",
      `• При партии в ${g.nSim} шт. шанс уверенно доказать пользу ремонта составляет ${fmt(g.theoPower * 100, 1)} %`,
      `  (в серии из 100 виртуальных проверок успех подтвердился ${g.wins} раз из 100).`,
      `• Чтобы комиссия гарантированно (с вероятностью 80 %) увидела улучшение в ${fmt(g.delta, 1)} мкм на фоне`,
      `  природного разброса металла, на испытание нужно брать не по 25, а минимум по ${g.baseAB.nNeeded} шестерён!`,
      "• При этом даже на 25 деталях удалось доказать другой важный плюс: после настройки печи",
      `  шестерни стали выходить вдвое более ровными друг относительно друга (разброс упал с ${fmt(g.baseAB.s1, 1)} до ${fmt(g.baseAB.s2, 1)} мкм).`,
      "",
      "========================================================================",
      "ОБЩИЙ ВЫВОД:",
      "Статистика на заводе нужна не ради сложных формул, а ради трёх конкретных вещей:",
      "1) поймать износ инструмента на станке и на сварке ещё ДО появления брака;",
      "2) держать на складе ровно столько запчастей, чтобы не встал конвейер;",
      "3) правильно выбирать размер опытной партии деталей, чтобы не забраковать хорошее улучшение.",
      "========================================================================"
    ];

    const blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/plain;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "Отчет_МАЗ_Лаборатория.txt";
    a.click();
  }

  // =========================================================================
  // НАВИГАЦИЯ И СОБЫТИЯ
  // =========================================================================
  let activeScreen = "home";

  function showScreen(name) {
    activeScreen = name;
    window.scrollTo({ top: 0, behavior: "instant" });
    document.querySelectorAll(".nav-pill").forEach((b) => {
      b.classList.toggle("active", b.dataset.screen === name);
    });
    document.querySelectorAll(".screen").forEach((s) => {
      s.classList.toggle("active", s.id === "screen-" + name);
    });
    window.requestAnimationFrame(() => {
      if (name === "cnc") renderCNC();
      else if (name === "weld") renderWeld();
      else if (name === "zip") renderZip();
      else if (name === "gears") renderGears(false);
    });
  }

  function bindUI() {
    document.querySelectorAll(".nav-pill").forEach((b) => {
      b.addEventListener("click", () => showScreen(b.dataset.screen));
    });
    document.querySelectorAll(".station-card").forEach((c) => {
      c.addEventListener("click", () => showScreen(c.dataset.goto));
    });

    document.getElementById("btnResetStudy").addEventListener("click", () => {
      initStudyState();
      renderCNC();
      renderWeld();
      renderZip();
      renderGears(true);
      if (activeScreen !== "home") showScreen(activeScreen);
    });

    document.getElementById("btnDownloadTxt").addEventListener("click", generateReadableTxtReport);

    // 1. Станок
    document.getElementById("rngCncOffset").addEventListener("input", renderCNC);
    document.getElementById("rngCncTol").addEventListener("input", renderCNC);
    document.getElementById("btnCncCenter").addEventListener("click", () => {
      document.getElementById("rngCncOffset").value = "-2.8";
      renderCNC();
    });
    document.getElementById("btnCncWear").addEventListener("click", () => {
      document.getElementById("rngCncOffset").value = "2.5";
      renderCNC();
    });
    document.getElementById("btnMachineShift").addEventListener("click", () => {
      const newShift = [];
      for (let i = 0; i < 5; i++) newShift.push(Number(randNorm(3.1, 3.9).toFixed(2)));
      state.shifts.push(newShift);
      document.getElementById("txtCncRaw").value = state.shifts
        .map((r) => r.map((v) => v.toFixed(2)).join("  "))
        .join("\n");
      renderCNC();
    });
    document.getElementById("btnCncApplyRaw").addEventListener("click", () => {
      const rows = document.getElementById("txtCncRaw").value
        .trim()
        .split(/\r?\n/)
        .map((line) => line.split(/[\s,;]+/).map((s) => parseFloat(s.replace("−", "-"))).filter((v) => !Number.isNaN(v)))
        .filter((r) => r.length >= 2);
      if (rows.length >= 4) {
        state.shifts = rows;
        renderCNC();
      }
    });

    // 2. Сварка
    document.getElementById("rngWeldCurrent").addEventListener("input", updateWeldPreviewOnly);
    document.getElementById("rngWeldWear").addEventListener("input", updateWeldPreviewOnly);
    document.getElementById("btnPullWeld").addEventListener("click", simulateWeldPullTest);

    document.getElementById("cvWeldReg").addEventListener("click", (ev) => {
      if (!weldPlotTransform) return;
      const rect = ev.currentTarget.getBoundingClientRect();
      const mx = ev.clientX - rect.left;
      const my = ev.clientY - rect.top;
      const { pad, plotW, plotH, xMin, xMax, yMin, yMax } = weldPlotTransform;
      if (mx < pad.l || mx > pad.l + plotW || my < pad.t || my > pad.t + plotH) return;
      const clickedI = Number((xMin + ((mx - pad.l) / plotW) * (xMax - xMin)).toFixed(1));
      const clickedF = Number((yMax - ((my - pad.t) / plotH) * (yMax - yMin)).toFixed(2));
      document.getElementById("rngWeldCurrent").value = String(Math.max(7.2, Math.min(12.2, clickedI)));
      state.testedPoint = { I: clickedI, F: clickedF };
      state.testedHistory.push({ I: clickedI, F: clickedF });
      if (state.testedHistory.length > 12) state.testedHistory.shift();
      renderWeld();
    });

    // 3. Склад ЗИП
    document.getElementById("rngZipStock").addEventListener("input", renderZip);
    document.getElementById("btnSim48Months").addEventListener("click", simulateNew48Months);
    document.getElementById("btnZipRestoreStudy").addEventListener("click", () => {
      state.zipCounts = BASE.task4.monthly_counts.slice();
      state.zipInterTimes = BASE.task4.inter_times.slice();
      renderZip();
    });

    // 4. Шестерни
    document.getElementById("rngGearsN").addEventListener("input", () => renderGears(true));
    document.getElementById("rngGearsDelta").addEventListener("input", () => renderGears(true));
    document.getElementById("btnRun100Trials").addEventListener("click", () => renderGears(true));
    document.getElementById("btnSetOptimalN").addEventListener("click", () => {
      const delta = parseFloat(document.getElementById("rngGearsDelta").value) || 4.0;
      const ab = S.analyzeABTest(state.gearsBefore, state.gearsAfter, { targetDelta: delta });
      const clamped = Math.min(180, Math.max(10, Math.ceil(ab.nNeeded / 5) * 5));
      document.getElementById("rngGearsN").value = String(clamped);
      renderGears(true);
    });

    document.querySelectorAll("details.math-drawer").forEach((det) => {
      det.addEventListener("toggle", () => {
        if (det.open) {
          window.requestAnimationFrame(() => {
            if (activeScreen === "weld" && state.cache.weld) drawWeldResiduals(state.cache.weld.res);
            if (activeScreen === "zip" && state.cache.zip) drawZipCdf(state.cache.zip.res);
          });
        }
      });
    });

    window.addEventListener("resize", () => {
      if (activeScreen === "cnc") renderCNC();
      else if (activeScreen === "weld") renderWeld();
      else if (activeScreen === "zip") renderZip();
      else if (activeScreen === "gears") renderGears(false);
    });
  }

  initStudyState();
  bindUI();
  renderCNC();
  renderWeld();
  renderZip();
  renderGears(true);
})();
