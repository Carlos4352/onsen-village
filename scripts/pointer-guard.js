// Test pages only. Run before application scripts, including in child frames
// and after navigation. Never retain or invoke the browser's native lock APIs.
(() => {
  'use strict';
  if (window.__ORCA_POINTER_GUARD__?.intact()) return;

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

  const fixed = (object, key, value) =>
    Object.defineProperty(object, key, { value, writable: false, configurable: false });
  const current = () => target;
  for (const prefix of ['', 'webkit', 'moz']) {
    const name = suffix => prefix ? prefix + suffix : suffix[0].toLowerCase() + suffix.slice(1);
    if (name('RequestPointerLock') in Element.prototype || !prefix) {
      fixed(Element.prototype, name('RequestPointerLock'), request);
      fixed(Document.prototype, name('ExitPointerLock'), release);
      Object.defineProperty(Document.prototype, name('PointerLockElement'), { get: current, configurable: false });
    }
  }

  // Only Playwright may change the virtual viewport. Never let a page move,
  // resize, focus or put the host window into fullscreen.
  const ignore = () => {};
  for (const method of ['moveTo', 'moveBy', 'resizeTo', 'resizeBy', 'focus']) fixed(window, method, ignore);
  for (const method of ['requestFullscreen', 'webkitRequestFullscreen', 'webkitRequestFullScreen']) {
    if (method in Element.prototype) fixed(Element.prototype, method, async () => {
      throw new DOMException('Fullscreen disabled during tests', 'NotAllowedError');
    });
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
