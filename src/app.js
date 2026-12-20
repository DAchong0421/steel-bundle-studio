(() => {
  'use strict';

  const C = window.BundleCalc;
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  function el(tag, text, className) {
    const node = document.createElement(tag);
    if (text !== undefined && text !== null) node.textContent = String(text);
    if (className) node.className = className;
    return node;
  }

  // ---- Toast ----
  let toastTimer = null;
  function showToast(msg) {
    const node = $('#toast');
    node.textContent = msg;
    node.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => node.classList.remove('show'), 2200);
  }

  // ---- Clipboard ----
  async function copyText(text) {
    if (!text) return;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.append(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
      }
      showToast('已复制到剪贴板');
    } catch {
      showToast('复制失败，请手动长按选择');
    }
  }

  // ---- Local Persistence (Ledger + Sequence Rollup) ----
  const LEDGER_KEY = 'steel_bundle_studio_ledger_v1';
  const SEQ_LOG_KEY = 'steel_bundle_studio_seqlog_v1';
  const LEDGER_LIMIT = 100;
  let memoryLedger = [];
  let memorySeqLog = [];
  let storageOk = true;

  function readLedger() {
    if (storageOk) {
      try {
        const parsed = JSON.parse(localStorage.getItem(LEDGER_KEY) || '[]');
        if (Array.isArray(parsed)) memoryLedger = parsed;
      } catch {
        storageOk = false;
      }
    }
    return memoryLedger;
  }

  function writeLedger(items) {
    memoryLedger = items;
    if (storageOk) {
      try {
        localStorage.setItem(LEDGER_KEY, JSON.stringify(items));
      } catch {
        storageOk = false;
      }
    }
    updateLedgerBadge();
  }

  function readSeqLog() {
    if (storageOk) {
      try {
        const parsed = JSON.parse(localStorage.getItem(SEQ_LOG_KEY) || '[]');
        if (Array.isArray(parsed)) memorySeqLog = parsed;
      } catch {
        storageOk = false;
      }
    }
    return memorySeqLog;
  }

  function writeSeqLog(items) {
    memorySeqLog = items;
    if (storageOk) {
      try {
        localStorage.setItem(SEQ_LOG_KEY, JSON.stringify(items));
      } catch {
        storageOk = false;
      }
    }
    renderSeqSummary();
  }

  function updateLedgerBadge() {
    $('#ledger-count').textContent = String(readLedger().length);
  }

  function formatNow() {
    const d = new Date();
    const pad = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  // ---- App State ----
  const state = {
    spec: '12',
    mode: 'bundles',        // 'bundles' | 'negdiff' | 'steel'
    bwUnit: 'kg',           // 'kg' | 'ton'
    bwLen: 'twelve',        // 'nine' | 'twelve'
    bwBundleCustom: false,
    bwFactorCustom: false,
    ndFactorCustom: false,
    ndNineKgCustom: false,
    ndTwelveKgCustom: false,
    stUnit: 'kg',           // 'kg' | 'ton'
    stLen: 'twelve',        // 'nine' | 'twelve'
    stBundleCustom: false,
    stBFactorCustom: false,
    stNFactorCustom: false
  };

  let latestSnapshot = null;     // { modeTag, title, resultText, lines, shareText }
  let latestBundleCalc = null;   // latest valid calculateBundlesFromWeight result

  // ---- Top Spec Control Deck ----
  function buildSpecDeck() {
    const matrix = $('#spec-matrix');
    matrix.replaceChildren();
    for (const s of C.SPECS) {
      const btn = el('button', `Φ${s}`, 'spec-btn');
      btn.type = 'button';
      btn.dataset.spec = s;
      btn.setAttribute('aria-pressed', String(s === state.spec));
      btn.addEventListener('click', () => setSpec(s));
      matrix.append(btn);
    }
  }

  function renderSpecStats() {
    const w = C.WEIGHTS_KG[state.spec];
    const bf = C.BUNDLE_FACTOR_STR[state.spec];
    const nf = C.NEG_DIFF_FACTOR_STR[state.spec];
    const diffPct = Math.round((Number(nf) - 1) * 1000) / 10;

    const container = $('#spec-stats');
    container.replaceChildren();
    const items = [
      ['9米整包重', `${C.formatGrouped(w.nine)} kg`, false],
      ['12米整包重', `${C.formatGrouped(w.twelve)} kg`, false],
      ['算包系数', `× ${bf}`, true],
      ['负差系数', `× ${nf} (${diffPct}%)`, true]
    ];
    for (const [k, v, em] of items) {
      const box = el('div', undefined, 'spec-stat');
      box.append(el('span', k), el('strong', v, em ? 'accent-em' : ''));
      container.append(box);
    }
  }

  function syncSpecDefaults() {
    const w = C.WEIGHTS_KG[state.spec];
    const p = C.PIECES_PER_BUNDLE[state.spec];
    const bf = C.BUNDLE_FACTOR_STR[state.spec];
    const nf = C.NEG_DIFF_FACTOR_STR[state.spec];

    $('#bw-len-nine-sub').textContent = `${C.formatGrouped(w.nine)} kg/包`;
    $('#bw-len-twelve-sub').textContent = `${C.formatGrouped(w.twelve)} kg/包`;

    if (!state.bwBundleCustom) {
      $('#bw-bundle-kg').value = String(w[state.bwLen]);
      $('#bw-bundle-reset').hidden = true;
    }
    $('#bw-bundle-note').textContent = `Φ${state.spec} ${state.bwLen === 'nine' ? '9米' : '12米'} 标准包重 ${C.formatGrouped(w[state.bwLen])} kg`;

    if (!state.bwFactorCustom) {
      $('#bw-factor').value = bf;
      $('#bw-factor-reset').hidden = true;
    }
    $('#bw-factor-note').textContent = `${C.getBundleGroupLabel(state.spec)} 档标准系数 ${bf}`;

    const diffPct = Math.round((Number(nf) - 1) * 1000) / 10;
    $('#nd-spec-hint').textContent = `Φ${state.spec} 负差系数 ${nf}（下差 ${diffPct}%）`;
    $('#nd-nine-note').textContent = `标准 ${(w.nine / 1000).toFixed(3)} 吨/包（${p.nine} 支）`;
    $('#nd-twelve-note').textContent = `标准 ${(w.twelve / 1000).toFixed(3)} 吨/包（${p.twelve} 支）`;

    if (!state.ndFactorCustom) {
      $('#nd-factor').value = nf;
      $('#nd-factor-reset').hidden = true;
    }
    $('#nd-factor-note').textContent = `${C.getNegDiffGroupLabel(state.spec)} 档标准负差系数 ${nf}（${diffPct}%）`;

    if (!state.ndNineKgCustom) {
      $('#nd-nine-kg').value = String(w.nine);
      $('#nd-nine-kg-reset').hidden = true;
    }
    if (!state.ndTwelveKgCustom) {
      $('#nd-twelve-kg').value = String(w.twelve);
      $('#nd-twelve-kg-reset').hidden = true;
    }

    // Mode 3 (钢重算包) defaults
    $('#st-len-nine-sub').textContent = `${C.formatGrouped(w.nine)} kg/包`;
    $('#st-len-twelve-sub').textContent = `${C.formatGrouped(w.twelve)} kg/包`;
    if (!state.stBundleCustom) {
      $('#st-bundle-kg').value = String(w[state.stLen]);
      $('#st-bundle-reset').hidden = true;
    }
    $('#st-bundle-note').textContent = `Φ${state.spec} ${state.stLen === 'nine' ? '9米' : '12米'} 标准包重 ${C.formatGrouped(w[state.stLen])} kg`;
    if (!state.stBFactorCustom) {
      $('#st-bfactor').value = bf;
      $('#st-bfactor-reset').hidden = true;
    }
    if (!state.stNFactorCustom) {
      $('#st-nfactor').value = nf;
      $('#st-nfactor-reset').hidden = true;
    }

    updateOverrideSummaries();
  }

  function updateOverrideSummaries() {
    const bwPkg = $('#bw-bundle-kg').value.trim() || String(C.WEIGHTS_KG[state.spec][state.bwLen]);
    const bwFac = $('#bw-factor').value.trim() || C.BUNDLE_FACTOR_STR[state.spec];
    const bwTag = state.bwBundleCustom || state.bwFactorCustom ? '已微调：' : '标准：';
    $('#bw-override-summary').textContent = `${bwTag}${bwPkg} kg / ×${bwFac}`;

    const ndFac = $('#nd-factor').value.trim() || C.NEG_DIFF_FACTOR_STR[state.spec];
    const ndTag = state.ndFactorCustom || state.ndNineKgCustom || state.ndTwelveKgCustom ? '已微调：' : '标准：';
    $('#nd-override-summary').textContent = `${ndTag}×${ndFac}`;

    const stPkg = $('#st-bundle-kg').value.trim() || String(C.WEIGHTS_KG[state.spec][state.stLen]);
    const stBf = $('#st-bfactor').value.trim() || C.BUNDLE_FACTOR_STR[state.spec];
    const stNf = $('#st-nfactor').value.trim() || C.NEG_DIFF_FACTOR_STR[state.spec];
    const stTag = state.stBundleCustom || state.stBFactorCustom || state.stNFactorCustom ? '已微调：' : '标准：';
    $('#st-override-summary').textContent = `${stTag}${stPkg} kg / ×${stBf} / ×${stNf}`;
  }

  function setSpec(spec) {
    if (state.spec === spec) return;
    state.spec = spec;
    for (const b of $$('.spec-btn')) b.setAttribute('aria-pressed', String(b.dataset.spec === spec));
    state.bwBundleCustom = false;
    state.bwFactorCustom = false;
    state.ndFactorCustom = false;
    state.ndNineKgCustom = false;
    state.ndTwelveKgCustom = false;
    state.stBundleCustom = false;
    state.stBFactorCustom = false;
    state.stNFactorCustom = false;
    renderSpecStats();
    syncSpecDefaults();
    renderRefTable();
    computeAndRender();
  }

  function setMode(mode) {
    state.mode = mode;
    for (const tab of $$('.mode-tab')) {
      const active = tab.dataset.mode === mode;
      tab.setAttribute('aria-selected', String(active));
      $(`#panel-${tab.dataset.mode}`).hidden = !active;
    }
    computeAndRender();
  }

  // ---- Mode 1: Weight -> Bundles Controls ----
  function trimDecimalZeros(str) {
    const s = String(str);
    return s.includes('.') ? s.replace(/(\.\d*?[1-9])0+$/, '$1').replace(/\.0+$/, '') : s;
  }

  function incrementSeqValue(raw) {
    const s = String(raw || '').trim();
    if (!s) return '1';
    const match = s.match(/^(.*?)(\d+)$/);
    if (!match) return `${s}-1`;
    const prefix = match[1];
    const numStr = match[2];
    const nextNum = String(Number(numStr) + 1).padStart(numStr.length, '0');
    return prefix + nextNum;
  }

  function renderWeightQuickChips() {
    const wrap = $('#bw-quick-chips');
    wrap.replaceChildren(el('span', state.bwUnit === 'kg' ? '快填(kg)：' : '快填(吨)：', 'chip-title'));
    const presets = state.bwUnit === 'kg'
      ? [['5万', '50000'], ['10万', '100000'], ['15万', '150000'], ['20万', '200000']]
      : [['50', '50'], ['100', '100'], ['150', '150'], ['200', '200']];
    for (const [label, val] of presets) {
      const btn = el('button', label, 'chip');
      btn.type = 'button';
      btn.addEventListener('click', () => {
        $('#bw-weight').value = val;
        computeAndRender();
      });
      wrap.append(btn);
    }
  }

  function setWeightUnit(unit) {
    if (state.bwUnit === unit) return;
    const inp = $('#bw-weight');
    const raw = inp.value.trim().replace(/,/g, '');
    if (/^\d+(?:\.\d+)?$/.test(raw) && Number(raw) > 0) {
      const num = Number(raw);
      if (unit === 'ton') {
        inp.value = trimDecimalZeros((num / 1000).toFixed(4));
      } else {
        inp.value = trimDecimalZeros((num * 1000).toFixed(2));
      }
    }
    state.bwUnit = unit;
    for (const b of $$('[data-wunit]')) b.setAttribute('aria-pressed', String(b.dataset.wunit === unit));
    $('#bw-weight-label').textContent = unit === 'kg' ? '输入重量（千克）' : '输入重量（吨）';
    $('#bw-weight-unit').textContent = unit === 'kg' ? 'kg' : '吨';
    inp.placeholder = unit === 'kg' ? '如 100000' : '如 100';
    renderWeightQuickChips();
    computeAndRender();
  }

  function setBwLength(len) {
    if (state.bwLen === len) return;
    state.bwLen = len;
    for (const b of $$('[data-bwlen]')) b.setAttribute('aria-pressed', String(b.dataset.bwlen === len));
    state.bwBundleCustom = false;
    syncSpecDefaults();
    computeAndRender();
  }

  // ---- Sequence Summary Logic ----
  function addCurrentToSeqLog() {
    if (!latestBundleCalc) return;
    const list = readSeqLog();
    const rawSeq = $('#bw-seq').value.trim();
    const seqLabel = rawSeq || String(list.length + 1);
    const res = latestBundleCalc;

    const entry = {
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      seq: seqLabel,
      spec: res.spec,
      length: res.length,
      lengthLabel: res.lengthLabel,
      inputWeightKg: res.inputWeightKg,
      inputWeightKgText: res.inputWeightKgText,
      bundleWeightKg: res.bundleWeightKg,
      exactBundlesFixed2: res.exactBundlesFixed2,
      roundBundles: res.roundBundles
    };

    list.push(entry);
    writeSeqLog(list);

    const nextSeq = incrementSeqValue(seqLabel);
    $('#bw-seq').value = nextSeq;
    $('#bw-weight').value = '';
    computeAndRender();
    $('#bw-weight').focus();
    showToast(`已计入序号 ${seqLabel}（${res.roundBundles} 包），下一序号 ${nextSeq}`);
  }

  function buildSeqShareText(summary) {
    const lines = [
      `【序号包数汇总】共 ${summary.seqCount} 个序号｜合计 ${summary.totalBundles} 包`
    ];
    for (const g of summary.groups) {
      if (g.count === 1) {
        const it = g.items[0];
        lines.push(`序号 ${g.seq}（Φ${it.spec} ${it.lengthLabel}）：${g.bundles} 包（重 ${it.inputWeightKgText} kg）`);
      } else {
        const parts = g.items.map(it => `${it.roundBundles}包`).join('+');
        lines.push(`序号 ${g.seq}：共 ${g.bundles} 包（${parts}，重 ${g.inputKgText} kg）`);
      }
    }
    lines.push(`总计：${summary.totalBundles} 包｜输入总重 ${summary.totalInputTonText} 吨｜参考负差重 ${summary.totalActualTonText} 吨`);
    return lines.join('\n');
  }

  function transferSeqSummaryToNegDiff(summary) {
    if (summary.entryCount === 0) return;
    const allItems = summary.groups.flatMap(g => g.items);
    const uniqueSpecs = Array.from(new Set(allItems.map(it => it.spec)));

    if (uniqueSpecs.length > 1) {
      showToast(`汇总包含多种规格（Φ${uniqueSpecs.join('/Φ')}），已直接汇总参考负差 ${summary.totalActualTonText} 吨`);
      return;
    }

    const targetSpec = uniqueSpecs[0];
    if (state.spec !== targetSpec) setSpec(targetSpec);

    let nineSum = 0;
    let twelveSum = 0;
    for (const it of allItems) {
      if (it.length === 'nine') nineSum += Number(it.roundBundles) || 0;
      else twelveSum += Number(it.roundBundles) || 0;
    }

    $('#nd-nine').value = nineSum > 0 ? String(nineSum) : '';
    $('#nd-twelve').value = twelveSum > 0 ? String(twelveSum) : '';
    setMode('negdiff');
    showToast(`已将 ${summary.totalBundles} 包带入「包数算负差（吨）」`);
  }

  function renderSeqSummary() {
    const list = readSeqLog();
    const summary = C.summarizeSeqEntries(list);
    $('#seq-total-pill').textContent = `${summary.seqCount} 个序号 · 共 ${summary.totalBundles} 包`;

    const body = $('#seq-summary-body');
    body.replaceChildren();

    if (summary.entryCount === 0) {
      body.append(el('p', '输入序号与重量后，点击上方橙色按钮「计入序号汇总」，系统会自动列出每个序号的包数并累加总包数（例如序号 66: 40包、67: 39包、68: 42包 → 共 121 包）。', 'seq-empty'));
      return;
    }

    // Grand total banner
    const grand = el('div', undefined, 'seq-grand-bar');
    const c1 = el('div', undefined, 'seq-grand-cell');
    c1.append(el('span', `总包数（${summary.seqCount}个序号）`), el('strong', `${summary.totalBundles} 包`, 'grand-bundles'));
    const c2 = el('div', undefined, 'seq-grand-cell');
    c2.append(el('span', '输入总重'), el('strong', `${summary.totalInputTonText} 吨`));
    const c3 = el('div', undefined, 'seq-grand-cell');
    c3.append(el('span', '参考负差重'), el('strong', `${summary.totalActualTonText} 吨`, 'grand-ton'));
    grand.append(c1, c2, c3);
    body.append(grand);

    // Per-sequence cards
    const listWrap = el('div', undefined, 'seq-group-list');
    for (const grp of summary.groups) {
      const card = el('div', undefined, 'seq-group-card');
      const head = el('div', undefined, 'seq-group-head');

      const left = el('div', undefined, 'seq-group-left');
      left.append(el('span', `序号 ${grp.seq}`, 'seq-badge'));
      if (grp.count === 1) {
        const it = grp.items[0];
        left.append(el('span', `Φ${it.spec} ${it.lengthLabel} · ${it.inputWeightKgText} kg`, 'seq-group-meta'));
      } else {
        left.append(el('span', `共 ${grp.count} 笔 · ${grp.inputKgText} kg`, 'seq-group-meta'));
      }

      const right = el('div', undefined, 'seq-group-right');
      right.append(el('span', `${grp.bundles} 包`, 'seq-group-total'));
      if (grp.count === 1) {
        const del = el('button', '删除', 'btn-del');
        del.type = 'button';
        del.addEventListener('click', () => {
          writeSeqLog(readSeqLog().filter(x => x.id !== grp.items[0].id));
          showToast(`已移除序号 ${grp.seq}`);
        });
        right.append(del);
      }

      head.append(left, right);
      card.append(head);

      // If multiple entries share the same sequence number, list each sub-item cleanly
      if (grp.count > 1) {
        const subWrap = el('div', undefined, 'seq-sub-items');
        grp.items.forEach((it, idx) => {
          const row = el('div', undefined, 'seq-sub-row');
          const txt = el('span');
          txt.append(
            document.createTextNode(`第${idx + 1}笔：Φ${it.spec} ${it.lengthLabel} · ${it.inputWeightKgText} kg → `),
            el('strong', `${it.roundBundles} 包`)
          );
          const del = el('button', '删', 'btn-del');
          del.type = 'button';
          del.addEventListener('click', () => {
            writeSeqLog(readSeqLog().filter(x => x.id !== it.id));
          });
          row.append(txt, del);
          subWrap.append(row);
        });
        card.append(subWrap);
      }

      listWrap.append(card);
    }
    body.append(listWrap);

    // Summary actions
    const acts = el('div', undefined, 'seq-summary-actions');

    const transBtn = el('button', `总包数（${summary.totalBundles} 包）带入算负差`, 'btn-seq-primary');
    transBtn.type = 'button';
    transBtn.addEventListener('click', () => transferSeqSummaryToNegDiff(summary));

    const copyBtn = el('button', '复制汇总', 'btn-seq-sub');
    copyBtn.type = 'button';
    copyBtn.addEventListener('click', () => copyText(buildSeqShareText(summary)));

    const saveBtn = el('button', '存到历史', 'btn-seq-sub');
    saveBtn.type = 'button';
    saveBtn.addEventListener('click', () => {
      const ledger = readLedger();
      ledger.unshift({
        id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        time: formatNow(),
        modeTag: '序号汇总',
        title: `序号汇总（${summary.seqCount}个序号 / ${summary.totalBundles}包）`,
        resultText: `${summary.totalBundles} 包`,
        lines: [
          ...summary.groups.map(g => `序号 ${g.seq}：${g.bundles} 包（重 ${g.inputKgText} kg，参考负差 ${g.actualTonText} 吨）`),
          `总计：${summary.totalBundles} 包｜输入总重 ${summary.totalInputTonText} 吨｜参考负差重 ${summary.totalActualTonText} 吨`
        ],
        shareText: buildSeqShareText(summary)
      });
      if (ledger.length > LEDGER_LIMIT) ledger.length = LEDGER_LIMIT;
      writeLedger(ledger);
      showToast('已将序号汇总保存到历史记录');
    });

    const clearBtn = el('button', '清空汇总', 'btn-seq-sub danger');
    clearBtn.type = 'button';
    clearBtn.addEventListener('click', () => {
      writeSeqLog([]);
      showToast('已清空序号汇总');
    });

    acts.append(transBtn, copyBtn, saveBtn, clearBtn);
    body.append(acts);
  }

  // ---- Mode 2: Custom Non-Standard Rows ----
  function updateNdCustomCount() {
    const count = $$('#nd-custom-rows .sub-row').length;
    $('#nd-custom-count').textContent = `${count} 组`;
  }

  function addNdCustomRow(focus = false) {
    const container = $('#nd-custom-rows');
    const row = el('div', undefined, 'sub-row');
    const head = el('div', undefined, 'sub-row-head');
    const title = el('strong');
    const del = el('button', '删除', 'btn-del');
    del.type = 'button';
    del.addEventListener('click', () => {
      row.remove();
      relabelNdCustomRows();
      updateNdCustomCount();
      computeAndRender();
    });
    head.append(title, del);

    const grid = el('div', undefined, 'field-grid');
    const fields = [
      ['bundles', '包数', '包', 'decimal', '如 5'],
      ['bundleWeightKg', '单包重', 'kg', 'decimal', '如 2100']
    ];
    for (const [key, label, unit, mode, placeholder] of fields) {
      const f = el('label', undefined, 'field');
      f.append(el('span', label, 'field-label'));
      const box = el('span', undefined, 'input-box');
      const inp = el('input');
      inp.dataset.f = key;
      inp.setAttribute('inputmode', mode);
      inp.placeholder = placeholder;
      inp.autocomplete = 'off';
      inp.addEventListener('input', computeAndRender);
      box.append(inp, el('span', unit, 'unit'));
      f.append(box);
      grid.append(f);
    }

    row.append(head, grid);
    container.append(row);
    relabelNdCustomRows();
    updateNdCustomCount();
    if (focus) $('[data-f="bundles"]', row).focus();
  }

  function relabelNdCustomRows() {
    $$('#nd-custom-rows .sub-row').forEach((row, idx) => {
      $('strong', row).textContent = `自定义第 ${idx + 1} 组`;
    });
  }

  function readNdCustomRows() {
    return $$('#nd-custom-rows .sub-row').map((row, idx) => ({
      label: `自定义第 ${idx + 1} 组`,
      bundles: $('[data-f="bundles"]', row).value,
      bundleWeightKg: $('[data-f="bundleWeightKg"]', row).value
    }));
  }

  // ---- Readout Helpers ----
  function setMobileStrip(label, val, badgeText, badgeCls) {
    $('#mls-label').textContent = label;
    $('#mls-val').textContent = val;
    const badge = $('#mls-badge');
    badge.textContent = badgeText;
    badge.className = `mls-badge ${badgeCls || 'idle'}`;
  }

  function buildKvList(pairs) {
    const dl = el('dl', undefined, 'kv-list');
    for (const [k, v, cls] of pairs) {
      const row = el('div', undefined, 'kv-row');
      row.append(el('dt', k), el('dd', v, cls || ''));
      dl.append(row);
    }
    return dl;
  }

  function buildActionStrip(opts) {
    const strip = el('div', undefined, 'action-strip');

    if (opts.transfer) {
      const tBtn = el('button', opts.transfer.label, 'btn-transfer');
      tBtn.type = 'button';
      tBtn.disabled = Boolean(opts.disabled);
      tBtn.addEventListener('click', opts.transfer.onClick);
      strip.append(tBtn);
    }

    const btns = el('div', undefined, 'action-btns');
    const saveBtn = el('button', '保存记录', 'btn-primary-dark');
    saveBtn.type = 'button';
    saveBtn.disabled = Boolean(opts.disabled);
    saveBtn.addEventListener('click', saveCurrentSnapshot);

    const copyBtn = el('button', '复制结果', 'btn-ghost-dark');
    copyBtn.type = 'button';
    copyBtn.disabled = Boolean(opts.disabled);
    copyBtn.addEventListener('click', () => {
      if (latestSnapshot) copyText(latestSnapshot.shareText);
    });

    const clearBtn = el('button', '清空', 'btn-ghost-dark btn-clear-slot');
    clearBtn.type = 'button';
    clearBtn.addEventListener('click', clearActiveInputs);

    btns.append(saveBtn, copyBtn, clearBtn);
    strip.append(btns);
    return strip;
  }

  function renderIdleReadout(title, hint, formulaPreview) {
    latestSnapshot = null;
    setMobileStrip(title, '--', '待输入', 'idle');
    const out = $('#live-readout');
    out.replaceChildren();

    const top = el('div', undefined, 'readout-top');
    top.append(el('span', title, 'readout-title'), el('span', '待输入', 'status-tag idle'));
    out.append(top);
    out.append(el('div', '--', 'hero-num'));
    out.append(el('p', hint, 'hero-sub'));
    if (formulaPreview) {
      out.append(el('div', formulaPreview, 'formula-trace'));
    }
    out.append(buildActionStrip({ disabled: true }));
  }

  function renderErrorReadout(title, msg) {
    latestSnapshot = null;
    setMobileStrip(title, '有误', '检查输入', 'warn');
    const out = $('#live-readout');
    out.replaceChildren();

    const top = el('div', undefined, 'readout-top');
    top.append(el('span', title, 'readout-title'), el('span', '输入检查', 'status-tag err'));
    out.append(top);
    out.append(el('div', '请检查输入', 'hero-num'));
    out.append(el('p', msg, 'hero-sub err'));
    out.append(buildActionStrip({ disabled: true }));
  }

  // ---- Render Mode 1: 重量算包数（四舍五入直接给整数） ----
  function computeBundlesMode() {
    const seqVal = $('#bw-seq').value.trim();
    const rawW = $('#bw-weight').value.trim();
    const wStd = C.WEIGHTS_KG[state.spec][state.bwLen];
    const fStd = C.BUNDLE_FACTOR_STR[state.spec];
    const lenLabel = state.bwLen === 'nine' ? '9米' : '12米';
    const addSeqBtn = $('#bw-add-seq-btn');

    const cleanNum = rawW.replace(/,/g, '');
    if (/^\d+(?:\.\d+)?$/.test(cleanNum) && Number(cleanNum) > 0) {
      const n = Number(cleanNum);
      $('#bw-weight-sub').textContent = state.bwUnit === 'kg'
        ? `≈ ${(n / 1000).toFixed(3)} 吨`
        : `≈ ${C.formatGrouped(Math.round(n * 1000))} kg`;
    } else {
      $('#bw-weight-sub').textContent = '';
    }

    if (rawW === '') {
      latestBundleCalc = null;
      addSeqBtn.disabled = true;
      addSeqBtn.textContent = '＋ 计入序号汇总（输入重量后可用）';
      const idleTitle = seqVal ? `序号 ${seqVal} · 预计包数` : '预计包数';
      renderIdleReadout(
        idleTitle,
        `请输入重量（当前默认 ${state.bwUnit === 'kg' ? 'kg' : '吨'}），四舍五入直接给出整数包数。`,
        `当前套用：Φ${state.spec} 重量 × ${fStd} ÷ ${C.formatGrouped(wStd)} kg（${lenLabel}整包重）≈ 整包数`
      );
      return;
    }

    try {
      const res = C.calculateBundlesFromWeight({
        spec: state.spec,
        length: state.bwLen,
        weight: rawW,
        unit: state.bwUnit,
        customBundleWeightKg: state.bwBundleCustom ? $('#bw-bundle-kg').value : '',
        customFactor: state.bwFactorCustom ? $('#bw-factor').value : ''
      });

      latestBundleCalc = res;
      const nextAutoSeq = seqVal || String(readSeqLog().length + 1);
      addSeqBtn.disabled = false;
      addSeqBtn.textContent = `＋ 计入序号 ${nextAutoSeq}（${res.roundBundles} 包）`;

      setMobileStrip(
        seqVal ? `#${seqVal} Φ${res.spec} ${res.lengthLabel}` : `Φ${res.spec} ${res.lengthLabel}`,
        `${res.roundBundles} 包`,
        `原值 ${res.exactBundlesFixed2}`,
        'pass'
      );

      const out = $('#live-readout');
      out.replaceChildren();

      const top = el('div', undefined, 'readout-top');
      top.append(
        el('span', seqVal ? `序号 ${seqVal} ｜ Φ${res.spec} ${res.lengthLabel} 包数` : `Φ${res.spec} ${res.lengthLabel} 包数（四舍五入）`, 'readout-title'),
        el('span', `原值 ${res.exactBundlesFixed2} 包`, 'status-tag pass')
      );
      out.append(top);

      out.append(el('div', `${res.roundBundles} 包`, 'hero-num'));
      out.append(el(
        'p',
        `四舍五入取整 ${res.roundBundles} 包（精确 ${res.exactBundlesFixed2} 包｜向下整包 ${res.floorBundles} 包余 ${res.remainderAdjustedKgText} kg）`,
        'hero-sub pass'
      ));
      out.append(el('div', res.formulaText, 'formula-trace'));

      const kv = [];
      if (seqVal) {
        kv.push(['序号', seqVal, 'em-warn']);
      }
      kv.push(
        ['输入重量', res.inputDisplay],
        [`折算理计重（×${res.factorStr}）`, `${res.adjustedTonText} 吨（${res.adjustedKgText} kg）`],
        [`${res.lengthLabel}整包重量`, `${res.bundleWeightKgText} kg/包${res.isCustomBundleWeight ? '（已微调）' : ''}`],
        ['四舍五入前精确值', `${res.exactBundlesFixed2} 包`],
        [
          `按 ${res.roundBundles} 包套负差（×${res.negDiffPreview.negFactorStr}）`,
          `${res.negDiffPreview.roundActualTonText} 吨（${res.negDiffPreview.roundActualKgText} kg）`,
          'em-pass'
        ]
      );
      out.append(buildKvList(kv));

      // Other cut length live comparison card
      out.append(el('div', '另一长度同屏对比', 'readout-section-title'));
      const stack = el('div', undefined, 'compare-stack');
      const card = el('div', undefined, 'compare-card');
      const cHead = el('div', undefined, 'compare-card-head');
      cHead.append(
        el('strong', `若切 ${res.otherLength.lengthLabel}（${res.otherLength.bundleWeightKgText} kg/包）`),
        el('span', `${res.otherLength.roundBundles} 包`, 'big')
      );
      const cSub = el(
        'div',
        `精确 ${res.otherLength.exactBundlesFixed2} 包（向下整包 ${res.otherLength.floorBundles} 包，余 ${res.otherLength.remainderAdjustedKgText} kg）`,
        'compare-card-sub'
      );
      const swBtn = el('button', `切换到 ${res.otherLength.lengthLabel} 计算`, 'inline-switch-btn');
      swBtn.type = 'button';
      swBtn.addEventListener('click', () => setBwLength(res.otherLength.length));
      card.append(cHead, cSub, swBtn);
      stack.append(card);
      out.append(stack);

      const transferCount = res.roundBundles > 0 ? res.roundBundles : res.ceilBundles;
      out.append(buildActionStrip({
        disabled: false,
        transfer: {
          label: `带入「包数算负差」（Φ${res.spec} ${res.lengthLabel} ${transferCount} 包）`,
          onClick: () => {
            $('#nd-nine').value = res.length === 'nine' ? String(transferCount) : '';
            $('#nd-twelve').value = res.length === 'twelve' ? String(transferCount) : '';
            setMode('negdiff');
            showToast(`已带入 Φ${res.spec} ${res.lengthLabel} ${transferCount} 包`);
          }
        }
      }));

      const seqPrefix = seqVal ? `序号 ${seqVal}｜` : '';
      const snapshotLines = [];
      if (seqVal) snapshotLines.push(`序号：${seqVal}`);
      snapshotLines.push(
        `算式：${res.formulaText}`,
        `输入重量：${res.inputDisplay}`,
        `四舍五入结果：${res.roundBundles} 包（精确 ${res.exactBundlesFixed2} 包）`,
        `按 ${res.roundBundles} 包算负差（×${res.negDiffPreview.negFactorStr}）：${res.negDiffPreview.roundActualTonText} 吨`
      );

      latestSnapshot = {
        modeTag: '重量算包数',
        title: `${seqPrefix}Φ${res.spec} ${res.lengthLabel} 重量算包数`,
        resultText: `${res.roundBundles} 包`,
        lines: snapshotLines,
        shareText: [
          `【重量算包数】${seqPrefix}Φ${res.spec} ${res.lengthLabel}`,
          `公式：${res.formulaText}`,
          `结果：${res.roundBundles} 包（精确 ${res.exactBundlesFixed2} 包）`,
          `参考负差重（${res.roundBundles}包 × ${res.negDiffPreview.negFactorStr}）：${res.negDiffPreview.roundActualTonText} 吨`
        ].join('\n')
      };
    } catch (err) {
      latestBundleCalc = null;
      addSeqBtn.disabled = true;
      addSeqBtn.textContent = '＋ 计入序号汇总（请检查输入）';
      renderErrorReadout('预计包数', err.message);
    }
  }

  // ---- Render Mode 2: 包数算负差（主显示单位：吨） ----
  function computeNegDiffMode() {
    const nineVal = $('#nd-nine').value.trim();
    const twelveVal = $('#nd-twelve').value.trim();
    const customRows = readNdCustomRows();
    const hasCustom = customRows.some(r => r.bundles.trim() !== '' || r.bundleWeightKg.trim() !== '');

    const nfStd = C.NEG_DIFF_FACTOR_STR[state.spec];
    const w9Ton = (C.WEIGHTS_KG[state.spec].nine / 1000).toFixed(3);
    const w12Ton = (C.WEIGHTS_KG[state.spec].twelve / 1000).toFixed(3);

    if (nineVal === '' && twelveVal === '' && !hasCustom) {
      renderIdleReadout(
        '负差重量',
        `请输入 Φ${state.spec} 的 9米或 12米包数，实时折算负差重量（吨）。`,
        `当前套用：Φ${state.spec} 包数 × 包重（9m:${w9Ton}吨 / 12m:${w12Ton}吨）× ${nfStd}`
      );
      return;
    }

    try {
      const res = C.calculateNegDiffFromBundles({
        spec: state.spec,
        nineBundles: nineVal,
        twelveBundles: twelveVal,
        customNineWeightKg: state.ndNineKgCustom ? $('#nd-nine-kg').value : '',
        customTwelveWeightKg: state.ndTwelveKgCustom ? $('#nd-twelve-kg').value : '',
        customNegFactor: state.ndFactorCustom ? $('#nd-factor').value : '',
        customRows
      });

      setMobileStrip(
        `Φ${res.spec} 负差重`,
        `${res.totalActualTonText} 吨`,
        `共 ${res.totalBundlesText} 包`,
        'pass'
      );

      const out = $('#live-readout');
      out.replaceChildren();

      const top = el('div', undefined, 'readout-top');
      top.append(
        el('span', `Φ${res.spec} 负差后重量（吨）`, 'readout-title'),
        el('span', `下差 ${res.diffInfo.label}`, 'status-tag warn')
      );
      out.append(top);

      out.append(el('div', `${res.totalActualTonText} 吨`, 'hero-num'));
      out.append(el(
        'p',
        `共 ${res.totalBundlesText} 包 ｜ 折合 ${res.totalActualKgText} kg`,
        'hero-sub pass'
      ));
      out.append(el('div', res.formulaText, 'formula-trace'));

      // Negative-tolerance scale gauge (90% .. 100%)
      const gauge = el('div', undefined, 'gauge-box');
      const gHead = el('div', undefined, 'gauge-head');
      gHead.append(
        el('span', `负差系数 × ${res.negFactorStr}`),
        el('strong', `占理计 ${res.diffInfo.ratioPercent.toFixed(1)}%（${res.diffInfo.label}）`)
      );
      const track = el('div', undefined, 'gauge-track');
      const fillPct = Math.max(0, Math.min(100, (res.diffInfo.ratioPercent - 90) * 10));
      const fill = el('div', undefined, 'gauge-fill');
      fill.style.width = `${fillPct}%`;
      const pin = el('div', undefined, 'gauge-pin');
      pin.style.left = '100%';
      track.append(fill, pin);
      const ticks = el('div', undefined, 'gauge-ticks');
      ticks.append(el('span', '90%'), el('span', '95%'), el('span', '100% 理计'));
      gauge.append(gHead, track, ticks);
      out.append(gauge);

      out.append(buildKvList([
        ['合计包数', `${res.totalBundlesText} 包`],
        ['理计总重（未扣负差）', `${res.totalTheoreticalTonText} 吨（${res.totalTheoreticalKgText} kg）`],
        ['负差系数', `× ${res.negFactorStr}${res.isCustomNegFactor ? '（已微调）' : ''}`],
        ['负差扣减重量', `-${res.totalDeductTonText} 吨（-${res.totalDeductKgText} kg）`, 'em-warn'],
        ['负差后实际重量', `${res.totalActualTonText} 吨（${res.totalActualKgText} kg）`, 'em-pass']
      ]));

      if (res.breakdown.length > 1) {
        out.append(el('div', '分项明细', 'readout-section-title'));
        const stack = el('div', undefined, 'compare-stack');
        for (const item of res.breakdown) {
          const card = el('div', undefined, 'compare-card');
          const cHead = el('div', undefined, 'compare-card-head');
          cHead.append(
            el('strong', `${item.label}（${item.bundlesText} 包）`),
            el('span', `${item.actualTonText} 吨`, 'big')
          );
          const cSub = el(
            'div',
            `${item.formulaText}（${item.actualKgText} kg）`,
            'compare-card-sub'
          );
          card.append(cHead, cSub);
          stack.append(card);
        }
        out.append(stack);
      }

      out.append(buildActionStrip({ disabled: false }));

      const shareLines = [
        `【包数算负差】Φ${res.spec}（系数 ${res.negFactorStr}，${res.diffInfo.label}）`,
        ...res.breakdown.map(b => `${b.label}：${b.formulaText}`),
        `合计：${res.totalBundlesText} 包｜理计 ${res.totalTheoreticalTonText} 吨｜负差重 ${res.totalActualTonText} 吨（${res.totalActualKgText} kg）`
      ];

      latestSnapshot = {
        modeTag: '包数算负差',
        title: `Φ${res.spec} 包数算负差（${res.totalBundlesText}包）`,
        resultText: `${res.totalActualTonText} 吨`,
        lines: [
          ...res.breakdown.map(b => `${b.label}：${b.formulaText}`),
          `理计总重：${res.totalTheoreticalTonText} 吨（${res.totalTheoreticalKgText} kg）`,
          `负差总重：${res.totalActualTonText} 吨（扣负差 ${res.totalDeductTonText} 吨）`
        ],
        shareText: shareLines.join('\n')
      };
    } catch (err) {
      renderErrorReadout('负差重量', err.message);
    }
  }

  // ---- Mode 3: 钢重与数量算包 Controls & Render ----
  function renderSteelQuickChips() {
    const wrap = $('#st-quick-chips');
    wrap.replaceChildren(el('span', state.stUnit === 'kg' ? '常用单重(kg)：' : '常用单重(吨)：', 'chip-title'));
    const presets = state.stUnit === 'kg'
      ? [['2450', '2450'], ['2500', '2500'], ['2535', '2535'], ['2600', '2600']]
      : [['2.45', '2.45'], ['2.5', '2.5'], ['2.535', '2.535'], ['2.6', '2.6']];
    for (const [label, val] of presets) {
      const btn = el('button', label, 'chip');
      btn.type = 'button';
      btn.addEventListener('click', () => {
        const rows = $$('#st-rows .sub-row');
        let targetRow = rows.find(r => !$('[data-f="unitWeight"]', r).value.trim());
        if (!targetRow) targetRow = rows[0];
        if (targetRow) {
          $('[data-f="unitWeight"]', targetRow).value = val;
          const qInp = $('[data-f="quantity"]', targetRow);
          if (!qInp.value.trim()) qInp.focus();
          computeAndRender();
        }
      });
      wrap.append(btn);
    }
  }

  function setSteelUnit(unit) {
    if (state.stUnit === unit) return;
    for (const row of $$('#st-rows .sub-row')) {
      const wInp = $('[data-f="unitWeight"]', row);
      const raw = wInp.value.trim().replace(/,/g, '');
      if (/^\d+(?:\.\d+)?$/.test(raw) && Number(raw) > 0) {
        const num = Number(raw);
        wInp.value = unit === 'ton'
          ? trimDecimalZeros((num / 1000).toFixed(4))
          : trimDecimalZeros((num * 1000).toFixed(2));
      }
      wInp.placeholder = unit === 'kg' ? '如 2535' : '如 2.535';
      $('[data-u="weight"]', row).textContent = unit === 'kg' ? 'kg' : '吨';
    }
    state.stUnit = unit;
    for (const b of $$('[data-stunit]')) b.setAttribute('aria-pressed', String(b.dataset.stunit === unit));
    renderSteelQuickChips();
    computeAndRender();
  }

  function setSteelLen(len) {
    if (state.stLen === len) return;
    state.stLen = len;
    for (const b of $$('[data-stlen]')) b.setAttribute('aria-pressed', String(b.dataset.stlen === len));
    state.stBundleCustom = false;
    syncSpecDefaults();
    computeAndRender();
  }

  function addSteelRow(focus = false) {
    const container = $('#st-rows');
    const row = el('div', undefined, 'sub-row');
    const head = el('div', undefined, 'sub-row-head');
    const title = el('strong');
    const del = el('button', '删除', 'btn-del');
    del.type = 'button';
    del.addEventListener('click', () => {
      row.remove();
      relabelSteelRows();
      computeAndRender();
    });
    head.append(title, del);

    const grid = el('div', undefined, 'field-grid');

    const fW = el('label', undefined, 'field');
    fW.append(el('span', '单根钢重', 'field-label'));
    const boxW = el('span', undefined, 'input-box');
    const inpW = el('input');
    inpW.dataset.f = 'unitWeight';
    inpW.setAttribute('inputmode', 'decimal');
    inpW.placeholder = state.stUnit === 'kg' ? '如 2535' : '如 2.535';
    inpW.autocomplete = 'off';
    inpW.addEventListener('input', computeAndRender);
    const unitW = el('span', state.stUnit === 'kg' ? 'kg' : '吨', 'unit');
    unitW.dataset.u = 'weight';
    boxW.append(inpW, unitW);
    fW.append(boxW);

    const fQ = el('label', undefined, 'field');
    fQ.append(el('span', '数量（支数）', 'field-label'));
    const boxQ = el('span', undefined, 'input-box');
    const inpQ = el('input');
    inpQ.dataset.f = 'quantity';
    inpQ.setAttribute('inputmode', 'numeric');
    inpQ.placeholder = '如 40';
    inpQ.autocomplete = 'off';
    inpQ.addEventListener('input', computeAndRender);
    boxQ.append(inpQ, el('span', '支', 'unit'));
    fQ.append(boxQ);

    grid.append(fW, fQ);
    const meta = el('p', '', 'sub-row-meta');
    row.append(head, grid, meta);
    container.append(row);
    relabelSteelRows();
    if (focus) inpW.focus();
  }

  function relabelSteelRows() {
    const rows = $$('#st-rows .sub-row');
    rows.forEach((row, idx) => {
      $('strong', row).textContent = `第 ${idx + 1} 组钢坯`;
      $('.btn-del', row).hidden = rows.length <= 1;
    });
  }

  function readSteelRows() {
    return $$('#st-rows .sub-row').map(row => ({
      el: row,
      unitWeight: $('[data-f="unitWeight"]', row).value,
      quantity: $('[data-f="quantity"]', row).value
    }));
  }

  function updateSteelRowMetas(rows) {
    for (const r of rows) {
      const meta = $('.sub-row-meta', r.el);
      const wRaw = r.unitWeight.trim().replace(/,/g, '');
      const qRaw = r.quantity.trim().replace(/,/g, '');
      if (!wRaw && !qRaw) {
        meta.textContent = '填入单根钢重和支数后自动小计本组重量';
        continue;
      }
      if (/^\d+(?:\.\d+)?$/.test(wRaw) && /^\d+$/.test(qRaw) && Number(wRaw) > 0 && Number(qRaw) > 0) {
        const wKg = state.stUnit === 'ton' ? Number(wRaw) * 1000 : Number(wRaw);
        const totalKg = Math.round(wKg * Number(qRaw) * 100) / 100;
        meta.replaceChildren(
          document.createTextNode('本组合计：'),
          el('strong', `${(totalKg / 1000).toFixed(3)} 吨`),
          document.createTextNode(`（${C.formatGrouped(trimDecimalZeros(totalKg.toFixed(2)))} kg）`)
        );
      } else {
        meta.textContent = '请补全本组单根钢重和正整数支数';
      }
    }
  }

  function computeSteelMode() {
    const rows = readSteelRows();
    updateSteelRowMetas(rows);
    const hasAny = rows.some(r => r.unitWeight.trim() !== '' || r.quantity.trim() !== '');

    const wStd = C.WEIGHTS_KG[state.spec][state.stLen];
    const bfStd = C.BUNDLE_FACTOR_STR[state.spec];
    const nfStd = C.NEG_DIFF_FACTOR_STR[state.spec];
    const lenLabel = state.stLen === 'nine' ? '9米' : '12米';

    if (!hasAny) {
      renderIdleReadout(
        '钢重算包',
        `请输入单根钢重和数量（支数），实时算出钢坯总重、成品理论重、实际负差重（吨）以及可出整包数。`,
        `Φ${state.spec} ${lenLabel}：钢重×数量 → ×${bfStd}÷${C.formatGrouped(wStd)}kg=出包数 → ×负差 ${nfStd} 算实重（吨）`
      );
      return;
    }

    try {
      const res = C.calculateFromSteelBillets({
        spec: state.spec,
        length: state.stLen,
        unit: state.stUnit,
        rows,
        customBundleWeightKg: state.stBundleCustom ? $('#st-bundle-kg').value : '',
        customBundleFactor: state.stBFactorCustom ? $('#st-bfactor').value : '',
        customNegFactor: state.stNFactorCustom ? $('#st-nfactor').value : ''
      });

      setMobileStrip(
        `Φ${res.spec} ${res.lengthLabel}`,
        `${res.roundBundles} 包`,
        `负差 ${res.actualFinishedTonText} 吨`,
        'pass'
      );

      const out = $('#live-readout');
      out.replaceChildren();

      const top = el('div', undefined, 'readout-top');
      top.append(
        el('span', `Φ${res.spec} ${res.lengthLabel} 可出货包数`, 'readout-title'),
        el('span', `共 ${res.totalQty} 支 · ${res.diffInfo.label}`, 'status-tag pass')
      );
      out.append(top);

      out.append(el('div', `${res.roundBundles} 包`, 'hero-num'));
      out.append(el(
        'p',
        `四舍五入出 ${res.roundBundles} 包（精确 ${res.exactBundlesFixed2} 包｜理论直除 ${res.rawBundlesFixed2} 包）`,
        'hero-sub pass'
      ));

      // 3-column headline summary: 钢坯总重 | 成品理论重 | 实际负差重
      const mGrid = el('div', undefined, 'readout-metrics-grid');
      const m1 = el('div', undefined, 'readout-metric');
      m1.append(el('span', '钢坯总重'), el('strong', `${res.totalBilletTonText} 吨`));
      const m2 = el('div', undefined, 'readout-metric');
      m2.append(el('span', '成品理论重'), el('strong', `${res.theoFinishedTonText} 吨`, 'em-warn'));
      const m3 = el('div', undefined, 'readout-metric');
      m3.append(el('span', `实际负差(×${res.negFactorStr})`), el('strong', `${res.actualFinishedTonText} 吨`, 'em-pass'));
      mGrid.append(m1, m2, m3);
      out.append(mGrid);

      // 3-line formula trace
      const trace = el('div', undefined, 'formula-trace');
      trace.append(
        el('div', res.formulaBilletText, 'formula-trace-line'),
        el('div', res.formulaBundleText, 'formula-trace-line'),
        el('div', res.formulaNegDiffText, 'formula-trace-line')
      );
      out.append(trace);

      out.append(buildKvList([
        ['钢坯总数量', `${res.totalQty} 支（${res.groups.length} 组）`],
        ['钢坯总重（投入）', `${res.totalBilletTonText} 吨（${res.totalBilletKgText} kg）`],
        [`折算理计重（×${res.bundleFactorStr}）`, `${res.adjustedTonText} 吨（${res.adjustedKgText} kg）`],
        [`${res.lengthLabel}整包重量`, `${res.bundleWeightTonText} 吨/包（${res.bundleWeightKgText} kg）`],
        [`成品理论总重（${res.roundBundles}包）`, `${res.theoFinishedTonText} 吨（${res.theoFinishedKgText} kg）`],
        [`实际负差总重（×${res.negFactorStr}）`, `${res.actualFinishedTonText} 吨（${res.actualFinishedKgText} kg）`, 'em-pass'],
        ['负差扣减量', `-${res.deductTonText} 吨（${res.diffInfo.label}）`, 'em-warn']
      ]));

      // Other cut length live comparison card
      out.append(el('div', '另一长度同屏对比', 'readout-section-title'));
      const stack = el('div', undefined, 'compare-stack');
      const card = el('div', undefined, 'compare-card');
      const cHead = el('div', undefined, 'compare-card-head');
      cHead.append(
        el('strong', `若切 ${res.otherLength.lengthLabel}（${res.otherLength.bundleWeightKgText} kg/包）`),
        el('span', `${res.otherLength.roundBundles} 包`, 'big')
      );
      const cSub = el(
        'div',
        `精确 ${res.otherLength.exactBundlesFixed2} 包｜理论重 ${res.otherLength.theoFinishedTonText} 吨｜负差重 ${res.otherLength.actualFinishedTonText} 吨`,
        'compare-card-sub'
      );
      const swBtn = el('button', `切换到 ${res.otherLength.lengthLabel} 计算`, 'inline-switch-btn');
      swBtn.type = 'button';
      swBtn.addEventListener('click', () => setSteelLen(res.otherLength.length));
      card.append(cHead, cSub, swBtn);
      stack.append(card);
      out.append(stack);

      const transferCount = res.roundBundles > 0 ? res.roundBundles : res.ceilBundles;
      out.append(buildActionStrip({
        disabled: false,
        transfer: {
          label: `带入「包数算负差」（Φ${res.spec} ${res.lengthLabel} ${transferCount} 包）`,
          onClick: () => {
            $('#nd-nine').value = res.length === 'nine' ? String(transferCount) : '';
            $('#nd-twelve').value = res.length === 'twelve' ? String(transferCount) : '';
            setMode('negdiff');
            showToast(`已带入 Φ${res.spec} ${res.lengthLabel} ${transferCount} 包`);
          }
        }
      }));

      latestSnapshot = {
        modeTag: '钢重算包',
        title: `Φ${res.spec} ${res.lengthLabel} 钢重算包（${res.totalQty}支）`,
        resultText: `${res.roundBundles} 包 / ${res.actualFinishedTonText} 吨`,
        lines: [
          res.formulaBilletText,
          res.formulaBundleText,
          `成品理论重：${res.theoFinishedTonText} 吨`,
          res.formulaNegDiffText
        ],
        shareText: [
          `【钢重算包】Φ${res.spec} ${res.lengthLabel}（共 ${res.totalQty} 支）`,
          res.formulaBilletText,
          res.formulaBundleText,
          `成品理论重（${res.roundBundles}包）：${res.theoFinishedTonText} 吨`,
          `实际负差重（×${res.negFactorStr}）：${res.actualFinishedTonText} 吨`
        ].join('\n')
      };
    } catch (err) {
      renderErrorReadout('钢重算包', err.message);
    }
  }

  function computeAndRender() {
    updateOverrideSummaries();
    if (state.mode === 'bundles') computeBundlesMode();
    else if (state.mode === 'negdiff') computeNegDiffMode();
    else computeSteelMode();
  }

  // ---- Save & Clear Actions ----
  function saveCurrentSnapshot() {
    if (!latestSnapshot) return;
    const list = readLedger();
    const entry = {
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      time: formatNow(),
      ...latestSnapshot
    };
    list.unshift(entry);
    if (list.length > LEDGER_LIMIT) list.length = LEDGER_LIMIT;
    writeLedger(list);
    showToast('已保存到历史记录');
  }

  function clearActiveInputs() {
    if (state.mode === 'bundles') {
      $('#bw-seq').value = '';
      $('#bw-weight').value = '';
      state.bwBundleCustom = false;
      state.bwFactorCustom = false;
      syncSpecDefaults();
    } else if (state.mode === 'negdiff') {
      $('#nd-nine').value = '';
      $('#nd-twelve').value = '';
      $('#nd-custom-rows').replaceChildren();
      updateNdCustomCount();
      state.ndFactorCustom = false;
      state.ndNineKgCustom = false;
      state.ndTwelveKgCustom = false;
      syncSpecDefaults();
    } else {
      $('#st-rows').replaceChildren();
      addSteelRow(false);
      state.stBundleCustom = false;
      state.stBFactorCustom = false;
      state.stNFactorCustom = false;
      syncSpecDefaults();
    }
    computeAndRender();
    showToast('已清空当前输入');
  }

  // ---- Reference Drawer ----
  function renderRefTable() {
    const tbody = $('#ref-tbody');
    tbody.replaceChildren();
    for (const row of C.getSpecReferenceTable()) {
      const tr = el('tr', undefined, row.spec === state.spec ? 'hl' : '');
      tr.append(
        el('td', `Φ${row.spec}`),
        el('td', `${C.formatGrouped(row.nineKg)} kg`),
        el('td', `${C.formatGrouped(row.twelveKg)} kg`),
        el('td', row.bundleFactorStr),
        el('td', row.negFactorStr),
        el('td', row.diffLabel)
      );
      const tdAct = el('td');
      const btn = el('button', row.spec === state.spec ? '当前' : '选用', 'apply-row-btn');
      btn.type = 'button';
      btn.addEventListener('click', () => {
        setSpec(row.spec);
        closeDrawer('ref-drawer');
        showToast(`已切换到 Φ${row.spec}`);
      });
      tdAct.append(btn);
      tr.append(tdAct);
      tbody.append(tr);
    }
  }

  // ---- Ledger Drawer ----
  function renderLedgerDrawer() {
    const items = readLedger();
    const list = $('#ledger-list');
    const clearBtn = $('#clear-ledger-btn');
    clearBtn.hidden = items.length === 0;
    list.replaceChildren();

    if (items.length === 0) {
      list.append(el('p', '暂无保存的计算记录。完成计算后点击「保存记录」即可留档。', 'panel-sub'));
      return;
    }

    for (const item of items) {
      const card = el('div', undefined, 'ledger-item');
      const head = el('div', undefined, 'ledger-item-head');
      const left = el('div');
      const title = el('div', undefined, 'ledger-title');
      title.append(el('span', item.modeTag, 'ledger-tag'), document.createTextNode(item.title));
      left.append(title, el('span', item.time, 'ledger-time'));
      head.append(left, el('span', item.resultText, 'ledger-res'));

      const body = el('div', undefined, 'ledger-body');
      const ul = el('ul');
      for (const line of item.lines || []) {
        ul.append(el('li', line));
      }
      const acts = el('div', undefined, 'ledger-actions');
      const cp = el('button', '复制明细', 'btn-outline');
      cp.type = 'button';
      cp.addEventListener('click', () => copyText(item.shareText));

      const del = el('button', '删除', 'btn-outline danger');
      del.type = 'button';
      del.addEventListener('click', () => {
        const next = readLedger().filter(x => x.id !== item.id);
        writeLedger(next);
        renderLedgerDrawer();
      });
      acts.append(cp, del);
      body.append(ul, acts);

      card.append(head, body);
      list.append(card);
    }
  }

  function openDrawer(id) {
    if (id === 'ref-drawer') renderRefTable();
    if (id === 'ledger-drawer') renderLedgerDrawer();
    $(`#${id}`).hidden = false;
  }

  function closeDrawer(id) {
    $(`#${id}`).hidden = true;
  }

  // ---- Wire Events ----
  function bindEvents() {
    for (const tab of $$('.mode-tab')) {
      tab.addEventListener('click', () => setMode(tab.dataset.mode));
    }

    $('#mls-jump').addEventListener('click', () => {
      $('#live-readout').scrollIntoView({ behavior: 'smooth', block: 'start' });
    });

    // Mode 1 controls
    for (const b of $$('[data-wunit]')) {
      b.addEventListener('click', () => setWeightUnit(b.dataset.wunit));
    }
    for (const b of $$('[data-bwlen]')) {
      b.addEventListener('click', () => setBwLength(b.dataset.bwlen));
    }
    $('#bw-seq').addEventListener('input', computeAndRender);
    $('#bw-seq-inc').addEventListener('click', () => {
      $('#bw-seq').value = incrementSeqValue($('#bw-seq').value);
      computeAndRender();
    });
    $('#bw-weight').addEventListener('input', computeAndRender);
    $('#bw-add-seq-btn').addEventListener('click', addCurrentToSeqLog);

    $('#bw-bundle-kg').addEventListener('input', () => {
      const std = String(C.WEIGHTS_KG[state.spec][state.bwLen]);
      state.bwBundleCustom = $('#bw-bundle-kg').value.trim() !== std;
      $('#bw-bundle-reset').hidden = !state.bwBundleCustom;
      computeAndRender();
    });
    $('#bw-bundle-reset').addEventListener('click', () => {
      state.bwBundleCustom = false;
      syncSpecDefaults();
      computeAndRender();
    });

    $('#bw-factor').addEventListener('input', () => {
      const std = C.BUNDLE_FACTOR_STR[state.spec];
      state.bwFactorCustom = $('#bw-factor').value.trim() !== std;
      $('#bw-factor-reset').hidden = !state.bwFactorCustom;
      computeAndRender();
    });
    $('#bw-factor-reset').addEventListener('click', () => {
      state.bwFactorCustom = false;
      syncSpecDefaults();
      computeAndRender();
    });

    // Mode 2 controls
    $('#nd-nine').addEventListener('input', computeAndRender);
    $('#nd-twelve').addEventListener('input', computeAndRender);

    for (const btn of $$('.step-btn')) {
      btn.addEventListener('click', () => {
        const inp = $(`#${btn.dataset.step}`);
        const delta = Number(btn.dataset.delta);
        const cur = Number(inp.value.trim() || '0');
        const safeCur = Number.isFinite(cur) ? cur : 0;
        const next = Math.max(0, Math.round((safeCur + delta) * 100) / 100);
        inp.value = next === 0 ? '' : String(next);
        computeAndRender();
      });
    }

    for (const btn of $$('[data-nd-quick]')) {
      btn.addEventListener('click', () => {
        const [len, val] = btn.dataset.ndQuick.split(':');
        $(len === 'nine' ? '#nd-nine' : '#nd-twelve').value = val;
        computeAndRender();
      });
    }

    $('#nd-factor').addEventListener('input', () => {
      const std = C.NEG_DIFF_FACTOR_STR[state.spec];
      state.ndFactorCustom = $('#nd-factor').value.trim() !== std;
      $('#nd-factor-reset').hidden = !state.ndFactorCustom;
      computeAndRender();
    });
    $('#nd-factor-reset').addEventListener('click', () => {
      state.ndFactorCustom = false;
      syncSpecDefaults();
      computeAndRender();
    });

    $('#nd-nine-kg').addEventListener('input', () => {
      const std = String(C.WEIGHTS_KG[state.spec].nine);
      state.ndNineKgCustom = $('#nd-nine-kg').value.trim() !== std;
      $('#nd-nine-kg-reset').hidden = !state.ndNineKgCustom;
      computeAndRender();
    });
    $('#nd-nine-kg-reset').addEventListener('click', () => {
      state.ndNineKgCustom = false;
      syncSpecDefaults();
      computeAndRender();
    });

    $('#nd-twelve-kg').addEventListener('input', () => {
      const std = String(C.WEIGHTS_KG[state.spec].twelve);
      state.ndTwelveKgCustom = $('#nd-twelve-kg').value.trim() !== std;
      $('#nd-twelve-kg-reset').hidden = !state.ndTwelveKgCustom;
      computeAndRender();
    });
    $('#nd-twelve-kg-reset').addEventListener('click', () => {
      state.ndTwelveKgCustom = false;
      syncSpecDefaults();
      computeAndRender();
    });

    $('#add-nd-custom').addEventListener('click', () => addNdCustomRow(true));

    // Mode 3 (钢重算包) controls
    for (const b of $$('[data-stunit]')) {
      b.addEventListener('click', () => setSteelUnit(b.dataset.stunit));
    }
    for (const b of $$('[data-stlen]')) {
      b.addEventListener('click', () => setSteelLen(b.dataset.stlen));
    }
    $('#add-st-row').addEventListener('click', () => addSteelRow(true));

    $('#st-bundle-kg').addEventListener('input', () => {
      const std = String(C.WEIGHTS_KG[state.spec][state.stLen]);
      state.stBundleCustom = $('#st-bundle-kg').value.trim() !== std;
      $('#st-bundle-reset').hidden = !state.stBundleCustom;
      computeAndRender();
    });
    $('#st-bundle-reset').addEventListener('click', () => {
      state.stBundleCustom = false;
      syncSpecDefaults();
      computeAndRender();
    });

    $('#st-bfactor').addEventListener('input', () => {
      const std = C.BUNDLE_FACTOR_STR[state.spec];
      state.stBFactorCustom = $('#st-bfactor').value.trim() !== std;
      $('#st-bfactor-reset').hidden = !state.stBFactorCustom;
      computeAndRender();
    });
    $('#st-bfactor-reset').addEventListener('click', () => {
      state.stBFactorCustom = false;
      syncSpecDefaults();
      computeAndRender();
    });

    $('#st-nfactor').addEventListener('input', () => {
      const std = C.NEG_DIFF_FACTOR_STR[state.spec];
      state.stNFactorCustom = $('#st-nfactor').value.trim() !== std;
      $('#st-nfactor-reset').hidden = !state.stNFactorCustom;
      computeAndRender();
    });
    $('#st-nfactor-reset').addEventListener('click', () => {
      state.stNFactorCustom = false;
      syncSpecDefaults();
      computeAndRender();
    });

    // Drawers
    $('#open-ref-btn').addEventListener('click', () => openDrawer('ref-drawer'));
    $('#open-ledger-btn').addEventListener('click', () => openDrawer('ledger-drawer'));

    for (const btn of $$('[data-close-drawer]')) {
      btn.addEventListener('click', () => closeDrawer(btn.dataset.closeDrawer));
    }
    for (const backdrop of $$('.drawer-backdrop')) {
      backdrop.addEventListener('click', e => {
        if (e.target === backdrop) backdrop.hidden = true;
      });
    }
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape') {
        closeDrawer('ref-drawer');
        closeDrawer('ledger-drawer');
      }
    });

    $('#clear-ledger-btn').addEventListener('click', () => {
      writeLedger([]);
      renderLedgerDrawer();
      showToast('已清空全部历史记录');
    });
  }

  // ---- Init ----
  function init() {
    buildSpecDeck();
    renderSpecStats();
    renderWeightQuickChips();
    renderSteelQuickChips();
    addSteelRow(false);
    syncSpecDefaults();
    updateLedgerBadge();
    renderSeqSummary();
    bindEvents();
    computeAndRender();

    if ('serviceWorker' in navigator && /^https?:$/.test(window.location.protocol)) {
      navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).catch(() => {});
      if (navigator.storage && navigator.storage.persist) {
        navigator.storage.persist().catch(() => {});
      }
    }
  }

  init();
})();
