(function (global) {
  'use strict';

  // 新棒材标准理论整包重量（kg）——与《新棒材成材率工作台》保持完全一致
  const WEIGHTS_KG = Object.freeze({
    '12': Object.freeze({ nine: 2597, twelve: 2344 }),
    '14': Object.freeze({ nine: 2603, twelve: 2468 }),
    '16': Object.freeze({ nine: 2560, twelve: 2465 }),
    '18': Object.freeze({ nine: 2520, twelve: 2400 }),
    '20': Object.freeze({ nine: 2556, twelve: 2519 }),
    '22': Object.freeze({ nine: 2575, twelve: 2146 }),
    '25': Object.freeze({ nine: 2564, twelve: 2541 }),
    '28': Object.freeze({ nine: 2565, twelve: 2434 }),
    '32': Object.freeze({ nine: 2556, twelve: 2499 })
  });

  // 标准每包支数（供对照表与辅助参考）
  const PIECES_PER_BUNDLE = Object.freeze({
    '12': Object.freeze({ nine: 325, twelve: 220 }),
    '14': Object.freeze({ nine: 239, twelve: 170 }),
    '16': Object.freeze({ nine: 180, twelve: 130 }),
    '18': Object.freeze({ nine: 140, twelve: 100 }),
    '20': Object.freeze({ nine: 115, twelve: 85 }),
    '22': Object.freeze({ nine: 96,  twelve: 60 }),
    '25': Object.freeze({ nine: 74,  twelve: 55 }),
    '28': Object.freeze({ nine: 59,  twelve: 42 }),
    '32': Object.freeze({ nine: 45,  twelve: 33 })
  });

  // 算包数系数：重量 × 系数 ÷ (12m/9m)整包重量 = 包数（四舍五入取整）
  const BUNDLE_FACTOR_STR = Object.freeze({
    '12': '1.0299',
    '14': '1.0199',
    '16': '1.0199',
    '18': '1.0199',
    '20': '1.0199',
    '22': '1.0099',
    '25': '1.0099',
    '28': '1.0099',
    '32': '1.0099'
  });

  // 负差系数：包数 × 包重 × 负差系数 = 负差后实际重量
  const NEG_DIFF_FACTOR_STR = Object.freeze({
    '12': '0.952',
    '14': '0.962',
    '16': '0.962',
    '18': '0.962',
    '20': '0.962',
    '22': '0.972',
    '25': '0.972',
    '28': '0.972',
    '32': '0.972'
  });

  const SPECS = Object.freeze(Object.keys(WEIGHTS_KG));

  function getBundleGroupLabel(spec) {
    const s = String(spec);
    if (s === '12') return 'Φ12';
    if (['14', '16', '18', '20'].includes(s)) return 'Φ14–Φ20';
    return 'Φ22–Φ32';
  }

  function getNegDiffGroupLabel(spec) {
    const s = String(spec);
    if (s === '12') return 'Φ12';
    if (['14', '16', '18', '20'].includes(s)) return 'Φ14–Φ20';
    return 'Φ22–Φ32';
  }

  // ---- Exact BigInt Rational Arithmetic ----
  function bigAbs(x) {
    return x < 0n ? -x : x;
  }

  function bigGcd(a, b) {
    let x = bigAbs(a);
    let y = bigAbs(b);
    while (y !== 0n) {
      const t = x % y;
      x = y;
      y = t;
    }
    return x || 1n;
  }

  function makeRat(n, d) {
    if (d === 0n) throw new Error('除数不能为 0');
    if (n === 0n) return { n: 0n, d: 1n };
    let num = n;
    let den = d;
    if (den < 0n) {
      num = -num;
      den = -den;
    }
    const g = bigGcd(num, den);
    return { n: num / g, d: den / g };
  }

  function parseDecimalRat(value, label, opts) {
    const options = opts || {};
    const allowZero = Boolean(options.allowZero);
    const maxDecimals = options.maxDecimals != null ? options.maxDecimals : 6;
    const raw = String(value == null ? '' : value).trim().replace(/,/g, '');
    if (raw === '') {
      if (allowZero) return { n: 0n, d: 1n };
      throw new Error(`请填写${label}`);
    }
    if (!/^\d+(?:\.\d+)?$/.test(raw)) {
      throw new Error(`${label}请填写有效${allowZero ? '非负' : '正'}数字`);
    }
    const parts = raw.split('.');
    const intPart = parts[0];
    const fracPart = parts[1] || '';
    if (fracPart.length > maxDecimals) {
      throw new Error(`${label}最多填写 ${maxDecimals} 位小数`);
    }
    const scale = 10n ** BigInt(fracPart.length);
    const num = BigInt(intPart + fracPart);
    if (!allowZero && num <= 0n) {
      throw new Error(`${label}必须大于 0`);
    }
    return makeRat(num, scale);
  }

  function ratAdd(a, b) {
    return makeRat(a.n * b.d + b.n * a.d, a.d * b.d);
  }

  function ratSub(a, b) {
    return makeRat(a.n * b.d - b.n * a.d, a.d * b.d);
  }

  function ratMul(a, b) {
    return makeRat(a.n * b.n, a.d * b.d);
  }

  function ratDiv(a, b) {
    if (b.n === 0n) throw new Error('除数不能为 0');
    return makeRat(a.n * b.d, a.d * b.n);
  }

  // Exact half-up rounding to fixed decimals (e.g. 45.5 -> 46, 45.6 -> 46)
  function ratToFixed(r, digits) {
    const neg = r.n < 0n;
    const absN = bigAbs(r.n);
    const scale = 10n ** BigInt(digits);
    const scaledNum = absN * scale;
    const q = scaledNum / r.d;
    const rem = scaledNum % r.d;
    const rounded = rem * 2n >= r.d ? q + 1n : q;
    if (digits === 0) {
      return (neg && rounded > 0n ? '-' : '') + rounded.toString();
    }
    const str = rounded.toString().padStart(digits + 1, '0');
    const intStr = str.slice(0, -digits);
    const fracStr = str.slice(-digits);
    return (neg && rounded > 0n ? '-' : '') + `${intStr}.${fracStr}`;
  }

  function ratToTrimmed(r, maxDigits) {
    const fixed = ratToFixed(r, maxDigits);
    if (!fixed.includes('.')) return fixed;
    return fixed.replace(/(\.\d*?[1-9])0+$/, '$1').replace(/\.0+$/, '');
  }

  function ratFloorInt(r) {
    if (r.n < 0n) {
      const absN = -r.n;
      const q = absN / r.d;
      const rem = absN % r.d;
      return Number(rem === 0n ? -q : -(q + 1n));
    }
    return Number(r.n / r.d);
  }

  function ratCeilInt(r) {
    if (r.n <= 0n) return Number(r.n / r.d);
    return Number((r.n + r.d - 1n) / r.d);
  }

  function ratRoundInt(r) {
    return Number(ratToFixed(r, 0));
  }

  function ratToNumber(r) {
    return Number(ratToFixed(r, 6));
  }

  function formatGrouped(numStr) {
    const s = String(numStr);
    const neg = s.startsWith('-');
    const clean = neg ? s.slice(1) : s;
    const [intPart, fracPart] = clean.split('.');
    const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return (neg ? '-' : '') + (fracPart !== undefined ? `${grouped}.${fracPart}` : grouped);
  }

  function formatKg(r, maxDecimals) {
    const d = maxDecimals != null ? maxDecimals : 2;
    return formatGrouped(ratToTrimmed(r, d));
  }

  function formatTon(r) {
    const tonRat = ratDiv(r, { n: 1000n, d: 1n });
    return formatGrouped(ratToFixed(tonRat, 3));
  }

  function calcDiffPercentInfo(negFactorRat) {
    const one = { n: 1n, d: 1n };
    const diff = ratMul(ratSub(negFactorRat, one), { n: 100n, d: 1n });
    const rawStr = ratToTrimmed(diff, 2);
    const sign = diff.n > 0n ? '+' : '';
    return {
      percentValue: ratToNumber(diff),
      label: `${sign}${rawStr}%`,
      isNegative: diff.n < 0n,
      ratioPercent: ratToNumber(ratMul(negFactorRat, { n: 100n, d: 1n }))
    };
  }

  function ensureSpec(spec) {
    const s = String(spec);
    if (!WEIGHTS_KG[s]) throw new Error('请选择有效的钢筋规格（Φ12–Φ32）');
    return s;
  }

  function ensureLength(length) {
    const len = String(length);
    if (len !== 'nine' && len !== 'twelve') throw new Error('请选择有效的定尺长度（9米或12米）');
    return len;
  }

  // ---- Mode 1: 重量算包数（四舍五入直接取整） ----
  function calculateBundlesFromWeight(input) {
    const spec = ensureSpec(input.spec);
    const length = ensureLength(input.length);
    const unit = input.unit === 'ton' ? 'ton' : 'kg';
    const rawWeight = parseDecimalRat(input.weight, '重量', { allowZero: false, maxDecimals: 4 });
    const inputWeightKgRat = unit === 'ton' ? ratMul(rawWeight, { n: 1000n, d: 1n }) : rawWeight;

    const stdFactorStr = BUNDLE_FACTOR_STR[spec];
    const hasCustomFactor = input.customFactor !== undefined && String(input.customFactor).trim() !== '';
    const factorRat = hasCustomFactor
      ? parseDecimalRat(input.customFactor, '算包数系数', { allowZero: false, maxDecimals: 6 })
      : parseDecimalRat(stdFactorStr, '算包数系数', { allowZero: false, maxDecimals: 6 });
    const factorStr = ratToTrimmed(factorRat, 6);
    const isCustomFactor = factorStr !== stdFactorStr;

    const stdBundleKg = WEIGHTS_KG[spec][length];
    const hasCustomBundle = input.customBundleWeightKg !== undefined && String(input.customBundleWeightKg).trim() !== '';
    const bundleWeightKgRat = hasCustomBundle
      ? parseDecimalRat(input.customBundleWeightKg, '整包重量', { allowZero: false, maxDecimals: 3 })
      : makeRat(BigInt(stdBundleKg), 1n);
    const bundleWeightStr = ratToTrimmed(bundleWeightKgRat, 3);
    const isCustomBundleWeight = bundleWeightStr !== String(stdBundleKg);

    const adjustedKgRat = ratMul(inputWeightKgRat, factorRat);
    const bundlesRat = ratDiv(adjustedKgRat, bundleWeightKgRat);

    const floorBundles = ratFloorInt(bundlesRat);
    const roundBundles = ratRoundInt(bundlesRat);
    const ceilBundles = ratCeilInt(bundlesRat);

    const floorUsedKgRat = ratMul(makeRat(BigInt(floorBundles), 1n), bundleWeightKgRat);
    const remainderAdjustedKgRat = ratSub(adjustedKgRat, floorUsedKgRat);
    const nextBundleGapKgRat = floorBundles === ceilBundles
      ? { n: 0n, d: 1n }
      : ratSub(ratMul(makeRat(BigInt(floorBundles + 1), 1n), bundleWeightKgRat), adjustedKgRat);

    // 另一长度同屏对比
    const otherLen = length === 'nine' ? 'twelve' : 'nine';
    const otherBundleKg = WEIGHTS_KG[spec][otherLen];
    const otherBundleKgRat = makeRat(BigInt(otherBundleKg), 1n);
    const otherBundlesRat = ratDiv(adjustedKgRat, otherBundleKgRat);
    const otherFloor = ratFloorInt(otherBundlesRat);
    const otherRound = ratRoundInt(otherBundlesRat);
    const otherRemainder = ratSub(adjustedKgRat, ratMul(makeRat(BigInt(otherFloor), 1n), otherBundleKgRat));

    // 按四舍五入整数包套用负差公式（吨为主）
    const negFactorStr = NEG_DIFF_FACTOR_STR[spec];
    const negFactorRat = parseDecimalRat(negFactorStr, '负差系数', { allowZero: false, maxDecimals: 6 });
    const roundTheoKgRat = ratMul(makeRat(BigInt(roundBundles), 1n), bundleWeightKgRat);
    const roundActualKgRat = ratMul(roundTheoKgRat, negFactorRat);

    const lengthLabel = length === 'nine' ? '9米' : '12米';
    const otherLengthLabel = otherLen === 'nine' ? '9米' : '12米';

    const inputDisplay = unit === 'ton'
      ? `${formatGrouped(ratToTrimmed(rawWeight, 4))} 吨（${formatKg(inputWeightKgRat, 2)} kg）`
      : `${formatKg(inputWeightKgRat, 2)} kg（${formatTon(inputWeightKgRat)} 吨）`;

    const formulaText = `${formatKg(inputWeightKgRat, 2)} kg × ${factorStr} ÷ ${formatKg(bundleWeightKgRat, 2)} kg = ${ratToFixed(bundlesRat, 2)} ≈ ${roundBundles} 包`;

    return {
      spec,
      length,
      lengthLabel,
      unit,
      inputWeightKg: ratToNumber(inputWeightKgRat),
      inputWeightKgText: formatKg(inputWeightKgRat, 2),
      inputWeightTonText: formatTon(inputWeightKgRat),
      inputDisplay,
      factorStr,
      stdFactorStr,
      isCustomFactor,
      bundleWeightKg: ratToNumber(bundleWeightKgRat),
      bundleWeightKgText: formatKg(bundleWeightKgRat, 2),
      bundleWeightTonText: formatTon(bundleWeightKgRat),
      stdBundleKg,
      isCustomBundleWeight,
      adjustedKg: ratToNumber(adjustedKgRat),
      adjustedKgText: formatKg(adjustedKgRat, 2),
      adjustedTonText: formatTon(adjustedKgRat),
      exactBundles: ratToNumber(bundlesRat),
      exactBundlesFixed2: ratToFixed(bundlesRat, 2),
      exactBundlesFixed4: ratToFixed(bundlesRat, 4),
      floorBundles,
      roundBundles,
      ceilBundles,
      remainderAdjustedKg: ratToNumber(remainderAdjustedKgRat),
      remainderAdjustedKgText: formatKg(remainderAdjustedKgRat, 2),
      nextBundleGapKg: ratToNumber(nextBundleGapKgRat),
      nextBundleGapKgText: formatKg(nextBundleGapKgRat, 2),
      formulaText,
      otherLength: {
        length: otherLen,
        lengthLabel: otherLengthLabel,
        bundleWeightKg: otherBundleKg,
        bundleWeightKgText: formatGrouped(String(otherBundleKg)),
        exactBundlesFixed2: ratToFixed(otherBundlesRat, 2),
        floorBundles: otherFloor,
        roundBundles: otherRound,
        remainderAdjustedKgText: formatKg(otherRemainder, 2)
      },
      negDiffPreview: {
        negFactorStr,
        diffInfo: calcDiffPercentInfo(negFactorRat),
        roundBundles,
        roundTheoKgText: formatKg(roundTheoKgRat, 2),
        roundTheoTonText: formatTon(roundTheoKgRat),
        roundActualKgText: formatKg(roundActualKgRat, 2),
        roundActualTonText: formatTon(roundActualKgRat)
      }
    };
  }

  // ---- Mode 1 附属：按序号汇总各炉/各序号包数与总和 ----
  function summarizeSeqEntries(entries) {
    const list = Array.isArray(entries) ? entries : [];
    const groupMap = new Map();
    const groups = [];

    let totalBundles = 0;
    let totalInputKgRat = { n: 0n, d: 1n };
    let totalTheoKgRat = { n: 0n, d: 1n };
    let totalActualKgRat = { n: 0n, d: 1n };

    for (const entry of list) {
      const seqKey = String(entry.seq || '未编号').trim() || '未编号';
      const bundlesInt = Number(entry.roundBundles) || 0;
      const inputKgRat = parseDecimalRat(String(entry.inputWeightKg || 0), '输入重量', { allowZero: true, maxDecimals: 4 });
      const bundleKgRat = parseDecimalRat(String(entry.bundleWeightKg || WEIGHTS_KG[entry.spec][entry.length]), '整包重', { allowZero: false, maxDecimals: 3 });
      const negFactorStr = NEG_DIFF_FACTOR_STR[entry.spec] || '0.972';
      const negFactorRat = parseDecimalRat(negFactorStr, '负差系数', { allowZero: false, maxDecimals: 6 });

      const theoKgRat = ratMul(makeRat(BigInt(bundlesInt), 1n), bundleKgRat);
      const actualKgRat = ratMul(theoKgRat, negFactorRat);

      totalBundles += bundlesInt;
      totalInputKgRat = ratAdd(totalInputKgRat, inputKgRat);
      totalTheoKgRat = ratAdd(totalTheoKgRat, theoKgRat);
      totalActualKgRat = ratAdd(totalActualKgRat, actualKgRat);

      let grp = groupMap.get(seqKey);
      if (!grp) {
        grp = {
          seq: seqKey,
          bundles: 0,
          inputKgRat: { n: 0n, d: 1n },
          actualKgRat: { n: 0n, d: 1n },
          items: []
        };
        groupMap.set(seqKey, grp);
        groups.push(grp);
      }
      grp.bundles += bundlesInt;
      grp.inputKgRat = ratAdd(grp.inputKgRat, inputKgRat);
      grp.actualKgRat = ratAdd(grp.actualKgRat, actualKgRat);
      grp.items.push({
        ...entry,
        actualTonText: formatTon(actualKgRat)
      });
    }

    const formattedGroups = groups.map(g => ({
      seq: g.seq,
      bundles: g.bundles,
      count: g.items.length,
      inputKgText: formatKg(g.inputKgRat, 2),
      inputTonText: formatTon(g.inputKgRat),
      actualTonText: formatTon(g.actualKgRat),
      items: g.items
    }));

    return {
      entryCount: list.length,
      seqCount: formattedGroups.length,
      totalBundles,
      totalInputKgText: formatKg(totalInputKgRat, 2),
      totalInputTonText: formatTon(totalInputKgRat),
      totalTheoTonText: formatTon(totalTheoKgRat),
      totalActualKgText: formatKg(totalActualKgRat, 2),
      totalActualTonText: formatTon(totalActualKgRat),
      groups: formattedGroups
    };
  }

  // ---- Mode 2: 包数算负差（主显示单位：吨） ----
  // 公式：包数 × 包重 × 负差系数（Φ12: 0.952, Φ14-20: 0.962, Φ22-32: 0.972）
  function calculateNegDiffFromBundles(input) {
    const spec = ensureSpec(input.spec);
    const stdNegFactorStr = NEG_DIFF_FACTOR_STR[spec];
    const hasCustomNeg = input.customNegFactor !== undefined && String(input.customNegFactor).trim() !== '';
    const negFactorRat = hasCustomNeg
      ? parseDecimalRat(input.customNegFactor, '负差系数', { allowZero: false, maxDecimals: 6 })
      : parseDecimalRat(stdNegFactorStr, '负差系数', { allowZero: false, maxDecimals: 6 });
    const negFactorStr = ratToTrimmed(negFactorRat, 6);
    const isCustomNegFactor = negFactorStr !== stdNegFactorStr;
    const diffInfo = calcDiffPercentInfo(negFactorRat);

    const nineBundlesRat = parseDecimalRat(input.nineBundles, '9米包数', { allowZero: true, maxDecimals: 2 });
    const twelveBundlesRat = parseDecimalRat(input.twelveBundles, '12米包数', { allowZero: true, maxDecimals: 2 });

    const stdNineKg = WEIGHTS_KG[spec].nine;
    const stdTwelveKg = WEIGHTS_KG[spec].twelve;

    const hasCustomNineKg = input.customNineWeightKg !== undefined && String(input.customNineWeightKg).trim() !== '';
    const nineWeightRat = hasCustomNineKg
      ? parseDecimalRat(input.customNineWeightKg, '9米整包重', { allowZero: false, maxDecimals: 3 })
      : makeRat(BigInt(stdNineKg), 1n);

    const hasCustomTwelveKg = input.customTwelveWeightKg !== undefined && String(input.customTwelveWeightKg).trim() !== '';
    const twelveWeightRat = hasCustomTwelveKg
      ? parseDecimalRat(input.customTwelveWeightKg, '12米整包重', { allowZero: false, maxDecimals: 3 })
      : makeRat(BigInt(stdTwelveKg), 1n);

    const breakdown = [];
    let totalBundlesRat = { n: 0n, d: 1n };
    let totalTheoKgRat = { n: 0n, d: 1n };
    let totalActualKgRat = { n: 0n, d: 1n };

    function pushItem(label, bundlesRat, weightKgRat) {
      if (bundlesRat.n <= 0n) return;
      const theoRat = ratMul(bundlesRat, weightKgRat);
      const actualRat = ratMul(theoRat, negFactorRat);
      const deductRat = ratSub(theoRat, actualRat);
      totalBundlesRat = ratAdd(totalBundlesRat, bundlesRat);
      totalTheoKgRat = ratAdd(totalTheoKgRat, theoRat);
      totalActualKgRat = ratAdd(totalActualKgRat, actualRat);

      const bText = ratToTrimmed(bundlesRat, 2);
      const wKgText = formatKg(weightKgRat, 2);
      const wTonText = formatTon(weightKgRat);
      breakdown.push({
        label,
        bundlesText: bText,
        bundleWeightKgText: wKgText,
        bundleWeightTonText: wTonText,
        theoreticalKgText: formatKg(theoRat, 2),
        theoreticalTonText: formatTon(theoRat),
        actualKg: ratToNumber(actualRat),
        actualKgText: formatKg(actualRat, 2),
        actualTonText: formatTon(actualRat),
        deductKgText: formatKg(deductRat, 2),
        deductTonText: formatTon(deductRat),
        formulaText: `${bText} 包 × ${wTonText} 吨 × ${negFactorStr} = ${formatTon(actualRat)} 吨`
      });
    }

    pushItem('9米定尺', nineBundlesRat, nineWeightRat);
    pushItem('12米定尺', twelveBundlesRat, twelveWeightRat);

    const customRows = Array.isArray(input.customRows) ? input.customRows : [];
    customRows.forEach((row, idx) => {
      const rawB = String(row && row.bundles != null ? row.bundles : '').trim();
      const rawW = String(row && row.bundleWeightKg != null ? row.bundleWeightKg : '').trim();
      if (rawB === '' && rawW === '') return;
      const bRat = parseDecimalRat(rawB, `自定义第 ${idx + 1} 组包数`, { allowZero: false, maxDecimals: 2 });
      const wRat = parseDecimalRat(rawW, `自定义第 ${idx + 1} 组单包重`, { allowZero: false, maxDecimals: 3 });
      const customLabel = String(row.label || '').trim() || `自定义第 ${idx + 1} 组`;
      pushItem(customLabel, bRat, wRat);
    });

    if (breakdown.length === 0) {
      throw new Error('请至少填写 9米包数、12米包数或自定义包数');
    }

    const totalDeductKgRat = ratSub(totalTheoKgRat, totalActualKgRat);
    const formulaText = breakdown.length === 1
      ? breakdown[0].formulaText
      : `理计总重 ${formatTon(totalTheoKgRat)} 吨 × ${negFactorStr} = ${formatTon(totalActualKgRat)} 吨`;

    return {
      spec,
      negFactorStr,
      stdNegFactorStr,
      isCustomNegFactor,
      diffInfo,
      totalBundlesText: ratToTrimmed(totalBundlesRat, 2),
      totalTheoreticalKg: ratToNumber(totalTheoKgRat),
      totalTheoreticalKgText: formatKg(totalTheoKgRat, 2),
      totalTheoreticalTonText: formatTon(totalTheoKgRat),
      totalActualKg: ratToNumber(totalActualKgRat),
      totalActualKgText: formatKg(totalActualKgRat, 2),
      totalActualTonText: formatTon(totalActualKgRat),
      totalDeductKg: ratToNumber(totalDeductKgRat),
      totalDeductKgText: formatKg(totalDeductKgRat, 2),
      totalDeductTonText: formatTon(totalDeductKgRat),
      breakdown,
      formulaText
    };
  }

  // ---- Mode 3: 钢重与数量算理论重、负差实重及可出包数 ----
  // 1) 钢坯总重 = ∑(单根钢重 × 数量)
  // 2) 可出包数 = 钢坯总重 × 算包系数(1.0299/1.0199/1.0099) ÷ (9m/12m)整包重量（四舍五入取整）
  // 3) 成品理论重 = 可出包数 × 整包重；实际负差重 = 可出包数 × 整包重 × 负差系数(0.952/0.962/0.972)
  function calculateFromSteelBillets(input) {
    const spec = ensureSpec(input.spec);
    const length = ensureLength(input.length);
    const unit = input.unit === 'ton' ? 'ton' : 'kg';
    const rawRows = Array.isArray(input.rows) ? input.rows : [];

    const groups = [];
    let totalQty = 0;
    let totalBilletKgRat = { n: 0n, d: 1n };

    rawRows.forEach((row, idx) => {
      const wRaw = String(row && row.unitWeight != null ? row.unitWeight : '').trim();
      const qRaw = String(row && row.quantity != null ? row.quantity : '').trim();
      if (wRaw === '' && qRaw === '') return;

      const wRat = parseDecimalRat(wRaw, `第 ${idx + 1} 组单根钢重`, { allowZero: false, maxDecimals: 4 });
      const qRat = parseDecimalRat(qRaw, `第 ${idx + 1} 组数量`, { allowZero: false, maxDecimals: 0 });
      const qtyInt = Number(ratToFixed(qRat, 0));
      const unitKgRat = unit === 'ton' ? ratMul(wRat, { n: 1000n, d: 1n }) : wRat;
      const groupKgRat = ratMul(unitKgRat, makeRat(BigInt(qtyInt), 1n));

      totalQty += qtyInt;
      totalBilletKgRat = ratAdd(totalBilletKgRat, groupKgRat);

      groups.push({
        index: groups.length + 1,
        unitWeightText: unit === 'ton'
          ? `${formatGrouped(ratToTrimmed(wRat, 4))} 吨`
          : `${formatKg(unitKgRat, 2)} kg`,
        unitKgText: formatKg(unitKgRat, 2),
        qty: qtyInt,
        groupKgText: formatKg(groupKgRat, 2),
        groupTonText: formatTon(groupKgRat)
      });
    });

    if (groups.length === 0) {
      throw new Error('请至少填写一组单根钢重与数量');
    }

    const stdBundleFactorStr = BUNDLE_FACTOR_STR[spec];
    const hasCustomBF = input.customBundleFactor !== undefined && String(input.customBundleFactor).trim() !== '';
    const bundleFactorRat = hasCustomBF
      ? parseDecimalRat(input.customBundleFactor, '算包数系数', { allowZero: false, maxDecimals: 6 })
      : parseDecimalRat(stdBundleFactorStr, '算包数系数', { allowZero: false, maxDecimals: 6 });
    const bundleFactorStr = ratToTrimmed(bundleFactorRat, 6);
    const isCustomBundleFactor = bundleFactorStr !== stdBundleFactorStr;

    const stdNegFactorStr = NEG_DIFF_FACTOR_STR[spec];
    const hasCustomNF = input.customNegFactor !== undefined && String(input.customNegFactor).trim() !== '';
    const negFactorRat = hasCustomNF
      ? parseDecimalRat(input.customNegFactor, '负差系数', { allowZero: false, maxDecimals: 6 })
      : parseDecimalRat(stdNegFactorStr, '负差系数', { allowZero: false, maxDecimals: 6 });
    const negFactorStr = ratToTrimmed(negFactorRat, 6);
    const isCustomNegFactor = negFactorStr !== stdNegFactorStr;
    const diffInfo = calcDiffPercentInfo(negFactorRat);

    const stdBundleKg = WEIGHTS_KG[spec][length];
    const hasCustomBW = input.customBundleWeightKg !== undefined && String(input.customBundleWeightKg).trim() !== '';
    const bundleWeightKgRat = hasCustomBW
      ? parseDecimalRat(input.customBundleWeightKg, '整包重量', { allowZero: false, maxDecimals: 3 })
      : makeRat(BigInt(stdBundleKg), 1n);
    const isCustomBundleWeight = ratToTrimmed(bundleWeightKgRat, 3) !== String(stdBundleKg);

    // 1. 按当前规格老公式算可出包数
    const adjustedKgRat = ratMul(totalBilletKgRat, bundleFactorRat);
    const exactBundlesRat = ratDiv(adjustedKgRat, bundleWeightKgRat);
    const floorBundles = ratFloorInt(exactBundlesRat);
    const roundBundles = ratRoundInt(exactBundlesRat);
    const ceilBundles = ratCeilInt(exactBundlesRat);
    const remainderAdjustedKgRat = ratSub(adjustedKgRat, ratMul(makeRat(BigInt(floorBundles), 1n), bundleWeightKgRat));

    // 不乘系数理论直除包数参考
    const rawBundlesRat = ratDiv(totalBilletKgRat, bundleWeightKgRat);

    // 2. 这批出货的成品理论重 & 负差实际重（吨）
    const theoFinishedKgRat = ratMul(makeRat(BigInt(roundBundles), 1n), bundleWeightKgRat);
    const actualFinishedKgRat = ratMul(theoFinishedKgRat, negFactorRat);
    const deductKgRat = ratSub(theoFinishedKgRat, actualFinishedKgRat);

    // 3. 另一长度同屏对比
    const otherLen = length === 'nine' ? 'twelve' : 'nine';
    const otherBundleKg = WEIGHTS_KG[spec][otherLen];
    const otherBundleKgRat = makeRat(BigInt(otherBundleKg), 1n);
    const otherExactBundlesRat = ratDiv(adjustedKgRat, otherBundleKgRat);
    const otherRound = ratRoundInt(otherExactBundlesRat);
    const otherFloor = ratFloorInt(otherExactBundlesRat);
    const otherTheoKgRat = ratMul(makeRat(BigInt(otherRound), 1n), otherBundleKgRat);
    const otherActualKgRat = ratMul(otherTheoKgRat, negFactorRat);

    const lengthLabel = length === 'nine' ? '9米' : '12米';
    const otherLengthLabel = otherLen === 'nine' ? '9米' : '12米';

    const formulaBilletText = groups.length === 1
      ? `钢坯：${groups[0].unitWeightText} × ${groups[0].qty} 支 = ${formatTon(totalBilletKgRat)} 吨（${formatKg(totalBilletKgRat, 2)} kg）`
      : `钢坯：共 ${groups.length} 组 ${totalQty} 支 = ${formatTon(totalBilletKgRat)} 吨（${formatKg(totalBilletKgRat, 2)} kg）`;

    const formulaBundleText = `出包：${formatKg(totalBilletKgRat, 2)} kg × ${bundleFactorStr} ÷ ${formatKg(bundleWeightKgRat, 2)} kg = ${ratToFixed(exactBundlesRat, 2)} ≈ ${roundBundles} 包`;
    const formulaNegDiffText = `负差：${roundBundles} 包 × ${formatTon(bundleWeightKgRat)} 吨 × ${negFactorStr} = ${formatTon(actualFinishedKgRat)} 吨`;

    return {
      spec,
      length,
      lengthLabel,
      unit,
      groups,
      totalQty,
      totalBilletKg: ratToNumber(totalBilletKgRat),
      totalBilletKgText: formatKg(totalBilletKgRat, 2),
      totalBilletTonText: formatTon(totalBilletKgRat),
      bundleWeightKgText: formatKg(bundleWeightKgRat, 2),
      bundleWeightTonText: formatTon(bundleWeightKgRat),
      isCustomBundleWeight,
      bundleFactorStr,
      isCustomBundleFactor,
      negFactorStr,
      isCustomNegFactor,
      diffInfo,
      adjustedKgText: formatKg(adjustedKgRat, 2),
      adjustedTonText: formatTon(adjustedKgRat),
      rawBundlesFixed2: ratToFixed(rawBundlesRat, 2),
      rawRoundBundles: ratRoundInt(rawBundlesRat),
      exactBundlesFixed2: ratToFixed(exactBundlesRat, 2),
      floorBundles,
      roundBundles,
      ceilBundles,
      remainderAdjustedKgText: formatKg(remainderAdjustedKgRat, 2),
      theoFinishedKgText: formatKg(theoFinishedKgRat, 2),
      theoFinishedTonText: formatTon(theoFinishedKgRat),
      actualFinishedKgText: formatKg(actualFinishedKgRat, 2),
      actualFinishedTonText: formatTon(actualFinishedKgRat),
      deductTonText: formatTon(deductKgRat),
      deductKgText: formatKg(deductKgRat, 2),
      formulaBilletText,
      formulaBundleText,
      formulaNegDiffText,
      otherLength: {
        length: otherLen,
        lengthLabel: otherLengthLabel,
        bundleWeightKgText: formatGrouped(String(otherBundleKg)),
        exactBundlesFixed2: ratToFixed(otherExactBundlesRat, 2),
        floorBundles: otherFloor,
        roundBundles: otherRound,
        theoFinishedTonText: formatTon(otherTheoKgRat),
        actualFinishedTonText: formatTon(otherActualKgRat)
      }
    };
  }

  function getSpecReferenceTable() {
    return SPECS.map(spec => {
      const negFactorStr = NEG_DIFF_FACTOR_STR[spec];
      const negFactorRat = parseDecimalRat(negFactorStr, '负差系数', { allowZero: false, maxDecimals: 6 });
      return {
        spec,
        nineKg: WEIGHTS_KG[spec].nine,
        twelveKg: WEIGHTS_KG[spec].twelve,
        ninePieces: PIECES_PER_BUNDLE[spec].nine,
        twelvePieces: PIECES_PER_BUNDLE[spec].twelve,
        bundleFactorStr: BUNDLE_FACTOR_STR[spec],
        bundleGroup: getBundleGroupLabel(spec),
        negFactorStr,
        negGroup: getNegDiffGroupLabel(spec),
        diffLabel: calcDiffPercentInfo(negFactorRat).label
      };
    });
  }

  const api = {
    WEIGHTS_KG,
    PIECES_PER_BUNDLE,
    BUNDLE_FACTOR_STR,
    NEG_DIFF_FACTOR_STR,
    SPECS,
    getBundleGroupLabel,
    getNegDiffGroupLabel,
    getSpecReferenceTable,
    calculateBundlesFromWeight,
    summarizeSeqEntries,
    calculateNegDiffFromBundles,
    calculateFromSteelBillets,
    formatGrouped
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  global.BundleCalc = api;
})(typeof window !== 'undefined' ? window : globalThis);
