/*
   WHISPERING SHADOWS — Authentication Layer  v2.0
   Google · Facebook · GitHub · Email/Password · Guest access
   Graceful degradation when Firebase is absent.
*/

/* ═══════ AUTH STATE ═══════ */

const WS_AUTH_STATE = {
  user: null,
  profile: null,
  isGuest: false,
  isInitializing: true,
  onReadyCallbacks: []
};

/* ═══════ CORE CHECKS ═══════ */

function wsAuthEnabled() {
  return wsIsFirebaseReady() && wsIsFirebaseConfigured();
}

/* ═══════ PROVIDER FACTORIES ═══════ */

function wsGetGoogleProvider() {
  const provider = new firebase.auth.GoogleAuthProvider();
  provider.addScope('email');
  provider.addScope('profile');
  return provider;
}

function wsGetFacebookProvider() {
  const provider = new firebase.auth.FacebookAuthProvider();
  provider.addScope('email');
  provider.addScope('public_profile');
  return provider;
}

function wsGetGitHubProvider() {
  const provider = new firebase.auth.GithubAuthProvider();
  provider.addScope('read:user');
  provider.addScope('user:email');
  return provider;
}

/* ═══════ CONFIG BRIDGE ═══════ */

function wsApplyAuthConfigFromForm() {
  if (!window.WSSyncCloud) return null;
  return WSSyncCloud.saveAccountConfig(
    WSSyncCloud.readAuthConfigForm(),
    { push: false }
  );
}

/* ═══════ INITIALISATION ═══════ */

async function wsInitAuth() {
  /* Offline / unconfigured path */
  if (!wsAuthEnabled()) {
    WS_AUTH_STATE.isGuest = true;
    WS_AUTH_STATE.isInitializing = false;
    renderAuthHeader(null);
    syncAuthUiAvailability();
    WSSyncCloud?.renderAccountPanels();
    showAuthScreen();
    wsOnAuthReadyFlush();
    return;
  }

  /* Firebase auth listener */
  WS_AUTH.onAuthStateChanged(async user => {
    WS_AUTH_STATE.user = user;
    WS_AUTH_STATE.isGuest = !user || user.isAnonymous;
    WS_AUTH_STATE.isInitializing = false;

    try {
      if (user) {
        await ensureUserProfile(user);
        await WSSyncCloud?.pullAll();
        renderAuthHeader(user);
        hideAuthScreen();
      } else {
        WS_AUTH_STATE.profile = null;
        renderAuthHeader(null);
        showAuthScreen();
      }
    } catch (error) {
      console.error('[WS Auth] Auth state handling error:', error);
      showAuthScreen();
      renderAuthHeader(user);
    } finally {
      setAuthLoading(false);
      syncAuthUiAvailability();
      WSSyncCloud?.renderAccountPanels();
      wsOnAuthReadyFlush();
    }
  });
}

/* ═══════ READY CALLBACKS ═══════ */

function wsOnAuthReadyFlush() {
  const callbacks = [...WS_AUTH_STATE.onReadyCallbacks];
  WS_AUTH_STATE.onReadyCallbacks = [];
  callbacks.forEach(cb => {
    try { cb(); } catch (err) {
      console.error('[WS Auth] Ready callback failed:', err);
    }
  });
}

function wsOnAuthReady(callback) {
  if (!WS_AUTH_STATE.isInitializing) {
    try { callback(); } catch (err) {
      console.error('[WS Auth] Ready callback failed:', err);
    }
    return;
  }
  WS_AUTH_STATE.onReadyCallbacks.push(callback);
}

/* ═══════ PROFILE MANAGEMENT ═══════ */

async function ensureUserProfile(user) {
  if (!user || !WS_DB) return null;

  const ref = wsUserRef(user.uid);
  if (!ref) return null;

  const snapshot = await ref.get();
  const now = Date.now();
  const provider = getProviderLabel(user);
  const accountConfig = WSSyncCloud?.getAccountConfig?.() || WS_SYNC_DEFAULTS;

  const profile = {
    uid:         user.uid,
    displayName: user.displayName || snapshot.data()?.displayName || 'Wanderer',
    email:       user.email       || snapshot.data()?.email       || null,
    photoURL:    user.photoURL    || snapshot.data()?.photoURL    || null,
    provider,
    isAnonymous: user.isAnonymous,
    lastSeen:    now,
    accountConfig
  };

  if (!snapshot.exists) {
    await ref.set({ ...profile, createdAt: now, totalPlaytime: 0 });
  } else {
    await ref.set(profile, { merge: true });
  }

  WS_AUTH_STATE.profile = {
    ...(snapshot.data() || {}),
    ...profile
  };

  return WS_AUTH_STATE.profile;
}

function getProviderLabel(user) {
  if (!user || user.isAnonymous) return 'guest';
  const ids = (user.providerData || []).map(p => p.providerId);
  if (ids.includes('google.com'))   return 'google';
  if (ids.includes('facebook.com')) return 'facebook';
  if (ids.includes('github.com'))   return 'github';
  if (ids.includes('password'))     return 'email';
  return ids[0] || 'account';
}

function wsGetProfile() {
  return WS_AUTH_STATE.profile;
}

function wsGetDisplayName() {
  const user = WS_AUTH_STATE.user;
  if (!user) return 'Wanderer';
  return (
    WS_AUTH_STATE.profile?.displayName ||
    user.displayName ||
    user.email?.split('@')[0] ||
    'Wanderer'
  );
}

/* ═══════ SIGN-IN FLOWS ═══════ */

async function wsSignInWithPopup(providerFactory, providerKey) {
  if (!wsAuthEnabled()) {
    showAuthError(
      'Firebase is not configured yet. ' +
      'Add your Firebase credentials to enable account sign-in.'
    );
    return;
  }

  wsApplyAuthConfigFromForm();
  setAuthLoading(true, providerKey);

  try {
    await WS_AUTH.signInWithPopup(providerFactory());
  } catch (error) {
    setAuthLoading(false);
    handleAuthError(error);
  }
}

function wsSignInGoogle()   { return wsSignInWithPopup(wsGetGoogleProvider,   'google');   }
function wsSignInFacebook() { return wsSignInWithPopup(wsGetFacebookProvider, 'facebook'); }
function wsSignInGitHub()   { return wsSignInWithPopup(wsGetGitHubProvider,   'github');   }

async function wsSignInEmail(email, password) {
  if (!wsAuthEnabled()) {
    showAuthError('Firebase is not configured. Add credentials to enable email sign-in.');
    return;
  }
  if (!email || !password) {
    showAuthError('Both email and password are required.');
    return;
  }

  wsApplyAuthConfigFromForm();
  setAuthLoading(true, 'email');

  try {
    await WS_AUTH.signInWithEmailAndPassword(email, password);
  } catch (error) {
    setAuthLoading(false);
    handleAuthError(error);
  }
}

async function wsRegisterEmail(email, password, displayName) {
  if (!wsAuthEnabled()) {
    showAuthError('Firebase is not configured. Add credentials to enable registration.');
    return;
  }
  if (!email || !password) {
    showAuthError('Both email and password are required.');
    return;
  }
  if (password.length < 6) {
    showAuthError('Password must be at least 6 characters.');
    return;
  }

  wsApplyAuthConfigFromForm();
  setAuthLoading(true, 'email');

  try {
    const credential = await WS_AUTH.createUserWithEmailAndPassword(email, password);
    if (displayName && credential.user) {
      await credential.user.updateProfile({ displayName });
    }
  } catch (error) {
    setAuthLoading(false);
    handleAuthError(error);
  }
}

/* ═══════ GUEST ACCESS ═══════ */

function wsSignInGuest() {
  wsApplyAuthConfigFromForm();

  /* Pure offline guest when Firebase is absent */
  if (!wsAuthEnabled()) {
    WS_AUTH_STATE.isGuest  = true;
    WS_AUTH_STATE.user     = null;
    WS_AUTH_STATE.profile  = null;
    hideAuthScreen();
    renderAuthHeader(null);
    WSSyncCloud?.renderAccountPanels();
    wsOnAuthReadyFlush();
    return Promise.resolve();
  }

  setAuthLoading(true, 'guest');
  return WS_AUTH.signInAnonymously().catch(error => {
    console.warn('[WS Auth] Anonymous sign-in failed — falling back to offline guest.', error);
    setAuthLoading(false);
    WS_AUTH_STATE.isGuest = true;
    WS_AUTH_STATE.user    = null;
    hideAuthScreen();
    renderAuthHeader(null);
    WSSyncCloud?.renderAccountPanels();
    wsOnAuthReadyFlush();
  });
}

/* ═══════ SIGN OUT ═══════ */

async function wsSignOut() {
  try {
    await WSSyncCloud?.pushAll({ reason: 'sign-out' });
    WSSyncCloud?.stopPlaySession('sign-out');
    if (wsIsFirebaseReady() && WS_AUTH.currentUser) {
      await WS_AUTH.signOut();
    }
  } catch (error) {
    console.warn('[WS Auth] Sign-out cleanup error:', error);
  }

  WS_AUTH_STATE.user    = null;
  WS_AUTH_STATE.profile = null;
  WS_AUTH_STATE.isGuest = false;
  renderAuthHeader(null);
  showAuthScreen();
  WSSyncCloud?.renderAccountPanels();
}

/* ═══════ ACCOUNT LINKING (Guest → Full Account) ═══════ */

async function wsLinkWithPopup(providerFactory, providerKey, label) {
  const user = WS_AUTH.currentUser;
  if (!user?.isAnonymous) return;

  setAuthLoading(true, providerKey);
  try {
    const credential = await user.linkWithPopup(providerFactory());
    await ensureUserProfile(credential.user);
    await WSSyncCloud?.pushAll({ reason: 'account-link' });
    renderAuthHeader(credential.user);
    hideAuthScreen();
    if (typeof toast === 'function') {
      toast(`Guest archive linked with ${label}.`);
    }
  } catch (error) {
    handleAuthError(error);
  } finally {
    setAuthLoading(false);
  }
}

function wsLinkGoogle()   { return wsLinkWithPopup(wsGetGoogleProvider,   'google',   'Google');   }
function wsLinkFacebook() { return wsLinkWithPopup(wsGetFacebookProvider, 'facebook', 'Facebook'); }
function wsLinkGitHub()   { return wsLinkWithPopup(wsGetGitHubProvider,   'github',   'GitHub');   }

/* ═══════ ERROR HANDLING ═══════ */

const WS_AUTH_ERROR_MAP = {
  'auth/user-not-found':               'No account exists for that email yet.',
  'auth/wrong-password':                'That password does not match this account.',
  'auth/invalid-credential':            'The credentials provided are invalid or expired.',
  'auth/email-already-in-use':          'That email is already registered.',
  'auth/invalid-email':                 'Enter a valid email address.',
  'auth/weak-password':                 'Password must be at least 6 characters.',
  'auth/popup-closed-by-user':          'Sign-in was cancelled before it completed.',
  'auth/popup-blocked':                 'This browser blocked the sign-in popup. Allow popups and try again.',
  'auth/account-exists-with-different-credential':
    'That email already belongs to another sign-in method.',
  'auth/network-request-failed':        'Network error — check the connection and try again.',
  'auth/too-many-requests':             'Too many attempts. Wait a moment before trying again.',
  'auth/cancelled-popup-request':       '',   /* silent — the user opened another popup */
  'auth/provider-already-linked':       'That sign-in method is already linked to this account.',
  'auth/credential-already-in-use':     'Those credentials are already attached to another account.',
  'auth/requires-recent-login':         'This action requires a recent sign-in. Please sign in again first.',
  'auth/user-disabled':                 'This account has been disabled. Contact support if this is unexpected.',
  'auth/operation-not-allowed':         'This sign-in method is not enabled in Firebase. Check your project settings.'
};

function handleAuthError(error) {
  const message = WS_AUTH_ERROR_MAP[error?.code] ?? error?.message ?? 'Authentication failed.';
  if (message) showAuthError(message);
}

/* ═══════ UI HELPERS ═══════ */

function showAuthError(message) {
  const el = document.getElementById('auth-error');
  if (!el) return;
  el.textContent = message;
  el.classList.remove('hidden');
  /* Auto-dismiss after 8 seconds for non-critical messages */
  clearTimeout(showAuthError._timer);
  showAuthError._timer = setTimeout(() => {
    el.classList.add('hidden');
  }, 8000);
}

function clearAuthError() {
  clearTimeout(showAuthError._timer);
  const errorEl       = document.getElementById('auth-error');
  const resetSuccess  = document.getElementById('reset-success');
  if (errorEl)      errorEl.classList.add('hidden');
  if (resetSuccess) resetSuccess.classList.add('hidden');
}

function showAuthScreen() {
  const screen = document.getElementById('auth-screen');
  const splash = document.getElementById('splash-screen');
  if (!screen) return;

  /* Defer until the splash intro has finished */
  if (splash?.classList.contains('active') && document.body.dataset.wsSplashReady !== '1') {
    if (!showAuthScreen._queued) {
      showAuthScreen._queued = true;
      setTimeout(() => {
        showAuthScreen._queued = false;
        document.body.dataset.wsSplashReady = '1';
        showAuthScreen();
      }, 3200);
    }
    return;
  }

  clearAuthError();
  showAuthPanel('auth-main');
  screen.classList.remove('hidden', 'auth-hiding');
  document.querySelectorAll('.screen').forEach(section => {
    if (section.id !== 'auth-screen') section.classList.remove('active');
  });
  screen.classList.add('active');
}

function hideAuthScreen() {
  const screen = document.getElementById('auth-screen');
  if (!screen) return;

  screen.classList.add('auth-hiding');
  setTimeout(() => {
    screen.classList.remove('active', 'auth-hiding');
    screen.classList.add('hidden');
  }, 420);
}

function wsCloseAuthScreen() {
  WS_AUTH_STATE.isGuest = !WS_AUTH_STATE.user;
  hideAuthScreen();
  renderAuthHeader(WS_AUTH_STATE.user);
  WSSyncCloud?.renderAccountPanels();
}

function showAuthPanel(panelId) {
  document.querySelectorAll('.auth-panel').forEach(p => p.classList.remove('active'));
  const target = document.getElementById(panelId);
  if (target) target.classList.add('active');
  clearAuthError();
}

function setAuthLoading(isLoading, provider) {
  document.querySelectorAll(
    '.auth-provider-btn, .auth-submit-btn, .auth-secondary-btn'
  ).forEach(btn => {
    btn.disabled = isLoading;
    const isTarget = provider && btn.dataset.provider === provider;
    btn.classList.toggle('loading', !!(isLoading && isTarget));
  });
}

function toggleAuthPassword(inputId) {
  const input = document.getElementById(inputId);
  const icon  = document.getElementById(`${inputId}-eye`);
  if (!input) return;

  const showing = input.type === 'password';
  input.type = showing ? 'text' : 'password';
  if (icon) icon.textContent = showing ? 'Hide' : 'Show';
}

/* ═══════ FORM HANDLERS ═══════ */

function wsHandleSignIn(event) {
  event.preventDefault();
  const email    = document.getElementById('signin-email')?.value?.trim();
  const password = document.getElementById('signin-password')?.value || '';
  wsSignInEmail(email, password);
}

function wsHandleRegister(event) {
  event.preventDefault();
  const displayName = document.getElementById('register-name')?.value?.trim();
  const email       = document.getElementById('register-email')?.value?.trim();
  const password    = document.getElementById('register-password')?.value || '';
  const confirm     = document.getElementById('register-confirm')?.value || '';

  if (password !== confirm) {
    showAuthError('Password confirmation does not match.');
    return;
  }

  wsRegisterEmail(email, password, displayName);
}

/* ═══════ HEADER / DROPDOWN ═══════ */

function renderAuthHeader(user) {
  const avatarEl       = document.getElementById('header-user-avatar');
  const nameEl         = document.getElementById('header-user-name');
  const tagEl          = document.getElementById('header-user-tag');
  const guestUpgradeEl = document.getElementById('header-guest-upgrade');
  const guestLinksEl   = document.getElementById('account-guest-links');
  const openAuthEl     = document.getElementById('account-open-auth');
  const signOutEl      = document.getElementById('account-sign-out');
  const syncStateEl    = document.getElementById('header-sync-state');

  if (!avatarEl) return;

  if (!user || user.isAnonymous) {
    /* ─── Guest state ─── */
    avatarEl.style.backgroundImage = 'none';
    avatarEl.textContent = '?';
    if (nameEl) nameEl.textContent = 'Guest';
    if (tagEl) {
      tagEl.textContent = wsIsFirebaseConfigured()
        ? 'Local archive active. Sign in to carry your saves across devices.'
        : 'Guest mode is active. Add Firebase credentials later to unlock cloud accounts.';
    }
    if (guestUpgradeEl) guestUpgradeEl.classList.remove('hidden');
    if (guestLinksEl)   guestLinksEl.classList.remove('hidden');
    if (openAuthEl)     openAuthEl.textContent = 'Sign In';
    if (signOutEl)      signOutEl.classList.add('hidden');
    if (syncStateEl && !syncStateEl.textContent) syncStateEl.textContent = 'Local archive only';
  } else {
    /* ─── Signed-in state ─── */
    const name     = wsGetDisplayName();
    const provider = getProviderLabel(user);
    const photo    = user.photoURL;

    if (photo) {
      avatarEl.style.backgroundImage = `url("${photo}")`;
      avatarEl.textContent = '';
    } else {
      avatarEl.style.backgroundImage = 'none';
      avatarEl.textContent = name.charAt(0).toUpperCase();
    }

    if (nameEl) nameEl.textContent = name;
    if (tagEl) {
      const providerDisplay = provider.charAt(0).toUpperCase() + provider.slice(1);
      tagEl.textContent = `Signed in with ${providerDisplay}.`;
    }
    if (guestUpgradeEl) guestUpgradeEl.classList.add('hidden');
    if (guestLinksEl)   guestLinksEl.classList.add('hidden');
    if (openAuthEl)     openAuthEl.textContent = 'Manage Sign-In';
    if (signOutEl)      signOutEl.classList.remove('hidden');
  }

  WSSyncCloud?.renderAccountPanels();
}

function toggleAccountDropdown() {
  const dropdown = document.getElementById('account-dropdown');
  if (!dropdown) return;
  dropdown.classList.toggle('hidden');
}

function wsOpenAccountCenter() {
  showAuthScreen();
  showAuthPanel('auth-main');
  const dropdown = document.getElementById('account-dropdown');
  if (dropdown) dropdown.classList.add('hidden');
}

/* ═══════ UI AVAILABILITY ═══════ */

function syncAuthUiAvailability() {
  const enabled = wsAuthEnabled();

  document.querySelectorAll('.auth-requires-cloud').forEach(btn => {
    btn.disabled = !enabled;
  });

  const guestMessage = document.getElementById('auth-guest-note');
  if (guestMessage) {
    guestMessage.textContent = enabled
      ? 'Guest mode keeps playing instantly, then you can link the archive later.'
      : 'Guest mode is available now. Add real Firebase credentials to activate account sign-in.';
  }

  ['guest-link-google', 'guest-link-facebook', 'guest-link-github'].forEach(id => {
    const btn = document.getElementById(id);
    if (btn) btn.disabled = !enabled;
  });
}

/* ═══════ PASSWORD RESET ═══════ */

async function wsSendPasswordReset() {
  const email = document.getElementById('reset-email')?.value?.trim();
  if (!email) {
    showAuthError('Enter the email tied to your account first.');
    return;
  }
  if (!wsAuthEnabled()) {
    showAuthError(
      'Firebase is not configured yet. ' +
      'Password reset will unlock once backend credentials are added.'
    );
    return;
  }

  try {
    setAuthLoading(true, 'reset');
    await WS_AUTH.sendPasswordResetEmail(email);
    const successEl = document.getElementById('reset-success');
    if (successEl) {
      successEl.textContent = `A password-reset email has been sent to ${email}.`;
      successEl.classList.remove('hidden');
    }
    clearAuthError();
  } catch (error) {
    handleAuthError(error);
  } finally {
    setAuthLoading(false);
  }
}

/* ═══════ GLOBAL LISTENERS ═══════ */

/* Close the account dropdown when clicking outside */
document.addEventListener('click', event => {
  const dropdown = document.getElementById('account-dropdown');
  const trigger  = document.getElementById('account-trigger');
  if (!dropdown || dropdown.classList.contains('hidden')) return;
  if (dropdown.contains(event.target) || trigger?.contains(event.target)) return;
  dropdown.classList.add('hidden');
});

/* Boot sequence */
window.addEventListener('DOMContentLoaded', () => {
  setTimeout(() => {
    document.body.dataset.wsSplashReady = '1';
  }, 3200);
  initFirebase();
  syncAuthUiAvailability();
  WSSyncCloud?.applyAuthConfigToForm();
  WSSyncCloud?.renderAccountPanels();
  wsInitAuth();
});
