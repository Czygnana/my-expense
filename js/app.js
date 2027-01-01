(function () {
  const C = Calc, $ = id => document.getElementById(id);
  const view = $('view'), dlg = $('dlg');
  const PAGES = [['dashboard', 'Dashboard'], ['entries', 'Entries'], ['reports', 'Reports'], ['plan', 'Plan'], ['settings', 'Settings']];
  const TABS = [['expenses', 'Expenses'], ['part', 'Part-time'], ['income', 'Income'], ['savings', 'Savings'], ['owed', 'Owed']];
  // Addresses used before the pages were combined.
  const MOVED = { expenses: 'entries/expenses', work: 'entries/part', months: 'entries/income', year: 'reports' };
  let S, tab = 'expenses', page = 'dashboard', month = C.monthOf(C.todayStr()), filter = { q: '', cat: '', day: '' }, rep = { kind: 'month', at: C.todayStr(), from: '', to: '' };

  // ---------- helpers ----------
  const esc = v => String(v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const inr = (n, dec) => (n < 0 ? '−' : '') + '₹' + Math.abs(n).toLocaleString('en-IN', dec && n % 1 ? { minimumFractionDigits: 2, maximumFractionDigits: 2 } : { maximumFractionDigits: 0 });
  const asDate = d => { const [y, m, x] = d.split('-').map(Number); return new Date(y, m - 1, x || 1); };
  const mName = (m, short) => asDate(m).toLocaleDateString('en-IN', { month: short ? 'short' : 'long', year: 'numeric' });
  const dName = d => asDate(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  const today = () => C.todayStr();
  const nowMonth = () => C.monthOf(today());
  const cat = id => S.categories.find(c => c.id === id);
  const money = v => { const n = Number(v); return v !== '' && isFinite(n) && Math.abs(n) <= 1e9 ? C.r2(n) : null; };
  const options = (list, sel) => list.map(([v, t]) => `<option value="${esc(v)}"${v === sel ? ' selected' : ''}>${esc(t)}</option>`).join('');
  const catOptions = sel => options(S.categories.map(c => [c.id, c.name]), sel);
  const firstDay = () => S.startMonth + '-01';
  const startDate = () => today() < firstDay() ? firstDay() : today();
  const tile = (k, colour) => `<span class="tile k-${colour}">${Icons.ui(k)}</span>`;
  const kpis = (list, cls, label) => `<section class="kpis num${cls}" aria-label="${label}">${list.map(([icon, colour, name, value, text, bad]) => `<div class="card">${tile(icon, colour)}<div><p>${name}</p><strong class="${bad ? 'bad' : ''}">${esc(value)}</strong><p>${esc(text)}</p></div></div>`).join('')}</section>`;
  // One figure in the balance line. The sign shown always matches what it did to the balance.
  const term = (name, v, minus) => `<div data-op="${(v < 0) !== !!minus ? '−' : '+'}"><dt>${name}</dt><dd>${inr(Math.abs(v))}</dd></div>`;
  const lastMonth = () => [...S.expenses, ...S.shifts].reduce((m, e) => C.monthOf(e.date) > m ? C.monthOf(e.date) : m, C.addMonths(nowMonth() > S.startMonth ? nowMonth() : S.startMonth, 1));

  let toastTimer;
  function toast(text, undo) {
    const t = $('toast');
    t.textContent = text;
    if (undo) { const b = document.createElement('button'); b.textContent = 'Undo'; b.onclick = () => { t.className = ''; undo(); }; t.append(b); }
    t.className = 'on'; clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.className = ''; }, undo ? 8000 : 4000);
  }
  async function commit(msg, undo) {
    render();
    try { await Store.Storage.save(S); if (msg) toast(msg, undo); if (!S.demo) { showCloud(); cloud.schedule(2500); } }
    catch (e) { toast('Could not save on this device. Download a backup from Settings now.'); }
  }
  // ---------- saving to GitHub ----------
  const cloud = Cloud.engine({
    get: () => S && !S.demo ? S : null,
    // Wait while a window is open or something is being typed, so the screen does not change under the user.
    busy: () => dlg.open || !!(document.activeElement && view.contains(document.activeElement) && document.activeElement.matches('input:not([type=checkbox]),select')),
    set(next) {
      localStorage.setItem(Store.KEY, JSON.stringify(next)); S = next; setTimeout(autopay);
      // An Undo from before would act on replaced data.
      clearTimeout(toastTimer); $('toast').className = ''; $('toast').textContent = '';
      render();
    },
    status: () => showCloud()
  }, localStorage, (...a) => fetch(...a));
  const CLOUDBAD = ['key', 'password', 'file', 'choose'];
  function cloudText() {
    const st = cloud.state(), l = cloud.link();
    if (CLOUDBAD.includes(st.code) || st.code === 'saving' || st.code === 'offline' || st.code === 'wait') return st.text;
    if (cloud.pending()) return 'Saving soon…';
    return l && l.at ? `Saved to GitHub on ${new Date(l.at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}` : st.text || 'Connected';
  }
  function showCloud() {
    if (!S) return;
    const on = !S.demo && cloud.link(), code = cloud.state().code;
    $('who').textContent = S.demo ? 'Demo user' : !on ? '' : CLOUDBAD.includes(code) ? 'GitHub needs attention' : code === 'saving' ? 'Saving…' : cloud.pending() ? 'Not in GitHub yet' : 'Saved to GitHub';
    if (on && $('ghstate')) { $('ghstate').textContent = cloudText(); $('ghstate').className = CLOUDBAD.includes(code) ? 'bad' : ''; $('ghpick').hidden = code !== 'choose'; }
  }
  function cloudCard() {
    const l = cloud.link();
    return `<section class="card" style="margin-top:16px"><h2>Save to GitHub</h2>${l
      ? `<p>Project: <b>${esc(l.owner)}/${esc(l.repo)}</b>. Your data is locked with your data password.</p><p id="ghstate" role="status">${esc(cloudText())}</p>
        <div class="row" style="margin-top:14px"><button class="pri" id="ghpick" data-act="ghpick"${cloud.state().code === 'choose' ? '' : ' hidden'}>Choose data</button><button data-act="ghsync">Save now</button><button data-act="ghform">Connect again</button><button data-act="ghoff">Disconnect</button></div>
        <p class="mute" style="margin-top:14px"><a style="color:var(--accent)" href="https://github.com/${esc(l.owner)}/${esc(l.repo)}" target="_blank" rel="noopener noreferrer">Open the project in GitHub</a>, where every earlier version is kept. To go back to one, download its data.json file and use Restore from backup.</p>`
      : `<p>Keep your data in your own private GitHub project, locked with a password, and see the same data on your phone and computer.</p><button class="pri" data-act="ghform" style="margin-top:14px">Connect to GitHub</button>`}</section>`;
  }
  function pickData() {
    dlg.innerHTML = `<h2 id="dlg-title">Which data do you want to keep?</h2><p>This device and GitHub have different data. The one you choose replaces the other.</p><p class="mute">A copy of this device’s data is downloaded first. GitHub keeps its earlier versions.</p>
      <div class="acts" style="margin-top:20px"><button data-act="close">Decide later</button><button data-act="ghkeep" data-k="mine">Keep this device’s data</button><button data-act="ghkeep" data-k="theirs">Keep GitHub’s data</button></div>`;
    dlg.showModal();
  }

  function download(name, text, type) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  function ask(title, text, yes, fn) {
    dlg.innerHTML = `<h2 id="dlg-title">${esc(title)}</h2><p>${esc(text)}</p><div class="acts" style="margin-top:20px"><button data-act="close">Cancel</button><button class="pri" id="yes">${esc(yes)}</button></div>`;
    dlg.showModal(); $('yes').onclick = () => { dlg.close(); fn(); };
  }

  // ---------- shared pieces ----------
  const picker = () => `<div class="row"><button class="ico" data-act="month" data-n="-1" aria-label="Previous month"${month <= S.startMonth ? ' disabled' : ''}>‹</button>
    <select id="month" aria-label="Month" style="width:auto">${(() => { const o = []; for (let m = S.startMonth; m <= lastMonth(); m = C.addMonths(m, 1)) o.push([m, mName(m)]); return options(o, month); })()}</select>
    <button class="ico" data-act="month" data-n="1" aria-label="Next month"${month >= lastMonth() ? ' disabled' : ''}>›</button></div>`;
  const add = '<button class="pri addtop" data-act="addany">Add</button>';
  // ---------- salary every month ----------
  const payOptions = sel => options([['31', 'Last day of every month'], ...Array.from({ length: 30 }, (_, i) => [String(i + 1), `Day ${i + 1} of every month`]), ['0', 'No fixed day']], sel);
  const payText = () => S.payday.day === 31 ? 'the last day of every month' : `day ${S.payday.day} of every month`;
  function setPayday(day) { S.payday = day ? { day, from: nowMonth() > S.startMonth ? nowMonth() : S.startMonth } : null; }
  // Adds the salary once its day has come. The id is made from the month, so two devices never add it twice.
  function autopay() {
    if (!S || S.demo || S.sample || !S.ready || !S.payday) return;
    const d = C.duePays(S, today()); if (d.from === S.payday.from) return;
    for (const date of d.dates) { const id = 'sal' + date.slice(0, 7).replace('-', ''); if (!S.incomes.some(x => x.id === id)) S.incomes.push({ id, date, type: 'salary', note: '', amount: S.salary, auto: true }); }
    S.payday = { ...S.payday, from: d.from }; commit();
  }
  // When connected, hear from the other devices first.
  const autopaySoon = () => cloud.link() ? cloud.sync().then(autopay) : autopay();
  function paydayForm() {
    openForm('payday', 'Monthly salary', '', `${amountField(S.salary || '', 'Salary (₹)')}<label>Salary day<select name="day">${payOptions(String(S.payday ? S.payday.day : 31))}</select></label>
      <p class="mute w">The app adds this salary to your balance on that day, every month. You can still change or delete any month’s salary.</p>${acts()}`);
  }

  const sampleNote = () => S.sample ? `<div class="info"><span>You are looking at sample data.</span><button data-act="erase">Clear it and use my own</button></div>` : '';

  // ---------- family ----------
  const KIN = ['Mother', 'Father', 'Wife', 'Husband', 'Brother', 'Sister', 'Son', 'Daughter', 'Grandmother', 'Grandfather', 'Other'];
  let fam = [];   // the list being chosen, before it is saved
  const whoName = id => id === 'me' ? 'Me' : ((S.family || []).find(p => p.id === id) || { name: 'Whole family' }).name;
  const famRows = () => fam.map((p, i) => `<div class="li"><input data-fam="${i}" maxlength="40" aria-label="Name of family member ${i + 1}" value="${esc(p.name)}"><button type="button" class="link bad" data-act="famdrop" data-n="${i}" aria-label="Remove ${esc(p.name)}">Remove</button></div>`).join('');
  const famCount = () => fam.length ? `You and ${fam.length} more: ${fam.length + 1} people` : 'Nobody added yet';
  const famBlock = () => `<div class="w fam"><p class="mute">Select each person. For two brothers, select Brother twice. You can change the names.</p>
      <div class="row">${KIN.map(k => `<button type="button" data-act="famadd" data-k="${k}">+ ${k}</button>`).join('')}</div><div id="famlist">${famRows()}</div><p id="famcount" role="status">${famCount()}</p></div>`;
  function famDraw() { $('famlist').innerHTML = famRows(); $('famcount').textContent = famCount(); }
  const famTake = () => fam.map(p => ({ id: p.id, name: p.name.trim() || 'Family member' }));
  function familyForm() {
    fam = (S.family || []).map(p => ({ ...p }));
    openForm('family', 'Who is in your family?', '', famBlock() + acts());
  }

  // ---------- pages ----------
  function welcome() {
    return `<div class="welcome"><h1>Know what is left before the month ends</h1>
      <p class="mute">Add your salary when you get it, and expenses as you spend. Whatever is left carries into next month.</p>
      <form id="start" class="card form" novalidate autocomplete="off">
        <label>Monthly salary (₹)<input name="salary" type="number" inputmode="decimal" min="0" step="0.01" required></label>
        <label>Salary day<select name="day">${payOptions('31')}</select></label>
        <label class="w">Money in hand before this month (₹)<input name="opening" type="number" inputmode="decimal" step="0.01" value="0"></label>
        <p class="mute w">You choose the salary day only once. The app adds your salary on that day every month.</p>
        <h2 class="w" style="margin-top:8px">Who is in your family? (optional)</h2>${famBlock()}
        <p class="err w" role="alert"></p>
        <div class="w row"><button class="pri">Start</button><button type="button" class="link" data-act="sample">Try with sample data</button></div>
      </form>
      <p>Already using it on another device? <button type="button" class="link" data-act="ghform">Get my data from GitHub</button></p>
      <p class="mute">Your data stays in this browser on this device. If you connect your own GitHub project, it is locked before it is sent there.</p></div>`;
  }

  const pct = (a, b) => b > 0 ? Math.max(0, Math.round(a / b * 100)) : 0;
  // Things that need an answer: salary not entered yet, and an old or missing backup.
  function reminders() {
    const out = [], ago = n => C.addDays(today(), -n);
    const pay = C.nextPay(S, today()), added = S.incomes.filter(x => x.auto).sort((p, q) => p.date < q.date ? 1 : -1)[0];
    if (added) out.push(`<div class="info"><span>Your salary of ${inr(added.amount, 1)} was added for ${dName(added.date)}. Is that correct?</span><span class="row"><button data-act="payok">Yes</button><button data-act="editincome" data-id="${added.id}">Change</button><button class="link" data-act="paynot" data-id="${added.id}">Not received</button></span></div>`);
    else if (pay && pay <= C.addDays(today(), 7) && S.salary > 0) out.push(`<div class="info"><span>Your salary of ${inr(S.salary)} will be added on ${dName(pay)}.</span><button data-act="payday">Change</button></div>`);
    else if (!S.payday && S.salary > 0 && today() >= firstDay() && !S.incomes.some(x => x.type === 'salary' && x.date > ago(25))) out.push(`<div class="info"><span>Do you get your salary on the same day every month? Choose the day once, and the app adds it every month.</span><span class="row"><button data-act="payday">Choose salary day</button><button class="link" data-act="addsalary">Enter salary once</button></span></div>`);
    if (!S.demo && cloud.link() && CLOUDBAD.includes(cloud.state().code)) out.push(`<div class="info"><span>${esc(cloud.state().text)}</span><button data-act="${cloud.state().code === 'choose' ? 'ghpick' : 'ghopen'}">${cloud.state().code === 'choose' ? 'Choose data' : 'Open Settings'}</button></div>`);
    if (S.family === null && !S.sample && !S.demo) out.push('<div class="info"><span>How many people are in your family? Add them to see what you spend for each person.</span><span class="row"><button data-act="family">Choose family</button><button class="link" data-act="famskip">Skip</button></span></div>');
    const entries = S.expenses.length + S.incomes.length + S.shifts.length;
    if (!S.sample && !S.demo && !(cloud.link() && cloud.link().at) && entries >= 3 && !(S.lastBackup > ago(30)) && !(S.backupLater > ago(7))) out.push(`<div class="info"><span>${S.lastBackup ? `Your last backup was on ${dName(S.lastBackup)}.` : 'You have no backup yet.'} Your data is only in this browser.</span><span class="row"><button data-act="backup">Download backup</button><button class="link" data-act="later">Later</button></span></div>`);
    return out.join('');
  }

  function dashboard() {
    const d = C.dashboard(S, month, today()), r = d.row, max = Math.max(1, ...d.cats.map(c => Math.max(c.spent, c.budget)));
    const kp = [], o = C.owed(S, today());
    if (d.isNow) kp.push(['clock', 'blue', 'Month-end forecast', inr(d.forecast.balance), d.forecast.early ? 'Early estimate, will improve' : 'Left over at this speed', d.forecast.balance < 0]);
    else kp.push(['clock', 'blue', 'Average per day', inr(r.spent / C.daysIn(month)), `Over ${C.daysIn(month)} days`]);
    kp.push(['flag', 'orange', 'Biggest expense', d.top ? d.top.name : '–', d.top ? `${inr(d.top.spent)}, ${pct(d.top.spent, r.spent)}% of spending` : 'No expenses yet']);
    kp.push(['up', 'magenta', 'Biggest increase', d.rise ? d.rise.name : '–', d.rise ? `${inr(d.rise.change)} more than ${mName(d.prevMonth, 1)}` : 'Nothing higher than last month']);
    const parts = [d.dueTotal && 'bills', d.card && 'card dues', d.reserve && 'saving'].filter(Boolean), held = parts.length > 1 ? parts.slice(0, -1).join(', ') + ' and ' + parts[parts.length - 1] : parts[0] || '';
    const side = d.isNow
      ? ['You can spend today', inr(d.safePerDay), d.free < 0 ? `Nothing left after ${held}` : `Same each day for ${d.daysLeft} ${d.daysLeft === 1 ? 'day' : 'days'}${held ? ', after ' + held : ''}`]
      : ['Spent of money available', r.available > 0 ? pct(r.spent, r.available) + '%' : '–', `${inr(r.spent)} of ${inr(r.available)}`];

    const spentCats = d.cats.filter(c => c.spent > 0), lead6 = spentCats.slice(0, 6), rest = C.sum(spentCats.slice(6).map(c => c.spent));
    const strip = spentCats.length ? `<div class="strip" aria-hidden="true">${lead6.map(c => `<i class="${Icons.colour(c.icon)}" style="flex:${c.spent}" data-tip="${esc(c.name)}: ${inr(c.spent, 1)}, ${pct(c.spent, r.spent)}%"></i>`).join('')}${rest ? `<i class="k-gray" style="flex:${rest}" data-tip="All others: ${inr(rest, 1)}, ${pct(rest, r.spent)}%"></i>` : ''}</div>` : '';
    const bars = d.cats.map(c => {
      const over = c.budget && c.spent > c.budget;
      return `<button class="bar ${Icons.colour(c.icon)}" data-act="showcat" data-id="${c.id}" data-tip="${esc(c.name)}: ${inr(c.spent, 1)}${c.budget ? `, budget ${inr(c.budget)}` : ''}">
        ${Icons.tile(c.icon)}<span class="b"><span class="h"><span>${esc(c.name)}${over ? ` <small>▲ ${inr(c.spent - c.budget)} over budget</small>` : ''}</span><span class="num">${inr(c.spent)}</span></span>
        <span class="t"><span class="f" style="width:${Math.max(0, c.spent) / max * 100}%"></span>${c.budget ? `<span class="m" style="left:calc(${c.budget / max * 100}% - 2px)"></span>` : ''}</span></span></button>`;
    }).join('');

    const tmax = Math.max(1, ...d.trend.map(t => t.spent));
    const days = C.daysIn(month), lead = (asDate(month).getDay() + 6) % 7, dmax = Math.max(1, ...Object.values(d.daily));
    let cal = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map(x => `<b>${x}</b>`).join('') + '<span></span>'.repeat(lead);
    for (let i = 1; i <= days; i++) {
      const v = d.daily[i] || 0, day = C.dueDate(month, i), t = `${dName(day)}: ${v > 0 ? inr(v, 1) + ' spent' : v < 0 ? inr(-v, 1) + ' refunded' : 'nothing spent'}`;
      cal += `<button class="${v > 0 ? 'l' + Math.max(1, Math.ceil(Math.sqrt(v / dmax) * 4)) : ''}${day === today() ? ' now' : ''}" data-act="showday" data-day="${day}" data-tip="${t}" aria-label="${t}">${i}</button>`;
    }
    return `${sampleNote()}${reminders()}<div class="top"><h1>${mName(month)}</h1><div class="row">${picker()}${add}</div></div>
      <section class="hero num" aria-label="Carry forward">
        <div class="big"><div><p>${d.isNow ? 'Left this month' : 'Carried to next month'}</p><strong>${inr(r.balance)}</strong><p>${d.isNow ? (r.balance < 0 ? 'Overspent. This is taken from next month.' : 'Carries to next month') : (r.balance < 0 ? 'Overspent, taken from the next month' : 'Added to the next month')}</p>${d.isNow ? `<button class="glass" data-act="check">Check my balance</button>${S.lastCheck ? `<small>Last checked ${dName(S.lastCheck)}</small>` : ''}` : ''}</div>
          <div class="today"><p>${side[0]}</p><strong>${side[1]}</strong><p>${side[2]}</p></div></div>
        <dl class="n${r.moves ? 7 : 6}"><div><dt>Carried in</dt><dd>${inr(r.carried)}</dd></div>${term('Salary', r.salary)}${term('Part-time', r.part)}${term('Other income', r.other)}${term('Spent', r.spent, 1)}${term(r.saved < 0 ? 'From savings' : 'Saved', r.saved, 1)}${r.moves ? term('Dues and loans', r.moves) : ''}</dl>
      </section>
      <section class="card num earn" aria-label="Income and savings"><div class="who">${tile('cash', 'violet')}<div><p>Total income ${d.isNow ? 'this month' : 'in ' + mName(month)}</p><strong>${inr(r.income)}</strong></div></div>
        <dl><div><dt>Salary</dt><dd>${inr(r.salary)}</dd></div><div data-op="+"><dt>Part-time</dt><dd>${inr(r.part)}</dd></div><div data-op="+"><dt>Other income</dt><dd>${inr(r.other)}</dd></div><div class="cut"><dt>Saved ${d.isNow ? 'this month' : 'in the month'}</dt><dd>${inr(r.saved)}</dd></div><div><dt>Total savings</dt><dd>${inr(C.savingsOn(S, d.isNow ? today() : C.monthEnd(month)))}</dd></div></dl></section>
      ${kpis(kp, '', 'Key figures')}
      <div class="grid">
        <section class="card s6"><div class="li"><span class="who">${Icons.tile('save')}<h2>Monthly saving</h2></span>${d.isNow && d.toSave ? `<button data-act="savenow" data-n="${d.toSave}">Add saving</button>` : ''}</div>${savingView(d)}</section>
        <section class="card s6"><div class="li"><span class="who">${Icons.tile('work')}<h2>Part-time work</h2></span><button data-act="addshift">Add work day</button></div>
          <dl class="trio num"><div><dt>Received</dt><dd>${inr(r.part)}</dd></div><div><dt>Expenses</dt><dd>${inr(d.partCost)}</dd></div><div><dt>You keep</dt><dd class="${r.part - d.partCost < 0 ? 'bad' : ''}">${inr(r.part - d.partCost)}</dd></div></dl>
          <p class="mute num">${workLine(C.work(S, month, today()))}</p><button class="link" data-act="gowork" style="margin-left:-8px">See work days</button>${S.part.cat ? '<button class="link" data-act="partexp">Add part-time expense</button>' : ''}</section>
        ${o.lent || o.borrowed || o.card ? `<section class="card s12"><div class="li"><span class="who">${tile('people', 'blue')}<h2>Owed</h2></span><a class="btn" href="#entries/owed">See details</a></div><dl class="trio num"><div><dt>Others owe you</dt><dd>${inr(o.lent)}</dd></div><div><dt>You owe people</dt><dd>${inr(o.borrowed)}</dd></div><div><dt>Credit card due</dt><dd>${inr(o.card)}</dd></div></dl></section>` : ''}
        <section class="card s7"><h2>Where the money went</h2>${strip}${bars || '<p class="mute">Add your first expense to see where the money goes.</p>'}
          ${d.cats.some(c => c.budget) ? '<p class="mute" style="margin-top:10px">The thin line marks the budget.</p>' : bars ? '<p class="mute" style="margin-top:10px">Set budgets in Plan to get alerts here.</p>' : ''}</section>
        <section class="card s5"><h2>Daily spending</h2><div class="cal">${cal}</div><p class="mute" style="margin-top:10px">Stronger colour means more spent. Select a day to see its expenses.</p></section>
        ${d.isNow ? `<section class="card s6"><h2>Still to pay this month</h2>${d.due.length ? d.due.map(x => `<div class="li"><span class="who">${Icons.tile(cat(x.cat).icon)}<span>${esc(x.name)}<br><span class="mute${x.due < today() ? ' bad' : ''}">${x.due < today() ? 'Was due' : 'Due'} ${dName(x.due)}</span></span></span><span class="row num">${inr(x.amount, 1)}<button data-act="paid" data-id="${x.id}">Mark paid</button></span></div>`).join('') : `<p class="mute">${S.recurring.length ? 'All repeating bills are paid.' : 'Add rent, EMI and bills in Plan. They will show here each month until paid.'}</p>`}</section>` : ''}
        <section class="card ${d.isNow ? 's6' : 's12'}"><h2>Spent each month</h2><div class="trend num">${d.trend.map(t => `<div class="${t.month === month ? 'on' : ''}">${inr(t.spent)}<i style="height:${Math.max(0, t.spent) / tmax * 145}px"></i></div>`).join('')}</div>
          <div class="tl">${d.trend.map(t => `<span>${mName(t.month, 1)}</span>`).join('')}</div></section>
        <section class="card s6"><h2>Fixed and flexible</h2>${r.spent > 0 ? `<div class="split"><i style="flex:${Math.max(0, d.fixed)}"></i><i style="flex:${Math.max(0, d.flexible)}"></i></div>
          <p class="num"><i class="sw a"></i>Fixed (rent, EMI, bills): <b>${inr(d.fixed)}</b></p><p class="num"><i class="sw"></i>Flexible (you can cut this): <b>${inr(d.flexible)}</b></p>` : '<p class="mute">No expenses in this month.</p>'}</section>
        <section class="card s6"><h2>Savings goal</h2>${goalView()}</section>
      </div>`;
  }

  const workLine = w => [`${w.days} ${w.days === 1 ? 'day' : 'days'} worked${w.days ? `, about ${inr(w.perDay)} a day` : ''}.`, w.toReceive ? `${inr(w.toReceive)} still to receive.` : '', w.upcoming ? `${w.upcoming} upcoming.` : ''].filter(Boolean).join(' ');

  const dayName = d => asDate(d).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  function partTab() {
    const w = C.work(S, month, today()), d = C.dashboard(S, month, today());
    const list = S.shifts.filter(x => C.monthOf(x.date) === month).sort((a, b) => a.date < b.date ? 1 : -1);
    const older = w.unpaid.filter(x => C.monthOf(x.date) !== month);
    const day = x => dayName(x.date);
    const line = x => `<div class="li"><span class="who">${Icons.tile('work')}<span>${esc(x.place || 'Part-time work')}<br><span class="mute">${day(x)}, ${x.paidOn ? (x.paidOn === x.date ? 'paid same day' : `paid ${dName(x.paidOn)}`) : x.date > today() ? 'upcoming' : '<span class="bad">not paid yet</span>'}</span></span></span>
      <span class="row num wrow"><b>${inr(x.amount, 1)}</b>${!x.paidOn && x.date <= today() ? `<button data-act="received" data-id="${x.id}">Received</button>` : ''}<button class="link" data-act="editshift" data-id="${x.id}" aria-label="Edit work on ${day(x)}">Edit</button><button class="link bad" data-act="delshift" data-id="${x.id}" aria-label="Delete work on ${day(x)}">Delete</button></span></div>`;
    const kp = [['months', 'blue', 'Days worked', w.days, w.days ? `About ${inr(w.perDay)} a day` : 'None in this month'],
      ['up', 'green', 'Received this month', inr(w.received), `${inr(C.r2(w.received - d.partCost))} after ${inr(d.partCost)} expenses`],
      ['clock', 'orange', 'Still to receive', inr(w.toReceive), w.unpaid.length ? `From ${w.unpaid.length} ${w.unpaid.length === 1 ? 'entry' : 'entries'}, all months` : 'Everything is paid']];
    return `${kpis(kp, '', 'Work figures')}
      ${older.length ? `<section class="card" style="margin-top:16px"><h2>Not paid, from other months</h2>${older.map(line).join('')}</section>` : ''}
      <section class="card" style="margin-top:16px"><h2>${mName(month)}</h2>${list.map(line).join('') || '<p class="mute">No work days in this month. Add one when work is announced, or after you finish.</p>'}</section>`;
  }

  function shiftForm(x, title) {
    const places = [...new Set(S.shifts.map(s => s.place).filter(Boolean))], last = S.shifts[S.shifts.length - 1];
    const v = x || { date: startDate(), amount: last ? last.amount : '', place: last ? last.place : '', paidOn: '' };
    openForm('shift', title || (x ? 'Edit work day' : 'Add work day'), x && x.id, `
      <label>Day worked<input name="date" type="date" min="${S.startMonth}-01" value="${v.date}"></label>
      <label>Wage for the day (₹)<input name="amount" type="number" inputmode="decimal" min="0.01" step="0.01" value="${v.amount}" autofocus></label>
      <label>Work or place (optional)<input name="place" list="places" maxlength="80" value="${esc(v.place)}"></label><datalist id="places">${places.map(p => `<option value="${esc(p)}"></option>`).join('')}</datalist>
      <label>Money received on<input name="paidOn" type="date" max="${today()}" value="${v.paidOn || ''}"></label>
      ${!x && S.part.cat ? '<label class="w">Travel or food cost that day (₹, optional)<input name="cost" type="number" inputmode="decimal" min="0" step="0.01"></label>' : ''}
      <p class="mute w">Leave the received date empty until you are paid. It can be any date, and the money counts in that month.</p>
      <p class="err w" role="alert"></p><div class="acts w"><button type="button" data-act="close">Cancel</button><button class="pri">Save</button></div>`);
  }

  const ring = (n, label, colour = '') => `<div class="ring num ${colour}" role="img" aria-label="${n}% ${label}" style="--p:${n}"><span>${n}%</span></div>`;
  function savingView(d) {
    const min = S.save.min, got = d.row.put, out = d.row.taken ? ` ${inr(d.row.taken)} was taken out this month.` : '';
    if (!min) return `<p class="num"><b>${inr(got)}</b> saved.${out} Set a monthly minimum in Plan.</p>`;
    const done = Math.min(100, Math.floor(got / min * 100));
    const text = !d.toSave ? 'Minimum reached for this month.' : d.isNow ? `${inr(d.toSave)} still to save. It is kept out of what you can spend.` : month > nowMonth() ? 'This month has not started.' : `${inr(d.toSave)} short of the minimum.`;
    return `<div class="ringrow">${ring(done, 'of monthly saving done', 'k-green')}<div><p class="num"><b class="lead">${inr(got)}</b> of at least ${inr(min)}</p><p class="mute num">${text}${out}</p></div></div>`;
  }
  function goalView() {
    const g = C.goalProgress(S, today());
    if (!g) return '<p class="mute">Set a target in Plan, such as an emergency fund.</p>';
    return `<div class="ringrow">${ring(Math.floor(g.pct), 'saved')}<div><p><b>${esc(S.goal.name)}</b></p>
      <p class="num"><b class="lead">${inr(g.saved)}</b> of ${inr(S.goal.target)}</p>
      <p class="mute num">${g.left === 0 ? 'Goal reached.' : g.finish ? `Saving about ${inr(g.perMonth)} a month. Finish around ${mName(g.finish)}.` : 'Add to your savings to move this forward.'}</p></div></div>`;
  }

  function expenseRows() {
    const q = filter.q.trim().toLowerCase();
    const list = S.expenses.filter(e => C.monthOf(e.date) === month && (!filter.cat || e.cat === filter.cat) && (!filter.day || e.date === filter.day)
      && (!q || (e.note + ' ' + cat(e.cat).name + ' ' + e.pay + (e.who ? ' ' + whoName(e.who) : '')).toLowerCase().includes(q))).sort((a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : 0);
    if (!list.length) return `<p class="mute">${q || filter.cat || filter.day ? 'No expenses match. Clear the filters to see all.' : 'No expenses in this month yet.'}</p>`;
    return `<p class="num" style="margin-bottom:8px">${list.length} ${list.length === 1 ? 'expense' : 'expenses'}, total <b>${inr(C.sum(list.map(e => e.amount)), 1)}</b>${(v => v ? `, including ${inr(v, 1)} saved` : '')(C.sum(list.filter(e => e.cat === S.save.cat).map(e => e.amount)))}</p>
      <div class="scroll"><table class="log"><thead><tr><th>Date</th><th>Category</th><th>Details</th><th>Paid by</th><th class="r">Amount</th><th></th></tr></thead><tbody>
      ${list.map(e => `<tr><td class="date">${dName(e.date)}</td><td class="cat"><span class="who">${Icons.tile(cat(e.cat).icon)}${esc(cat(e.cat).name)}</span></td><td class="note">${e.refund ? '<span class="tag">Refund</span> ' : ''}${e.who ? `<span class="tag">${esc(whoName(e.who))}</span> ` : ''}${esc(e.note)}</td><td class="pay">${esc(e.pay)}</td><td class="r num amt">${inr(e.amount, 1)}</td>
        <td class="r act"><button class="link" data-act="edit" data-id="${e.id}" aria-label="Edit ${esc(e.note || cat(e.cat).name)}, ${dName(e.date)}">Edit</button><button class="link bad" data-act="del" data-id="${e.id}" aria-label="Delete ${esc(e.note || cat(e.cat).name)}, ${dName(e.date)}">Delete</button></td></tr>`).join('')}</tbody></table></div>`;
  }
  const expensesTab = () => `<section class="card"><div class="row" style="margin-bottom:16px">
        <input id="q" type="search" autocomplete="off" placeholder="Search details" aria-label="Search details" value="${esc(filter.q)}" style="flex:1 1 180px;width:auto">
        <select id="fcat" aria-label="Category" style="flex:1 1 170px;width:auto"><option value="">All categories</option>${catOptions(filter.cat)}</select>
        ${filter.day ? `<button data-act="clearday">${dName(filter.day)} ✕</button>` : ''}
        <button data-act="csv">Download for Excel</button></div><div id="rows">${expenseRows()}</div></section>`;

  const byDate = (a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : 0;
  const inMonth = x => C.monthOf(x.date) === month;
  // A line in a list: icon, two rows of text, amount and buttons. `kind` names the list for edit and delete.
  const line = (icon, title, sub, amount, kind, id, edit, extra = '') => `<div class="li"><span class="who">${icon}<span>${title}<br><span class="mute">${sub}</span></span></span><span class="row num wrow"><b>${amount}</b>${extra}${edit ? `<button class="link" data-act="${edit}" data-id="${id}" aria-label="Edit ${title}">Edit</button>` : ''}<button class="link bad" data-act="drop" data-kind="${kind}" data-id="${id}" aria-label="Delete ${title}">Delete</button></span></div>`;

  function incomeTab() {
    const t = C.totals(S, month + '-01', C.monthEnd(month)), list = S.incomes.filter(inMonth).sort(byDate);
    return `${kpis([['cash', 'violet', 'Salary', inr(t.salary), t.salary ? 'Counts from the day you got it' : 'Not entered for this month'], ['work', 'orange', 'Part-time', inr(t.part), 'Comes from your work days'], ['up', 'blue', 'Other income', inr(t.other), 'Gifts, interest, things you sold']], '', 'Income figures')}
      <section class="card" style="margin-top:16px"><h2>Salary and other income</h2>${list.map(x => line(tile('cash', x.type === 'salary' ? 'violet' : 'blue'), x.type === 'salary' ? 'Salary' : esc(x.note || 'Other income'), dayName(x.date) + (x.type === 'salary' && x.note ? ', ' + esc(x.note) : ''), inr(x.amount, 1), 'incomes', x.id, 'editincome')).join('') || '<p class="mute">No salary or other income in this month. Add it on the day you receive it.</p>'}</section>`;
  }

  function savingsTab() {
    const t = C.totals(S, month + '-01', C.monthEnd(month));
    const list = [...S.expenses.filter(e => e.cat === S.save.cat && inMonth(e)).map(x => ({ x, put: 1, date: x.date })), ...S.withdrawals.filter(inMonth).map(x => ({ x, date: x.date }))].sort(byDate);
    return `${kpis([['save', 'green', 'Total savings', inr(C.savingsOn(S, today())), S.save.start ? `Includes ${inr(S.save.start)} from before` : 'Add earlier savings in Plan'], ['up', 'blue', 'Added this month', inr(t.put), S.save.min ? `Minimum is ${inr(S.save.min)}` : 'No monthly minimum'], ['clock', 'orange', 'Taken out this month', inr(t.taken), 'Added back to your balance']], '', 'Savings figures')}
      <section class="card" style="margin-top:16px"><div class="li"><h2>${mName(month)}</h2><button data-act="takeout">Take money out</button></div>${list.map(({ x, put }) => put ? line(tile('save', 'green'), esc(x.note || 'Saving'), `${dayName(x.date)}, added`, inr(x.amount, 1), 'expenses', x.id, 'edit') : line(tile('save', 'orange'), esc(x.note || 'Taken out'), `${dayName(x.date)}, taken out`, '−' + inr(x.amount, 1), 'withdrawals', x.id, 'edittake')).join('') || '<p class="mute">No savings added or taken out in this month.</p>'}</section>`;
  }

  function owedTab() {
    const o = C.owed(S, today());
    const loans = kind => S.loans.filter(l => l.kind === kind).sort((a, b) => (C.loanLeft(a) > 0 ? 0 : 1) - (C.loanLeft(b) > 0 ? 0 : 1) || byDate(a, b)).map(l => {
      const left = C.loanLeft(l), lent = kind === 'lent', verb = lent ? 'returned' : 'paid back';
      return `${line(tile('people', lent ? 'aqua' : 'red'), esc(l.person), `${dName(l.date)}, ${inr(l.amount, 1)}${l.note ? ', ' + esc(l.note) : ''}${left ? '' : ', settled'}`, left ? inr(left, 1) + ' left' : 'Settled', 'loans', l.id, 'editloan', left ? `<button data-act="repay" data-id="${l.id}">${lent ? 'Got money' : 'Paid back'}</button>` : '')}
        ${l.payments.map(p => `<p class="sub num mute">${inr(p.amount, 1)} ${verb} on ${dName(p.date)}<button class="link bad" data-act="droppay" data-id="${l.id}" data-p="${p.id}" aria-label="Delete ${inr(p.amount, 1)} ${verb}">Delete</button></p>`).join('')}`;
    }).join('');
    const pays = [...S.card.pays].sort(byDate).slice(0, 12);
    return `${kpis([['people', 'aqua', 'Others owe you', inr(o.lent), 'Not counted until returned'], ['people', 'red', 'You owe people', inr(o.borrowed), 'Not held back from your spending'], ['card', 'blue', 'Credit card due', inr(o.card), 'Held back from what you can spend']], '', 'Money owed')}
      <div class="grid"><section class="card s6"><div class="li"><h2>Money you lent</h2><button data-act="addloan" data-kind="lent">Add lent</button></div>${loans('lent') || '<p class="mute">Nobody owes you money.</p>'}</section>
      <section class="card s6"><div class="li"><h2>Money you borrowed</h2><button data-act="addloan" data-kind="borrowed">Add borrowed</button></div>${loans('borrowed') || '<p class="mute">You owe nobody money.</p>'}</section>
      <section class="card s12"><div class="li"><h2>Credit card</h2>${o.card ? '<button data-act="paycard">Record card payment</button>' : ''}</div><p class="mute">Expenses paid by credit card count as spent on that day. Your balance goes down only when you pay the card bill.</p>
        ${pays.map(p => line(tile('card', 'blue'), 'Card bill paid', dayName(p.date), inr(p.amount, 1), 'cardpays', p.id)).join('')}</section></div>`;
  }

  function entries() {
    const views = { expenses: expensesTab, part: partTab, income: incomeTab, savings: savingsTab, owed: owedTab };
    const main = { expenses: ['add', 'Add expense'], part: ['addshift', 'Add work day'], income: ['addincome', 'Add income'], savings: ['savenow', 'Add saving'], owed: ['', ''] }[tab];
    return `${sampleNote()}<div class="top"><h1>Entries</h1><div class="row">${tab === 'owed' ? '' : picker()}${main[0] ? `<button class="pri" data-act="${main[0]}">${main[1]}</button>` : ''}</div></div>
      <nav class="tabs" aria-label="Entries">${TABS.map(([k, x]) => `<a href="#entries/${k}"${k === tab ? ' aria-current="page"' : ''}>${x}</a>`).join('')}</nav>${views[tab]()}`;
  }

  const KINDS = [['week', 'Week'], ['month', 'Month'], ['year', 'Year'], ['fy', 'Year, April to March'], ['custom', 'Custom dates']];
  const yearName = d => rep.kind === 'fy' ? `${d.slice(0, 4)}–${String(+d.slice(0, 4) + 1).slice(2)}` : d.slice(0, 4);
  const repRange = () => rep.kind === 'custom' ? { from: rep.from, to: rep.to } : C.rangeFor(rep.kind, rep.at);
  const isMonths = (a, b) => a.endsWith('-01') && b === C.dueDate(C.monthOf(b), 31);
  function rangeName(a, b) {
    if (a === b) return dName(a);
    if (!isMonths(a, b)) return `${dName(a)} to ${dName(b)}`;
    return C.monthOf(a) === C.monthOf(b) ? mName(C.monthOf(a)) : `${mName(C.monthOf(a))} to ${mName(C.monthOf(b))}`;
  }
  const rowName = (r, unit) => unit === 'day' ? asDate(r.from).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })
    : unit === 'week' ? `${dName(r.from).replace(/ \d{4}$/, '')} – ${dName(r.to).replace(/ \d{4}$/, '')}` : unit === 'month' ? mName(C.monthOf(r.from), 1) : r.from.slice(0, 4);

  function repPicker(g) {
    const kind = `<select id="rkind" aria-label="Report type" style="width:auto">${options(KINDS, rep.kind)}</select>`;
    const first = S.startMonth + '-01';
    if (rep.kind === 'custom') return `${kind}<label class="inl">From <input id="rfrom" type="date" min="${first}" value="${g.from}"></label><label class="inl">To <input id="rto" type="date" min="${first}" value="${g.to}"></label>`;
    let pick;
    if (rep.kind === 'week') pick = `<input id="rat" type="date" min="${first}" max="${today()}" value="${rep.at}" aria-label="Any day in the week" style="width:auto">`;
    else {
      const list = [], end = today() > first ? today() : first;
      for (let r = C.rangeFor(rep.kind, first); r.from <= end; r = C.rangeFor(rep.kind, C.addDays(r.to, 1))) list.unshift([r.from, rep.kind === 'month' ? mName(C.monthOf(r.from)) : yearName(r.from)]);
      pick = `<select id="rat" aria-label="Period" style="width:auto">${options(list, g.from)}</select>`;
    }
    return `${kind}<button class="ico" data-act="repmove" data-n="-1" aria-label="Previous"${g.from <= first ? ' disabled' : ''}>‹</button>${pick}<button class="ico" data-act="repmove" data-n="1" aria-label="Next"${g.to >= today() ? ' disabled' : ''}>›</button>`;
  }

  function reports() {
    const first = S.startMonth + '-01';
    if (rep.at < first) rep.at = first;
    if (rep.kind === 'custom' && !rep.from) { rep.to = today() < first ? first : today(); rep.from = C.addDays(rep.to, -29) < first ? first : C.addDays(rep.to, -29); }
    const g = repRange(), y = C.report(S, g.from, g.to, today());
    const head = `${sampleNote()}<div class="top"><h1>Reports</h1><div class="row">${repPicker(g)}</div></div>
      ${rep.kind === 'custom' ? `<div class="row noprint" style="margin:-8px 0 16px">${[[7, 'Last 7 days'], [30, 'Last 30 days'], [90, 'Last 90 days']].map(([n, x]) => `<button data-act="replast" data-n="${n}">${x}</button>`).join('')}</div>` : ''}`;
    if (!y) return `${head}<section class="card"><p class="mute">Nothing to show for these dates. Your records start in ${mName(S.startMonth)}.</p></section>`;
    const t = y.total, long = y.unit === 'month' || y.unit === 'year', unit = { day: 'day', week: 'week', month: 'month', year: 'year' }[y.unit];
    const series = long ? [['violet', 'income', 'Income'], ['orange', 'spent', 'Spent'], ['aqua', 'saved', 'Saved']] : [['orange', 'spent', 'Spent']];
    const top = Math.max(1, ...y.live.map(r => Math.max(...series.map(x => r[x[1]])))), n = y.rows.length, step = n <= 12 ? 1 : n <= 18 ? 3 : 5;
    const short = r => y.unit === 'day' ? (n <= 7 ? asDate(r.from).toLocaleDateString('en-IN', { weekday: 'short' }) : +r.from.slice(8)) : y.unit === 'week' ? asDate(r.from).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
      : y.unit === 'month' ? asDate(r.from).toLocaleDateString('en-IN', { month: n <= 6 ? 'short' : 'narrow' }) : r.from.slice(0, 4);
    const chart = y.rows.map((r, i) => `<div${r.empty ? '' : ` data-tip="${rowName(r, y.unit)}: ${series.map(x => `${x[2].toLowerCase()} ${inr(r[x[1]])}`).join(', ')}"`}><span class="cols">${r.empty ? '' : series.map(x => `<i class="k-${x[0]}" style="height:${Math.max(0, r[x[1]]) / top * 100}%"></i>`).join('')}</span><span class="mute">${i % step ? '&nbsp;' : short(r)}</span></div>`).join('');
    const cmp = C.compare(S, rep.kind, g.from, g.to, today()), before = { week: 'the week before', month: 'the month before', year: 'the year before', fy: 'the year before', custom: 'the same number of days before' }[rep.kind];
    const net = C.r2(t.part - y.partCost), cmax = y.cats.length ? y.cats[0].spent : 1;
    const kp = [
      [Icons.ui('up'), 'blue', 'Spending compared', !cmp ? '–' : cmp.change === 0 ? 'Same' : `${inr(Math.abs(cmp.change))} ${cmp.change > 0 ? 'more' : 'less'}`, !cmp ? 'No full period before this one' : `${cmp.change === 0 ? 'as' : 'than'} ${before}${cmp.running && rep.kind !== 'custom' ? ', same number of days' : ''}`],
      [Icons.ui('flag'), 'magenta', `Highest spending ${unit}`, y.highest ? rowName(y.highest, y.unit) : '–', y.highest ? `${inr(y.highest.spent)}, average ${inr(y.average || 0)} a ${long ? unit : 'day'}` : 'No expenses yet'],
      [Icons.ui('plan'), 'green', 'Saved from income', y.savedRate == null ? inr(t.saved) : Math.round(y.savedRate * 100) + '%', y.months && S.save.min ? `Minimum reached in ${y.minReached} of ${y.months} ${y.months === 1 ? 'month' : 'months'}` : `${inr(t.saved)} saved`],
      [Icons.ui('work'), 'orange', 'Part-time, after expenses', inr(net), `${inr(t.part)} received, ${inr(y.partCost)} spent`, net < 0]];
    const rows = y.unit === 'day' ? y.live.filter(r => r.income || r.spent || r.saved || r.moves) : y.live, moved = y.live.some(r => r.moves), cols = ['salary', 'part', 'other', 'income', 'spent', 'saved', ...(moved ? ['moves'] : [])];
    return `${head}
      <section class="hero num" aria-label="Totals"><p>${rangeName(y.from, y.to)}${y.now ? ', so far' : ''}</p>
        <div class="sum"><div><p>Income</p><strong>${inr(t.income)}</strong></div><div><p>Spent</p><strong>${inr(t.spent)}</strong></div><div><p>Saved</p><strong>${inr(t.saved)}</strong></div></div>
        <dl class="n${t.moves ? 5 : 4}"><div><dt>Balance at start</dt><dd>${inr(y.opening)}</dd></div><div data-op="+"><dt>Income</dt><dd>${inr(t.income)}</dd></div><div data-op="−"><dt>Spent and saved</dt><dd>${inr(C.r2(t.spent + t.saved))}</dd></div>${t.moves ? term('Dues and loans', t.moves) : ''}<div data-op="="><dt>Balance at end</dt><dd>${inr(y.closing)}</dd></div></dl></section>
      <section class="kpis four num" aria-label="Key figures">${kp.map(k => `<div class="card"><span class="tile k-${k[1]}">${k[0]}</span><div><p>${k[2]}</p><strong class="${k[5] ? 'bad' : ''}">${k[3]}</strong><p>${k[4]}</p></div></div>`).join('')}</section>
      <div class="grid">
        <section class="card s7"><h2>${long ? `${unit === 'month' ? 'Month by month' : 'Year by year'}` : `Spent each ${unit}`}</h2>${long ? `<p class="keys">${series.map(x => `<span><i class="sw k-${x[0]}"></i>${x[2]}</span>`).join('')}</p>` : ''}<div class="ychart${n > 18 ? ' many' : ''}" style="grid-template-columns:repeat(${n},minmax(0,1fr))">${chart}</div></section>
        <section class="card s5"><h2>Where income came from</h2>${t.income ? [['Salary', t.salary, 'violet'], ['Part-time', t.part, 'orange'], ['Other income', t.other, 'blue']].map(([a, v, c]) => `<div class="inc k-${c}"><p class="h"><span>${a}</span><span class="num">${inr(v)} <span class="mute">${Math.round(v / t.income * 100)}%</span></span></p><span class="t"><span class="f" style="width:${v / t.income * 100}%"></span></span></div>`).join('') : '<p class="mute">No income in these dates.</p>'}</section>
        <section class="card s12"><h2>Biggest expenses</h2><div class="ycats">${y.cats.map(c => `<div class="bar ${Icons.colour(c.icon)}">${Icons.tile(c.icon)}<span class="b"><span class="h"><span>${esc(c.name)}</span><span class="num">${inr(c.spent)} <span class="mute">${pct(c.spent, t.spent)}%</span></span></span><span class="t"><span class="f" style="width:${cmax > 0 ? Math.max(0, c.spent) / cmax * 100 : 0}%"></span></span></span></div>`).join('') || '<p class="mute">No expenses in these dates.</p>'}</div></section>
        ${S.family && S.family.length && y.people.length ? `<section class="card s12"><h2>Spent for each person</h2><div class="ycats">${y.people.map(p => `<div class="inc k-blue"><p class="h"><span>${esc(p.name)}</span><span class="num">${inr(p.spent)} <span class="mute">${pct(p.spent, t.spent)}%</span></span></p><span class="t"><span class="f" style="width:${y.people[0].spent > 0 ? Math.max(0, p.spent) / y.people[0].spent * 100 : 0}%"></span></span></div>`).join('')}</div></section>` : ''}
        <section class="card s12"><div class="li"><h2>Details by ${unit}</h2><span class="row noprint"><button data-act="repcsv">Download for Excel</button><button data-act="print">Print or save PDF</button></span></div>
          ${rows.length ? `<div class="scroll"><table class="num"><thead><tr><th>${unit[0].toUpperCase() + unit.slice(1)}</th><th class="r">Salary</th><th class="r">Part-time</th><th class="r">Other</th><th class="r">Total income</th><th class="r">Spent</th><th class="r">Saved</th>${moved ? '<th class="r">Dues and loans</th>' : ''}<th class="r">Balance</th></tr></thead><tbody>
          ${rows.map(r => `<tr><td style="white-space:nowrap">${rowName(r, y.unit)}</td>${[...cols, 'balance'].map(k => `<td class="r${r[k] < 0 ? ' bad' : ''}">${inr(r[k])}</td>`).join('')}</tr>`).join('')}
          </tbody><tfoot><tr><th>Total</th>${cols.map(k => `<td class="r"><b>${inr(t[k])}</b></td>`).join('')}<td></td></tr></tfoot></table></div>` : '<p class="mute">Nothing entered for these dates.</p>'}</section>
      </div>`;
  }

  function plan() {
    const g = S.goal;
    return `${sampleNote()}<div class="top"><h1>Plan</h1></div>
      <section class="card" style="margin-bottom:16px"><h2>Monthly saving</h2><p class="mute" style="margin-bottom:14px">This amount is set aside before the dashboard tells you what you can spend.</p>
        <form id="save" class="form" novalidate autocomplete="off"><label>Save at least, each month (₹)<input name="min" type="number" inputmode="decimal" min="0" step="0.01" value="${S.save.min}"></label><label>Count this category as saving<select name="cat">${catOptions(S.save.cat)}</select></label><label>Savings you already had (₹)<input name="start" type="number" inputmode="decimal" min="0" step="0.01" value="${S.save.start}"></label>
          <p class="err w" role="alert"></p><div class="w"><button>Save</button></div></form></section>
      <section class="card"><div class="li"><h2>Repeating bills</h2><button data-act="addbill">Add bill</button></div>
        ${S.recurring.map(r => `<div class="li"><span class="who">${Icons.tile(cat(r.cat).icon)}<span>${esc(r.name)}<br><span class="mute">Day ${r.day} each month, ${esc(cat(r.cat).name)}${r.until ? (r.until < nowMonth() ? `, ended ${mName(r.until, 1)}` : `, last one ${mName(r.until, 1)}`) : ''}</span></span></span><span class="row num wrow"><b>${inr(r.amount, 1)}</b><button class="link" data-act="editbill" data-id="${r.id}" aria-label="Edit ${esc(r.name)}">Edit</button><button class="link bad" data-act="delrec" data-id="${r.id}" aria-label="Remove ${esc(r.name)}">Remove</button></span></div>`).join('') || '<p class="mute">Add rent, EMI, school fees or mobile bills once. The dashboard reminds you each month.</p>'}</section>
      <section class="card" style="margin-top:16px"><h2>Savings goal</h2>
        <form id="goal" class="form" novalidate autocomplete="off"><label>Goal name<input name="name" maxlength="60" value="${g ? esc(g.name) : ''}"></label><label>Target (₹)<input name="target" type="number" inputmode="decimal" min="1" step="0.01" value="${g ? g.target : ''}"></label>
          <p class="mute w">The goal follows your total savings.</p>
          <p class="err w" role="alert"></p><div class="w row"><button>Save goal</button>${g ? '<button type="button" class="link bad" data-act="delgoal">Remove goal</button>' : ''}</div></form></section>
      <section class="card" style="margin-top:16px"><div class="li"><h2>Categories and budgets</h2><button data-act="addcat">Add category</button></div><p class="mute" style="margin-bottom:8px">You can also type a new category while adding an expense. Leave a budget at 0 for no limit. Tick Fixed for costs you cannot easily cut.</p>
        <div class="scroll"><table><thead><tr><th>Icon</th><th>Category</th><th>Monthly budget (₹)</th><th>Fixed</th><th></th></tr></thead><tbody>
        ${S.categories.map(c => `<tr><td><button class="pick" id="i-${c.id}" data-act="icon" data-id="${c.id}" aria-label="Change icon for ${esc(c.name)}">${Icons.tile(c.icon)}</button></td><td><input id="n-${c.id}" data-cat="name" data-id="${c.id}" maxlength="40" value="${esc(c.name)}" aria-label="Category name"></td>
          <td><input id="b-${c.id}" type="number" inputmode="decimal" min="0" step="0.01" data-cat="budget" data-id="${c.id}" value="${c.budget}" aria-label="Budget for ${esc(c.name)}"></td>
          <td><input id="f-${c.id}" type="checkbox" data-cat="fixed" data-id="${c.id}"${c.fixed ? ' checked' : ''} aria-label="${esc(c.name)} is fixed"></td>
          <td class="r"><button class="link bad" data-act="delcat" data-id="${c.id}" aria-label="Remove ${esc(c.name)}">Remove</button></td></tr>`).join('')}</tbody></table></div></section>`;
  }

  const pinField = (name, label) => `<label>${label}<input name="${name}" type="password" inputmode="numeric" maxlength="8" autocomplete="one-time-code"></label>`;
  // Shown only to the owner. The demo user's Settings has no sign of it.
  function demoCard() {
    const form = `<form id="newpin" class="form" novalidate autocomplete="off">${pinField('pin', Lock.ready() ? 'New PIN (4 to 8 digits)' : 'Choose a PIN (4 to 8 digits)')}${pinField('again', 'Enter it again')}<p class="err w" role="alert"></p><div class="w"><button>${Lock.ready() ? 'Change PIN' : 'Save PIN'}</button></div></form>`;
    return `<section class="card" style="margin-top:16px"><h2>Demo user</h2>${Lock.ready()
      ? `<p>To switch, press and hold the name <b>My Expenses</b> at the top for 2 seconds. Going to the demo is immediate. Coming back needs your PIN.</p>
        <label class="chk" style="margin:14px 0"><input id="alwaysdemo" type="checkbox"${Lock.alwaysDemo() ? ' checked' : ''}>Always open with the demo user</label>
        <button class="pri" data-act="godemo">Switch to demo user</button><hr>${form}`
      : `<p style="margin-bottom:14px">Show the website to friends with made-up data. Your own data stays hidden until you enter your PIN. Remember the PIN, because it cannot be recovered.</p>${form}`}</section>`;
  }

  function settings() {
    return `${sampleNote()}<div class="top"><h1>Settings</h1></div>
      <section class="card" style="margin-bottom:16px"><h2>Appearance</h2><label style="max-width:320px">Colours<select id="look">${options([['auto', 'Same as my device'], ['light', 'Light'], ['dark', 'Dark']], Theme.choice())}</select></label></section>
      <section class="card"><h2>Starting point</h2><form id="begin" class="form" novalidate autocomplete="off"><label>First month<input name="month" type="month" value="${S.startMonth}" placeholder="2027-01"></label>
        <label>Money in hand before it (₹)<input name="opening" type="number" inputmode="decimal" step="0.01" value="${S.opening}"></label><label>Credit card due at that time (₹)<input name="card" type="number" inputmode="decimal" min="0" step="0.01" value="${S.card.start}"></label><p class="err w" role="alert"></p><div class="w"><button>Save</button></div></form></section>
      <section class="card" style="margin-top:16px"><h2>Monthly salary</h2><p>${S.payday && S.salary > 0 ? `${inr(S.salary)} is added on ${payText()}. Next: ${dName(C.nextPay(S, today()))}.` : 'No fixed salary day. You add your salary yourself.'}</p><button data-act="payday" style="margin-top:14px">${S.payday ? 'Change salary' : 'Choose salary day'}</button></section>
      <section class="card" style="margin-top:16px"><h2>Family</h2><p>${S.family && S.family.length ? `You and ${S.family.map(p => esc(p.name)).join(', ')}: ${S.family.length + 1} people.` : 'Nobody added yet.'}</p><button data-act="family" style="margin-top:14px">${S.family && S.family.length ? 'Change family' : 'Choose family'}</button></section>
      <section class="card" style="margin-top:16px"><h2>Backup</h2><p>${!S.demo && cloud.link() ? 'Your data is saved in this browser and in your GitHub project. You can still download your own copy.' : 'Your data is saved only in this browser on this device. If the browser data is cleared, it is lost, so download a backup every month.'} ${S.lastBackup ? `Last backup: ${dName(S.lastBackup)}.` : 'You have no backup yet.'}</p>
        <div class="row" style="margin-top:14px"><button data-act="backup">Download backup</button><button data-act="restore">Restore from backup</button><input id="file" type="file" accept=".json,application/json" hidden></div></section>
      ${S.demo ? '' : cloudCard() + demoCard()}
      <section class="card" style="margin-top:16px"><h2>Start again</h2><p class="mute">Removes everything saved in this browser.</p><button data-act="erase" style="margin-top:14px" class="bad">Erase all data</button></section>`;
  }

  const views = { dashboard, entries, reports, plan, settings };
  function render() {
    const f = document.activeElement, id = f && view.contains(f) && f.id;
    document.querySelector('.side').hidden = !S.ready;
    document.body.style.display = S.ready ? '' : 'block';
    $('nav').innerHTML = PAGES.map(([k, t]) => `<a href="#${k}"${k === page ? ' aria-current="page"' : ''}>${Icons.ui(k)}<span>${t}</span></a>`).join('');
    if (S.ready) { if (month < S.startMonth) month = S.startMonth; if (month > lastMonth()) month = lastMonth(); }
    view.innerHTML = S.ready ? views[page]() : `<div style="margin:auto">${welcome()}</div>`;
    showCloud();
    $('fab').hidden = !S.ready; $('fab').innerHTML = Icons.ui('plus');
    $('tip').style.display = 'none';
    if (id && $(id)) $(id).focus();
  }

  // ---------- add / edit expense ----------
  const acts = more => `<p class="err w" role="alert"></p><div class="acts w"><button type="button" data-act="close">Cancel</button>${more || ''}<button class="pri">Save</button></div>`;
  function openForm(id, title, dataId, html) {
    dlg.innerHTML = `<h2 id="dlg-title">${title}</h2><form id="${id}" class="form" data-id="${dataId || ''}" novalidate autocomplete="off">${html}</form>`;
    if (!dlg.open) dlg.showModal();
    const a = dlg.querySelector('[autofocus]'); if (a) a.focus();
  }
  const amountField = (v, name = 'Amount (₹)') => `<label>${name}<input name="amount" type="number" inputmode="decimal" min="0.01" step="0.01" value="${v}" autofocus></label>`;
  const dateField = (v, name = 'Date', min = firstDay()) => `<label>${name}<input name="date" type="date" ${min ? `min="${min}" ` : ''}max="${today()}" value="${v}"></label>`;
  const noteField = (v, name = 'Details (optional)') => `<label class="w">${name}<input name="note" maxlength="200" value="${esc(v)}"></label>`;

  // ---------- category box: type to search, or add a new category ----------
  // The hidden field holds a category id, or 'new' once adding the typed name is confirmed.
  // The category itself is created only when the form is saved, so Cancel leaves nothing behind.
  const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
  const catField = id => `<div class="combo"><label>Category<input name="catname" data-combo maxlength="40" role="combobox" aria-expanded="false" aria-controls="catlist" aria-autocomplete="list" placeholder="Type to search or add" value="${esc(cat(id).name)}"></label>
      <input name="cat" type="hidden" value="${id}"><ul id="catlist" role="listbox" aria-label="Categories" hidden></ul></div>`;
  function catMatches(text) {
    const q = text.trim().toLowerCase();
    if (!q) return S.categories;
    const at = c => { const n = c.name.toLowerCase(); return n.startsWith(q) ? 0 : n.includes(q) ? 1 : 9; };
    const found = S.categories.filter(c => at(c) < 9).sort((a, b) => at(a) - at(b));
    // Related words, such as milk for Groceries.
    const icon = q.length > 2 ? Store.iconFor(q) : 'tag';
    if (icon !== 'tag') for (const c of S.categories) if (c.icon === icon && !found.includes(c)) found.push(c);
    return found;
  }
  const combo = {
    parts: i => { const b = i.closest('.combo'); return { list: b.querySelector('ul'), hidden: b.querySelector('[name=cat]') }; },
    open(i, all) {
      const { list, hidden } = combo.parts(i), text = i.value.trim(), found = all ? S.categories : catMatches(text);
      const isNew = !all && text && !S.categories.some(c => same(c.name, text));
      list.innerHTML = found.map((c, n) => `<li role="option" id="cat-o${n}" data-id="${c.id}" aria-selected="${c.id === hidden.value}">${Icons.tile(c.icon)}<span>${esc(c.name)}</span></li>`).join('')
        + (isNew ? `<li role="option" id="cat-new" data-id="new" aria-selected="false">${tile('plus', 'blue')}<span>Add “${esc(text)}” as a new category</span></li>` : '');
      list.hidden = !list.children.length; i.setAttribute('aria-expanded', !list.hidden);
      combo.mark(i, all ? null : list.children[0]);
    },
    mark(i, li) {
      const { list } = combo.parts(i);
      for (const x of list.children) x.classList.toggle('on', x === li);
      if (li) { i.setAttribute('aria-activedescendant', li.id); li.scrollIntoView({ block: 'nearest' }); } else i.removeAttribute('aria-activedescendant');
    },
    close(i) { const { list } = combo.parts(i); list.hidden = true; i.setAttribute('aria-expanded', 'false'); i.removeAttribute('aria-activedescendant'); },
    choose(i, li) {
      const { hidden } = combo.parts(i); hidden.value = li.dataset.id;
      if (li.dataset.id !== 'new') i.value = cat(li.dataset.id).name;
      const p = i.form.querySelector('.err'); if (p) p.textContent = '';
      combo.close(i);
    },
    typed(i) {
      const hit = S.categories.find(c => same(c.name, i.value)); combo.parts(i).hidden.value = hit ? hit.id : '';
      combo.open(i);
    },
    key(i, e) {
      const { list } = combo.parts(i), on = list.querySelector('.on'), all = [...list.children];
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        if (list.hidden) return combo.open(i, true);
        const n = all.indexOf(on) + (e.key === 'ArrowDown' ? 1 : -1); combo.mark(i, all[(n + all.length) % all.length]);
      } else if (e.key === 'Enter' && !list.hidden && on) { e.preventDefault(); combo.choose(i, on); }
      else if (e.key === 'Escape' && !list.hidden) { e.preventDefault(); combo.close(i); }
    }
  };
  // True when a category is chosen, or a new one is confirmed.
  function catReady(f, fail) {
    if (f.cat.value) return true;
    const text = f.catname.value.trim();
    fail(text ? `“${text}” is not in your categories. Choose one from the list, or select Add.` : 'Choose a category.', f.catname);
    combo.open(f.catname, !text); return false;
  }
  // Returns the category id, creating the category first when it is new.
  function takeCat(f) {
    if (f.cat.value !== 'new') return { id: f.cat.value, note: '' };
    const name = f.catname.value.trim(), c = { id: Store.uid(), name, icon: Store.iconFor(name), budget: 0, fixed: false };
    S.categories.push(c); f.cat.value = c.id;
    return { id: c.id, note: `. New category “${name}” added` };
  }

  function expenseForm(e, preset, title) {
    const last = S.expenses[S.expenses.length - 1];
    const def = e || { date: startDate(), cat: last ? last.cat : S.categories[0].id, note: '', pay: last ? last.pay : 'UPI', amount: '', ...preset };
    const pays = Store.PAY.includes(def.pay) || !def.pay ? Store.PAY : [...Store.PAY, def.pay];
    openForm('exp', title || (e ? 'Edit expense' : 'Add expense'), e && e.id, `${amountField(e ? Math.abs(e.amount) : def.amount)}
      <label>Date<input name="date" type="date" min="${firstDay()}" value="${def.date}"></label>
      ${catField(def.cat)}
      <label>Paid by<select name="pay">${options(pays.map(p => [p, p]), def.pay)}</select></label>
      ${S.family && S.family.length ? `<label class="w">Spent for<select name="who">${options([['', 'Whole family'], ['me', 'Me'], ...S.family.map(p => [p.id, p.name])], def.who || '')}</select></label>` : ''}
      ${noteField(def.note)}
      <label class="w chk"><input name="refund" type="checkbox"${def.refund ? ' checked' : ''}>This is a refund (money came back to me)</label>
      ${acts(e || title ? '' : '<button name="more" value="1">Save and add another</button>')}`);
  }
  function incomeForm(x, preset) {
    const v = x || { date: startDate(), type: 'other', amount: '', note: '', ...preset };
    openForm('income', x ? 'Edit income' : 'Add income', x && x.id, `<label>Type<select name="type">${options([['salary', 'Salary'], ['other', 'Other income']], v.type)}</select></label>
      ${amountField(v.amount)}<label>Received on<input name="date" type="date" min="${firstDay()}" max="${today()}" value="${v.date}"></label>${noteField(v.note, 'Details, such as bonus or gift (optional)')}<p class="mute w">For daily wages, add a work day instead.</p>${acts()}`);
  }
  function takeForm(x) {
    const v = x || { date: startDate(), amount: '', note: '' };
    openForm('take', x ? 'Edit money taken out' : 'Take money out of savings', x && x.id, `${amountField(v.amount)}${dateField(v.date)}${noteField(v.note, 'Reason (optional)')}<p class="mute w">This is added to your balance. It is not income. Add what you buy with it as an expense.</p>${acts()}`);
  }
  function loanForm(x, kind) {
    const v = x || { kind, person: '', date: today(), amount: '', note: '' }, names = [...new Set(S.loans.map(l => l.person))];
    openForm('loan', x ? 'Edit entry' : 'Money lent or borrowed', x && x.id, `<label>Type<select name="kind">${options([['lent', 'I lent money'], ['borrowed', 'I borrowed money']], v.kind)}</select></label>
      <label>Person<input name="person" list="people" maxlength="60" value="${esc(v.person)}"></label><datalist id="people">${names.map(p => `<option value="${esc(p)}"></option>`).join('')}</datalist>
      ${amountField(v.amount)}${dateField(v.date, 'Date', '')}${noteField(v.note)}<p class="mute w">If the date is before ${mName(S.startMonth)}, it shows as owed but does not change your balance.</p>${acts()}`);
  }
  function repayForm(l) {
    openForm('repay', `${l.kind === 'lent' ? 'Money returned by' : 'Money paid back to'} ${esc(l.person)}`, l.id, `${amountField(C.loanLeft(l))}${dateField(today(), 'Date', l.date)}<p class="mute w">${inr(C.loanLeft(l), 1)} is left. Enter a smaller amount for a part payment.</p>${acts()}`);
  }
  function cardForm() {
    openForm('cardpay', 'Credit card payment', '', `${amountField(C.owed(S, today()).card)}${dateField(startDate(), 'Paid on')}<p class="mute w">Your balance goes down by this amount. The expenses are already counted.</p>${acts()}`);
  }
  function billForm(r) {
    const v = r || { name: '', amount: '', cat: S.categories[0].id, day: '', pay: 'Bank transfer', until: '' };
    openForm('rec', r ? 'Edit bill' : 'Add bill', r && r.id, `<label>Name<input name="name" maxlength="60" value="${esc(v.name)}" autofocus></label><label>Amount (₹)<input name="amount" type="number" inputmode="decimal" min="0.01" step="0.01" value="${v.amount}"></label>
      ${catField(v.cat)}<label>Paid by<select name="pay">${options(Store.PAY.map(p => [p, p]), v.pay)}</select></label>
      <label>Due day (1 to 31)<input name="day" type="number" inputmode="numeric" min="1" max="31" step="1" value="${v.day}"></label><label>Last month (optional)<input name="until" type="month" value="${v.until || ''}" placeholder="2027-12"></label>
      <p class="mute w">Set the last month for an EMI, so it stops when it is finished.${r ? ' Past payments do not change.' : ''}</p>${acts()}`);
  }
  function checkForm() {
    openForm('check', 'Check my balance', '', `<p class="w">For today, the app shows <b class="num">${inr(C.balanceOn(S, today()), 1)}</b>.</p>
      <label class="w">Money you really have now, bank and cash (₹)<input name="amount" type="number" inputmode="decimal" step="0.01" autofocus></label>
      <p class="mute w">Do not include your savings or money still to be received.</p><p class="err w" role="alert"></p><div class="acts w"><button type="button" data-act="close">Cancel</button><button class="pri">Compare</button></div>`);
  }
  // A date that is filled in, not before the first month and not in the future.
  function goodDate(input, fail, min = firstDay()) {
    const d = input.value;
    if (!d) return fail('Choose a date.', input);
    if (min && d < min) return fail(`Choose a date from ${dName(min)} onwards.`, input);
    if (d > today()) return fail('This date is in the future. Add it when it happens.', input);
    return d;
  }
  // Saves over the entry being edited, or adds a new one.
  function put(list, f, v) {
    const old = list.find(x => x.id === f.dataset.id);
    if (old) Object.assign(old, v); else list.push({ id: Store.uid(), ...v });
  }

  // ---------- demo user ----------
  function switchTo(next, isDemo) {
    Lock.remember(isDemo);
    // Leave nothing from the other person on screen, including an Undo that would act on the wrong data.
    clearTimeout(toastTimer); $('toast').className = ''; $('toast').textContent = '';
    if (dlg.open) dlg.close(); dlg.innerHTML = '';
    view.innerHTML = ''; S = next; month = nowMonth(); filter = { q: '', cat: '', day: '' };
    rep = { kind: 'month', at: today(), from: '', to: '' };
    if (location.hash.slice(1) && location.hash !== '#dashboard') location.hash = 'dashboard'; else route();
    if (!isDemo) autopaySoon();
  }
  function secret() {
    if (!Lock.ready()) return;
    if (!S.demo) return switchTo(Store.demo(today()), true);
    openForm('pin', 'Enter PIN', '', `<label class="w">PIN<input name="pin" type="password" inputmode="numeric" maxlength="8" autocomplete="one-time-code" autofocus></label><p class="err w" role="alert"></p><div class="acts w"><button type="button" data-act="close">Cancel</button><button class="pri">OK</button></div>`);
  }

  const submit = {
    async gh(f, fail, btn) {
      const owner = f.owner.value.trim(), repo = f.repo.value.trim(), token = f.token.value.trim(), password = f.password.value, again = f.again.value;
      if (!/^[a-z\d](?:[a-z\d-]{0,38})$/i.test(owner)) return fail('Enter your GitHub username.', f.owner);
      if (!/^[\w.-]{1,100}$/.test(repo) || /^\.+$/.test(repo)) return fail('Enter only the project name, such as my-expenses-data.', f.repo);
      if (/^ghp_/.test(token)) return fail('This is a classic key, which can open all your projects. Create a fine-grained key for this project only.', f.token);
      if (!/^github_pat_\w{20,}$/.test(token)) return fail('Enter the access key. It starts with github_pat_.', f.token);
      if (password.length < 12) return fail('Use at least 12 characters for the data password. A few unrelated words work well.', f.password);
      if (!window.crypto || !crypto.subtle) return fail('This browser cannot lock your data here. Open the website through its https link.');
      const go = dlg.querySelector('.pri'); go.disabled = true; go.textContent = 'Connecting…';
      try {
        // The window counts as busy, so it closes once GitHub has accepted the details.
        const done = cloud.connect({ owner, repo, token, password, again }, () => dlg.close()), r = await done;
        if (r === 'choose') pickData(); else if (r === 'ok') toast('Connected to GitHub');
        render();
      } catch (e) { go.disabled = false; go.textContent = 'Connect'; if (e.code === 'again') dlg.querySelector('#again').hidden = false; fail(e.code ? e.message : 'The connection could not be saved on this device.', e.code === 'again' ? f.again : e.code === 'password' ? f.password : null); }
    },
    async newpin(f, fail) {
      const pin = f.pin.value;
      if (!/^\d{4,8}$/.test(pin)) return fail('Use 4 to 8 digits.', f.pin);
      if (pin !== f.again.value) return fail('The two PINs are not the same.', f.again);
      if (!window.crypto || !crypto.subtle) return fail('This browser cannot store a PIN safely here. Open the website through its https link.');
      try { await Lock.setPin(pin); } catch (e) { return fail('The PIN could not be saved on this device.'); }
      render(); toast('PIN saved');
    },
    async pin(f, fail) {
      const r = await Lock.check(f.pin.value);
      if (r !== 'ok') { f.pin.value = ''; return fail(r === 'wrong' ? 'Wrong PIN.' : `Too many tries. Wait ${r} seconds.`, f.pin); }
      let own; try { own = await Store.Storage.load() || Store.blank(nowMonth()); } catch (e) { Lock.remember(false); return location.reload(); }
      switchTo(own, false);
    },
    start(f, fail) {
      const salary = money(f.salary.value), opening = money(f.opening.value || '0');
      if (salary == null || salary < 0) return fail('Enter your monthly salary.', f.salary);
      if (opening == null) return fail('Enter an amount, or 0.', f.opening);
      cloud.forgetBase(); S = Store.blank(nowMonth()); S.ready = true; S.opening = opening; S.salary = salary;
      S.family = famTake(); fam = [];
      if (salary > 0) setPayday(+f.day.value);
      page = 'dashboard'; month = nowMonth(); commit(S.payday ? `Your salary will be added on ${payText()}` : ''); autopay();
    },
    exp(f, fail, btn) {
      const amount = money(f.amount.value), date = f.date.value, refund = f.refund.checked;
      if (!(amount > 0)) return fail('Enter an amount above 0.', f.amount);
      if (!catReady(f, fail)) return;
      if (refund && f.cat.value === S.save.cat) return fail('To use your savings, choose Money from savings in the Add list.', f.refund);
      if (!date) return fail('Choose a date.', f.date);
      if (C.monthOf(date) < S.startMonth) return fail(`Choose a date from ${mName(S.startMonth)} onwards. You can change the first month in Settings.`, f.date);
      if (date > C.addMonths(nowMonth(), 12) + '-31') return fail('This date is too far ahead.', f.date);
      const c = takeCat(f), v = { date, cat: c.id, note: f.note.value.trim(), pay: f.pay.value, amount: refund ? -amount : amount, refund: refund || undefined, ...(f.who ? { who: f.who.value || undefined } : {}) };
      put(S.expenses, f, v);
      month = C.monthOf(date);
      if (btn && btn.name === 'more') { f.amount.value = ''; f.note.value = ''; f.refund.checked = false; fail(`Saved ${inr(amount, 1)}${c.note}. Add the next one.`, f.amount); f.querySelector('.err').style.color = 'var(--accent)'; commit(); }
      else { dlg.close(); commit((refund ? 'Refund saved' : 'Expense saved') + c.note); }
    },
    rec(f, fail) {
      const amount = money(f.amount.value), day = Number(f.day.value), name = f.name_.value.trim();
      if (!name) return fail('Enter a name, such as Rent.', f.name_);
      if (!(amount > 0)) return fail('Enter an amount above 0.', f.amount);
      if (!Number.isInteger(day) || day < 1 || day > 31) return fail('Enter a due day from 1 to 31.', f.day);
      const until = f.until.value || null;
      if (until && !/^2\d{3}-(0[1-9]|1[0-2])$/.test(until)) return fail('Choose a month, for example 2027-12.', f.until);
      if (!catReady(f, fail)) return;
      const c = takeCat(f);
      put(S.recurring, f, { name, cat: c.id, amount, day, pay: f.pay.value, until }); dlg.close(); commit('Bill saved' + c.note);
    },
    income(f, fail) {
      const amount = money(f.amount.value), type = f.type.value;
      if (!(amount > 0)) return fail('Enter an amount above 0.', f.amount);
      const date = goodDate(f.date, fail); if (!date) return;
      put(S.incomes, f, { date, type, note: f.note.value.trim(), amount, auto: undefined });
      // The newest salary becomes the amount suggested next time.
      const pays = S.incomes.filter(x => x.type === 'salary'); if (type === 'salary' && pays.every(x => x.date <= date)) S.salary = amount;
      month = C.monthOf(date); dlg.close(); 
      const n = pays.filter(inMonth).length; commit(type !== 'salary' ? 'Income saved' : n > 1 ? `Salary saved. ${mName(month)} now has ${n} salary entries. Delete one if it is a repeat.` : 'Salary saved');
    },
    payday(f, fail) {
      const amount = money(f.amount.value), day = +f.day.value;
      if (!(amount > 0)) return fail('Enter an amount above 0.', f.amount);
      S.salary = amount; if (!day || !S.payday || S.payday.day !== day) setPayday(day);
      dlg.close(); commit(S.payday ? `Salary will be added on ${payText()}` : 'Saved. Add your salary yourself when you get it.'); autopay();
    },
    family() {
      const old = S.family, next = famTake(), keep = new Set(next.map(p => p.id)), moved = S.expenses.filter(e => e.who && e.who !== 'me' && !keep.has(e.who)).map(e => [e.id, e.who]);
      const ids = new Set(moved.map(x => x[0]));
      S.family = next; for (const e of S.expenses) if (ids.has(e.id)) delete e.who;
      fam = []; dlg.close();
      if (!moved.length) return commit('Family saved');
      commit(`Family saved. ${moved.length} ${moved.length === 1 ? 'expense now counts' : 'expenses now count'} for the whole family.`, () => { S.family = old; for (const [id, who] of moved) { const e = S.expenses.find(x => x.id === id); if (e) e.who = who; } commit(); });
    },
    take(f, fail) {
      const amount = money(f.amount.value), old = S.withdrawals.find(x => x.id === f.dataset.id);
      if (!(amount > 0)) return fail('Enter an amount above 0.', f.amount);
      const date = goodDate(f.date, fail); if (!date) return;
      const have = C.r2(C.savingsOn(S, today()) + (old ? old.amount : 0));
      if (amount > have) return fail(`Your savings total is ${inr(have, 1)}. If you had savings from before, add them in Plan first.`, f.amount);
      put(S.withdrawals, f, { date, amount, note: f.note.value.trim() });
      month = C.monthOf(date); dlg.close(); commit('Taken out of savings and added to your balance');
    },
    loan(f, fail) {
      const amount = money(f.amount.value), person = f.person.value.trim(), old = S.loans.find(x => x.id === f.dataset.id);
      if (!person) return fail('Enter the person’s name.', f.person);
      if (!(amount > 0)) return fail('Enter an amount above 0.', f.amount);
      const paid = old ? C.sum(old.payments.map(p => p.amount)) : 0;
      if (amount < paid) return fail(`${inr(paid, 1)} is already recorded as paid. Enter that much or more.`, f.amount);
      const date = goodDate(f.date, fail, '2000-01-01'); if (!date) return;
      if (old && old.payments.some(p => p.date < date)) return fail('A payment is recorded before this date.', f.date);
      put(S.loans, f, { kind: f.kind.value, person, date, note: f.note.value.trim(), amount, payments: old ? old.payments : [] });
      dlg.close(); commit('Saved'); location.hash = 'entries/owed';
    },
    repay(f, fail) {
      const l = S.loans.find(x => x.id === f.dataset.id), amount = money(f.amount.value);
      if (!(amount > 0)) return fail('Enter an amount above 0.', f.amount);
      if (amount > C.loanLeft(l)) return fail(`Only ${inr(C.loanLeft(l), 1)} is left. Add anything extra as income or an expense.`, f.amount);
      const date = goodDate(f.date, fail, l.date); if (!date) return;
      l.payments.push({ id: Store.uid(), date, amount }); dlg.close(); commit(C.loanLeft(l) ? 'Payment saved' : 'Fully settled');
    },
    cardpay(f, fail) {
      const amount = money(f.amount.value), due = C.owed(S, today()).card;
      if (!(amount > 0)) return fail('Enter an amount above 0.', f.amount);
      if (amount > due) return fail(`The app shows ${inr(due, 1)} due. Add any missing card expenses or charges first.`, f.amount);
      const date = goodDate(f.date, fail); if (!date) return;
      S.card.pays.push({ id: Store.uid(), date, amount }); dlg.close(); commit('Card payment saved');
    },
    check(f, fail) {
      const real = money(f.amount.value);
      if (real == null) return fail('Enter the money you have, or 0.', f.amount);
      const diff = C.r2(real - C.balanceOn(S, today()));
      S.lastCheck = today();
      if (!diff) { dlg.close(); return commit('Your balance matches'); }
      commit();
      const less = diff < 0, v = Math.abs(diff);
      dlg.innerHTML = `<h2 id="dlg-title">You have ${inr(v, 1)} ${less ? 'less' : 'more'} than the app shows</h2><p>${less ? 'An expense may be missing, or a wage or salary is marked as received but has not come.' : 'Some income may be missing, or an expense was entered twice.'} Check your entries first. If you cannot find it, add the difference.</p>
        <div class="acts" style="margin-top:20px"><button data-act="close">I will check</button><button class="pri" data-act="fixdiff" data-n="${diff}">${less ? 'Add as expense' : 'Add as income'}</button></div>`;
    },
    save(f, fail) {
      const min = money(f.min.value || '0');
      if (min == null || min < 0) return fail('Enter an amount, or 0 for no minimum.', f.min);
      if (f.cat.value === S.part.cat) return fail('Choose a category other than part-time work.', f.cat);
      const start = money(f.start.value || '0');
      if (start == null || start < 0) return fail('Enter an amount, or 0.', f.start);
      S.save = { min, cat: f.cat.value, start }; commit('Monthly saving updated');
    },
    shift(f, fail) {
      const amount = money(f.amount.value), date = f.date.value, paidOn = f.paidOn.value || null, first = `${mName(S.startMonth)} is your first month. Choose a later date.`;
      const cost = f.cost ? money(f.cost.value || '0') : 0;
      if (!(amount > 0)) return fail('Enter the wage for the day.', f.amount);
      if (!date) return fail('Choose the day you worked.', f.date);
      if (C.monthOf(date) < S.startMonth) return fail(first, f.date);
      if (date > C.addMonths(nowMonth(), 12) + '-31') return fail('This date is too far ahead.', f.date);
      if (paidOn && paidOn > today()) return fail('This date is in the future. Leave it empty until you are paid.', f.paidOn);
      if (paidOn && C.monthOf(paidOn) < S.startMonth) return fail(first, f.paidOn);
      if (cost == null || cost < 0) return fail('Enter the cost, or leave it empty.', f.cost);
      const v = { date, place: f.place.value.trim(), amount, paidOn }, old = S.shifts.find(x => x.id === f.dataset.id);
      if (old) Object.assign(old, v); else S.shifts.push({ id: Store.uid(), ...v });
      if (cost > 0) S.expenses.push({ id: Store.uid(), date, cat: S.part.cat, note: v.place || 'Part-time work', pay: 'Cash', amount: cost });
      month = C.monthOf(date); dlg.close(); commit(paidOn ? 'Work day saved' : 'Work day saved. It counts as income when you are paid.');
    },
    goal(f, fail) {
      const target = money(f.target.value), name = f.name_.value.trim();
      if (!name) return fail('Enter a goal name.', f.name_);
      if (!(target >= 1)) return fail('Enter a target amount.', f.target);
      S.goal = { name, target }; commit('Goal saved');
    },
    begin(f, fail) {
      const m = f.month.value, opening = money(f.opening.value), card = money(f.card.value || '0');
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(m) || m < '2000-01' || m > C.addMonths(nowMonth(), 12)) return fail('Choose a month, for example 2027-01.', f.month);
      if (opening == null) return fail('Enter an amount, or 0.', f.opening);
      if (card == null || card < 0) return fail('Enter an amount, or 0.', f.card);
      const first = [...S.shifts.map(x => x.paidOn || '9999'), ...[S.expenses, S.incomes, S.shifts, S.withdrawals, S.card.pays].flatMap(l => l.map(x => x.date))].reduce((a, b) => b < a ? b : a, '9999');
      if (C.monthOf(first) < m) return fail(`You have entries from ${dName(first)}. Choose that month or earlier.`, f.month);
      S.startMonth = m; S.opening = opening; S.card.start = card; commit('Saved');
    }
  };

  const act = {
    add: () => expenseForm(),
    godemo: () => secret(),
    ghform() {
      const l = cloud.link() || { owner: '', repo: 'my-expenses-data' };
      openForm('gh', 'Connect to GitHub', '', `<label class="w">GitHub username<input name="owner" maxlength="39" autocapitalize="none" spellcheck="false" value="${esc(l.owner)}"${l.owner ? '' : ' autofocus'}></label>
        <label class="w">Private project name<input name="repo" maxlength="100" autocapitalize="none" spellcheck="false" value="${esc(l.repo)}"></label>
        <label class="w">Access key<input name="token" type="password" autocomplete="off" spellcheck="false"${l.owner ? ' autofocus' : ''}></label>
        <label class="w">Data password (at least 12 characters)<input name="password" type="password" maxlength="200" autocomplete="off" spellcheck="false"></label>
        <label class="w" id="again" hidden>Enter the data password again<input name="again" type="password" maxlength="200" autocomplete="off" spellcheck="false"></label>
        <p class="mute w">Your data is locked with this password before it is sent. Use the same one on every device. If you forget it, nobody can open the copy in GitHub.</p>
        <p class="mute w">Connect only on your own device, because this browser stays connected.</p>
        <p class="err w" role="alert"></p><div class="acts w"><button type="button" data-act="close">Cancel</button><button class="pri">Connect</button></div>`);
    },
    ghopen() { location.hash = 'settings'; },
    ghpick: () => pickData(),
    async ghkeep(b) {
      const k = b.dataset.k; dlg.close();
      if (S.ready && !S.sample) download(`my-expenses-before-github-${today()}.json`, JSON.stringify(S, null, 1), 'application/json');
      if (await cloud.sync(k) === 'ok') toast(k === 'mine' ? 'GitHub now has this device’s data' : 'This device now has the data from GitHub');
      render();
    },
    async ghsync() { const r = await cloud.sync(); if (r === 'ok') toast('Saved to GitHub'); else if (r === 'choose') pickData(); },
    ghoff() { ask('Disconnect from GitHub?', 'Your data stays on this device and in GitHub, but changes here are no longer saved there. The access key is removed from this browser.', 'Disconnect', () => { cloud.disconnect(); render(); toast('Disconnected'); }); },
    theme() { Theme.set(Theme.dark() ? 'light' : 'dark'); if (page === 'settings') render(); },
    addany() {
      const list = [['add', 'expenses', 'orange', 'Expense'], ['addshift', 'work', 'orange', 'Part-time day'], ['addincome', 'cash', 'violet', 'Income'], ['savenow', 'save', 'green', 'Saving'], ['takeout', 'save', 'yellow', 'Money from savings'], ['refund', 'bag', 'magenta', 'Refund'], ['addloan', 'people', 'aqua', 'Lent or borrowed'], ['paycard', 'card', 'blue', 'Card payment']];
      dlg.innerHTML = `<h2 id="dlg-title">What do you want to add?</h2><div class="icons">${list.map(([a, i, c, x]) => `<button data-act="${a}">${tile(i, c)}${x}</button>`).join('')}</div><div class="acts" style="margin-top:16px"><button data-act="close">Cancel</button></div>`;
      dlg.showModal();
    },
    refund: () => expenseForm(null, { refund: true }, 'Add refund'),
    payday: () => paydayForm(),
    payok() { for (const x of S.incomes) delete x.auto; commit('Thank you'); },
    paynot(b) { const i = S.incomes.findIndex(x => x.id === b.dataset.id), x = S.incomes[i]; S.incomes.splice(i, 1); commit('Removed. Add it as income when you receive it.', () => { S.incomes.push(x); commit(); }); },
    family: () => familyForm(),
    famskip() { S.family = []; commit('You can add your family later in Settings'); },
    famadd(b) {
      if (fam.length >= 30) return;
      const k = b.dataset.k === 'Other' ? 'Family member' : b.dataset.k; let name = k, n = 1;
      while (fam.some(p => p.name.trim() === name)) name = `${k} ${++n}`;
      fam.push({ id: Store.uid(), name }); famDraw();
    },
    famdrop(b) { fam.splice(+b.dataset.n, 1); famDraw(); },
    addincome: () => incomeForm(),
    addsalary: () => incomeForm(null, { type: 'salary', amount: S.salary || '' }),
    editincome: b => incomeForm(S.incomes.find(x => x.id === b.dataset.id)),
    takeout: () => takeForm(),
    edittake: b => takeForm(S.withdrawals.find(x => x.id === b.dataset.id)),
    addloan: b => loanForm(null, b.dataset.kind || 'lent'),
    editloan: b => loanForm(S.loans.find(x => x.id === b.dataset.id)),
    repay: b => repayForm(S.loans.find(x => x.id === b.dataset.id)),
    droppay(b) {
      const l = S.loans.find(x => x.id === b.dataset.id), i = l.payments.findIndex(p => p.id === b.dataset.p), p = l.payments[i];
      l.payments.splice(i, 1); commit('Payment deleted', () => { l.payments.splice(i, 0, p); commit(); });
    },
    paycard() { if (C.owed(S, today()).card) cardForm(); else { dlg.close(); toast('No credit card due. Choose Credit card under Paid by when you add an expense.'); } },
    addbill: () => billForm(),
    editbill: b => billForm(S.recurring.find(x => x.id === b.dataset.id)),
    check: () => checkForm(),
    fixdiff(b) {
      const n = +b.dataset.n, note = 'Balance difference', other = S.categories.find(c => c.icon === 'tag');
      if (n < 0) expenseForm(null, { amount: -n, note, pay: 'Cash', ...(other ? { cat: other.id } : {}) }, 'Add missing expense'); else incomeForm(null, { amount: n, note });
    },
    later() { S.backupLater = today(); commit('I will remind you in a week'); },
    // Deletes one entry from the list named on the button, with undo.
    drop(b) {
      const list = b.dataset.kind === 'cardpays' ? S.card.pays : S[b.dataset.kind], i = list.findIndex(x => x.id === b.dataset.id), x = list[i];
      list.splice(i, 1); commit('Deleted', () => { list.splice(i, 0, x); commit(); });
    },
    savenow(b) { const n = b.dataset.n || C.dashboard(S, nowMonth() < S.startMonth ? S.startMonth : nowMonth(), today()).toSave || ''; expenseForm(null, { cat: S.save.cat, amount: n, note: 'Monthly saving', pay: 'Bank transfer' }, 'Add saving'); },
    partexp: () => expenseForm(null, { cat: S.part.cat }),
    addshift: () => shiftForm(),
    editshift: b => shiftForm(S.shifts.find(x => x.id === b.dataset.id)),
    delshift(b) {
      const i = S.shifts.findIndex(x => x.id === b.dataset.id), x = S.shifts[i];
      S.shifts.splice(i, 1); commit('Work day deleted. Its expenses stay.', () => { S.shifts.splice(i, 0, x); commit(); });
    },
    // The payment date varies, so ask for it. Today is only the starting suggestion.
    received: b => shiftForm({ ...S.shifts.find(y => y.id === b.dataset.id), paidOn: today() }, 'When did you get the money?'),
    gowork: () => { location.hash = 'entries/part'; },
    edit: b => expenseForm(S.expenses.find(e => e.id === b.dataset.id)),
    close: () => dlg.close(),
    del(b) {
      const i = S.expenses.findIndex(e => e.id === b.dataset.id), e = S.expenses[i];
      S.expenses.splice(i, 1);
      commit('Expense deleted', () => { S.expenses.splice(i, 0, e); commit('Expense restored'); });
    },
    month: b => { month = C.addMonths(month, +b.dataset.n); filter.day = ''; render(); },
    showcat: b => { filter = { q: '', cat: b.dataset.id, day: '' }; location.hash = 'entries/expenses'; },
    showday: b => { filter = { q: '', cat: '', day: b.dataset.day }; location.hash = 'entries/expenses'; },
    clearday: () => { filter.day = ''; render(); },
    paid(b) {
      const r = S.recurring.find(x => x.id === b.dataset.id), due = C.dueDate(nowMonth(), r.day);
      const e = { id: Store.uid(), date: due < today() ? due : today(), cat: r.cat, note: r.name, pay: r.pay, amount: r.amount, rid: r.id };
      S.expenses.push(e);
      commit(`${r.name} added as an expense`, () => { S.expenses = S.expenses.filter(x => x !== e); commit(); });
    },
    delrec(b) {
      const i = S.recurring.findIndex(x => x.id === b.dataset.id), r = S.recurring[i];
      S.recurring.splice(i, 1); commit(`${r.name} removed. Past payments stay.`, () => { S.recurring.splice(i, 0, r); commit(); });
    },
    delgoal() { const g = S.goal; S.goal = null; commit('Goal removed', () => { S.goal = g; commit(); }); },
    addcat() { const c = { id: Store.uid(), name: 'New category', icon: 'tag', budget: 0, fixed: false }; S.categories.push(c); commit(); $('n-' + c.id).focus(); $('n-' + c.id).select(); },
    icon(b) {
      const c = cat(b.dataset.id);
      dlg.innerHTML = `<h2 id="dlg-title">Icon for ${esc(c.name)}</h2><div class="icons">${Icons.keys.map(k => `<button data-act="seticon" data-id="${c.id}" data-k="${k}" aria-pressed="${k === c.icon}">${Icons.tile(k)}${Icons.label(k)}</button>`).join('')}</div><div class="acts" style="margin-top:16px"><button data-act="close">Cancel</button></div>`;
      dlg.showModal();
    },
    seticon(b) { cat(b.dataset.id).icon = b.dataset.k; dlg.close(); commit('Icon changed'); },
    delcat(b) {
      const id = b.dataset.id, c = cat(id), n = S.expenses.filter(e => e.cat === id).length;
      if (n || S.recurring.some(r => r.cat === id) || S.save.cat === id) return toast(`${c.name} is in use, so it cannot be removed. You can rename it.`);
      if (S.categories.length === 1) return toast('Keep at least one category.');
      const i = S.categories.indexOf(c); S.categories.splice(i, 1); if (filter.cat === id) filter.cat = '';
      const wasPart = S.part.cat === id; if (wasPart) S.part.cat = null;
      commit(`${c.name} removed`, () => { S.categories.splice(i, 0, c); if (wasPart) S.part.cat = id; commit(); });
    },
    csv() {
      const cell = v => { v = String(v); if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; return `"${v.replace(/"/g, '""')}"`; };
      const list = S.expenses.filter(e => C.monthOf(e.date) === month).sort((a, b) => a.date < b.date ? -1 : 1);
      download(`expenses-${month}.csv`, '\ufeff' + [['Date', 'Category', 'Details', 'Paid by', 'Spent for', 'Amount'].join(',')].concat(list.map(e => [e.date, cell(cat(e.cat).name), cell(e.note), cell(e.pay), cell(whoName(e.who)), e.amount].join(','))).join('\r\n'), 'text/csv');
    },
    repmove(b) { const g = repRange(); rep.at = +b.dataset.n < 0 ? C.addDays(g.from, -1) : C.addDays(g.to, 1); render(); },
    replast(b) { rep.to = today(); rep.from = C.addDays(rep.to, 1 - b.dataset.n); if (rep.from < S.startMonth + '-01') rep.from = S.startMonth + '-01'; render(); },
    repcsv() {
      const g = repRange(), y = C.report(S, g.from, g.to, today()), k = ['salary', 'part', 'other', 'income', 'spent', 'saved', 'moves'];
      const lines = [['From', 'To', 'Salary', 'Part-time', 'Other income', 'Total income', 'Spent', 'Saved', 'Dues and loans', 'Balance']]
        .concat(y.live.map(r => [r.from, r.to, ...k.map(x => r[x]), r.balance]), [['Total', '', ...k.map(x => y.total[x]), '']]);
      download(`report-${y.from}-to-${y.to}.csv`, '\ufeff' + lines.map(l => l.join(',')).join('\r\n'), 'text/csv');
    },
    print: () => print(),
    backup() { S.lastBackup = today(); commit(); download(`${S.demo ? 'demo' : 'my'}-expenses-backup-${today()}.json`, JSON.stringify(S, null, 1), 'application/json'); },
    restore: () => S.demo ? toast('Not available for the demo user') : $('file').click(),
    sample() { S = Store.sample(today()); month = nowMonth(); page = 'dashboard'; commit(); },
    erase() {
      if (S.demo) return ask('Erase all data?', 'The demo data starts again.', 'Erase', () => { S = Store.demo(today()); location.hash = 'dashboard'; commit(); });
      const linked = !!cloud.link(), go = () => { cloud.disconnect(); Store.Storage.forgetOld(); S = Store.blank(nowMonth()); filter = { q: '', cat: '', day: '' }; month = nowMonth(); location.hash = ''; page = 'dashboard'; commit(); };
      S.sample ? ask('Clear the sample data?', 'Anything you added while trying the sample is removed too.', 'Clear', go)
        : ask('Erase all data?', linked ? 'Everything in this browser is removed, and it is disconnected from GitHub. The copy in GitHub stays.' : 'All expenses, salaries and plans in this browser are removed. This cannot be undone unless you have a backup.', 'Erase', go);
    }
  };

  // ---------- events ----------
  document.addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (b) act[b.dataset.act](b); });
  document.addEventListener('submit', e => {
    e.preventDefault();
    const f = e.target, el = f.elements;
    // `form.name` is the form's own name, so the "name" field is reached as name_.
    const fields = new Proxy(f, { get: (t, k) => k === 'name_' ? el.namedItem('name') : k === 'dataset' ? t.dataset : k === 'querySelector' ? t.querySelector.bind(t) : el.namedItem(k) });
    const fail = (msg, input) => { const p = f.querySelector('.err'); p.style.color = ''; p.textContent = msg; if (input) input.focus(); };
    submit[f.id](fields, fail, e.submitter);
  });
  const isCombo = e => e.target.matches && e.target.matches('[data-combo]');
  document.addEventListener('focusin', e => { if (isCombo(e) && combo.parts(e.target).list.hidden) { e.target.select(); combo.open(e.target, true); } });
  document.addEventListener('focusout', e => { if (isCombo(e)) combo.close(e.target); });
  document.addEventListener('keydown', e => { if (isCombo(e)) combo.key(e.target, e); });
  document.addEventListener('pointerdown', e => { if (isCombo(e) && document.activeElement === e.target && combo.parts(e.target).list.hidden) combo.open(e.target, true); });
  document.addEventListener('mousedown', e => { if (e.target.closest('.combo ul')) e.preventDefault(); });
  document.addEventListener('click', e => { const li = e.target.closest('.combo li'); if (li) combo.choose(li.closest('.combo').querySelector('[data-combo]'), li); });
  document.addEventListener('input', e => { if (isCombo(e)) combo.typed(e.target); });
  document.addEventListener('input', e => {
    if (e.target.dataset.fam) fam[+e.target.dataset.fam].name = e.target.value;
    // An old error message goes away once the form is being corrected.
    const p = e.target.form && e.target.form.querySelector('.err'); if (p) p.textContent = '';
  });
  document.addEventListener('input', e => { if (e.target.id === 'q') { filter.q = e.target.value; $('rows').innerHTML = expenseRows(); } });
  document.addEventListener('change', async e => {
    const t = e.target;
    if (t.id === 'month') { month = t.value; filter.day = ''; render(); }
    else if (t.id === 'alwaysdemo') { Lock.setAlwaysDemo(t.checked); toast(t.checked ? 'It will open with the demo user' : 'It will open as you left it'); }
    else if (t.id === 'look') Theme.set(t.value);
    else if (t.id === 'rkind') { rep.kind = t.value; if (rep.at > today()) rep.at = today(); render(); }
    else if (['rat', 'rfrom', 'rto'].includes(t.id)) {
      // A half-typed year gives dates such as 0020-01-01, so wait for a real one.
      if (!(t.value >= '2000-01-01')) return;
      if (t.id === 'rat') rep.at = t.value;
      else if (t.id === 'rfrom') { rep.from = t.value; if (rep.to < rep.from) rep.to = rep.from; }
      else { rep.to = t.value; if (rep.from > rep.to) rep.from = rep.to; }
      render();
    }
    else if (t.id === 'fcat') { filter.cat = t.value; $('rows').innerHTML = expenseRows(); }
    else if (t.dataset.cat) {
      const c = cat(t.dataset.id), k = t.dataset.cat;
      if (k === 'fixed') c.fixed = t.checked;
      else if (k === 'name') { if (!t.value.trim()) { toast('A category needs a name.'); return setTimeout(render); } c.name = t.value.trim(); }
      else { const v = money(t.value || '0'); if (v == null || v < 0) { toast('Enter 0 or more.'); return setTimeout(render); } c.budget = v; }
      setTimeout(() => commit('Saved'));
    } else if (t.id === 'file' && t.files[0]) {
      try {
        const text = await t.files[0].text(); let raw = JSON.parse(text);
        if (cloud.isLocked(raw)) raw = JSON.parse(await cloud.open(text));
        const next = Store.clean(raw);
        ask('Restore this backup?', `It has ${next.expenses.length} expenses, ${next.incomes.length} income entries and ${next.shifts.length} work days, and will replace what is in this browser${cloud.link() ? ' and in GitHub' : ''} now.`, 'Restore', () => { S = next; month = nowMonth(); commit('Backup restored'); });
      } catch (x) { toast(x instanceof SyntaxError ? 'This is not a My Expenses backup file.' : x.message); }
      t.value = '';
    }
  });
  let entering;
  function route() {
    const hash = location.hash.slice(1), [p, sub] = (Object.hasOwn(MOVED, hash) ? MOVED[hash] : hash).split('/');
    page = Object.hasOwn(views, p) ? p : 'dashboard';
    if (page === 'entries') tab = TABS.some(x => x[0] === sub) ? sub : 'expenses';
    if (page !== 'entries' || tab !== 'expenses') filter = { q: '', cat: '', day: '' };
    if (S) { view.classList.add('enter'); render(); scrollTo(0, 0); clearTimeout(entering); entering = setTimeout(() => view.classList.remove('enter'), 700); }
  }
  addEventListener('hashchange', route);

  const tip = $('tip');
  const showTip = (t, x, y) => { tip.textContent = t.dataset.tip; tip.style.display = 'block'; tip.style.left = Math.max(6, Math.min(x + 12, innerWidth - tip.offsetWidth - 8)) + 'px'; tip.style.top = Math.max(6, y - 38) + 'px'; };
  document.addEventListener('pointermove', e => { const t = e.target.closest && e.target.closest('[data-tip]'); if (t && e.pointerType === 'mouse') showTip(t, e.clientX, e.clientY); else tip.style.display = 'none'; });
  document.addEventListener('focusin', e => { const t = e.target.closest('[data-tip]'); if (t && t.matches(':focus-visible')) { const r = t.getBoundingClientRect(); showTip(t, r.left, r.top); } else tip.style.display = 'none'; });

  // ---------- start ----------
  async function load() {
    if (Lock.startsAsDemo()) { S = Store.Storage.loadDemo(); return route(); }
    try { S = await Store.Storage.load() || Store.blank(nowMonth()); route(); autopaySoon(); }
    catch (e) {
      // Never overwrite data we could not read. Offer it as a download first.
      view.innerHTML = '<div class="welcome"><h1>Your saved data could not be read</h1><p>Download a copy first, then start again. Nothing has been deleted.</p><div class="row" style="margin-top:18px"><button class="pri" id="raw">Download copy</button><button id="fresh">Start again</button></div></div>';
      $('raw').onclick = () => { try { download('my-expenses-damaged.json', localStorage.getItem('my-expenses-v1') || '', 'application/json'); } catch (x) { toast('This browser is blocking saved data.'); } };
      $('fresh').onclick = () => ask('Start again?', 'The unreadable data in this browser will be replaced.', 'Start again', () => { cloud.forgetBase(); S = Store.blank(nowMonth()); commit(); });
    }
  }
  // Another tab saved. Take its data even while a window is open, so this tab never saves over it.
  Store.Storage.onOtherTab(async () => {
    if (!S || S.demo) return;
    if (!dlg.open) return load();
    try { const next = await Store.Storage.load(); if (next && !S.demo) S = next; } catch (e) { /* keep what is shown */ }
  });
  // Do not leave the access key in the closed window.
  dlg.addEventListener('close', () => { if (dlg.querySelector('#gh')) dlg.innerHTML = ''; });
  addEventListener('online', () => cloud.schedule(300));
  let looked = Date.now();
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { if (S && !S.demo && cloud.link() && cloud.pending()) cloud.sync(); }
    else if (Date.now() - looked > 20000) { looked = Date.now(); if (!dlg.open) autopaySoon(); }
  });

  // Press and hold the name for 2 seconds.
  let holding; const brand = document.querySelector('.brand'), stop = () => clearTimeout(holding);
  brand.addEventListener('pointerdown', () => { stop(); holding = setTimeout(secret, 2000); });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach(k => brand.addEventListener(k, stop));
  brand.addEventListener('contextmenu', e => e.preventDefault());
  load();
})();
