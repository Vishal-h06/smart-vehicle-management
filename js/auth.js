/* ==========================================================================
   FleetPulse Authentication & Session Manager
   Powered by Firebase Authentication, Cloud Firestore & Server Session Sync
   ========================================================================== */

(function (global) {
  'use strict';

  const SESSION_KEY = 'fleetpulse_session_v1';

  // Existing connected Firebase project configuration (used if server config endpoint is unavailable)
  const CONNECTED_FIREBASE_CONFIG = {
    apiKey: 'AIzaSyA6yEsAsV6XfZuDYYtKd92Q5eaRK23MK2Y',
    authDomain: 'vehical-fab8d.firebaseapp.com',
    projectId: 'vehical-fab8d',
    appId: '1:786862729537:web:ba9f78a960b2e82b57d9c0'
  };

  let authMode = 'unknown'; // 'server' | 'firebase'
  let memorySession = null;
  let firebaseConfigState = {
    firebaseConfigured: true,
    firebaseConfig: { ...CONNECTED_FIREBASE_CONFIG }
  };
  let firebaseReadyPromise = null;

  function isValidEmail(email) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(email || '').trim());
  }

  function readStorageSession() {
    try {
      const localRaw = localStorage.getItem(SESSION_KEY);
      if (localRaw) return JSON.parse(localRaw);
      const sessRaw = sessionStorage.getItem(SESSION_KEY);
      if (sessRaw) return JSON.parse(sessRaw);
      return null;
    } catch {
      return null;
    }
  }

  function writeStorageSession(user, remember = true) {
    const session = {
      userId: user.id || user.uid,
      name: user.name,
      role: user.role || 'Fleet Operations Lead',
      email: user.email,
      authProvider: user.authProvider || 'firebase',
      remember: Boolean(remember),
      loginAt: new Date().toISOString()
    };
    try {
      localStorage.removeItem(SESSION_KEY);
      sessionStorage.removeItem(SESSION_KEY);
      const target = remember ? localStorage : sessionStorage;
      target.setItem(SESSION_KEY, JSON.stringify(session));
    } catch {
      // Ignore storage errors
    }
    return session;
  }

  function clearStorageSession() {
    try {
      localStorage.removeItem(SESSION_KEY);
      sessionStorage.removeItem(SESSION_KEY);
    } catch {
      // Ignore storage errors
    }
  }

  function setMemorySession(user, remember = true) {
    if (!user) {
      memorySession = null;
      clearStorageSession();
      return null;
    }
    memorySession = writeStorageSession(user, remember);
    return memorySession;
  }

  function canUseFetchApi() {
    return (
      typeof global.fetch === 'function' &&
      global.location &&
      (global.location.protocol === 'http:' || global.location.protocol === 'https:')
    );
  }

  async function apiRequest(url, options = {}) {
    const res = await global.fetch(url, {
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        ...(options.headers || {})
      },
      ...options
    });

    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      throw new Error('NON_JSON_RESPONSE');
    }
    const data = await res.json();
    return { status: res.status, ok: res.ok, data };
  }

  /* ========================================================================
     Firebase SDK Loader & Cloud Firestore Helpers
     ======================================================================== */
  function loadExternalScript(src, markerAttr) {
    return new Promise((resolve, reject) => {
      const existing = document.querySelector(`script[${markerAttr}="1"]`);
      if (existing) {
        if (existing.getAttribute('data-loaded') === '1') {
          resolve();
        } else {
          existing.addEventListener('load', resolve, { once: true });
          existing.addEventListener('error', () => reject(new Error(`Failed to load ${src}`)), { once: true });
        }
        return;
      }
      const script = document.createElement('script');
      script.src = src;
      script.async = true;
      script.setAttribute(markerAttr, '1');
      script.onload = () => {
        script.setAttribute('data-loaded', '1');
        resolve();
      };
      script.onerror = () => reject(new Error(`Failed to load ${src}`));
      document.head.appendChild(script);
    });
  }

  async function ensureFirebaseReady() {
    const cfg = firebaseConfigState?.firebaseConfig || CONNECTED_FIREBASE_CONFIG;
    if (!cfg || !cfg.apiKey || !cfg.authDomain || !cfg.projectId) {
      throw new Error('Firebase configuration is missing.');
    }

    if (!firebaseReadyPromise) {
      firebaseReadyPromise = (async () => {
        await loadExternalScript(
          'https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js',
          'data-firebase-app'
        );
        await loadExternalScript(
          'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth-compat.js',
          'data-firebase-auth'
        );
        await loadExternalScript(
          'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore-compat.js',
          'data-firebase-firestore'
        );

        if (!global.firebase) {
          throw new Error('Firebase SDK failed to initialize.');
        }
        if (!global.firebase.apps.length) {
          global.firebase.initializeApp(cfg);
        }
        return true;
      })().catch((err) => {
        firebaseReadyPromise = null;
        throw err;
      });
    }

    return firebaseReadyPromise;
  }

  function waitForFirebaseAuthUser(timeoutMs = 1800) {
    if (!global.firebase?.auth) return Promise.resolve(null);
    const auth = global.firebase.auth();
    if (auth.currentUser) return Promise.resolve(auth.currentUser);

    return new Promise((resolve) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          unsub();
          resolve(auth.currentUser || null);
        }
      }, timeoutMs);

      const unsub = auth.onAuthStateChanged((user) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          unsub();
          resolve(user || null);
        }
      });
    });
  }

  async function setFirebasePersistence(remember = true) {
    if (!global.firebase?.auth?.Auth?.Persistence) return;
    const mode = remember
      ? global.firebase.auth.Auth.Persistence.LOCAL
      : global.firebase.auth.Auth.Persistence.SESSION;
    try {
      await global.firebase.auth().setPersistence(mode);
    } catch (err) {
      console.warn('Could not set Firebase persistence:', err);
    }
  }

  async function readUserFromFirestore(uid) {
    if (!uid || !global.firebase?.firestore) return null;
    try {
      const snap = await global.firebase.firestore().collection('users').doc(uid).get();
      return snap.exists ? snap.data() : null;
    } catch (err) {
      console.warn('Firestore profile read skipped:', err?.message || err);
      return null;
    }
  }

  async function saveUserToFirestore(fbUser, { name = '', role = '', provider = 'password' } = {}) {
    if (!fbUser?.uid || !global.firebase?.firestore) return null;

    const cleanEmail = String(fbUser.email || '').trim().toLowerCase();
    const fallbackName = cleanEmail ? cleanEmail.split('@')[0] : 'Fleet Operator';
    const resolvedName = String(name || fbUser.displayName || fallbackName).trim();
    const resolvedRole = String(role || 'Fleet Operations Lead').trim();

    try {
      const db = global.firebase.firestore();
      const docRef = db.collection('users').doc(fbUser.uid);
      const existing = await docRef.get().catch(() => null);
      const existingData = existing && existing.exists ? existing.data() : null;

      const nowIso = new Date().toISOString();
      const payload = {
        uid: fbUser.uid,
        name: existingData?.name || resolvedName,
        role: existingData?.role || resolvedRole,
        email: cleanEmail,
        authProvider: provider,
        updatedAt: global.firebase.firestore.FieldValue.serverTimestamp(),
        lastLoginAt: nowIso
      };

      if (!existingData) {
        payload.createdAt = global.firebase.firestore.FieldValue.serverTimestamp();
        payload.createdAtIso = nowIso;
      }

      await docRef.set(payload, { merge: true });
      return {
        name: payload.name,
        role: payload.role,
        email: payload.email,
        createdAt: existingData?.createdAtIso || nowIso
      };
    } catch (err) {
      console.warn('Firestore profile save skipped:', err?.message || err);
      return null;
    }
  }

  function mapFirebaseAuthError(err, context = 'login') {
    const code = String(err?.code || '');
    switch (code) {
      case 'auth/invalid-email':
        return { field: 'email', error: 'Please enter a valid email address.' };
      case 'auth/missing-email':
        return { field: 'email', error: 'Please enter your email address.' };
      case 'auth/user-not-found':
        return { field: 'email', error: 'No account found with this email address.' };
      case 'auth/wrong-password':
        return { field: 'password', error: 'Incorrect password. Please try again.' };
      case 'auth/invalid-credential':
      case 'auth/invalid-login-credentials':
        return {
          field: 'password',
          error: 'Invalid email or password. Check your credentials or use Google Sign-In.'
        };
      case 'auth/email-already-in-use':
        return {
          field: 'email',
          error: 'An account with this email already exists. Please sign in instead.'
        };
      case 'auth/weak-password':
        return {
          field: 'password',
          error: 'Password is too weak. Use at least 6 characters.'
        };
      case 'auth/too-many-requests':
        return {
          field: 'email',
          error: 'Too many attempts. Please wait a moment and try again.'
        };
      case 'auth/user-disabled':
        return {
          field: 'email',
          error: 'This account has been disabled. Contact your administrator.'
        };
      case 'auth/operation-not-allowed':
        return {
          field: 'email',
          error:
            context === 'google'
              ? 'Google Sign-In is not enabled in Firebase Authentication Console.'
              : 'Email/Password Sign-In is not enabled in Firebase Authentication Console.'
        };
      case 'auth/unauthorized-domain':
        return {
          field: 'email',
          error: `Domain "${global.location?.hostname || 'current host'}" is not in Firebase Authorized Domains.`
        };
      case 'auth/network-request-failed':
        return {
          field: 'email',
          error: 'Network error while connecting to Firebase. Check your internet connection.'
        };
      default:
        return {
          field: 'email',
          error: err?.message || 'Authentication failed. Please try again.'
        };
    }
  }

  async function syncFirebaseUserWithApp(fbUser, { remember = true, name = '', role = '', provider = 'firebase' } = {}) {
    if (!fbUser) {
      return { ok: false, field: 'email', error: 'No authenticated Firebase user.' };
    }

    const fsProfile = await saveUserToFirestore(fbUser, { name, role, provider });
    const resolvedName = String(
      fsProfile?.name || name || fbUser.displayName || (fbUser.email ? fbUser.email.split('@')[0] : 'Fleet Operator')
    ).trim();
    const resolvedRole = String(fsProfile?.role || role || 'Fleet Operations Lead').trim();

    if (authMode === 'server' || canUseFetchApi()) {
      try {
        const idToken = await fbUser.getIdToken();
        const res = await apiRequest('/api/auth/firebase-session', {
          method: 'POST',
          body: JSON.stringify({
            idToken,
            remember,
            name: resolvedName,
            role: resolvedRole
          })
        });
        if (res.ok && res.data?.ok && res.data.user) {
          authMode = 'server';
          const session = setMemorySession(res.data.user, res.data.remember !== false);
          return { ok: true, session, created: Boolean(res.data.created) };
        }
        if (res.status === 401 || res.status === 400) {
          return { ok: false, field: 'email', error: res.data?.error || 'Session verification failed.' };
        }
      } catch {
        // Static hosting or offline server: keep verified Firebase client session
        authMode = 'firebase';
      }
    }

    const session = setMemorySession(
      {
        id: fbUser.uid,
        name: resolvedName,
        role: resolvedRole,
        email: String(fbUser.email || '').trim().toLowerCase(),
        authProvider: provider
      },
      remember
    );
    return { ok: true, session, created: false };
  }

  const Auth = {
    getMode() {
      return authMode;
    },

    getFirebaseConfig() {
      return firebaseConfigState;
    },

    async init() {
      let serverAuthenticated = false;

      if (canUseFetchApi()) {
        try {
          const [sessRes, cfgRes] = await Promise.all([
            apiRequest('/api/auth/session', { method: 'GET' }),
            apiRequest('/api/auth/config', { method: 'GET' }).catch(() => null)
          ]);
          authMode = 'server';

          if (cfgRes?.data?.firebaseConfig?.apiKey) {
            firebaseConfigState = {
              firebaseConfigured: Boolean(cfgRes.data.firebaseConfigured),
              firebaseConfig: cfgRes.data.firebaseConfig
            };
          }

          if (sessRes?.data?.authenticated && sessRes.data.user) {
            setMemorySession(sessRes.data.user, sessRes.data.remember !== false);
            serverAuthenticated = true;
          }
        } catch {
          authMode = 'firebase';
        }
      } else {
        authMode = 'firebase';
      }

      try {
        await ensureFirebaseReady();

        // Complete any pending Google redirect sign-in
        const redirectRes = await global.firebase.auth().getRedirectResult().catch(() => null);
        if (redirectRes && redirectRes.user) {
          const syncRes = await syncFirebaseUserWithApp(redirectRes.user, {
            remember: true,
            provider: 'firebase-google'
          });
          if (syncRes.ok) {
            return { session: syncRes.session, redirectSignedIn: true };
          }
        }

        // Maintain Firebase session if active (e.g. after server restart or static deploy)
        const fbUser = await waitForFirebaseAuthUser();
        if (fbUser && !serverAuthenticated) {
          const stored = readStorageSession();
          const remember = stored ? stored.remember !== false : true;
          const syncRes = await syncFirebaseUserWithApp(fbUser, {
            remember,
            provider: fbUser.providerData?.[0]?.providerId === 'google.com' ? 'firebase-google' : 'firebase-password'
          });
          if (syncRes.ok) {
            return { session: syncRes.session, redirectSignedIn: false };
          }
        } else if (fbUser && serverAuthenticated) {
          // Refresh profile fields from Firestore if available
          const fsDoc = await readUserFromFirestore(fbUser.uid);
          if (fsDoc && memorySession) {
            memorySession = setMemorySession(
              {
                id: memorySession.userId,
                name: fsDoc.name || memorySession.name,
                role: fsDoc.role || memorySession.role,
                email: memorySession.email,
                authProvider: memorySession.authProvider
              },
              memorySession.remember
            );
          }
        } else if (!fbUser && !serverAuthenticated) {
          setMemorySession(null);
        }
      } catch (err) {
        console.warn('Firebase init warning:', err?.message || err);
        if (!serverAuthenticated) {
          setMemorySession(null);
        }
      }

      return { session: this.getSession(), redirectSignedIn: false };
    },

    getSession() {
      if (memorySession && memorySession.userId) return memorySession;
      const fbUser = global.firebase?.auth?.().currentUser;
      if (fbUser) {
        const stored = readStorageSession();
        if (stored && stored.userId) {
          memorySession = stored;
          return stored;
        }
      }
      return null;
    },

    isAuthenticated() {
      return Boolean(this.getSession());
    },

    evaluatePasswordStrength(password) {
      const val = String(password || '');
      if (!val) return { score: 0, label: 'Enter a password', level: 'none' };

      let score = 0;
      if (val.length >= 6) score += 1;
      if (val.length >= 10) score += 1;
      if (/[A-Z]/.test(val) && /[a-z]/.test(val)) score += 1;
      if (/[0-9]/.test(val) && /[^A-Za-z0-9]/.test(val)) score += 1;

      if (val.length < 6) {
        return { score: 1, label: 'Too short (min 6 chars)', level: 'weak' };
      }
      if (score <= 1) return { score: 1, label: 'Weak', level: 'weak' };
      if (score === 2) return { score: 2, label: 'Fair', level: 'fair' };
      if (score === 3) return { score: 3, label: 'Good', level: 'good' };
      return { score: 4, label: 'Strong', level: 'strong' };
    },

    async login({ email, password, remember = true }) {
      const cleanEmail = String(email || '').trim().toLowerCase();
      const rawPassword = String(password || '');

      if (!cleanEmail) {
        return { ok: false, field: 'email', error: 'Please enter your email address.' };
      }
      if (!isValidEmail(cleanEmail)) {
        return { ok: false, field: 'email', error: 'Please enter a valid email address.' };
      }
      if (!rawPassword) {
        return { ok: false, field: 'password', error: 'Please enter your password.' };
      }

      try {
        await ensureFirebaseReady();
        await setFirebasePersistence(remember);
        const cred = await global.firebase.auth().signInWithEmailAndPassword(cleanEmail, rawPassword);
        return await syncFirebaseUserWithApp(cred.user, {
          remember,
          provider: 'firebase-password'
        });
      } catch (err) {
        const mapped = mapFirebaseAuthError(err, 'login');
        return { ok: false, field: mapped.field, error: mapped.error };
      }
    },

    async signup({ name, role, email, password, confirmPassword }) {
      const cleanName = String(name || '').trim();
      const cleanRole = String(role || '').trim() || 'Fleet Operations Lead';
      const cleanEmail = String(email || '').trim().toLowerCase();
      const rawPassword = String(password || '');
      const rawConfirm = String(confirmPassword || '');

      if (!cleanName) {
        return { ok: false, field: 'name', error: 'Please enter your full name.' };
      }
      if (cleanName.length < 2) {
        return { ok: false, field: 'name', error: 'Full name must be at least 2 characters.' };
      }
      if (!cleanEmail) {
        return { ok: false, field: 'email', error: 'Please enter your email address.' };
      }
      if (!isValidEmail(cleanEmail)) {
        return { ok: false, field: 'email', error: 'Please enter a valid email address.' };
      }
      if (!rawPassword) {
        return { ok: false, field: 'password', error: 'Please enter a password.' };
      }
      if (rawPassword.length < 6) {
        return { ok: false, field: 'password', error: 'Password must be at least 6 characters long.' };
      }
      if (!rawConfirm) {
        return { ok: false, field: 'confirmPassword', error: 'Please confirm your password.' };
      }
      if (rawPassword !== rawConfirm) {
        return { ok: false, field: 'confirmPassword', error: 'Passwords do not match.' };
      }

      try {
        await ensureFirebaseReady();
        await setFirebasePersistence(true);
        const cred = await global.firebase.auth().createUserWithEmailAndPassword(cleanEmail, rawPassword);
        await cred.user.updateProfile({ displayName: cleanName }).catch(() => {});
        return await syncFirebaseUserWithApp(cred.user, {
          remember: true,
          name: cleanName,
          role: cleanRole,
          provider: 'firebase-password'
        });
      } catch (err) {
        const mapped = mapFirebaseAuthError(err, 'signup');
        return { ok: false, field: mapped.field, error: mapped.error };
      }
    },

    async loginWithGoogle({ remember = true } = {}) {
      try {
        await ensureFirebaseReady();
        await setFirebasePersistence(remember);
        const provider = new global.firebase.auth.GoogleAuthProvider();
        provider.setCustomParameters({ prompt: 'select_account' });

        const cred = await global.firebase.auth().signInWithPopup(provider);
        return await syncFirebaseUserWithApp(cred.user, {
          remember,
          provider: 'firebase-google'
        });
      } catch (err) {
        if (err && err.code === 'auth/popup-blocked' && global.firebase?.auth) {
          const provider = new global.firebase.auth.GoogleAuthProvider();
          provider.setCustomParameters({ prompt: 'select_account' });
          await global.firebase.auth().signInWithRedirect(provider);
          return { ok: false, redirected: true };
        }
        if (err && err.code === 'auth/popup-closed-by-user') {
          return { ok: false, cancelled: true };
        }
        const mapped = mapFirebaseAuthError(err, 'google');
        return { ok: false, field: mapped.field, error: mapped.error };
      }
    },

    async resetPassword({ email }) {
      const cleanEmail = String(email || '').trim().toLowerCase();
      if (!cleanEmail) {
        return { ok: false, field: 'email', error: 'Please enter your registered email address.' };
      }
      if (!isValidEmail(cleanEmail)) {
        return { ok: false, field: 'email', error: 'Please enter a valid email address.' };
      }

      try {
        await ensureFirebaseReady();
        await global.firebase.auth().sendPasswordResetEmail(cleanEmail);
        return { ok: true };
      } catch (err) {
        const mapped = mapFirebaseAuthError(err, 'reset');
        return { ok: false, field: mapped.field, error: mapped.error };
      }
    },

    async updateCurrentUserProfile({ name, role, email }) {
      const session = this.getSession();
      if (!session) return { ok: false, error: 'No active session.' };

      const cleanName = String(name || '').trim();
      const cleanRole = String(role || '').trim();
      const cleanEmail = String(email || '').trim().toLowerCase();

      if (!cleanName || !cleanRole || !isValidEmail(cleanEmail)) {
        return { ok: false, error: 'Please provide valid name, role, and email.' };
      }

      try {
        const fbUser = global.firebase?.auth?.().currentUser;
        if (fbUser) {
          if (fbUser.displayName !== cleanName) {
            await fbUser.updateProfile({ displayName: cleanName }).catch(() => {});
          }
          if (global.firebase?.firestore) {
            await global.firebase
              .firestore()
              .collection('users')
              .doc(fbUser.uid)
              .set(
                {
                  name: cleanName,
                  role: cleanRole,
                  updatedAt: global.firebase.firestore.FieldValue.serverTimestamp()
                },
                { merge: true }
              )
              .catch(() => {});
          }
        }
      } catch {
        // Ignore optional profile sync failure
      }

      if (authMode === 'server') {
        try {
          const res = await apiRequest('/api/auth/profile', {
            method: 'PATCH',
            body: JSON.stringify({ name: cleanName, role: cleanRole, email: cleanEmail })
          });
          if (!res.ok || !res.data.ok) {
            return { ok: false, error: res.data.error || 'Failed to update profile.' };
          }
          setMemorySession(res.data.user, session.remember);
          return { ok: true, user: res.data.user };
        } catch {
          return { ok: false, error: 'Server connection error. Please try again.' };
        }
      }

      setMemorySession(
        {
          id: session.userId,
          name: cleanName,
          role: cleanRole,
          email: cleanEmail,
          authProvider: session.authProvider
        },
        session.remember
      );
      return { ok: true };
    },

    async logout() {
      try {
        if (global.firebase?.apps?.length && global.firebase?.auth) {
          await global.firebase.auth().signOut();
        }
      } catch {
        // Ignore Firebase signOut error
      }
      if (authMode === 'server' || canUseFetchApi()) {
        try {
          await apiRequest('/api/auth/logout', { method: 'POST', body: '{}' });
        } catch {
          // Clear client state even if request fails
        }
      }
      setMemorySession(null);
    }
  };

  global.FleetAuth = Auth;
})(window);
