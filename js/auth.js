/* ==========================================================================
   FleetPulse Authentication & Session Manager
   Powered by Firebase Authentication, Cloud Firestore & Server Session Sync
   ========================================================================== */

(function (global) {
  'use strict';

  const SESSION_KEY = 'fleetpulse_session_v1';
  const REDIRECT_REMEMBER_KEY = 'fleetpulse_google_redirect_remember';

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
  let authListenerRegistered = false;
  let activeAuthFlowInFlight = false;
  const authChangeSubscribers = new Set();

  function isValidEmail(email) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(email || '').trim());
  }

  function withTimeout(promise, ms, label = 'operation') {
    let timer;
    return Promise.race([
      promise,
      new Promise((resolve) => {
        timer = setTimeout(() => {
          console.warn(`[Auth] ${label} timed out after ${ms}ms; continuing.`);
          resolve(null);
        }, ms);
      })
    ]).finally(() => clearTimeout(timer));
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

  function notifyAuthChange(session) {
    authChangeSubscribers.forEach((cb) => {
      try {
        cb(session);
      } catch (err) {
        console.error('[Auth] Subscriber error:', err);
      }
    });
  }

  function canUseFetchApi() {
    return (
      typeof global.fetch === 'function' &&
      global.location &&
      (global.location.protocol === 'http:' || global.location.protocol === 'https:')
    );
  }

  async function apiRequest(url, options = {}, timeoutMs = 5000) {
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
    try {
      const res = await global.fetch(url, {
        credentials: 'same-origin',
        signal: controller ? controller.signal : undefined,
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
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  /* ========================================================================
     Firebase SDK Loader & Single-Instance Initialization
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

  function registerAuthStateListener() {
    if (authListenerRegistered || !global.firebase?.auth) return;
    authListenerRegistered = true;

    global.firebase.auth().onAuthStateChanged(async (fbUser) => {
      console.log('[Auth] onAuthStateChanged triggered:', {
        signedIn: Boolean(fbUser),
        uid: fbUser?.uid || null,
        email: fbUser?.email || null,
        activeAuthFlowInFlight
      });

      if (!fbUser) {
        if (!activeAuthFlowInFlight && memorySession) {
          setMemorySession(null);
          notifyAuthChange(null);
        }
        return;
      }

      // If user signed in via popup/redirect/persistence outside an active sync call, restore & notify
      if (!activeAuthFlowInFlight && !memorySession) {
        const stored = readStorageSession();
        const remember = stored ? stored.remember !== false : true;
        const provider =
          fbUser.providerData?.[0]?.providerId === 'google.com' ? 'firebase-google' : 'firebase-password';
        const syncRes = await syncFirebaseUserWithApp(fbUser, { remember, provider });
        if (syncRes.ok) {
          notifyAuthChange(syncRes.session);
        }
      }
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
          console.log('[Auth] Firebase initialized:', cfg.projectId);
        }
        registerAuthStateListener();
        return true;
      })().catch((err) => {
        firebaseReadyPromise = null;
        throw err;
      });
    }

    return firebaseReadyPromise;
  }

  function waitForFirebaseAuthUser(timeoutMs = 2000) {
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
      console.warn('[Auth] Could not set Firebase persistence:', err?.code || err?.message || err);
    }
  }

  /* ========================================================================
     Cloud Firestore Profile Helpers (Non-blocking with timeout protection)
     ======================================================================== */
  async function readUserFromFirestore(uid) {
    if (!uid || !global.firebase?.firestore) return null;
    try {
      const snap = await withTimeout(
        global.firebase.firestore().collection('users').doc(uid).get(),
        1500,
        'Firestore profile read'
      );
      return snap && snap.exists ? snap.data() : null;
    } catch (err) {
      console.warn('[Auth] Firestore profile read skipped:', err?.code || err?.message || err);
      return null;
    }
  }

  async function saveUserToFirestore(fbUser, { name = '', role = '', provider = 'password' } = {}) {
    if (!fbUser?.uid || !global.firebase?.firestore) return null;

    const cleanEmail = String(fbUser.email || '').trim().toLowerCase();
    const fallbackName = cleanEmail ? cleanEmail.split('@')[0] : 'Fleet Operator';
    const resolvedName = String(name || fbUser.displayName || fallbackName).trim();
    const resolvedRole = String(role || 'Fleet Operations Lead').trim();
    const nowIso = new Date().toISOString();

    const writeTask = (async () => {
      const db = global.firebase.firestore();
      const docRef = db.collection('users').doc(fbUser.uid);
      const existing = await docRef.get().catch(() => null);
      const existingData = existing && existing.exists ? existing.data() : null;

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
    })().catch((err) => {
      console.warn('[Auth] Firestore profile write skipped:', err?.code || err?.message || err);
      return null;
    });

    // Wait briefly for Firestore; never block login or dashboard navigation if Firestore is offline/slow
    return withTimeout(writeTask, 1500, 'Firestore profile save');
  }

  function mapFirebaseAuthError(err, context = 'login') {
    const code = String(err?.code || '');
    const rawMsg = String(err?.message || 'Authentication failed.');
    console.error(`[Auth] Firebase error (${context}):`, code || 'unknown', rawMsg, err);

    let friendly = rawMsg;
    let field = 'email';

    switch (code) {
      case 'auth/invalid-email':
        friendly = 'Please enter a valid email address.';
        break;
      case 'auth/missing-email':
        friendly = 'Please enter your email address.';
        break;
      case 'auth/user-not-found':
        friendly = 'No account found with this email address.';
        break;
      case 'auth/wrong-password':
        field = 'password';
        friendly = 'Incorrect password. Please try again.';
        break;
      case 'auth/invalid-credential':
      case 'auth/invalid-login-credentials':
        field = 'password';
        friendly = 'Invalid email or password. Check your credentials or use Google Sign-In.';
        break;
      case 'auth/email-already-in-use':
        friendly = 'An account with this email already exists. Please sign in instead.';
        break;
      case 'auth/weak-password':
        field = 'password';
        friendly = 'Password is too weak. Use at least 6 characters.';
        break;
      case 'auth/too-many-requests':
        friendly = 'Too many attempts. Please wait a moment and try again.';
        break;
      case 'auth/user-disabled':
        friendly = 'This account has been disabled. Contact your administrator.';
        break;
      case 'auth/operation-not-allowed':
        friendly =
          context === 'google'
            ? 'Google Sign-In is not enabled in Firebase Authentication Console.'
            : 'Email/Password Sign-In is not enabled in Firebase Authentication Console.';
        break;
      case 'auth/unauthorized-domain':
        friendly = `Domain "${global.location?.hostname || 'current host'}" is not listed in Firebase Authorized Domains.`;
        break;
      case 'auth/popup-closed-by-user':
        friendly = 'Google sign-in popup was closed before finishing.';
        break;
      case 'auth/popup-blocked':
        friendly = 'Popup was blocked by your browser.';
        break;
      case 'auth/cancelled-popup-request':
        friendly = 'Previous Google sign-in popup was superseded or cancelled.';
        break;
      case 'auth/network-request-failed':
        friendly = 'Network error while connecting to Firebase. Check your internet connection.';
        break;
      default:
        break;
    }

    const detailedError = code && !friendly.includes(code) ? `${friendly} [${code}]` : friendly;
    return { field, code, rawMessage: rawMsg, error: detailedError };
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
    let created = false;
    let userPayload = {
      id: fbUser.uid,
      name: resolvedName,
      role: resolvedRole,
      email: String(fbUser.email || '').trim().toLowerCase(),
      authProvider: provider
    };

    if (authMode === 'server' || canUseFetchApi()) {
      try {
        const idToken = await fbUser.getIdToken();
        const res = await apiRequest(
          '/api/auth/firebase-session',
          {
            method: 'POST',
            body: JSON.stringify({
              idToken,
              remember,
              name: resolvedName,
              role: resolvedRole
            })
          },
          4500
        );
        if (res.ok && res.data?.ok && res.data.user) {
          authMode = 'server';
          userPayload = res.data.user;
          created = Boolean(res.data.created);
        } else if (res.status === 401 || res.status === 400) {
          console.warn('[Auth] Server token verification returned:', res.status, res.data?.error);
          return { ok: false, field: 'email', error: res.data?.error || 'Session verification failed.' };
        }
      } catch (err) {
        console.warn('[Auth] Server session sync fallback to verified Firebase client session:', err?.message || err);
        authMode = 'firebase';
      }
    }

    const session = setMemorySession(userPayload, remember);
    return { ok: true, session, created };
  }

  const Auth = {
    getMode() {
      return authMode;
    },

    getFirebaseConfig() {
      return firebaseConfigState;
    },

    onAuthChange(cb) {
      if (typeof cb === 'function') {
        authChangeSubscribers.add(cb);
      }
      return () => authChangeSubscribers.delete(cb);
    },

    async init() {
      let serverAuthenticated = false;

      if (canUseFetchApi()) {
        try {
          const [sessRes, cfgRes] = await Promise.all([
            apiRequest('/api/auth/session', { method: 'GET' }, 4000),
            apiRequest('/api/auth/config', { method: 'GET' }, 4000).catch(() => null)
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

        // Handle return from signInWithRedirect if popup fallback was used
        const redirectRes = await global.firebase
          .auth()
          .getRedirectResult()
          .catch((err) => {
            if (err && err.code) {
              console.error('[Auth] getRedirectResult error:', err.code, err.message);
            }
            return null;
          });

        if (redirectRes && redirectRes.user) {
          console.log('[Auth] Google authentication completed (redirect).');
          console.log('[Auth] Firebase user credential received:', {
            uid: redirectRes.user.uid,
            email: redirectRes.user.email
          });
          let remember = true;
          try {
            const flag = sessionStorage.getItem(REDIRECT_REMEMBER_KEY);
            if (flag !== null) {
              remember = flag !== '0';
              sessionStorage.removeItem(REDIRECT_REMEMBER_KEY);
            }
          } catch {}

          activeAuthFlowInFlight = true;
          try {
            const syncRes = await syncFirebaseUserWithApp(redirectRes.user, {
              remember,
              provider: 'firebase-google'
            });
            if (syncRes.ok) {
              return { session: syncRes.session, redirectSignedIn: true };
            }
          } finally {
            activeAuthFlowInFlight = false;
          }
        }

        // Maintain Firebase session across page reloads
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
        console.warn('[Auth] Firebase init warning:', err?.code || err?.message || err);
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

      activeAuthFlowInFlight = true;
      try {
        await ensureFirebaseReady();
        await setFirebasePersistence(remember);
        const cred = await global.firebase.auth().signInWithEmailAndPassword(cleanEmail, rawPassword);
        if (!cred || !cred.user) {
          throw new Error('Firebase login succeeded without returning a user credential.');
        }
        console.log('[Auth] Firebase user credential received (email):', {
          uid: cred.user.uid,
          email: cred.user.email
        });
        return await syncFirebaseUserWithApp(cred.user, {
          remember,
          provider: 'firebase-password'
        });
      } catch (err) {
        const mapped = mapFirebaseAuthError(err, 'login');
        return { ok: false, field: mapped.field, code: mapped.code, error: mapped.error };
      } finally {
        activeAuthFlowInFlight = false;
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

      activeAuthFlowInFlight = true;
      try {
        await ensureFirebaseReady();
        await setFirebasePersistence(true);
        const cred = await global.firebase.auth().createUserWithEmailAndPassword(cleanEmail, rawPassword);
        if (!cred || !cred.user) {
          throw new Error('Firebase signup succeeded without returning a user credential.');
        }
        await cred.user.updateProfile({ displayName: cleanName }).catch(() => {});
        console.log('[Auth] Firebase user credential received (signup):', {
          uid: cred.user.uid,
          email: cred.user.email
        });
        return await syncFirebaseUserWithApp(cred.user, {
          remember: true,
          name: cleanName,
          role: cleanRole,
          provider: 'firebase-password'
        });
      } catch (err) {
        const mapped = mapFirebaseAuthError(err, 'signup');
        return { ok: false, field: mapped.field, code: mapped.code, error: mapped.error };
      } finally {
        activeAuthFlowInFlight = false;
      }
    },

    async loginWithGoogle({ remember = true } = {}) {
      activeAuthFlowInFlight = true;
      try {
        await ensureFirebaseReady();
        await setFirebasePersistence(remember);

        const provider = new global.firebase.auth.GoogleAuthProvider();
        provider.setCustomParameters({ prompt: 'select_account' });

        console.log('[Auth] Firebase popup opened.');
        const result = await global.firebase.auth().signInWithPopup(provider);
        console.log('[Auth] Google authentication completed.');

        const fbUser = result?.user || global.firebase.auth().currentUser;
        if (!fbUser) {
          throw new Error('Google sign-in completed, but Firebase user credential was missing.');
        }

        console.log('[Auth] Firebase user credential received:', {
          uid: fbUser.uid,
          email: fbUser.email,
          displayName: fbUser.displayName
        });

        return await syncFirebaseUserWithApp(fbUser, {
          remember,
          provider: 'firebase-google'
        });
      } catch (err) {
        // Recover if Firebase signed the user in despite a popup-closed/communication hiccup
        const currentUser = global.firebase?.auth?.().currentUser;
        if (currentUser) {
          console.warn('[Auth] Popup reported error after user authenticated; completing session:', err?.code);
          console.log('[Auth] Firebase user credential received (recovery):', {
            uid: currentUser.uid,
            email: currentUser.email
          });
          return await syncFirebaseUserWithApp(currentUser, {
            remember,
            provider: 'firebase-google'
          });
        }

        const redirectFallbackCodes = new Set([
          'auth/popup-blocked',
          'auth/cancelled-popup-request',
          'auth/internal-error',
          'auth/operation-not-supported-in-this-environment'
        ]);

        if (err && redirectFallbackCodes.has(err.code) && global.firebase?.auth) {
          console.warn('[Auth] Popup unreliable (' + err.code + '); falling back to signInWithRedirect.');
          try {
            sessionStorage.setItem(REDIRECT_REMEMBER_KEY, remember ? '1' : '0');
          } catch {}
          const provider = new global.firebase.auth.GoogleAuthProvider();
          provider.setCustomParameters({ prompt: 'select_account' });
          await global.firebase.auth().signInWithRedirect(provider);
          return { ok: false, redirected: true };
        }

        const mapped = mapFirebaseAuthError(err, 'google');
        return {
          ok: false,
          field: mapped.field,
          code: mapped.code,
          cancelled: err?.code === 'auth/popup-closed-by-user',
          error: mapped.error
        };
      } finally {
        activeAuthFlowInFlight = false;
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
        return { ok: false, field: mapped.field, code: mapped.code, error: mapped.error };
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
            await withTimeout(
              global.firebase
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
                .catch(() => {}),
              1500,
              'Firestore profile update'
            );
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
      activeAuthFlowInFlight = true;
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
      activeAuthFlowInFlight = false;
    }
  };

  global.FleetAuth = Auth;
})(window);
