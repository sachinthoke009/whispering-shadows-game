/*
   WHISPERING SHADOWS — Firebase Core  v2.0
   Initialises Firebase Auth + Firestore when a valid runtime config exists.
   The app stays fully usable in offline / local mode when Firebase is absent.
*/

const WS_FIREBASE_VERSION = '2.0.0';

/* ── Placeholder config (replaced at deploy time or via runtime inject) ── */
const WS_DEFAULT_FIREBASE_CONFIG = {
  apiKey:            'REPLACE_WITH_FIREBASE_API_KEY',
  authDomain:        'REPLACE_WITH_FIREBASE_AUTH_DOMAIN',
  projectId:         'REPLACE_WITH_FIREBASE_PROJECT_ID',
  storageBucket:     'REPLACE_WITH_FIREBASE_STORAGE_BUCKET',
  messagingSenderId: 'REPLACE_WITH_FIREBASE_MESSAGING_SENDER_ID',
  appId:             'REPLACE_WITH_FIREBASE_APP_ID'
};

/* ── Module-level singletons ── */
let WS_AUTH  = null;
let WS_DB    = null;
let WS_APP   = null;
let WS_FIREBASE_READY      = false;
let WS_FIREBASE_CONFIGURED = false;

/* ── Structured console helper ── */
const WS_LOG_PREFIX = '%c[WS Firebase]';
const WS_LOG_STYLE  = 'color:#d4a843;font-weight:bold';

function wsFirebaseLog(message, ...args) {
  console.log(WS_LOG_PREFIX + ' ' + message, WS_LOG_STYLE, ...args);
}

function wsFirebaseWarn(message, ...args) {
  console.warn(WS_LOG_PREFIX + ' ' + message, WS_LOG_STYLE, ...args);
}

function wsFirebaseError(message, ...args) {
  console.error(WS_LOG_PREFIX + ' ' + message, WS_LOG_STYLE, ...args);
}

/* ── Config resolution ── */
function wsResolveFirebaseConfig() {
  const runtimeConfig =
    window.WS_RUNTIME_CONFIG?.firebase ||
    window.WS_FIREBASE_CONFIG ||
    null;

  const config       = runtimeConfig || WS_DEFAULT_FIREBASE_CONFIG;
  const requiredKeys = ['apiKey', 'authDomain', 'projectId', 'appId'];

  const missing = requiredKeys.filter(key => {
    const value = config?.[key];
    return !(typeof value === 'string' && value.trim() && !value.includes('REPLACE_WITH_'));
  });

  WS_FIREBASE_CONFIGURED = missing.length === 0;

  if (!WS_FIREBASE_CONFIGURED && runtimeConfig) {
    wsFirebaseWarn(
      'Config validation failed — missing or placeholder keys: %s',
      missing.join(', ')
    );
  }

  return WS_FIREBASE_CONFIGURED ? config : null;
}

/* ── Initialisation ── */
function initFirebase() {
  try {
    if (!window.firebase) {
      wsFirebaseWarn('Firebase SDK not loaded. Running in local-only mode.');
      return false;
    }

    const config = wsResolveFirebaseConfig();
    if (!config) {
      wsFirebaseWarn(
        'Firebase config missing or incomplete. ' +
        'Set window.WS_RUNTIME_CONFIG.firebase to enable cloud accounts.'
      );
      return false;
    }

    /* Re-use an existing app if the SDK was already initialised */
    if (firebase.apps && firebase.apps.length > 0) {
      WS_APP = firebase.apps[0];
    } else {
      WS_APP = firebase.initializeApp(config);
    }

    WS_AUTH = firebase.auth();
    WS_DB   = firebase.firestore();

    /* Enable offline persistence (once per page load) */
    if (!window.__WS_FIRESTORE_PERSISTENCE_ENABLED__) {
      window.__WS_FIRESTORE_PERSISTENCE_ENABLED__ = true;
      WS_DB.enablePersistence({ synchronizeTabs: true }).catch(err => {
        if (err.code === 'failed-precondition') {
          wsFirebaseWarn('Firestore persistence limited to one active tab.');
        } else if (err.code === 'unimplemented') {
          wsFirebaseWarn('Firestore persistence is not supported in this browser.');
        } else {
          wsFirebaseWarn('Firestore persistence could not be enabled: %s', err.message);
        }
      });
    }

    WS_FIREBASE_READY = true;
    wsFirebaseLog(
      'Whispering Shadows cloud backend connected (v%s)',
      WS_FIREBASE_VERSION
    );
    return true;
  } catch (err) {
    wsFirebaseError('Initialisation failed:', err);
    return false;
  }
}

/* ── Status helpers ── */
function wsIsFirebaseReady() {
  return !!(WS_FIREBASE_READY && WS_AUTH && WS_DB);
}

function wsIsFirebaseConfigured() {
  return !!WS_FIREBASE_CONFIGURED;
}

/* ── User helpers ── */
function wsCurrentUser() {
  return wsIsFirebaseReady() ? WS_AUTH.currentUser : null;
}

function wsCurrentUid() {
  return wsCurrentUser()?.uid ?? null;
}

/* ── Firestore reference helpers ── */
function wsUserRef(uid) {
  if (!WS_DB || !uid) return null;
  return WS_DB.collection('users').doc(uid);
}

function wsUserSubRef(uid, subcollection) {
  const ref = wsUserRef(uid);
  return ref ? ref.collection(subcollection) : null;
}

/* ── Timestamp helper (falls back to epoch ms when SDK is absent) ── */
function wsServerTimestamp() {
  try {
    return firebase.firestore.FieldValue.serverTimestamp();
  } catch (_ignored) {
    return Date.now();
  }
}

/* ── Safe field-delete helper ── */
function wsFieldDelete() {
  try {
    return firebase.firestore.FieldValue.delete();
  } catch (_ignored) {
    return undefined;
  }
}

/* ── Increment helper ── */
function wsFieldIncrement(n = 1) {
  try {
    return firebase.firestore.FieldValue.increment(n);
  } catch (_ignored) {
    return n;
  }
}
