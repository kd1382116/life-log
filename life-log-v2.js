(() => {
  'use strict';

  const KEY = 'life-log-v2';
  const TAB_KEYS = ['home', 'today', 'money', 'plan', 'record', 'lists', 'insight', 'settings'];
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const localDate = (date = new Date()) => {
    const offset = date.getTimezoneOffset() * 60000;
    return new Date(date.getTime() - offset).toISOString().slice(0, 10);
  };
  const today = () => localDate();
  const monthOf = (date) => String(date || '').slice(0, 7);
  const uid = () => window.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const escapeHtml = (value = '') => String(value).replace(/[&<>'"]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' })[char]);
  const yen = (value) => `¥${Number(value || 0).toLocaleString('ja-JP')}`;
  const shortDate = (value) => value ? new Intl.DateTimeFormat('ja-JP', { month: 'numeric', day: 'numeric', weekday: 'short' }).format(new Date(`${value}T00:00:00`)) : '—';
  const fullDate = (value) => value ? new Intl.DateTimeFormat('ja-JP', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'short' }).format(new Date(`${value}T00:00:00`)) : '';

  const emptyState = () => ({
    money: [], tasks: [], plans: [], timeLogs: [], habits: [], notes: [], health: [], subscriptions: [],
    settings: { color: '#2563eb', budget: 0, pin: '' }
  });
  const normalize = (raw) => {
    const base = emptyState();
    if (!raw || typeof raw !== 'object') return base;
    for (const key of ['money', 'tasks', 'plans', 'timeLogs', 'habits', 'notes', 'health', 'subscriptions']) {
      base[key] = Array.isArray(raw[key]) ? raw[key] : [];
    }
    base.settings = { ...base.settings, ...(raw.settings || {}) };
    return base;
  };
  const load = () => {
    try { return normalize(JSON.parse(localStorage.getItem(KEY))); }
    catch { return emptyState(); }
  };
  let state = load();
  let activeTab = TAB_KEYS.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'home';
  let selectedDate = today();
  let taskFilter = 'all';
  let planFilter = 'open';
  let toastTimer;
  let deferredInstallPrompt = null;
  const canUsePwa = location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1';

  const save = () => {
    localStorage.setItem(KEY, JSON.stringify(state));
  };
  const setAccent = () => {
    const color = state.settings.color || '#2563eb';
    document.documentElement.style.setProperty('--accent', color);
    document.documentElement.style.setProperty('--accent-soft', `${color}16`);
    $('#themeColor')?.setAttribute('content', color);
  };
  const notify = (message) => {
    $('.toast')?.remove();
    clearTimeout(toastTimer);
    const element = document.createElement('div');
    element.className = 'toast';
    element.textContent = message;
    document.body.append(element);
    toastTimer = setTimeout(() => element.remove(), 2200);
  };
  const isLocked = () => Boolean(state.settings.pin) && sessionStorage.getItem(`${KEY}:unlocked`) !== 'yes';
  const isDoneOn = (habit, date) => Array.isArray(habit.days) && habit.days.includes(date);
  const find = (collection, id) => state[collection].find(item => item.id === id);
  const remove = (collection, id) => { state[collection] = state[collection].filter(item => item.id !== id); };
  const daysUntil = (date) => Math.round((new Date(`${date}T00:00:00`) - new Date(`${today()}T00:00:00`)) / 86400000);
  const priorityClass = (priority) => priority === '高' ? 'high' : priority === '低' ? 'low' : 'medium';
  const nextDate = (date, repeat) => {
    const result = new Date(`${date}T00:00:00`);
    if (repeat === '毎日') result.setDate(result.getDate() + 1);
    if (repeat === '毎週') result.setDate(result.getDate() + 7);
    if (repeat === '毎月') result.setMonth(result.getMonth() + 1);
    return localDate(result);
  };
  const empty = (label) => `<p class="empty">${escapeHtml(label)}</p>`;
  const button = (label, action, id = '', className = 'ghost-button', extra = '') => `<button type="button" class="${className}" data-action="${action}" ${id ? `data-id="${id}"` : ''} ${extra}>${label}</button>`;

  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    deferredInstallPrompt = event;
    render();
  });
  window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    notify('Life Log をアプリとして追加しました。');
    render();
  });
  window.addEventListener('hashchange', () => {
    const next = location.hash.slice(1);
    if (TAB_KEYS.includes(next) && next !== activeTab) { activeTab = next; render(); }
  });
  if ('serviceWorker' in navigator && canUsePwa) {
    window.addEventListener('load', () => navigator.serviceWorker.register('./life-log-v2-sw.js').catch(() => {}));
  }

  function shell() {
    return `<main class="app">
      <header class="topbar">
        <div class="brand"><div class="brand-mark">✓</div><div><h1>Life Log</h1><span class="date-label">${fullDate(today())}</span></div></div>
        <div class="mini-actions">${button(deferredInstallPrompt ? 'インストール' : 'アプリに追加', 'install', '', 'icon-button')}${button('ロック', 'lock', '', 'icon-button', 'aria-label="画面をロック"')}</div>
      </header>
      <nav class="tabbar" aria-label="メインメニュー">
        ${[['home','ホーム'],['today','今日'],['money','収支'],['plan','予定'],['record','記録'],['lists','リスト'],['insight','分析'],['settings','設定']].map(([key, label]) => `<button type="button" data-tab="${key}" class="${activeTab === key ? 'active' : ''}">${label}</button>`).join('')}
      </nav>
      <section id="page"></section>
    </main>`;
  }

  function homePage() {
    const month = monthOf(today());
    const transactions = state.money.filter(item => monthOf(item.date) === month);
    const expense = transactions.filter(item => item.type === '支出').reduce((sum, item) => sum + Number(item.amount), 0);
    const income = transactions.filter(item => item.type === '収入').reduce((sum, item) => sum + Number(item.amount), 0);
    const todayTasks = state.tasks.filter(item => item.date === today());
    const completed = todayTasks.filter(item => item.done).length;
    const minutes = state.timeLogs.filter(item => item.date === today()).reduce((sum, item) => sum + Number(item.minutes), 0);
    const openPlans = state.plans.filter(item => !item.done).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 5);
    const needAction = openPlans.filter(item => daysUntil(item.date) <= 3);
    const upcomingSubs = state.subscriptions.filter(item => item.active !== false && daysUntil(item.renewal) <= 7 && daysUntil(item.renewal) >= 0).sort((a, b) => a.renewal.localeCompare(b.renewal));
    const budget = Number(state.settings.budget || 0);
    return `<h2 class="page-title">ホーム</h2><p class="page-lead">今日やることと、気を付けたいことを一画面にまとめました。</p>
      <div class="grid metric-grid">
        <article class="metric"><span class="metric-label">今月の支出</span><b class="metric-value">${yen(expense)}</b>${budget ? `<div class="metric-note">予算の${Math.round(expense / budget * 100)}%</div>` : '<div class="metric-note">予算は設定から登録</div>'}</article>
        <article class="metric"><span class="metric-label">今月の収支</span><b class="metric-value ${income - expense >= 0 ? 'positive' : 'negative'}">${yen(income - expense)}</b><div class="metric-note">収入 ${yen(income)}</div></article>
        <article class="metric"><span class="metric-label">今日のタスク</span><b class="metric-value">${completed}/${todayTasks.length}</b><div class="metric-note">完了済み / 登録数</div></article>
        <article class="metric"><span class="metric-label">今日の記録時間</span><b class="metric-value">${Math.floor(minutes / 60)}時間${minutes % 60}分</b><div class="metric-note">時間ログの合計</div></article>
      </div>
      <div class="grid two-col">
        <article class="card"><h3 class="card-title">直近の予定 ${button('追加', 'go-plan', '', 'text-button')}</h3>
          <div class="list">${openPlans.length ? openPlans.map(planItem).join('') : empty('未完了の予定はありません。')}</div>
        </article>
        <article class="card"><h3 class="card-title">確認が必要なこと</h3>
          <div class="list">${[...needAction.map(item => `<div class="item"><span class="pill ${daysUntil(item.date) < 0 ? 'overdue' : 'soon'}">${daysUntil(item.date) < 0 ? '期限超過' : `あと${daysUntil(item.date)}日`}</span><div class="item-main"><div class="item-title">${escapeHtml(item.title)}</div><div class="item-meta">${shortDate(item.date)}</div></div></div>`), ...upcomingSubs.map(item => `<div class="item"><span class="pill soon">更新</span><div class="item-main"><div class="item-title">${escapeHtml(item.name)}</div><div class="item-meta">${shortDate(item.renewal)} ・ ${yen(item.price)}</div></div></div>`)].join('') || empty('期限が近い予定・更新日はありません。')}</div>
        </article>
      </div>
      ${budget ? `<article class="card section-gap"><h3 class="card-title">今月の予算</h3><div class="summary-line"><span>支出 ${yen(expense)} / 予算 ${yen(budget)}</span><b class="${expense > budget ? 'negative' : ''}">${Math.round(expense / budget * 100)}%</b></div><div class="progress ${expense > budget ? 'danger' : ''}"><span style="width:${Math.min(100, expense / budget * 100)}%"></span></div></article>` : ''}`;
  }

  const planItem = (item) => `<div class="item ${item.done ? 'done' : ''}">
    <input class="check" type="checkbox" data-action="toggle-plan" data-id="${item.id}" ${item.done ? 'checked' : ''} aria-label="${escapeHtml(item.title)}を完了">
    <div class="item-main"><div class="item-title"><span class="pill ${priorityClass(item.priority)}">${escapeHtml(item.priority)}</span> ${escapeHtml(item.title)}</div><div class="item-meta"><span>${shortDate(item.date)}</span>${item.repeat !== 'なし' ? `<span>${escapeHtml(item.repeat)}</span>` : ''}${item.note ? `<span>${escapeHtml(item.note)}</span>` : ''}</div></div>
    ${button('削除', 'delete-plan', item.id, 'danger-button')}</div>`;

  function todayPage() {
    const tasks = state.tasks.filter(item => item.date === selectedDate && (taskFilter === 'all' || item.kind === taskFilter)).sort((a, b) => Number(a.done) - Number(b.done));
    const health = state.health.find(item => item.date === selectedDate) || {};
    const habits = state.habits;
    return `<h2 class="page-title">今日の管理</h2><p class="page-lead">タスク、買い物、習慣、体調を日付ごとに記録できます。</p>
      <div class="date-switcher"><button type="button" data-action="previous-day" aria-label="前日">‹</button><input type="date" id="selectedDate" value="${selectedDate}"><button type="button" data-action="next-day" aria-label="翌日">›</button><button type="button" data-action="today" class="ghost-button">今日</button></div>
      <div class="grid two-col">
        <article class="card"><h3 class="card-title">やること・買い物</h3>
          <form data-form="task" class="form-grid"><label class="field wide">内容<input name="title" required maxlength="100" placeholder="例：クリーニングを受け取る"></label><label class="field">種類<select name="kind"><option value="task">やること</option><option value="shopping">買い物</option></select></label><label class="field">優先度<select name="priority"><option>高</option><option selected>中</option><option>低</option></select></label><button class="primary wide">追加する</button></form>
          <div class="mini-actions section-gap"><button type="button" data-action="set-task-filter" data-filter="all" class="${taskFilter === 'all' ? 'secondary' : 'ghost-button'}">すべて</button><button type="button" data-action="set-task-filter" data-filter="task" class="${taskFilter === 'task' ? 'secondary' : 'ghost-button'}">やること</button><button type="button" data-action="set-task-filter" data-filter="shopping" class="${taskFilter === 'shopping' ? 'secondary' : 'ghost-button'}">買い物</button></div>
          <div class="list section-gap">${tasks.length ? tasks.map(taskItem).join('') : empty('この日の項目はありません。')}</div>
        </article>
        <div class="grid">
          <article class="card"><h3 class="card-title">習慣トラッカー ${button('習慣を追加', 'add-habit', '', 'text-button')}</h3><div class="habit-table">${habits.length ? habits.map(item => `<div class="habit-row"><input class="check" type="checkbox" data-action="toggle-habit" data-id="${item.id}" ${isDoneOn(item, selectedDate) ? 'checked' : ''} aria-label="${escapeHtml(item.title)}を記録"><label>${escapeHtml(item.title)}<span class="streak">${habitStreak(item)}日連続</span></label>${button('削除', 'delete-habit', item.id, 'danger-button')}</div>`).join('') : empty('毎日続けたいことを追加できます。')}</div></article>
          <article class="card"><h3 class="card-title">体調メモ</h3><form data-form="health" class="form-grid"><label class="field">睡眠（時間）<input name="sleep" type="number" min="0" max="24" step="0.5" value="${escapeHtml(health.sleep ?? '')}" placeholder="7"></label><label class="field">気分<select name="mood">${['','😀 とても良い','🙂 良い','😐 普通','🙁 低め','😣 つらい'].map(value => `<option ${health.mood === value ? 'selected' : ''}>${value}</option>`).join('')}</select></label><label class="field">体重（kg）<input name="weight" type="number" min="0" max="500" step="0.1" value="${escapeHtml(health.weight ?? '')}" placeholder="任意"></label><label class="field">ひとこと<input name="memo" maxlength="140" value="${escapeHtml(health.memo ?? '')}" placeholder="体調や気になったこと"></label><button class="primary wide">体調を保存</button></form></article>
        </div>
      </div>`;
  }
  const taskItem = (item) => `<div class="item ${item.done ? 'done' : ''}"><input class="check" type="checkbox" data-action="toggle-task" data-id="${item.id}" ${item.done ? 'checked' : ''} aria-label="${escapeHtml(item.title)}を完了"><div class="item-main"><div class="item-title"><span class="pill ${priorityClass(item.priority)}">${escapeHtml(item.priority)}</span> ${escapeHtml(item.title)}</div><div class="item-meta"><span>${item.kind === 'shopping' ? '買い物' : 'やること'}</span></div></div>${button('削除', 'delete-task', item.id, 'danger-button')}</div>`;

  function moneyPage() {
    const month = monthOf(today());
    const rows = state.money.filter(item => monthOf(item.date) === month).sort((a, b) => b.date.localeCompare(a.date));
    const expense = rows.filter(item => item.type === '支出').reduce((sum, item) => sum + Number(item.amount), 0);
    const income = rows.filter(item => item.type === '収入').reduce((sum, item) => sum + Number(item.amount), 0);
    const categories = categoryTotals(rows.filter(item => item.type === '支出'));
    return `<h2 class="page-title">収支</h2><p class="page-lead">今月の入出金と、毎月の固定費をまとめて把握できます。</p>
      <div class="grid metric-grid"><article class="metric"><span class="metric-label">支出</span><b class="metric-value negative">${yen(expense)}</b></article><article class="metric"><span class="metric-label">収入</span><b class="metric-value positive">${yen(income)}</b></article><article class="metric"><span class="metric-label">差額</span><b class="metric-value ${income - expense >= 0 ? 'positive' : 'negative'}">${yen(income - expense)}</b></article><article class="metric"><span class="metric-label">固定費（月額換算）</span><b class="metric-value">${yen(monthlySubscriptions())}</b></article></div>
      <div class="grid two-col"><article class="card"><h3 class="card-title">収支を記録</h3><form data-form="money" class="form-grid"><label class="field wide">金額<input name="amount" type="number" min="1" required inputmode="numeric" placeholder="例：1200"></label><label class="field">種類<select name="type"><option>支出</option><option>収入</option></select></label><label class="field">日付<input name="date" type="date" value="${today()}" required></label><label class="field">カテゴリー<input name="category" required maxlength="30" placeholder="例：食費"></label><label class="field">メモ<input name="note" maxlength="100" placeholder="任意"></label><button class="primary wide">記録する</button></form></article><article class="card"><h3 class="card-title">支出カテゴリー</h3><div class="chart-list">${categories.length ? categories.slice(0, 6).map(([category, amount]) => bar(category, amount, expense)).join('') : empty('支出を記録すると内訳が表示されます。')}</div></article></div>
      <article class="card section-gap"><h3 class="card-title">今月の明細 <small>${rows.length}件</small></h3><div class="list">${rows.length ? rows.map(item => `<div class="item"><span class="pill ${item.type === '収入' ? 'income' : 'expense'}">${item.type}</span><div class="item-main"><div class="item-title">${escapeHtml(item.category)}</div><div class="item-meta"><span>${shortDate(item.date)}</span>${item.note ? `<span>${escapeHtml(item.note)}</span>` : ''}</div></div><b class="${item.type === '収入' ? 'positive' : 'negative'}">${item.type === '収入' ? '+' : '−'}${yen(item.amount)}</b>${button('削除', 'delete-money', item.id, 'danger-button')}</div>`).join('') : empty('今月の記録はまだありません。')}</div></article>`;
  }
  const categoryTotals = (items) => Object.entries(items.reduce((out, item) => { out[item.category || '未分類'] = (out[item.category || '未分類'] || 0) + Number(item.amount); return out; }, {})).sort((a, b) => b[1] - a[1]);
  const bar = (label, amount, max) => `<div class="bar-row"><span>${escapeHtml(label)}</span><div class="bar-track"><div class="bar-fill" style="width:${max ? Math.round(amount / max * 100) : 0}%"></div></div><b>${yen(amount)}</b></div>`;

  function planPage() {
    const rows = state.plans.filter(item => planFilter === 'all' || (planFilter === 'done' ? item.done : !item.done)).sort((a, b) => a.done - b.done || a.date.localeCompare(b.date));
    return `<h2 class="page-title">予定・締め切り</h2><p class="page-lead">優先度と繰り返しを付けて、完了まで管理できます。</p>
      <div class="grid two-col"><article class="card"><h3 class="card-title">予定を追加</h3><form data-form="plan" class="form-grid"><label class="field wide">予定・締め切り<input name="title" required maxlength="100" placeholder="例：レポートを提出"></label><label class="field">日付<input name="date" type="date" value="${today()}" required></label><label class="field">優先度<select name="priority"><option>高</option><option selected>中</option><option>低</option></select></label><label class="field">繰り返し<select name="repeat"><option>なし</option><option>毎日</option><option>毎週</option><option>毎月</option></select></label><label class="field">メモ<input name="note" maxlength="100" placeholder="任意"></label><button class="primary wide">予定を登録</button></form></article><article class="card"><h3 class="card-title">締め切りの見方</h3><p class="notice">期限を過ぎた予定は赤く表示されます。繰り返し予定を完了すると、次回分が自動で追加されます。</p></article></div>
      <div class="mini-actions section-gap"><button type="button" data-action="set-plan-filter" data-filter="open" class="${planFilter === 'open' ? 'secondary' : 'ghost-button'}">未完了</button><button type="button" data-action="set-plan-filter" data-filter="all" class="${planFilter === 'all' ? 'secondary' : 'ghost-button'}">すべて</button><button type="button" data-action="set-plan-filter" data-filter="done" class="${planFilter === 'done' ? 'secondary' : 'ghost-button'}">完了済み</button></div>
      <article class="card section-gap"><h3 class="card-title">予定一覧 <small>${rows.length}件</small></h3><div class="list">${rows.length ? rows.map(item => { const deadline = daysUntil(item.date); return `<div class="${!item.done && deadline < 0 ? 'negative' : ''}">${planItem(item)}${!item.done && deadline <= 3 ? `<div class="item-meta" style="padding-left:29px">${deadline < 0 ? `${Math.abs(deadline)}日超過` : deadline === 0 ? '今日が期限' : `あと${deadline}日`}</div>` : ''}</div>`; }).join('') : empty('該当する予定はありません。')}</div></article>`;
  }

  function recordPage() {
    const rows = state.timeLogs.filter(item => monthOf(item.date) === monthOf(today())).sort((a, b) => b.date.localeCompare(a.date));
    const total = rows.reduce((sum, item) => sum + Number(item.minutes), 0);
    const notes = [...state.notes].sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt.localeCompare(a.updatedAt));
    return `<h2 class="page-title">時間・メモ</h2><p class="page-lead">使った時間と、あとで見返したい情報を残しておけます。</p>
      <div class="grid two-col"><article class="card"><h3 class="card-title">時間ログ <small>今月 ${Math.floor(total / 60)}時間${total % 60}分</small></h3><form data-form="time" class="form-grid"><label class="field wide">内容<input name="title" maxlength="60" required placeholder="例：資格の勉強"></label><label class="field">時間（分）<input name="minutes" type="number" min="1" max="1440" required placeholder="45"></label><label class="field">日付<input name="date" type="date" value="${today()}" required></label><label class="field wide">メモ<input name="note" maxlength="100" placeholder="任意"></label><button class="primary wide">時間を記録</button></form><div class="list section-gap">${rows.length ? rows.slice(0, 8).map(item => `<div class="item"><div class="item-main"><div class="item-title">${escapeHtml(item.title)}</div><div class="item-meta"><span>${shortDate(item.date)}</span>${item.note ? `<span>${escapeHtml(item.note)}</span>` : ''}</div></div><b>${item.minutes}分</b>${button('削除', 'delete-time', item.id, 'danger-button')}</div>`).join('') : empty('時間ログはまだありません。')}</div></article>
      <article class="card"><h3 class="card-title">メモを追加</h3><form data-form="note" class="form-grid"><label class="field wide">タイトル<input name="title" maxlength="60" required placeholder="例：次に買うもの"></label><label class="field wide">本文<textarea name="body" maxlength="2000" required placeholder="自由に記録できます"></textarea></label><label class="field"><span>上部に固定</span><select name="pinned"><option value="false">しない</option><option value="true">固定する</option></select></label><button class="primary">メモを保存</button></form></article></div>
      <article class="card section-gap"><h3 class="card-title">保存したメモ <small>${notes.length}件</small></h3><div class="list">${notes.length ? notes.map(item => `<div class="item"><div class="item-main"><div class="item-title">${item.pinned ? '📌 ' : ''}${escapeHtml(item.title)}</div><div class="note-body">${escapeHtml(item.body)}</div><div class="item-meta"><span>${shortDate(item.updatedAt.slice(0, 10))}</span></div></div>${button('削除', 'delete-note', item.id, 'danger-button')}</div>`).join('') : empty('メモはまだありません。')}</div></article>`;
  }

  function listPage() {
    const monthly = monthlySubscriptions();
    const subs = [...state.subscriptions].sort((a, b) => Number(a.active === false) - Number(b.active === false) || a.renewal.localeCompare(b.renewal));
    const start = new Date(`${today()}T00:00:00`); start.setDate(start.getDate() - 6);
    const weekly = Array.from({ length: 7 }, (_, index) => localDate(new Date(start.getFullYear(), start.getMonth(), start.getDate() + index)));
    return `<h2 class="page-title">リスト</h2><p class="page-lead">習慣の週間状況と、サブスクリプションの更新日を管理します。</p>
      <div class="grid two-col"><article class="card"><h3 class="card-title">週間トラッカー</h3>${state.habits.length ? state.habits.map(habit => `<div class="section-gap"><div class="summary-line"><span>${escapeHtml(habit.title)}</span><b>${weekly.filter(date => isDoneOn(habit, date)).length}/7日</b></div><div class="week">${weekly.map(date => `<div class="day-cell ${isDoneOn(habit, date) ? 'on' : ''} ${date === today() ? 'today' : ''}">${new Date(`${date}T00:00:00`).getDate()}</div>`).join('')}</div></div>`).join('') : empty('「今日」タブから習慣を追加できます。')}</article>
      <article class="card"><h3 class="card-title">サブスクリプション <small class="sub-total">月額換算 ${yen(monthly)}</small></h3><form data-form="subscription" class="form-grid"><label class="field wide">サービス名<input name="name" maxlength="60" required placeholder="例：動画配信サービス"></label><label class="field">料金<input name="price" type="number" min="0" required placeholder="980"></label><label class="field">周期<select name="cycle"><option value="monthly">毎月</option><option value="yearly">毎年</option></select></label><label class="field wide">次回更新日<input name="renewal" type="date" value="${today()}" required></label><button class="primary wide">追加する</button></form><div class="list section-gap">${subs.length ? subs.map(item => `<div class="item ${item.active === false ? 'done' : ''}"><input class="check" type="checkbox" data-action="toggle-subscription" data-id="${item.id}" ${item.active !== false ? 'checked' : ''} aria-label="${escapeHtml(item.name)}を有効にする"><div class="item-main"><div class="item-title">${escapeHtml(item.name)}</div><div class="item-meta"><span>${item.cycle === 'yearly' ? '年額' : '月額'} ${yen(item.price)}</span><span>更新 ${shortDate(item.renewal)}</span></div></div>${button('削除', 'delete-subscription', item.id, 'danger-button')}</div>`).join('') : empty('定期購入はまだありません。')}</div></article></div>`;
  }

  function insightPage() {
    const weekStart = new Date(`${today()}T00:00:00`); weekStart.setDate(weekStart.getDate() - 6);
    const weekDates = Array.from({ length: 7 }, (_, i) => localDate(new Date(weekStart.getFullYear(), weekStart.getMonth(), weekStart.getDate() + i)));
    const taskTotal = state.tasks.filter(item => weekDates.includes(item.date));
    const done = taskTotal.filter(item => item.done).length;
    const minutes = state.timeLogs.filter(item => weekDates.includes(item.date)).reduce((sum, item) => sum + Number(item.minutes), 0);
    const avgSleepRows = state.health.filter(item => weekDates.includes(item.date) && item.sleep !== '' && item.sleep !== undefined);
    const avgSleep = avgSleepRows.length ? avgSleepRows.reduce((sum, item) => sum + Number(item.sleep), 0) / avgSleepRows.length : 0;
    const monthRows = state.money.filter(item => monthOf(item.date) === monthOf(today()) && item.type === '支出');
    const spending = categoryTotals(monthRows);
    return `<h2 class="page-title">分析</h2><p class="page-lead">直近7日間と今月の傾向を、記録したデータから確認できます。</p>
      <div class="grid metric-grid"><article class="metric"><span class="metric-label">週間タスク完了率</span><b class="metric-value">${taskTotal.length ? Math.round(done / taskTotal.length * 100) : 0}%</b><div class="metric-note">${done} / ${taskTotal.length} 件</div></article><article class="metric"><span class="metric-label">週間の記録時間</span><b class="metric-value">${Math.floor(minutes / 60)}時間${minutes % 60}分</b></article><article class="metric"><span class="metric-label">平均睡眠</span><b class="metric-value">${avgSleep ? `${avgSleep.toFixed(1)}時間` : '—'}</b><div class="metric-note">記録 ${avgSleepRows.length}日</div></article><article class="metric"><span class="metric-label">習慣の達成</span><b class="metric-value">${habitRate(weekDates)}%</b><div class="metric-note">直近7日間</div></article></div>
      <div class="grid two-col"><article class="card"><h3 class="card-title">今月の支出内訳</h3><div class="chart-list">${spending.length ? spending.map(([name, amount]) => bar(name, amount, spending[0][1])).join('') : empty('支出を記録すると表示されます。')}</div></article><article class="card"><h3 class="card-title">記録のヒント</h3><p class="notice">毎日すべてを入力する必要はありません。予定、収支、習慣のどれか一つだけでも続けると、ホームと分析が少しずつ役立ちます。</p></article></div>`;
  }

  function settingsPage() {
    return `<h2 class="page-title">設定</h2><p class="page-lead">見た目と基本の運用を自分用に整えます。</p><article class="card">
      <div class="settings-group"><h3>アクセントカラー</h3><p>ボタンや進捗表示に使う色です。</p><form data-form="appearance" class="inline-form"><label class="field">カラー<input name="color" type="color" value="${escapeHtml(state.settings.color)}"></label><button class="primary">保存</button></form></div>
      <div class="settings-group"><h3>月の支出予算</h3><p>ホームの予算進捗に反映されます。空欄または0で非表示です。</p><form data-form="budget" class="inline-form"><label class="field">予算（円）<input name="budget" type="number" min="0" value="${Number(state.settings.budget || 0) || ''}" placeholder="例：50000"></label><button class="primary">保存</button></form></div>
      <div class="settings-group"><h3>簡易ロック</h3><p>このブラウザ上で画面を隠すための4〜20文字の暗証番号です。高度なセキュリティではありません。</p><form data-form="pin" class="form-grid"><label class="field">新しい暗証番号<input name="pin" type="password" minlength="4" maxlength="20" placeholder="設定しない場合は空欄"></label><label class="field">確認用<input name="confirm" type="password" minlength="4" maxlength="20" placeholder="もう一度入力"></label><button class="primary wide">ロック設定を保存</button></form></div>
      <div class="settings-group"><h3>スマホアプリとして使う</h3><p>${canUsePwa ? '対応ブラウザでは「アプリに追加」からホーム画面へ登録できます。登録後は独立したアプリ画面として起動し、オフラインでも開けます。' : 'ホーム画面に追加するには、HTTPSで公開したURLから開いてください。パソコンでの確認は http://localhost:3000 でも可能です。'}</p>${button(deferredInstallPrompt ? '今すぐインストール' : 'アプリに追加する方法を表示', 'install', '', 'secondary')}</div>
      <div class="settings-group"><h3>データについて</h3><p>この端末・このブラウザ内にのみ保存されています。ブラウザのサイトデータを削除すると記録も消えます。</p>${button('すべてのデータを初期化', 'reset-data', '', 'danger-button')}</div>
    </article>`;
  }

  const habitStreak = (habit) => {
    let count = 0; let cursor = new Date(`${today()}T00:00:00`);
    while (isDoneOn(habit, localDate(cursor))) { count += 1; cursor.setDate(cursor.getDate() - 1); }
    return count;
  };
  const habitRate = (dates) => {
    const possible = state.habits.length * dates.length;
    const done = state.habits.reduce((sum, habit) => sum + dates.filter(date => isDoneOn(habit, date)).length, 0);
    return possible ? Math.round(done / possible * 100) : 0;
  };
  const monthlySubscriptions = () => state.subscriptions.filter(item => item.active !== false).reduce((sum, item) => sum + Number(item.price) / (item.cycle === 'yearly' ? 12 : 1), 0);
  const pages = { home: homePage, today: todayPage, money: moneyPage, plan: planPage, record: recordPage, lists: listPage, insight: insightPage, settings: settingsPage };

  function render() {
    setAccent();
    if (isLocked()) {
      $('#app').innerHTML = `<main class="lock"><section class="card"><div class="lock-icon">🔒</div><h1>Life Log はロック中です</h1><p class="page-lead">暗証番号を入力してください。</p><form data-form="unlock"><label class="field">暗証番号<input name="pin" type="password" required autocomplete="current-password" autofocus></label><button class="primary">ロックを解除</button></form></section></main>`;
      return;
    }
    $('#app').innerHTML = shell();
    $('#page').innerHTML = pages[activeTab]();
    const focus = $('[data-autofocus]'); if (focus) focus.focus();
  }

  async function installApp() {
    if (deferredInstallPrompt) {
      deferredInstallPrompt.prompt();
      const result = await deferredInstallPrompt.userChoice;
      if (result.outcome === 'accepted') notify('インストールを開始しました。');
      deferredInstallPrompt = null;
      render();
      return;
    }
    if (!canUsePwa) {
      notify('スマホへの追加にはHTTPSで公開したURLが必要です。');
      return;
    }
    const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent);
    notify(isIOS ? 'Safariの共有ボタンから「ホーム画面に追加」を選んでください。' : 'ブラウザのメニューから「アプリをインストール」または「ホーム画面に追加」を選んでください。');
  }

  function submit(form) {
    const data = new FormData(form);
    const type = form.dataset.form;
    if (type === 'unlock') {
      if (data.get('pin') === state.settings.pin) { sessionStorage.setItem(`${KEY}:unlocked`, 'yes'); render(); notify('ロックを解除しました。'); }
      else notify('暗証番号が違います。');
      return;
    }
    if (type === 'task') state.tasks.push({ id: uid(), title: data.get('title').trim(), kind: data.get('kind'), priority: data.get('priority'), date: selectedDate, done: false });
    if (type === 'health') {
      const index = state.health.findIndex(item => item.date === selectedDate);
      const entry = { date: selectedDate, sleep: data.get('sleep'), mood: data.get('mood'), weight: data.get('weight'), memo: data.get('memo').trim() };
      if (index >= 0) state.health[index] = entry; else state.health.push(entry);
    }
    if (type === 'money') state.money.push({ id: uid(), amount: Number(data.get('amount')), type: data.get('type'), date: data.get('date'), category: data.get('category').trim(), note: data.get('note').trim() });
    if (type === 'plan') state.plans.push({ id: uid(), title: data.get('title').trim(), date: data.get('date'), priority: data.get('priority'), repeat: data.get('repeat'), note: data.get('note').trim(), done: false });
    if (type === 'time') state.timeLogs.push({ id: uid(), title: data.get('title').trim(), minutes: Number(data.get('minutes')), date: data.get('date'), note: data.get('note').trim() });
    if (type === 'note') state.notes.push({ id: uid(), title: data.get('title').trim(), body: data.get('body').trim(), pinned: data.get('pinned') === 'true', updatedAt: new Date().toISOString() });
    if (type === 'subscription') state.subscriptions.push({ id: uid(), name: data.get('name').trim(), price: Number(data.get('price')), cycle: data.get('cycle'), renewal: data.get('renewal'), active: true });
    if (type === 'appearance') { state.settings.color = data.get('color'); setAccent(); notify('カラーを保存しました。'); }
    if (type === 'budget') { state.settings.budget = Number(data.get('budget') || 0); notify('予算を保存しました。'); }
    if (type === 'pin') {
      const pin = data.get('pin'); const confirm = data.get('confirm');
      if (!pin && !confirm) { state.settings.pin = ''; sessionStorage.setItem(`${KEY}:unlocked`, 'yes'); notify('ロック設定を解除しました。'); }
      else if (pin.length < 4 || pin !== confirm) { notify('4文字以上で、確認用と同じ暗証番号を入力してください。'); return; }
      else { state.settings.pin = pin; sessionStorage.setItem(`${KEY}:unlocked`, 'yes'); notify('簡易ロックを設定しました。'); }
    }
    save(); render();
  }

  document.addEventListener('submit', event => {
    const form = event.target.closest('[data-form]');
    if (!form) return;
    event.preventDefault();
    if (!form.reportValidity()) return;
    submit(form);
  });
  document.addEventListener('change', event => {
    if (event.target.id === 'selectedDate') { selectedDate = event.target.value || today(); render(); return; }
    const action = event.target.dataset.action;
    const id = event.target.dataset.id;
    if (action === 'toggle-task') { const item = find('tasks', id); if (item) { item.done = event.target.checked; save(); render(); } }
    if (action === 'toggle-plan') {
      const item = find('plans', id); if (!item) return;
      item.done = event.target.checked;
      if (item.done && item.repeat !== 'なし') state.plans.push({ ...item, id: uid(), date: nextDate(item.date, item.repeat), done: false, generatedFrom: item.id });
      if (!item.done) state.plans = state.plans.filter(plan => plan.generatedFrom !== item.id);
      save(); render();
    }
    if (action === 'toggle-habit') { const item = find('habits', id); if (!item) return; item.days = Array.isArray(item.days) ? item.days : []; item.days = event.target.checked ? [...new Set([...item.days, selectedDate])] : item.days.filter(date => date !== selectedDate); save(); render(); }
    if (action === 'toggle-subscription') { const item = find('subscriptions', id); if (item) { item.active = event.target.checked; save(); render(); } }
  });
  document.addEventListener('click', event => {
    const tab = event.target.closest('[data-tab]');
    if (tab) { activeTab = tab.dataset.tab; history.replaceState(null, '', `#${activeTab}`); render(); return; }
    const trigger = event.target.closest('[data-action]');
    if (!trigger) return;
    const { action, id, filter } = trigger.dataset;
    if (action === 'install') { installApp(); return; }
    if (action === 'lock') { if (state.settings.pin) { sessionStorage.removeItem(`${KEY}:unlocked`); render(); } else { activeTab = 'settings'; render(); notify('設定から暗証番号を登録できます。'); } }
    if (action === 'go-plan') { activeTab = 'plan'; render(); }
    if (action === 'previous-day') { const d = new Date(`${selectedDate}T00:00:00`); d.setDate(d.getDate() - 1); selectedDate = localDate(d); render(); }
    if (action === 'next-day') { const d = new Date(`${selectedDate}T00:00:00`); d.setDate(d.getDate() + 1); selectedDate = localDate(d); render(); }
    if (action === 'today') { selectedDate = today(); render(); }
    if (action === 'set-task-filter') { taskFilter = filter; render(); }
    if (action === 'set-plan-filter') { planFilter = filter; render(); }
    if (action === 'add-habit') { const title = window.prompt('習慣の名前を入力してください（例：読書）'); if (title?.trim()) { state.habits.push({ id: uid(), title: title.trim().slice(0, 60), days: [] }); save(); render(); } }
    const collections = { 'delete-money': 'money', 'delete-task': 'tasks', 'delete-plan': 'plans', 'delete-time': 'timeLogs', 'delete-note': 'notes', 'delete-habit': 'habits', 'delete-subscription': 'subscriptions' };
    if (collections[action] && window.confirm('この記録を削除しますか？')) { remove(collections[action], id); save(); render(); notify('削除しました。'); }
    if (action === 'reset-data' && window.confirm('すべての記録を削除し、初期状態へ戻します。この操作は取り消せません。')) { localStorage.removeItem(KEY); sessionStorage.removeItem(`${KEY}:unlocked`); state = emptyState(); activeTab = 'home'; selectedDate = today(); save(); render(); notify('初期化しました。'); }
  });

  render();
})();
