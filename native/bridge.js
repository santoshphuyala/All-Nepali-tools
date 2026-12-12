// Installed only in the packaged app, before the dashboard or tool script.
(() => {
  'use strict';
  const api = window.__TAURI__;
  if (!api) return;
  const {invoke} = api.core;
  if (navigator.userAgent.includes('Windows')) {
    window.nepaliDesktop = {
      getStartWithWindows: () => invoke('start_with_windows', {enabled: null}),
      setStartWithWindows: enabled => invoke('start_with_windows', {enabled}),
      onStartupChange: callback => api.event.listen('startup-changed', e => callback(e.payload)),
      minimizeToTray: () => invoke('minimize_to_tray'),
      quit: () => invoke('quit_app'),
      trayDate: text => invoke('set_tray_tip', {text})
    };
  }

  const notify = (text, type) => (window.ntoast || window.toast || window.alert)(text, type);
  function encode(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(reader.error);
      reader.onload = () => resolve(reader.result.slice(reader.result.indexOf(',') + 1));
      reader.readAsDataURL(blob);
    });
  }
  async function save(filename, data) {
    const body = Array.isArray(data) ? new Uint8Array(data) : data;
    const blob = body instanceof Blob ? body : new Blob([body]);
    const name = (filename || 'download').replace(/[\\/:*?"<>|\x00-\x1f]/g, '_');
    return invoke('save_export', {filename: name, payload: await encode(blob)});
  }
  window.nepaliFiles = {save};

  // Some tools already use the asynchronous downloads adapter. Return a
  // cancellation rather than falling through to a second download prompt.
  const downloads = {
    async save({filename, data}) {
      try {
        if (await save(filename, data)) return {status: 'saved'};
      } catch {
        notify('Could not save ' + filename, 'err');
      }
      throw Object.assign(new Error('Save cancelled'), {code: 'declined'});
    }
  };
  window.claude = {use: async name => name === 'downloads' ? downloads : null};

  // SheetJS, PDF reports and several tools use download links, including
  // detached anchors. The WebView cannot hand blob URLs to Android itself.
  function isDownload(a) {
    return a?.hasAttribute('download') && /^(blob:|data:)/.test(a.href);
  }
  async function exportLink(a) {
    const name = a.download || 'download';
    try {
      const response = await fetch(a.href);
      if (!response.ok) throw new Error('Missing export');
      if (await save(name, await response.blob())) notify('Saved ' + name, 'ok');
    } catch {
      notify('Could not save ' + name, 'err');
    }
  }
  document.addEventListener('click', event => {
    const a = event.target.closest?.('a');
    if (!isDownload(a)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    exportLink(a);
  }, true);
  const click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    if (!this.isConnected && isDownload(this)) exportLink(this);
    else click.call(this);
  };
})();
