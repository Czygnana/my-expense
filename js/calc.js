// All money calculations. No screen code and no storage code in this file.
//
// Balance = money you really hold (cash and bank).
//   + income received  + borrowed  + repayments from people  + taken out of savings
//   - spent (credit card spending waits until the card bill is paid)
//   - put into savings  - lent  - repayments to people  - card bills paid
(function (root) {
  const pad = n => String(n).padStart(2, '0');
  const r2 = n => Math.round((n + Number.EPSILON) * 100) / 100;
  const sum = a => r2(a.reduce((x, y) => x + y, 0));
  const monthOf = date => date.slice(0, 7);
  const addMonths = (m, n) => {
    const [y, mo] = m.split('-').map(Number), t = y * 12 + mo - 1 + n;
    return `${Math.floor(t / 12)}-${pad(t % 12 + 1)}`;
  };
  const daysIn = m => { const [y, mo] = m.split('-').map(Number); return new Date(y, mo, 0).getDate(); };
  const todayStr = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const dueDate = (m, day) => `${m}-${pad(Math.min(day, daysIn(m)))}`;
  const monthEnd = m => dueDate(m, 31);
  const addDays = (date, n) => {
    const [y, m, d] = date.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
  };
  const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5) + 1;
  const later = (a, b) => a > b ? a : b, sooner = (a, b) => a < b ? a : b;
  const firstDay = s => s.startMonth + '-01';

  const onCard = e => e.pay === 'Credit card' && !e.settled;
  const loanLeft = l => r2(l.amount - sum(l.payments.map(p => p.amount)));

  // Everything that happened between two dates, both included.
  function totals(s, from, to) {
    const t = { salary: 0, other: 0, part: 0, spent: 0, put: 0, taken: 0, loans: 0, card: 0 }, inside = d => d >= from && d <= to;
    for (const x of s.incomes) if (inside(x.date)) t[x.type] += x.amount;
    for (const x of s.shifts) if (x.paidOn && inside(x.paidOn)) t.part += x.amount;
    for (const e of s.expenses) if (inside(e.date)) {
      if (e.cat === s.save.cat) t.put += e.amount; else t.spent += e.amount;
      if (onCard(e)) t.card += e.amount;
    }
    for (const x of s.withdrawals) if (inside(x.date)) t.taken += x.amount;
    for (const x of s.card.pays) if (inside(x.date)) t.card -= x.amount;
    for (const l of s.loans) {
      const sign = l.kind === 'lent' ? -1 : 1;
      if (inside(l.date)) t.loans += sign * l.amount;
      for (const p of l.payments) if (inside(p.date)) t.loans -= sign * p.amount;
    }
    for (const k in t) t[k] = r2(t[k]);
    t.income = r2(t.salary + t.part + t.other);
    t.saved = r2(t.put - t.taken);
    t.moves = r2(t.loans + t.card);
    t.net = r2(t.income - t.spent - t.saved + t.moves);
    return t;
  }

  const balanceOn = (s, date) => date < firstDay(s) ? s.opening : r2(s.opening + totals(s, firstDay(s), date).net);
  const cardDue = (s, date) => r2(s.card.start + totals(s, firstDay(s), date).card);
  const savingsOn = (s, date) => r2(s.save.start + totals(s, firstDay(s), date).saved);

  // One row per month from the first month up to `last`, carrying the balance forward.
  function ledger(s, last) {
    const rows = [];
    let carried = s.opening;
    for (let m = s.startMonth; m <= last; m = addMonths(m, 1)) {
      const t = totals(s, m + '-01', monthEnd(m)), balance = r2(carried + t.net);
      rows.push({ month: m, carried, ...t, available: r2(carried + t.income), balance });
      carried = balance;
    }
    return rows;
  }

  function byCategory(s, m) {
    const t = {};
    for (const e of s.expenses) if (monthOf(e.date) === m) t[e.cat] = r2((t[e.cat] || 0) + e.amount);
    return t;
  }

  // Bills not yet paid in month m. A bill stops after its last month.
  function unpaid(s, m) {
    const paid = new Set(s.expenses.filter(e => e.rid && monthOf(e.date) === m).map(e => e.rid));
    return s.recurring.filter(r => !paid.has(r.id) && !(r.until && r.until < m))
      .map(r => ({ ...r, due: dueDate(m, r.day) }))
      .sort((a, b) => a.due < b.due ? -1 : a.due > b.due ? 1 : 0);
  }

  // Daily-wage work. Unpaid and upcoming days are never counted as income.
  const partFor = (s, m) => sum(s.shifts.filter(x => x.paidOn && monthOf(x.paidOn) === m).map(x => x.amount));
  function work(s, m, today) {
    const done = s.shifts.filter(x => monthOf(x.date) === m && x.date <= today);
    const waiting = s.shifts.filter(x => !x.paidOn && x.date <= today).sort((a, b) => a.date < b.date ? -1 : 1);
    const days = new Set(done.map(x => x.date)).size, wages = sum(done.map(x => x.amount));
    return {
      days, wages, perDay: days ? r2(wages / days) : 0, received: partFor(s, m), unpaid: waiting,
      toReceive: sum(waiting.map(x => x.amount)), upcoming: s.shifts.filter(x => x.date > today).length
    };
  }

  function owed(s, today) {
    const left = kind => sum(s.loans.filter(l => l.kind === kind).map(l => Math.max(0, loanLeft(l))));
    return { lent: left('lent'), borrowed: left('borrowed'), card: Math.max(0, cardDue(s, monthEnd(monthOf(today)))) };
  }

  function dashboard(s, m, today) {
    const rows = ledger(s, m), row = rows[rows.length - 1];
    const now = monthOf(today), isNow = m === now;
    const items = s.expenses.filter(e => monthOf(e.date) === m && e.cat !== s.save.cat);
    const cur = byCategory(s, m), prevMonth = addMonths(m, -1), prev = m > s.startMonth ? byCategory(s, prevMonth) : null;

    const cats = s.categories.filter(c => c.id !== s.save.cat)
      .map(c => ({ ...c, spent: cur[c.id] || 0, change: prev ? r2((cur[c.id] || 0) - (prev[c.id] || 0)) : 0 }))
      .filter(c => c.spent > 0 || c.budget > 0)
      .sort((a, b) => b.spent - a.spent);
    const top = cats[0] && cats[0].spent > 0 ? cats[0] : null;
    const rise = prev && Object.keys(prev).length ? cats.filter(c => c.change > 0).sort((a, b) => b.change - a.change)[0] || null : null;

    const fixedIds = new Set(s.categories.filter(c => c.fixed).map(c => c.id));
    const fixed = sum(items.filter(e => fixedIds.has(e.cat)).map(e => e.amount));
    const daily = {};
    for (const e of items) { const d = +e.date.slice(8); daily[d] = r2((daily[d] || 0) + e.amount); }

    const due = isNow ? unpaid(s, m) : [], dueTotal = sum(due.map(d => d.amount));
    // Saving still to do this month, less any savings bill (such as a SIP) already in the unpaid list.
    const toSave = r2(Math.max(0, s.save.min - row.put));
    const reserve = isNow ? r2(Math.max(0, toSave - sum(due.filter(d => d.cat === s.save.cat).map(d => d.amount)))) : 0;
    const card = isNow ? owed(s, today).card : 0;
    const partCost = s.part.cat ? cur[s.part.cat] || 0 : 0;
    let daysLeft = 0, safePerDay = null, forecast = null, free = null;
    if (isNow) {
      const day = +today.slice(8), days = daysIn(m);
      daysLeft = days - day + 1;
      free = r2(row.balance - dueTotal - reserve - card);
      safePerDay = r2(Math.max(0, free) / daysLeft);
      // Only day-to-day spending is projected. Bills, fixed items and refunds are counted once.
      const pace = sum(items.filter(e => !e.rid && e.amount > 0 && !fixedIds.has(e.cat) && e.date <= today).map(e => e.amount));
      forecast = { balance: r2(free - pace / day * (days - day)), early: day < 5 };
    }
    const trend = [];
    for (let i = 5; i >= 0; i--) { const x = rows.find(q => q.month === addMonths(m, -i)); if (x) trend.push({ month: x.month, spent: x.spent }); }
    return { row, cats, top, rise, prevMonth, fixed, flexible: r2(row.spent - fixed), daily, due, dueTotal, toSave, reserve, card, free, partCost, daysLeft, safePerDay, forecast, trend, isNow };
  }

  function periodStart(m, startsIn) {
    const [y, mo] = m.split('-').map(Number);
    return `${mo < startsIn ? y - 1 : y}-${pad(startsIn)}`;
  }

  // The dates covered by a report. Weeks run Monday to Sunday.
  function rangeFor(kind, at) {
    if (kind === 'week') {
      const [y, m, d] = at.split('-').map(Number), from = addDays(at, -((new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7));
      return { from, to: addDays(from, 6) };
    }
    if (kind === 'month') return { from: monthOf(at) + '-01', to: monthEnd(monthOf(at)) };
    const p = periodStart(monthOf(at), kind === 'fy' ? 4 : 1);
    return { from: p + '-01', to: monthEnd(addMonths(p, 11)) };
  }

  function pieces(from, to) {
    const n = daysBetween(from, to), unit = n <= 31 ? 'day' : n <= 120 ? 'week' : n <= 731 ? 'month' : 'year', list = [];
    for (let a = from; a <= to;) {
      const end = unit === 'day' ? a : unit === 'week' ? rangeFor('week', a).to : unit === 'month' ? monthEnd(monthOf(a)) : a.slice(0, 4) + '-12-31';
      const b = sooner(end, to);
      list.push({ from: a, to: b }); a = addDays(b, 1);
    }
    return { unit, list };
  }

  // The next salary date still waited for. It may be a few days in the past. Each month's salary is matched
  // by a salary entry within two weeks of it, so being paid on 1 Feb still counts for 31 Jan.
  function nextPay(s, today) {
    if (!s.payday) return null;
    for (let m = s.payday.from, n = 0; n < 1200; m = addMonths(m, 1), n++) {
      const due = dueDate(m, s.payday.day);
      if (due >= addDays(today, -25) && !s.incomes.some(x => x.type === 'salary' && x.date >= addDays(due, -14) && x.date <= addDays(due, 14))) return due;
    }
    return null;
  }

  // Salary days that have arrived and have no salary entry near them, and the month to continue from.
  function duePays(s, today) {
    const dates = []; if (!s.payday || !(s.salary > 0)) return { dates, from: s.payday && s.payday.from };
    let m = s.payday.from;
    for (; dueDate(m, s.payday.day) <= today; m = addMonths(m, 1)) {
      const due = dueDate(m, s.payday.day);
      if (!s.incomes.some(x => x.type === 'salary' && x.date >= addDays(due, -14) && x.date <= addDays(due, 14))) dates.push(due);
    }
    return { dates, from: m };
  }

  function report(s, from, to, today) {
    const a = later(from, firstDay(s)), b = sooner(to, monthEnd(monthOf(today)));
    if (a > b) return null;
    const opening = balanceOn(s, addDays(a, -1)), total = totals(s, a, b), { unit, list } = pieces(from, to);
    let balance = opening;
    const rows = list.map(p => {
      const x = later(p.from, a), y = sooner(p.to, b);
      if (x > y) return { ...p, empty: true };
      const t = totals(s, x, y); balance = r2(balance + t.net);
      return { ...p, ...t, balance };
    });
    const live = rows.filter(r => !r.empty), byCat = {};
    for (const e of s.expenses) if (e.date >= a && e.date <= b) byCat[e.cat] = r2((byCat[e.cat] || 0) + e.amount);
    // Spending for each family member. '' is the whole family, 'me' is the owner.
    const byWho = {};
    for (const e of s.expenses) if (e.date >= a && e.date <= b && e.cat !== s.save.cat) byWho[e.who || ''] = r2((byWho[e.who || ''] || 0) + e.amount);
    const until = sooner(b, today), now = a <= today && to >= today;

    // Daily average for short reports. Monthly average for long ones, from finished months when there are any.
    let average = null;
    if (unit === 'day' || unit === 'week') { if (a <= until) average = r2(totals(s, a, until).spent / daysBetween(a, until)); }
    else { const done = live.filter(r => r.to < today), full = done.length ? done : live; average = r2(sum(full.map(r => r.spent)) / full.length); }

    // Months fully inside the report, to check the monthly saving minimum.
    const months = [];
    for (let m = monthOf(a); m <= monthOf(b); m = addMonths(m, 1)) if (m + '-01' >= a && monthEnd(m) <= b) months.push(totals(s, m + '-01', monthEnd(m)).put);
    return {
      from: a, to: b, unit, rows, live, total, opening, closing: balance, now, average,
      partCost: s.part.cat ? byCat[s.part.cat] || 0 : 0,
      savedRate: total.income > 0 ? total.saved / total.income : null,
      months: months.length, minReached: months.filter(v => v >= s.save.min).length,
      highest: total.spent > 0 ? live.reduce((p, q) => q.spent > p.spent ? q : p) : null,
      people: [{ id: '', name: 'Whole family' }, { id: 'me', name: 'Me' }, ...(s.family || [])].filter(p => byWho[p.id]).map(p => ({ ...p, spent: byWho[p.id] })).sort((p, q) => q.spent - p.spent),
      cats: s.categories.filter(c => c.id !== s.save.cat && byCat[c.id]).map(c => ({ ...c, spent: byCat[c.id] })).sort((p, q) => q.spent - p.spent)
    };
  }

  // Spending against the period before. While a period is still running, only the same number of days is compared.
  function compare(s, kind, from, to, today) {
    let pf, pt;
    if (kind === 'custom') { pt = addDays(from, -1); pf = addDays(from, -daysBetween(from, to)); }
    else ({ from: pf, to: pt } = rangeFor(kind, addDays(from, -1)));
    if (pf < firstDay(s) || from > today) return null;
    const running = to >= today, until = running ? today : to;
    if (running) pt = sooner(pt, addDays(pf, daysBetween(from, today) - 1));
    const before = totals(s, pf, pt).spent;
    return { before, change: r2(totals(s, from, until).spent - before), running };
  }

  // The goal follows the total of all savings.
  function goalProgress(s, today) {
    if (!s.goal) return null;
    const saved = savingsOn(s, today), left = r2(Math.max(0, s.goal.target - saved)), now = monthOf(today);
    const months = [0, -1, -2].map(n => addMonths(now, n)).filter(m => m >= s.startMonth);
    const perMonth = months.length ? r2(sum(months.map(m => totals(s, m + '-01', monthEnd(m)).saved)) / months.length) : 0;
    const finish = left > 0 && perMonth > 0 ? addMonths(now, Math.min(1200, Math.ceil(left / perMonth))) : null;
    return { saved, left, perMonth, finish, pct: Math.min(100, Math.max(0, saved / s.goal.target * 100)) };
  }

  const api = { r2, sum, monthOf, addMonths, daysIn, todayStr, dueDate, monthEnd, addDays, daysBetween, onCard, loanLeft, totals, balanceOn, cardDue, savingsOn, ledger, byCategory, unpaid, partFor, work, owed, dashboard, periodStart, rangeFor, nextPay, duePays, report, compare, goalProgress };
  if (typeof module !== 'undefined') module.exports = api; else root.Calc = api;
})(this);
