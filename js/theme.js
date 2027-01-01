// Light or dark look. Loaded before the page is drawn, so the wrong colours never flash.
// The choice is kept apart from the expense data. Until one is made, the device setting is followed.
(function (root) {
  const KEY = 'my-expenses-theme', device = matchMedia('(prefers-color-scheme: dark)');
  let choice = 'auto';
  const read = () => { try { const v = localStorage.getItem(KEY); choice = v === 'light' || v === 'dark' ? v : 'auto'; } catch (e) { /* storage is blocked: follow the device */ } };
  const dark = () => choice === 'auto' ? device.matches : choice === 'dark';
  function apply() {
    document.documentElement.dataset.theme = dark() ? 'dark' : 'light';
    const b = document.getElementById('theme'); if (b) b.setAttribute('aria-checked', dark());
    document.querySelector('meta[name=theme-color]').content = dark() ? '#0c0f15' : '#f4f6f9';
  }
  root.Theme = {
    dark, choice: () => choice,
    set(v) { choice = v; try { v === 'auto' ? localStorage.removeItem(KEY) : localStorage.setItem(KEY, v); } catch (e) { /* works until the page closes */ } apply(); }
  };
  read(); apply();
  device.addEventListener('change', apply);
  document.addEventListener('DOMContentLoaded', apply);
  addEventListener('storage', e => { if (e.key === KEY) { read(); apply(); } });
})(this);
