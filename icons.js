// Icons are drawn here so the website needs nothing from the internet.
// Category icons: key -> [label, colour class, drawing]. The colour belongs to the icon, so it never changes with rank.
(function (root) {
  const CAT = {
    cart: ['Groceries', 'aqua', '<path d="M3 4h2.5l2.2 11h10l2-8H6.3"/><circle cx="9" cy="19.5" r="1.4"/><circle cx="16.5" cy="19.5" r="1.4"/>'],
    food: ['Food', 'orange', '<path d="M6 3v6a2.5 2.5 0 0 0 5 0V3M8.5 3v18M17.5 21V3c-2.5 1-3.5 4-3.5 7.5V14h3.5"/>'],
    home: ['Home', 'violet', '<path d="M4 11.5 12 4l8 7.5M6 10v10h12V10M10 20v-6h4v6"/>'],
    bolt: ['Electricity', 'yellow', '<path d="M13 3 5 13.5h6L10.5 21 19 10.5h-6z"/>'],
    phone: ['Phone', 'blue', '<rect x="7" y="3" width="10" height="18" rx="2"/><path d="M11 18h2"/>'],
    fuel: ['Travel', 'yellow', '<path d="M5 21V5a2 2 0 0 1 2-2h5a2 2 0 0 1 2 2v16M3.5 21h12M5 11h9M14 13h2a1.5 1.5 0 0 1 1.5 1.5V17a1.5 1.5 0 0 0 3 0V9l-3-3"/>'],
    health: ['Health', 'magenta', '<path d="M12 20S4 15 4 9.3A4.2 4.2 0 0 1 12 7.500a4.200 4.200 0 0 1 8 1.800C20 15 12 20 12 20zM9 12h6M12 9.500v5"/>'],
    school: ['Education', 'violet', '<path d="M2.500 9.500 12 5l9.500 4.500L12 14zM6.500 11.500V16c3 2.500 8 2.500 11 0v-4.500M21.500 9.500V15"/>'],
    bag: ['Shopping', 'red', '<path d="M5.500 8h13l1 13h-15zM9 11V7a3 3 0 0 1 6 0v4"/>'],
    card: ['Loans', 'blue', '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18M7 15h3"/>'],
    shield: ['Insurance', 'aqua', '<path d="M12 3l7.500 3v5.500c0 4.500-3 8-7.500 9.500-4.500-1.500-7.500-5-7.500-9.500V6zM9 12l2.200 2.200L15.200 10"/>'],
    film: ['Fun', 'magenta', '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m10 9 5 3-5 3z"/>'],
    gift: ['Gifts', 'red', '<path d="M4 12h16v9H4zM3 8h18v4H3zM12 8v13M12 8C8 8 6.500 3 9.500 3 11.500 3 12 6 12 8c0-2 .5-5 2.500-5C17.500 3 16 8 12 8z"/>'],
    save: ['Savings', 'green', '<path d="M12 21v-9M12 14C12 9 8.500 7 4 7c0 5 3.500 7 8 7zM12 11c0-4 3-6.500 8-6.500 0 5-3.500 6.500-8 6.500z"/>'],
    work: ['Part-time', 'orange', '<rect x="3" y="7.500" width="18" height="12.500" rx="2"/><path d="M9 7.500V5.500a1.500 1.500 0 0 1 1.500-1.500h3A1.500 1.500 0 0 1 15 5.500v2M3 12.500h18M12 11.500v2"/>'],
    tag: ['Other', 'gray', '<path d="M4 4h8l8.500 8.500-8 8L4 12z"/><circle cx="8.500" cy="8.500" r="1.200"/>']
  };
  const UI = {
    dashboard: '<path d="M4 4h7v9H4zM13 4h7v5h-7zM13 12h7v8h-7zM4 16h7v4H4z"/>',
    entries: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6"/>',
    months: '<rect x="4" y="5" width="16" height="16" rx="2"/><path d="M4 10h16M8 3v4M16 3v4"/>',
    reports: '<path d="M4 20h16M6.500 16v-5M12 16V5M17.500 16V9"/>',
    plan: '<circle cx="12" cy="12" r="8.500"/><circle cx="12" cy="12" r="4.500"/><circle cx="12" cy="12" r=".8"/>',
    settings: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
    up: '<path d="M4 17l6-6 4 4 6.500-7M15 8h5.500v5.500"/>',
    flag: '<path d="M6 21V4h12l-3 4 3 4H6"/>',
    clock: '<circle cx="12" cy="12" r="8.500"/><path d="M12 7v5l3.500 2"/>',
    people: '<circle cx="9" cy="8" r="3.500"/><path d="M3 20c0-4 2.500-6 6-6s6 2 6 6M16 4.500a3.500 3.500 0 0 1 0 7M18 14.500c2 .8 3 2.700 3 5.500"/>',
    cash: '<path d="M7 4.500h10M7 9h10M10 4.500c5.500 0 5.500 8.500 0 8.500H7l7.500 7"/>',
    plus: '<path d="M12 5v14M5 12h14"/>'
  };
  const svg = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const get = k => Object.hasOwn(CAT, k) ? CAT[k] : CAT.tag;
  root.Icons = {
    keys: Object.keys(CAT),
    label: k => get(k)[0],
    colour: k => 'k-' + get(k)[1],
    tile: k => `<span class="tile k-${get(k)[1]}">${svg(get(k)[2])}</span>`,
    ui: k => svg(k === 'expenses' ? UI.entries : UI[k] || get(k)[2])
  };
})(this);
