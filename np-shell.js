/* Shared appearance and local screen lock, including directly opened tool pages. */
window.NepaliTools = (() => {
  'use strict';
  const root = document.documentElement;
  const read = key => {
    try { return localStorage.getItem(key); } catch { return null; }
  };
  const systemTheme = matchMedia('(prefers-color-scheme: dark)');
  const preference = () => {
    const value = read('np-theme');
    return ['light', 'dark'].includes(value) ? value : 'auto';
  };
  function applyTheme() {
    const value = preference();
    root.dataset.theme = value === 'auto' ? (systemTheme.matches ? 'dark' : 'light') : value;
    document.dispatchEvent(new Event('np-theme-change'));
  }
  function toggleTheme() {
    const mode = root.dataset.theme === 'dark' ? 'light' : 'dark';
    try {
      localStorage.setItem('np-theme', mode);
      applyTheme();
    } catch { root.dataset.theme = mode; }
  }
  applyTheme();
  systemTheme.addEventListener?.('change', applyTheme);

  // The all-in-one viewer has one lock, managed by its parent dashboard.
  const embedded = location.protocol === 'about:' && window.frameElement?.id === 'vframe';
  const pin = () => read('np-pin');
  const idleLimit = 5 * 60 * 1000;
  let idleTimer, lockDialog;
  if (!embedded && pin()) root.dataset.locked = '';

  const hex = bytes => Array.from(new Uint8Array(bytes), n => n.toString(16).padStart(2, '0')).join('');
  const encode = text => new TextEncoder().encode(text);
  async function hash(value, salt) {
    if (!window.crypto?.subtle) throw new Error('Use HTTPS to set or verify a PIN.');
    const key = await crypto.subtle.importKey('raw', encode(value), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits({name: 'PBKDF2', hash: 'SHA-256', iterations: 600000, salt: encode(salt)}, key, 256);
    return 'v2:' + salt + ':' + hex(bits);
  }
  async function verify(value) {
    const saved = pin();
    if (!saved) return true;
    if (saved.startsWith('v2:')) return saved === await hash(value, saved.split(':')[1]);
    // Accept old installations without continuing to write reversible PINs.
    if (saved.startsWith('p')) return saved.slice(1).split('').reverse().join('') === value;
    if (!window.crypto?.subtle) throw new Error('Use HTTPS to verify your PIN.');
    return saved === hex(await crypto.subtle.digest('SHA-256', encode('npdash:' + value)));
  }
  async function setPin(current, next) {
    if (!(await verify(current))) throw new Error('Current PIN is wrong.');
    if (next) {
      if (!/^\d{4,12}$/.test(next)) throw new Error('PIN must be 4–12 digits.');
      const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
      localStorage.setItem('np-pin', await hash(next, salt));
    } else localStorage.removeItem('np-pin');
    activity();
  }
  function activity() {
    clearTimeout(idleTimer);
    if (pin() && !root.hasAttribute('data-locked')) idleTimer = setTimeout(lock, idleLimit);
  }
  function lock() {
    if (!pin()) return;
    clearTimeout(idleTimer);
    root.dataset.locked = '';
    if (!lockDialog) {
      lockDialog = document.createElement('dialog');
      lockDialog.id = 'np-lock';
      lockDialog.setAttribute('aria-label', 'Unlock Nepali Tools');
      lockDialog.innerHTML = `<form>
        <strong>Nepali Tools</strong>
        <label for="np-unlock-pin">Enter your PIN to continue</label>
        <input id="np-unlock-pin" type="password" inputmode="numeric" maxlength="12" autocomplete="off" required>
        <button type="submit">Unlock</button>
        <button type="button" id="np-bio" hidden>Use fingerprint or face</button>
        <small role="alert"></small>
      </form>`;
      lockDialog.addEventListener('cancel', event => event.preventDefault());
      lockDialog.querySelector('form').onsubmit = async event => {
        event.preventDefault();
        const input = lockDialog.querySelector('input');
        const message = lockDialog.querySelector('small');
        try {
          if (await verify(input.value)) {
            input.value = '';
            message.textContent = '';
            unlock();
            return;
          }
          message.textContent = 'Wrong PIN. Please try again.';
        } catch (error) { message.textContent = error.message; }
        input.value = '';
        input.focus();
      };
      lockDialog.querySelector('#np-bio').onclick = tryBiometric;
      document.body.append(lockDialog);
    }
    if (!lockDialog.open) lockDialog.showModal();
    lockDialog.querySelector('input').focus();
    // Offer the device's fingerprint or face when the app provides it. The PIN always remains.
    window.nepaliBiometric?.available().then(ok => {
      if (!ok || !lockDialog?.open || read('np-bio') !== '1') return;
      lockDialog.querySelector('#np-bio').hidden = false;
      tryBiometric();
    }).catch(() => {});
  }
  async function tryBiometric() {
    const button = lockDialog?.querySelector('#np-bio');
    if (!button || !window.nepaliBiometric || button.dataset.busy) return;
    button.dataset.busy = '1';
    try {
      await window.nepaliBiometric.unlock('Unlock Nepali Tools');
      unlock();
    } catch { /* Cancelled or rejected: the PIN form stays open. */ } finally {
      delete button.dataset.busy;
    }
  }
  function unlock() {
    delete root.dataset.locked;
    lockDialog?.close();
    activity();
  }
  if (!embedded) {
    document.addEventListener('DOMContentLoaded', () => pin() ? lock() : unlock());
    window.addEventListener('pageshow', event => { if (event.persisted) lock(); });
    window.addEventListener('storage', event => {
      if (!event.key || event.key === 'np-theme') applyTheme();
      if (!event.key || event.key === 'np-pin') {
        if (pin()) lock(); else unlock();
        document.dispatchEvent(new Event('np-pin-change'));
      }
    });
  }
  for (const type of ['pointerdown', 'keydown', 'input', 'wheel']) {
    document.addEventListener(type, embedded ? window.parent.NepaliTools.activity : activity, {capture: true, passive: true});
  }

  function addCredit() {
    if (!document.documentElement.dataset.tool) return;
    if (document.documentElement.innerHTML.includes('Santosh Phuyal')) return;
    if (!document.getElementById('np-credit-css')) {
      const css = document.createElement('style');
      css.id = 'np-credit-css';
      css.textContent = '.np-credit{display:block;box-sizing:border-box;width:100%;margin:0;padding:16px 16px calc(20px + env(safe-area-inset-bottom,0px));border-top:1px solid var(--np-border,#dfe5ef);color:var(--np-muted,#586880);font-family:inherit;font-size:12px;font-weight:500;line-height:1.5;text-align:center}.np-credit:empty{display:none}@media print{.np-credit{display:none}}';
      document.head.append(css);
    }
    if (document.querySelector('.np-credit')) return;
    const foot = document.createElement('footer');
    foot.className = 'np-credit';
    foot.textContent = 'Developed by Santosh Phuyal';
    document.body.append(foot);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', addCredit, {once: true});
  else addCredit();
  return {preference, applyTheme, toggleTheme, activity, lock, hasPin: () => !!pin(), setPin};
})();
