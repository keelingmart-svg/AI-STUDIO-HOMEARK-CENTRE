(() => {
  if (window !== window.top || location.origin !== 'http://127.0.0.1:46321') return;
  const pending = new Map();
  let nextId = 0;

  window.chrome.webview.addEventListener('message', ({data}) => {
    if (data?.event === 'deactivate') window.dispatchEvent(new Event('homeark-window-inactive'));
    const complete = pending.get(data?.id);
    if (complete) complete(data.result);
  });

  function invoke(action, value) {
    return new Promise((resolve) => {
      const id = ++nextId;
      const timer = setTimeout(() => {
        pending.delete(id);
        resolve({ok: false, error: 'Windows did not respond.'});
      }, 5000);
      pending.set(id, (result) => {
        clearTimeout(timer);
        pending.delete(id);
        resolve(result);
      });
      window.chrome.webview.postMessage({id, action, value});
    });
  }

  Object.defineProperty(window, 'homearkWin32', {
    value: Object.freeze({
      platform: 'win32',
      arch: 'x64',
      isWin32Desktop: true,
      windowControl: (value) => invoke('windowControl', value),
      openVoiceComparison: () => invoke('openVoiceComparison'),
      openDriveH: () => invoke('openDriveH'),
      getDisplays: () => invoke('getDisplays'),
      getAutoStart: () => invoke('getAutoStart'),
      setAutoStart: (value) => invoke('setAutoStart', Boolean(value)),
    }),
  });
})();
