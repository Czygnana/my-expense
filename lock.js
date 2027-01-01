// Decides whether the owner or the demo user is shown, and checks the owner's PIN.
// The PIN keeps friends out of the screens. It does not encrypt the saved data.
(function (root) {
  const KEY = 'my-expenses-lock', MODE = 'my-expenses-mode', ME = 'my-expenses-me';
  const read = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch (e) { return null; } };
  const write = v => localStorage.setItem(KEY, JSON.stringify(v));
  const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
  async function hash(pin, salt) {
    const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
    return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', iterations: 200000, salt: new TextEncoder().encode(salt) }, k, 256));
  }
  root.Lock = {
    ready: () => !!read(),
    alwaysDemo: () => !!(read() || {}).alwaysDemo,
    setAlwaysDemo(on) { write({ ...read(), alwaysDemo: on }); sessionStorage.setItem(ME, '1'); },
    async setPin(pin) {
      const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
      write({ alwaysDemo: false, ...read(), salt, hash: await hash(pin, salt), fails: 0, until: 0 });
      sessionStorage.setItem(ME, '1');
    },
    // Returns 'ok', 'wrong', or the seconds left to wait after five wrong tries.
    async check(pin) {
      const l = read(), wait = Math.ceil((l.until - Date.now()) / 1000);
      if (wait > 0) return wait;
      if (await hash(pin, l.salt) === l.hash) { write({ ...l, fails: 0, until: 0 }); return 'ok'; }
      const fails = l.fails + 1;
      write({ ...l, fails: fails % 5, until: fails >= 5 ? Date.now() + 60000 : 0 });
      return fails >= 5 ? 60 : 'wrong';
    },
    startsAsDemo() { const l = read(); return !!l && (localStorage.getItem(MODE) === 'demo' || (l.alwaysDemo && !sessionStorage.getItem(ME))); },
    remember(demo) {
      if (demo) { localStorage.setItem(MODE, 'demo'); sessionStorage.removeItem(ME); }
      else { localStorage.removeItem(MODE); sessionStorage.setItem(ME, '1'); }
    }
  };
})(this);
