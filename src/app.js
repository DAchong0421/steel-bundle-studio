(() => {
  'use strict';

  const C = window.SteelBundleApp;
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  function el(tag, text, cls) {
    const n = document.createElement(tag);
    if (text !== undefined && text !== null) n.textContent = String(text);
    if (cls) n.className = cls;
    return n;
  }

  let toastTimer = null;
  function toast(msg) {
    const node = $('#toast');
    node.textContent = msg;
    node.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => node.classList.remove('show'), 1900);
  }

  async function copyText(text) {
    if (!text) return;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.cssText = 'position:fixed;opacity:0';
        document.body.append(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
      }
      toast('已复制');
    } catch {
      toast('复制失败');
    }
  }

  // Keep original localStorage keys so saved history & sequence lists stay intact
  const LEDGER_KEY = 'steel_bundle_studio_ledger_v1';
  const SEQ_KEY = 'steel_bundle_studio_seqlog_v1';
  let memLedger = [];
  let memSeq = [];
  let storageOk = true;

  function readStore(key, fallback) {
    if (storageOk) {
      try {
        const v = JSON.parse(localStorage.getItem(key) || '[]');
        if (Array.isArray(v)) return v;
      } catch { storageOk = false; }
    }
    return fallback;
  }

  function readLedger() { memLedger = readStore(LEDGER_KEY, memLedger); return memLedger; }
  function writeLedger(items) {
    memLedger = items.slice(0, 100);
    if (storageOk) { try { localStorage.setItem(LEDGER_KEY, JSON.stringify(memLedger)); } catch { storageOk = false; } }
    $('#ledger-count').textContent = String(memLedger.length);
  }

  function readSeq() { memSeq = readStore(SEQ_KEY, memSeq); return memSeq; }
  function writeSeq(items) {
    memSeq = items;
    if (storageOk) { try { localStorage.setItem(SEQ_KEY, JSON.stringify(memSeq)); } catch { storageOk = false; } }
    renderSeqCard();
  }

  function nowStr() {
    const d = new Date();
    const p = n => String(n).padStart(2, '0');
    return `${d.getMonth() + 1}-${d.getDate()} ${p(d.getHours())}:${p(d.getMinutes())}`;
  }

  function trimDec(s) {
    const str = String(s);
    return str.includes('.') ? str.replace(/(\.\d*?[1-9])0+$/, '$1').replace(/\.0+$/, '') : str;
  }

  function incSeq(raw) {
    const s = String(raw || '').trim();
    if (!s) return '1';
    const m = s.match(/^(.*?)(\d+)$/);
    if (!m) return `${s}-1`;
    return m[1] + String(Number(m[2]) + 1).padStart(m[2].length, '0');
  }

  // ---- App State ----
  const state = {
    spec: '12',
    mode: 'bundles',    // 'bundles' | 'weights' | 'theory' | 'steel'
    bwUnit: 'kg',
    bwLen: 'twelve',
    bwBundleCustom: false,
    bwFactorCustom: false,
    wtAFactorCustom: false,
    wtNineKgCustom: false,
    wtTwelveKgCustom: false,
    thUnit: 'ton',
    thAFactorCustom: false,
    stUnit: 'kg',
    stLen: 'twelve',
    stBundleCustom: false,
    stBFactorCustom: false,
    stAFactorCustom: false
  };

  let latestSnapshot = null;
  let latestBundleRes = null;

  // ---- Spec Bar ----
  function buildSpecGrid() {
    const grid = $('#spec-grid');
    grid.replaceChildren();
    for (const s of C.SPECS) {
      const b = el('button', `Φ${s}`, 'spec-btn');
      b.type = 'button';
      b.dataset.spec = s;
      b.setAttribute('aria-pressed', String(s === state.spec));
      b.addEventListener('click', () => setSpec(s));
      grid.append(b);
    }
  }

  function renderSpecMeta() {
    const w = C.WEIGHTS_KG[state.spec];
    const bf = C.BUNDLE_FACTOR_STR[state.spec];
    const af = C.ACTUAL_FACTOR_STR[state.spec];
    const strip = $('#spec-meta-strip');
    strip.replaceChildren();

    const s1 = el('span');
    s1.append('9m ', el('strong', `${(w.nine / 1000).toFixed(3)}吨`), ' ｜ 12m ', el('strong', `${(w.twelve / 1000).toFixed(3)}吨`));
    const s2 = el('span');
    s2.append('算包 ', el('strong', `×${bf}`, 'em'), ' ｜ 实重 ', el('strong', `×${af}`, 'em'));
    strip.append(s1, s2);
  }

  function syncDefaults() {
    const w = C.WEIGHTS_KG[state.spec];
    const bf = C.BUNDLE_FACTOR_STR[state.spec];
    const af = C.ACTUAL_FACTOR_STR[state.spec];
    const n9 = `${(w.nine / 1000).toFixed(3)} 吨/包`;
    const n12 = `${(w.twelve / 1000).toFixed(3)} 吨/包`;

    $('#bw-nine-sub').textContent = n9;
    $('#bw-twelve-sub').textContent = n12;
    if (!state.bwBundleCustom) { $('#bw-bundle-kg').value = String(w[state.bwLen]); $('#bw-bundle-reset').hidden = true; }
    if (!state.bwFactorCustom) { $('#bw-factor').value = bf; $('#bw-factor-reset').hidden = true; }

    $('#wt-spec-sub').textContent = `Φ${state.spec} 实重 ×${af}`;
    $('#wt-nine-sub').textContent = n9;
    $('#wt-twelve-sub').textContent = n12;
    if (!state.wtAFactorCustom) { $('#wt-afactor').value = af; $('#wt-afactor-reset').hidden = true; }
    if (!state.wtNineKgCustom) { $('#wt-nine-kg').value = String(w.nine); $('#wt-nine-kg-reset').hidden = true; }
    if (!state.wtTwelveKgCustom) { $('#wt-twelve-kg').value = String(w.twelve); $('#wt-twelve-kg-reset').hidden = true; }

    $('#st-nine-sub').textContent = n9;
    $('#st-twelve-sub').textContent = n12;
    if (!state.stBundleCustom) { $('#st-bundle-kg').value = String(w[state.stLen]); $('#st-bundle-reset').hidden = true; }
    if (!state.stBFactorCustom) { $('#st-bfactor').value = bf; $('#st-bfactor-reset').hidden = true; }
    if (!state.stAFactorCustom) { $('#st-afactor').value = af; $('#st-afactor-reset').hidden = true; }

    if (!state.thAFactorCustom) { $('#th-afactor').value = af; $('#th-afactor-reset').hidden = true; }

    updateFoldTags();
  }

  function updateFoldTags() {
    $('#bw-override-tag').textContent = state.bwBundleCustom || state.bwFactorCustom
      ? `已调 ${$('#bw-bundle-kg').value}kg / ×${$('#bw-factor').value}`
      : '标准';
    $('#wt-override-tag').textContent = state.wtAFactorCustom || state.wtNineKgCustom || state.wtTwelveKgCustom
      ? `已调 ×${$('#wt-afactor').value}`
      : '标准';
    $('#th-override-tag').textContent = state.thAFactorCustom
      ? `已调 ×${$('#th-afactor').value}`
      : '标准';
    $('#st-override-tag').textContent = state.stBundleCustom || state.stBFactorCustom || state.stAFactorCustom
      ? `已调 ×${$('#st-bfactor').value} / ×${$('#st-afactor').value}`
      : '标准';
  }

  function setSpec(spec) {
    if (state.spec === spec) return;
    state.spec = spec;
    for (const b of $$('.spec-btn')) b.setAttribute('aria-pressed', String(b.dataset.spec === spec));
    state.bwBundleCustom = state.bwFactorCustom = false;
    state.wtAFactorCustom = state.wtNineKgCustom = state.wtTwelveKgCustom = false;
    state.thAFactorCustom = false;
    state.stBundleCustom = state.stBFactorCustom = state.stAFactorCustom = false;
    renderSpecMeta();
    syncDefaults();
    renderRefTable();
    recalc();
  }

  function setMode(mode) {
    state.mode = mode;
    for (const btn of $$('[data-mode]')) {
      btn.setAttribute('aria-selected', String(btn.dataset.mode === mode));
    }
    for (const m of ['bundles', 'weights', 'theory', 'steel']) {
      $(`#panel-${m}`).hidden = m !== mode;
    }
    recalc();
  }

  // ---- Mode 1: Quick Chips & Unit ----
  function renderBwChips() {
    const row = $('#bw-quick-row');
    row.replaceChildren(el('span', state.bwUnit === 'kg' ? '快填(kg)' : '快填(吨)', 'quick-label'));
    const list = state.bwUnit === 'kg'
      ? [['5万', '50000'], ['10万', '100000'], ['15万', '150000'], ['20万', '200000']]
      : [['50', '50'], ['100', '100'], ['150', '150'], ['200', '200']];
    for (const [label, val] of list) {
      const b = el('button', label, 'q-chip');
      b.type = 'button';
      b.addEventListener('click', () => { $('#bw-weight').value = val; recalc(); });
      row.append(b);
    }
  }

  function setBwUnit(unit) {
    if (state.bwUnit === unit) return;
    const inp = $('#bw-weight');
    const raw = inp.value.trim().replace(/,/g, '');
    if (/^\d+(?:\.\d+)?$/.test(raw) && Number(raw) > 0) {
      const n = Number(raw);
      inp.value = unit === 'ton' ? trimDec((n / 1000).toFixed(4)) : trimDec((n * 1000).toFixed(2));
    }
    state.bwUnit = unit;
    for (const b of $$('[data-bwunit]')) b.setAttribute('aria-pressed', String(b.dataset.bwunit === unit));
    $('#bw-weight-unit').textContent = unit === 'kg' ? 'kg' : '吨';
    inp.placeholder = unit === 'kg' ? '如 100000' : '如 100';
    renderBwChips();
    recalc();
  }

  function setBwLen(len) {
    if (state.bwLen === len) return;
    state.bwLen = len;
    for (const b of $$('[data-bwlen]')) b.setAttribute('aria-pressed', String(b.dataset.bwlen === len));
    state.bwBundleCustom = false;
    syncDefaults();
    recalc();
  }

  // ---- Sequence Summary ----
  function addCurrentSeq() {
    if (!latestBundleRes) return;
    const list = readSeq();
    const rawSeq = $('#bw-seq').value.trim();
    const seq = rawSeq || String(list.length + 1);
    const r = latestBundleRes;
    list.push({
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      seq,
      spec: r.spec,
      length: r.length,
      lengthLabel: r.lengthLabel,
      inputWeightKg: r.inputWeightKg,
      inputKgText: r.inputKgText,
      bundleWeightKg: r.bundleWeightKg,
      roundBundles: r.roundBundles
    });
    writeSeq(list);
    const next = incSeq(seq);
    $('#bw-seq').value = next;
    $('#bw-weight').value = '';
    recalc();
    $('#bw-weight').focus();
    toast(`序号 ${seq}（${r.roundBundles} 包）已计入，下一序号 ${next}`);
  }

  function buildSeqShare(sum) {
    const lines = [`【序号包数汇总】${sum.seqCount}个序号｜共 ${sum.totalBundles} 包`];
    for (const g of sum.groups) {
      if (g.count === 1) {
        const it = g.items[0];
        lines.push(`序号 ${g.seq}（Φ${it.spec} ${it.lengthLabel} · ${it.inputKgText || C.fmtGroup(it.inputWeightKg)}kg）：${g.bundles} 包｜理论 ${g.theoryTonText} 吨｜实际 ${g.actualTonText} 吨`);
      } else {
        lines.push(`序号 ${g.seq}：共 ${g.bundles} 包（${g.items.map(i => `${i.roundBundles}包`).join('+')}）｜理论 ${g.theoryTonText} 吨｜实际 ${g.actualTonText} 吨`);
      }
    }
    lines.push(`总和：输入 ${sum.totalInputTonText} 吨（${sum.totalInputKgText}kg）｜共 ${sum.totalBundles} 包｜理论 ${sum.totalTheoryTonText} 吨｜实际 ${sum.totalActualTonText} 吨`);
    return lines.join('\n');
  }

  function renderSeqCard() {
    const sum = C.summarizeSeqList(readSeq());
    $('#seq-summary-pill').textContent = `${sum.seqCount} 个序号 · ${sum.totalBundles} 包`;
    const body = $('#seq-summary-body');
    body.replaceChildren();

    if (sum.entryCount === 0) {
      body.append(el('p', '输入序号和重量后点「计入序号汇总」，自动逐条列出包数、理论重量与实际重量，并在底部汇总总和。', 'seq-empty'));
      return;
    }

    const listWrap = el('div', undefined, 'seq-list');
    for (const g of sum.groups) {
      const box = el('div', undefined, 'seq-item');
      const head = el('div', undefined, 'seq-item-head');
      const left = el('div', undefined, 'seq-item-left');
      left.append(el('span', `序号 ${g.seq}`, 'seq-tag'));
      if (g.count === 1) {
        const it = g.items[0];
        left.append(el('span', `Φ${it.spec} ${it.lengthLabel} · ${it.inputKgText || C.fmtGroup(it.inputWeightKg)}kg`, 'seq-info'));
      } else {
        left.append(el('span', `${g.count}笔合并 · ${g.inputKgText}kg`, 'seq-info'));
      }
      const right = el('div', undefined, 'seq-right');
      right.append(el('span', `${g.bundles} 包`, 'seq-val'));
      if (g.count === 1) {
        const del = el('button', '删', 'btn-del');
        del.type = 'button';
        del.addEventListener('click', () => writeSeq(readSeq().filter(x => x.id !== g.items[0].id)));
        right.append(del);
      }
      head.append(left, right);
      box.append(head);

      // 每条序号的理论重量与实际重量
      const wBar = el('div', undefined, 'seq-item-weights');
      const wTh = el('span');
      wTh.append('理论 ', el('strong', `${g.theoryTonText} 吨`));
      const wAc = el('span');
      wAc.append('实际 ', el('strong', `${g.actualTonText} 吨`, 'w-actual'));
      wBar.append(wTh, wAc);
      box.append(wBar);

      if (g.count > 1) {
        const subs = el('div', undefined, 'seq-subs');
        g.items.forEach((it, idx) => {
          const line = el('div', undefined, 'seq-sub-line');
          line.append(el('span', `第${idx + 1}笔：Φ${it.spec} ${it.lengthLabel} → ${it.roundBundles}包（理 ${it.theoryTonText}t / 实 ${it.actualTonText}t）`));
          const del = el('button', '删', 'btn-del');
          del.type = 'button';
          del.addEventListener('click', () => writeSeq(readSeq().filter(x => x.id !== it.id)));
          line.append(del);
          subs.append(line);
        });
        box.append(subs);
      }
      listWrap.append(box);
    }
    body.append(listWrap);

    // 底部醒目总和栏（紧接在所有序号下方）
    const footer = el('div', undefined, 'seq-footer-total');
    const fHead = el('div', undefined, 'seq-footer-head');
    const fLeft = el('div', undefined, 'seq-footer-left');
    fLeft.append(
      el('span', '总和', 'seq-footer-badge'),
      el('span', `${sum.seqCount}个序号 · 输入 ${sum.totalInputTonText} 吨（${sum.totalInputKgText}kg）`, 'seq-footer-meta')
    );
    fHead.append(fLeft, el('span', `${sum.totalBundles} 包`, 'seq-footer-bundles'));

    const fWeights = el('div', undefined, 'seq-footer-weights');
    const fw1 = el('div');
    fw1.append(el('span', '理论总重'), el('strong', `${sum.totalTheoryTonText} 吨`));
    const fw2 = el('div');
    fw2.append(el('span', '实际总重'), el('strong', `${sum.totalActualTonText} 吨`, 'w-actual-bright'));
    fWeights.append(fw1, fw2);
    footer.append(fHead, fWeights);
    body.append(footer);

    const acts = el('div', undefined, 'seq-actions');
    const go = el('button', `总包数（${sum.totalBundles} 包）带入「包数算重量」`, 'btn-seq-go');
    go.type = 'button';
    go.addEventListener('click', () => {
      const items = sum.groups.flatMap(g => g.items);
      const specs = Array.from(new Set(items.map(i => i.spec)));
      if (specs.length > 1) {
        toast(`含多规格，理论 ${sum.totalTheoryTonText}吨 / 实际 ${sum.totalActualTonText}吨`);
        return;
      }
      if (state.spec !== specs[0]) setSpec(specs[0]);
      let n9 = 0, n12 = 0;
      for (const it of items) { if (it.length === 'nine') n9 += Number(it.roundBundles) || 0; else n12 += Number(it.roundBundles) || 0; }
      $('#wt-nine').value = n9 > 0 ? String(n9) : '';
      $('#wt-twelve').value = n12 > 0 ? String(n12) : '';
      setMode('weights');
      toast(`已带入 ${sum.totalBundles} 包`);
    });

    const cp = el('button', '复制汇总', 'btn-tiny');
    cp.type = 'button';
    cp.addEventListener('click', () => copyText(buildSeqShare(sum)));

    const sv = el('button', '存历史', 'btn-tiny');
    sv.type = 'button';
    sv.addEventListener('click', () => {
      const ledger = readLedger();
      ledger.unshift({
        id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        time: nowStr(),
        modeTag: '序号汇总',
        title: `${sum.seqCount}个序号总和`,
        resultText: `${sum.totalBundles} 包 / ${sum.totalActualTonText} 吨`,
        lines: [
          ...sum.groups.map(g => `序号 ${g.seq}：${g.bundles} 包｜理论 ${g.theoryTonText} 吨｜实际 ${g.actualTonText} 吨`),
          `总和：输入 ${sum.totalInputTonText} 吨｜共 ${sum.totalBundles} 包｜理论 ${sum.totalTheoryTonText} 吨｜实际 ${sum.totalActualTonText} 吨`
        ],
        shareText: buildSeqShare(sum)
      });
      writeLedger(ledger);
      toast('已存到历史');
    });

    const clr = el('button', '清空', 'btn-tiny danger');
    clr.type = 'button';
    clr.addEventListener('click', () => { writeSeq([]); toast('已清空序号汇总'); });

    acts.append(go, cp, sv, clr);
    body.append(acts);
  }

  // ---- Mode 2: Custom Non-Standard Bundle Rows ----
  function addWtCustomRow(focus = false) {
    const wrap = $('#wt-custom-rows');
    const card = el('div', undefined, 'sub-card');
    const head = el('div', undefined, 'sub-head');
    const title = el('strong');
    const del = el('button', '删除', 'btn-del');
    del.type = 'button';
    del.addEventListener('click', () => { card.remove(); relabelWtCustom(); recalc(); });
    head.append(title, del);

    const grid = el('div', undefined, 'two-col');
    for (const [k, lb, u, ph] of [['bundles', '包数', '包', '如 5'], ['bundleWeightKg', '单包重', 'kg', '如 2100']]) {
      const f = el('label', undefined, 'field');
      f.append(el('span', lb, 'f-label'));
      const box = el('span', undefined, 'inp-wrap');
      const inp = el('input');
      inp.dataset.f = k;
      inp.setAttribute('inputmode', 'decimal');
      inp.placeholder = ph;
      inp.autocomplete = 'off';
      inp.addEventListener('input', recalc);
      box.append(inp, el('span', u, 'inp-unit'));
      f.append(box);
      grid.append(f);
    }
    card.append(head, grid);
    wrap.append(card);
    relabelWtCustom();
    if (focus) $('[data-f="bundles"]', card).focus();
  }

  function relabelWtCustom() {
    const rows = $$('#wt-custom-rows .sub-card');
    rows.forEach((r, i) => { $('strong', r).textContent = `非标第 ${i + 1} 组`; });
    $('#wt-custom-count').textContent = `${rows.length} 组`;
  }

  // ---- Mode 3: Steel Billets Controls ----
  function renderStChips() {
    const row = $('#st-quick-row');
    row.replaceChildren(el('span', state.stUnit === 'kg' ? '常用钢重(kg)' : '常用钢重(吨)', 'quick-label'));
    const list = state.stUnit === 'kg'
      ? [['2450', '2450'], ['2500', '2500'], ['2535', '2535'], ['2600', '2600']]
      : [['2.45', '2.45'], ['2.5', '2.5'], ['2.535', '2.535'], ['2.6', '2.6']];
    for (const [lb, val] of list) {
      const b = el('button', lb, 'q-chip');
      b.type = 'button';
      b.addEventListener('click', () => {
        const rows = $$('#st-rows .sub-card');
        const target = rows.find(r => !$('[data-f="unitWeight"]', r).value.trim()) || rows[0];
        if (!target) return;
        $('[data-f="unitWeight"]', target).value = val;
        const q = $('[data-f="quantity"]', target);
        if (!q.value.trim()) q.focus();
        recalc();
      });
      row.append(b);
    }
  }

  function setStUnit(unit) {
    if (state.stUnit === unit) return;
    for (const r of $$('#st-rows .sub-card')) {
      const inp = $('[data-f="unitWeight"]', r);
      const raw = inp.value.trim().replace(/,/g, '');
      if (/^\d+(?:\.\d+)?$/.test(raw) && Number(raw) > 0) {
        const n = Number(raw);
        inp.value = unit === 'ton' ? trimDec((n / 1000).toFixed(4)) : trimDec((n * 1000).toFixed(2));
      }
      inp.placeholder = unit === 'kg' ? '如 2535' : '如 2.535';
      $('[data-u="w"]', r).textContent = unit === 'kg' ? 'kg' : '吨';
    }
    state.stUnit = unit;
    for (const b of $$('[data-stunit]')) b.setAttribute('aria-pressed', String(b.dataset.stunit === unit));
    renderStChips();
    recalc();
  }

  function setStLen(len) {
    if (state.stLen === len) return;
    state.stLen = len;
    for (const b of $$('[data-stlen]')) b.setAttribute('aria-pressed', String(b.dataset.stlen === len));
    state.stBundleCustom = false;
    syncDefaults();
    recalc();
  }

  function addStRow(focus = false) {
    const wrap = $('#st-rows');
    const card = el('div', undefined, 'sub-card');
    const head = el('div', undefined, 'sub-head');
    const title = el('strong');
    const del = el('button', '删除', 'btn-del');
    del.type = 'button';
    del.addEventListener('click', () => { card.remove(); relabelStRows(); recalc(); });
    head.append(title, del);

    const grid = el('div', undefined, 'two-col');
    const fW = el('label', undefined, 'field');
    fW.append(el('span', '单根钢重', 'f-label'));
    const bW = el('span', undefined, 'inp-wrap');
    const iW = el('input');
    iW.dataset.f = 'unitWeight';
    iW.setAttribute('inputmode', 'decimal');
    iW.placeholder = state.stUnit === 'kg' ? '如 2535' : '如 2.535';
    iW.autocomplete = 'off';
    iW.addEventListener('input', recalc);
    const uW = el('span', state.stUnit === 'kg' ? 'kg' : '吨', 'inp-unit');
    uW.dataset.u = 'w';
    bW.append(iW, uW);
    fW.append(bW);

    const fQ = el('label', undefined, 'field');
    fQ.append(el('span', '数量', 'f-label'));
    const bQ = el('span', undefined, 'inp-wrap');
    const iQ = el('input');
    iQ.dataset.f = 'quantity';
    iQ.setAttribute('inputmode', 'numeric');
    iQ.placeholder = '如 40';
    iQ.autocomplete = 'off';
    iQ.addEventListener('input', recalc);
    bQ.append(iQ, el('span', '支', 'inp-unit'));
    fQ.append(bQ);

    grid.append(fW, fQ);
    card.append(head, grid, el('p', '', 'sub-meta'));
    wrap.append(card);
    relabelStRows();
    if (focus) iW.focus();
  }

  function relabelStRows() {
    const rows = $$('#st-rows .sub-card');
    rows.forEach((r, i) => {
      $('strong', r).textContent = `第 ${i + 1} 组钢坯`;
      $('.btn-del', r).hidden = rows.length <= 1;
    });
  }

  // ---- Hero Panel Builders ----
  function buildHeroActions(opts) {
    const bar = el('div', undefined, 'hero-actions');
    if (opts.handoff) {
      const hb = el('button', opts.handoff.label, 'h-btn handoff');
      hb.type = 'button';
      hb.disabled = Boolean(opts.disabled);
      hb.addEventListener('click', opts.handoff.onClick);
      bar.append(hb);
    }
    const sv = el('button', '保存', 'h-btn primary');
    sv.type = 'button'; sv.disabled = Boolean(opts.disabled);
    sv.addEventListener('click', saveSnapshot);

    const cp = el('button', '复制', 'h-btn');
    cp.type = 'button'; cp.disabled = Boolean(opts.disabled);
    cp.addEventListener('click', () => latestSnapshot && copyText(latestSnapshot.shareText));

    const cl = el('button', '清空', 'h-btn');
    cl.type = 'button';
    cl.addEventListener('click', clearActive);

    bar.append(sv, cp, cl);
    return bar;
  }

  function renderIdleHero(kicker, msg, formulaHint) {
    latestSnapshot = null;
    const hero = $('#hero-panel');
    hero.replaceChildren();
    const head = el('div', undefined, 'hero-head');
    head.append(el('span', kicker, 'hero-kicker'), el('span', '待输入', 'hero-tag'));
    hero.append(head, el('div', '--', 'hero-big'), el('p', msg, 'hero-idle-msg'));
    if (formulaHint) hero.append(el('div', formulaHint, 'trace-box'));
    hero.append(buildHeroActions({ disabled: true }));
  }

  function renderErrHero(kicker, msg) {
    latestSnapshot = null;
    const hero = $('#hero-panel');
    hero.replaceChildren();
    const head = el('div', undefined, 'hero-head');
    head.append(el('span', kicker, 'hero-kicker'), el('span', '请检查', 'hero-tag err'));
    hero.append(head, el('p', msg, 'hero-idle-msg err'), buildHeroActions({ disabled: true }));
  }

  // ---- Mode 1 Render ----
  function calcBundlesMode() {
    const seq = $('#bw-seq').value.trim();
    const rawW = $('#bw-weight').value.trim();
    const addBtn = $('#bw-add-seq-btn');
    const clean = rawW.replace(/,/g, '');
    $('#bw-weight-conv').textContent = /^\d+(?:\.\d+)?$/.test(clean) && Number(clean) > 0
      ? (state.bwUnit === 'kg' ? `≈${(Number(clean) / 1000).toFixed(2)}吨` : `≈${C.fmtGroup(Math.round(Number(clean) * 1000))}kg`)
      : '';

    const lenLabel = state.bwLen === 'nine' ? '9米' : '12米';
    if (!rawW) {
      latestBundleRes = null;
      addBtn.disabled = true;
      addBtn.textContent = '＋ 计入序号汇总（输入重量后可用）';
      renderIdleHero(
        seq ? `序号 ${seq} · Φ${state.spec} ${lenLabel}` : `Φ${state.spec} ${lenLabel} · 重量算包数`,
        '输入重量，四舍五入直接给出整包数，并同步显示理论重量与实际重量。',
        `重量 × ${C.BUNDLE_FACTOR_STR[state.spec]} ÷ ${C.WEIGHTS_KG[state.spec][state.bwLen]}kg ≈ 包数`
      );
      return;
    }

    try {
      const r = C.calcBundlesByWeight({
        spec: state.spec,
        length: state.bwLen,
        weight: rawW,
        unit: state.bwUnit,
        customBundleWeightKg: state.bwBundleCustom ? $('#bw-bundle-kg').value : '',
        customBundleFactor: state.bwFactorCustom ? $('#bw-factor').value : ''
      });
      latestBundleRes = r;
      const autoSeq = seq || String(readSeq().length + 1);
      addBtn.disabled = false;
      addBtn.textContent = `＋ 计入序号 ${autoSeq}（${r.roundBundles} 包）`;

      const hero = $('#hero-panel');
      hero.replaceChildren();

      const head = el('div', undefined, 'hero-head');
      head.append(
        el('span', seq ? `序号 ${seq} ｜ Φ${r.spec} ${r.lengthLabel}` : `Φ${r.spec} ${r.lengthLabel} · 可出包数`, 'hero-kicker'),
        el('span', `原值 ${r.exactBundlesText}`, 'hero-tag ok')
      );
      hero.append(head);

      const mainRow = el('div', undefined, 'hero-main-row');
      mainRow.append(el('div', `${r.roundBundles} 包`, 'hero-big'));
      const altBtn = el('button', `切${r.otherLength.lengthLabel}：${r.otherLength.roundBundles}包`, 'hero-alt-btn');
      altBtn.type = 'button';
      altBtn.addEventListener('click', () => setBwLen(r.otherLength.length));
      mainRow.append(altBtn);
      hero.append(mainRow);

      // Theory vs Actual weights side-by-side
      const dual = el('div', undefined, 'dual-hero');
      const t1 = el('div', undefined, 'dual-tile');
      t1.append(el('span', `理论重量（${r.roundBundles}包）`, 'dt-label'), el('span', `${r.theoryTonText} 吨`, 'dt-val'));
      const t2 = el('div', undefined, 'dual-tile actual-tile');
      t2.append(el('span', `实际重量（×${r.actualFactorStr}）`, 'dt-label'), el('span', `${r.actualTonText} 吨`, 'dt-val'));
      dual.append(t1, t2);
      hero.append(dual);

      hero.append(el('div', r.formulaText, 'trace-box'));

      hero.append(buildHeroActions({
        disabled: false,
        handoff: {
          label: `带入「包数算重量」（Φ${r.spec} ${r.lengthLabel} ${r.roundBundles} 包）`,
          onClick: () => {
            $('#wt-nine').value = r.length === 'nine' ? String(r.roundBundles) : '';
            $('#wt-twelve').value = r.length === 'twelve' ? String(r.roundBundles) : '';
            setMode('weights');
            toast(`已带入 ${r.roundBundles} 包`);
          }
        }
      }));

      const seqPrefix = seq ? `序号 ${seq}｜` : '';
      latestSnapshot = {
        modeTag: '重量算包数',
        title: `${seqPrefix}Φ${r.spec} ${r.lengthLabel}`,
        resultText: `${r.roundBundles} 包`,
        lines: [
          r.formulaText,
          `理论重量：${r.theoryTonText} 吨`,
          `实际重量（×${r.actualFactorStr}）：${r.actualTonText} 吨`
        ],
        shareText: [
          `【重量算包数】${seqPrefix}Φ${r.spec} ${r.lengthLabel}`,
          r.formulaText,
          `理论重量：${r.theoryTonText} 吨｜实际重量：${r.actualTonText} 吨`
        ].join('\n')
      };
    } catch (err) {
      latestBundleRes = null;
      addBtn.disabled = true;
      renderErrHero('重量算包数', err.message);
    }
  }

  // ---- Mode 2 Render (理论重量 vs 实际重量，直接吨显示) ----
  function calcWeightsMode() {
    const n9 = $('#wt-nine').value.trim();
    const n12 = $('#wt-twelve').value.trim();
    const customs = $$('#wt-custom-rows .sub-card').map(r => ({
      bundles: $('[data-f="bundles"]', r).value,
      bundleWeightKg: $('[data-f="bundleWeightKg"]', r).value
    }));
    const hasCustom = customs.some(c => c.bundles.trim() || c.bundleWeightKg.trim());

    if (!n9 && !n12 && !hasCustom) {
      renderIdleHero(
        `Φ${state.spec} · 包数算重量`,
        '填写 9米 或 12米 包数，并排显示理论重量与实际重量（吨）。',
        `理论 = 包数×包重 ｜ 实际 = 理论×${C.ACTUAL_FACTOR_STR[state.spec]}`
      );
      return;
    }

    try {
      const r = C.calcWeightsByBundles({
        spec: state.spec,
        nineBundles: n9,
        twelveBundles: n12,
        customNineKg: state.wtNineKgCustom ? $('#wt-nine-kg').value : '',
        customTwelveKg: state.wtTwelveKgCustom ? $('#wt-twelve-kg').value : '',
        customActualFactor: state.wtAFactorCustom ? $('#wt-afactor').value : '',
        customRows: customs
      });

      const hero = $('#hero-panel');
      hero.replaceChildren();

      const head = el('div', undefined, 'hero-head');
      head.append(
        el('span', `Φ${r.spec} · 共 ${r.totalBundlesText} 包`, 'hero-kicker'),
        el('span', `实重系数 ×${r.actualFactorStr}`, 'hero-tag ok')
      );
      hero.append(head);

      const dual = el('div', undefined, 'dual-hero');
      const t1 = el('div', undefined, 'dual-tile');
      t1.append(
        el('span', '理论重量', 'dt-label'),
        el('span', `${r.theoryTonText} 吨`, 'dt-val'),
        el('span', `${r.theoryKgText} kg`, 'dt-sub')
      );
      const t2 = el('div', undefined, 'dual-tile actual-tile');
      t2.append(
        el('span', `实际重量（×${r.actualFactorStr}）`, 'dt-label'),
        el('span', `${r.actualTonText} 吨`, 'dt-val'),
        el('span', `${r.actualKgText} kg`, 'dt-sub')
      );
      dual.append(t1, t2);
      hero.append(dual);

      const trace = el('div', undefined, 'trace-box');
      if (r.breakdown.length > 1) {
        for (const b of r.breakdown) trace.append(el('div', `${b.label}：${b.formulaText}`, 'trace-line'));
      } else {
        trace.append(el('div', r.formulaText, 'trace-line'));
      }
      hero.append(trace);

      hero.append(buildHeroActions({ disabled: false }));

      latestSnapshot = {
        modeTag: '包数算重量',
        title: `Φ${r.spec}（${r.totalBundlesText}包）`,
        resultText: `${r.actualTonText} 吨`,
        lines: [
          ...r.breakdown.map(b => `${b.label}：${b.formulaText}`),
          `理论重量：${r.theoryTonText} 吨`,
          `实际重量（×${r.actualFactorStr}）：${r.actualTonText} 吨`
        ],
        shareText: [
          `【包数算重量】Φ${r.spec}（共 ${r.totalBundlesText} 包）`,
          `理论重量：${r.theoryTonText} 吨`,
          `实际重量（×${r.actualFactorStr}）：${r.actualTonText} 吨`
        ].join('\n')
      };
    } catch (err) {
      renderErrHero('包数算重量', err.message);
    }
  }

  // ---- Mode 3 Render (钢重 × 数量 → 包数 + 钢坯总重 / 理论重量 / 实际重量) ----
  function calcSteelMode() {
    const rows = $$('#st-rows .sub-card').map(card => ({
      card,
      unitWeight: $('[data-f="unitWeight"]', card).value,
      quantity: $('[data-f="quantity"]', card).value
    }));

    for (const r of rows) {
      const meta = $('.sub-meta', r.card);
      const w = r.unitWeight.trim().replace(/,/g, '');
      const q = r.quantity.trim().replace(/,/g, '');
      if (!w && !q) { meta.textContent = ''; continue; }
      if (/^\d+(?:\.\d+)?$/.test(w) && /^\d+$/.test(q) && Number(w) > 0 && Number(q) > 0) {
        const wKg = state.stUnit === 'ton' ? Number(w) * 1000 : Number(w);
        const totKg = Math.round(wKg * Number(q) * 100) / 100;
        meta.replaceChildren('小计：', el('strong', `${(totKg / 1000).toFixed(3)} 吨`), `（${C.fmtGroup(trimDec(totKg.toFixed(2)))} kg）`);
      } else {
        meta.textContent = '请补全单根钢重和支数';
      }
    }

    const hasAny = rows.some(r => r.unitWeight.trim() || r.quantity.trim());
    const lenLabel = state.stLen === 'nine' ? '9米' : '12米';
    if (!hasAny) {
      renderIdleHero(
        `Φ${state.spec} ${lenLabel} · 钢重算包`,
        '填入单根钢重和支数，一次得出钢坯总重、理论重量、实际重量（吨）与可出包数。',
        `钢重×支数 → ×${C.BUNDLE_FACTOR_STR[state.spec]}÷${C.WEIGHTS_KG[state.spec][state.stLen]}kg=包数 → 理论/实际(×${C.ACTUAL_FACTOR_STR[state.spec]})`
      );
      return;
    }

    try {
      const r = C.calcFromSteelBillets({
        spec: state.spec,
        length: state.stLen,
        unit: state.stUnit,
        rows,
        customBundleWeightKg: state.stBundleCustom ? $('#st-bundle-kg').value : '',
        customBundleFactor: state.stBFactorCustom ? $('#st-bfactor').value : '',
        customActualFactor: state.stAFactorCustom ? $('#st-afactor').value : ''
      });

      const hero = $('#hero-panel');
      hero.replaceChildren();

      const head = el('div', undefined, 'hero-head');
      head.append(
        el('span', `Φ${r.spec} ${r.lengthLabel} · 共 ${r.totalQty} 支`, 'hero-kicker'),
        el('span', `原值 ${r.exactBundlesText}`, 'hero-tag ok')
      );
      hero.append(head);

      const mainRow = el('div', undefined, 'hero-main-row');
      mainRow.append(el('div', `${r.roundBundles} 包`, 'hero-big'));
      const altBtn = el('button', `切${r.otherLength.lengthLabel}：${r.otherLength.roundBundles}包`, 'hero-alt-btn');
      altBtn.type = 'button';
      altBtn.addEventListener('click', () => setStLen(r.otherLength.length));
      mainRow.append(altBtn);
      hero.append(mainRow);

      // 3 key weights: 钢坯总重 | 理论重量 | 实际重量
      const tri = el('div', undefined, 'tri-strip');
      const c1 = el('div', undefined, 'tri-cell');
      c1.append(el('span', '钢坯总重'), el('strong', `${r.billetTonText} 吨`));
      const c2 = el('div', undefined, 'tri-cell');
      c2.append(el('span', '理论重量'), el('strong', `${r.theoryTonText} 吨`));
      const c3 = el('div', undefined, 'tri-cell is-actual');
      c3.append(el('span', `实际重量(×${r.actualFactorStr})`), el('strong', `${r.actualTonText} 吨`));
      tri.append(c1, c2, c3);
      hero.append(tri);

      const trace = el('div', undefined, 'trace-box');
      trace.append(
        el('div', r.formulaLine1, 'trace-line'),
        el('div', r.formulaLine2, 'trace-line'),
        el('div', r.formulaLine3, 'trace-line')
      );
      hero.append(trace);

      hero.append(buildHeroActions({
        disabled: false,
        handoff: {
          label: `带入「包数算重量」（Φ${r.spec} ${r.lengthLabel} ${r.roundBundles} 包）`,
          onClick: () => {
            $('#wt-nine').value = r.length === 'nine' ? String(r.roundBundles) : '';
            $('#wt-twelve').value = r.length === 'twelve' ? String(r.roundBundles) : '';
            setMode('weights');
            toast(`已带入 ${r.roundBundles} 包`);
          }
        }
      }));

      latestSnapshot = {
        modeTag: '钢重算包',
        title: `Φ${r.spec} ${r.lengthLabel}（${r.totalQty}支）`,
        resultText: `${r.roundBundles} 包`,
        lines: [r.formulaLine1, r.formulaLine2, r.formulaLine3],
        shareText: [
          `【钢重算包】Φ${r.spec} ${r.lengthLabel}（共 ${r.totalQty} 支）`,
          r.formulaLine1,
          r.formulaLine2,
          r.formulaLine3
        ].join('\n')
      };
    } catch (err) {
      renderErrHero('钢重算包', err.message);
    }
  }

  // ---- Mode 4: 理论重量算实际重量 ----
  function renderThChips() {
    const row = $('#th-quick-row');
    row.replaceChildren(el('span', state.thUnit === 'ton' ? '快填(吨)' : '快填(kg)', 'quick-label'));
    const list = state.thUnit === 'ton'
      ? [['50', '50'], ['100', '100'], ['150', '150'], ['200', '200']]
      : [['5万', '50000'], ['10万', '100000'], ['15万', '150000'], ['20万', '200000']];
    for (const [lb, val] of list) {
      const b = el('button', lb, 'q-chip');
      b.type = 'button';
      b.addEventListener('click', () => { $('#th-weight').value = val; recalc(); });
      row.append(b);
    }
  }

  function setThUnit(unit) {
    if (state.thUnit === unit) return;
    const inp = $('#th-weight');
    const raw = inp.value.trim().replace(/,/g, '');
    if (/^\d+(?:\.\d+)?$/.test(raw) && Number(raw) > 0) {
      const n = Number(raw);
      inp.value = unit === 'ton' ? trimDec((n / 1000).toFixed(4)) : trimDec((n * 1000).toFixed(2));
    }
    state.thUnit = unit;
    for (const b of $$('[data-thunit]')) b.setAttribute('aria-pressed', String(b.dataset.thunit === unit));
    $('#th-weight-unit').textContent = unit === 'ton' ? '吨' : 'kg';
    inp.placeholder = unit === 'ton' ? '如 100' : '如 100000';
    renderThChips();
    recalc();
  }

  function calcTheoryMode() {
    const rawW = $('#th-weight').value.trim();
    const clean = rawW.replace(/,/g, '');
    $('#th-weight-conv').textContent = /^\d+(?:\.\d+)?$/.test(clean) && Number(clean) > 0
      ? (state.thUnit === 'ton' ? `≈${C.fmtGroup(Math.round(Number(clean) * 1000))}kg` : `≈${(Number(clean) / 1000).toFixed(3)}吨`)
      : '';

    const afStd = C.ACTUAL_FACTOR_STR[state.spec];
    if (!rawW) {
      renderIdleHero(
        `Φ${state.spec} · 理论算实际`,
        '输入理论总重量，按本规格实重系数换算实际重量（按地磅 2kg 自动取双数）。',
        `实际重量 = 理论总重 × ${afStd}（2kg 分度双数）`
      );
      return;
    }

    try {
      const r = C.calcActualFromTheory({
        spec: state.spec,
        weight: rawW,
        unit: state.thUnit,
        customActualFactor: state.thAFactorCustom ? $('#th-afactor').value : ''
      });

      const hero = $('#hero-panel');
      hero.replaceChildren();

      const head = el('div', undefined, 'hero-head');
      head.append(
        el('span', `Φ${r.spec} · 理论算实际（2kg双数）`, 'hero-kicker'),
        el('span', `实重 ×${r.actualFactorStr}`, 'hero-tag ok')
      );
      hero.append(head);

      const dual = el('div', undefined, 'dual-hero');
      const t1 = el('div', undefined, 'dual-tile');
      t1.append(
        el('span', '理论总重', 'dt-label'),
        el('span', `${r.theoryTonText} 吨`, 'dt-val'),
        el('span', `${r.theoryKgText} kg`, 'dt-sub')
      );
      const t2 = el('div', undefined, 'dual-tile actual-tile');
      t2.append(
        el('span', `实际重量（×${r.actualFactorStr}）`, 'dt-label'),
        el('span', `${r.actualTonText} 吨`, 'dt-val'),
        el('span', `${r.actualKgText} kg`, 'dt-sub')
      );
      dual.append(t1, t2);
      hero.append(dual);

      hero.append(el('div', r.formulaText, 'trace-box'));
      hero.append(buildHeroActions({ disabled: false }));

      latestSnapshot = {
        modeTag: '理论算实际',
        title: `Φ${r.spec}（理论 ${r.theoryTonText}吨）`,
        resultText: `${r.actualTonText} 吨`,
        lines: [
          r.formulaText,
          `理论总重：${r.theoryTonText} 吨`,
          `实际重量（2kg双数）：${r.actualTonText} 吨（${r.actualKgText} kg）`
        ],
        shareText: [
          `【理论算实际】Φ${r.spec}（系数 ×${r.actualFactorStr}）`,
          `理论总重：${r.theoryTonText} 吨`,
          `实际重量：${r.actualTonText} 吨（${r.actualKgText} kg）`
        ].join('\n')
      };
    } catch (err) {
      renderErrHero('理论算实际', err.message);
    }
  }

  function recalc() {
    updateFoldTags();
    if (state.mode === 'bundles') calcBundlesMode();
    else if (state.mode === 'weights') calcWeightsMode();
    else if (state.mode === 'theory') calcTheoryMode();
    else calcSteelMode();
  }

  function saveSnapshot() {
    if (!latestSnapshot) return;
    const list = readLedger();
    list.unshift({ id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, time: nowStr(), ...latestSnapshot });
    writeLedger(list);
    toast('已保存到历史');
  }

  function clearActive() {
    if (state.mode === 'bundles') {
      $('#bw-seq').value = '';
      $('#bw-weight').value = '';
      state.bwBundleCustom = state.bwFactorCustom = false;
    } else if (state.mode === 'weights') {
      $('#wt-nine').value = '';
      $('#wt-twelve').value = '';
      $('#wt-custom-rows').replaceChildren();
      relabelWtCustom();
      state.wtAFactorCustom = state.wtNineKgCustom = state.wtTwelveKgCustom = false;
    } else if (state.mode === 'theory') {
      $('#th-weight').value = '';
      state.thAFactorCustom = false;
    } else {
      $('#st-rows').replaceChildren();
      addStRow(false);
      state.stBundleCustom = state.stBFactorCustom = state.stAFactorCustom = false;
    }
    syncDefaults();
    recalc();
    toast('已清空');
  }

  // ---- Sheets (Param Table & Ledger) ----
  function renderRefTable() {
    const tb = $('#ref-tbody');
    tb.replaceChildren();
    for (const r of C.getSpecTable()) {
      const tr = el('tr', undefined, r.spec === state.spec ? 'hl' : '');
      tr.append(
        el('td', `Φ${r.spec}`),
        el('td', r.nineTon),
        el('td', r.twelveTon),
        el('td', r.bundleFactorStr),
        el('td', r.actualFactorStr),
      );
      const td = el('td');
      const b = el('button', r.spec === state.spec ? '当前' : '选', 'pick-btn');
      b.type = 'button';
      b.addEventListener('click', () => { setSpec(r.spec); $('#ref-sheet').hidden = true; toast(`已选 Φ${r.spec}`); });
      td.append(b);
      tr.append(td);
      tb.append(tr);
    }
  }

  function renderLedger() {
    const items = readLedger();
    $('#clear-ledger-btn').hidden = items.length === 0;
    const list = $('#ledger-list');
    list.replaceChildren();
    if (items.length === 0) {
      list.append(el('p', '暂无记录。计算完成后点「保存」即可留档。', 'seq-empty'));
      return;
    }
    for (const it of items) {
      const card = el('div', undefined, 'ledger-card');
      const top = el('div', undefined, 'ledger-top');
      const left = el('div');
      const title = el('div', undefined, 'ledger-title');
      title.append(el('span', it.modeTag, 'seq-tag'), document.createTextNode(it.title));
      left.append(title, el('span', it.time, 'ledger-time'));
      top.append(left, el('span', it.resultText, 'ledger-res'));

      const body = el('div', undefined, 'ledger-body');
      const ul = el('ul');
      for (const l of it.lines || []) ul.append(el('li', l));
      const acts = el('div', undefined, 'ledger-acts');
      const cp = el('button', '复制', 'btn-tiny');
      cp.type = 'button';
      cp.addEventListener('click', () => copyText(it.shareText));
      const del = el('button', '删除', 'btn-tiny danger');
      del.type = 'button';
      del.addEventListener('click', () => { writeLedger(readLedger().filter(x => x.id !== it.id)); renderLedger(); });
      acts.append(cp, del);
      body.append(ul, acts);
      card.append(top, body);
      list.append(card);
    }
  }

  // ---- Wire Events ----
  function bindEvents() {
    for (const b of $$('[data-mode]')) b.addEventListener('click', () => setMode(b.dataset.mode));

    // Mode 1
    for (const b of $$('[data-bwunit]')) b.addEventListener('click', () => setBwUnit(b.dataset.bwunit));
    for (const b of $$('[data-bwlen]')) b.addEventListener('click', () => setBwLen(b.dataset.bwlen));
    $('#bw-seq').addEventListener('input', recalc);
    $('#bw-seq-inc').addEventListener('click', () => { $('#bw-seq').value = incSeq($('#bw-seq').value); recalc(); });
    $('#bw-weight').addEventListener('input', recalc);
    $('#bw-add-seq-btn').addEventListener('click', addCurrentSeq);

    $('#bw-bundle-kg').addEventListener('input', () => {
      state.bwBundleCustom = $('#bw-bundle-kg').value.trim() !== String(C.WEIGHTS_KG[state.spec][state.bwLen]);
      $('#bw-bundle-reset').hidden = !state.bwBundleCustom;
      recalc();
    });
    $('#bw-bundle-reset').addEventListener('click', () => { state.bwBundleCustom = false; syncDefaults(); recalc(); });

    $('#bw-factor').addEventListener('input', () => {
      state.bwFactorCustom = $('#bw-factor').value.trim() !== C.BUNDLE_FACTOR_STR[state.spec];
      $('#bw-factor-reset').hidden = !state.bwFactorCustom;
      recalc();
    });
    $('#bw-factor-reset').addEventListener('click', () => { state.bwFactorCustom = false; syncDefaults(); recalc(); });

    // Mode 2
    $('#wt-nine').addEventListener('input', recalc);
    $('#wt-twelve').addEventListener('input', recalc);
    for (const b of $$('.step-op')) {
      b.addEventListener('click', () => {
        const inp = $(`#${b.dataset.step}`);
        const cur = Number(inp.value.trim() || '0');
        const next = Math.max(0, Math.round(((Number.isFinite(cur) ? cur : 0) + Number(b.dataset.delta)) * 100) / 100);
        inp.value = next === 0 ? '' : String(next);
        recalc();
      });
    }
    for (const b of $$('[data-wtquick]')) {
      b.addEventListener('click', () => {
        const [len, val] = b.dataset.wtquick.split(':');
        $(len === 'nine' ? '#wt-nine' : '#wt-twelve').value = val;
        recalc();
      });
    }
    $('#add-wt-custom').addEventListener('click', () => addWtCustomRow(true));

    $('#wt-afactor').addEventListener('input', () => {
      state.wtAFactorCustom = $('#wt-afactor').value.trim() !== C.ACTUAL_FACTOR_STR[state.spec];
      $('#wt-afactor-reset').hidden = !state.wtAFactorCustom;
      recalc();
    });
    $('#wt-afactor-reset').addEventListener('click', () => { state.wtAFactorCustom = false; syncDefaults(); recalc(); });

    $('#wt-nine-kg').addEventListener('input', () => {
      state.wtNineKgCustom = $('#wt-nine-kg').value.trim() !== String(C.WEIGHTS_KG[state.spec].nine);
      $('#wt-nine-kg-reset').hidden = !state.wtNineKgCustom;
      recalc();
    });
    $('#wt-nine-kg-reset').addEventListener('click', () => { state.wtNineKgCustom = false; syncDefaults(); recalc(); });

    $('#wt-twelve-kg').addEventListener('input', () => {
      state.wtTwelveKgCustom = $('#wt-twelve-kg').value.trim() !== String(C.WEIGHTS_KG[state.spec].twelve);
      $('#wt-twelve-kg-reset').hidden = !state.wtTwelveKgCustom;
      recalc();
    });
    $('#wt-twelve-kg-reset').addEventListener('click', () => { state.wtTwelveKgCustom = false; syncDefaults(); recalc(); });

    // Mode 3
    for (const b of $$('[data-stunit]')) b.addEventListener('click', () => setStUnit(b.dataset.stunit));
    for (const b of $$('[data-stlen]')) b.addEventListener('click', () => setStLen(b.dataset.stlen));
    $('#add-st-row').addEventListener('click', () => addStRow(true));

    $('#st-bundle-kg').addEventListener('input', () => {
      state.stBundleCustom = $('#st-bundle-kg').value.trim() !== String(C.WEIGHTS_KG[state.spec][state.stLen]);
      $('#st-bundle-reset').hidden = !state.stBundleCustom;
      recalc();
    });
    $('#st-bundle-reset').addEventListener('click', () => { state.stBundleCustom = false; syncDefaults(); recalc(); });

    $('#st-bfactor').addEventListener('input', () => {
      state.stBFactorCustom = $('#st-bfactor').value.trim() !== C.BUNDLE_FACTOR_STR[state.spec];
      $('#st-bfactor-reset').hidden = !state.stBFactorCustom;
      recalc();
    });
    $('#st-bfactor-reset').addEventListener('click', () => { state.stBFactorCustom = false; syncDefaults(); recalc(); });

    $('#st-afactor').addEventListener('input', () => {
      state.stAFactorCustom = $('#st-afactor').value.trim() !== C.ACTUAL_FACTOR_STR[state.spec];
      $('#st-afactor-reset').hidden = !state.stAFactorCustom;
      recalc();
    });
    $('#st-afactor-reset').addEventListener('click', () => { state.stAFactorCustom = false; syncDefaults(); recalc(); });

    // Mode 4 (理论算实际)
    for (const b of $$('[data-thunit]')) b.addEventListener('click', () => setThUnit(b.dataset.thunit));
    $('#th-weight').addEventListener('input', recalc);
    $('#th-afactor').addEventListener('input', () => {
      state.thAFactorCustom = $('#th-afactor').value.trim() !== C.ACTUAL_FACTOR_STR[state.spec];
      $('#th-afactor-reset').hidden = !state.thAFactorCustom;
      recalc();
    });
    $('#th-afactor-reset').addEventListener('click', () => { state.thAFactorCustom = false; syncDefaults(); recalc(); });

    // Sheets
    $('#open-ref-btn').addEventListener('click', () => { renderRefTable(); $('#ref-sheet').hidden = false; });
    $('#open-ledger-btn').addEventListener('click', () => { renderLedger(); $('#ledger-sheet').hidden = false; });
    for (const b of $$('[data-close-sheet]')) b.addEventListener('click', () => { $(`#${b.dataset.closeSheet}`).hidden = true; });
    for (const m of $$('.sheet-mask')) m.addEventListener('click', e => { if (e.target === m) m.hidden = true; });
    document.addEventListener('keydown', e => { if (e.key === 'Escape') { $('#ref-sheet').hidden = true; $('#ledger-sheet').hidden = true; } });
    $('#clear-ledger-btn').addEventListener('click', () => { writeLedger([]); renderLedger(); toast('已清空历史'); });
  }

  function init() {
    buildSpecGrid();
    renderSpecMeta();
    renderBwChips();
    renderThChips();
    renderStChips();
    addStRow(false);
    syncDefaults();
    $('#ledger-count').textContent = String(readLedger().length);
    renderSeqCard();
    bindEvents();
    recalc();

    if ('serviceWorker' in navigator && /^https?:$/.test(window.location.protocol)) {
      const hadController = Boolean(navigator.serviceWorker.controller);
      let reloaded = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (hadController && !reloaded) {
          reloaded = true;
          window.location.reload();
        }
      });
      navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).catch(() => {});
      if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    }
  }

  init();
})();
