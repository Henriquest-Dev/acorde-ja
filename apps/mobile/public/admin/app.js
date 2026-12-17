// offly · painel de administrador.
// Sem frameworks e sem innerHTML com dados: tudo é criado com textContent.
// A sessão fica só neste separador (sessionStorage) e termina após 30 min parado.
// Toda a autorização acontece no servidor (Edge Function `admin`): admin_users + 2FA.
(function () {
  'use strict';

  var SUPABASE_URL = 'https://ecqtiefjnpeqmwjuldre.supabase.co';
  var SUPABASE_KEY = 'sb_publishable_YLcY5M-DFGqDqbX7x66SOQ_r5Pb7IrT';
  var FN = 'admin';
  var IDLE_MS = 30 * 60 * 1000;

  var PLANS = {
    offly_monthly: 'offly · Mensal',
    offly_pro_monthly: 'Pro · Mensal',
    offly_pro_yearly: 'Pro · Anual',
    offly_pro_ai_monthly: 'Pro + IA · Mensal',
    offly_pro_ai_yearly: 'Pro + IA · Anual',
    offly_family_yearly: 'Família · Anual',
  };
  var STATUS = {
    active: ['Ativa', 'b-ok'],
    canceled: ['Cancelada', 'b-warn'],
    expired: ['Expirada', 'b-dim'],
    refunded: ['Reembolsada', 'b-bad'],
  };

  var sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: { storage: window.sessionStorage, storageKey: 'offly-admin', persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
  });

  var app = document.getElementById('app');
  var state = { me: null, view: 'overview', overview: null, subs: { search: '', status: 'access', page: 0, data: null } };
  var lastActivity = Date.now();

  // ---------- utilitários ----------
  function h(tag, attrs) {
    var el = document.createElement(tag);
    if (attrs) {
      for (var k in attrs) {
        var v = attrs[k];
        if (v == null || v === false) continue;
        if (k === 'class') el.className = v;
        else if (k === 'text') el.textContent = v;
        else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
        else el.setAttribute(k, v === true ? '' : String(v));
      }
    }
    for (var i = 2; i < arguments.length; i++) append(el, arguments[i]);
    return el;
  }
  function append(el, c) {
    if (c == null || c === false) return;
    if (Array.isArray(c)) return c.forEach(function (x) { append(el, x); });
    el.appendChild(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  function mount(node) { app.replaceChildren(node); }
  function money(n, cur) {
    if (n == null || isNaN(n)) return '—';
    return new Intl.NumberFormat('pt-PT', { style: 'currency', currency: cur || 'USD' }).format(n);
  }
  function int(n) { return new Intl.NumberFormat('pt-PT').format(n || 0); }
  function date(s, withTime) {
    if (!s) return '—';
    var d = new Date(s);
    if (isNaN(d)) return '—';
    return d.toLocaleDateString('pt-PT', { day: '2-digit', month: 'short', year: 'numeric' }) +
      (withTime ? ' ' + d.toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' }) : '');
  }
  function rel(s) {
    if (!s) return '';
    var diff = (new Date(s) - Date.now()) / 86400000;
    var days = Math.round(Math.abs(diff));
    if (days === 0) return 'hoje';
    return diff > 0 ? 'daqui a ' + days + ' d' : 'há ' + days + ' d';
  }
  function badge(status) {
    var s = STATUS[status] || [status || '—', 'b-dim'];
    return h('span', { class: 'badge ' + s[1], text: s[0] });
  }
  function toast(msg) {
    var t = h('div', { class: 'toast', role: 'status', text: msg });
    document.body.appendChild(t);
    setTimeout(function () { t.remove(); }, 2600);
  }
  function table(cols, rows, onRow) {
    if (!rows.length) return h('div', { class: 'table-wrap' }, h('div', { class: 'empty', text: 'Sem dados ainda.' }));
    return h('div', { class: 'table-wrap' },
      h('table', null,
        h('thead', null, h('tr', null, cols.map(function (c) { return h('th', { text: c[0] }); }))),
        h('tbody', null, rows.map(function (r) {
          return h('tr', onRow ? { class: 'click', tabindex: 0, onclick: function () { onRow(r); }, onkeydown: function (e) { if (e.key === 'Enter') onRow(r); } } : null,
            cols.map(function (c) { return h('td', null, c[1](r)); }));
        }))));
  }

  // ---------- API ----------
  async function api(action, extra) {
    lastActivity = Date.now();
    var res = await sb.functions.invoke(FN, { body: Object.assign({ action: action }, extra || {}) });
    if (!res.error) return res.data;
    var code = 'network';
    try {
      var body = await res.error.context.json();
      code = body.error || code;
    } catch (e) { /* sem corpo */ }
    if (code === 'unauthorized') { await signOut('A sessão terminou. Entra outra vez.'); }
    else if (code === 'mfa_required') { await afterPassword(); }
    else if (code === 'forbidden') { await signOut('Esta conta não tem acesso ao painel.'); }
    var err = new Error(code);
    err.code = code;
    throw err;
  }

  // ---------- login ----------
  function authCard(title, text, body) {
    return h('div', { class: 'auth' },
      h('div', { class: 'auth-card' },
        h('div', { class: 'brand' }, h('span', { class: 'brand-dot', text: 'o' }), 'offly', h('small', { text: 'Administração' })),
        h('h1', { text: title }),
        h('p', { text: text }),
        body));
  }

  function showLogin(message) {
    var email = h('input', { class: 'input', type: 'email', autocomplete: 'username', required: true, id: 'email' });
    var pass = h('input', { class: 'input', type: 'password', autocomplete: 'current-password', required: true, id: 'pass' });
    var err = h('div', { class: 'error', role: 'alert', text: message || '' });
    var btn = h('button', { class: 'btn btn-primary btn-block', type: 'submit', text: 'Entrar' });
    var form = h('form', { novalidate: true, onsubmit: async function (e) {
      e.preventDefault();
      err.textContent = '';
      if (!email.value || !pass.value) { err.textContent = 'Preenche o email e a palavra-passe.'; return; }
      btn.disabled = true;
      btn.textContent = 'A entrar…';
      var r = await sb.auth.signInWithPassword({ email: email.value.trim(), password: pass.value });
      pass.value = '';
      btn.disabled = false;
      btn.textContent = 'Entrar';
      if (r.error) { err.textContent = 'Email ou palavra-passe errados.'; return; }
      await afterPassword();
    } },
      h('div', { class: 'field' }, h('label', { for: 'email', text: 'Email' }), email),
      h('div', { class: 'field' }, h('label', { for: 'pass', text: 'Palavra-passe' }), pass),
      err, btn);
    mount(authCard('Entrar no painel', 'Usa a conta offly de administrador.', form));
    email.focus();
  }

  function codeForm(onCode, label) {
    var code = h('input', { class: 'input code-input', inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: 6, pattern: '[0-9]*', id: 'code' });
    var err = h('div', { class: 'error', role: 'alert' });
    var btn = h('button', { class: 'btn btn-primary btn-block', type: 'submit', text: label || 'Confirmar' });
    var form = h('form', { novalidate: true, onsubmit: async function (e) {
      e.preventDefault();
      var v = code.value.replace(/\D/g, '');
      if (v.length !== 6) { err.textContent = 'O código tem 6 números.'; return; }
      btn.disabled = true;
      var ok = await onCode(v).catch(function () { return false; });
      btn.disabled = false;
      if (!ok) { err.textContent = 'Código errado ou expirado. Tenta o código seguinte.'; code.value = ''; code.focus(); }
    } },
      h('div', { class: 'field' }, h('label', { for: 'code', text: 'Código de 6 números' }), code),
      err, btn,
      h('button', { class: 'btn btn-ghost btn-block', type: 'button', text: 'Sair', onclick: function () { signOut(); }, style: null }));
    setTimeout(function () { code.focus(); }, 0);
    return form;
  }

  async function afterPassword() {
    var aal = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
    if (aal.data && aal.data.currentLevel === 'aal2') return enterApp();
    var f = await sb.auth.mfa.listFactors();
    var all = (f.data && f.data.all) || [];
    var verified = all.filter(function (x) { return x.factor_type === 'totp' && x.status === 'verified'; })[0];
    if (verified) {
      mount(authCard('Verificação em 2 passos', 'Abre a app de autenticação (Google Authenticator, Microsoft Authenticator, Authy…) e escreve o código do offly.',
        codeForm(async function (code) {
          var r = await sb.auth.mfa.challengeAndVerify({ factorId: verified.id, code: code });
          if (r.error) return false;
          await enterApp();
          return true;
        })));
      return;
    }
    // Primeira vez: ativar a verificação em 2 passos.
    for (var i = 0; i < all.length; i++) {
      if (all[i].status === 'unverified') await sb.auth.mfa.unenroll({ factorId: all[i].id });
    }
    var en = await sb.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'offly admin', issuer: 'offly' });
    if (en.error) { await signOut('Não foi possível ativar a verificação em 2 passos: ' + en.error.message); return; }
    var qr = en.data.totp.qr_code;
    var src = qr.indexOf('data:') === 0 ? qr : 'data:image/svg+xml;utf8,' + encodeURIComponent(qr);
    mount(authCard('Ativar verificação em 2 passos', 'Obrigatório para o painel. Na app de autenticação, lê este QR code (ou escreve a chave). Depois escreve o código de 6 números.',
      h('div', null,
        h('div', { class: 'qr' }, h('img', { src: src, alt: 'QR code da verificação em 2 passos' })),
        h('div', { class: 'secret mono', text: en.data.totp.secret }),
        codeForm(async function (code) {
          var r = await sb.auth.mfa.challengeAndVerify({ factorId: en.data.id, code: code });
          if (r.error) return false;
          await enterApp();
          return true;
        }, 'Ativar e entrar'))));
  }

  async function signOut(message) {
    state.me = null;
    state.overview = null;
    state.subs.data = null;
    try { await sb.auth.signOut(); } catch (e) { /* já sem sessão */ }
    showLogin(message);
  }

  // ---------- app ----------
  async function enterApp() {
    mount(h('div', { class: 'loading', text: 'A abrir o painel…' }));
    try {
      state.me = await api('me');
    } catch (e) {
      if (e.code === 'network' || e.code === 'internal') showLogin('Sem ligação ao servidor. Tenta de novo.');
      return;
    }
    renderShell();
  }

  var VIEWS = [
    ['overview', 'Visão geral'],
    ['subs', 'Assinaturas'],
    ['users', 'Utilizadores'],
    ['payments', 'Pagamentos'],
    ['events', 'Eventos'],
    ['audit', 'Acessos'],
  ];
  var content;

  function renderShell() {
    content = h('section', { class: 'content' });
    var nav = h('nav', { class: 'nav', 'aria-label': 'Secções' }, VIEWS.map(function (v) {
      return h('button', { type: 'button', 'aria-current': state.view === v[0] ? 'page' : null, text: v[1], onclick: function () { go(v[0]); } });
    }));
    mount(h('div', { class: 'shell' },
      h('aside', { class: 'side' },
        h('div', { class: 'brand' }, h('span', { class: 'brand-dot', text: 'o' }), 'offly', h('small', { text: 'Admin' })),
        nav,
        h('div', { class: 'side-foot' },
          h('div', { class: 'who-am-i muted', text: state.me.email + ' · ' + state.me.role }),
          h('button', { class: 'btn', type: 'button', text: 'Sair', onclick: function () { signOut(); } }))),
      content));
    go(state.view);
  }

  function go(view) {
    state.view = view;
    document.querySelectorAll('.nav button').forEach(function (b, i) {
      if (VIEWS[i][0] === view) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
    ({ overview: viewOverview, subs: viewSubs, users: viewUsers, payments: viewPayments, events: viewEvents, audit: viewAudit })[view]();
  }

  function header(title, sub, tools) {
    return h('div', { class: 'head' }, h('div', null, h('h2', { text: title }), sub ? h('div', { class: 'sub', text: sub }) : null), h('div', { class: 'toolbar' }, tools));
  }
  function refreshBtn(fn) { return h('button', { class: 'btn', type: 'button', text: 'Atualizar', onclick: fn }); }
  function failed(e) { content.replaceChildren(h('div', { class: 'empty', text: 'Não foi possível carregar (' + (e.code || e.message) + ').' })); }

  // Visão geral
  async function loadOverview(force) {
    if (!state.overview || force) state.overview = await api('overview');
    return state.overview;
  }
  async function viewOverview(force) {
    content.replaceChildren(h('div', { class: 'loading', text: 'A carregar…' }));
    var d;
    try { d = await loadOverview(force === true); } catch (e) { return failed(e); }
    var s = d.stats, p = d.paypal;
    function kpi(label, value, note) {
      return h('div', { class: 'card' }, h('div', { class: 'kpi-label', text: label }), h('div', { class: 'kpi-value num', text: value }), note ? h('div', { class: 'kpi-note', text: note }) : null);
    }
    var max = Math.max.apply(null, Object.values(s.by_product || {}).concat([1]));
    content.replaceChildren(
      header('Visão geral', 'Atualizado ' + date(s.generated_at, true), refreshBtn(function () { viewOverview(true); })),
      h('div', { class: 'kpis' },
        kpi('Assinantes com acesso', int(s.subs_with_access), int(s.subs_paying) + ' a pagar · ' + int(s.subs_trial) + ' em teste'),
        kpi('Receita mensal recorrente', money(s.mrr), 'MRR estimado das assinaturas ativas'),
        kpi('Recebido no PayPal (30 dias)', p ? money(p.revenue_30d) : '—', p ? int(p.payments_30d) + ' pagamentos · líquido ' + money(p.net_30d) : 'PayPal indisponível'),
        kpi('Utilizadores', int(s.users_total), '+' + int(s.users_7d) + ' em 7 dias · +' + int(s.users_30d) + ' em 30 dias')),
      h('div', { class: 'kpis' },
        kpi('Vão renovar', int(s.subs_renewing)),
        kpi('Canceladas', int(s.subs_canceled), 'mantêm acesso até ao fim do período'),
        kpi('Expiradas', int(s.subs_expired)),
        kpi('Reembolsadas', int(s.subs_refunded), int(s.checkouts_30d) + ' checkouts iniciados em 30 dias')),
      h('div', { class: 'grid-2' },
        h('div', { class: 'card' },
          h('h3', { text: 'Últimos 30 dias' }),
          h('div', { class: 'legend' }, h('span', null, h('i', { style: null, class: 'lg-a' }), 'Novas contas'), h('span', null, h('i', { class: 'lg-b' }), 'Novas assinaturas')),
          chart(s.series || [])),
        h('div', { class: 'card' },
          h('h3', { text: 'Por plano (com acesso)' }),
          Object.keys(PLANS).map(function (k) {
            var n = (s.by_product || {})[k] || 0;
            var bar = h('div', { class: 'bar' }, h('span'));
            bar.firstChild.style.width = Math.round((n / max) * 100) + '%';
            return h('div', { class: 'bar-row' }, h('span', { text: PLANS[k] }), h('span', { class: 'num', text: int(n) }), bar);
          }))),
      h('div', { class: 'card' }, h('h3', { text: 'Pagamentos recentes (PayPal)' }), paymentsTable(p ? p.recent.slice(0, 8) : [])));
  }

  function chart(series) {
    var NS = 'http://www.w3.org/2000/svg';
    var W = 600, H = 180, pad = 18, n = series.length || 1;
    var max = Math.max(1, Math.max.apply(null, series.map(function (x) { return Math.max(x.signups, x.subs); })));
    var svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
    svg.setAttribute('class', 'chart');
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', 'Novas contas e assinaturas por dia');
    var bw = (W - pad) / n;
    series.forEach(function (x, i) {
      [['signups', '#5c5c5c', 0], ['subs', '#ffffff', 1]].forEach(function (k) {
        var v = x[k[0]];
        var bh = Math.max(v ? 2 : 0, ((H - pad) * v) / max);
        var r = document.createElementNS(NS, 'rect');
        r.setAttribute('x', String(i * bw + k[2] * (bw * 0.4) + bw * 0.1));
        r.setAttribute('y', String(H - pad - bh));
        r.setAttribute('width', String(bw * 0.36));
        r.setAttribute('height', String(bh));
        r.setAttribute('rx', '2');
        r.setAttribute('fill', k[1]);
        var t = document.createElementNS(NS, 'title');
        t.textContent = date(x.day) + ': ' + v + (k[0] === 'subs' ? ' assinaturas' : ' contas');
        r.appendChild(t);
        svg.appendChild(r);
      });
    });
    [0, n - 1].forEach(function (i) {
      if (!series[i]) return;
      var t = document.createElementNS(NS, 'text');
      t.setAttribute('x', String(i === 0 ? 0 : W));
      t.setAttribute('y', String(H - 2));
      t.setAttribute('fill', '#8a8a8a');
      t.setAttribute('font-size', '11');
      t.setAttribute('text-anchor', i === 0 ? 'start' : 'end');
      t.textContent = date(series[i].day);
      svg.appendChild(t);
    });
    return svg;
  }

  function paymentsTable(rows) {
    return table([
      ['Data', function (r) { return date(r.time, true); }],
      ['Estado', function (r) { return h('span', { class: 'badge ' + (r.status === 'COMPLETED' ? 'b-ok' : r.status === 'REFUNDED' || r.status === 'PARTIALLY_REFUNDED' ? 'b-bad' : 'b-warn'), text: r.status }); }],
      ['Bruto', function (r) { return h('span', { class: 'num', text: money(r.gross, r.currency) }); }],
      ['Taxa', function (r) { return h('span', { class: 'num muted', text: money(r.fee, r.currency) }); }],
      ['Líquido', function (r) { return h('span', { class: 'num', text: money(r.net, r.currency) }); }],
      ['Pagador', function (r) { return r.payer_email || '—'; }],
      ['Assinatura PayPal', function (r) { return h('span', { class: 'mono', text: r.subscription_id }); }],
    ], rows || []);
  }

  // Assinaturas
  async function viewSubs() {
    var f = state.subs;
    var search = h('input', { class: 'input', type: 'search', placeholder: 'Email, nome ou I-…', value: f.search, 'aria-label': 'Pesquisar', style: null });
    search.style.width = '240px';
    var status = h('select', { class: 'input', 'aria-label': 'Estado', onchange: function () { f.status = status.value; f.page = 0; loadSubs(); } },
      [['access', 'Com acesso'], ['', 'Todas'], ['active', 'Ativas'], ['canceled', 'Canceladas'], ['expired', 'Expiradas'], ['refunded', 'Reembolsadas']].map(function (o) {
        return h('option', { value: o[0], selected: f.status === o[0], text: o[1] });
      }));
    status.style.width = '160px';
    var timer;
    search.addEventListener('input', function () {
      clearTimeout(timer);
      timer = setTimeout(function () { f.search = search.value.trim(); f.page = 0; loadSubs(); }, 350);
    });
    var list = h('div', null, h('div', { class: 'loading', text: 'A carregar…' }));
    content.replaceChildren(header('Assinaturas', 'Clica numa linha para ver os pagamentos no PayPal.', [search, status, refreshBtn(loadSubs)]), list);

    async function loadSubs() {
      list.replaceChildren(h('div', { class: 'loading', text: 'A carregar…' }));
      var d;
      try { d = await api('subscriptions', { search: f.search, status: f.status, page: f.page }); } catch (e) { list.replaceChildren(h('div', { class: 'empty', text: 'Não foi possível carregar (' + e.code + ').' })); return; }
      f.data = d;
      var pages = Math.max(1, Math.ceil(d.total / 50));
      list.replaceChildren(
        table([
          ['Cliente', function (r) { return h('div', { class: 'who' }, h('b', { text: r.display_name || r.email }), r.display_name ? h('span', { class: 'muted', text: r.email }) : null); }],
          ['Plano', function (r) { return PLANS[r.product_id] || r.product_id; }],
          ['Estado', function (r) { return [badge(r.status), r.in_trial && r.has_access ? h('span', { class: 'badge b-info', text: 'Em teste', style: null }) : null]; }],
          ['Acesso até', function (r) { return h('span', null, date(r.current_period_end), ' ', h('span', { class: 'dim', text: rel(r.current_period_end) })); }],
          ['Assinou em', function (r) { return date(r.created_at); }],
          ['Renova', function (r) { return r.auto_renew ? 'Sim' : 'Não'; }],
          ['País', function (r) { return r.country || '—'; }],
        ], d.rows, function (r) { openSub(r.id); }),
        h('div', { class: 'pager' },
          h('span', { text: int(d.total) + ' assinaturas' }),
          h('div', { class: 'toolbar' },
            h('button', { class: 'btn', type: 'button', text: 'Anterior', disabled: f.page === 0, onclick: function () { f.page--; loadSubs(); } }),
            h('span', { class: 'muted', text: 'Página ' + (f.page + 1) + ' de ' + pages, style: null }),
            h('button', { class: 'btn', type: 'button', text: 'Seguinte', disabled: f.page + 1 >= pages, onclick: function () { f.page++; loadSubs(); } }))));
    }
    loadSubs();
  }

  async function openSub(id) {
    var overlay = h('div', { class: 'overlay', onclick: close });
    var drawer = h('aside', { class: 'drawer', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Detalhes da assinatura' }, h('div', { class: 'loading', text: 'A ler o PayPal…' }));
    function close() { overlay.remove(); drawer.remove(); document.removeEventListener('keydown', onKey); }
    function onKey(e) { if (e.key === 'Escape') close(); }
    document.addEventListener('keydown', onKey);
    document.body.append(overlay, drawer);
    var d;
    try { d = await api('subscription', { id: id }); } catch (e) { drawer.replaceChildren(h('div', { class: 'empty', text: 'Não foi possível carregar (' + e.code + ').' })); return; }
    var s = d.subscription, pp = d.paypal;
    function dl(pairs) {
      return h('dl', { class: 'dl' }, pairs.filter(Boolean).map(function (p) { return [h('dt', { text: p[0] }), h('dd', null, p[1])]; }));
    }
    var resync = state.me.role === 'owner' && s.store === 'paypal'
      ? h('button', { class: 'btn', type: 'button', text: 'Ressincronizar com o PayPal', onclick: async function () {
          resync.disabled = true;
          try {
            var r = await api('resync', { id: id });
            toast('Resultado: ' + r.result);
            close();
            state.overview = null;
            openSub(id);
          } catch (e) { toast('Falhou: ' + e.code); resync.disabled = false; }
        } })
      : null;
    drawer.replaceChildren(
      h('div', { class: 'drawer-head' },
        h('div', null, h('h3', { text: s.display_name || s.email }), h('div', { class: 'muted', text: s.email })),
        h('button', { class: 'btn', type: 'button', text: 'Fechar', onclick: close })),
      dl([
        ['Plano', PLANS[s.product_id] || s.product_id],
        ['Estado no offly', badge(s.status)],
        ['Acesso até', date(s.current_period_end, true) + ' (' + rel(s.current_period_end) + ')'],
        ['Assinou em', date(s.created_at, true)],
        ['Atualizado', date(s.updated_at, true)],
        ['Conta criada', date(s.user_created_at)],
        ['Último login', date(s.last_sign_in_at, true)],
        ['País', s.country || '—'],
        ['ID PayPal', h('span', { class: 'mono', text: s.original_transaction_id || '—' })],
      ]),
      h('div', { class: 'section-title', text: 'No PayPal agora' }),
      pp && !pp.error
        ? dl([
            ['Estado', h('span', { class: 'badge ' + (pp.status === 'ACTIVE' ? 'b-ok' : pp.status === 'CANCELLED' ? 'b-warn' : 'b-bad'), text: pp.status })],
            ['Início', date(pp.start_time, true)],
            ['Próxima cobrança', pp.next_billing_time ? date(pp.next_billing_time, true) + ' (' + rel(pp.next_billing_time) + ')' : '—'],
            ['Último pagamento', pp.last_payment ? money(Number(pp.last_payment.amount && pp.last_payment.amount.value), pp.last_payment.amount && pp.last_payment.amount.currency_code) + ' · ' + date(pp.last_payment.time, true) : '—'],
            ['Pagamentos falhados', String(pp.failed_payments_count || 0)],
            ['Pagador', (pp.payer_name || '—') + (pp.payer_email ? ' · ' + pp.payer_email : '')],
          ])
        : h('p', { class: 'muted', text: pp && pp.error === 'not_found' ? 'Esta assinatura não existe no PayPal.' : pp && pp.error ? 'O PayPal não respondeu. Tenta mais tarde.' : 'Sem dados do PayPal.' }),
      resync,
      h('div', { class: 'section-title', text: 'Pagamentos' }),
      paymentsTable(d.payments || []),
      h('div', { class: 'section-title', text: 'Acessos ativos' }),
      table([
        ['Acesso', function (r) { return r.entitlement; }],
        ['Expira', function (r) { return r.expires_at ? date(r.expires_at, true) : 'Nunca'; }],
      ], d.entitlements || []),
      h('div', { class: 'section-title', text: 'Eventos de pagamento desta conta' }),
      eventsTable(d.events || [], false));
  }

  function eventsTable(rows, withEmail) {
    var cols = [
      ['Quando', function (r) { return date(r.received_at, true); }],
      ['Origem', function (r) { var src = String(r.id || '').split(':')[0]; return { confirm: 'App (confirmação)', sync: 'App (restaurar)', admin: 'Painel', webhook: 'PayPal (aviso)' }[src] || (r.id && r.id.indexOf('WH-') === 0 ? 'PayPal (aviso)' : src); }],
      ['Estado', function (r) { return badge(r.type); }],
      ['Motivo', function (r) { return (r.payload && (r.payload.reason || r.payload.event_type)) || '—'; }],
      ['PayPal', function (r) { return h('span', { class: 'mono', text: (r.payload && r.payload.status) || '—' }); }],
    ];
    if (withEmail) cols.splice(1, 0, ['Conta', function (r) { return r.email || '—'; }]);
    return table(cols, rows);
  }

  // Utilizadores: ver, bloquear, desbloquear e apagar contas.
  var usersState = { search: '', filter: '', page: 0 };
  async function viewUsers() {
    var f = usersState;
    var search = h('input', { class: 'input', type: 'search', placeholder: 'Email ou nome', value: f.search, 'aria-label': 'Pesquisar' });
    search.style.width = '240px';
    var filter = h('select', { class: 'input', 'aria-label': 'Filtro', onchange: function () { f.filter = filter.value; f.page = 0; load(); } },
      [['', 'Todas as contas'], ['paying', 'Com plano pago'], ['free', 'Grátis'], ['banned', 'Bloqueadas'], ['admins', 'Administradores']].map(function (o) {
        return h('option', { value: o[0], selected: f.filter === o[0], text: o[1] });
      }));
    filter.style.width = '180px';
    var timer;
    search.addEventListener('input', function () {
      clearTimeout(timer);
      timer = setTimeout(function () { f.search = search.value.trim(); f.page = 0; load(); }, 350);
    });
    var list = h('div', null, h('div', { class: 'loading', text: 'A carregar…' }));
    content.replaceChildren(header('Utilizadores', 'Todas as contas do offly. Bloquear impede de entrar; apagar elimina a conta e cancela as assinaturas no PayPal.', [search, filter, refreshBtn(load)]), list);

    async function load() {
      list.replaceChildren(h('div', { class: 'loading', text: 'A carregar…' }));
      var d;
      try { d = await api('users', { search: f.search, filter: f.filter, page: f.page }); } catch (e) { list.replaceChildren(h('div', { class: 'empty', text: 'Não foi possível carregar (' + e.code + ').' })); return; }
      var pages = Math.max(1, Math.ceil(d.total / 50));
      var owner = state.me.role === 'owner';
      list.replaceChildren(
        table([
          ['Nome', function (r) { return h('div', { class: 'who' }, h('b', { text: r.display_name || '(sem nome)' }), h('span', { class: 'muted', text: r.email })); }],
          ['Plano', function (r) { return r.plan ? PLANS[r.plan] || r.plan : h('span', { class: 'muted', text: 'Grátis' }); }],
          ['Estado', function (r) {
            return [
              r.banned ? h('span', { class: 'badge b-bad', text: 'Bloqueada' }) : h('span', { class: 'badge b-ok', text: 'Ativa' }),
              r.admin_role ? h('span', { class: 'badge b-info', text: 'Admin · ' + r.admin_role }) : null,
              r.in_family ? h('span', { class: 'badge b-dim', text: 'Família' }) : null,
            ];
          }],
          ['Criada', function (r) { return date(r.created_at); }],
          ['Último login', function (r) { return r.last_sign_in_at ? date(r.last_sign_in_at, true) : '—'; }],
          ['País', function (r) { return r.country || '—'; }],
          ['Ações', function (r) {
            if (!owner || r.admin_role || r.id === state.me.id) return h('span', { class: 'dim', text: '—' });
            return h('div', { class: 'toolbar' },
              r.banned
                ? h('button', { class: 'btn btn-sm', type: 'button', text: 'Desbloquear', onclick: function () { userAction('user_unblock', r, load); } })
                : h('button', { class: 'btn btn-sm', type: 'button', text: 'Bloquear', onclick: function () { userAction('user_block', r, load); } }),
              h('button', { class: 'btn btn-sm btn-danger', type: 'button', text: 'Apagar', onclick: function () { userAction('user_delete', r, load); } }));
          }],
        ], d.rows),
        h('div', { class: 'pager' },
          h('span', { text: int(d.total) + ' contas' }),
          h('div', { class: 'toolbar' },
            h('button', { class: 'btn', type: 'button', text: 'Anterior', disabled: f.page === 0, onclick: function () { f.page--; load(); } }),
            h('span', { class: 'muted', text: 'Página ' + (f.page + 1) + ' de ' + pages }),
            h('button', { class: 'btn', type: 'button', text: 'Seguinte', disabled: f.page + 1 >= pages, onclick: function () { f.page++; load(); } }))));
    }
    load();
  }

  var ACTIONS = {
    user_block: ['Bloquear conta', 'A pessoa deixa de conseguir entrar no offly (app e site). As assinaturas no PayPal não são canceladas. Podes desbloquear depois.', 'Bloquear'],
    user_unblock: ['Desbloquear conta', 'A pessoa volta a conseguir entrar.', 'Desbloquear'],
    user_delete: ['Apagar conta', 'Apaga a conta e todos os dados dela para sempre. As assinaturas ativas no PayPal são canceladas primeiro, para não continuar a cobrar. Não se pode desfazer.', 'Apagar para sempre'],
  };
  var ERRORS = {
    confirmation_mismatch: 'O email escrito não é o desta conta.',
    cannot_target_self: 'Não podes fazer isto à tua própria conta.',
    cannot_target_admin: 'Não podes fazer isto a um administrador.',
    paypal_cancel_failed: 'O PayPal não cancelou a assinatura. A conta não foi apagada; tenta outra vez.',
    paypal_unavailable: 'O PayPal não respondeu. A conta não foi apagada; tenta outra vez.',
    forbidden: 'Só o administrador principal (owner) pode fazer isto.',
  };

  function userAction(action, r, done) {
    var a = ACTIONS[action];
    var needsConfirm = action !== 'user_unblock';
    var input = needsConfirm ? h('input', { class: 'input', type: 'email', autocomplete: 'off', id: 'confirm', placeholder: r.email }) : null;
    var err = h('div', { class: 'error', role: 'alert' });
    var go = h('button', { class: 'btn ' + (action === 'user_delete' ? 'btn-danger-solid' : 'btn-primary'), type: 'submit', text: a[2] });
    var overlay = h('div', { class: 'overlay' });
    function close() { overlay.remove(); modal.remove(); document.removeEventListener('keydown', onKey); }
    function onKey(e) { if (e.key === 'Escape') close(); }
    var modal = h('form', { class: 'modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': a[0], novalidate: true, onsubmit: async function (e) {
      e.preventDefault();
      err.textContent = '';
      if (needsConfirm && input.value.trim().toLowerCase() !== String(r.email).toLowerCase()) { err.textContent = 'Escreve exatamente o email da conta.'; return; }
      go.disabled = true;
      go.textContent = 'A tratar…';
      try {
        var res = await api(action, { id: r.id, confirm: needsConfirm ? input.value.trim() : undefined });
        close();
        toast(action === 'user_delete' ? 'Conta apagada' + (res.cancelled && res.cancelled.length ? ' · ' + res.cancelled.length + ' assinatura(s) canceladas no PayPal' : '') : action === 'user_block' ? 'Conta bloqueada' : 'Conta desbloqueada');
        state.overview = null;
        done();
      } catch (ex) {
        err.textContent = ERRORS[ex.code] || 'Falhou (' + ex.code + ').';
        go.disabled = false;
        go.textContent = a[2];
      }
    } },
      h('h3', { text: a[0] }),
      h('p', { class: 'muted', text: a[1] }),
      h('div', { class: 'secret' }, h('b', { text: r.display_name || '(sem nome)' }), ' · ', r.email),
      needsConfirm ? h('div', { class: 'field' }, h('label', { for: 'confirm', text: 'Para confirmar, escreve o email da conta' }), input) : null,
      err,
      h('div', { class: 'toolbar modal-actions' }, h('button', { class: 'btn', type: 'button', text: 'Cancelar', onclick: close }), go));
    overlay.addEventListener('click', close);
    document.addEventListener('keydown', onKey);
    document.body.append(overlay, modal);
    (input || go).focus();
  }

  // Pagamentos
  async function viewPayments() {
    content.replaceChildren(h('div', { class: 'loading', text: 'A ler o PayPal…' }));
    var d;
    try { d = await loadOverview(false); } catch (e) { return failed(e); }
    var p = d.paypal;
    content.replaceChildren(
      header('Pagamentos', 'Transações reais no PayPal nos últimos 30 dias.', refreshBtn(function () { state.overview = null; viewPayments(); })),
      p
        ? h('div', { class: 'kpis' },
            h('div', { class: 'card' }, h('div', { class: 'kpi-label', text: 'Bruto' }), h('div', { class: 'kpi-value num', text: money(p.revenue_30d) })),
            h('div', { class: 'card' }, h('div', { class: 'kpi-label', text: 'Taxas PayPal' }), h('div', { class: 'kpi-value num', text: money(p.fees_30d) })),
            h('div', { class: 'card' }, h('div', { class: 'kpi-label', text: 'Líquido' }), h('div', { class: 'kpi-value num', text: money(p.net_30d) })),
            h('div', { class: 'card' }, h('div', { class: 'kpi-label', text: 'Pagamentos' }), h('div', { class: 'kpi-value num', text: int(p.payments_30d) })))
        : h('p', { class: 'muted', text: 'O PayPal não respondeu. Tenta mais tarde.' }),
      paymentsTable(p ? p.recent : []));
  }

  // Eventos
  async function viewEvents() {
    content.replaceChildren(h('div', { class: 'loading', text: 'A carregar…' }));
    try {
      var d = await api('events');
      content.replaceChildren(header('Eventos', 'Avisos do PayPal e confirmações do app, mais recentes primeiro.', refreshBtn(viewEvents)), eventsTable(d.rows || [], true));
    } catch (e) { failed(e); }
  }

  // Acessos ao painel
  async function viewAudit() {
    content.replaceChildren(h('div', { class: 'loading', text: 'A carregar…' }));
    try {
      var d = await api('audit');
      content.replaceChildren(
        header('Acessos ao painel', 'Quem entrou e o que viu. Tentativas sem permissão aparecem como admin.denied.', refreshBtn(viewAudit)),
        table([
          ['Quando', function (r) { return date(r.created_at, true); }],
          ['Conta', function (r) { return r.email || '—'; }],
          ['Ação', function (r) { return h('span', { class: 'mono', text: r.action }); }],
          ['Alvo', function (r) { return h('span', { class: 'mono', text: r.target_id || '—' }); }],
        ], d.rows || []));
    } catch (e) { failed(e); }
  }

  // ---------- inatividade ----------
  ['pointerdown', 'keydown', 'scroll'].forEach(function (ev) {
    window.addEventListener(ev, function () { lastActivity = Date.now(); }, { passive: true });
  });
  setInterval(function () {
    if (state.me && Date.now() - lastActivity > IDLE_MS) signOut('Sessão terminada por inatividade.');
  }, 30000);

  // ---------- arranque ----------
  sb.auth.getSession().then(function (r) {
    if (r.data && r.data.session) afterPassword();
    else showLogin();
  });
})();
