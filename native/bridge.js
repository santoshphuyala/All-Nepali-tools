// Installed only in the packaged app, before the dashboard or tool script.
(() => {
  'use strict';
  const api = window.__TAURI__;
  const android = window.Capacitor?.getPlatform?.() === 'android';
  if (!api && !android) return;
  if (android) {
    const app = window.Capacitor.Plugins.App;
    app.addListener('backButton', ({canGoBack}) => {
      const modal = document.querySelector('dialog[open]#np-lock') || document.querySelector('dialog[open]');
      if (modal?.id === 'np-lock') return app.minimizeApp();
      if (modal) {
        if (modal.requestClose) modal.requestClose();
        else if (modal.dispatchEvent(new Event('cancel', {cancelable: true}))) modal.close();
        return;
      }
      if (!document.documentElement.dataset.tool) return app.minimizeApp();
      if (canGoBack) history.back();
      else location.replace('index.html');
    });
  } else if (navigator.userAgent.includes('Windows')) {
    const {invoke} = api.core;
    window.nepaliDesktop = {
      getStartWithWindows: () => invoke('start_with_windows', {enabled: null}),
      setStartWithWindows: enabled => invoke('start_with_windows', {enabled}),
      onStartupChange: callback => api.event.listen('startup-changed', e => callback(e.payload)),
      minimizeToTray: () => invoke('minimize_to_tray'),
      quit: () => invoke('quit_app'),
      trayDate: text => invoke('set_tray_tip', {text})
    };
    // Automatic backups write into the folder chosen once via the native
    // picker (a Dropbox / Google Drive sync folder). The path never comes
    // from the page.
    window.nepaliAutoBackup = {
      dir: () => invoke('backup_dir'),
      pickDir: () => invoke('pick_backup_dir'),
      clearDir: () => invoke('clear_backup_dir'),
      write: (filename, content) => invoke('write_backup', {filename, content, keep: 60})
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
    const options = {filename: name, payload: await encode(blob)};
    if (android) {
      const {saved} = await window.Capacitor.Plugins.NepaliFiles.save(options);
      return saved === true;
    }
    return api.core.invoke('save_export', options);
  }
  async function open() {
    if (!android) throw new Error('Native file picker is available only in the Android app.');
    return window.Capacitor.Plugins.NepaliFiles.open();
  }
  window.nepaliFiles = {save, open};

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
