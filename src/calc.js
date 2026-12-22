(function (global) {
  'use strict';

  // 新棒材标准理论整包重量（kg）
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

  // 标准每包支数（供参数速查参考）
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

  // 算包系数：重量 × 算包系数 ÷ (9m/12m)整包重量 = 包数（四舍五入取整）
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

  // 实重系数：理论重量 × 实重系数 = 实际重量
  const ACTUAL_FACTOR_STR = Object.freeze({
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

  function getSpecGroupLabel(spec) {
    const s = String(spec);
    if (s === '12') return 'Φ12';
    if (['14', '16', '18', '20'].includes(s)) return 'Φ14–Φ20';
    return 'Φ22–Φ32';
  }

  // ---- Exact BigInt Rational Math (zero floating-point drift) ----
  const ZERO = { n: 0n, d: 1n };
  const ONE = { n: 1n, d: 1n };
  const THOUSAND = { n: 1000n, d: 1n };
  const HUNDRED = { n: 100n, d: 1n };

  function bigAbs(x) { return x < 0n ? -x : x; }

  function bigGcd(a, b) {
    let x = bigAbs(a), y = bigAbs(b);
    while (y !== 0n) { const t = x % y; x = y; y = t; }
    return x || 1n;
  }

  function rat(n, d) {
    if (d === 0n) throw new Error('除数不能为 0');
    if (n === 0n) return ZERO;
    let num = n, den = d;
    if (den < 0n) { num = -num; den = -den; }
    const g = bigGcd(num, den);
    return { n: num / g, d: den / g };
  }

  function parseRat(value, label, opts) {
    const { allowZero = false, maxDecimals = 6 } = opts || {};
    const raw = String(value == null ? '' : value).trim().replace(/,/g, '');
    if (raw === '') {
      if (allowZero) return ZERO;
      throw new Error(`请填写${label}`);
    }
    if (!/^\d+(?:\.\d+)?$/.test(raw)) {
      throw new Error(`${label}请填写有效${allowZero ? '非负' : '正'}数`);
    }
    const [intPart, fracPart = ''] = raw.split('.');
    if (fracPart.length > maxDecimals) {
      throw new Error(`${label}最多 ${maxDecimals} 位小数`);
    }
    const scale = 10n ** BigInt(fracPart.length);
    const num = BigInt(intPart + fracPart);
    if (!allowZero && num <= 0n) {
      throw new Error(`${label}必须大于 0`);
    }
    return rat(num, scale);
  }

  function add(a, b) { return rat(a.n * b.d + b.n * a.d, a.d * b.d); }
  function sub(a, b) { return rat(a.n * b.d - b.n * a.d, a.d * b.d); }
  function mul(a, b) { return rat(a.n * b.n, a.d * b.d); }
  function div(a, b) {
    if (b.n === 0n) throw new Error('除数不能为 0');
    return rat(a.n * b.d, a.d * b.n);
  }

  // Exact half-up rounding (45.5 -> 46, 45.6 -> 46)
  function toFixed(r, digits) {
    const neg = r.n < 0n;
    const absN = bigAbs(r.n);
    const scale = 10n ** BigInt(digits);
    const scaled = absN * scale;
    const q = scaled / r.d;
    const rem = scaled % r.d;
    const rounded = rem * 2n >= r.d ? q + 1n : q;
    if (digits === 0) return (neg && rounded > 0n ? '-' : '') + rounded.toString();
    const s = rounded.toString().padStart(digits + 1, '0');
    return (neg && rounded > 0n ? '-' : '') + `${s.slice(0, -digits)}.${s.slice(-digits)}`;
  }

  function toTrimmed(r, maxDigits) {
    const f = toFixed(r, maxDigits);
    return f.includes('.') ? f.replace(/(\.\d*?[1-9])0+$/, '$1').replace(/\.0+$/, '') : f;
  }

  function roundInt(r) { return Number(toFixed(r, 0)); }
  function floorInt(r) { return Number(r.n / r.d); }
  function toNum(r) { return Number(toFixed(r, 6)); }

  function fmtGroup(numStr) {
    const s = String(numStr);
    const neg = s.startsWith('-');
    const body = neg ? s.slice(1) : s;
    const [intPart, frac] = body.split('.');
    const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return (neg ? '-' : '') + (frac !== undefined ? `${grouped}.${frac}` : grouped);
  }

  function fmtKg(r, maxDec = 2) { return fmtGroup(toTrimmed(r, maxDec)); }
  function fmtTon(r) { return fmtGroup(toFixed(div(r, THOUSAND), 3)); }

  const TWO = { n: 2n, d: 1n };

  // 地磅 2kg 分度取双数：四舍五入到最接近的 2kg（吨的第 3 位小数恒为双数 0/2/4/6/8）
  function roundEven2Kg(kgRat) {
    const half = div(kgRat, TWO);
    const k = BigInt(toFixed(half, 0));
    return rat(k * 2n, 1n);
  }

  function diffLabelFromFactor(factorRat) {
    const pct = mul(sub(factorRat, ONE), HUNDRED);
    const txt = toTrimmed(pct, 2);
    return `${pct.n > 0n ? '+' : ''}${txt}%`;
  }

  function checkSpec(spec) {
    const s = String(spec);
    if (!WEIGHTS_KG[s]) throw new Error('请选择有效规格（Φ12–Φ32）');
    return s;
  }

  function checkLen(len) {
    const l = String(len);
    if (l !== 'nine' && l !== 'twelve') throw new Error('请选择 9米 或 12米');
    return l;
  }

  // ---- 1. 重量算包数（四舍五入直接取整 + 同时给出理论/实际重量） ----
  function calcBundlesByWeight(input) {
    const spec = checkSpec(input.spec);
    const length = checkLen(input.length);
    const unit = input.unit === 'ton' ? 'ton' : 'kg';
    const rawW = parseRat(input.weight, '重量', { maxDecimals: 4 });
    const weightKg = unit === 'ton' ? mul(rawW, THOUSAND) : rawW;

    const stdBF = BUNDLE_FACTOR_STR[spec];
    const bf = String(input.customBundleFactor || '').trim()
      ? parseRat(input.customBundleFactor, '算包系数')
      : parseRat(stdBF, '算包系数');
    const bfStr = toTrimmed(bf, 6);

    const stdBW = WEIGHTS_KG[spec][length];
    const bwKg = String(input.customBundleWeightKg || '').trim()
      ? parseRat(input.customBundleWeightKg, '整包重量', { maxDecimals: 3 })
      : rat(BigInt(stdBW), 1n);

    const afStr = ACTUAL_FACTOR_STR[spec];
    const af = parseRat(afStr, '实重系数');

    const adjustedKg = mul(weightKg, bf);
    const exactBundles = div(adjustedKg, bwKg);
    const roundBundles = roundInt(exactBundles);
    const floorBundles = floorInt(exactBundles);

    const theoryKg = mul(rat(BigInt(roundBundles), 1n), bwKg);
    const actualKg = roundEven2Kg(mul(theoryKg, af));

    const lengthLabel = length === 'nine' ? '9米' : '12米';
    const otherLen = length === 'nine' ? 'twelve' : 'nine';
    const otherBwKg = rat(BigInt(WEIGHTS_KG[spec][otherLen]), 1n);
    const otherExact = div(adjustedKg, otherBwKg);

    return {
      spec,
      length,
      lengthLabel,
      unit,
      inputWeightKg: toNum(weightKg),
      inputKgText: fmtKg(weightKg),
      inputTonText: fmtTon(weightKg),
      bundleWeightKg: toNum(bwKg),
      bundleWeightKgText: fmtKg(bwKg),
      bundleWeightTonText: fmtTon(bwKg),
      bundleFactorStr: bfStr,
      actualFactorStr: afStr,
      exactBundlesText: toFixed(exactBundles, 2),
      roundBundles,
      floorBundles,
      theoryTonText: fmtTon(theoryKg),
      theoryKgText: fmtKg(theoryKg),
      actualTonText: fmtTon(actualKg),
      actualKgText: fmtKg(actualKg),
      formulaText: `${fmtKg(weightKg)} kg × ${bfStr} ÷ ${fmtKg(bwKg)} kg = ${toFixed(exactBundles, 2)} ≈ ${roundBundles} 包`,
      otherLength: {
        length: otherLen,
        lengthLabel: otherLen === 'nine' ? '9米' : '12米',
        bundleWeightTonText: fmtTon(otherBwKg),
        roundBundles: roundInt(otherExact),
        exactBundlesText: toFixed(otherExact, 2)
      }
    };
  }

  // ---- 1b. 序号逐条汇总（每个序号小计 + 全部总包数/理论重/实际重） ----
  function summarizeSeqList(entries) {
    const list = Array.isArray(entries) ? entries : [];
    const map = new Map();
    const groups = [];

    let totalBundles = 0;
    let totalInputKg = ZERO;
    let totalTheoryKg = ZERO;
    let totalActualKg = ZERO;

    for (const item of list) {
      const seq = String(item.seq || '未编号').trim() || '未编号';
      const bundles = Number(item.roundBundles) || 0;
      const inKg = parseRat(String(item.inputWeightKg || 0), '重量', { allowZero: true, maxDecimals: 4 });
      const bwKg = parseRat(
        String(item.bundleWeightKg || WEIGHTS_KG[item.spec][item.length]),
        '整包重',
        { maxDecimals: 3 }
      );
      const af = parseRat(ACTUAL_FACTOR_STR[item.spec] || '0.972', '实重系数');
      const thKg = mul(rat(BigInt(bundles), 1n), bwKg);
      const acKg = roundEven2Kg(mul(thKg, af));

      totalBundles += bundles;
      totalInputKg = add(totalInputKg, inKg);
      totalTheoryKg = add(totalTheoryKg, thKg);
      totalActualKg = add(totalActualKg, acKg);

      let g = map.get(seq);
      if (!g) {
        g = { seq, bundles: 0, inputKg: ZERO, theoryKg: ZERO, actualKg: ZERO, items: [] };
        map.set(seq, g);
        groups.push(g);
      }
      g.bundles += bundles;
      g.inputKg = add(g.inputKg, inKg);
      g.theoryKg = add(g.theoryKg, thKg);
      g.actualKg = add(g.actualKg, acKg);
      g.items.push({ ...item, theoryTonText: fmtTon(thKg), actualTonText: fmtTon(acKg) });
    }

    return {
      entryCount: list.length,
      seqCount: groups.length,
      totalBundles,
      totalInputKgText: fmtKg(totalInputKg),
      totalInputTonText: fmtTon(totalInputKg),
      totalTheoryTonText: fmtTon(totalTheoryKg),
      totalActualTonText: fmtTon(totalActualKg),
      groups: groups.map(g => ({
        seq: g.seq,
        bundles: g.bundles,
        count: g.items.length,
        inputKgText: fmtKg(g.inputKg),
        inputTonText: fmtTon(g.inputKg),
        theoryTonText: fmtTon(g.theoryKg),
        actualTonText: fmtTon(g.actualKg),
        items: g.items
      }))
    };
  }

  // ---- 2. 包数算重量（直接并排给出 理论重量(吨) & 实际重量(吨)） ----
  function calcWeightsByBundles(input) {
    const spec = checkSpec(input.spec);
    const stdAF = ACTUAL_FACTOR_STR[spec];
    const af = String(input.customActualFactor || '').trim()
      ? parseRat(input.customActualFactor, '实重系数')
      : parseRat(stdAF, '实重系数');
    const afStr = toTrimmed(af, 6);

    const nineB = parseRat(input.nineBundles, '9米包数', { allowZero: true, maxDecimals: 2 });
    const twelveB = parseRat(input.twelveBundles, '12米包数', { allowZero: true, maxDecimals: 2 });

    const nineW = String(input.customNineKg || '').trim()
      ? parseRat(input.customNineKg, '9米包重', { maxDecimals: 3 })
      : rat(BigInt(WEIGHTS_KG[spec].nine), 1n);
    const twelveW = String(input.customTwelveKg || '').trim()
      ? parseRat(input.customTwelveKg, '12米包重', { maxDecimals: 3 })
      : rat(BigInt(WEIGHTS_KG[spec].twelve), 1n);

    const breakdown = [];
    let totalBundles = ZERO;
    let totalTheoryKg = ZERO;
    let totalActualKg = ZERO;

    function pushRow(label, bRat, wKgRat) {
      if (bRat.n <= 0n) return;
      const thKg = mul(bRat, wKgRat);
      const acKg = roundEven2Kg(mul(thKg, af));
      totalBundles = add(totalBundles, bRat);
      totalTheoryKg = add(totalTheoryKg, thKg);
      totalActualKg = add(totalActualKg, acKg);
      const bText = toTrimmed(bRat, 2);
      const wTonText = fmtTon(wKgRat);
      breakdown.push({
        label,
        bundlesText: bText,
        bundleTonText: wTonText,
        theoryTonText: fmtTon(thKg),
        actualTonText: fmtTon(acKg),
        actualKgText: fmtKg(acKg, 0),
        formulaText: `${bText}包 × ${wTonText}吨 = 理论 ${fmtTon(thKg)}吨 ｜ 实际 ${fmtTon(acKg)}吨`
      });
    }

    pushRow('9米', nineB, nineW);
    pushRow('12米', twelveB, twelveW);

    const customRows = Array.isArray(input.customRows) ? input.customRows : [];
    customRows.forEach((r, idx) => {
      const bRaw = String(r && r.bundles != null ? r.bundles : '').trim();
      const wRaw = String(r && r.bundleWeightKg != null ? r.bundleWeightKg : '').trim();
      if (!bRaw && !wRaw) return;
      const bRat = parseRat(bRaw, `自定义第${idx + 1}组包数`, { maxDecimals: 2 });
      const wRat = parseRat(wRaw, `自定义第${idx + 1}组包重`, { maxDecimals: 3 });
      pushRow(`自定义${idx + 1}`, bRat, wRat);
    });

    if (breakdown.length === 0) {
      throw new Error('请填写 9米 或 12米 包数');
    }

    const diffKg = sub(totalTheoryKg, totalActualKg);
    const formulaText = breakdown.length === 1
      ? `${breakdown[0].bundlesText}包 × ${breakdown[0].bundleTonText}吨 × ${afStr} = ${fmtTon(totalActualKg)} 吨`
      : `理论 ${fmtTon(totalTheoryKg)} 吨 × ${afStr} = 实际 ${fmtTon(totalActualKg)} 吨`;

    return {
      spec,
      actualFactorStr: afStr,
      diffPercentLabel: diffLabelFromFactor(af),
      totalBundlesText: toTrimmed(totalBundles, 2),
      theoryTonText: fmtTon(totalTheoryKg),
      theoryKgText: fmtKg(totalTheoryKg),
      actualTonText: fmtTon(totalActualKg),
      actualKgText: fmtKg(totalActualKg),
      diffTonText: fmtTon(diffKg),
      breakdown,
      formulaText
    };
  }

  // ---- 3. 钢重算包（单根钢重 × 数量 → 钢坯总重、理论重量、实际重量、可出包数） ----
  function calcFromSteelBillets(input) {
    const spec = checkSpec(input.spec);
    const length = checkLen(input.length);
    const unit = input.unit === 'ton' ? 'ton' : 'kg';
    const rawRows = Array.isArray(input.rows) ? input.rows : [];

    const groups = [];
    let totalQty = 0;
    let totalBilletKg = ZERO;

    rawRows.forEach((r, idx) => {
      const wRaw = String(r && r.unitWeight != null ? r.unitWeight : '').trim();
      const qRaw = String(r && r.quantity != null ? r.quantity : '').trim();
      if (!wRaw && !qRaw) return;
      const wRat = parseRat(wRaw, `第${idx + 1}组单根钢重`, { maxDecimals: 4 });
      const qRat = parseRat(qRaw, `第${idx + 1}组数量`, { maxDecimals: 0 });
      const qty = Number(toFixed(qRat, 0));
      const unitKg = unit === 'ton' ? mul(wRat, THOUSAND) : wRat;
      const groupKg = mul(unitKg, rat(BigInt(qty), 1n));
      totalQty += qty;
      totalBilletKg = add(totalBilletKg, groupKg);
      groups.push({
        index: groups.length + 1,
        unitText: unit === 'ton' ? `${fmtGroup(toTrimmed(wRat, 4))}吨` : `${fmtKg(unitKg)}kg`,
        qty,
        tonText: fmtTon(groupKg),
        kgText: fmtKg(groupKg)
      });
    });

    if (groups.length === 0) {
      throw new Error('请填写单根钢重和数量');
    }

    const bf = String(input.customBundleFactor || '').trim()
      ? parseRat(input.customBundleFactor, '算包系数')
      : parseRat(BUNDLE_FACTOR_STR[spec], '算包系数');
    const bfStr = toTrimmed(bf, 6);

    const af = String(input.customActualFactor || '').trim()
      ? parseRat(input.customActualFactor, '实重系数')
      : parseRat(ACTUAL_FACTOR_STR[spec], '实重系数');
    const afStr = toTrimmed(af, 6);

    const bwKg = String(input.customBundleWeightKg || '').trim()
      ? parseRat(input.customBundleWeightKg, '整包重量', { maxDecimals: 3 })
      : rat(BigInt(WEIGHTS_KG[spec][length]), 1n);

    // 可出包数（四舍五入整数）
    const adjustedKg = mul(totalBilletKg, bf);
    const exactBundles = div(adjustedKg, bwKg);
    const roundBundles = roundInt(exactBundles);

    // 成品理论重量 & 实际重量（2kg双数，吨）
    const theoryKg = mul(rat(BigInt(roundBundles), 1n), bwKg);
    const actualKg = roundEven2Kg(mul(theoryKg, af));

    const lengthLabel = length === 'nine' ? '9米' : '12米';
    const otherLen = length === 'nine' ? 'twelve' : 'nine';
    const otherBwKg = rat(BigInt(WEIGHTS_KG[spec][otherLen]), 1n);
    const otherRound = roundInt(div(adjustedKg, otherBwKg));
    const otherTheoryKg = mul(rat(BigInt(otherRound), 1n), otherBwKg);
    const otherActualKg = roundEven2Kg(mul(otherTheoryKg, af));

    const formulaLine1 = groups.length === 1
      ? `钢坯：${groups[0].unitText} × ${groups[0].qty}支 = ${fmtTon(totalBilletKg)} 吨`
      : `钢坯：${groups.length}组共 ${totalQty}支 = ${fmtTon(totalBilletKg)} 吨`;
    const formulaLine2 = `出包：${fmtKg(totalBilletKg)}kg × ${bfStr} ÷ ${fmtKg(bwKg)}kg = ${toFixed(exactBundles, 2)} ≈ ${roundBundles} 包`;
    const formulaLine3 = `重量：理论 ${fmtTon(theoryKg)} 吨 ｜ 实际(×${afStr}) ${fmtTon(actualKg)} 吨`;

    return {
      spec,
      length,
      lengthLabel,
      groups,
      totalQty,
      billetTonText: fmtTon(totalBilletKg),
      billetKgText: fmtKg(totalBilletKg),
      bundleWeightTonText: fmtTon(bwKg),
      bundleWeightKgText: fmtKg(bwKg),
      bundleFactorStr: bfStr,
      actualFactorStr: afStr,
      diffPercentLabel: diffLabelFromFactor(af),
      exactBundlesText: toFixed(exactBundles, 2),
      roundBundles,
      theoryTonText: fmtTon(theoryKg),
      theoryKgText: fmtKg(theoryKg),
      actualTonText: fmtTon(actualKg),
      actualKgText: fmtKg(actualKg),
      formulaLine1,
      formulaLine2,
      formulaLine3,
      otherLength: {
        length: otherLen,
        lengthLabel: otherLen === 'nine' ? '9米' : '12米',
        roundBundles: otherRound,
        theoryTonText: fmtTon(otherTheoryKg),
        actualTonText: fmtTon(otherActualKg)
      }
    };
  }

  // ---- 4. 理论重量算实际重量（输入理论总量 → 按规格实重系数算出实际重量，2kg双数） ----
  function calcActualFromTheory(input) {
    const spec = checkSpec(input.spec);
    const unit = input.unit === 'kg' ? 'kg' : 'ton';
    const rawW = parseRat(input.weight, '理论重量', { maxDecimals: 4 });
    const theoryKg = unit === 'ton' ? mul(rawW, THOUSAND) : rawW;

    const stdAF = ACTUAL_FACTOR_STR[spec];
    const af = String(input.customActualFactor || '').trim()
      ? parseRat(input.customActualFactor, '实重系数')
      : parseRat(stdAF, '实重系数');
    const afStr = toTrimmed(af, 6);

    const rawActualKg = mul(theoryKg, af);
    const actualKg = roundEven2Kg(rawActualKg);
    const diffKg = sub(theoryKg, actualKg);

    const rawActualTonText = fmtTon(rawActualKg);
    const actualTonText = fmtTon(actualKg);
    const adjusted = rawActualTonText !== actualTonText;

    const formulaText = adjusted
      ? `${fmtTon(theoryKg)} 吨 × ${afStr} = ${rawActualTonText} 吨 → 磅重双数 ${actualTonText} 吨`
      : `${fmtTon(theoryKg)} 吨 × ${afStr} = ${actualTonText} 吨`;

    return {
      spec,
      unit,
      actualFactorStr: afStr,
      diffPercentLabel: diffLabelFromFactor(af),
      theoryTonText: fmtTon(theoryKg),
      theoryKgText: fmtKg(theoryKg),
      rawActualTonText,
      actualTonText,
      actualKgText: fmtKg(actualKg, 0),
      diffTonText: fmtTon(diffKg),
      adjustedToEven: adjusted,
      formulaText
    };
  }

  function getSpecTable() {
    return SPECS.map(spec => {
      const afStr = ACTUAL_FACTOR_STR[spec];
      const af = parseRat(afStr, '实重系数');
      return {
        spec,
        nineKg: WEIGHTS_KG[spec].nine,
        twelveKg: WEIGHTS_KG[spec].twelve,
        nineTon: (WEIGHTS_KG[spec].nine / 1000).toFixed(3),
        twelveTon: (WEIGHTS_KG[spec].twelve / 1000).toFixed(3),
        ninePieces: PIECES_PER_BUNDLE[spec].nine,
        twelvePieces: PIECES_PER_BUNDLE[spec].twelve,
        bundleFactorStr: BUNDLE_FACTOR_STR[spec],
        actualFactorStr: afStr,
        diffLabel: diffLabelFromFactor(af)
      };
    });
  }

  const api = {
    WEIGHTS_KG,
    PIECES_PER_BUNDLE,
    BUNDLE_FACTOR_STR,
    ACTUAL_FACTOR_STR,
    SPECS,
    getSpecGroupLabel,
    getSpecTable,
    calcBundlesByWeight,
    summarizeSeqList,
    calcWeightsByBundles,
    calcFromSteelBillets,
    calcActualFromTheory,
    fmtGroup
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.SteelBundleApp = api;
})(typeof window !== 'undefined' ? window : globalThis);
