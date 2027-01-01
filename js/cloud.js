// Saves the owner's data to one JSON file in a private GitHub project, and combines changes from other devices.
// The data is locked with the owner's data password before it leaves the device, so GitHub stores only scrambled text.
// This browser always keeps its own full copy, so the app works without internet.
// The access key, and the key made from the password, are kept in this browser only. They are never part of the data, a backup or the website files.
(function (root) {
  const Store = typeof module !== 'undefined' ? require('./store.js') : root.Store;
  const KEY = 'my-expenses-github', API = 'https://api.github.com', FILE = 'data.json';
  const js = JSON.stringify;
  // One fixed form of the data, so that two copies can be compared as text.
  const snap = s => js(Store.clean(JSON.parse(js(s))));

  // ---------- combining two devices ----------
  // base: what both devices last agreed on. A record changed on one side takes that change.
  // Changed on both: this device's version stays. Deleted on one side but edited on the other: the edit stays.
  function mergeList(base, mine, theirs, both) {
    const by = l => new Map(l.map(x => [x.id, x])), B = by(base), M = by(mine), T = by(theirs), out = [];
    for (const id of new Set([...T.keys(), ...M.keys()])) {
      const b = B.get(id), m = M.get(id), t = T.get(id);
      if (m && t) out.push(js(m) === js(b) ? t : js(t) === js(b) ? m : both ? both(b, m, t) : m);
      else { const x = m || t; if (!b || js(x) !== js(b)) out.push(x); }
    }
    return out;
  }
  function merge(base, mine, theirs) {
    const one = (b, m, t) => js(m) === js(b) ? t : m, out = {};
    for (const k of Object.keys(mine)) out[k] = Array.isArray(mine[k]) ? null : one(base[k], mine[k], theirs[k]);
    for (const k of ['categories', 'incomes', 'expenses', 'shifts', 'withdrawals', 'recurring']) out[k] = mergeList(base[k], mine[k], theirs[k]);
    out.loans = mergeList(base.loans, mine.loans, theirs.loans, (b, m, t) => ({ ...m, payments: mergeList(b ? b.payments : [], m.payments, t.payments) }));
    if (Array.isArray(mine.family) && Array.isArray(theirs.family)) out.family = mergeList(base.family || [], mine.family, theirs.family); else out.family = one(base.family, mine.family, theirs.family);
    out.card = { start: one(base.card.start, mine.card.start, theirs.card.start), pays: mergeList(base.card.pays, mine.card.pays, theirs.card.pays) };
    out.save = {}; for (const k of ['min', 'cat', 'start']) out.save[k] = one(base.save[k], mine.save[k], theirs.save[k]);
    // A category removed on one device but still used by the other comes back.
    const have = new Set(out.categories.map(c => c.id));
    for (const id of [...out.expenses, ...out.recurring, out.save, out.part].map(x => x.cat)) {
      if (!id || have.has(id)) continue;
      const c = [mine, theirs, base].map(s => s.categories.find(x => x.id === id)).find(Boolean);
      if (c) { out.categories.push(c); have.add(id); }
    }
    return out;
  }

  // ---------- talking to GitHub ----------
  const fault = (code, text) => Object.assign(new Error(text), { code });
  const bytes64 = b => { let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s); };
  const to64 = text => bytes64(new TextEncoder().encode(text));
  const un64 = t => Uint8Array.from(atob(t.replace(/\s/g, '')), c => c.charCodeAt(0));
  const from64 = t => new TextDecoder().decode(un64(t));

  // ---------- locking: AES-256-GCM, with a key made from the password by PBKDF2 ----------
  const FORMAT = 'my-expenses-locked', ROUNDS = 600000, MARK = new TextEncoder().encode(FORMAT + ':1');
  const newSalt = () => bytes64(crypto.getRandomValues(new Uint8Array(16)));
  async function makeKey(password, salt) {
    const p = await crypto.subtle.importKey('raw', new TextEncoder().encode(password.normalize('NFC')), 'PBKDF2', false, ['deriveBits']);
    return bytes64(new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', iterations: ROUNDS, salt: un64(salt) }, p, 256)));
  }
  const aes = (key, use) => crypto.subtle.importKey('raw', un64(key), 'AES-GCM', false, [use]);
  async function lock(text, key, salt) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const d = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: MARK }, await aes(key, 'encrypt'), new TextEncoder().encode(text));
    return js({ format: FORMAT, version: 1, salt, iv: bytes64(iv), data: bytes64(new Uint8Array(d)) }, null, 1);
  }
  // Reads the outside of a locked file. Anything else, such as readable data, is refused.
  function envelope(text) {
    let f; try { f = JSON.parse(text); } catch (e) { f = null; }
    if (f && f.format === FORMAT && f.version === 1 && [f.salt, f.iv, f.data].every(x => typeof x === 'string')) return f;
    throw fault('file', f && f.expenses ? 'This project has a copy of your data that is not locked. Use a new, empty private project, and delete this one in GitHub.' : 'The file in GitHub is not a My Expenses file, so nothing was changed there or here.');
  }
  async function unlock(text, key) {
    const f = envelope(text);
    try { return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: un64(f.iv), additionalData: MARK }, await aes(key, 'decrypt'), un64(f.data))); }
    catch (e) { throw fault('password', 'The data password does not open the data in GitHub. Connect again with the correct password.'); }
  }

  // host: { get() -> owner's data or null while the demo is shown, set(data), busy(), status(text) }
  function engine(host, storage, fetcher) {
    const read = () => { try { return JSON.parse(storage.getItem(KEY)); } catch (e) { return null; } };
    const write = l => storage.setItem(KEY, js(l));
    let running = null, again = false, timer, state = { code: 'ok', text: '' };
    const say = (code, text) => { state = { code, text }; host.status(state); return code; };

    async function call(link, path, body) {
      let r;
      try {
        r = await fetcher(`${API}/repos/${link.owner}/${link.repo}${path}`, {
          method: body ? 'PUT' : 'GET', cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', body: body && js(body),
          headers: { Authorization: 'Bearer ' + link.token, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', ...(body ? { 'Content-Type': 'application/json' } : {}) }
        });
      } catch (e) { throw fault('offline', 'No connection to GitHub. Your changes are safe on this device and will be saved later.'); }
      if (r.ok) return r.json();
      if (r.status === 404) return null;
      if (body && (r.status === 409 || r.status === 422)) return { clash: true };
      if (r.status === 401) throw fault('key', 'GitHub did not accept the access key. It may have expired. Create a new key and connect again.');
      if (r.status === 429 || (r.status === 403 && r.headers.get('x-ratelimit-remaining') === '0')) throw fault('wait', 'GitHub asked the app to slow down. It will try again later.');
      if (r.status === 403) throw fault('key', 'The access key cannot save here. It needs Contents: Read and write for this project.');
      throw fault('wait', 'GitHub has a problem right now. The app will try again later.');
    }
    async function getRaw(link) {
      const f = await call(link, '/contents/' + FILE);
      if (!f) {
        // Not found can mean no file yet, or that the project itself is out of reach.
        if (!await call(link, '')) throw fault('key', 'The project was not found. Check its name and that the access key includes it.');
        return null;
      }
      const big = f.encoding === 'base64' ? f : await call(link, '/git/blobs/' + f.sha);
      if (!big) throw fault('wait', 'GitHub has a problem right now. The app will try again later.');
      return { sha: f.sha, text: from64(big.content) };
    }
    async function getFile(link) {
      const f = await getRaw(link);
      return f && { sha: f.sha, text: await unlock(f.text, link.key) };
    }

    async function once(force) {
      for (let n = 0; n < 4; n++) {
        let link = read(); const id = link && link.id;
        if (!link) return 'off';
        if (!link.key) throw fault('password', 'Connect again and choose a data password, so that your data is locked before it is sent.');
        if (!host.get()) return 'paused';
        if (host.busy()) { schedule(5000); return 'busy'; }
        say('saving', 'Checking GitHub…');
        let file = await getFile(link);
        // Anything may have changed while waiting, so look again. From here to the next wait nothing else can run.
        link = read(); if (!link || link.id !== id) return 'off';
        const now = host.get(); if (!now) return 'paused';
        if (host.busy()) { schedule(5000); return 'busy'; }
        let mine = now.ready && !now.sample ? snap(now) : null;
        // Just after a save, GitHub can briefly answer with an older copy. That must not look like a deletion.
        if (file && !force && file.sha !== link.sha && link.seen.includes(file.sha) && Date.now() - link.at < 60000) file = { sha: link.sha, text: link.base };
        if (!file) link.sha = null;
        else if (file.sha !== link.sha || !link.base || !mine || force) {
          let theirs;
          try { theirs = snap(JSON.parse(file.text)); } catch (e) { throw fault('file', 'The file in GitHub could not be read, so nothing was changed there or here.'); }
          if (!mine || force === 'theirs') { host.set(JSON.parse(theirs)); mine = theirs; }
          else if (force !== 'mine' && mine !== theirs) {
            if (!link.base) return say('choose', 'This device and GitHub have different data. Choose which one to keep.');
            let joined;
            try { joined = snap(merge(JSON.parse(link.base), JSON.parse(mine), JSON.parse(theirs))); } catch (e) { return say('choose', 'The changes from two devices could not be combined. Choose which data to keep.'); }
            if (joined !== mine) host.set(JSON.parse(joined));
            mine = joined;
          }
          link = { ...link, sha: file.sha, base: theirs }; write(link);
        }
        if (!mine) return say('ok', 'Connected. Your data will be saved here once you start.');
        if (!file || mine !== link.base) {
          say('saving', 'Saving to GitHub…');
          const r = await call(link, '/contents/' + FILE, { message: 'Update data', content: to64(await lock(mine, link.key, link.salt)), ...(link.sha ? { sha: link.sha } : {}) });
          if (!r) throw fault('key', 'The project was not found, or the access key cannot save in it.');
          if (r.clash) { force = undefined; continue; }
          const l = read(); if (!l || l.id !== id) return 'off';
          link = { ...link, sha: r.content.sha, base: mine, seen: [...link.seen, link.sha].filter(Boolean).slice(-20) };
        }
        link.at = Date.now(); write(link);
        const after = host.get();
        if (after && after.ready && !after.sample && snap(after) !== link.base) schedule(1000);
        return say('ok', 'Saved to GitHub');
      }
      schedule(30000); return say('wait', 'GitHub is busy with another device. The app will try again soon.');
    }
    function sync(force) {
      clearTimeout(timer);
      if (running) { again = true; return running; }
      running = once(force).catch(e => {
        if (!e.code) e = fault('file', 'The data could not be saved to GitHub. It is still safe on this device.');
        if (e.code === 'offline' || e.code === 'wait') schedule(60000);
        return say(e.code, e.message);
      }).finally(() => { running = null; if (again) { again = false; schedule(500); } });
      return running;
    }
    function schedule(ms) { clearTimeout(timer); if (read()) timer = setTimeout(sync, ms, undefined); }

    return {
      sync, schedule, state: () => state, link: () => { const l = read(); return l && { owner: l.owner, repo: l.repo, at: l.at }; },
      // True while something on this device has not reached GitHub.
      pending: () => { const l = read(), s = host.get(); try { return !!(l && s && s.ready && !s.sample && snap(s) !== l.base); } catch (e) { return true; } },
      async connect({ owner, repo, token, password, again }, accepted) {
        const link = { id: Store.uid(), owner, repo, token, sha: null, base: null, seen: [], at: 0 }, r = await call(link, '');
        if (!r) throw fault('key', 'The project was not found. Check the names, and that the access key includes this project.');
        if (r.private !== true) throw fault('public', 'This project is public, so anyone could read your expenses. Make it private first.');
        const file = await getRaw(link);
        if (!file && again !== password) throw fault('again', again ? 'The two passwords are not the same.' : 'This is a new project. Enter the same password again, and keep it somewhere safe.');
        link.salt = file ? envelope(file.text).salt : newSalt();
        link.key = await makeKey(password, link.salt);
        if (file) { try { await unlock(file.text, link.key); } catch (e) { throw fault('password', 'This is not the data password for this project.'); } }
        if (running) await running;
        // A new key for the same project: remember what was last agreed.
        const old = read(); if (old && old.owner === owner && old.repo === repo) Object.assign(link, { sha: old.sha, base: old.base, seen: old.seen, at: old.at });
        write(link); if (accepted) accepted(); return sync();
      },
      // Opens a locked copy, such as an earlier version downloaded from GitHub.
      isLocked: d => !!d && d.format === FORMAT,
      open(text) { const l = read(); if (!l || !l.key) throw fault('password', 'This copy is locked. Connect to GitHub with your data password first, then restore it.'); return unlock(text, l.key); },
      // Forget what was last agreed, so a fresh start here can never be taken for deleting everything.
      forgetBase() { const l = read(); if (l) write({ ...l, base: null }); },
      disconnect() { clearTimeout(timer); storage.removeItem(KEY); state = { code: 'ok', text: '' }; host.status(state); }
    };
  }

  const api = { engine, merge, snap, makeKey, unlock, envelope };
  if (typeof module !== 'undefined') module.exports = api; else root.Cloud = api;
})(this);
