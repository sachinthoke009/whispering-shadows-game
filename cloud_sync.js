/*
   WHISPERING SHADOWS - Cloud Sync Layer
   Keeps local storage as the fast/offline source of truth while mirroring
   account-scoped data to Firestore when a signed-in cloud account exists.
*/

const WS_LOCAL_KEYS = {
  progress: 'ws_progress',
  saveSlots: 'ws_save_slots',
  session: 'ws_session',
  settings: 'ws_settings',
  accountConfig: 'ws_account_config',
  syncMeta: 'ws_sync_meta',
  cloudMemories: 'ws_cloud_memories',
  analytics: 'ws_account_analytics'
};

const WS_SYNC_DEFAULTS = {
  syncProgress: true,
  syncSaveSlots: true,
  syncSession: true,
  syncSettings: true,
  syncMemories: true,
  syncPlaytime: true,
  preferCloudRestore: true,
  updatedAt: 0
};

const WS_SYNC_SLICE_TO_DOC = {
  progress: 'progress',
  saveSlots: 'save_slots',
  session: 'session',
  settings: 'settings',
  memories: 'memories',
  analytics: 'analytics',
  accountConfig: 'account_config'
};

const WS_SYNC_STATE = {
  initialized: false,
  dirtySlices: new Set(),
  pushTimer: null,
  syncInFlight: false,
  lastSyncAt: 0,
  headline: 'Local archive only',
  detail: 'Sign in to sync saves, sessions, and story memory across devices.',
  activePlay: null
};

function wsParseJson(raw, fallback) {
  try {
    return raw ? JSON.parse(raw) : fallback;
  } catch (error) {
    return fallback;
  }
}

function wsReadLocal(key, fallback = null) {
  return wsParseJson(localStorage.getItem(key), fallback);
}

function wsWriteLocal(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (error) {
    return false;
  }
}

function wsRemoveLocal(key) {
  try {
    localStorage.removeItem(key);
    return true;
  } catch (error) {
    return false;
  }
}

function wsGetSyncMeta() {
  const meta = wsReadLocal(WS_LOCAL_KEYS.syncMeta, {});
  return meta && typeof meta === 'object' ? meta : {};
}

function wsTouchSyncMeta(slice, timestamp = Date.now()) {
  const meta = wsGetSyncMeta();
  meta[slice] = timestamp;
  wsWriteLocal(WS_LOCAL_KEYS.syncMeta, meta);
  return timestamp;
}

function wsGetSliceMeta(slice) {
  return Number(wsGetSyncMeta()[slice]) || 0;
}

function wsNormalizeAccountConfig(config = {}) {
  return {
    ...WS_SYNC_DEFAULTS,
    ...(config && typeof config === 'object' ? config : {}),
    updatedAt: Number(config?.updatedAt) || 0
  };
}

function wsNormalizeAnalytics(data = {}) {
  const stories = data?.stories && typeof data.stories === 'object' ? data.stories : {};
  return {
    totalPlaytimeMs: Math.max(0, Number(data?.totalPlaytimeMs) || 0),
    sessionsPlayed: Math.max(0, Number(data?.sessionsPlayed) || 0),
    lastPlayedStoryId: data?.lastPlayedStoryId || null,
    lastPlayedAt: Math.max(0, Number(data?.lastPlayedAt) || 0),
    stories
  };
}

function wsGetAccountConfig() {
  return wsNormalizeAccountConfig(wsReadLocal(WS_LOCAL_KEYS.accountConfig, WS_SYNC_DEFAULTS));
}

function wsSaveAccountConfigLocal(config, touchMeta = true) {
  const normalized = wsNormalizeAccountConfig(config);
  wsWriteLocal(WS_LOCAL_KEYS.accountConfig, normalized);
  if (touchMeta) wsTouchSyncMeta('accountConfig', normalized.updatedAt || Date.now());
  return normalized;
}

function wsGetAnalytics() {
  return wsNormalizeAnalytics(wsReadLocal(WS_LOCAL_KEYS.analytics, {}));
}

function wsSaveAnalyticsLocal(analytics, touchMeta = true) {
  const normalized = wsNormalizeAnalytics(analytics);
  wsWriteLocal(WS_LOCAL_KEYS.analytics, normalized);
  if (touchMeta) wsTouchSyncMeta('analytics');
  return normalized;
}

function wsGetStateDoc(docId) {
  const uid = wsCurrentUid();
  const collection = wsUserSubRef(uid, 'state');
  return collection ? collection.doc(docId) : null;
}

function wsHasCloudAccount() {
  const user = wsCurrentUser();
  return !!(wsIsFirebaseReady() && user && !user.isAnonymous);
}

function wsSliceAllowed(slice, config = wsGetAccountConfig()) {
  const map = {
    progress: config.syncProgress,
    saveSlots: config.syncSaveSlots,
    session: config.syncSession,
    settings: config.syncSettings,
    memories: config.syncMemories,
    analytics: config.syncPlaytime,
    accountConfig: true
  };
  return map[slice] !== false;
}

function wsCountUnlockedEndings(progress) {
  return Object.values(progress || {}).reduce((total, item) => {
    return total + (Array.isArray(item?.endings) ? item.endings.length : 0);
  }, 0);
}

function wsBuildMemoriesPayload() {
  const config = wsGetAccountConfig();
  const session = wsReadLocal(WS_LOCAL_KEYS.session, null);
  const saveSlots = wsReadLocal(WS_LOCAL_KEYS.saveSlots, []);
  const progress = wsReadLocal(WS_LOCAL_KEYS.progress, {});

  return {
    activeSession: session
      ? {
          storyId: session.storyId,
          episodeIdx: session.episodeIdx,
          nodeId: session.nodeId,
          recentChoices: Array.isArray(session.recentChoices) ? session.recentChoices.slice(0, 5) : [],
          journal: session.journal || { speakers: [], milestones: [] },
          choices: session.choices || 0
        }
      : null,
    latestSnapshot: config.syncSession && typeof createSnapshot === 'function'
      ? createSnapshot('cloud-memory')
      : null,
    archiveSummary: {
      filledSlots: Array.isArray(saveSlots) ? saveSlots.filter(Boolean).length : 0,
      totalSlots: Array.isArray(saveSlots) ? saveSlots.length : 0
    },
    atlasSummary: {
      unlockedEndings: wsCountUnlockedEndings(progress)
    }
  };
}

function wsFormatDuration(milliseconds) {
  const totalSeconds = Math.max(0, Math.floor(milliseconds / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${Math.max(0, minutes)}m`;
}

function wsFormatRelativeTime(timestamp) {
  if (!timestamp) return 'Not synced yet';
  const seconds = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (seconds < 15) return 'Just now';
  if (seconds < 60) return `${seconds}s ago`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  return `${Math.floor(seconds / 86400)}d ago`;
}

function wsApplyEngineRefresh(slice) {
  if (slice === 'progress') {
    if (typeof loadProgress === 'function') loadProgress();
    if (typeof updateHeroIntel === 'function') updateHeroIntel();
    if (typeof renderFateAtlas === 'function') renderFateAtlas();
    if (typeof buildLibrary === 'function') buildLibrary();
  }

  if (slice === 'saveSlots') {
    if (typeof loadSaveSlots === 'function') loadSaveSlots();
    if (typeof renderSaveSlots === 'function') renderSaveSlots();
  }

  if (slice === 'session') {
    if (typeof updateResumeButton === 'function') updateResumeButton();
  }

  if (slice === 'settings') {
    if (typeof loadSettings === 'function') loadSettings();
  }

  if (typeof renderFateAtlas === 'function') renderFateAtlas();
  if (typeof renderAuthHeader === 'function') renderAuthHeader(wsCurrentUser());
}

function wsLocalSliceValue(slice) {
  const map = {
    progress: () => wsReadLocal(WS_LOCAL_KEYS.progress, {}),
    saveSlots: () => wsReadLocal(WS_LOCAL_KEYS.saveSlots, []),
    session: () => wsReadLocal(WS_LOCAL_KEYS.session, null),
    settings: () => wsReadLocal(WS_LOCAL_KEYS.settings, {}),
    memories: () => wsBuildMemoriesPayload(),
    analytics: () => wsGetAnalytics(),
    accountConfig: () => wsGetAccountConfig()
  };
  return map[slice] ? map[slice]() : null;
}

function wsLocalSliceEmpty(slice, value) {
  if (slice === 'session') return !value;
  if (slice === 'saveSlots') return !Array.isArray(value) || value.every(item => !item);
  if (slice === 'progress') return !value || !Object.keys(value).length;
  if (slice === 'settings') return !value || !Object.keys(value).length;
  if (slice === 'analytics') return !value || (!value.totalPlaytimeMs && !Object.keys(value.stories || {}).length);
  return !value;
}

function wsShouldApplyRemote(slice, remoteUpdatedAt, remotePayload, config) {
  if (!wsSliceAllowed(slice, config)) return false;
  const localValue = wsLocalSliceValue(slice);
  const localUpdatedAt = wsGetSliceMeta(slice);
  if (wsLocalSliceEmpty(slice, localValue)) return true;
  if (!remoteUpdatedAt) return !!config.preferCloudRestore;
  if (!localUpdatedAt) return true;
  if (config.preferCloudRestore) return remoteUpdatedAt >= localUpdatedAt;
  return remoteUpdatedAt > localUpdatedAt;
}

function wsApplyRemoteSlice(slice, payload, updatedAt, deleted, config) {
  if (!wsSliceAllowed(slice, config)) return;

  if (deleted && wsShouldApplyRemote(slice, updatedAt, null, config)) {
    if (slice === 'session') {
      wsRemoveLocal(WS_LOCAL_KEYS.session);
      wsTouchSyncMeta('session', updatedAt || Date.now());
      wsApplyEngineRefresh('session');
    }
    return;
  }

  if (payload === undefined || payload === null) return;
  if (!wsShouldApplyRemote(slice, updatedAt, payload, config)) return;

  const keyMap = {
    progress: WS_LOCAL_KEYS.progress,
    saveSlots: WS_LOCAL_KEYS.saveSlots,
    session: WS_LOCAL_KEYS.session,
    settings: WS_LOCAL_KEYS.settings,
    memories: WS_LOCAL_KEYS.cloudMemories,
    analytics: WS_LOCAL_KEYS.analytics,
    accountConfig: WS_LOCAL_KEYS.accountConfig
  };

  const localKey = keyMap[slice];
  if (!localKey) return;

  wsWriteLocal(localKey, payload);
  wsTouchSyncMeta(slice, updatedAt || Date.now());

  if (slice === 'accountConfig') {
    WSSyncCloud.applyAuthConfigToForm();
  } else {
    wsApplyEngineRefresh(slice);
  }
}

function wsAccountConfigSummary(config = wsGetAccountConfig()) {
  const enabled = [];
  if (config.syncProgress) enabled.push('progress');
  if (config.syncSaveSlots) enabled.push('slots');
  if (config.syncSession) enabled.push('active run');
  if (config.syncSettings) enabled.push('settings');
  if (config.syncMemories) enabled.push('memory feed');
  if (config.syncPlaytime) enabled.push('playtime');
  return enabled.length ? enabled.join(' • ') : 'Local storage only';
}

const WSSyncCloud = {
  init() {
    if (WS_SYNC_STATE.initialized) return;
    WS_SYNC_STATE.initialized = true;
    this.applyAuthConfigToForm();
    this.renderAccountPanels();

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.flushPlaytime({ force: true, reason: 'background' });
        this.pushAll({ reason: 'background' });
      } else if (wsHasCloudAccount()) {
        this.pullAll();
      }
    });

    window.addEventListener('beforeunload', () => {
      this.flushPlaytime({ force: true, reason: 'beforeunload' });
    });

    window.addEventListener('online', () => {
      if (wsHasCloudAccount()) this.syncNow();
    });
  },

  setStatus(headline, detail) {
    WS_SYNC_STATE.headline = headline;
    WS_SYNC_STATE.detail = detail;
    this.renderAccountPanels();
  },

  getAccountConfig() {
    return wsGetAccountConfig();
  },

  readAuthConfigForm() {
    const formValues = {
      syncProgress: document.getElementById('auth-sync-progress')?.checked,
      syncSaveSlots: document.getElementById('auth-sync-saves')?.checked,
      syncSession: document.getElementById('auth-sync-session')?.checked,
      syncSettings: document.getElementById('auth-sync-settings')?.checked,
      syncMemories: document.getElementById('auth-sync-memories')?.checked,
      syncPlaytime: document.getElementById('auth-sync-playtime')?.checked,
      preferCloudRestore: document.getElementById('auth-prefer-cloud')?.checked
    };

    const existing = wsGetAccountConfig();
    return wsNormalizeAccountConfig({
      ...existing,
      ...formValues,
      updatedAt: Date.now()
    });
  },

  applyAuthConfigToForm() {
    const config = wsGetAccountConfig();
    const bindings = [
      ['auth-sync-progress', config.syncProgress],
      ['auth-sync-saves', config.syncSaveSlots],
      ['auth-sync-session', config.syncSession],
      ['auth-sync-settings', config.syncSettings],
      ['auth-sync-memories', config.syncMemories],
      ['auth-sync-playtime', config.syncPlaytime],
      ['auth-prefer-cloud', config.preferCloudRestore]
    ];

    bindings.forEach(([id, value]) => {
      const input = document.getElementById(id);
      if (input) input.checked = !!value;
    });

    const summary = document.getElementById('auth-config-summary');
    if (summary) {
      summary.textContent = wsAccountConfigSummary(config);
    }
  },

  saveAccountConfig(config, options = {}) {
    const normalized = wsSaveAccountConfigLocal(
      { ...wsGetAccountConfig(), ...config, updatedAt: config?.updatedAt || Date.now() },
      options.touchMeta !== false
    );
    this.applyAuthConfigToForm();
    this.renderAccountPanels();

    if (options.push !== false) {
      this.queueSync('accountConfig');
    }

    return normalized;
  },

  onLocalStateChanged(slice) {
    wsTouchSyncMeta(slice);

    if (slice === 'session' || slice === 'progress' || slice === 'saveSlots') {
      wsTouchSyncMeta('memories');
      WS_SYNC_STATE.dirtySlices.add('memories');
    }

    WS_SYNC_STATE.dirtySlices.add(slice);
    this.renderAccountPanels();

    if (!wsHasCloudAccount()) return;

    clearTimeout(WS_SYNC_STATE.pushTimer);
    WS_SYNC_STATE.pushTimer = setTimeout(() => {
      this.pushAll({ reason: 'auto-save' });
    }, 900);
  },

  startPlaySession(context = {}) {
    this.init();
    this.flushPlaytime({ force: true, reason: 'handoff' });

    const analytics = wsGetAnalytics();
    analytics.sessionsPlayed += 1;
    analytics.lastPlayedStoryId = context.storyId || analytics.lastPlayedStoryId;
    analytics.lastPlayedAt = Date.now();
    wsSaveAnalyticsLocal(analytics);

    WS_SYNC_STATE.activePlay = {
      storyId: context.storyId || null,
      storyTitle: context.storyTitle || null,
      episodeIdx: context.episodeIdx ?? null,
      episodeTitle: context.episodeTitle || null,
      startedAt: Date.now(),
      lastTickAt: Date.now()
    };

    this.onLocalStateChanged('analytics');
  },

  stopPlaySession(reason = 'idle') {
    this.flushPlaytime({ force: true, reason });
    WS_SYNC_STATE.activePlay = null;
    this.renderAccountPanels();
  },

  flushPlaytime(options = {}) {
    const active = WS_SYNC_STATE.activePlay;
    if (!active) return 0;

    const now = Date.now();
    let delta = now - active.lastTickAt;
    if (!options.force && delta < 15000) return 0;
    if (delta < 0) delta = 0;

    const analytics = wsGetAnalytics();
    analytics.totalPlaytimeMs += delta;
    analytics.lastPlayedStoryId = active.storyId || analytics.lastPlayedStoryId;
    analytics.lastPlayedAt = now;

    if (active.storyId) {
      const currentStory = analytics.stories[active.storyId] || {
        playtimeMs: 0,
        lastPlayedAt: 0,
        title: active.storyTitle || ''
      };
      currentStory.playtimeMs = Math.max(0, Number(currentStory.playtimeMs) || 0) + delta;
      currentStory.lastPlayedAt = now;
      if (active.storyTitle) currentStory.title = active.storyTitle;
      if (active.episodeTitle) currentStory.lastEpisodeTitle = active.episodeTitle;
      analytics.stories[active.storyId] = currentStory;
    }

    wsSaveAnalyticsLocal(analytics);
    active.lastTickAt = now;
    this.renderAccountPanels();

    if (wsGetAccountConfig().syncPlaytime) {
      WS_SYNC_STATE.dirtySlices.add('analytics');
    }

    return delta;
  },

  buildRemoteWrites(config = wsGetAccountConfig()) {
    const writes = [];
    const timestamp = Date.now();
    const slices = ['progress', 'saveSlots', 'session', 'settings', 'memories', 'analytics', 'accountConfig'];

    slices.forEach(slice => {
      if (!wsSliceAllowed(slice, config)) return;

      const payload = slice === 'memories' ? wsBuildMemoriesPayload() : wsLocalSliceValue(slice);
      const ref = wsGetStateDoc(WS_SYNC_SLICE_TO_DOC[slice]);
      if (!ref) return;

      const shouldDeleteSession = slice === 'session' && !payload;
      writes.push(
        ref.set(
          {
            payload: shouldDeleteSession ? null : payload,
            updatedAt: timestamp,
            deleted: shouldDeleteSession,
            schemaVersion: 1
          },
          { merge: true }
        )
      );
    });

    const profileRef = wsUserRef(wsCurrentUid());
    if (profileRef) {
      const analytics = wsGetAnalytics();
      const currentUser = wsCurrentUser();
      writes.push(
        profileRef.set(
          {
            displayName: currentUser?.displayName || wsGetDisplayName?.() || 'Wanderer',
            email: currentUser?.email || null,
            photoURL: currentUser?.photoURL || null,
            lastSeen: timestamp,
            totalPlaytime: analytics.totalPlaytimeMs,
            lastPlayedStoryId: analytics.lastPlayedStoryId || null,
            accountConfig: config
          },
          { merge: true }
        )
      );
    }

    return writes;
  },

  async pushAll(options = {}) {
    if (!wsHasCloudAccount() || WS_SYNC_STATE.syncInFlight) {
      this.renderAccountPanels();
      return false;
    }

    this.init();
    this.flushPlaytime({ force: true, reason: options.reason || 'push' });
    WS_SYNC_STATE.syncInFlight = true;
    this.setStatus('Syncing cloud archive', 'Pushing your latest saves, settings, and memory state.');

    try {
      await Promise.all(this.buildRemoteWrites());
      WS_SYNC_STATE.lastSyncAt = Date.now();
      WS_SYNC_STATE.dirtySlices.clear();
      this.setStatus('Cloud archive ready', `Last sync ${wsFormatRelativeTime(WS_SYNC_STATE.lastSyncAt)}.`);
      return true;
    } catch (error) {
      console.error('[WS Cloud] Push failed:', error);
      this.setStatus('Cloud sync paused', 'The latest local changes are still safe on this device.');
      return false;
    } finally {
      WS_SYNC_STATE.syncInFlight = false;
    }
  },

  async pullAll() {
    if (!wsHasCloudAccount()) {
      this.setStatus(
        wsCurrentUser()?.isAnonymous ? 'Guest archive only' : 'Local archive only',
        wsIsFirebaseConfigured()
          ? 'Cloud sync is available after signing in.'
          : 'Firebase is not configured yet, so account sync stays offline.'
      );
      return false;
    }

    this.init();
    this.setStatus('Connecting cloud archive', 'Checking the account state stored for this identity.');

    try {
      const docs = await Promise.all(
        Object.values(WS_SYNC_SLICE_TO_DOC).map(docId => wsGetStateDoc(docId)?.get())
      );

      const docMap = {};
      Object.keys(WS_SYNC_SLICE_TO_DOC).forEach((slice, index) => {
        const snap = docs[index];
        docMap[slice] = snap?.exists ? snap.data() : null;
      });

      const remoteConfig = wsNormalizeAccountConfig(docMap.accountConfig?.payload || docMap.accountConfig || {});
      const localConfig = wsGetAccountConfig();
      const effectiveConfig =
        remoteConfig.updatedAt > localConfig.updatedAt ? remoteConfig : localConfig;

      wsSaveAccountConfigLocal(effectiveConfig, false);
      this.applyAuthConfigToForm();

      ['settings', 'progress', 'saveSlots', 'session', 'memories', 'analytics'].forEach(slice => {
        const remote = docMap[slice];
        wsApplyRemoteSlice(
          slice,
          remote?.payload,
          Number(remote?.updatedAt) || 0,
          !!remote?.deleted,
          effectiveConfig
        );
      });

      WS_SYNC_STATE.lastSyncAt = Date.now();
      this.setStatus('Cloud archive ready', `Last sync ${wsFormatRelativeTime(WS_SYNC_STATE.lastSyncAt)}.`);

      await this.pushAll({ reason: 'post-login' });
      return true;
    } catch (error) {
      console.error('[WS Cloud] Pull failed:', error);
      this.setStatus('Cloud sync paused', 'Could not restore the account archive. Local saves are still available.');
      return false;
    }
  },

  syncNow() {
    return this.pushAll({ reason: 'manual-sync' });
  },

  renderAccountPanels() {
    const config = wsGetAccountConfig();
    const analytics = wsGetAnalytics();
    const memories = wsReadLocal(WS_LOCAL_KEYS.cloudMemories, wsBuildMemoriesPayload());
    const user = wsCurrentUser();
    const hasCloud = wsHasCloudAccount();

    const syncState = document.getElementById('header-sync-state');
    const syncDesc = document.getElementById('header-sync-desc');
    const storageMode = document.getElementById('account-storage-mode');
    const lastSync = document.getElementById('account-last-sync');
    const playtime = document.getElementById('account-playtime');
    const memoryCount = document.getElementById('account-memory-count');
    const configSummary = document.getElementById('account-config-summary');
    const cloudBadge = document.getElementById('account-cloud-badge');
    const syncButton = document.getElementById('account-sync-now');
    const authHint = document.getElementById('auth-backend-hint');

    if (syncState) syncState.textContent = WS_SYNC_STATE.headline;
    if (syncDesc) syncDesc.textContent = WS_SYNC_STATE.detail;
    if (storageMode) {
      storageMode.textContent = hasCloud
        ? `Storage mode: account cloud + local cache`
        : user?.isAnonymous
          ? 'Storage mode: guest local archive'
          : 'Storage mode: local archive only';
    }
    if (lastSync) lastSync.textContent = `Last sync: ${wsFormatRelativeTime(WS_SYNC_STATE.lastSyncAt)}`;
    if (playtime) playtime.textContent = `Tracked playtime: ${wsFormatDuration(analytics.totalPlaytimeMs)}`;
    if (memoryCount) {
      const milestoneCount = memories?.activeSession?.journal?.milestones?.length || 0;
      const choiceCount = memories?.activeSession?.recentChoices?.length || 0;
      memoryCount.textContent = `Live memory feed: ${milestoneCount} milestones • ${choiceCount} recent choices`;
    }
    if (configSummary) configSummary.textContent = `Sync rules: ${wsAccountConfigSummary(config)}`;
    if (cloudBadge) {
      cloudBadge.textContent = hasCloud ? 'Cloud archive active' : 'Local archive';
    }
    if (syncButton) syncButton.disabled = !hasCloud;
    if (authHint) {
      authHint.textContent = wsIsFirebaseConfigured()
        ? 'Choose how this account should store progress before you sign in.'
        : 'Firebase credentials are still placeholders. Guest mode works now; cloud accounts unlock after you add real Firebase keys.';
    }
  }
};

window.WSSyncCloud = WSSyncCloud;

window.addEventListener('DOMContentLoaded', () => {
  WSSyncCloud.init();
});
