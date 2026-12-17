/* ==========================================================================
   FleetPulse Authentication & Session Manager
   (Server API primary with automatic localStorage fallback for static/file://)
   ========================================================================== */

(function (global) {
  'use strict';

  const USERS_KEY = 'fleetpulse_users_v1';
  const SESSION_KEY = 'fleetpulse_session_v1';
  const PASSWORD_SALT = 'fleetpulse_auth_salt_2026';

  const DEMO_EMAIL = 'rohan.deshmukh@fleetpulse.in';
  const DEMO_PASS = 'Fleet@2026';

  let authMode = 'unknown'; // 'server' | 'local'
  let memorySession = null;
  let googleConfig = { googleOAuthConfigured: false, googleClientId: null };
  let firebaseConfigState = { firebaseConfigured: false, firebaseConfig: null };

  /* ========================================================================
     Local Fallback Helpers (only used if server API is unavailable)
     ======================================================================== */
  function sha256Hex(ascii) {
    const rightRotate = (value, amount) => (value >>> amount) | (value << (32 - amount));
    const maxWord = Math.pow(2, 32);
    const words = [];
    const asciiBitLength = ascii.length * 8;

    const hash = sha256Hex.h || [];
    const k = sha256Hex.k || [];
    let primeCounter = k.length;

    const isComposite = {};
    for (let candidate = 2; primeCounter < 64; candidate++) {
      if (!isComposite[candidate]) {
        for (let i = 0; i < 313; i += candidate) {
          isComposite[i] = candidate;
        }
        hash[primeCounter] = (Math.pow(candidate, 0.5) * maxWord) | 0;
        k[primeCounter++] = (Math.pow(candidate, 1 / 3) * maxWord) | 0;
      }
    }
    sha256Hex.h = hash;
    sha256Hex.k = k;

    const h = hash.slice(0, 8);
    ascii += '\x80';
    while ((ascii.length % 64) - 56) ascii += '\x00';
    for (let i = 0; i < ascii.length; i++) {
      const j = ascii.charCodeAt(i);
      if (j >> 8) return '';
      words[i >> 2] |= j << (((3 - i) % 4) * 8);
    }
    words[words.length] = (asciiBitLength / maxWord) | 0;
    words[words.length] = asciiBitLength;

    for (let j = 0; j < words.length; ) {
      const w = words.slice(j, (j += 16));
      const oldHash = h.slice(0);
      for (let i = 0; i < 64; i++) {
        const w15 = w[i - 15];
        const w2 = w[i - 2];
        const a = h[0];
        const e = h[4];
        const temp1 =
          h[7] +
          (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25)) +
          ((e & h[5]) ^ (~e & h[6])) +
          k[i] +
          (w[i] =
            i < 16
              ? w[i]
              : (w[i - 16] +
                  (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3)) +
                  w[i - 7] +
                  (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))) |
                0);
        const temp2 =
          (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22)) +
          ((a & h[1]) ^ (a & h[2]) ^ (h[1] & h[2]));

        h.unshift((temp1 + temp2) | 0);
        h[4] = (h[4] + temp1) | 0;
        h.pop();
      }
      for (let i = 0; i < 8; i++) {
        h[i] = (h[i] + oldHash[i]) | 0;
      }
    }

    let result = '';
    for (let i = 0; i < 8; i++) {
      for (let j = 3; j >= 0; j--) {
        const b = (h[i] >> (j * 8)) & 255;
        result += (b < 16 ? '0' : '') + b.toString(16);
      }
    }
    return result;
  }

  function hashPasswordLocal(password) {
    const normalized = unescape(encodeURIComponent(`${PASSWORD_SALT}:${String(password)}`));
    return sha256Hex(normalized);
  }

  function uid() {
    return `usr-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  }

  function isValidEmail(email) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(email || '').trim());
  }

  function createDefaultUsers() {
    return [
      {
        id: 'usr-demo-1',
        name: 'Rohan Deshmukh',
        role: 'Fleet Operations Lead',
        email: DEMO_EMAIL,
        passwordHash: hashPasswordLocal(DEMO_PASS),
        isDemo: true,
        createdAt: new Date().toISOString()
      }
    ];
  }

  function loadLocalUsers() {
    try {
      const raw = localStorage.getItem(USERS_KEY);
      if (!raw) {
        const seeded = createDefaultUsers();
        saveLocalUsers(seeded);
        return seeded;
      }
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed) || parsed.length === 0) {
        const seeded = createDefaultUsers();
        saveLocalUsers(seeded);
        return seeded;
      }
      return parsed;
    } catch (e) {
      return createDefaultUsers();
    }
  }

  function saveLocalUsers(users) {
    try {
      localStorage.setItem(USERS_KEY, JSON.stringify(users));
    } catch (e) {
      console.error('Failed to persist user accounts', e);
    }
  }

  function readStorageSession() {
    try {
      const localRaw = localStorage.getItem(SESSION_KEY);
      if (localRaw) return JSON.parse(localRaw);
      const sessRaw = sessionStorage.getItem(SESSION_KEY);
      if (sessRaw) return JSON.parse(sessRaw);
      return null;
    } catch (e) {
      return null;
    }
  }

  function writeStorageSession(user, remember = true) {
    const session = {
      userId: user.id,
      name: user.name,
      role: user.role,
      email: user.email,
      isDemo: Boolean(user.isDemo),
      remember: Boolean(remember),
      loginAt: new Date().toISOString()
    };
    try {
      localStorage.removeItem(SESSION_KEY);
      sessionStorage.removeItem(SESSION_KEY);
      const target = remember ? localStorage : sessionStorage;
      target.setItem(SESSION_KEY, JSON.stringify(session));
    } catch (e) {
      // Ignore storage errors
    }
    return session;
  }

  function clearStorageSession() {
    try {
      localStorage.removeItem(SESSION_KEY);
      sessionStorage.removeItem(SESSION_KEY);
    } catch (e) {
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

  /* ========================================================================
     Server API Transport
     ======================================================================== */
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

  const Auth = {
    getMode() {
      return authMode;
    },

    getGoogleConfig() {
      return googleConfig;
    },

    getFirebaseConfig() {
      return firebaseConfigState;
    },

    getDemoCredentials() {
      return {
        email: DEMO_EMAIL,
        password: DEMO_PASS
      };
    },

    async init() {
      if (canUseFetchApi()) {
        try {
          const [sessRes, cfgRes] = await Promise.all([
            apiRequest('/api/auth/session', { method: 'GET' }),
            apiRequest('/api/auth/config', { method: 'GET' }).catch(() => null)
          ]);
          authMode = 'server';
          if (cfgRes && cfgRes.data) {
            googleConfig = {
              googleOAuthConfigured: Boolean(cfgRes.data.googleOAuthConfigured),
              googleClientId: cfgRes.data.googleClientId || null
            };
            firebaseConfigState = {
              firebaseConfigured: Boolean(cfgRes.data.firebaseConfigured),
              firebaseConfig: cfgRes.data.firebaseConfig || null
            };
          }
          if (sessRes.data && sessRes.data.authenticated && sessRes.data.user) {
            setMemorySession(sessRes.data.user, sessRes.data.remember !== false);
          } else {
            setMemorySession(null);
          }
          return this.getSession();
        } catch (err) {
          // Static server or offline; fall back to localStorage auth
          authMode = 'local';
        }
      } else {
        authMode = 'local';
      }

      memorySession = readStorageSession();
      return this.getSession();
    },

    getSession() {
      if (memorySession && memorySession.userId) return memorySession;
      if (authMode !== 'server') {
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
        return { ok: false, field: 'email', error: 'Please enter your work email address.' };
      }
      if (!isValidEmail(cleanEmail)) {
        return { ok: false, field: 'email', error: 'Please enter a valid email address.' };
      }
      if (!rawPassword) {
        return { ok: false, field: 'password', error: 'Please enter your password.' };
      }

      if (authMode === 'server') {
        try {
          const res = await apiRequest('/api/auth/login', {
            method: 'POST',
            body: JSON.stringify({ email: cleanEmail, password: rawPassword, remember })
          });
          if (!res.ok || !res.data.ok) {
            return {
              ok: false,
              field: res.data.field || 'email',
              error: res.data.error || 'Unable to sign in.'
            };
          }
          const session = setMemorySession(res.data.user, res.data.remember !== false);
          return { ok: true, session };
        } catch (err) {
          return { ok: false, field: 'email', error: 'Server connection error. Please try again.' };
        }
      }

      // Local fallback
      const users = loadLocalUsers();
      const user = users.find((u) => u.email.toLowerCase() === cleanEmail);
      if (!user) {
        return {
          ok: false,
          field: 'email',
          error: 'No FleetPulse account found for this email. Create an account to get started.'
        };
      }
      if (!user.passwordHash) {
        return {
          ok: false,
          field: 'password',
          error: 'This account uses Google Sign-In. Click "Continue with Google" or reset your password.'
        };
      }
      if (user.passwordHash !== hashPasswordLocal(rawPassword)) {
        return { ok: false, field: 'password', error: 'Incorrect password. Please try again.' };
      }
      const session = setMemorySession(user, remember);
      return { ok: true, session };
    },

    async loginWithGoogle({ credential = null, remember = true }) {
      if (authMode !== 'server') {
        return {
          ok: false,
          field: 'email',
          error: 'Real Google Sign-In requires running the FleetPulse Node server (npm start).'
        };
      }
      if (!credential) {
        return { ok: false, field: 'email', error: 'Missing Google ID token credential.' };
      }
      try {
        const res = await apiRequest('/api/auth/google', {
          method: 'POST',
          body: JSON.stringify({ credential, remember })
        });
        if (!res.ok || !res.data.ok) {
          return {
            ok: false,
            field: res.data.field || 'email',
            error: res.data.error || 'Google Sign-In failed.'
          };
        }
        const session = setMemorySession(res.data.user, res.data.remember !== false);
        return { ok: true, session, created: Boolean(res.data.created) };
      } catch (err) {
        return { ok: false, field: 'email', error: 'Server connection error during Google Sign-In.' };
      }
    },

    async saveGoogleClientId(clientId) {
      if (authMode !== 'server') {
        return { ok: false, error: 'Start the FleetPulse Node server (npm start) to configure Google OAuth.' };
      }
      try {
        const res = await apiRequest('/api/auth/google-config', {
          method: 'POST',
          body: JSON.stringify({ clientId: String(clientId || '').trim() })
        });
        if (!res.ok || !res.data.ok) {
          return { ok: false, error: res.data.error || 'Failed to save Google Client ID.' };
        }
        googleConfig = {
          googleOAuthConfigured: true,
          googleClientId: res.data.googleClientId
        };
        return { ok: true, googleConfig };
      } catch (err) {
        return { ok: false, error: 'Server connection error while saving Google Client ID.' };
      }
    },

    async loginWithFirebaseToken({ idToken = null, remember = true }) {
      if (authMode !== 'server') {
        return {
          ok: false,
          field: 'email',
          error: 'Firebase Google Sign-In requires running the FleetPulse Node server (npm start).'
        };
      }
      if (!idToken) {
        return { ok: false, field: 'email', error: 'Missing Firebase ID token.' };
      }
      try {
        const res = await apiRequest('/api/auth/firebase-google', {
          method: 'POST',
          body: JSON.stringify({ idToken, remember })
        });
        if (!res.ok || !res.data.ok) {
          return {
            ok: false,
            field: res.data.field || 'email',
            error: res.data.error || 'Firebase Google Sign-In failed.'
          };
        }
        const session = setMemorySession(res.data.user, res.data.remember !== false);
        return { ok: true, session, created: Boolean(res.data.created) };
      } catch (err) {
        return { ok: false, field: 'email', error: 'Server connection error during Firebase Sign-In.' };
      }
    },

    async saveFirebaseConfig({ apiKey, authDomain, projectId, appId = '' }) {
      if (authMode !== 'server') {
        return { ok: false, error: 'Start the FleetPulse Node server (npm start) to configure Firebase.' };
      }
      try {
        const res = await apiRequest('/api/auth/firebase-config', {
          method: 'POST',
          body: JSON.stringify({
            apiKey: String(apiKey || '').trim(),
            authDomain: String(authDomain || '').trim(),
            projectId: String(projectId || '').trim(),
            appId: String(appId || '').trim()
          })
        });
        if (!res.ok || !res.data.ok) {
          return { ok: false, error: res.data.error || 'Failed to save Firebase config.' };
        }
        firebaseConfigState = {
          firebaseConfigured: true,
          firebaseConfig: res.data.firebaseConfig
        };
        return { ok: true, firebaseConfigState };
      } catch (err) {
        return { ok: false, error: 'Server connection error while saving Firebase config.' };
      }
    },

    async signup({ name, role, email, password, confirmPassword }) {
      const cleanName = String(name || '').trim();
      const cleanRole = String(role || '').trim() || 'Fleet Manager';
      const cleanEmail = String(email || '').trim().toLowerCase();
      const rawPassword = String(password || '');
      const rawConfirm = String(confirmPassword || '');

      if (cleanName.length < 2) {
        return { ok: false, field: 'name', error: 'Full name must be at least 2 characters.' };
      }
      if (!isValidEmail(cleanEmail)) {
        return { ok: false, field: 'email', error: 'Please enter a valid work email address.' };
      }
      if (rawPassword.length < 6) {
        return { ok: false, field: 'password', error: 'Password must be at least 6 characters long.' };
      }
      if (rawPassword !== rawConfirm) {
        return { ok: false, field: 'confirmPassword', error: 'Passwords do not match.' };
      }

      if (authMode === 'server') {
        try {
          const res = await apiRequest('/api/auth/signup', {
            method: 'POST',
            body: JSON.stringify({
              name: cleanName,
              role: cleanRole,
              email: cleanEmail,
              password: rawPassword,
              confirmPassword: rawConfirm
            })
          });
          if (!res.ok || !res.data.ok) {
            return {
              ok: false,
              field: res.data.field || 'email',
              error: res.data.error || 'Unable to create account.'
            };
          }
          const session = setMemorySession(res.data.user, true);
          return { ok: true, session };
        } catch (err) {
          return { ok: false, field: 'email', error: 'Server connection error. Please try again.' };
        }
      }

      // Local fallback
      const users = loadLocalUsers();
      if (users.some((u) => u.email.toLowerCase() === cleanEmail)) {
        return {
          ok: false,
          field: 'email',
          error: 'An account with this email already exists. Try signing in instead.'
        };
      }
      const newUser = {
        id: uid(),
        name: cleanName,
        role: cleanRole,
        email: cleanEmail,
        passwordHash: hashPasswordLocal(rawPassword),
        isDemo: false,
        createdAt: new Date().toISOString()
      };
      users.push(newUser);
      saveLocalUsers(users);
      const session = setMemorySession(newUser, true);
      return { ok: true, session };
    },

    async resetPassword({ email, newPassword, confirmPassword }) {
      const cleanEmail = String(email || '').trim().toLowerCase();
      const rawPassword = String(newPassword || '');
      const rawConfirm = String(confirmPassword || '');

      if (!isValidEmail(cleanEmail)) {
        return { ok: false, field: 'email', error: 'Enter the registered email address.' };
      }
      if (rawPassword.length < 6) {
        return { ok: false, field: 'password', error: 'New password must be at least 6 characters.' };
      }
      if (rawPassword !== rawConfirm) {
        return { ok: false, field: 'confirmPassword', error: 'Passwords do not match.' };
      }

      if (authMode === 'server') {
        try {
          const res = await apiRequest('/api/auth/reset-password', {
            method: 'POST',
            body: JSON.stringify({
              email: cleanEmail,
              newPassword: rawPassword,
              confirmPassword: rawConfirm
            })
          });
          if (!res.ok || !res.data.ok) {
            return {
              ok: false,
              field: res.data.field || 'email',
              error: res.data.error || 'Unable to reset password.'
            };
          }
          return { ok: true };
        } catch (err) {
          return { ok: false, field: 'email', error: 'Server connection error. Please try again.' };
        }
      }

      // Local fallback
      const users = loadLocalUsers();
      const idx = users.findIndex((u) => u.email.toLowerCase() === cleanEmail);
      if (idx === -1) {
        return { ok: false, field: 'email', error: 'No account found with that email address.' };
      }
      users[idx].passwordHash = hashPasswordLocal(rawPassword);
      saveLocalUsers(users);
      return { ok: true };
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
        } catch (err) {
          return { ok: false, error: 'Server connection error. Please try again.' };
        }
      }

      // Local fallback
      const users = loadLocalUsers();
      const conflict = users.some((u) => u.id !== session.userId && u.email.toLowerCase() === cleanEmail);
      if (conflict) {
        return { ok: false, error: 'Another account already uses this email address.' };
      }
      const idx = users.findIndex((u) => u.id === session.userId);
      if (idx !== -1) {
        users[idx] = { ...users[idx], name: cleanName, role: cleanRole, email: cleanEmail };
        saveLocalUsers(users);
        setMemorySession(users[idx], session.remember);
      } else {
        setMemorySession(
          { id: session.userId, name: cleanName, role: cleanRole, email: cleanEmail, isDemo: session.isDemo },
          session.remember
        );
      }
      return { ok: true };
    },

    async logout() {
      if (authMode === 'server') {
        try {
          await apiRequest('/api/auth/logout', { method: 'POST', body: '{}' });
        } catch (err) {
          // Clear client state even if request fails
        }
      }
      setMemorySession(null);
    }
  };

  global.FleetAuth = Auth;
})(window);
