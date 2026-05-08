/* ════════════════════════════════════════════════════════════
   WHISPERING SHADOWS — Sync Bridge  v2.0
   Lightweight adapter that the engine and older code paths
   can call. Every method delegates to WSSyncCloud (cloud_sync.js),
   so there is exactly ONE canonical sync implementation.
   ════════════════════════════════════════════════════════════ */

const WSSyncBridge = {

  /* ─── Full round-trip: pull → merge → push ─── */
  async pullAll() {
    if (!window.WSSyncCloud) return;
    return WSSyncCloud.pullAll();
  },

  async pushAll(options) {
    if (!window.WSSyncCloud) return;
    return WSSyncCloud.pushAll(options);
  },

  /* ─── Partial slice helpers (fire-and-forget) ─── */
  syncProgress() {
    window.WSSyncCloud?.onLocalStateChanged?.('progress');
  },

  syncSaveSlots() {
    window.WSSyncCloud?.onLocalStateChanged?.('saveSlots');
  },

  syncSession(sessionObj) {
    /* Persist to localStorage first (engine relies on this) */
    if (sessionObj) {
      try {
        localStorage.setItem('ws_session', JSON.stringify(sessionObj));
      } catch (_ignored) { /* quota exceeded – swallow */ }
    } else {
      try {
        localStorage.removeItem('ws_session');
      } catch (_ignored) {}
    }
    window.WSSyncCloud?.onLocalStateChanged?.('session');
  },

  syncSettings() {
    window.WSSyncCloud?.onLocalStateChanged?.('settings');
  },

  /* ─── Play-tracking pass-through ─── */
  startPlaySession(context) {
    window.WSSyncCloud?.startPlaySession?.(context);
  },

  stopPlaySession(reason) {
    window.WSSyncCloud?.stopPlaySession?.(reason);
  },

  /* ─── Account panel rendering pass-through ─── */
  renderAccountPanels() {
    window.WSSyncCloud?.renderAccountPanels?.();
  },

  /* ─── Account config pass-through ─── */
  getAccountConfig() {
    return window.WSSyncCloud?.getAccountConfig?.() ?? null;
  },

  saveAccountConfig(config, options) {
    return window.WSSyncCloud?.saveAccountConfig?.(config, options) ?? null;
  },

  readAuthConfigForm() {
    return window.WSSyncCloud?.readAuthConfigForm?.() ?? {};
  },

  applyAuthConfigToForm() {
    window.WSSyncCloud?.applyAuthConfigToForm?.();
  },

  /* ─── Manual sync trigger ─── */
  syncNow() {
    return window.WSSyncCloud?.syncNow?.();
  }
};

/* Expose as the expected global so engine code that references
   `WSSyncCloud.syncProgress()` etc. will hit the right object
   — but only when cloud_sync.js has NOT yet loaded its own
   canonical WSSyncCloud onto the window.  cloud_sync.js takes
   precedence if it loads after this file. */
if (!window.WSSyncCloud) {
  window.WSSyncCloud = WSSyncBridge;
}

/* Also expose the bridge under its own name for explicit use */
window.WSSyncBridge = WSSyncBridge;
