// Test pages only. Run before application scripts, including in child frames
// and after navigation. Never retain or invoke the browser's native lock APIs.
(() => {
  'use strict';
  const fixed = (object, key, value) =>
    Object.defineProperty(object, key, { value, writable: false, configurable: false });

  // A machine-wide test preload can already own the immutable pointer API.
  // Protect window operations independently, even on those contexts.
  const ignore = () => {};
  const block = (object, key, replacement) => {
    if (Object.getOwnPropertyDescriptor(object, key)?.configurable !== false) fixed(object, key, replacement);
  };
  for (const method of ['moveTo', 'moveBy', 'resizeTo', 'resizeBy', 'focus']) block(window, method, ignore);
  for (const method of ['requestFullscreen', 'webkitRequestFullscreen', 'webkitRequestFullScreen']) {
    if (method in Element.prototype) block(Element.prototype, method, async () => {
      throw new DOMException('Fullscreen disabled during tests', 'NotAllowedError');
    });
  }
  // Never replace another guard. The blank-page probe rejects an invalid one.
  if (window.__ORCA_POINTER_GUARD__) return;

  let target = null;
  const changed = () => queueMicrotask(() => document.dispatchEvent(new Event('pointerlockchange')));
  function release() {
    if (!target) return;
    target = null;
    changed();
  }
  async function request() {
    if (!this.isConnected || this.ownerDocument !== document) {
      queueMicrotask(() => document.dispatchEvent(new Event('pointerlockerror')));
      throw new DOMException('Pointer target is not in this document', 'WrongDocumentError');
    }
    target = this;
    changed();
  }

  const current = () => target;
  for (const prefix of ['', 'webkit', 'moz']) {
    const name = suffix => prefix ? prefix + suffix : suffix[0].toLowerCase() + suffix.slice(1);
    if (name('RequestPointerLock') in Element.prototype || !prefix) {
      fixed(Element.prototype, name('RequestPointerLock'), request);
      fixed(Document.prototype, name('ExitPointerLock'), release);
      Object.defineProperty(Document.prototype, name('PointerLockElement'), { get: current, configurable: false });
    }
  }

  window.addEventListener('keydown', event => { if (event.key === 'Escape') release(); }, true);
  window.addEventListener('blur', release);
  window.addEventListener('pagehide', release);
  document.addEventListener('visibilitychange', () => { if (document.hidden) release(); });
  new MutationObserver(() => { if (target && !target.isConnected) release(); })
    .observe(document, { childList: true, subtree: true });

  fixed(window, '__ORCA_POINTER_GUARD__', Object.freeze({
    mode: 'simulated',
    release,
    intact: () => Element.prototype.requestPointerLock === request &&
      document.exitPointerLock === release &&
      Object.getOwnPropertyDescriptor(Document.prototype, 'pointerLockElement')?.get === current &&
      document.pointerLockElement === target && window.resizeTo === ignore && window.moveTo === ignore,
  }));
})();
