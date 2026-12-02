// Математико-статистическое ядро инженерного стенда ОАО «МАЗ»
// Реализует точные распределения (нормальное, Стьюдента, хи-квадрат, Фишера, Пуассона, Вейбулла)
// и расчётные алгоритмы разделов 2–3 реферата без внешних библиотек.

(function (global) {
  "use strict";

  // --- Специальные функции ---
  function lnGamma(z) {
    const g = 7;
    const p = [
      0.99999999999980993, 676.5203681218851, -1259.1392167224028,
      771.32342877765313, -176.61502916214059, 12.507343278686905,
      -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7
    ];
    if (z < 0.5) {
      return Math.log(Math.PI / Math.sin(Math.PI * z)) - lnGamma(1 - z);
    }
    z -= 1;
    let x = p[0];
    for (let i = 1; i < g + 2; i++) x += p[i] / (z + i);
    const t = z + g + 0.5;
    return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(x);
  }

  function betacf(a, b, x) {
    const MAXIT = 200;
    const EPS = 3e-12;
    const FPMIN = 1e-30;
    const qab = a + b;
    const qap = a + 1.0;
    const qam = a - 1.0;
    let c = 1.0;
    let d = 1.0 - (qab * x) / qap;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    d = 1.0 / d;
    let h = d;
    for (let m = 1; m <= MAXIT; m++) {
      const m2 = 2 * m;
      let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
      d = 1.0 + aa * d;
      if (Math.abs(d) < FPMIN) d = FPMIN;
      c = 1.0 + aa / c;
      if (Math.abs(c) < FPMIN) c = FPMIN;
      d = 1.0 / d;
      h *= d * c;
      aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
      d = 1.0 + aa * d;
      if (Math.abs(d) < FPMIN) d = FPMIN;
      c = 1.0 + aa / c;
      if (Math.abs(c) < FPMIN) c = FPMIN;
      d = 1.0 / d;
      const del = d * c;
      h *= del;
      if (Math.abs(del - 1.0) < EPS) break;
    }
    return h;
  }

  function betainc(a, b, x) {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    const bt = Math.exp(lnGamma(a + b) - lnGamma(a) - lnGamma(b) + a * Math.log(x) + b * Math.log(1 - x));
    if (x < (a + 1) / (a + b + 2)) {
      return (bt * betacf(a, b, x)) / a;
    }
    return 1.0 - (bt * betacf(b, a, 1.0 - x)) / b;
  }

  function gammaincP(a, x) {
    if (x <= 0) return 0;
    if (x < a + 1.0) {
      let ap = a;
      let del = 1.0 / a;
      let sum = del;
      for (let n = 1; n <= 200; n++) {
        ap += 1.0;
        del *= x / ap;
        sum += del;
        if (Math.abs(del) < Math.abs(sum) * 3e-12) {
          return sum * Math.exp(-x + a * Math.log(x) - lnGamma(a));
        }
      }
      return sum * Math.exp(-x + a * Math.log(x) - lnGamma(a));
    } else {
      const FPMIN = 1e-30;
      let b = x + 1.0 - a;
      let c = 1.0 / FPMIN;
      let d = 1.0 / b;
      let h = d;
      for (let i = 1; i <= 200; i++) {
        const an = -i * (i - a);
        b += 2.0;
        d = an * d + b;
        if (Math.abs(d) < FPMIN) d = FPMIN;
        c = b + an / c;
        if (Math.abs(c) < FPMIN) c = FPMIN;
        d = 1.0 / d;
        const del = d * c;
        h *= del;
        if (Math.abs(del - 1.0) < 3e-12) break;
      }
      return 1.0 - Math.exp(-x + a * Math.log(x) - lnGamma(a)) * h;
    }
  }

  // --- Распределения ---
  function normPdf(x, mu = 0, sigma = 1) {
    const z = (x - mu) / sigma;
    return Math.exp(-0.5 * z * z) / (sigma * Math.sqrt(2 * Math.PI));
  }

  function erf(x) {
    const sign = x < 0 ? -1 : 1;
    const ax = Math.abs(x);
    const t = 1.0 / (1.0 + 0.3275911 * ax);
    const y = 1.0 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-ax * ax);
    return sign * y;
  }

  function normCdf(x, mu = 0, sigma = 1) {
    const z = (x - mu) / (sigma * Math.SQRT2);
    return 0.5 * (1.0 + erf(z));
  }

  function normInv(p) {
    if (p <= 0) return -Infinity;
    if (p >= 1) return Infinity;
    if (p === 0.5) return 0;
    const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.3577518672690, -30.66479806614716, 2.506628277459239];
    const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
    const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
    const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
    const pLow = 0.02425;
    const pHigh = 1 - pLow;
    let q, r;
    if (p < pLow) {
      q = Math.sqrt(-2 * Math.log(p));
      return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
        ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
    } else if (p <= pHigh) {
      q = p - 0.5;
      r = q * q;
      return ((((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q) /
        (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
    } else {
      q = Math.sqrt(-2 * Math.log(1 - p));
      return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
        ((((d[0] * q + d[1]) * q + d[3 - 1]) * q + d[3]) * q + 1);
    }
  }

  function tCdf(t, df) {
    const x = df / (df + t * t);
    const ib = 0.5 * betainc(0.5 * df, 0.5, x);
    return t >= 0 ? 1.0 - ib : ib;
  }

  function tInv(p, df) {
    if (p === 0.5) return 0;
    const sign = p < 0.5 ? -1 : 1;
    const target = p < 0.5 ? 1 - p : p;
    let lo = 0.0;
    let hi = Math.max(10.0, normInv(target) * 4.0);
    while (tCdf(hi, df) < target) hi *= 2.0;
    for (let i = 0; i < 65; i++) {
      const mid = 0.5 * (lo + hi);
      if (tCdf(mid, df) < target) lo = mid;
      else hi = mid;
    }
    return sign * 0.5 * (lo + hi);
  }

  function chi2Cdf(x, df) {
    if (x <= 0) return 0;
    return gammaincP(0.5 * df, 0.5 * x);
  }

  function chi2Inv(p, df) {
    if (p <= 0) return 0;
    if (p >= 1) return Infinity;
    let lo = 0.0;
    let hi = Math.max(df + 10.0, df + 6 * Math.sqrt(2 * df));
    while (chi2Cdf(hi, df) < p) hi *= 2.0;
    for (let i = 0; i < 70; i++) {
      const mid = 0.5 * (lo + hi);
      if (chi2Cdf(mid, df) < p) lo = mid;
      else hi = mid;
    }
    return 0.5 * (lo + hi);
  }

  function fCdf(f, df1, df2) {
    if (f <= 0) return 0;
    const x = (df1 * f) / (df1 * f + df2);
    return betainc(0.5 * df1, 0.5 * df2, x);
  }

  function poissonPmf(k, lambda) {
    if (k < 0 || lambda <= 0) return k === 0 && lambda === 0 ? 1 : 0;
    return Math.exp(k * Math.log(lambda) - lambda - lnGamma(k + 1));
  }

  function poissonCdf(kMax, lambda) {
    let s = 0;
    for (let k = 0; k <= Math.floor(kMax); k++) s += poissonPmf(k, lambda);
    return Math.min(1, s);
  }

  // --- Базовые выборочные статистики ---
  function mean(arr) {
    let s = 0;
    for (let i = 0; i < arr.length; i++) s += arr[i];
    return s / arr.length;
  }

  function variance(arr, ddof = 1) {
    const m = mean(arr);
    let s = 0;
    for (let i = 0; i < arr.length; i++) {
      const d = arr[i] - m;
      s += d * d;
    }
    return s / (arr.length - ddof);
  }

  function sd(arr, ddof = 1) {
    return Math.sqrt(variance(arr, ddof));
  }

  function median(arr) {
    const sorted = arr.slice().sort((a, b) => a - b);
    const n = sorted.length;
    const mid = Math.floor(n / 2);
    return n % 2 !== 0 ? sorted[mid] : 0.5 * (sorted[mid - 1] + sorted[mid]);
  }

  function skewness(arr) {
    const n = arr.length;
    if (n < 3) return 0;
    const m = mean(arr);
    const s = sd(arr, 1);
    if (s === 0) return 0;
    let m3 = 0;
    for (let i = 0; i < n; i++) m3 += Math.pow((arr[i] - m) / s, 3);
    return (n / ((n - 1) * (n - 2))) * m3;
  }

  function kurtosis(arr) {
    const n = arr.length;
    if (n < 4) return 0;
    const m = mean(arr);
    const s = sd(arr, 1);
    if (s === 0) return 0;
    let m4 = 0;
    for (let i = 0; i < n; i++) m4 += Math.pow((arr[i] - m) / s, 4);
    return ((n * (n + 1)) / ((n - 1) * (n - 2) * (n - 3))) * m4 - (3 * (n - 1) * (n - 1)) / ((n - 2) * (n - 3));
  }

  // Аппроксимация Шапиро - Франсиа / Ройстона для W и p-значения нормальности + данные Q-Q
  function normalityTest(arr) {
    const n = arr.length;
    const sorted = arr.slice().sort((a, b) => a - b);
    const theoQ = [];
    for (let i = 0; i < n; i++) {
      const u = (i + 1 - 0.375) / (n + 0.25);
      theoQ.push(normInv(u));
    }
    const mx = mean(theoQ);
    const my = mean(sorted);
    let num = 0, dx2 = 0, dy2 = 0;
    for (let i = 0; i < n; i++) {
      const dx = theoQ[i] - mx;
      const dy = sorted[i] - my;
      num += dx * dy;
      dx2 += dx * dx;
      dy2 += dy * dy;
    }
    const W = dy2 > 0 ? (num * num) / (dx2 * dy2) : 1.0;
    // Логнормальная калибровка Ройстона (1993) для Шапиро - Франсиа (3 <= n <= 5000)
    const v = Math.log(n);
    const u1 = Math.log(v) - v;
    const muW = -1.2725 + 1.0521 * u1;
    const u2 = Math.log(v) + 2.0 / v;
    const sigW = 1.0308 - 0.26758 * u2;
    const y = Math.log(Math.max(1e-12, 1.0 - W));
    const z = (y - muW) / sigW;
    const p = Math.max(0.0001, Math.min(0.9999, 1.0 - normCdf(z)));

    const slopeQQ = num / dx2;
    const interceptQQ = my - slopeQQ * mx;
    return { W, p, theoQ, sorted, slopeQQ, interceptQQ };
  }

  function welchTest(arrA, arrB, alpha = 0.05) {
    const n1 = arrA.length, n2 = arrB.length;
    const m1 = mean(arrA), m2 = mean(arrB);
    const v1 = variance(arrA, 1) / n1;
    const v2 = variance(arrB, 1) / n2;
    const se = Math.sqrt(v1 + v2);
    const diff = m1 - m2;
    const t = se > 0 ? diff / se : 0;
    const df = (v1 + v2) > 0 ? ((v1 + v2) * (v1 + v2)) / ((v1 * v1) / (n1 - 1) + (v2 * v2) / (n2 - 1)) : (n1 + n2 - 2);
    const p = 2.0 * (1.0 - tCdf(Math.abs(t), df));
    const tCrit = tInv(1.0 - alpha / 2.0, df);
    return { diff, t, df, p, se, ci: [diff - tCrit * se, diff + tCrit * se] };
  }

  // Коэффициенты карт Шухарта по ГОСТ Р ИСО 7870-2-2015 для n = 2..10
  const SHEWHART_CONST = {
    2: { A2: 1.880, D3: 0, D4: 3.267, d2: 1.128 },
    3: { A2: 1.023, D3: 0, D4: 2.575, d2: 1.693 },
    4: { A2: 0.729, D3: 0, D4: 2.282, d2: 2.059 },
    5: { A2: 0.577, D3: 0, D4: 2.114, d2: 2.326 },
    6: { A2: 0.483, D3: 0, D4: 2.004, d2: 2.534 },
    7: { A2: 0.419, D3: 0.076, D4: 1.924, d2: 2.704 },
    8: { A2: 0.373, D3: 0.136, D4: 1.864, d2: 2.847 },
    9: { A2: 0.337, D3: 0.184, D4: 1.816, d2: 2.970 },
    10: { A2: 0.308, D3: 0.223, D4: 1.777, d2: 3.078 }
  };

  // =========================================================================
  // МОДУЛЬ 1: СПЦ-КОНТРОЛЬ ТОКАРНОЙ ОПЕРАЦИИ (КАРТЫ ШУХАРТА И Cp / Cpk)
  // =========================================================================
  function analyzeSPC(shiftsMatrix, opts = {}) {
    const LSL = opts.LSL !== undefined ? opts.LSL : -15.0;
    const USL = opts.USL !== undefined ? opts.USL : 15.0;
    const baseShifts = Math.max(2, Math.min(shiftsMatrix.length, opts.baseShifts || 19));
    const offsetCorr = opts.offsetAfterBase || 0.0; // коррекция ЧПУ после базового участка
    const targetCpk = opts.targetCpk || 1.33;

    const adjShifts = shiftsMatrix.map((row, idx) =>
      idx >= baseShifts ? row.map((v) => v + offsetCorr) : row.slice()
    );

    const nSub = Math.min(10, Math.max(2, adjShifts[0].length));
    const sc = SHEWHART_CONST[nSub] || SHEWHART_CONST[5];

    const allValues = [];
    const beforeValues = [];
    const afterValues = [];
    const shiftMeans = [];
    const shiftRanges = [];

    adjShifts.forEach((row, idx) => {
      const m = mean(row);
      const r = Math.max(...row) - Math.min(...row);
      shiftMeans.push(m);
      shiftRanges.push(r);
      row.forEach((v) => {
        allValues.push(v);
        if (idx < baseShifts) beforeValues.push(v);
        else afterValues.push(v);
      });
    });

    const N = allValues.length;
    const mAll = mean(allValues);
    const medAll = median(allValues);
    const sAll = sd(allValues, 1);
    const minAll = Math.min(...allValues);
    const maxAll = Math.max(...allValues);
    const skewAll = skewness(allValues);
    const kurtAll = kurtosis(allValues);
    const tCrit = tInv(0.975, N - 1);
    const ciMean = [mAll - (tCrit * sAll) / Math.sqrt(N), mAll + (tCrit * sAll) / Math.sqrt(N)];
    const normRes = normalityTest(allValues);

    const CL_x = mean(shiftMeans.slice(0, baseShifts));
    const R_bar = mean(shiftRanges.slice(0, baseShifts));
    const UCL_x = CL_x + sc.A2 * R_bar;
    const LCL_x = CL_x - sc.A2 * R_bar;
    const UCL_r = sc.D4 * R_bar;
    const LCL_r = sc.D3 * R_bar;

    const out3SigmaX = [];
    const out3SigmaR = [];
    const run8Shifts = [];
    let curRun = 0;
    let lastSide = 0;

    shiftMeans.forEach((v, i) => {
      if (v > UCL_x || v < LCL_x) out3SigmaX.push(i + 1);
      if (shiftRanges[i] > UCL_r || (sc.D3 > 0 && shiftRanges[i] < LCL_r)) out3SigmaR.push(i + 1);
      const side = v > CL_x ? 1 : (v < CL_x ? -1 : 0);
      if (side !== 0 && side === lastSide) curRun++;
      else {
        curRun = side !== 0 ? 1 : 0;
        lastSide = side;
      }
      if (curRun >= 8) run8Shifts.push(i + 1);
    });

    function calcCap(arr) {
      if (!arr.length) return null;
      const m = mean(arr);
      const s = sd(arr, 1);
      const Cp = (USL - LSL) / (6 * s);
      const Cpk = Math.min(USL - m, m - LSL) / (3 * s);
      const pOut = normCdf(LSL, m, s) + (1 - normCdf(USL, m, s));
      const actualOut = arr.filter((x) => x < LSL || x > USL).length;
      return { n: arr.length, mean: m, sd: s, Cp, Cpk, ppm: pOut * 1e6, probOutPct: pOut * 100, actualOut };
    }

    const capBefore = calcCap(beforeValues);
    const capAfter = calcCap(afterValues);
    const capTotal = calcCap(allValues);
    const welch = afterValues.length >= 2 ? welchTest(afterValues, beforeValues) : null;
    const sigmaMaxForTarget = (USL - LSL) / (6 * targetCpk);

    return {
      N, LSL, USL, baseShifts, nSub, sc,
      mean: mAll, median: medAll, sd: sAll, min: minAll, max: maxAll,
      skew: skewAll, kurt: kurtAll, ciMean,
      normality: normRes,
      CL_x, R_bar, UCL_x, LCL_x, UCL_r, LCL_r,
      shiftMeans, shiftRanges, allValues,
      out3SigmaX, out3SigmaR, run8Shifts,
      capBefore, capAfter, capTotal, welch,
      sigmaMaxForTarget, targetCpk
    };
  }

  // =========================================================================
  // МОДУЛЬ 2: РЕГРЕССИЯ КОНТАКТНОЙ ТОЧЕЧНОЙ СВАРКИ КАБИН
  // =========================================================================
  function rankArray(arr) {
    const indexed = arr.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v);
    const ranks = new Array(arr.length);
    let i = 0;
    while (i < indexed.length) {
      let j = i;
      while (j + 1 < indexed.length && indexed[j + 1].v === indexed[i].v) j++;
      const avgRank = 0.5 * (i + j) + 1;
      for (let k = i; k <= j; k++) ranks[indexed[k].i] = avgRank;
      i = j + 1;
    }
    return ranks;
  }

  function spearmanCorr(x, y) {
    const n = x.length;
    const rx = rankArray(x);
    const ry = rankArray(y);
    const mx = mean(rx), my = mean(ry);
    let num = 0, dx2 = 0, dy2 = 0;
    for (let i = 0; i < n; i++) {
      num += (rx[i] - mx) * (ry[i] - my);
      dx2 += (rx[i] - mx) * (rx[i] - mx);
      dy2 += (ry[i] - my) * (ry[i] - my);
    }
    const r = num / Math.sqrt(dx2 * dy2);
    const t = r * Math.sqrt((n - 2) / Math.max(1e-12, 1 - r * r));
    const p = 2 * (1 - tCdf(Math.abs(t), n - 2));
    return { r, p };
  }

  function analyzeRegression(I_arr, F_arr, opts = {}) {
    const N = I_arr.length;
    const conf = opts.confLevel || 0.95;
    const F_min = opts.F_min !== undefined ? opts.F_min : 6.80;
    const I0 = opts.I0 !== undefined ? opts.I0 : 9.80;
    const F_actual = opts.F_actual !== undefined && opts.F_actual !== "" ? Number(opts.F_actual) : null;

    const mI = mean(I_arr);
    const mF = mean(F_arr);
    let Sxx = 0, Sxy = 0, Syy = 0;
    for (let i = 0; i < N; i++) {
      const dx = I_arr[i] - mI;
      const dy = F_arr[i] - mF;
      Sxx += dx * dx;
      Sxy += dx * dy;
      Syy += dy * dy;
    }
    const b1 = Sxy / Sxx;
    const b0 = mF - b1 * mI;

    const fitted = [];
    const resid = [];
    let SSE = 0;
    for (let i = 0; i < N; i++) {
      const yh = b0 + b1 * I_arr[i];
      const e = F_arr[i] - yh;
      fitted.push(yh);
      resid.push(e);
      SSE += e * e;
    }
    const df = N - 2;
    const s_e = Math.sqrt(SSE / df);
    const R2 = 1.0 - SSE / Syy;
    const F_stat = (R2 / (1.0 - R2)) * df;

    const se_b1 = s_e / Math.sqrt(Sxx);
    const se_b0 = s_e * Math.sqrt(1.0 / N + (mI * mI) / Sxx);
    const tCrit = tInv(1.0 - (1.0 - conf) / 2.0, df);

    const ci_b0 = [b0 - tCrit * se_b0, b0 + tCrit * se_b0];
    const ci_b1 = [b1 - tCrit * se_b1, b1 + tCrit * se_b1];
    const t_b0 = b0 / se_b0;
    const t_b1 = b1 / se_b1;

    // Диагностика остатков
    const normRes = normalityTest(resid);
    // Тест Бройша - Пагана (LM = N * R^2 регрессии e^2 на I)
    const e2 = resid.map((e) => e * e);
    const me2 = mean(e2);
    let Sxe2 = 0, Se2e2 = 0;
    for (let i = 0; i < N; i++) {
      Sxe2 += (I_arr[i] - mI) * (e2[i] - me2);
      Se2e2 += (e2[i] - me2) * (e2[i] - me2);
    }
    const r2_bp = Se2e2 > 0 ? (Sxe2 * Sxe2) / (Sxx * Se2e2) : 0;
    const bp_LM = N * r2_bp;
    const bp_p = 1.0 - chi2Cdf(bp_LM, 1);

    const sp = spearmanCorr(resid.map(Math.abs), I_arr);
    let diff2 = 0;
    for (let i = 1; i < N; i++) diff2 += Math.pow(resid[i] - resid[i - 1], 2);
    const dw = diff2 / SSE;

    // Прогноз при I0
    const F0_hat = b0 + b1 * I0;
    const seMean0 = s_e * Math.sqrt(1.0 / N + Math.pow(I0 - mI, 2) / Sxx);
    const sePred0 = s_e * Math.sqrt(1.0 + 1.0 / N + Math.pow(I0 - mI, 2) / Sxx);
    const ciMean0 = [F0_hat - tCrit * seMean0, F0_hat + tCrit * seMean0];
    const piSingle0 = [F0_hat - tCrit * sePred0, F0_hat + tCrit * sePred0];

    // Поиск I_min по линии среднего и по нижней границе прогнозного интервала
    const I_min_mean = (F_min - b0) / b1;
    let I_min_pi = null;
    for (let g = 6.0; g <= 13.0; g += 0.002) {
      const lowPI = (b0 + b1 * g) - tCrit * s_e * Math.sqrt(1.0 + 1.0 / N + Math.pow(g - mI, 2) / Sxx);
      if (lowPI >= F_min) {
        I_min_pi = g;
        break;
      }
    }

    let couponStatus = null;
    if (F_actual !== null && !Number.isNaN(F_actual)) {
      const fMinS = F_min.toFixed(2).replace(".", ",");
      const piLowS = piSingle0[0].toFixed(2).replace(".", ",");
      const piHighS = piSingle0[1].toFixed(2).replace(".", ",");
      const i0S = I0.toFixed(1).replace(".", ",");
      if (I0 > 11.5) {
        couponStatus = {
          level: "warn",
          title: "Выход за рабочее окно (I > 11,5 кА)",
          detail: "В зоне высоких токов начинаются выплески жидкого металла, линейная модель неприменима."
        };
      } else if (F_actual < F_min) {
        couponStatus = {
          level: "danger",
          title: "Брак сварной точки (ниже норматива " + fMinS + " кН)",
          detail: "Немедленная остановка поста: зачистка/замена электродов и проверка усилия сжатия клещей."
        };
      } else if (F_actual < piSingle0[0]) {
        couponStatus = {
          level: "warn",
          title: "Ниже прогнозного коридора (" + piLowS + " кН) – износ электрода",
          detail: "Точка ещё держит норматив, но усилие аномально низкое для тока " + i0S + " кА: вероятно грибовидное расплющивание электрода."
        };
      } else if (F_actual > piSingle0[1]) {
        couponStatus = {
          level: "info",
          title: "Выше верхней прогнозной границы (" + piHighS + " кН)",
          detail: "Прочность с запасом; стоит проверить калибровку датчика тока или чистоту поверхности листа."
        };
      } else {
        couponStatus = {
          level: "ok",
          title: "Режим в статистической норме",
          detail: "Результат испытания укладывается в расчётный 95 %-ный прогнозный интервал и выше порога ГОСТ."
        };
      }
    }

    return {
      N, conf, F_min, I0, F_actual, mI, Sxx, tCrit,
      b0, b1, se_b0, se_b1, ci_b0, ci_b1, t_b0, t_b1,
      R2, s_e, F_stat, fitted, resid,
      normRes, bp_LM, bp_p, spearman: sp, dw,
      F0_hat, ciMean0, piSingle0, piHalfWidth: tCrit * sePred0,
      I_min_mean, I_min_pi, couponStatus
    };
  }

  // =========================================================================
  // МОДУЛЬ 3: НАДЁЖНОСТЬ ОСНАСТКИ И СКЛАД ЗИП
  // =========================================================================
  function analyzeReliability(monthlyCounts, interTimes, opts = {}) {
    const M = monthlyCounts.length;
    const hoursPerMonth = opts.hoursPerMonth || 330.0;
    const weekHours = opts.weekHours || 80.0;
    const targetCov = opts.targetCoverage || 0.95;

    const nTot = monthlyCounts.reduce((a, b) => a + b, 0);
    const lam = nTot / M;
    const varM = variance(monthlyCounts, 1);
    const dispIdx = lam > 0 ? varM / lam : 0;
    const chi2Disp = (M - 1) * dispIdx;
    const pDisp = 1.0 - chi2Cdf(chi2Disp, M - 1);

    const ciLamLow = nTot > 0 ? (0.5 * chi2Inv(0.025, 2 * nTot)) / M : 0;
    const ciLamHigh = (0.5 * chi2Inv(0.975, 2 * (nTot + 1))) / M;

    // 5 корзин: 0, 1, 2, 3, >=4
    const obsBins = [0, 0, 0, 0, 0];
    monthlyCounts.forEach((c) => {
      if (c >= 4) obsBins[4]++;
      else obsBins[c]++;
    });
    const probs = [
      poissonPmf(0, lam),
      poissonPmf(1, lam),
      poissonPmf(2, lam),
      poissonPmf(3, lam),
      1.0 - poissonCdf(3, lam)
    ];
    const expBins = probs.map((p) => M * p);
    let chi2Gof = 0;
    for (let j = 0; j < 5; j++) {
      if (expBins[j] > 0) chi2Gof += Math.pow(obsBins[j] - expBins[j], 2) / expBins[j];
    }
    const pGof = 1.0 - chi2Cdf(chi2Gof, 3);

    // Наработка между отказами
    const tArr = interTimes && interTimes.length >= 3 ? interTimes : [hoursPerMonth / Math.max(0.1, lam)];
    const T0 = mean(tArr);
    const sdT = sd(tArr, 1);
    const cvT = sdT / T0;
    const sumT = tArr.reduce((a, b) => a + b, 0);
    const ciT0 = [
      (2 * sumT) / chi2Inv(0.975, 2 * tArr.length),
      (2 * sumT) / chi2Inv(0.025, 2 * tArr.length)
    ];

    // Колмогоров - Смирнов с экспоненциальным законом
    const tSorted = tArr.slice().sort((a, b) => a - b);
    let ksD = 0;
    for (let i = 0; i < tSorted.length; i++) {
      const fTheo = 1.0 - Math.exp(-tSorted[i] / T0);
      const d1 = Math.abs((i + 1) / tSorted.length - fTheo);
      const d2 = Math.abs(i / tSorted.length - fTheo);
      ksD = Math.max(ksD, d1, d2);
    }
    const zKS = ksD * (Math.sqrt(tSorted.length) + 0.12 + 0.11 / Math.sqrt(tSorted.length));
    let ksP = 0;
    for (let k = 1; k <= 40; k++) {
      ksP += 2 * (k % 2 === 1 ? 1 : -1) * Math.exp(-2 * k * k * zKS * zKS);
    }
    ksP = Math.max(0.001, Math.min(0.999, ksP));

    // Оценка Вейбулла в линеаризованных координатах медианных рангов Беннарда
    const posT = tSorted.filter((v) => v > 0);
    const lx = [], ly = [];
    for (let i = 0; i < posT.length; i++) {
      const Fstar = (i + 1 - 0.3) / (posT.length + 0.4);
      lx.push(Math.log(posT[i]));
      ly.push(Math.log(-Math.log(1 - Fstar)));
    }
    const mlx = mean(lx), mly = mean(ly);
    let sxxW = 0, sxyW = 0;
    for (let i = 0; i < lx.length; i++) {
      sxxW += Math.pow(lx[i] - mlx, 2);
      sxyW += (lx[i] - mlx) * (ly[i] - mly);
    }
    const weibullBeta = sxxW > 0 ? sxyW / sxxW : 1.0;
    const weibullEta = Math.exp(mlx - mly / weibullBeta);

    // Таблица покрытия склада ЗИП (k = 0..8)
    const spareTable = [];
    let recPoissonK = null;
    let recEmpK = null;
    for (let k = 0; k <= 8; k++) {
      const covPois = poissonCdf(k, lam);
      const covEmp = monthlyCounts.filter((c) => c <= k).length / M;
      if (recPoissonK === null && covPois >= targetCov) recPoissonK = k;
      if (recEmpK === null && covEmp >= targetCov) recEmpK = k;
      spareTable.push({
        k,
        covPoissonPct: covPois * 100,
        covEmpiricalPct: covEmp * 100,
        riskShortagePct: (1 - covPois) * 100
      });
    }

    return {
      M, totalHours: M * hoursPerMonth, hoursPerMonth, weekHours,
      nFailures: nTot, lambda: lam, ciLambda: [ciLamLow, ciLamHigh],
      varMonth: varM, dispIdx, chi2Disp, pDisp,
      obsBins, expBins, chi2Gof, pGof,
      T0, ciT0, sdT, cvT, ksD, ksP, weibullBeta, weibullEta, tSorted,
      R_week: Math.exp(-weekHours / T0),
      R_month: Math.exp(-hoursPerMonth / T0),
      spareTable, recPoissonK: recPoissonK ?? 8, recEmpK: recEmpK ?? 8, targetCov
    };
  }

  // =========================================================================
  // МОДУЛЬ 4: СРАВНЕНИЕ ПАРТИЙ ДЕТАЛЕЙ И МОЩНОСТЬ ИСПЫТАНИЙ (УЭЛЧ / ЛЕВЕН / M-W)
  // =========================================================================
  function leveneTest(arr1, arr2) {
    const m1 = mean(arr1), m2 = mean(arr2);
    const z1 = arr1.map((x) => Math.abs(x - m1));
    const z2 = arr2.map((x) => Math.abs(x - m2));
    const n1 = z1.length, n2 = z2.length;
    const N = n1 + n2;
    const mz1 = mean(z1), mz2 = mean(z2);
    const mz = (n1 * mz1 + n2 * mz2) / N;
    const ssBetween = n1 * Math.pow(mz1 - mz, 2) + n2 * Math.pow(mz2 - mz, 2);
    let ssWithin = 0;
    z1.forEach((v) => { ssWithin += Math.pow(v - mz1, 2); });
    z2.forEach((v) => { ssWithin += Math.pow(v - mz2, 2); });
    const F = ((N - 2) * ssBetween) / Math.max(1e-12, ssWithin);
    const p = 1.0 - fCdf(F, 1, N - 2);
    return { F, p };
  }

  function mannWhitneyU(arr1, arr2) {
    const n1 = arr1.length, n2 = arr2.length;
    const combined = arr1.concat(arr2);
    const ranks = rankArray(combined);
    let R1 = 0;
    for (let i = 0; i < n1; i++) R1 += ranks[i];
    const U1 = R1 - (n1 * (n1 + 1)) / 2;
    const muU = (n1 * n2) / 2;
    const sigU = Math.sqrt((n1 * n2 * (n1 + n2 + 1)) / 12);
    const z = (Math.abs(U1 - muU) - 0.5) / Math.max(1e-12, sigU);
    const p = 2 * (1 - normCdf(Math.max(0, z)));
    return { U: U1, p };
  }

  function calcTwoSamplePower(delta, sPool, nPerGroup, alpha = 0.05) {
    if (sPool <= 0 || nPerGroup < 2) return 0;
    const df = 2 * nPerGroup - 2;
    const tCrit = tInv(1 - alpha / 2, df);
    const se = sPool * Math.sqrt(2 / nPerGroup);
    const ncp = Math.abs(delta) / se;
    // Приближение нецентрального t через нормальный сдвиг с поправкой на степени свободы
    const power = (1 - normCdf(tCrit - ncp)) + normCdf(-tCrit - ncp);
    return Math.max(0, Math.min(0.9999, power));
  }

  function analyzeABTest(beforeArr, afterArr, opts = {}) {
    const alpha = opts.alpha || 0.05;
    const targetPower = opts.targetPower || 0.80;
    const targetDelta = opts.targetDelta !== undefined ? opts.targetDelta : 4.0;

    const n1 = beforeArr.length, n2 = afterArr.length;
    const m1 = mean(beforeArr), m2 = mean(afterArr);
    const s1 = sd(beforeArr, 1), s2 = sd(afterArr, 1);
    const med1 = median(beforeArr), med2 = median(afterArr);

    const norm1 = normalityTest(beforeArr);
    const norm2 = normalityTest(afterArr);
    const lev = leveneTest(beforeArr, afterArr);
    const welch = welchTest(afterArr, beforeArr, alpha);
    const mw = mannWhitneyU(afterArr, beforeArr);

    const sPool = Math.sqrt((s1 * s1 + s2 * s2) / 2);
    const cohenD = sPool > 0 ? Math.abs(m2 - m1) / sPool : 0;

    const nHarm = (2 * n1 * n2) / (n1 + n2);
    const tA = tInv(1 - alpha / 2, welch.df);
    const tB = tInv(targetPower, welch.df);
    const mdeCurrent = (tA + tB) * sPool * Math.sqrt(2 / nHarm);

    const zSum = normInv(1 - alpha / 2) + normInv(targetPower);
    const nNeeded = Math.max(4, Math.ceil(2 * Math.pow((zSum * sPool) / Math.max(0.1, targetDelta), 2)));
    const powerAtTargetCurrentN = calcTwoSamplePower(targetDelta, sPool, nHarm, alpha);

    const powerCurve = [];
    const maxD = Math.max(targetDelta * 2.6, mdeCurrent * 1.45, 14);
    for (let i = 0; i <= 60; i++) {
      const dVal = (maxD * i) / 60;
      powerCurve.push({
        delta: dVal,
        powerCurrent: calcTwoSamplePower(dVal, sPool, nHarm, alpha),
        powerRecommended: calcTwoSamplePower(dVal, sPool, nNeeded, alpha)
      });
    }

    return {
      n1, n2, m1, m2, s1, s2, med1, med2,
      norm1, norm2, levene: lev, welch, mw,
      sPool, cohenD, alpha, targetPower, targetDelta,
      mdeCurrent, nNeeded, powerAtTargetCurrentN, powerCurve
    };
  }

  global.MAZStats = {
    normPdf, normCdf, normInv, tCdf, tInv, chi2Cdf, chi2Inv, fCdf, poissonPmf, poissonCdf,
    mean, sd, median, skewness, kurtosis, normalityTest,
    analyzeSPC, analyzeRegression, analyzeReliability, analyzeABTest, calcTwoSamplePower
  };
})(window);
