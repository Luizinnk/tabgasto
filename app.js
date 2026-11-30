/* TabGasto — controle de gastos em formato de planilha.
   Roda inteiro no navegador; os dados ficam salvos no localStorage. */
(() => {
  'use strict';

  // ===================== Constantes =====================
  const STORAGE_KEY = 'tabgasto:v1';
  const MONTHS = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
  const MONTHS_SHORT = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
  // Colunas da planilha (a ordem precisa bater com a ordem dos campos em rowHTML)
  const COLS = [
    { key: 'date', letter: 'A' },
    { key: 'desc', letter: 'B' },
    { key: 'category', letter: 'C' },
    { key: 'payment', letter: 'D' },
    { key: 'type', letter: 'E' },
    { key: 'amount', letter: 'F' },
    { key: 'paid', letter: 'G' },
    { key: 'fixed', letter: 'H' },
  ];
  const DEFAULT_CATEGORIES = ['Moradia', 'Contas da casa', 'Mercado', 'Alimentação', 'Transporte', 'Saúde', 'Educação', 'Lazer', 'Compras', 'Assinaturas', 'Salário', 'Outras receitas', 'Outros'];
  const DEFAULT_PAYMENTS = ['Pix', 'Débito', 'Crédito', 'Dinheiro', 'Boleto', 'Transferência'];
  const DEL_BTN = '<button type="button" class="del" data-action="delete" title="Excluir linha" aria-label="Excluir linha">×</button>';

  // ===================== Utilidades =====================
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const norm = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
  const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-5);
  const round2 = (v) => Math.round((v + Number.EPSILON) * 100) / 100;
  const sum = (arr) => arr.reduce((a, b) => a + b, 0);
  const plural = (n, one, many) => (n === 1 ? one : many);

  const fmtBRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
  const fmtNum = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const fmtPlain = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: false });
  const fmtInt = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });
  const fmtCompact = new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 1 });
  const brl = (v) => fmtBRL.format(round2(v) || 0);
  const num = (v) => fmtNum.format(round2(v) || 0);
  const editNum = (v) => (v ? fmtPlain.format(v).replace(/,00$/, '') : '');

  // ----- datas (sempre guardadas como AAAA-MM-DD) -----
  const pad = (n) => String(n).padStart(2, '0');
  const ymd = (y, m, d) => `${y}-${pad(m + 1)}-${pad(d)}`;
  const splitDate = (s) => { const [y, m, d] = s.split('-').map(Number); return { y, m: m - 1, d }; };
  const monthKey = (y, m) => `${y}-${pad(m + 1)}`;
  const inMonth = (e, y, m) => e.date.slice(0, 7) === monthKey(y, m);
  const daysIn = (y, m) => new Date(y, m + 1, 0).getDate();
  const fmtDate = (s) => { const { y, m, d } = splitDate(s); return `${pad(d)}/${pad(m + 1)}/${y}`; };
  const todayStr = () => { const t = new Date(); return ymd(t.getFullYear(), t.getMonth(), t.getDate()); };
  function validYmd(y, m, d) {
    const dt = new Date(y, m, d);
    return y >= 1900 && y <= 2200 && dt.getFullYear() === y && dt.getMonth() === m && dt.getDate() === d;
  }
  /** Aceita AAAA-MM-DD, DD/MM/AAAA, DD/MM/AA e DD/MM (ano da aba aberta). */
  function parseDate(str) {
    const s = String(str ?? '').trim();
    let mt = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (mt) { const y = +mt[1], m = +mt[2] - 1, d = +mt[3]; return validYmd(y, m, d) ? ymd(y, m, d) : null; }
    mt = s.match(/^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?$/);
    if (mt) {
      let y = mt[3] ? +mt[3] : state.ui.year;
      if (y < 100) y += 2000;
      const m = +mt[2] - 1, d = +mt[1];
      return validYmd(y, m, d) ? ymd(y, m, d) : null;
    }
    return null;
  }

  // ----- números no formato brasileiro -----
  /** "1.234,56" → 1234.56 · "12,5" → 12.5 · "R$ 30" → 30 · "1,234.56" → 1234.56 */
  function parseNumber(str) {
    let s = String(str ?? '').replace(/R\$|\s| /gi, '');
    if (!s) return NaN;
    let neg = false;
    if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
    const lc = s.lastIndexOf(','), ld = s.lastIndexOf('.');
    if (lc > -1 && ld > -1) {
      s = lc > ld ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
    } else if (lc > -1) {
      s = s.split(',').length > 2 ? s.replace(/,/g, '') : s.replace(',', '.');
    } else if (ld > -1) {
      if (s.split('.').length > 2 || /^[-+]?\d{1,3}\.\d{3}$/.test(s)) s = s.replace(/\./g, '');
    }
    if (!/^[-+]?(\d+\.?\d*|\.\d+)$/.test(s)) return NaN;
    const v = parseFloat(s);
    return neg ? -v : v;
  }

  /** Calculadora segura para a coluna Valor: + − * / ( ) e %. Ex.: "=45,90+12" */
  function evalExpr(src) {
    const s = String(src).replace(/^=/, '').replace(/\s+/g, '').replace(/[x×]/gi, '*').replace(/÷/g, '/');
    let i = 0;
    const expr = () => {
      let v = term();
      while (s[i] === '+' || s[i] === '-') { const op = s[i++]; const r = term(); v = op === '+' ? v + r : v - r; }
      return v;
    };
    const term = () => {
      let v = factor();
      while (s[i] === '*' || s[i] === '/') { const op = s[i++]; const r = factor(); v = op === '*' ? v * r : v / r; }
      return v;
    };
    const factor = () => {
      if (s[i] === '-') { i++; return -factor(); }
      if (s[i] === '+') { i++; return factor(); }
      if (s[i] === '(') { i++; const v = expr(); if (s[i++] !== ')') throw new Error('parêntese'); return v; }
      const m = s.slice(i).match(/^[\d.,]+%?/);
      if (!m) throw new Error('número');
      i += m[0].length;
      let t = m[0], pct = false;
      if (t.endsWith('%')) { pct = true; t = t.slice(0, -1); }
      const v = parseNumber(t);
      if (Number.isNaN(v)) throw new Error('número');
      return pct ? v / 100 : v;
    };
    const v = expr();
    if (i !== s.length || !Number.isFinite(v)) throw new Error('expressão');
    return v;
  }

  /** Lê o que foi digitado na coluna Valor: número simples ou conta. */
  function parseAmount(raw) {
    const t = String(raw ?? '').trim();
    if (!t) return { amount: 0, formula: '' };
    const body = t.replace(/^=/, '').replace(/^[-+]/, '');
    const isFormula = t.startsWith('=') || /[+\-*/x×÷()%]/i.test(body.replace(/^R\$/i, ''));
    if (isFormula) {
      try { return { amount: round2(evalExpr(t)), formula: t.startsWith('=') ? t : `=${t}` }; }
      catch { return { error: true }; }
    }
    const v = parseNumber(t);
    return Number.isNaN(v) ? { error: true } : { amount: round2(v), formula: '' };
  }
  const parseBool = (s) => /^(sim|s|x|✓|✔|true|verdadeiro|1|pago|recebido|yes|y|ok)$/i.test(String(s ?? '').trim());
  const parseType = (s) => (/^(entr|receit|credito$|\+)/.test(norm(s)) ? 'entrada' : 'saida');

  // ===================== Estado e persistência =====================
  function defaultState() {
    const now = new Date();
    return {
      version: 1,
      categories: DEFAULT_CATEGORIES.map((name) => ({ id: uid(), name, budget: 0 })),
      entries: [],
      settings: defaultSettings(),
      ui: { year: now.getFullYear(), month: now.getMonth(), view: 'month' },
    };
  }
  function defaultSettings() {
    return { notify: false, dueDays: 3, alertBudget: true, alertBackup: true, lastBackupAt: '' };
  }

  function normalize(raw) {
    const base = defaultState();
    if (!raw || typeof raw !== 'object') return base;
    const categories = Array.isArray(raw.categories)
      ? raw.categories.filter((c) => c && c.id != null).map((c) => ({
          id: String(c.id),
          name: String(c.name ?? '').trim() || 'Sem nome',
          budget: Math.max(0, round2(Number(c.budget) || 0)),
        }))
      : base.categories;
    const entries = [];
    if (Array.isArray(raw.entries)) {
      for (const e of raw.entries) {
        if (!e || e.id == null || typeof e.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(e.date)) continue;
        entries.push({
          id: String(e.id),
          date: e.date,
          desc: String(e.desc ?? ''),
          category: String(e.category ?? ''),
          payment: String(e.payment ?? ''),
          type: e.type === 'entrada' ? 'entrada' : 'saida',
          amount: round2(Number(e.amount) || 0),
          formula: typeof e.formula === 'string' ? e.formula : '',
          paid: !!e.paid,
          fixed: !!e.fixed,
          group: typeof e.group === 'string' ? e.group : '',
        });
      }
    }
    const rs = raw.settings && typeof raw.settings === 'object' ? raw.settings : {};
    const settings = {
      ...defaultSettings(),
      notify: !!rs.notify,
      dueDays: [0, 1, 2, 3, 5, 7].includes(rs.dueDays) ? rs.dueDays : 3,
      alertBudget: rs.alertBudget !== false,
      alertBackup: rs.alertBackup !== false,
      lastBackupAt: typeof rs.lastBackupAt === 'string' ? rs.lastBackupAt : '',
    };
    return { version: 1, categories, entries, settings, ui: base.ui };
  }

  function loadState() {
    let raw = null;
    try {
      raw = localStorage.getItem(STORAGE_KEY);
      return raw ? normalize(JSON.parse(raw)) : defaultState();
    } catch (err) {
      // Guarda uma cópia do que estava salvo antes de começar do zero, para não perder nada.
      try { if (raw) localStorage.setItem(`${STORAGE_KEY}:corrompido-${Date.now()}`, raw); } catch { /* sem espaço */ }
      console.warn('TabGasto: não foi possível ler os dados salvos.', err);
      return defaultState();
    }
  }

  let state = loadState();

  let saveTimer = 0;
  function save() { clearTimeout(saveTimer); saveTimer = setTimeout(saveNow, 200); }
  function saveNow() {
    clearTimeout(saveTimer);
    try {
      const { ui, ...data } = state;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch {
      toast('Não foi possível salvar no navegador. Faça um backup em Arquivo → Salvar backup.');
    }
  }
  window.addEventListener('pagehide', saveNow);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') saveNow(); });
  // Mantém duas abas do navegador em sincronia.
  window.addEventListener('storage', (ev) => {
    if (ev.key !== STORAGE_KEY || !ev.newValue) return;
    try { const ui = state.ui; state = normalize(JSON.parse(ev.newValue)); state.ui = ui; renderAll(); } catch { /* ignora */ }
  });

  // ----- consultas -----
  const getEntry = (id) => state.entries.find((e) => e.id === id);
  const getCat = (id) => state.categories.find((c) => c.id === id);
  const catName = (id) => getCat(id)?.name ?? 'Sem categoria';
  function findOrCreateCategory(name) {
    const k = norm(name);
    let c = state.categories.find((x) => norm(x.name) === k);
    if (!c) { c = { id: uid(), name: String(name).trim(), budget: 0 }; state.categories.push(c); }
    return c;
  }
  const monthEntries = (y = state.ui.year, m = state.ui.month) => state.entries.filter((e) => inMonth(e, y, m));
  const prevMonth = (y = state.ui.year, m = state.ui.month) => (m === 0 ? { y: y - 1, m: 11 } : { y, m: m - 1 });
  function totals(list) {
    let ent = 0, sai = 0, pend = 0, nEnt = 0, nSai = 0, nPend = 0;
    for (const e of list) {
      if (e.type === 'entrada') { ent += e.amount; nEnt++; }
      else { sai += e.amount; nSai++; if (!e.paid) { pend += e.amount; nPend++; } }
    }
    return { ent: round2(ent), sai: round2(sai), saldo: round2(ent - sai), pend: round2(pend), nEnt, nSai, nPend, n: list.length };
  }
  function budgetStatus(spent, budget) {
    if (!budget) return null;
    const pct = spent / budget;
    return { pct, level: pct > 1 ? 'over' : pct >= 0.8 ? 'warn' : 'ok' };
  }

  // ===================== Elementos =====================
  const dom = {
    rows: $('#rows'),
    gridHead: $('#grid thead'),
    letters: $$('#grid .letters th'),
    tiles: $('#tiles'),
    periodTitle: $('#periodTitle'),
    nameBox: $('#nameBox'),
    formula: $('#formula'),
    search: $('#search'),
    btnFixos: $('#btnFixos'),
    btnFixosLabel: $('#btnFixosLabel'),
    fileMenu: $('#fileMenu'),
    yearLabel: $('#yearLabel'),
    tabs: $('#tabs'),
    status: $('#status'),
    emptyHint: $('#emptyHint'),
    catBreakdown: $('#catBreakdown'),
    payBreakdown: $('#payBreakdown'),
    views: { month: $('#view-month'), summary: $('#view-summary'), categories: $('#view-categories') },
    chart: $('#chart'),
    matrix: $('#matrix'),
    summaryChartTitle: $('#summaryChartTitle'),
    summaryCatTitle: $('#summaryCatTitle'),
    catRows: $('#catRows'),
    catFoot: $('#catFoot'),
    catMonthHead: $('#catMonthHead'),
    payList: $('#payList'),
    descList: $('#descList'),
    fileInput: $('#fileInput'),
    toast: $('#toast'),
    qa: $('#qa'),
    qaForm: $('#qaForm'),
    qaAmount: $('#qaAmount'),
    qaAmountBox: $('#qaAmountBox'),
    qaErr: $('#qaErr'),
    qaShortcutsWrap: $('#qaShortcutsWrap'),
    qaShortcuts: $('#qaShortcuts'),
    qaCats: $('#qaCats'),
    qaPays: $('#qaPays'),
    qaDates: $('#qaDates'),
    qaDate: $('#qaDate'),
    qaDesc: $('#qaDesc'),
    qaPaid: $('#qaPaid'),
    qaPaidLabel: $('#qaPaidLabel'),
    qaFixed: $('#qaFixed'),
    qaOk: $('#qaOk'),
    qaSave: $('#qaSave'),
    qaInst: $('#qaInst'),
    qaInstWrap: $('#qaInstWrap'),
    qaInstHint: $('#qaInstHint'),
    quickFilter: $('#quickFilter'),
    btnAlerts: $('#btnAlerts'),
    alertsBadge: $('#alertsBadge'),
    alertsDlg: $('#alertsDlg'),
    alertsList: $('#alertsList'),
    notifStatus: $('#notifStatus'),
    setDueDays: $('#setDueDays'),
    setBudget: $('#setBudget'),
    setBackup: $('#setBackup'),
  };

  // ===================== Renderização geral =====================
  function renderAll() {
    const v = state.ui.view;
    dom.yearLabel.textContent = state.ui.year;
    for (const [k, node] of Object.entries(dom.views)) node.hidden = k !== v;
    dom.search.closest('.search').hidden = v !== 'month';
    dom.quickFilter.hidden = v !== 'month';
    dom.btnFixos.hidden = v !== 'month';
    dom.btnFixosLabel.textContent = `Repetir fixos de ${MONTHS_SHORT[prevMonth().m]}`;
    renderTabs();
    if (v === 'month') renderMonth();
    else {
      if (v === 'summary') renderSummary(); else renderCategories();
      updateSummary();
    }
  }

  /** Atualiza tudo que depende dos números, sem redesenhar a planilha (mantém o foco). */
  function updateSummary() {
    updateKpis();
    updateStatus();
    updateTabCounts();
    if (state.ui.view === 'month') { renderSide(); updateEmptyHint(); }
    scheduleAlerts();
  }

  function renderTabs() {
    const { year: y, month: m, view } = state.ui;
    const t = new Date();
    let h = '';
    MONTHS_SHORT.forEach((n, i) => {
      const on = view === 'month' && m === i;
      const isNow = t.getFullYear() === y && t.getMonth() === i;
      h += `<button type="button" role="tab" class="tab" data-tab="month" data-m="${i}" aria-selected="${on}" title="${MONTHS[i]} de ${y}${isNow ? ' (mês atual)' : ''}">${n}${isNow ? '<i class="today"></i>' : ''}</button>`;
    });
    h += '<span class="tab-sep" aria-hidden="true"></span>';
    h += `<button type="button" role="tab" class="tab" data-tab="summary" aria-selected="${view === 'summary'}">Resumo ${y}</button>`;
    h += `<button type="button" role="tab" class="tab" data-tab="categories" aria-selected="${view === 'categories'}">Categorias</button>`;
    dom.tabs.innerHTML = h;
    updateTabCounts();
    dom.tabs.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  function updateTabCounts() {
    const prefix = `${state.ui.year}-`;
    const has = Array(12).fill(false);
    for (const e of state.entries) if (e.date.startsWith(prefix)) has[+e.date.slice(5, 7) - 1] = true;
    $$('.tab[data-tab="month"]', dom.tabs).forEach((b) => b.classList.toggle('empty', !has[+b.dataset.m]));
  }

  const tile = (label, value, sub = '', valCls = '', extra = '') => {
    const inner = `<div class="lbl">${label}</div><div class="val ${valCls}">${value}</div><div class="sub">${sub}</div>`;
    return extra.startsWith('cmd:')
      ? `<button type="button" class="tile tile-btn" data-cmd="${extra.slice(4)}">${inner}</button>`
      : `<div class="tile ${extra}">${inner}</div>`;
  };
  const signCls = (v) => (v < 0 ? 'neg' : v > 0 ? 'pos' : '');

  function updateKpis() {
    const { year: y, month: m, view } = state.ui;
    if (view === 'summary') {
      const { months } = yearData(y);
      const ent = round2(sum(months.map((x) => x.ent)));
      const sai = round2(sum(months.map((x) => x.sai)));
      const saldo = round2(ent - sai);
      const active = months.filter((x) => x.n).length;
      dom.periodTitle.textContent = `Ano de ${y}`;
      dom.tiles.innerHTML =
        tile('Entradas no ano', brl(ent)) +
        tile('Saídas no ano', brl(sai)) +
        tile('Saldo do ano', brl(saldo), saldo < 0 ? 'gastou mais do que entrou' : 'entradas − saídas', signCls(saldo)) +
        tile('Média de saídas por mês', brl(active ? sai / active : 0),
          active ? `em ${active} ${plural(active, 'mês', 'meses')} com lançamentos` : 'sem lançamentos');
      return;
    }
    dom.periodTitle.textContent = `${MONTHS[m]} de ${y}`;
    const t = totals(monthEntries());
    const p = prevMonth();
    const prev = totals(monthEntries(p.y, p.m));
    let saiSub = `${t.nSai} ${plural(t.nSai, 'lançamento', 'lançamentos')}`;
    if (prev.sai > 0 && t.nSai) {
      const d = (t.sai - prev.sai) / prev.sai;
      const pm = MONTHS[p.m].toLowerCase();
      saiSub = Math.abs(d) < 0.005
        ? `igual a ${pm}`
        : `<span class="${d > 0 ? 'neg' : 'pos'}">${d > 0 ? '▲' : '▼'} ${fmtInt.format(Math.abs(d) * 100)}%</span> vs ${pm}`;
    }
    dom.tiles.innerHTML =
      tile('Entradas', brl(t.ent), `${t.nEnt} ${plural(t.nEnt, 'lançamento', 'lançamentos')}`) +
      tile('Saídas', brl(t.sai), saiSub) +
      tile('Saldo do mês', brl(t.saldo), 'entradas − saídas', signCls(t.saldo)) +
      tile('A pagar', brl(t.pend), t.nPend ? `${t.nPend} ${plural(t.nPend, 'conta pendente', 'contas pendentes')} · ver` : 'nada pendente ✓',
        '', t.nPend ? 'cmd:filtro-pend' : '');
    const f = monthForecast();
    if (f) {
      dom.tiles.innerHTML += f.hasIncome
        ? tile('Pode gastar por dia', brl(f.perDay),
          `previsão: <span class="${signCls(f.projectedSaldo)}">${brl(f.projectedSaldo)}</span> no fim do mês`, '', 'tile-hl')
        : tile('Pode gastar por dia', '—', 'lance as receitas do mês', '', 'tile-hl');
    }
  }

  /** Ritmo do mês atual: quanto dá para gastar por dia e como o mês deve fechar. */
  function monthForecast(force = false) {
    const t = new Date();
    const y = t.getFullYear(), m = t.getMonth();
    if (!force && (state.ui.year !== y || state.ui.month !== m)) return null;
    const list = monthEntries(y, m);
    const D = daysIn(y, m), d = t.getDate();
    const tot = totals(list);
    const today = todayStr();
    // gastos "do dia a dia" (sem fixos e parcelas) mostram o ritmo
    const variavel = sum(list.filter((e) => e.type === 'saida' && !e.fixed && !e.group && e.date <= today).map((e) => e.amount));
    const pace = variavel / d;
    const projectedSaldo = round2(tot.ent - (tot.sai + pace * (D - d)));
    const perDay = Math.max(0, round2((tot.ent - tot.sai) / (D - d + 1)));
    return { perDay, projectedSaldo, pace, daysLeft: D - d + 1, hasIncome: tot.ent > 0 };
  }

  function updateStatus() {
    const v = state.ui.view;
    if (v === 'month') {
      const all = monthEntries();
      const vis = dom.search.value.trim() || dom.quickFilter.value ? visibleEntries() : all;
      const t = totals(vis);
      const count = vis.length === all.length
        ? `${all.length} ${plural(all.length, 'linha', 'linhas')}`
        : `Filtro: ${vis.length} de ${all.length}`;
      dom.status.innerHTML = `<span>${count}</span><span>Entradas <b>${brl(t.ent)}</b></span><span>Saídas <b>${brl(t.sai)}</b></span><span>Saldo <b class="${t.saldo < 0 ? 'neg' : ''}">${brl(t.saldo)}</b></span>`;
    } else if (v === 'summary') {
      const n = state.entries.filter((e) => e.date.startsWith(`${state.ui.year}-`)).length;
      dom.status.innerHTML = `<span>${n} ${plural(n, 'lançamento', 'lançamentos')} em ${state.ui.year}</span>`;
    } else {
      const b = sum(state.categories.map((c) => c.budget));
      dom.status.innerHTML = `<span>${state.categories.length} categorias</span><span>Orçamento mensal total <b>${brl(b)}</b></span>`;
    }
  }

  // ===================== Aba do mês (planilha) =====================
  let activeCell = null;
  let sortState = { key: null, dir: 1 };

  function categoryOptions(selected) {
    let h = '<option value="">—</option>';
    for (const c of state.categories) h += `<option value="${esc(c.id)}"${c.id === selected ? ' selected' : ''}>${esc(c.name)}</option>`;
    return `${h}<option value="__new__">+ Nova categoria…</option>`;
  }

  function defaultDate() {
    const { year: y, month: m } = state.ui;
    const now = new Date();
    if (now.getFullYear() === y && now.getMonth() === m) return todayStr();
    const list = monthEntries();
    return list.length ? list[list.length - 1].date : ymd(y, m, 1);
  }

  function rowHTML(e, idx) {
    const ghost = !e;
    const d = e || { id: '', date: defaultDate(), desc: '', category: '', payment: '', type: 'saida', amount: 0, formula: '', paid: false, fixed: false };
    const cls = ghost ? 'ghost' : `${d.type}${d.paid ? ' paid' : ''}`;
    const attrs = ghost ? 'data-ghost="1"' : `data-id="${esc(d.id)}"`;
    const fx = d.formula ? ` title="Fórmula: ${esc(d.formula)}"` : '';
    return `<tr class="${cls}" ${attrs}>` +
      `<th class="rn" scope="row">${ghost ? '+' : idx + 1}</th>` +
      `<td><input type="date" data-f="date" value="${d.date}" aria-label="Data"></td>` +
      `<td><input type="text" data-f="desc" value="${esc(d.desc)}" list="descList" autocomplete="off" aria-label="Descrição"${ghost ? ' placeholder="Novo lançamento…"' : ''}></td>` +
      `<td><select data-f="category" aria-label="Categoria">${categoryOptions(d.category)}</select></td>` +
      `<td><input type="text" data-f="payment" value="${esc(d.payment)}" list="payList" autocomplete="off" aria-label="Forma de pagamento"></td>` +
      `<td><select data-f="type" aria-label="Tipo"><option value="saida"${d.type === 'saida' ? ' selected' : ''}>Saída</option><option value="entrada"${d.type === 'entrada' ? ' selected' : ''}>Entrada</option></select></td>` +
      `<td class="${d.formula ? 'fx-cell' : ''}"><input type="text" data-f="amount" class="num ${d.type}" value="${ghost ? '' : num(d.amount)}" inputmode="decimal" autocomplete="off" aria-label="Valor em reais"${fx}></td>` +
      `<td class="chk"><input type="checkbox" data-f="paid"${d.paid ? ' checked' : ''} aria-label="Pago ou recebido"></td>` +
      `<td class="chk"><input type="checkbox" data-f="fixed"${d.fixed ? ' checked' : ''} aria-label="Fixo (repete todo mês)"></td>` +
      `<td class="act">${ghost ? '' : DEL_BTN}</td></tr>`;
  }

  const FILTERS = {
    pend: (e) => !e.paid,
    late: (e) => !e.paid && e.date < todayStr(),
    saida: (e) => e.type === 'saida',
    entrada: (e) => e.type === 'entrada',
    fixed: (e) => e.fixed,
    parc: (e) => !!e.group,
  };
  function visibleEntries() {
    let list = monthEntries();
    const f = FILTERS[dom.quickFilter.value];
    if (f) list = list.filter(f);
    const q = norm(dom.search.value);
    if (!q) return list;
    return list.filter((e) => norm(`${e.desc} ${catName(e.category)} ${e.payment} ${e.type === 'entrada' ? 'entrada' : 'saida'} ${num(e.amount)} ${fmtDate(e.date)}`).includes(q));
  }

  function renderMonth() {
    const list = visibleEntries();
    dom.rows.innerHTML = list.map((e, i) => rowHTML(e, i)).join('') + rowHTML(null);
    activeCell = null;
    dom.nameBox.textContent = '—';
    dom.formula.value = '';
    dom.formula.readOnly = true;
    dom.formula.placeholder = 'Selecione uma célula';
    dom.letters.forEach((th) => th.classList.remove('cur'));
    updateDatalists();
    updateSortIndicators();
    updateSummary();
  }

  function updateEmptyHint() {
    const q = dom.search.value.trim();
    const { year: y, month: m } = state.ui;
    if (!monthEntries().length && !q && !dom.quickFilter.value) {
      const p = prevMonth();
      const hasFixed = monthEntries(p.y, p.m).some((e) => e.fixed);
      dom.emptyHint.innerHTML =
        `<strong>${MONTHS[m]} de ${y} ainda não tem lançamentos.</strong> ` +
        'Use os botões <button type="button" class="link" data-cmd="add-saida">Novo gasto</button> e ' +
        '<button type="button" class="link" data-cmd="add-entrada">Nova receita</button> para lançar com poucos cliques ' +
        '(ou as teclas <kbd>G</kbd> e <kbd>R</kbd>)' +
        (hasFixed ? `, <button type="button" class="link" data-cmd="fixos">repita os fixos de ${MONTHS[p.m].toLowerCase()}</button>` : '') +
        ` ou <button type="button" class="link" data-cmd="sample">carregue um exemplo</button>.<br>` +
        'Se preferir, digite direto na linha <b>+</b> da planilha. Na coluna <b>Valor</b> dá para usar contas, como <code>=45,90+12</code>, ' +
        'e também colar várias linhas copiadas do Excel ou Google Planilhas.';
      dom.emptyHint.hidden = false;
    } else if ((q || dom.quickFilter.value) && !dom.rows.querySelector('tr[data-id]')) {
      const fl = dom.quickFilter.selectedOptions[0]?.textContent.replace(/^Ver: /, '').toLowerCase();
      dom.emptyHint.textContent = q
        ? `Nenhum lançamento de ${MONTHS[m].toLowerCase()} corresponde a “${q}”${dom.quickFilter.value ? ` (filtro: ${fl})` : ''}.`
        : `Nenhum lançamento de ${MONTHS[m].toLowerCase()} no filtro “${fl}”.`;
      dom.emptyHint.hidden = false;
    } else {
      dom.emptyHint.hidden = true;
    }
  }

  function updateDatalists() {
    const pays = new Map(DEFAULT_PAYMENTS.map((p) => [norm(p), p]));
    const descs = new Map();
    for (const e of state.entries) {
      const p = e.payment.trim(); if (p && !pays.has(norm(p))) pays.set(norm(p), p);
      const d = e.desc.trim(); if (d) descs.set(norm(d), d);
    }
    dom.payList.innerHTML = [...pays.values()].map((p) => `<option value="${esc(p)}"></option>`).join('');
    dom.descList.innerHTML = [...descs.values()].slice(-300).map((d) => `<option value="${esc(d)}"></option>`).join('');
  }

  function refreshCategorySelects() {
    $$('select[data-f="category"]', dom.rows).forEach((s) => { const v = s.value; s.innerHTML = categoryOptions(v); });
  }

  function updateSortIndicators() {
    $$('[data-sort]', dom.gridHead).forEach((b) => {
      const on = b.dataset.sort === sortState.key;
      $('.arr', b).textContent = on ? (sortState.dir > 0 ? '▲' : '▼') : '';
      b.closest('th').setAttribute('aria-sort', on ? (sortState.dir > 0 ? 'ascending' : 'descending') : 'none');
    });
  }

  // ----- painel lateral -----
  function renderSide() {
    const out = monthEntries().filter((e) => e.type === 'saida');
    const total = sum(out.map((e) => e.amount));
    const byCat = new Map();
    for (const e of out) { const k = getCat(e.category) ? e.category : ''; byCat.set(k, (byCat.get(k) || 0) + e.amount); }
    const rows = [];
    for (const c of state.categories) {
      const spent = round2(byCat.get(c.id) || 0);
      if (spent || c.budget) rows.push({ name: c.name, spent, budget: c.budget });
    }
    if (byCat.get('')) rows.push({ name: 'Sem categoria', spent: round2(byCat.get('')), budget: 0 });
    rows.sort((a, b) => b.spent - a.spent || b.budget - a.budget);
    dom.catBreakdown.innerHTML = rows.length
      ? rows.map((r) => catRowHTML(r, total)).join('')
      : '<p class="muted small">Nenhum gasto neste mês ainda.</p>';

    const byPay = new Map();
    for (const e of out) { const k = e.payment.trim() || 'Não informado'; byPay.set(k, (byPay.get(k) || 0) + e.amount); }
    const pays = [...byPay.entries()].sort((a, b) => b[1] - a[1]);
    dom.payBreakdown.innerHTML = pays.length
      ? pays.map(([name, v]) => `<div class="pay-row"><span>${esc(name)}</span><span class="amt">${brl(v)}</span><span class="pct">${total ? fmtInt.format((v / total) * 100) : 0}%</span></div>`).join('')
      : '<p class="muted small">Sem saídas neste mês.</p>';
  }

  function catRowHTML(r, total) {
    const st = budgetStatus(r.spent, r.budget);
    let fill, cls, note;
    if (st) {
      fill = Math.min(1, st.pct);
      cls = st.level;
      const pct = `${fmtInt.format(st.pct * 100)}%`;
      if (st.level === 'over') note = `⚠ ${brl(r.spent - r.budget)} acima do orçamento de ${brl(r.budget)}`;
      else if (st.level === 'warn') note = `⚠ ${pct} de ${brl(r.budget)} · restam ${brl(r.budget - r.spent)}`;
      else note = `${pct} de ${brl(r.budget)} · restam ${brl(r.budget - r.spent)}`;
    } else {
      fill = total ? r.spent / total : 0;
      cls = 'share';
      note = `${fmtInt.format(fill * 100)}% dos gastos do mês`;
    }
    return `<div class="cat-row"><span class="name" title="${esc(r.name)}">${esc(r.name)}</span><span class="amt">${brl(r.spent)}</span>` +
      `<div class="meter ${cls}" aria-hidden="true"><i style="width:${(fill * 100).toFixed(1)}%"></i></div>` +
      `<span class="note ${cls}">${esc(note)}</span></div>`;
  }

  // ----- edição das células -----
  const cellsOf = (tr) => $$('[data-f]', tr);
  function cellPos(input) {
    const tr = input.closest('tr');
    return { tr, r: [...dom.rows.rows].indexOf(tr), c: cellsOf(tr).indexOf(input) };
  }
  function focusCell(r, c) {
    const rows = dom.rows.rows;
    if (r < 0 || r >= rows.length) return;
    const cells = cellsOf(rows[r]);
    const target = cells[Math.max(0, Math.min(c, cells.length - 1))];
    if (!target) return;
    target.focus();
    if (target.type === 'text') target.select();
  }
  const entryOfInput = (input) => { const id = input.closest('tr')?.dataset.id; return id ? getEntry(id) : null; };

  function cellDisplay(input) {
    if (input.tagName === 'SELECT') return input.selectedOptions[0]?.textContent ?? '';
    if (input.type === 'checkbox') return input.checked ? 'Sim' : 'Não';
    if (input.type === 'date') return input.value ? fmtDate(input.value) : '';
    return input.value;
  }

  function setActive(input) {
    const { tr, r, c } = cellPos(input);
    $$('tr.cur', dom.rows).forEach((x) => { if (x !== tr) x.classList.remove('cur'); });
    tr.classList.add('cur');
    activeCell = input;
    dom.letters.forEach((th, i) => th.classList.toggle('cur', i === c + 1));
    dom.nameBox.textContent = `${COLS[c].letter}${r + 1}`;
    syncFormula(input);
  }
  function syncFormula(input) {
    const editable = input.type === 'text';
    dom.formula.value = cellDisplay(input);
    dom.formula.readOnly = !editable;
    dom.formula.placeholder = editable ? '' : 'Edite este campo direto na célula';
  }

  /** Transforma a linha "+" em um lançamento de verdade e cria uma nova linha "+" embaixo. */
  function materialize(tr) {
    const field = (f) => $(`[data-f="${f}"]`, tr);
    const amt = parseAmount(field('amount').value);
    const cat = field('category').value;
    const e = {
      id: uid(),
      date: parseDate(field('date').value) || defaultDate(),
      desc: field('desc').value,
      category: cat === '__new__' ? '' : cat,
      payment: field('payment').value,
      type: field('type').value === 'entrada' ? 'entrada' : 'saida',
      amount: amt.error ? 0 : amt.amount,
      formula: amt.error ? '' : amt.formula,
      paid: field('paid').checked,
      fixed: field('fixed').checked,
    };
    state.entries.push(e);
    tr.removeAttribute('data-ghost');
    tr.classList.remove('ghost');
    tr.classList.add(e.type);
    tr.dataset.id = e.id;
    $('.rn', tr).textContent = dom.rows.querySelectorAll('tr[data-id]').length;
    field('desc').removeAttribute('placeholder');
    $('.act', tr).innerHTML = DEL_BTN;
    dom.rows.insertAdjacentHTML('beforeend', rowHTML(null));
    return e;
  }

  function setTypeClass(tr, type) {
    const ent = type === 'entrada';
    tr.classList.toggle('entrada', ent);
    tr.classList.toggle('saida', !ent);
    const a = $('[data-f="amount"]', tr);
    a.classList.toggle('entrada', ent);
    a.classList.toggle('saida', !ent);
  }

  function onCellEdit(input, kind) {
    const f = input.dataset.f;
    const isText = input.type === 'text';
    // Campos de texto reagem a cada tecla; selects, datas e caixas reagem à mudança.
    if (isText ? kind !== 'input' : kind !== 'change') return;
    const tr = input.closest('tr');

    if (f === 'category' && input.value === '__new__') {
      const before = tr.dataset.id ? getEntry(tr.dataset.id)?.category ?? '' : '';
      const name = (prompt('Nome da nova categoria:') || '').trim();
      if (!name) { input.value = before; return; }
      const c = findOrCreateCategory(name);
      refreshCategorySelects();
      input.value = c.id;
    }

    const e = tr.dataset.ghost ? materialize(tr) : getEntry(tr.dataset.id);
    if (!e) return;
    applyField(e, f, input, tr);
    save();
    updateSummary();
    if (input === activeCell && document.activeElement !== dom.formula) syncFormula(input);
  }

  function applyField(e, f, input, tr) {
    switch (f) {
      case 'date': {
        const v = parseDate(input.value);
        if (!v) return; // data incompleta enquanto digita: ignora
        e.date = v;
        const moved = !inMonth(e, state.ui.year, state.ui.month);
        tr.classList.toggle('moved', moved);
        if (moved) { const p = splitDate(v); toast(`Lançamento movido para ${MONTHS[p.m]} de ${p.y}.`); }
        break;
      }
      case 'desc': e.desc = input.value; break;
      case 'payment': e.payment = input.value; break;
      case 'category': e.category = input.value; break;
      case 'type': e.type = input.value === 'entrada' ? 'entrada' : 'saida'; setTypeClass(tr, e.type); break;
      case 'amount': {
        const r = parseAmount(input.value);
        input.classList.toggle('err', !!r.error);
        if (!r.error) {
          e.amount = r.amount;
          e.formula = r.formula;
          input.closest('td').classList.toggle('fx-cell', !!r.formula);
          input.title = r.formula ? `Fórmula: ${r.formula}` : '';
        }
        break;
      }
      case 'paid': e.paid = input.checked; tr.classList.toggle('paid', e.paid); break;
      case 'fixed': e.fixed = input.checked; break;
      default: break;
    }
  }

  /** Ao digitar uma descrição já usada antes, completa categoria, pagamento e tipo. */
  function autofill(tr, e) {
    const k = norm(e.desc);
    if (!k) return;
    for (let i = state.entries.length - 1; i >= 0; i--) {
      const o = state.entries[i];
      if (o === e || norm(o.desc) !== k) continue;
      let changed = false;
      if (!e.category && o.category && getCat(o.category)) {
        e.category = o.category; $('[data-f="category"]', tr).value = o.category; changed = true;
      }
      if (!e.payment && o.payment) {
        e.payment = o.payment; $('[data-f="payment"]', tr).value = o.payment; changed = true;
      }
      if (!e.amount && e.type !== o.type) {
        e.type = o.type; $('[data-f="type"]', tr).value = o.type; setTypeClass(tr, o.type); changed = true;
      }
      if (changed) { save(); updateSummary(); }
      return;
    }
  }

  function deleteEntry(id) {
    const i = state.entries.findIndex((e) => e.id === id);
    if (i < 0) return;
    const [removed] = state.entries.splice(i, 1);
    save();
    renderMonth();
    const undo = { label: 'Desfazer', onAction: () => { state.entries.splice(Math.min(i, state.entries.length), 0, removed); save(); renderAll(); } };
    const siblings = removed.group ? state.entries.filter((e) => e.group === removed.group) : [];
    if (!siblings.length) { toast('Linha excluída.', { actions: [undo] }); return; }
    toast(`Parcela excluída. Ainda há ${siblings.length} ${plural(siblings.length, 'parcela', 'parcelas')} dessa compra.`, {
      actions: [{
        label: `Excluir ${plural(siblings.length, 'a outra', `as outras ${siblings.length}`)}`,
        onAction: () => {
          state.entries = state.entries.filter((e) => e.group !== removed.group);
          save(); renderAll();
          toast(`Compra parcelada excluída (${siblings.length + 1} parcelas).`);
        },
      }, undo],
    });
  }

  function sortMonth(key) {
    const dir = sortState.key === key ? -sortState.dir : 1;
    sortState = { key, dir };
    const { year: y, month: m } = state.ui;
    const slots = [], items = [];
    state.entries.forEach((e, i) => { if (inMonth(e, y, m)) { slots.push(i); items.push(e); } });
    const coll = new Intl.Collator('pt-BR', { sensitivity: 'base', numeric: true });
    const val = (e) => (key === 'category' ? catName(e.category) : key === 'type' ? (e.type === 'entrada' ? 'Entrada' : 'Saída') : e[key]);
    items.sort((a, b) => {
      const va = val(a), vb = val(b);
      const r = typeof va === 'string' ? coll.compare(va, vb) : va === vb ? 0 : va < vb ? -1 : 1;
      return r * dir;
    });
    slots.forEach((slot, k) => { state.entries[slot] = items[k]; });
    save();
    renderMonth();
  }

  /** Cola um bloco copiado de outra planilha (colunas separadas por tab). */
  function setFieldFromText(e, key, raw) {
    switch (key) {
      case 'date': { const d = parseDate(raw); if (d) e.date = d; break; }
      case 'desc': e.desc = raw; break;
      case 'payment': e.payment = raw; break;
      case 'category':
        e.category = raw && norm(raw) !== 'sem categoria' ? findOrCreateCategory(raw).id : '';
        break;
      case 'type': e.type = parseType(raw); break;
      case 'amount': { const r = parseAmount(raw); if (!r.error) { e.amount = r.amount; e.formula = r.formula; } break; }
      case 'paid': case 'fixed': e[key] = parseBool(raw); break;
      default: break;
    }
  }
  function pasteGrid(input, text) {
    const lines = text.replace(/\r/g, '').replace(/\n+$/, '').split('\n').map((l) => l.split('\t'));
    const { r: r0, c: c0 } = cellPos(input);
    let count = 0;
    lines.forEach((cells, i) => {
      const tr = dom.rows.rows[r0 + i];
      if (!tr) return;
      const e = tr.dataset.ghost ? materialize(tr) : getEntry(tr.dataset.id);
      if (!e) return;
      let typeSet = false;
      cells.forEach((raw, j) => {
        const col = COLS[c0 + j];
        if (!col) return;
        if (col.key === 'type') typeSet = true;
        setFieldFromText(e, col.key, raw.trim());
      });
      // Extrato de banco: valor negativo sem coluna de tipo = saída.
      if (!typeSet && e.amount < 0) { e.type = 'saida'; e.amount = Math.abs(e.amount); e.formula = ''; }
      count++;
    });
    save();
    renderAll();
    toast(`${count} ${plural(count, 'linha colada', 'linhas coladas')}.`);
  }

  // ----- eventos da planilha -----
  dom.rows.addEventListener('input', (ev) => { if (ev.target.dataset?.f) onCellEdit(ev.target, 'input'); });
  dom.rows.addEventListener('change', (ev) => {
    const t = ev.target;
    if (!t.dataset?.f) return;
    if (t.dataset.f === 'desc') { const tr = t.closest('tr'); const e = tr.dataset.id && getEntry(tr.dataset.id); if (e) autofill(tr, e); return; }
    onCellEdit(t, 'change');
  });
  dom.rows.addEventListener('focusin', (ev) => {
    const input = ev.target;
    if (!input.dataset?.f) return;
    if (input.dataset.f === 'amount') { const e = entryOfInput(input); if (e) input.value = e.formula || editNum(e.amount); }
    setActive(input);
  });
  dom.rows.addEventListener('focusout', (ev) => {
    const input = ev.target;
    const f = input.dataset?.f;
    if (f === 'amount') {
      const e = entryOfInput(input);
      if (input.classList.contains('err')) {
        input.classList.remove('err');
        if (input.value.trim()) toast('Valor inválido. Use números como 1.234,56 ou contas como =50+30.');
      }
      if (e) input.value = num(e.amount);
    } else if (f === 'date') {
      const e = entryOfInput(input);
      if (e && input.value !== e.date) input.value = e.date;
    }
  });
  dom.rows.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-action="delete"]');
    if (b) deleteEntry(b.closest('tr').dataset.id);
  });
  dom.rows.addEventListener('paste', (ev) => {
    const input = ev.target;
    if (!input.dataset?.f) return;
    const text = ev.clipboardData?.getData('text/plain') ?? '';
    if (!/[\t\n]/.test(text.trim())) return; // um valor só: colagem normal
    ev.preventDefault();
    pasteGrid(input, text);
  });
  // Navegação estilo planilha: Enter/↑/↓ trocam de linha; ←/→ trocam de coluna na borda do texto.
  dom.rows.addEventListener('keydown', (ev) => {
    const input = ev.target;
    if (!input.dataset?.f || ev.isComposing) return;
    const { r, c } = cellPos(input);
    const k = ev.key;
    if (k === 'Enter') {
      ev.preventDefault();
      if (input.dataset.f === 'amount' || input.type === 'text') input.dispatchEvent(new Event('change', { bubbles: true }));
      focusCell(ev.shiftKey ? r - 1 : r + 1, c);
    } else if (k === 'ArrowDown' || k === 'ArrowUp') {
      if (input.tagName === 'SELECT' && ev.altKey) return;
      ev.preventDefault();
      focusCell(k === 'ArrowDown' ? r + 1 : r - 1, c);
    } else if (k === 'ArrowLeft' || k === 'ArrowRight') {
      if (input.type === 'date') return;
      if (input.type === 'text') {
        const { selectionStart: s, selectionEnd: e, value } = input;
        if (k === 'ArrowLeft' && !(s === 0 && e === 0)) return;
        if (k === 'ArrowRight' && !(s === value.length && e === value.length)) return;
      }
      ev.preventDefault();
      focusCell(r, k === 'ArrowLeft' ? c - 1 : c + 1);
    } else if (k === 'Escape' && input.type === 'text') {
      input.blur();
    }
  });
  dom.gridHead.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-sort]');
    if (b) sortMonth(b.dataset.sort);
  });

  // ----- barra de fórmulas -----
  dom.formula.addEventListener('input', () => {
    if (!activeCell || dom.formula.readOnly || !activeCell.isConnected) return;
    activeCell.value = dom.formula.value;
    onCellEdit(activeCell, 'input');
  });
  dom.formula.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' || ev.key === 'Escape') {
      ev.preventDefault();
      if (activeCell?.isConnected) activeCell.focus();
    }
  });
  dom.formula.addEventListener('blur', () => {
    if (!activeCell?.isConnected || activeCell.dataset.f !== 'amount' || document.activeElement === activeCell) return;
    const e = entryOfInput(activeCell);
    activeCell.classList.remove('err');
    if (e) activeCell.value = num(e.amount);
  });

  dom.search.addEventListener('input', () => renderMonth());

  // ===================== Fixos do mês anterior =====================
  function copyFixed() {
    const { year: y, month: m } = state.ui;
    const p = prevMonth();
    const prev = monthEntries(p.y, p.m).filter((e) => e.fixed);
    if (!prev.length) {
      toast(`Nenhum lançamento marcado como “Fixo” em ${MONTHS[p.m].toLowerCase()} de ${p.y}.`);
      return;
    }
    const key = (e) => `${norm(e.desc)}|${e.category}|${e.type}`;
    const have = new Set(monthEntries().map(key));
    let added = 0;
    for (const e of prev) {
      if (have.has(key(e))) continue;
      const d = Math.min(splitDate(e.date).d, daysIn(y, m));
      state.entries.push({ ...e, id: uid(), date: ymd(y, m, d), paid: false });
      have.add(key(e));
      added++;
    }
    save();
    renderAll();
    toast(added
      ? `${added} ${plural(added, 'lançamento fixo copiado', 'lançamentos fixos copiados')} de ${MONTHS[p.m].toLowerCase()}.`
      : `Os fixos de ${MONTHS[p.m].toLowerCase()} já estão neste mês.`);
  }

  // ===================== Resumo do ano =====================
  let chartMonths = [];

  function yearData(y) {
    const months = Array.from({ length: 12 }, () => ({ ent: 0, sai: 0, n: 0 }));
    const cats = new Map();
    for (const e of state.entries) {
      const p = splitDate(e.date);
      if (p.y !== y) continue;
      const mo = months[p.m];
      mo.n++;
      if (e.type === 'entrada') mo.ent += e.amount;
      else {
        mo.sai += e.amount;
        const k = getCat(e.category) ? e.category : '';
        if (!cats.has(k)) cats.set(k, Array(12).fill(0));
        cats.get(k)[p.m] += e.amount;
      }
    }
    months.forEach((mo) => { mo.ent = round2(mo.ent); mo.sai = round2(mo.sai); });
    return { months, cats };
  }

  function renderSummary() {
    const y = state.ui.year;
    const { months, cats } = yearData(y);
    chartMonths = months;
    dom.summaryChartTitle.textContent = `Entradas e saídas por mês — ${y}`;
    dom.summaryCatTitle.textContent = `Saídas por categoria — ${y}`;
    renderChart(months);
    renderMatrix(months, cats);
  }

  function niceScale(maxVal, count = 4) {
    if (!(maxVal > 0)) return { max: 1000, step: 250 };
    const raw = maxVal / count;
    const p = 10 ** Math.floor(Math.log10(raw));
    const n = raw / p;
    const step = (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
    return { max: Math.ceil(maxVal / step - 1e-9) * step, step };
  }
  function barPath(x, y, w, h, r) {
    if (h <= 0) return '';
    r = Math.min(r, h, w / 2);
    return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
  }

  function renderChart(months) {
    const box = dom.chart;
    const W = Math.max(320, Math.floor(box.clientWidth || 800));
    const H = 250;
    const M = { t: 12, r: 8, b: 26, l: 56 };
    const iw = W - M.l - M.r, ih = H - M.t - M.b;
    const maxVal = Math.max(0, ...months.map((m) => Math.max(m.ent, m.sai)));
    const { max, step } = niceScale(maxVal);
    const yOf = (v) => M.t + ih - (Math.max(0, v) / max) * ih;
    const band = iw / 12;
    const bw = Math.max(4, Math.min(24, (band - 14) / 2 - 1));
    const y0 = yOf(0);
    const label = (v) => (max >= 10000 ? fmtCompact.format(v) : fmtInt.format(v));

    let s = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Gráfico de colunas com entradas e saídas de cada mês de ${state.ui.year}. Os mesmos valores estão na tabela abaixo.">`;
    months.forEach((_, i) => { s += `<rect class="wash" x="${M.l + band * i}" y="${M.t}" width="${band}" height="${ih}"/>`; });
    for (let v = step; v <= max + 1e-9; v += step) {
      const yy = Math.round(yOf(v)) + 0.5;
      s += `<line class="gl" x1="${M.l}" x2="${W - M.r}" y1="${yy}" y2="${yy}"/>`;
    }
    for (let v = 0; v <= max + 1e-9; v += step) {
      s += `<text class="tick" x="${M.l - 8}" y="${Math.round(yOf(v)) + 4}" text-anchor="end">${label(v)}</text>`;
    }
    months.forEach((mo, i) => {
      const cx = M.l + band * i + band / 2;
      if (mo.ent > 0) s += `<path class="bar s1" d="${barPath(cx - 1 - bw, yOf(mo.ent), bw, y0 - yOf(mo.ent), 4)}"/>`;
      if (mo.sai > 0) s += `<path class="bar s2" d="${barPath(cx + 1, yOf(mo.sai), bw, y0 - yOf(mo.sai), 4)}"/>`;
      s += `<text class="tick" x="${cx}" y="${H - 8}" text-anchor="middle">${MONTHS_SHORT[i]}</text>`;
    });
    s += `<line class="base" x1="${M.l}" x2="${W - M.r}" y1="${Math.round(y0) + 0.5}" y2="${Math.round(y0) + 0.5}"/>`;
    months.forEach((_, i) => { s += `<rect class="hit" data-i="${i}" x="${M.l + band * i}" y="${M.t}" width="${band}" height="${ih + M.b}"/>`; });
    s += '</svg><div class="tip" hidden></div>';
    if (!maxVal) s += `<div class="chart-empty">Sem lançamentos em ${state.ui.year}</div>`;
    box.innerHTML = s;
  }

  function hideTip() {
    const tip = $('.tip', dom.chart);
    if (tip) tip.hidden = true;
    $$('.wash.on', dom.chart).forEach((w) => w.classList.remove('on'));
  }
  dom.chart.addEventListener('mousemove', (ev) => {
    const hit = ev.target.closest?.('.hit');
    const tip = $('.tip', dom.chart);
    if (!hit || !tip) { hideTip(); return; }
    const i = +hit.dataset.i;
    const mo = chartMonths[i];
    const saldo = round2(mo.ent - mo.sai);
    tip.innerHTML = `<strong>${MONTHS[i]} de ${state.ui.year}</strong>` +
      `<div class="r"><span><i class="sw s1"></i>Entradas</span><b>${brl(mo.ent)}</b></div>` +
      `<div class="r"><span><i class="sw s2"></i>Saídas</span><b>${brl(mo.sai)}</b></div>` +
      `<div class="r saldo"><span>Saldo</span><b class="${signCls(saldo)}">${brl(saldo)}</b></div>`;
    tip.hidden = false;
    $$('.wash', dom.chart).forEach((w, k) => w.classList.toggle('on', k === i));
    const box = dom.chart.getBoundingClientRect();
    let x = ev.clientX - box.left + 14;
    if (x + tip.offsetWidth > box.width) x = ev.clientX - box.left - tip.offsetWidth - 14;
    const y = Math.max(0, Math.min(ev.clientY - box.top - tip.offsetHeight / 2, box.height - tip.offsetHeight));
    tip.style.left = `${Math.max(0, x)}px`;
    tip.style.top = `${y}px`;
  });
  dom.chart.addEventListener('mouseleave', hideTip);
  dom.chart.addEventListener('click', (ev) => {
    const hit = ev.target.closest?.('.hit');
    if (hit) gotoMonth(+hit.dataset.i);
  });
  let resizeTimer = 0;
  window.addEventListener('resize', () => {
    if (state.ui.view !== 'summary') return;
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => renderChart(chartMonths), 120);
  });

  function renderMatrix(months, cats) {
    const active = months.filter((m) => m.n).length;
    const div = active || 1;
    const cell = (v, extra = '') => `<td class="num${v ? '' : ' zero'}${extra}">${v ? num(v) : '–'}</td>`;
    const signed = (v, extra = '') => `<td class="num ${v ? signCls(v) : 'zero'}${extra}">${v ? num(v) : '–'}</td>`;

    let h = '<thead><tr><th class="corner" scope="col">Categoria</th>';
    MONTHS_SHORT.forEach((n, i) => { h += `<th scope="col"><button type="button" class="link" data-goto="${i}" title="Abrir ${MONTHS[i]}">${n}</button></th>`; });
    h += '<th scope="col" class="tot">Total</th><th scope="col" class="tot" title="Total dividido pelos meses que têm lançamentos">Média/mês</th></tr></thead><tbody>';

    const rows = [...cats.entries()]
      .map(([id, arr]) => ({ name: id ? catName(id) : 'Sem categoria', arr, tot: sum(arr) }))
      .sort((a, b) => b.tot - a.tot);
    if (!rows.length) h += `<tr><th scope="row" class="muted">Nenhuma saída em ${state.ui.year}</th>${'<td class="num zero">–</td>'.repeat(14)}</tr>`;
    for (const r of rows) h += `<tr><th scope="row">${esc(r.name)}</th>${r.arr.map((v) => cell(v)).join('')}${cell(r.tot, ' tot')}${cell(r.tot / div, ' tot')}</tr>`;

    const sai = months.map((m) => m.sai);
    const ent = months.map((m) => m.ent);
    const sal = months.map((m) => m.ent - m.sai);
    let acc = 0;
    const accArr = sal.map((v) => (acc += v));
    const totRow = (label, arr, fn, cls = '') =>
      `<tr class="total ${cls}"><th scope="row">${label}</th>${arr.map((v) => fn(v)).join('')}${fn(sum(arr), ' tot')}${fn(sum(arr) / div, ' tot')}</tr>`;
    h += totRow('Total de saídas', sai, cell, 'sep');
    h += totRow('Total de entradas', ent, cell);
    h += totRow('Saldo do mês', sal, signed);
    h += `<tr class="total"><th scope="row">Saldo acumulado</th>${accArr.map((v) => signed(v)).join('')}${signed(acc, ' tot')}<td class="num tot zero">–</td></tr>`;
    dom.matrix.innerHTML = `${h}</tbody>`;
  }

  dom.matrix.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-goto]');
    if (b) gotoMonth(+b.dataset.goto);
  });

  // ===================== Categorias =====================
  function monthSpentByCat() {
    const spent = new Map();
    for (const e of monthEntries()) if (e.type === 'saida') spent.set(e.category, (spent.get(e.category) || 0) + e.amount);
    return spent;
  }
  function statusPill(spent, budget) {
    const st = budgetStatus(spent, budget);
    if (!st) return '<span class="muted small">Sem orçamento</span>';
    const pct = `${fmtInt.format(st.pct * 100)}%`;
    if (st.level === 'over') return `<span class="pill over">✕ Estourou · ${pct}</span>`;
    if (st.level === 'warn') return `<span class="pill warn">⚠ Perto do limite · ${pct}</span>`;
    return `<span class="pill ok">✓ Dentro · ${pct}</span>`;
  }

  function renderCategories() {
    const { year: y, month: m } = state.ui;
    const spent = monthSpentByCat();
    const count = new Map();
    for (const e of state.entries) count.set(e.category, (count.get(e.category) || 0) + 1);
    dom.catMonthHead.textContent = `Gasto em ${MONTHS_SHORT[m]}/${y}`;
    dom.catRows.innerHTML = state.categories.map((c, i) => {
      const sp = round2(spent.get(c.id) || 0);
      return `<tr data-cid="${esc(c.id)}"><th class="rn" scope="row">${i + 1}</th>` +
        `<td><input type="text" data-cf="name" value="${esc(c.name)}" autocomplete="off" aria-label="Nome da categoria"></td>` +
        `<td><input type="text" data-cf="budget" class="num" inputmode="decimal" value="${c.budget ? num(c.budget) : ''}" placeholder="—" autocomplete="off" aria-label="Orçamento mensal de ${esc(c.name)}"></td>` +
        `<td class="num ro" data-k="spent">${sp ? num(sp) : '–'}</td>` +
        `<td class="ro" data-k="status">${statusPill(sp, c.budget)}</td>` +
        `<td class="num ro">${count.get(c.id) || 0}</td>` +
        `<td class="act"><button type="button" class="del" data-action="del-cat" title="Excluir categoria" aria-label="Excluir categoria ${esc(c.name)}">×</button></td></tr>`;
    }).join('');
    renderCatFoot(spent);
  }

  function renderCatFoot(spent = monthSpentByCat()) {
    const budget = sum(state.categories.map((c) => c.budget));
    const budgetedSpent = sum(state.categories.filter((c) => c.budget).map((c) => spent.get(c.id) || 0));
    const totalSpent = sum([...spent.values()]);
    let foot = '';
    const st = budgetStatus(budgetedSpent, budget);
    if (st) {
      const icon = st.level === 'over' ? '✕' : st.level === 'warn' ? '⚠' : '✓';
      foot = `<span class="pill ${st.level}" title="Só as categorias com orçamento: ${esc(brl(budgetedSpent))} de ${esc(brl(budget))}">${icon} ${fmtInt.format(st.pct * 100)}% do orçado</span>`;
    }
    dom.catFoot.innerHTML = `<tr><th></th><th>Total</th><td class="num">${budget ? num(budget) : '–'}</td>` +
      `<td class="num">${totalSpent ? num(totalSpent) : '–'}</td><td>${foot}</td><td></td><td></td></tr>`;
  }

  dom.catRows.addEventListener('input', (ev) => {
    const t = ev.target;
    if (t.dataset.cf !== 'name') return;
    const c = getCat(t.closest('tr').dataset.cid);
    if (!c) return;
    c.name = t.value.trim() || 'Sem nome';
    save();
  });
  dom.catRows.addEventListener('change', (ev) => {
    const t = ev.target;
    const tr = t.closest('tr');
    const c = getCat(tr?.dataset.cid);
    if (!c) return;
    if (t.dataset.cf === 'name') t.value = c.name;
    if (t.dataset.cf === 'budget') {
      const r = parseAmount(t.value);
      if (r.error || r.amount < 0) toast('Orçamento inválido. Use um valor como 800 ou 1.250,00.');
      else { c.budget = r.amount; save(); }
      const sp = round2(monthSpentByCat().get(c.id) || 0);
      $('[data-k="status"]', tr).innerHTML = statusPill(sp, c.budget);
      renderCatFoot();
      updateStatus();
    }
  });
  dom.catRows.addEventListener('focusin', (ev) => {
    const t = ev.target;
    if (t.dataset.cf !== 'budget') return;
    const c = getCat(t.closest('tr').dataset.cid);
    if (c) t.value = editNum(c.budget);
    t.select();
  });
  dom.catRows.addEventListener('focusout', (ev) => {
    const t = ev.target;
    if (t.dataset.cf !== 'budget') return;
    const c = getCat(t.closest('tr').dataset.cid);
    if (c) t.value = c.budget ? num(c.budget) : '';
  });
  dom.catRows.addEventListener('keydown', (ev) => {
    const t = ev.target;
    if (!t.dataset.cf || !['Enter', 'ArrowDown', 'ArrowUp'].includes(ev.key)) return;
    ev.preventDefault();
    if (ev.key === 'Enter') t.dispatchEvent(new Event('change', { bubbles: true }));
    const rows = [...dom.catRows.rows];
    const i = rows.indexOf(t.closest('tr'));
    const up = ev.key === 'ArrowUp' || (ev.key === 'Enter' && ev.shiftKey);
    const next = rows[up ? i - 1 : i + 1]?.querySelector(`[data-cf="${t.dataset.cf}"]`);
    if (next) { next.focus(); next.select(); }
  });
  dom.catRows.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-action="del-cat"]');
    if (!b) return;
    const c = getCat(b.closest('tr').dataset.cid);
    if (!c) return;
    const used = state.entries.filter((e) => e.category === c.id).length;
    const msg = used
      ? `Excluir a categoria “${c.name}”?\n\n${used} ${plural(used, 'lançamento ficará', 'lançamentos ficarão')} sem categoria.`
      : `Excluir a categoria “${c.name}”?`;
    if (!confirm(msg)) return;
    state.entries.forEach((e) => { if (e.category === c.id) e.category = ''; });
    state.categories = state.categories.filter((x) => x !== c);
    save();
    renderCategories();
    updateSummary();
    toast(`Categoria “${c.name}” excluída.`);
  });
  $('#addCat').addEventListener('click', () => {
    let name = 'Nova categoria', n = 2;
    while (state.categories.some((c) => norm(c.name) === norm(name))) name = `Nova categoria ${n++}`;
    state.categories.push({ id: uid(), name, budget: 0 });
    save();
    renderCategories();
    updateStatus();
    const inp = $('tr:last-child [data-cf="name"]', dom.catRows);
    inp?.focus();
    inp?.select();
  });

  // ===================== Lançamento rápido (por botões) =====================
  const INCOME_RE = /salari|receita|renda|freela|rendiment|investim|reembols|venda|bonus|13o|ferias/;
  const ICONS = [
    [/morad|aluguel|condomin|financiamento/, '🏠'],
    [/conta|luz|agua|energia|internet|telefone|celular|^gas\b/, '💡'],
    [/mercado|supermerc|feira|hortifruti/, '🛒'],
    [/aliment|restaur|comida|lanche|ifood|delivery|padaria/, '🍽️'],
    [/transp|uber|combust|gasolina|carro|onibus|metro|estacion/, '🚗'],
    [/saude|farmac|medic|academia|dentist|plano/, '💊'],
    [/educa|curso|escola|faculd|livro/, '📚'],
    [/lazer|viage|cinema|passeio|divers|bar\b/, '🎉'],
    [/compra|roupa|shopping|presente|eletron/, '🛍️'],
    [/assinat|streaming|netflix|spotify/, '📺'],
    [/pet|cachorro|gato|veterin/, '🐾'],
    [/filho|crianc|bebe/, '🧸'],
    [/imposto|taxa|tarifa|multa/, '🧾'],
    [/doac|dizimo|caridade/, '🤝'],
    [/salari/, '💰'],
    [INCOME_RE, '💵'],
    [/^outro/, '📦'],
  ];
  const catIcon = (name) => { const n = norm(name); for (const [re, ico] of ICONS) if (re.test(n)) return ico; return '🏷️'; };
  const yesterdayStr = () => { const t = new Date(); t.setDate(t.getDate() - 1); return ymd(t.getFullYear(), t.getMonth(), t.getDate()); };

  const qa = { type: 'saida', category: '', payment: '', date: '', payTouched: false, paidTouched: false, showAllCats: false, shortcuts: [], inst: 1 };
  const INST_OPTS = [1, 2, 3, 4, 5, 6, 10, 12];

  function defaultPayment(type) {
    for (let i = state.entries.length - 1; i >= 0; i--) {
      const e = state.entries[i];
      if (e.type === type && e.payment.trim()) return e.payment.trim();
    }
    return '';
  }

  /** Lançamentos que você mais repete (por descrição), com os dados da última vez. */
  function shortcutsFor(type) {
    const map = new Map();
    for (const e of state.entries) {
      if (e.type !== type) continue;
      const k = norm(e.desc);
      if (!k) continue;
      const s = map.get(k) || { count: 0, last: null };
      s.count++;
      if (!s.last || e.date >= s.last.date) s.last = e;
      map.set(k, s);
    }
    return [...map.values()]
      .sort((a, b) => b.count - a.count || b.last.date.localeCompare(a.last.date))
      .slice(0, 8)
      .map((s) => s.last);
  }

  /** Categorias mais usadas primeiro; as que não combinam com o tipo ficam em "Mais". */
  function categoriesFor(type) {
    const use = new Map();
    for (const e of state.entries) if (e.type === type) use.set(e.category, (use.get(e.category) || 0) + 1);
    const list = state.categories.map((c, i) => {
      const u = use.get(c.id) || 0;
      const income = INCOME_RE.test(norm(c.name));
      return { c, i, u, fits: u > 0 || (type === 'entrada' ? income : !income) };
    }).sort((a, b) => b.u - a.u || a.i - b.i);
    return { main: list.filter((x) => x.fits).map((x) => x.c), more: list.filter((x) => !x.fits).map((x) => x.c) };
  }

  function openQuickAdd(type = 'saida') {
    qa.type = type;
    qa.category = '';
    qa.payTouched = false;
    qa.paidTouched = false;
    qa.showAllCats = false;
    qa.inst = 1;
    qa.payment = defaultPayment(type);
    const now = new Date();
    qa.date = now.getFullYear() === state.ui.year && now.getMonth() === state.ui.month ? todayStr() : defaultDate();
    dom.qaAmount.value = '';
    dom.qaDesc.value = '';
    dom.qaFixed.checked = false;
    dom.qaOk.textContent = '';
    setQAError('');
    renderQA();
    if (!dom.qa.open) dom.qa.showModal();
    dom.qaAmount.focus();
  }

  function renderQA() {
    const ent = qa.type === 'entrada';
    dom.qa.dataset.type = qa.type;
    $$('.seg-btn', dom.qa).forEach((b) => b.setAttribute('aria-checked', String(b.dataset.type === qa.type)));
    dom.qaSave.textContent = ent ? 'Adicionar receita' : 'Adicionar gasto';
    dom.qaPaidLabel.textContent = ent ? 'Já recebi' : 'Já foi pago';
    renderQAShortcuts();
    renderQACats();
    renderQAPays();
    renderQADates();
    dom.qaInstWrap.hidden = ent;
    renderQAInst();
  }

  function renderQAInst() {
    const opts = INST_OPTS.includes(qa.inst) ? INST_OPTS : [...INST_OPTS, qa.inst].sort((a, b) => a - b);
    dom.qaInst.innerHTML = opts.map((n) =>
      `<button type="button" class="chip small" role="radio" data-inst="${n}" aria-checked="${n === qa.inst}">${n === 1 ? 'À vista' : `${n}x`}</button>`).join('') +
      '<button type="button" class="chip small dashed" data-inst="outro">Outro…</button>';
    const parcelado = qa.inst > 1 && qa.type === 'saida';
    dom.qaFixed.disabled = parcelado;
    if (parcelado) dom.qaFixed.checked = false;
    renderQAInstHint();
  }

  function renderQAInstHint() {
    const n = qa.inst;
    if (n <= 1 || qa.type !== 'saida') { dom.qaInstHint.textContent = ''; return; }
    const r = parseAmount(dom.qaAmount.value);
    const date = parseDate(qa.date) || todayStr();
    const a = splitDate(date), z = splitDate(addMonths(date, n - 1));
    const periodo = `de ${MONTHS_SHORT[a.m].toLowerCase()}/${a.y} a ${MONTHS_SHORT[z.m].toLowerCase()}/${z.y}`;
    dom.qaInstHint.textContent = r.error || !r.amount
      ? `Digite o valor total da compra: ele será dividido em ${n} parcelas mensais, ${periodo}.`
      : `${n}x de ${brl(Math.floor((Math.abs(r.amount) * 100) / n) / 100)} · uma por mês, ${periodo}. O valor digitado é o total da compra.`;
  }

  function renderQAShortcuts() {
    qa.shortcuts = shortcutsFor(qa.type);
    dom.qaShortcutsWrap.hidden = !qa.shortcuts.length;
    dom.qaShortcuts.innerHTML = qa.shortcuts.map((e, i) =>
      `<button type="button" class="chip" data-sc="${i}" title="${esc(`${e.desc} · ${catName(e.category)} · ${e.payment || 'sem forma de pagamento'}`)}">` +
      `<span class="ico" aria-hidden="true">${catIcon(catName(e.category))}</span>${esc(e.desc)} <span class="sub">${num(e.amount)}</span></button>`).join('');
  }

  function renderQACats() {
    const { main, more } = categoriesFor(qa.type);
    if (more.some((c) => c.id === qa.category)) qa.showAllCats = true;
    const chip = (c) => `<button type="button" class="chip" role="radio" data-cat="${esc(c.id)}" aria-checked="${c.id === qa.category}">` +
      `<span class="ico" aria-hidden="true">${catIcon(c.name)}</span>${esc(c.name)}</button>`;
    let h = main.map(chip).join('');
    if (more.length) h += qa.showAllCats ? more.map(chip).join('') : `<button type="button" class="chip dashed" data-qa="more">Mais (${more.length}) ▾</button>`;
    h += '<button type="button" class="chip dashed" data-qa="newcat">+ Nova</button>';
    dom.qaCats.innerHTML = h;
  }

  function renderQAPays() {
    const pays = new Map(DEFAULT_PAYMENTS.map((p) => [norm(p), p]));
    for (const e of state.entries) { const p = e.payment.trim(); if (p && !pays.has(norm(p))) pays.set(norm(p), p); }
    if (qa.payment && !pays.has(norm(qa.payment))) pays.set(norm(qa.payment), qa.payment);
    dom.qaPays.innerHTML = [...pays.values()].map((p) =>
      `<button type="button" class="chip" role="radio" data-pay="${esc(p)}" aria-checked="${norm(p) === norm(qa.payment)}">${esc(p)}</button>`).join('');
  }

  function renderQADates() {
    const today = todayStr(), yest = yesterdayStr();
    $$('[data-date]', dom.qaDates).forEach((b) =>
      b.setAttribute('aria-pressed', String(qa.date === (b.dataset.date === 'today' ? today : yest))));
    dom.qaDate.value = qa.date;
    dom.qaDate.classList.toggle('on', qa.date !== today && qa.date !== yest);
    if (!qa.paidTouched) dom.qaPaid.checked = qa.date <= today; // data futura = ainda não pago
  }

  function setQAError(msg) {
    dom.qaErr.textContent = msg;
    dom.qaErr.hidden = !msg;
    dom.qaAmountBox.classList.toggle('err', !!msg);
  }

  function addToAmount(n) {
    const r = parseAmount(dom.qaAmount.value);
    dom.qaAmount.value = editNum(round2((r.error ? 0 : r.amount) + n));
    setQAError('');
  }

  function applyShortcut(i) {
    const e = qa.shortcuts[i];
    if (!e) return;
    dom.qaDesc.value = e.desc;
    qa.category = getCat(e.category) ? e.category : '';
    if (e.payment) { qa.payment = e.payment; qa.payTouched = true; }
    const r = parseAmount(dom.qaAmount.value);
    if (r.error || !r.amount) dom.qaAmount.value = editNum(e.amount);
    setQAError('');
    renderQACats();
    renderQAPays();
    dom.qaAmount.focus();
    dom.qaAmount.select();
  }

  function submitQuickAdd(again) {
    const r = parseAmount(dom.qaAmount.value);
    if (r.error || !r.amount) {
      setQAError(r.error ? 'Valor inválido. Exemplos: 25,90 · 1.200 · =10+15' : 'Informe o valor (digite ou use os botões +10, +50…).');
      dom.qaAmount.focus();
      return;
    }
    const ent = qa.type === 'entrada';
    const date = parseDate(qa.date) || defaultDate();
    const desc = dom.qaDesc.value.trim() || (qa.category ? catName(qa.category) : ent ? 'Receita' : 'Gasto');
    const n = !ent && qa.inst > 1 ? qa.inst : 1;
    const total = Math.abs(r.amount);
    const per = n > 1 ? Math.floor((total * 100) / n) / 100 : total;
    const group = n > 1 ? uid() : '';
    const created = [];
    for (let i = 0; i < n; i++) {
      created.push({
        id: uid(),
        date: addMonths(date, i),
        desc: n > 1 ? `${desc} (${i + 1}/${n})` : desc,
        category: qa.category,
        payment: qa.payment,
        type: qa.type,
        amount: i === n - 1 ? round2(total - per * (n - 1)) : per,
        formula: n > 1 || r.amount < 0 ? '' : r.formula,
        paid: i === 0 ? dom.qaPaid.checked : false,
        fixed: n > 1 ? false : dom.qaFixed.checked,
        group,
      });
    }
    state.entries.push(...created);
    const e = created[0];
    save();
    const p = splitDate(date);
    const sameMonth = p.y === state.ui.year && p.m === state.ui.month;
    renderAll();
    if (sameMonth && state.ui.view === 'month') flashRow(e.id);

    const last = splitDate(created[created.length - 1].date);
    const label = n > 1
      ? `Compra de ${brl(total)} em ${n}x de ${brl(per)} adicionada (até ${MONTHS_SHORT[last.m].toLowerCase()}/${last.y})`
      : `${ent ? 'Receita' : 'Gasto'} de ${brl(e.amount)} adicionad${ent ? 'a' : 'o'}`;
    if (again) {
      dom.qaOk.textContent = `✓ ${label}${sameMonth ? '' : ` em ${MONTHS[p.m].toLowerCase()} de ${p.y}`}.`;
      dom.qaAmount.value = '';
      dom.qaDesc.value = '';
      dom.qaFixed.checked = false;
      qa.category = '';
      qa.inst = 1;
      renderQA();
      dom.qaAmount.focus();
      return;
    }
    dom.qa.close();
    if (sameMonth) {
      toast(`${label}.`, {
        action: 'Desfazer',
        onAction: () => { state.entries = state.entries.filter((x) => !created.includes(x)); save(); renderAll(); },
      });
    } else {
      toast(`${label} em ${MONTHS[p.m].toLowerCase()} de ${p.y}.`, {
        action: 'Ver',
        onAction: () => { state.ui.year = p.y; gotoMonth(p.m); flashRow(e.id); },
      });
    }
  }

  function flashRow(id) {
    const tr = dom.rows.querySelector(`tr[data-id="${CSS.escape(id)}"]`);
    if (!tr) return;
    tr.scrollIntoView({ block: 'nearest' });
    tr.classList.remove('flash');
    void tr.offsetWidth; // reinicia a animação
    tr.classList.add('flash');
    setTimeout(() => tr.classList.remove('flash'), 1800);
  }

  dom.qa.addEventListener('click', (ev) => {
    if (ev.target === dom.qa) { dom.qa.close(); return; } // clique fora do painel
    const b = ev.target.closest('button');
    if (!b || !dom.qa.contains(b)) return;
    const d = b.dataset;
    if (d.type) {
      if (d.type !== qa.type) {
        qa.type = d.type;
        if (!qa.payTouched) qa.payment = defaultPayment(qa.type);
        if (qa.category && !categoriesFor(qa.type).main.some((c) => c.id === qa.category)) qa.category = '';
        qa.showAllCats = false;
        renderQA();
      }
    } else if (d.cat !== undefined) {
      qa.category = qa.category === d.cat ? '' : d.cat;
      renderQACats();
    } else if (d.pay !== undefined) {
      qa.payment = norm(qa.payment) === norm(d.pay) ? '' : d.pay;
      qa.payTouched = true;
      renderQAPays();
    } else if (d.sc !== undefined) {
      applyShortcut(+d.sc);
    } else if (d.date) {
      qa.date = d.date === 'today' ? todayStr() : yesterdayStr();
      renderQADates();
      renderQAInstHint();
    } else if (d.inst) {
      if (d.inst === 'outro') {
        const v = parseInt(prompt('Em quantas parcelas? (2 a 48)', '18') || '', 10);
        if (!(v >= 2 && v <= 48)) return;
        qa.inst = v;
      } else qa.inst = +d.inst;
      renderQAInst();
    } else if (d.amt) {
      addToAmount(+d.amt);
      renderQAInstHint();
    } else if (d.qa === 'close') {
      dom.qa.close();
    } else if (d.qa === 'again') {
      submitQuickAdd(true);
    } else if (d.qa === 'more') {
      qa.showAllCats = true;
      renderQACats();
    } else if (d.qa === 'clear') {
      dom.qaAmount.value = '';
      setQAError('');
      dom.qaAmount.focus();
    } else if (d.qa === 'newcat') {
      const name = (prompt('Nome da nova categoria:') || '').trim();
      if (!name) return;
      const c = findOrCreateCategory(name);
      qa.category = c.id;
      qa.showAllCats = true;
      save();
      renderQACats();
      refreshCategorySelects();
    }
  });
  dom.qaForm.addEventListener('submit', (ev) => { ev.preventDefault(); submitQuickAdd(false); });
  dom.qaAmount.addEventListener('input', () => { setQAError(''); renderQAInstHint(); });
  dom.qaAmount.addEventListener('focus', () => dom.qaAmount.select());
  dom.qaDate.addEventListener('change', () => {
    const v = parseDate(dom.qaDate.value);
    if (v) { qa.date = v; renderQADates(); renderQAInstHint(); }
  });
  dom.qaPaid.addEventListener('change', () => { qa.paidTouched = true; });
  // Descrição já usada antes (escolhida na lista): completa categoria e pagamento.
  dom.qaDesc.addEventListener('change', () => {
    const k = norm(dom.qaDesc.value);
    if (!k) return;
    for (let i = state.entries.length - 1; i >= 0; i--) {
      const e = state.entries[i];
      if (norm(e.desc) !== k) continue;
      if (!qa.category && getCat(e.category)) qa.category = e.category;
      if (!qa.payTouched && e.payment) qa.payment = e.payment;
      renderQACats();
      renderQAPays();
      return;
    }
  });

  // Teclas G (gasto) e R (receita) abrem o lançamento rápido, fora de campos de texto.
  document.addEventListener('keydown', (ev) => {
    if (ev.defaultPrevented || ev.metaKey || ev.ctrlKey || ev.altKey || dom.qa.open) return;
    if (ev.target.closest?.('input, select, textarea, [contenteditable="true"]')) return;
    const k = ev.key.toLowerCase();
    if (k === 'g' || k === 'r') { ev.preventDefault(); openQuickAdd(k === 'g' ? 'saida' : 'entrada'); }
  });

  // ===================== Avisos, notificações e calendário =====================
  const NOTIF_LOG = 'tabgasto:avisos-enviados';
  const WEEKDAYS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
  const addDays = (s, n) => { const { y, m, d } = splitDate(s); const t = new Date(y, m, d + n); return ymd(t.getFullYear(), t.getMonth(), t.getDate()); };
  function addMonths(s, k) {
    const { y, m, d } = splitDate(s);
    const t = new Date(y, m + k, 1);
    return ymd(t.getFullYear(), t.getMonth(), Math.min(d, daysIn(t.getFullYear(), t.getMonth())));
  }
  const daysFromToday = (s) => {
    const a = splitDate(todayStr()), b = splitDate(s);
    return Math.round((Date.UTC(b.y, b.m, b.d) - Date.UTC(a.y, a.m, a.d)) / 864e5);
  };
  const fmtDM = (s) => { const { y, m, d } = splitDate(s); return `${WEEKDAYS[new Date(y, m, d).getDay()]}, ${pad(d)}/${pad(m + 1)}`; };
  const whenLabel = (s) => {
    const n = daysFromToday(s);
    return n < 0 ? `Atrasada há ${-n} ${plural(-n, 'dia', 'dias')}` : n === 0 ? 'Hoje' : n === 1 ? 'Amanhã' : `Em ${n} dias`;
  };
  const fixedKey = (e) => `${norm(e.desc)}|${e.category}|${e.type}`;
  const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const canNotify = () => 'Notification' in window && Notification.permission === 'granted' && state.settings.notify;

  /** Tudo que merece atenção hoje, do mais urgente ao informativo. */
  function computeAlerts() {
    const out = [];
    const st = state.settings;
    const today = todayStr();
    const limit = addDays(today, st.dueDays);
    const since = addDays(today, -90);
    const open = state.entries
      .filter((e) => !e.paid && e.date >= since && e.date <= (e.type === 'saida' ? limit : today))
      .sort((a, b) => a.date.localeCompare(b.date) || b.amount - a.amount);
    for (const e of open) {
      const n = daysFromToday(e.date);
      const name = e.desc || catName(e.category);
      if (e.type === 'entrada') {
        out.push({ key: `recv-${e.id}`, kind: 'recv', level: 'info', icon: '💵', title: `A receber: ${name}`,
          text: `${brl(e.amount)} · previsto para ${fmtDM(e.date)}`, entry: e });
      } else {
        out.push({ key: `${n < 0 ? 'late' : 'due'}-${e.id}`, kind: 'bill', level: n <= 0 ? 'crit' : 'warn', icon: n < 0 ? '⏰' : '💸',
          title: n < 0 ? `Atrasada: ${name}` : n === 0 ? `Vence hoje: ${name}` : n === 1 ? `Vence amanhã: ${name}` : `Vence em ${n} dias: ${name}`,
          text: `${brl(e.amount)} · ${fmtDM(e.date)}${e.payment ? ` · ${e.payment}` : ''}${n < 0 ? ` · há ${-n} ${plural(-n, 'dia', 'dias')}` : ''}`, entry: e });
      }
    }
    const t = new Date();
    const y = t.getFullYear(), m = t.getMonth(), mk = monthKey(y, m);
    if (st.alertBudget) {
      const spent = new Map();
      for (const e of monthEntries(y, m)) if (e.type === 'saida') spent.set(e.category, (spent.get(e.category) || 0) + e.amount);
      for (const c of state.categories) {
        const sp = round2(spent.get(c.id) || 0);
        const b = budgetStatus(sp, c.budget);
        if (!b || b.level === 'ok') continue;
        const over = b.level === 'over';
        out.push({ key: `budget-${c.id}-${b.level}-${mk}`, kind: 'budget', level: over ? 'crit' : 'warn', icon: catIcon(c.name),
          title: over ? `${c.name} passou do orçamento` : `${c.name} está perto do limite`,
          text: over ? `${brl(sp)} de ${brl(c.budget)} · ${brl(sp - c.budget)} acima`
            : `${fmtInt.format(b.pct * 100)}% usado · restam ${brl(c.budget - sp)} até o fim do mês`,
          action: { label: 'Ver categorias', cmd: 'go-categories' } });
      }
    }
    const f = monthForecast(true);
    if (f && f.hasIncome && f.projectedSaldo < 0) {
      out.push({ key: `forecast-${mk}`, kind: 'forecast', level: 'warn', icon: '📉', title: 'No ritmo atual, o mês fecha no vermelho',
        text: `Previsão: ${brl(f.projectedSaldo)}. Para não gastar mais do que entrou, segure em ${brl(f.perDay)} por dia.` });
    }
    const p = prevMonth(y, m);
    const have = new Set(monthEntries(y, m).map(fixedKey));
    const missing = monthEntries(p.y, p.m).filter((e) => e.fixed && !have.has(fixedKey(e)));
    if (missing.length) {
      out.push({ key: `fixos-${mk}`, kind: 'fixos', level: 'info', icon: '↻',
        title: `${missing.length} ${plural(missing.length, 'conta fixa ainda não está', 'contas fixas ainda não estão')} em ${MONTHS[m].toLowerCase()}`,
        text: missing.slice(0, 4).map((e) => e.desc).join(', ') + (missing.length > 4 ? '…' : ''),
        action: { label: 'Repetir agora', cmd: 'go-fixos' } });
    }
    if (st.alertBackup && state.entries.length >= 10) {
      const days = st.lastBackupAt ? Math.floor((Date.now() - Date.parse(st.lastBackupAt)) / 864e5) : null;
      if (days === null || days >= 30) {
        out.push({ key: 'backup', kind: 'backup', level: 'info', icon: '💾',
          title: days === null ? 'Você ainda não fez nenhum backup' : `Último backup há ${days} dias`,
          text: 'Seus dados ficam só neste aparelho. Guarde uma cópia no iCloud ou no Drive.',
          action: { label: 'Salvar backup', cmd: 'backup' } });
      }
    }
    const rank = { crit: 0, warn: 1, info: 2 };
    return out.sort((a, b) => rank[a.level] - rank[b.level]);
  }

  let lastAlerts = [];
  let alertsTimer = 0;
  let notifyTimer = 0;
  function scheduleAlerts() { clearTimeout(alertsTimer); alertsTimer = setTimeout(refreshAlerts, 250); }
  function refreshAlerts() {
    lastAlerts = computeAlerts();
    const n = lastAlerts.filter((a) => a.level !== 'info').length;
    dom.alertsBadge.textContent = n > 9 ? '9+' : String(n);
    dom.alertsBadge.hidden = !n;
    dom.btnAlerts.classList.toggle('has', n > 0);
    dom.btnAlerts.setAttribute('aria-label', n ? `Avisos: ${n} ${plural(n, 'importante', 'importantes')}` : 'Avisos');
    updateAppBadge();
    if (dom.alertsDlg.open) renderAlertsList();
    clearTimeout(notifyTimer);
    notifyTimer = setTimeout(checkAndNotify, 4000); // espera terminar de digitar
  }

  /** Número no ícone do app: contas atrasadas ou vencendo hoje e orçamentos estourados. */
  function updateAppBadge() {
    if (!('setAppBadge' in navigator)) return;
    const n = lastAlerts.filter((a) => a.level === 'crit').length;
    const p = canNotify() && n ? navigator.setAppBadge(n) : navigator.clearAppBadge();
    p?.catch?.(() => {});
  }

  function openAlerts() {
    lastAlerts = computeAlerts();
    renderAlertsList();
    if (!dom.alertsDlg.open) dom.alertsDlg.showModal();
  }

  function renderAlertsList() {
    const alerts = lastAlerts;
    const bills = alerts.filter((a) => a.kind === 'bill');
    let h = '';
    if (bills.length) {
      const total = sum(bills.map((a) => a.entry.amount));
      h += `<p class="al-sum">${bills.length} ${plural(bills.length, 'conta', 'contas')} para pagar até ${fmtDM(addDays(todayStr(), state.settings.dueDays))}: <b>${brl(total)}</b>` +
        ' <button type="button" class="link" data-al="pend">ver pendentes do mês</button></p>';
    }
    h += alerts.length ? alerts.map((a, i) => {
      let btns = '';
      if (a.entry) {
        btns = `<button type="button" class="btn sm primary" data-al="pay" data-i="${i}">${a.entry.type === 'entrada' ? 'Recebi' : 'Paguei'} ✓</button>` +
          `<button type="button" class="btn sm" data-al="open" data-i="${i}">Ver</button>`;
      } else if (a.action) {
        btns = `<button type="button" class="btn sm" data-al="act" data-i="${i}">${esc(a.action.label)}</button>`;
      }
      return `<div class="alert ${a.level}"><span class="al-ico" aria-hidden="true">${a.icon}</span>` +
        `<div class="al-body"><b>${esc(a.title)}</b><span>${esc(a.text)}</span></div><div class="al-actions">${btns}</div></div>`;
    }).join('') : '<div class="al-empty"><b>Tudo em dia ✓</b><span>Nenhuma conta vencendo nos próximos dias e nenhum orçamento estourado.</span></div>';
    dom.alertsList.innerHTML = h;
    renderNotifSettings();
  }

  function renderNotifSettings() {
    const s = state.settings;
    dom.setDueDays.value = String(s.dueDays);
    dom.setBudget.checked = s.alertBudget;
    dom.setBackup.checked = s.alertBackup;
    let h;
    if (!('Notification' in window)) {
      h = isIOS && !isStandalone()
        ? '<p>No iPhone, as notificações funcionam com o tabgasto <b>instalado na tela de início</b> (iOS 16.4 ou mais novo). No Safari, toque em <b>Compartilhar → Adicionar à Tela de Início</b>, abra pelo ícone e ative aqui.</p>'
        : '<p>Este navegador não mostra notificações. Os avisos continuam aparecendo aqui no sino.</p>';
    } else if (Notification.permission === 'denied') {
      h = `<p class="neg">As notificações estão bloqueadas.</p><p>${isIOS
        ? 'Para liberar: Ajustes do iPhone → Notificações → tabgasto → Permitir Notificações.'
        : 'Para liberar, clique no cadeado ao lado do endereço do site e permita as notificações.'}</p>`;
    } else if (Notification.permission === 'granted' && s.notify) {
      h = '<p class="pos"><b>✓ Notificações ativadas neste aparelho.</b></p>' +
        '<div class="row-btns"><button type="button" class="btn sm" data-al="test">Enviar um teste</button>' +
        '<button type="button" class="btn sm" data-al="pause">Pausar notificações</button></div>';
    } else {
      h = '<p>Receba um aviso quando uma conta estiver para vencer ou atrasar, quando uma categoria passar do orçamento e para lembrar do backup.</p>' +
        '<button type="button" class="btn primary" data-al="enable">🔔 Ativar notificações</button>';
    }
    dom.notifStatus.innerHTML = h;
  }

  async function notify(title, body, tag) {
    if (!canNotify()) return false;
    const opts = { body, tag, icon: 'icons/icon-192.png', lang: 'pt-BR', data: { url: location.href.split('#')[0] } };
    try {
      const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : null;
      if (reg) await reg.showNotification(title, opts);
      else new Notification(title, opts); // eslint-disable-line no-new
      return true;
    } catch {
      return false;
    }
  }

  async function enableNotifications() {
    if (!('Notification' in window)) return;
    let perm = Notification.permission;
    if (perm === 'default') perm = await Notification.requestPermission();
    if (perm === 'granted') {
      state.settings.notify = true;
      save();
      try { localStorage.removeItem(NOTIF_LOG); } catch { /* ignora */ }
      await notify('Notificações ativadas ✓', 'O tabgasto vai avisar sobre contas a vencer, orçamento e backup.', 'tg-ok');
      refreshAlerts();
    }
    renderNotifSettings();
  }

  /** Mostra as notificações do dia, sem repetir a mesma coisa. */
  function checkAndNotify() {
    if (!canNotify() || document.visibilityState !== 'visible') return;
    const alerts = computeAlerts();
    const today = todayStr();
    let log = {};
    try { log = JSON.parse(localStorage.getItem(NOTIF_LOG)) || {}; } catch { log = {}; }
    const send = [];
    const bills = alerts.filter((a) => a.kind === 'bill');
    if (bills.length && !log[`contas-${today}`]) {
      const late = bills.filter((a) => daysFromToday(a.entry.date) < 0).length;
      const title = late
        ? `⏰ ${late} ${plural(late, 'conta atrasada', 'contas atrasadas')}${bills.length > late ? ` e ${bills.length - late} a vencer` : ''}`
        : `💸 ${bills.length} ${plural(bills.length, 'conta vence', 'contas vencem')} em breve`;
      const lines = bills.slice(0, 4).map((a) => `${whenLabel(a.entry.date)}: ${a.entry.desc || catName(a.entry.category)} · ${brl(a.entry.amount)}`);
      if (bills.length > 4) lines.push(`+ ${bills.length - 4} ${plural(bills.length - 4, 'outra', 'outras')}`);
      lines.push(`Total: ${brl(sum(bills.map((a) => a.entry.amount)))}`);
      send.push([[`contas-${today}`], title, lines.join('\n'), 'tg-contas']);
    }
    // Orçamento: tudo numa notificação só.
    const budgets = alerts.filter((a) => a.kind === 'budget' && !log[a.key]);
    if (budgets.length === 1) send.push([[budgets[0].key], `${budgets[0].icon} ${budgets[0].title}`, budgets[0].text, 'tg-orcamento']);
    else if (budgets.length > 1) {
      send.push([budgets.map((a) => a.key), `📊 ${budgets.length} categorias pedem atenção`,
        budgets.map((a) => `${a.title}: ${a.text.split(' · ')[0]}`).join('\n'), 'tg-orcamento']);
    }
    const fc = alerts.find((a) => a.kind === 'forecast' && !log[a.key]);
    if (fc) send.push([fc.key, `${fc.icon} ${fc.title}`, fc.text, 'tg-previsao']);
    const bk = `backup-${today.slice(0, 7)}`;
    const bka = alerts.find((a) => a.kind === 'backup');
    if (bka && !log[bk]) send.push([bk, `💾 ${bka.title}`, bka.text, 'tg-backup']);
    // No máximo 2 por vez; o que sobrar sai na próxima conferência.
    for (const [keys, title, body, tag] of send.slice(0, 2)) {
      notify(title, body, tag);
      for (const k of [].concat(keys)) log[k] = today;
    }
    const old = addDays(today, -70);
    for (const k of Object.keys(log)) if (log[k] < old) delete log[k];
    try { localStorage.setItem(NOTIF_LOG, JSON.stringify(log)); } catch { /* ignora */ }
  }

  function runAlertAction(cmd) {
    const t = new Date();
    if (cmd === 'go-categories') { state.ui.view = 'categories'; renderAll(); }
    else if (cmd === 'go-fixos') {
      state.ui.year = t.getFullYear(); state.ui.month = t.getMonth(); state.ui.view = 'month';
      renderAll();
      copyFixed();
    } else if (cmd === 'backup') backup();
  }

  dom.alertsDlg.addEventListener('click', async (ev) => {
    if (ev.target === dom.alertsDlg) { dom.alertsDlg.close(); return; }
    const b = ev.target.closest('[data-al]');
    if (!b) return;
    const a = lastAlerts[+b.dataset.i];
    switch (b.dataset.al) {
      case 'close': dom.alertsDlg.close(); break;
      case 'enable': await enableNotifications(); break;
      case 'test': {
        const ok = await notify('Teste do tabgasto ✓', 'As notificações estão funcionando neste aparelho.', 'tg-teste');
        if (!ok) toast('Não foi possível mostrar a notificação neste navegador.');
        break;
      }
      case 'pause':
        state.settings.notify = false;
        save();
        navigator.clearAppBadge?.().catch(() => {});
        renderNotifSettings();
        break;
      case 'ics': exportCalendar(); break;
      case 'pend': {
        const t = new Date();
        dom.alertsDlg.close();
        dom.search.value = '';
        dom.quickFilter.value = 'pend';
        state.ui.year = t.getFullYear();
        gotoMonth(t.getMonth());
        break;
      }
      case 'pay': {
        if (!a?.entry) break;
        const e = a.entry;
        e.paid = true;
        save();
        renderAll();
        refreshAlerts();
        renderAlertsList();
        toast(`✓ ${e.type === 'entrada' ? 'Recebido' : 'Pago'}: ${e.desc || 'lançamento'}.`, {
          actions: [{ label: 'Desfazer', onAction: () => { e.paid = false; save(); renderAll(); refreshAlerts(); } }],
        });
        break;
      }
      case 'open': {
        if (!a?.entry) break;
        const p = splitDate(a.entry.date);
        dom.alertsDlg.close();
        dom.search.value = '';
        dom.quickFilter.value = '';
        state.ui.year = p.y;
        gotoMonth(p.m);
        flashRow(a.entry.id);
        break;
      }
      case 'act': dom.alertsDlg.close(); runAlertAction(a.action.cmd); break;
      default: break;
    }
  });
  dom.setDueDays.addEventListener('change', () => { state.settings.dueDays = +dom.setDueDays.value; save(); refreshAlerts(); renderAlertsList(); });
  dom.setBudget.addEventListener('change', () => { state.settings.alertBudget = dom.setBudget.checked; save(); refreshAlerts(); renderAlertsList(); });
  dom.setBackup.addEventListener('change', () => { state.settings.alertBackup = dom.setBackup.checked; save(); refreshAlerts(); renderAlertsList(); });
  dom.quickFilter.addEventListener('change', () => renderMonth());

  // ----- Lembretes no Calendário (.ics): avisam mesmo com o app fechado -----
  const icsText = (s) => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
  function icsFold(line) {
    const enc = new TextEncoder();
    let out = '', cur = '', bytes = 0;
    for (const ch of line) {
      const b = enc.encode(ch).length;
      if (bytes + b > 73) { out += `${cur}\r\n `; cur = ''; bytes = 1; }
      cur += ch;
      bytes += b;
    }
    return out + cur;
  }
  function hashStr(str) { let h = 5381; for (const ch of str) h = ((h << 5) + h + ch.codePointAt(0)) >>> 0; return h.toString(36); }

  function buildICS() {
    const today = todayStr();
    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
    const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//tabgasto//Lembretes//PT-BR', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:tabgasto · contas'];
    const event = (uid, date, summary, description, rrule) => {
      lines.push('BEGIN:VEVENT', `UID:${uid}`, `DTSTAMP:${stamp}`,
        `DTSTART;VALUE=DATE:${date.replace(/-/g, '')}`, `DTEND;VALUE=DATE:${addDays(date, 1).replace(/-/g, '')}`);
      if (rrule) lines.push(`RRULE:${rrule}`);
      lines.push(`SUMMARY:${icsText(summary)}`, `DESCRIPTION:${icsText(description)}`, 'TRANSP:TRANSPARENT',
        // 9h da véspera e 9h do dia
        'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsText(summary)}`, 'TRIGGER:-PT15H', 'END:VALARM',
        'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsText(summary)}`, 'TRIGGER:PT9H', 'END:VALARM',
        'END:VEVENT');
    };
    let count = 0;
    for (const e of state.entries) {
      if (e.type !== 'saida' || e.paid || e.date < today) continue;
      const name = e.desc || catName(e.category);
      event(`${e.id}@tabgasto`, e.date, `💸 Pagar ${name} · ${brl(e.amount)}`,
        `${catName(e.category)}${e.payment ? ` · ${e.payment}` : ''}\nLembrete do tabgasto.`);
      count++;
    }
    // Contas fixas: um lembrete que se repete todo mês, a partir do mês seguinte ao último lançamento.
    const series = new Map();
    for (const e of state.entries) {
      if (e.type !== 'saida' || !e.fixed) continue;
      const k = fixedKey(e);
      if (!series.has(k) || e.date > series.get(k).date) series.set(k, e);
    }
    for (const [k, e] of series) {
      const day = splitDate(e.date).d;
      const lastDay = day > 28;
      let start = addMonths(e.date, 1);
      while (start < today) start = addMonths(start, 1);
      if (lastDay) { const s = splitDate(start); start = ymd(s.y, s.m, daysIn(s.y, s.m)); }
      event(`fixo-${hashStr(k)}@tabgasto`, start, `💸 Pagar ${e.desc || catName(e.category)} · ~${brl(e.amount)}`,
        `Conta fixa mensal · ${catName(e.category)}\nLembrete do tabgasto.`,
        `FREQ=MONTHLY;BYMONTHDAY=${lastDay ? -1 : day}`);
      count++;
    }
    lines.push('END:VCALENDAR');
    return { ics: `${lines.map(icsFold).join('\r\n')}\r\n`, count };
  }

  function exportCalendar() {
    const { ics, count } = buildICS();
    if (!count) { toast('Não há contas a pagar daqui para frente nem contas fixas para lembrar.'); return; }
    download('tabgasto-lembretes.ics', ics, 'text/calendar;charset=utf-8');
    toast(`${count} ${plural(count, 'lembrete pronto', 'lembretes prontos')} para o Calendário (avisa às 9h da véspera e do dia).`);
  }

  // ===================== Navegação =====================
  function gotoMonth(i) {
    state.ui.view = 'month';
    state.ui.month = i;
    sortState = { key: null, dir: 1 };
    renderAll();
  }
  dom.tabs.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-tab]');
    if (!b) return;
    if (b.dataset.tab === 'month') gotoMonth(+b.dataset.m);
    else { state.ui.view = b.dataset.tab; renderAll(); }
  });
  $('#yearPrev').addEventListener('click', () => { state.ui.year--; sortState = { key: null, dir: 1 }; renderAll(); });
  $('#yearNext').addEventListener('click', () => { state.ui.year++; sortState = { key: null, dir: 1 }; renderAll(); });

  // ===================== Arquivo: exportar, importar, backup =====================
  async function download(name, content, mime) {
    const blob = new Blob([content], { type: mime });
    // No iPhone/celular: abre a folha de compartilhar (Salvar em Arquivos, AirDrop, WhatsApp…).
    if (matchMedia('(pointer: coarse)').matches && navigator.canShare) {
      const file = new File([blob], name, { type: mime.split(';')[0] });
      if (navigator.canShare({ files: [file] })) {
        try { await navigator.share({ files: [file], title: name }); return; }
        catch (err) { if (err.name === 'AbortError') return; /* senão, tenta baixar normalmente */ }
      }
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  function toCSV(list) {
    const q = (v) => { const s = String(v ?? ''); return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    const lines = ['Data;Descrição;Categoria;Pagamento;Tipo;Valor;Pago;Fixo'];
    for (const e of list) {
      lines.push([fmtDate(e.date), e.desc, e.category ? catName(e.category) : '', e.payment,
        e.type === 'entrada' ? 'Entrada' : 'Saída', fmtPlain.format(e.amount), e.paid ? 'Sim' : 'Não', e.fixed ? 'Sim' : 'Não'].map(q).join(';'));
    }
    return `﻿${lines.join('\r\n')}\r\n`; // BOM: o Excel abre os acentos certinho
  }

  function parseCSV(text) {
    text = text.replace(/^﻿/, '');
    const first = text.split(/\r?\n/, 1)[0] || '';
    const count = (ch) => first.split(ch).length - 1;
    const delim = [';', '\t', ','].sort((a, b) => count(b) - count(a))[0];
    const rows = [];
    let row = [], cell = '', quoted = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (quoted) {
        if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; }
        else cell += ch;
      } else if (ch === '"' && cell === '') quoted = true;
      else if (ch === delim) { row.push(cell); cell = ''; }
      else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && text[i + 1] === '\n') i++;
        row.push(cell); rows.push(row); row = []; cell = '';
      } else cell += ch;
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    return rows;
  }

  function importCSV(text) {
    const rows = parseCSV(text).filter((r) => r.some((c) => c.trim()));
    if (rows.length < 2) { toast('O arquivo não tem linhas para importar.'); return; }
    const head = rows[0].map(norm);
    const find = (re) => head.findIndex((h) => re.test(h));
    const idx = {
      date: find(/^(data|dt|date)\b/),
      desc: find(/descri|histor|lancamento|^nome|^item|estabelecimento|^titulo/),
      category: find(/categ/),
      payment: find(/pagamento|^forma|^meio|cartao/),
      type: find(/^tipo|natureza/),
      amount: find(/^valor|quantia|montante|^amount|^preco|^total/),
      paid: find(/^pago|^status|situacao/),
      fixed: find(/^fixo|recorr/),
    };
    if (idx.date < 0 || idx.amount < 0) {
      toast('Não encontrei as colunas “Data” e “Valor” na primeira linha do arquivo.');
      return;
    }
    const parsed = [];
    let skipped = 0;
    for (const r of rows.slice(1)) {
      const date = parseDate(r[idx.date]);
      const amt = parseAmount(r[idx.amount] ?? '');
      if (!date || amt.error) { skipped++; continue; }
      parsed.push({ r, date, value: amt.amount });
    }
    // Sem coluna "Tipo" e com valores positivos e negativos: trata como extrato (negativo = saída).
    const signMode = idx.type < 0 && parsed.some((p) => p.value < 0) && parsed.some((p) => p.value > 0);
    const key = (e) => `${e.date}|${norm(e.desc)}|${e.type}|${e.amount}`;
    const existing = new Set(state.entries.map(key));
    let added = 0, dup = 0, last = null;
    for (const { r, date, value } of parsed) {
      const get = (k) => (idx[k] >= 0 ? String(r[idx[k]] ?? '').trim() : '');
      const type = idx.type >= 0 ? parseType(get('type')) : signMode && value > 0 ? 'entrada' : 'saida';
      const cat = get('category');
      const e = {
        id: uid(), date, desc: get('desc'),
        category: cat && norm(cat) !== 'sem categoria' ? findOrCreateCategory(cat).id : '',
        payment: get('payment'), type,
        amount: round2(idx.type >= 0 ? value : Math.abs(value)), formula: '',
        paid: idx.paid >= 0 ? parseBool(get('paid')) : true,
        fixed: idx.fixed >= 0 ? parseBool(get('fixed')) : false,
      };
      if (existing.has(key(e))) { dup++; continue; }
      existing.add(key(e));
      state.entries.push(e);
      added++;
      last = date;
    }
    save();
    if (added && last && !monthEntries().length) {
      const p = splitDate(last);
      state.ui.year = p.y; state.ui.month = p.m; state.ui.view = 'month';
    }
    renderAll();
    const extra = [dup && `${dup} já ${plural(dup, 'existia', 'existiam')}`, skipped && `${skipped} ${plural(skipped, 'linha ignorada', 'linhas ignoradas')}`].filter(Boolean).join(', ');
    toast(`${added} ${plural(added, 'lançamento importado', 'lançamentos importados')}${extra ? ` (${extra})` : ''}.`);
  }

  function backup() {
    const data = { app: 'TabGasto', version: 1, exportedAt: new Date().toISOString(), categories: state.categories, entries: state.entries };
    download(`tabgasto-backup-${todayStr()}.json`, JSON.stringify(data, null, 2), 'application/json');
    state.settings.lastBackupAt = new Date().toISOString();
    save();
    scheduleAlerts();
  }

  function restoreBackup(text) {
    let data;
    try { data = JSON.parse(text); } catch { toast('Arquivo de backup inválido.'); return; }
    if (!data || !Array.isArray(data.entries) || !Array.isArray(data.categories)) {
      toast('Este arquivo não parece ser um backup do TabGasto.');
      return;
    }
    if (!confirm(`Restaurar o backup com ${data.entries.length} lançamentos?\n\nOs dados atuais deste navegador serão substituídos.`)) return;
    const ui = state.ui;
    state = normalize(data);
    state.ui = ui;
    saveNow();
    renderAll();
    toast('Backup restaurado.');
  }

  async function readFileText(file) {
    const buf = await file.arrayBuffer();
    try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); }
    catch { return new TextDecoder('windows-1252').decode(buf); } // CSV salvo pelo Excel antigo
  }

  let fileMode = 'csv';
  function pickFile(mode) {
    fileMode = mode;
    dom.fileInput.accept = mode === 'json' ? '.json,application/json' : '.csv,.txt,text/csv';
    dom.fileInput.click();
  }
  dom.fileInput.addEventListener('change', async () => {
    const f = dom.fileInput.files[0];
    dom.fileInput.value = '';
    if (!f) return;
    const text = await readFileText(f);
    if (fileMode === 'json') restoreBackup(text); else importCSV(text);
  });

  // ===================== Exemplo e reset =====================
  function loadSample() {
    const { year: y, month: m } = state.ui;
    if (monthEntries().length && !confirm(`${MONTHS[m]} já tem lançamentos. Adicionar os dados de exemplo mesmo assim?`)) return;
    const t = new Date();
    const viewKey = y * 12 + m, curKey = t.getFullYear() * 12 + t.getMonth();
    const isPaid = (d) => viewKey < curKey || (viewKey === curKey && d <= t.getDate());
    const S = [
      { d: 5, desc: 'Salário', cat: 'Salário', pay: 'Transferência', type: 'entrada', v: 5200, fixed: true },
      { d: 5, desc: 'Aluguel', cat: 'Moradia', pay: 'Boleto', v: 1500, fixed: true },
      { d: 7, desc: 'Mercado do mês', cat: 'Mercado', pay: 'Débito', v: 612.47 },
      { d: 8, desc: 'Internet', cat: 'Contas da casa', pay: 'Pix', v: 99.9, fixed: true },
      { d: 10, desc: 'Conta de luz', cat: 'Contas da casa', pay: 'Pix', v: 184.32, fixed: true },
      { d: 10, desc: 'Academia', cat: 'Saúde', pay: 'Crédito', v: 119.9, fixed: true },
      { d: 12, desc: 'Uber', cat: 'Transporte', pay: 'Crédito', v: 27.8 },
      { d: 14, desc: 'iFood', cat: 'Alimentação', pay: 'Crédito', v: 58.9 },
      { d: 15, desc: 'Streaming', cat: 'Assinaturas', pay: 'Crédito', v: 55.9, fixed: true },
      { d: 18, desc: 'Farmácia', cat: 'Saúde', pay: 'Débito', v: 47.2 },
      { d: 20, desc: 'Freela de design', cat: 'Outras receitas', pay: 'Pix', type: 'entrada', v: 850 },
      { d: 21, desc: 'Cinema', cat: 'Lazer', pay: 'Crédito', v: 64 },
      { d: 22, desc: 'Combustível', cat: 'Transporte', pay: 'Débito', v: 210 },
      { d: 25, desc: 'Feira', cat: 'Mercado', pay: 'Dinheiro', v: 86.5 },
      { d: 28, desc: 'Curso online (1/2)', cat: 'Educação', pay: 'Crédito', v: 89.9, f: '=179,80/2' },
    ];
    for (const s of S) {
      const d = Math.min(s.d, daysIn(y, m));
      state.entries.push({
        id: uid(), date: ymd(y, m, d), desc: s.desc, category: findOrCreateCategory(s.cat).id, payment: s.pay,
        type: s.type || 'saida', amount: s.v, formula: s.f || '', paid: isPaid(d), fixed: !!s.fixed,
      });
    }
    for (const [name, b] of [['Mercado', 800], ['Alimentação', 250], ['Transporte', 200], ['Lazer', 250]]) {
      const c = findOrCreateCategory(name);
      if (!c.budget) c.budget = b;
    }
    save();
    renderAll();
    toast('Exemplo carregado. Edite ou apague as linhas à vontade.');
  }

  function resetAll() {
    if (!confirm('Apagar TODOS os lançamentos e categorias salvos neste navegador?\n\nIsso não pode ser desfeito. Se quiser, cancele e faça antes um backup em Arquivo → Salvar backup.')) return;
    const ui = state.ui;
    state = defaultState();
    state.ui = ui;
    saveNow();
    renderAll();
    toast('Todos os dados foram apagados.');
  }

  function runCommand(cmd) {
    const { year: y, month: m } = state.ui;
    switch (cmd) {
      case 'add-saida': openQuickAdd('saida'); break;
      case 'alerts': openAlerts(); break;
      case 'filtro-pend': dom.quickFilter.value = 'pend'; renderMonth(); break;
      case 'add-entrada': openQuickAdd('entrada'); break;
      case 'fixos': copyFixed(); break;
      case 'export-month': {
        const list = monthEntries();
        if (!list.length) { toast('Este mês não tem lançamentos para exportar.'); break; }
        download(`tabgasto-${monthKey(y, m)}.csv`, toCSV(list), 'text/csv;charset=utf-8');
        break;
      }
      case 'export-year': {
        const list = state.entries.filter((e) => e.date.startsWith(`${y}-`)).sort((a, b) => a.date.localeCompare(b.date));
        if (!list.length) { toast(`${y} não tem lançamentos para exportar.`); break; }
        download(`tabgasto-${y}.csv`, toCSV(list), 'text/csv;charset=utf-8');
        break;
      }
      case 'import-csv': pickFile('csv'); break;
      case 'backup': backup(); break;
      case 'restore': pickFile('json'); break;
      case 'sample':
        if (state.ui.view !== 'month') { state.ui.view = 'month'; renderAll(); }
        loadSample();
        break;
      case 'reset': resetAll(); break;
      default: break;
    }
  }

  document.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-cmd]');
    if (b) { dom.fileMenu.open = false; runCommand(b.dataset.cmd); return; }
    if (dom.fileMenu.open && !dom.fileMenu.contains(ev.target)) dom.fileMenu.open = false;
  });
  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && dom.fileMenu.open) { dom.fileMenu.open = false; $('summary', dom.fileMenu).focus(); }
  });

  // ===================== Aviso flutuante =====================
  let toastTimer = 0;
  function toast(msg, opts = {}) {
    const t = dom.toast;
    const actions = opts.actions || (opts.action ? [{ label: opts.action, onAction: opts.onAction }] : []);
    t.innerHTML = `<span>${esc(msg)}</span>${actions.map((a, i) => `<button type="button" data-i="${i}">${esc(a.label)}</button>`).join('')}`;
    $$('button', t).forEach((b) => b.addEventListener('click', () => { hideToast(); actions[+b.dataset.i].onAction(); }));
    // Como "popover", o aviso fica por cima até dos painéis abertos.
    if (t.showPopover) { if (t.matches(':popover-open')) t.hidePopover(); t.showPopover(); }
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(hideToast, actions.length ? 8000 : 3800);
  }
  function hideToast() {
    const t = dom.toast;
    t.classList.remove('show');
    setTimeout(() => { if (!t.classList.contains('show') && t.matches?.(':popover-open')) t.hidePopover(); }, 220);
  }

  // ===================== Início =====================
  renderAll();
  refreshAlerts();

  // Confere os avisos ao voltar para o app e a cada 15 minutos com ele aberto.
  let lastDay = todayStr();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    if (todayStr() !== lastDay) { lastDay = todayStr(); renderAll(); }
    refreshAlerts();
  });
  setInterval(() => {
    if (todayStr() !== lastDay) { lastDay = todayStr(); renderAll(); }
    refreshAlerts();
  }, 15 * 60 * 1000);
  // Tocar numa notificação abre a central de avisos.
  navigator.serviceWorker?.addEventListener('message', (ev) => { if (ev.data?.type === 'abrir-avisos') openAlerts(); });
  if (location.hash === '#avisos') { history.replaceState(null, '', location.pathname + location.search); openAlerts(); }

  // App instalável (iPhone: Compartilhar → Adicionar à Tela de Início) e funcionando offline.
  const local = ['localhost', '127.0.0.1'].includes(location.hostname);
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || local)) {
    window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => { /* sem offline */ }));
  }
})();
