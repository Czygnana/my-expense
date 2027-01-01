// Where data is saved in this browser. cloud.js copies it to GitHub when the owner connects a project.
(function (root) {
  const KEY = 'my-expenses-v1', DEMO = 'my-expenses-demo';
  const C = typeof module !== 'undefined' ? require('./calc.js') : root.Calc;
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

  const CATS = [
    ['Groceries', 0], ['Eating out', 0], ['Rent / home loan', 1], ['Electricity, water, gas', 1],
    ['Mobile & internet', 1], ['Petrol & travel', 0], ['Medical', 0], ['School & education', 1],
    ['Shopping', 0], ['EMI & loans', 1], ['Insurance', 1], ['Entertainment', 0],
    ['Family & gifts', 0], ['Savings & investment', 1], ['Other', 0], ['Part-time work', 0]
  ];
  // Category icon, guessed from the name when none was chosen (also covers data saved before icons existed).
  const GUESS = [[/part.?time|freelanc/i, 'work'], [/saving|invest/i, 'save'], [/grocer|vegetab|milk/i, 'cart'], [/eat|food|dinner|restaurant/i, 'food'], [/rent|home|house/i, 'home'], [/electric|water|gas/i, 'bolt'],
    [/mobile|internet|phone|broadband/i, 'phone'], [/petrol|travel|fuel|bus|train/i, 'fuel'], [/medic|health|hospital|doctor/i, 'health'], [/school|educat|fees/i, 'school'],
    [/shop|cloth/i, 'bag'], [/emi|loan/i, 'card'], [/insur/i, 'shield'], [/entertain|movie|fun/i, 'film'], [/gift|family/i, 'gift']];
  const iconFor = name => (GUESS.find(g => g[0].test(name)) || [0, 'tag'])[1];
  const PAY = ['UPI', 'Cash', 'Debit card', 'Credit card', 'Bank transfer'];

  function blank(month) {
    return {
      version: 1, ready: false, sample: false, startMonth: month, opening: 0, salary: 0,
      categories: CATS.map(([name, f], i) => ({ id: 'c' + (i + 1), name, icon: iconFor(name), budget: 0, fixed: !!f })),
      incomes: [], expenses: [], shifts: [], withdrawals: [], loans: [], recurring: [], goal: null,
      save: { min: 5000, cat: 'c14', start: 0 }, part: { cat: 'c16' }, card: { start: 0, pays: [] },
      payday: null, family: null,
      lastBackup: null, backupLater: null, lastCheck: null
    };
  }

  // Data saved before income had dates. Balances stay the same: each month's salary is dated the 1st,
  // and earlier credit card spending is treated as already paid. Work days and other lists are kept.
  function upgrade(d, today) {
    if (d.incomes) return d;
    d = JSON.parse(JSON.stringify(d));
    const old = d.income || {}, keys = Object.keys(old).sort(), now = C.monthOf(today);
    d.incomes = []; d.salary = 0;
    for (const k of keys) if (old[k].salary != null) d.salary = old[k].salary;
    let salary = 0;
    for (let m = d.startMonth; m <= now; m = C.addMonths(m, 1)) {
      if (old[m] && old[m].salary != null) salary = old[m].salary;
      if (salary > 0) d.incomes.push({ id: 's' + m.replace('-', ''), date: m + '-01', type: 'salary', note: '', amount: salary });
    }
    for (const m of keys) {
      if (old[m].other > 0) d.incomes.push({ id: 'o' + m.replace('-', ''), date: m + '-01', type: 'other', note: 'Total entered earlier', amount: old[m].other });
      if (!d.shifts && old[m].part > 0) (d.oldPart = d.oldPart || []).push({ id: 'm' + m.replace('-', ''), date: m + '-01', place: 'Total entered earlier', amount: old[m].part, paidOn: m + '-01' });
    }
    if (d.oldPart) d.shifts = d.oldPart;
    (d.expenses || []).forEach(e => { if (e.pay === 'Credit card') e.settled = true; });
    if (d.goal && d.goal.start > 0) d.save = { ...(d.save || {}), start: d.goal.start };
    return d;
  }

  // Checks a backup file (or saved data) and rebuilds it from known fields only.
  function clean(d, today = C.todayStr()) {
    const bad = msg => { throw new Error(msg); };
    const num = (v, min = 0) => typeof v === 'number' && isFinite(v) && v >= min && v <= 1e10 ? C.r2(v) : bad('An amount is not valid.');
    const str = (v, n = 200) => typeof v === 'string' ? v.slice(0, n) : '';
    const month = v => /^\d{4}-(0[1-9]|1[0-2])$/.test(v) ? v : bad('A month is not valid.');
    const date = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && +v.slice(8) >= 1 && +v.slice(8) <= C.daysIn(month(v.slice(0, 7))) ? v : bad('A date is not valid.');
    const id = v => typeof v === 'string' && /^[a-z0-9]{1,40}$/.test(v) ? v : bad('A record is damaged.');
    const list = v => Array.isArray(v) ? v : bad('This is not a My Expenses backup file.');
    if (!d || typeof d !== 'object' || d.version !== 1) bad('This is not a My Expenses backup file.');
    month(d.startMonth); list(d.expenses); list(d.categories);
    d = upgrade(d, today);
    const s = blank(d.startMonth), first = s.startMonth + '-01';
    const inside = v => date(v) >= first ? v : bad('An entry is dated before the first month.');
    const maybe = v => v ? date(v) : null;
    s.ready = !!d.ready; s.sample = !!d.sample; s.opening = num(d.opening, -1e10); s.salary = num(d.salary || 0);
    s.categories = d.categories.map(c => ({ id: id(c.id), name: str(c.name, 40) || 'Unnamed', icon: typeof c.icon === 'string' && /^[a-z]{1,12}$/.test(c.icon) ? c.icon : iconFor(str(c.name)), budget: num(c.budget || 0), fixed: !!c.fixed }));
    if (!s.categories.length) bad('The file has no categories.');
    // Older data without monthly saving or part-time work gets both added once.
    const ensure = (icon, newId, name, fixed) => {
      let c = s.categories.find(x => x.icon === icon);
      if (!c) s.categories.push(c = { id: newId, name, icon, budget: 0, fixed });
      return c.id;
    };
    const saveCat = d.save && d.save.cat ? id(d.save.cat) : ensure('save', 'csave', 'Savings & investment', true);
    const partCat = d.part ? (d.part.cat ? id(d.part.cat) : null) : ensure('work', 'cpart', 'Part-time work', false);
    const ids = new Set(s.categories.map(c => c.id)), cat = v => ids.has(v) ? v : bad('An expense has an unknown category.');
    s.save = { min: d.save && d.save.min != null ? num(d.save.min) : 5000, cat: cat(saveCat), start: num((d.save && d.save.start) || 0) };
    s.part = { cat: partCat && cat(partCat) };
    if (d.payday) s.payday = { day: Number.isInteger(d.payday.day) && d.payday.day >= 1 && d.payday.day <= 31 ? d.payday.day : bad('A salary day is not valid.'), from: month(d.payday.from) };
    // family is null until the question is answered. An empty list means nobody was added.
    if (d.family) s.family = list(d.family).slice(0, 30).map(p => ({ id: id(p.id), name: str(p.name, 40) || 'Family member' }));
    const people = new Set(['me', ...(s.family || []).map(p => p.id)]);
    // auto marks a salary the app added by itself and the owner has not confirmed yet.
    s.incomes = list(d.incomes).map(x => ({ id: id(x.id), date: inside(x.date), type: x.type === 'salary' ? 'salary' : 'other', note: str(x.note), amount: num(x.amount), ...(x.auto ? { auto: true } : {}) }));
    s.expenses = d.expenses.map(e => {
      const x = { id: id(e.id), date: inside(e.date), cat: cat(e.cat), note: str(e.note), pay: str(e.pay, 30), amount: num(e.amount, e.refund ? -1e10 : 0) };
      if (e.refund) x.refund = true;
      if (e.settled) x.settled = true;
      if (e.rid) x.rid = id(e.rid);
      if (people.has(e.who)) x.who = e.who;
      return x;
    });
    s.shifts = list(d.shifts || []).map(x => ({ id: id(x.id), date: inside(x.date), place: str(x.place, 80), amount: num(x.amount), paidOn: x.paidOn ? inside(x.paidOn) : null }));
    s.withdrawals = list(d.withdrawals || []).map(x => ({ id: id(x.id), date: inside(x.date), note: str(x.note), amount: num(x.amount) }));
    // Loans may be older than the first month. Those do not change the balance, but still show as owed.
    s.loans = list(d.loans || []).map(x => ({
      id: id(x.id), kind: x.kind === 'lent' ? 'lent' : 'borrowed', person: str(x.person, 60) || 'Someone', date: date(x.date), note: str(x.note), amount: num(x.amount),
      payments: list(x.payments).map(p => ({ id: id(p.id), date: date(p.date), amount: num(p.amount) }))
    }));
    if (d.card) s.card = { start: num(d.card.start || 0), pays: list(d.card.pays).map(p => ({ id: id(p.id), date: inside(p.date), amount: num(p.amount) })) };
    s.recurring = list(d.recurring).map(r => ({
      id: id(r.id), name: str(r.name, 60), cat: cat(r.cat), pay: str(r.pay, 30), amount: num(r.amount),
      day: Number.isInteger(r.day) && r.day >= 1 && r.day <= 31 ? r.day : bad('A due day is not valid.'), until: r.until ? month(r.until) : null
    }));
    if (d.goal) s.goal = { name: str(d.goal.name, 60), target: num(d.goal.target, 1) };
    s.lastBackup = maybe(d.lastBackup); s.backupLater = maybe(d.backupLater); s.lastCheck = maybe(d.lastCheck);
    return s;
  }

  // Made-up data so the screens can be tried before entering anything real.
  function sample(today) {
    const now = today.slice(0, 7), s = blank(C.addMonths(now, -3));
    s.ready = s.sample = true; s.opening = 5000; s.salary = 62000; s.save.start = 20000; s.goal = { name: 'Emergency fund', target: 100000 };
    const B = { c1: 9000, c2: 4500, c3: 15000, c4: 2500, c5: 1000, c6: 4000, c7: 2000, c9: 4000, c10: 7500 };
    s.categories.forEach(c => { c.budget = B[c.id] || 0; });
    s.recurring = [['Rent', 'c3', 15000, 1], ['Bike EMI', 'c10', 7500, 5], ['SIP', 'c14', 6000, 7], ['Electricity', 'c4', 1900, 12], ['Broadband', 'c5', 799, 31]]
      .map(([name, cat, amount, day], i) => ({ id: 'r' + (i + 1), name, cat, pay: 'Bank transfer', amount, day, until: name === 'Bike EMI' ? C.addMonths(now, 8) : null }));
    let seed = 7, n = 0;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, uid = k => k + (++n);
    const add = (date, cat, note, pay, amount, more) => { if (date <= today) s.expenses.push({ id: uid('e'), date, cat, note, pay, amount, ...more }); };
    for (let k = 0; k < 4; k++) {
      const m = C.addMonths(s.startMonth, k), days = C.daysIn(m), on = d => `${m}-${String(d).padStart(2, '0')}`;
      s.incomes.push({ id: uid('i'), date: on(1), type: 'salary', note: '', amount: k < 2 ? 60000 : 62000 });
      if (k === 2) s.incomes.push({ id: uid('i'), date: on(20), type: 'other', note: 'Sold old phone', amount: 3000 });
      for (const r of s.recurring) if (!(k === 3 && r.id === 'r5')) add(C.dueDate(m, r.day), r.cat, r.name, r.pay, r.amount, { rid: r.id });
      for (let d = 2; d <= days; d += 3) add(on(d), 'c1', 'Vegetables and milk', 'UPI', 500 + Math.round(rnd() * 60) * 10);
      for (let d = 4; d <= days; d += 5) add(on(d), 'c2', 'Dinner', 'UPI', 350 + k * 200 + Math.round(rnd() * 50) * 10);
      for (let d = 6; d <= days; d += 8) add(on(d), 'c6', 'Petrol', 'Debit card', 900 + Math.round(rnd() * 20) * 10);
      for (const d of [[3, 9, 10, 17, 24], [5, 6, 19, 28], [2, 7, 15, 16, 22, 29], [1, 6, 13, 20, 30]][k]) {
        if (on(d) > today) continue;
        s.shifts.push({ id: uid('w'), date: on(d), place: ['Event work', 'Warehouse', 'Catering'][d % 3], amount: 700 + (d % 4) * 100, paidOn: on(d) });
        add(on(d), 'c16', 'Travel to work', 'UPI', 80);
      }
      add(on(18), 'c9', 'Clothes', 'Credit card', [2400, 6800, 1900, 3200][k]);
      add(on(9), 'c7', k === 3 ? 'Hospital visit' : 'Medicine', 'Cash', [450, 600, 380, 9500][k]);
    }
    s.family = [['f1', 'Mother'], ['f2', 'Father'], ['f3', 'Sister']].map(([id, name]) => ({ id, name }));
    for (const e of s.expenses) { const w = { Medicine: 'f1', 'Hospital visit': 'f2', Clothes: 'f3', 'Travel to work': 'me', Petrol: 'me' }[e.note]; if (w) e.who = w; }
    const last = C.addMonths(now, -1);
    add(last + '-21', 'c9', 'Returned shirt', 'UPI', -700, { refund: true });
    s.shifts[s.shifts.length - 1].paidOn = null;
    s.card.pays.push({ id: 'p1', date: last + '-05', amount: 9200 });
    s.withdrawals.push({ id: 'd1', date: last + '-11', note: 'Bike repair', amount: 2000 });
    s.loans.push({ id: 'l1', kind: 'lent', person: 'Ravi', date: last + '-08', note: '', amount: 3000, payments: [{ id: 'l1a', date: last + '-25', amount: 1000 }] });
    s.loans.push({ id: 'l2', kind: 'borrowed', person: 'Office friend', date: last + '-14', note: 'Festival', amount: 2000, payments: [] });
    return s;
  }

  const demo = today => Object.assign(sample(today), { sample: false, demo: true });

  const Storage = {
    async load() {
      const raw = localStorage.getItem(KEY);
      if (!raw) return null;
      const d = JSON.parse(raw), s = clean(d);
      // Keep the original once, then save the upgraded form so the upgrade never runs twice.
      if (!d.incomes) { localStorage.setItem(KEY + '-before-upgrade', raw); localStorage.setItem(KEY, JSON.stringify(s)); }
      return s;
    },
    forgetOld() { localStorage.removeItem(KEY + '-before-upgrade'); },
    // The demo user's data carries its own mark, so it can never be written over the owner's data.
    // It lasts only until the browser tab is closed.
    async save(state) { (state.demo ? sessionStorage : localStorage).setItem(state.demo ? DEMO : KEY, JSON.stringify(state)); },
    loadDemo() { try { const s = clean(JSON.parse(sessionStorage.getItem(DEMO))); s.demo = true; return s; } catch (e) { return demo(C.todayStr()); } },
    onOtherTab(fn) { addEventListener('storage', e => { if (e.key === KEY) fn(); }); }
  };

  const api = { KEY, Storage, blank, clean, sample, demo, uid, iconFor, upgrade, PAY };
  if (typeof module !== 'undefined') module.exports = api; else root.Store = api;
})(this);
