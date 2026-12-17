/* ==========================================================================
   FleetPulse Application Controller
   ========================================================================== */

(function () {
  'use strict';

  const Auth = window.FleetAuth;
  const Store = window.FleetStore;
  const UI = window.FleetUI;
  const Charts = window.FleetCharts;
  const Sound = window.FleetSound;

  let activeView = 'dashboard';
  let maintTab = 'all';

  const VIEW_META = {
    dashboard: { title: 'Dashboard', subtitle: 'Real-time fleet overview & telemetry' },
    livemap: { title: 'Live Fleet Map', subtitle: 'Indian highway corridors & real-time GPS route tracking' },
    vehicles: { title: 'Vehicle Management', subtitle: 'Manage fleet assets, mileage, and fuel levels' },
    drivers: { title: 'Driver Management', subtitle: 'Driver directory, assignments, and activity' },
    maintenance: { title: 'Maintenance Management', subtitle: 'Service schedules, history, and reminders' },
    reports: { title: 'Reports & Analytics', subtitle: 'Usage, fuel consumption, expenses, and performance' },
    settings: { title: 'Settings', subtitle: 'Appearance, Dark Mode, and fleet preferences' }
  };

  /* ========================================================================
     Initialization
     ======================================================================== */
  document.addEventListener('DOMContentLoaded', async () => {
    restoreSidebarState();
    applyThemeUI(Store.getTheme());
    applySoundUI(Sound ? Sound.isEnabled() : true);
    bindAuthScreen();
    bindNavigation();
    bindGlobalSearch();
    bindTopbarDropdowns();
    bindModalsAndForms();
    bindSettings();
    if (Auth?.init) {
      await Auth.init();
      await initFirebaseAndGoogleUI();
    }
    syncAuthState();

    // Re-draw charts on viewport resize
    let resizeTimer;
    window.addEventListener('resize', () => {
      if (!Auth?.isAuthenticated()) return;
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        renderActiveCharts();
      }, 140);
    });
  });

  /* ========================================================================
     Authentication Lifecycle & Auth Screen
     ======================================================================== */
  function syncAuthState() {
    const session = Auth?.getSession();
    if (session) {
      document.documentElement.setAttribute('data-auth', 'authenticated');
      Store.updateProfile({
        name: session.name,
        role: session.role,
        email: session.email
      });
      renderAll();
      if (activeView === 'livemap') {
        window.FleetLiveMap?.startSimulation();
      }
    } else {
      document.documentElement.setAttribute('data-auth', 'guest');
      window.FleetLiveMap?.stopSimulation();
      document.getElementById('notifDropdown')?.classList.remove('open');
      document.getElementById('profileDropdown')?.classList.remove('open');
      document.querySelectorAll('.modal-backdrop.open').forEach((m) => m.classList.remove('open'));
      switchAuthMode('login');
    }
  }

  function switchAuthMode(mode) {
    const tabsWrap = document.getElementById('authTabs');
    const loginForm = document.getElementById('loginForm');
    const signupForm = document.getElementById('signupForm');
    const resetForm = document.getElementById('resetForm');

    [loginForm, signupForm, resetForm].forEach((f) => f?.classList.remove('active'));
    clearAuthFeedback();

    if (mode === 'signup') {
      tabsWrap?.classList.remove('hidden');
      signupForm?.classList.add('active');
    } else if (mode === 'reset') {
      tabsWrap?.classList.add('hidden');
      resetForm?.classList.add('active');
    } else {
      tabsWrap?.classList.remove('hidden');
      loginForm?.classList.add('active');
    }

    document.querySelectorAll('.auth-tab[data-auth-mode]').forEach((tab) => {
      const isActive = tab.getAttribute('data-auth-mode') === mode;
      tab.classList.toggle('active', isActive);
      tab.setAttribute('aria-selected', isActive ? 'true' : 'false');
    });
  }

  function clearAuthFeedback() {
    ['loginErrorBox', 'signupErrorBox', 'resetErrorBox'].forEach((id) => {
      const box = document.getElementById(id);
      if (box) {
        box.textContent = '';
        box.classList.remove('open', 'error', 'success');
      }
    });
    document.querySelectorAll('.auth-card .input-error').forEach((el) => el.classList.remove('input-error'));
  }

  function showAuthAlert(boxId, message, type = 'error', fieldEl = null) {
    const box = document.getElementById(boxId);
    if (box) {
      box.textContent = message;
      box.classList.remove('error', 'success');
      box.classList.add('open', type);
    }
    if (fieldEl) {
      fieldEl.classList.add('input-error');
      fieldEl.focus();
    }
  }

  function updatePasswordStrengthUI(password) {
    const bar = document.getElementById('signupStrengthBar');
    const text = document.getElementById('signupStrengthText');
    if (!bar || !text || !Auth) return;

    const result = Auth.evaluatePasswordStrength(password);
    bar.className = 'pw-strength-bar';
    if (result.level !== 'none') {
      bar.classList.add(result.level);
    }
    text.textContent = result.label;
  }

  function setButtonBusy(btn, busy) {
    if (!btn) return;
    btn.disabled = busy;
    btn.style.opacity = busy ? '0.72' : '';
    btn.style.pointerEvents = busy ? 'none' : '';
  }

  function renderGoogleButtons(clientId) {
    if (!window.google?.accounts?.id || !clientId) return;

    window.google.accounts.id.initialize({
      client_id: clientId,
      callback: async (response) => {
        const remember = Boolean(document.getElementById('loginRemember')?.checked);
        const res = await Auth.loginWithGoogle({ credential: response.credential, remember });
        if (res.ok) {
          syncAuthState();
          Sound?.play('success');
          UI.toast(
            res.created ? 'Google Account Linked' : 'Signed In with Google',
            `Welcome, ${res.session.name}!`,
            'success',
            true
          );
        } else {
          Sound?.play('warning');
          showAuthAlert('loginErrorBox', res.error || 'Google Sign-In failed.', 'error');
        }
      }
    });

    const theme = Store.getTheme() === 'dark' ? 'filled_black' : 'outline';
    const loginContainer = document.getElementById('gsiLoginContainer');
    const signupContainer = document.getElementById('gsiSignupContainer');
    const loginBtn = document.getElementById('loginGoogleBtn');
    const signupBtn = document.getElementById('signupGoogleBtn');

    if (loginContainer) {
      loginContainer.innerHTML = '';
      window.google.accounts.id.renderButton(loginContainer, {
        theme,
        size: 'large',
        width: 380,
        text: 'continue_with'
      });
      loginContainer.classList.add('active');
      if (loginBtn) loginBtn.style.display = 'none';
    }

    if (signupContainer) {
      signupContainer.innerHTML = '';
      window.google.accounts.id.renderButton(signupContainer, {
        theme,
        size: 'large',
        width: 380,
        text: 'signup_with'
      });
      signupContainer.classList.add('active');
      if (signupBtn) signupBtn.style.display = 'none';
    }
  }

  let firebaseInitPromise = null;

  function loadExternalScript(src, markerAttr) {
    return new Promise((resolve, reject) => {
      const existing = document.querySelector(`script[${markerAttr}="1"]`);
      if (existing) {
        if (existing.getAttribute('data-loaded') === '1') {
          resolve();
        } else {
          existing.addEventListener('load', resolve, { once: true });
          existing.addEventListener('error', reject, { once: true });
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
    const fbState = Auth?.getFirebaseConfig ? Auth.getFirebaseConfig() : null;
    if (!fbState?.firebaseConfigured || !fbState?.firebaseConfig) return false;

    if (!firebaseInitPromise) {
      firebaseInitPromise = (async () => {
        await loadExternalScript(
          'https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js',
          'data-firebase-app'
        );
        await loadExternalScript(
          'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth-compat.js',
          'data-firebase-auth'
        );
        if (window.firebase && !window.firebase.apps.length) {
          window.firebase.initializeApp(fbState.firebaseConfig);
        }
        return true;
      })().catch((err) => {
        firebaseInitPromise = null;
        throw err;
      });
    }
    return firebaseInitPromise;
  }

  async function finishFirebaseGoogleUser(fbUser, remember) {
    const idToken = await fbUser.getIdToken();
    const res = await Auth.loginWithFirebaseToken({ idToken, remember });
    if (res.ok) {
      syncAuthState();
      Sound?.play('success');
      UI.toast(
        res.created ? 'Google Account Linked' : 'Signed In with Google',
        `Welcome, ${res.session.name}!`,
        'success',
        true
      );
      return true;
    }
    Sound?.play('warning');
    showAuthAlert('loginErrorBox', res.error || 'Firebase Google Sign-In failed.', 'error');
    return false;
  }

  async function startFirebaseGoogleSignIn(triggerBtn = null) {
    setButtonBusy(triggerBtn, true);
    try {
      const ready = await ensureFirebaseReady();
      if (!ready || !window.firebase?.auth) {
        UI.toast('Firebase Unavailable', 'Could not initialize Firebase Authentication.', 'warning');
        return;
      }
      const provider = new window.firebase.auth.GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      const remember = Boolean(document.getElementById('loginRemember')?.checked ?? true);

      const result = await window.firebase.auth().signInWithPopup(provider);
      if (result && result.user) {
        await finishFirebaseGoogleUser(result.user, remember);
      }
    } catch (err) {
      if (err && err.code === 'auth/popup-blocked' && window.firebase?.auth) {
        const provider = new window.firebase.auth.GoogleAuthProvider();
        provider.setCustomParameters({ prompt: 'select_account' });
        await window.firebase.auth().signInWithRedirect(provider);
        return;
      }
      if (err && err.code === 'auth/popup-closed-by-user') {
        return;
      }
      Sound?.play('warning');
      const msg = err?.message || 'Google Sign-In failed.';
      showAuthAlert('loginErrorBox', msg, 'error');
      showAuthAlert('signupErrorBox', msg, 'error');
    } finally {
      setButtonBusy(triggerBtn, false);
    }
  }

  function parseFirebaseConfigSnippet(raw) {
    const text = String(raw || '');
    const pick = (key) => {
      const m = text.match(new RegExp(`["']?${key}["']?\\s*:\\s*["']([^"']+)["']`));
      return m ? m[1].trim() : '';
    };
    return {
      apiKey: pick('apiKey'),
      authDomain: pick('authDomain'),
      projectId: pick('projectId'),
      appId: pick('appId')
    };
  }

  function updateFirebaseAuthBadge(isReady) {
    const badge = document.getElementById('firebaseAuthBadge');
    const text = document.getElementById('firebaseAuthBadgeText');
    if (!badge || !text) return;

    badge.classList.toggle('ready', Boolean(isReady));
    badge.classList.toggle('setup-needed', !isReady);
    text.textContent = isReady ? 'Firebase Google Auth Ready' : 'Connect Firebase Google Auth';
  }

  async function initFirebaseAndGoogleUI() {
    const fbState = Auth?.getFirebaseConfig ? Auth.getFirebaseConfig() : null;
    updateFirebaseAuthBadge(Boolean(fbState?.firebaseConfigured));
    if (fbState?.firebaseConfigured) {
      try {
        await ensureFirebaseReady();
        if (!Auth.isAuthenticated() && window.firebase?.auth) {
          const redirectRes = await window.firebase.auth().getRedirectResult();
          if (redirectRes && redirectRes.user) {
            const remember = Boolean(document.getElementById('loginRemember')?.checked ?? true);
            await finishFirebaseGoogleUser(redirectRes.user, remember);
          }
        }
      } catch (err) {
        console.warn('Firebase init warning:', err);
      }
      return;
    }

    initGoogleSignInUI();
  }

  function initGoogleSignInUI() {
    if (!Auth?.getGoogleConfig) return;
    const cfg = Auth.getGoogleConfig();
    if (!cfg.googleOAuthConfigured || !cfg.googleClientId) return;

    if (window.google?.accounts?.id) {
      renderGoogleButtons(cfg.googleClientId);
      return;
    }

    const existingScript = document.querySelector('script[data-google-gsi="1"]');
    if (existingScript) return;

    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.setAttribute('data-google-gsi', '1');
    script.onload = () => renderGoogleButtons(cfg.googleClientId);
    script.onerror = () => {
      UI.toast('Google Sign-In Unavailable', 'Could not load Google Identity Services script.', 'warning');
    };
    document.head.appendChild(script);
  }

  function bindAuthScreen() {
    if (!Auth) return;

    // Toggle email/password fallback on Google-first login card
    document.getElementById('toggleEmailLoginBtn')?.addEventListener('click', (e) => {
      const wrap = document.getElementById('emailLoginCollapse');
      const btn = e.currentTarget;
      if (!wrap) return;
      const isOpen = wrap.classList.toggle('open');
      btn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
      btn.textContent = isOpen ? 'Hide email sign in' : 'Use email instead';
      if (isOpen) {
        document.getElementById('loginEmail')?.focus();
      }
    });

    // Mode tabs & inline switch links
    document.querySelectorAll('[data-auth-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        Sound?.play('nav');
        switchAuthMode(btn.getAttribute('data-auth-mode'));
      });
    });

    // Auth theme toggle
    document.getElementById('authThemeBtn')?.addEventListener('click', () => {
      const next = Store.getTheme() === 'dark' ? 'light' : 'dark';
      setThemeWithFeedback(next);
    });

    // Show reset form
    document.getElementById('showResetBtn')?.addEventListener('click', () => {
      const currentEmail = document.getElementById('loginEmail')?.value.trim();
      switchAuthMode('reset');
      if (currentEmail) {
        const resetEmail = document.getElementById('resetEmail');
        if (resetEmail) resetEmail.value = currentEmail;
      }
    });

    document.getElementById('backToLoginBtn')?.addEventListener('click', () => {
      switchAuthMode('login');
    });

    // Password visibility toggles
    document.querySelectorAll('[data-toggle-pw]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const targetId = btn.getAttribute('data-toggle-pw');
        const input = document.getElementById(targetId);
        if (!input) return;
        const showing = input.type === 'text';
        input.type = showing ? 'password' : 'text';
        btn.classList.toggle('visible', !showing);
        btn.setAttribute('aria-label', showing ? 'Show password' : 'Hide password');
        btn.innerHTML = showing
          ? '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>'
          : '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"></path><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"></path><line x1="1" y1="1" x2="23" y2="23"></line></svg>';
      });
    });

    // Clear input errors on typing
    document.querySelectorAll('.auth-card input, .auth-card select').forEach((el) => {
      el.addEventListener('input', () => el.classList.remove('input-error'));
    });

    // Live password strength indicator
    document.getElementById('signupPassword')?.addEventListener('input', (e) => {
      updatePasswordStrengthUI(e.target.value);
    });

    // Firebase Google Sign-In / Setup Modal
    document.getElementById('firebaseAuthBadge')?.addEventListener('click', () => {
      const fbState = Auth.getFirebaseConfig ? Auth.getFirebaseConfig() : {};
      if (fbState.firebaseConfigured) return;
      const errBox = document.getElementById('googleSetupErrorBox');
      if (errBox) {
        errBox.textContent = '';
        errBox.classList.remove('open', 'error', 'success');
      }
      const originEl = document.getElementById('googleOriginCode');
      if (originEl && window.location?.hostname) {
        originEl.textContent = window.location.hostname;
      }
      Sound?.play('nav');
      UI.openModal('googleSetupModalBackdrop');
    });

    ['loginGoogleBtn', 'signupGoogleBtn'].forEach((id) => {
      document.getElementById(id)?.addEventListener('click', (e) => {
        const fbState = Auth.getFirebaseConfig ? Auth.getFirebaseConfig() : {};
        if (fbState.firebaseConfigured) {
          clearAuthFeedback();
          startFirebaseGoogleSignIn(e.currentTarget);
          return;
        }

        const cfg = Auth.getGoogleConfig ? Auth.getGoogleConfig() : {};
        if (cfg.googleOAuthConfigured && window.google?.accounts?.id) {
          window.google.accounts.id.prompt();
          return;
        }

        const errBox = document.getElementById('googleSetupErrorBox');
        if (errBox) {
          errBox.textContent = '';
          errBox.classList.remove('open', 'error', 'success');
        }
        const originEl = document.getElementById('googleOriginCode');
        if (originEl && window.location?.hostname) {
          originEl.textContent = window.location.hostname;
        }
        Sound?.play('nav');
        UI.openModal('googleSetupModalBackdrop');
      });
    });

    document.getElementById('fbSnippetInput')?.addEventListener('input', (e) => {
      const parsed = parseFirebaseConfigSnippet(e.target.value);
      if (parsed.apiKey) document.getElementById('fbApiKey').value = parsed.apiKey;
      if (parsed.authDomain) document.getElementById('fbAuthDomain').value = parsed.authDomain;
      if (parsed.projectId) document.getElementById('fbProjectId').value = parsed.projectId;
      if (parsed.appId) document.getElementById('fbAppId').value = parsed.appId;
    });

    document.getElementById('googleSetupForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const errBox = document.getElementById('googleSetupErrorBox');
      if (errBox) {
        errBox.textContent = '';
        errBox.classList.remove('open', 'error', 'success');
      }

      const apiKeyEl = document.getElementById('fbApiKey');
      const authDomainEl = document.getElementById('fbAuthDomain');
      const projectIdEl = document.getElementById('fbProjectId');
      const appIdEl = document.getElementById('fbAppId');
      const submitBtn = e.target.querySelector('button[type="submit"]');

      setButtonBusy(submitBtn, true);
      const res = await Auth.saveFirebaseConfig({
        apiKey: apiKeyEl.value,
        authDomain: authDomainEl.value,
        projectId: projectIdEl.value,
        appId: appIdEl.value
      });
      setButtonBusy(submitBtn, false);

      if (!res.ok) {
        Sound?.play('warning');
        showAuthAlert('googleSetupErrorBox', res.error, 'error', apiKeyEl);
        return;
      }

      e.target.reset();
      updateFirebaseAuthBadge(true);
      UI.closeModal('googleSetupModalBackdrop');
      Sound?.play('success');
      UI.toast('Firebase Connected', 'Launching Google account chooser...', 'success', true);
      await startFirebaseGoogleSignIn();
    });

    // Login Form Submit
    document.getElementById('loginForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      clearAuthFeedback();

      const emailEl = document.getElementById('loginEmail');
      const passEl = document.getElementById('loginPassword');
      const remember = Boolean(document.getElementById('loginRemember')?.checked);
      const submitBtn = e.target.querySelector('button[type="submit"]');

      setButtonBusy(submitBtn, true);
      const res = await Auth.login({
        email: emailEl.value,
        password: passEl.value,
        remember
      });
      setButtonBusy(submitBtn, false);

      if (!res.ok) {
        Sound?.play('warning');
        const targetField = res.field === 'password' ? passEl : emailEl;
        showAuthAlert('loginErrorBox', res.error, 'error', targetField);
        return;
      }

      e.target.reset();
      document.getElementById('loginRemember').checked = true;
      syncAuthState();
      Sound?.play('success');
      UI.toast('Welcome Back', `Signed in as ${res.session.name}.`, 'success', true);
    });

    // Sign Up Form Submit
    document.getElementById('signupForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      clearAuthFeedback();

      const nameEl = document.getElementById('signupName');
      const roleEl = document.getElementById('signupRole');
      const emailEl = document.getElementById('signupEmail');
      const passEl = document.getElementById('signupPassword');
      const confirmEl = document.getElementById('signupConfirmPassword');
      const termsEl = document.getElementById('signupTerms');
      const submitBtn = e.target.querySelector('button[type="submit"]');

      if (!termsEl?.checked) {
        Sound?.play('warning');
        showAuthAlert('signupErrorBox', 'Please accept the FleetPulse operations & telemetry access policy.', 'error', termsEl);
        return;
      }

      setButtonBusy(submitBtn, true);
      const res = await Auth.signup({
        name: nameEl.value,
        role: roleEl.value,
        email: emailEl.value,
        password: passEl.value,
        confirmPassword: confirmEl.value
      });
      setButtonBusy(submitBtn, false);

      if (!res.ok) {
        Sound?.play('warning');
        const fieldMap = {
          name: nameEl,
          email: emailEl,
          password: passEl,
          confirmPassword: confirmEl
        };
        showAuthAlert('signupErrorBox', res.error, 'error', fieldMap[res.field] || null);
        return;
      }

      e.target.reset();
      updatePasswordStrengthUI('');
      syncAuthState();
      Sound?.play('success');
      UI.toast('Account Created', `Welcome to FleetPulse, ${res.session.name}!`, 'success', true);
    });

    // Reset Password Form Submit
    document.getElementById('resetForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      clearAuthFeedback();

      const emailEl = document.getElementById('resetEmail');
      const passEl = document.getElementById('resetNewPassword');
      const confirmEl = document.getElementById('resetConfirmPassword');
      const submitBtn = e.target.querySelector('button[type="submit"]');

      setButtonBusy(submitBtn, true);
      const res = await Auth.resetPassword({
        email: emailEl.value,
        newPassword: passEl.value,
        confirmPassword: confirmEl.value
      });
      setButtonBusy(submitBtn, false);

      if (!res.ok) {
        Sound?.play('warning');
        const fieldMap = {
          email: emailEl,
          password: passEl,
          confirmPassword: confirmEl
        };
        showAuthAlert('resetErrorBox', res.error, 'error', fieldMap[res.field] || null);
        return;
      }

      const updatedEmail = emailEl.value.trim();
      e.target.reset();
      switchAuthMode('login');
      const loginEmailEl = document.getElementById('loginEmail');
      if (loginEmailEl) loginEmailEl.value = updatedEmail;
      showAuthAlert('loginErrorBox', 'Password updated successfully. Sign in with your new password.', 'success');
      Sound?.play('success');
      UI.toast('Password Reset', 'Your password has been updated.', 'success', true);
    });
  }

  function handleSignOut() {
    document.getElementById('profileDropdown')?.classList.remove('open');
    UI.confirm({
      title: 'Sign Out of FleetPulse',
      message: 'End your current operator session? Your fleet data and preferences remain safely saved.',
      confirmLabel: 'Sign Out',
      onConfirm: async () => {
        try {
          if (window.firebase?.apps?.length && window.firebase?.auth) {
            await window.firebase.auth().signOut();
          }
        } catch (err) {
          // Ignore Firebase client sign-out error
        }
        await Auth?.logout();
        syncAuthState();
        Sound?.play('nav');
        UI.toast('Signed Out', 'You have been securely signed out.', 'info', true);
      }
    });
  }

  function renderAll() {
    renderHeaderProfile();
    renderNotifications();
    renderMaintenanceBadge();
    renderDashboard();
    window.FleetLiveMap?.render();
    renderVehicles();
    renderDrivers();
    renderMaintenance();
    renderReports();
    renderPreferencesForm();
    renderActiveCharts();
  }

  /* ========================================================================
     Navigation & Collapsible Sidebar
     ======================================================================== */
  function bindNavigation() {
    document.querySelectorAll('.nav-item[data-view]').forEach((btn) => {
      btn.addEventListener('click', () => {
        Sound?.play('nav');
        navigateTo(btn.getAttribute('data-view'));
        closeMobileSidebar();
      });
    });

    document.querySelectorAll('[data-goto]').forEach((btn) => {
      btn.addEventListener('click', () => {
        navigateTo(btn.getAttribute('data-goto'));
      });
    });

    document.querySelector('.brand[data-nav]')?.addEventListener('click', (e) => {
      e.preventDefault();
      navigateTo('dashboard');
    });

    const appShell = document.getElementById('appShell');
    const collapseBtn = document.getElementById('sidebarCollapseBtn');
    collapseBtn?.addEventListener('click', () => {
      appShell.classList.toggle('sidebar-collapsed');
      const collapsed = appShell.classList.contains('sidebar-collapsed');
      try {
        localStorage.setItem('fleetpulse_sidebar_collapsed', collapsed ? '1' : '0');
      } catch (e) {}
      setTimeout(renderActiveCharts, 260);
    });

    document.getElementById('mobileMenuBtn')?.addEventListener('click', openMobileSidebar);
    document.getElementById('sidebarOverlay')?.addEventListener('click', closeMobileSidebar);

    const hashView = window.location.hash.replace('#', '');
    if (hashView && VIEW_META[hashView]) {
      navigateTo(hashView, false);
    }
  }

  function restoreSidebarState() {
    try {
      if (localStorage.getItem('fleetpulse_sidebar_collapsed') === '1') {
        document.getElementById('appShell')?.classList.add('sidebar-collapsed');
      }
    } catch (e) {}
  }

  function openMobileSidebar() {
    document.getElementById('sidebar')?.classList.add('mobile-open');
    document.getElementById('sidebarOverlay')?.classList.add('open');
  }

  function closeMobileSidebar() {
    document.getElementById('sidebar')?.classList.remove('mobile-open');
    document.getElementById('sidebarOverlay')?.classList.remove('open');
  }

  function navigateTo(view, updateHash = true) {
    if (!VIEW_META[view]) return;
    activeView = view;

    document.querySelectorAll('.nav-item[data-view]').forEach((el) => {
      el.classList.toggle('active', el.getAttribute('data-view') === view);
    });

    document.querySelectorAll('.page-view').forEach((sec) => {
      sec.classList.toggle('active', sec.id === `view-${view}`);
    });

    document.getElementById('topbarTitle').textContent = VIEW_META[view].title;
    document.getElementById('topbarSubtitle').textContent = VIEW_META[view].subtitle;

    if (updateHash) {
      history.replaceState(null, '', `#${view}`);
    }

    if (view === 'livemap' && Auth?.isAuthenticated()) {
      window.FleetLiveMap?.render();
      window.FleetLiveMap?.startSimulation();
    } else {
      window.FleetLiveMap?.stopSimulation();
    }

    // Re-render charts when switching to Dashboard or Reports so canvas dimensions are exact
    requestAnimationFrame(() => renderActiveCharts());
  }

  function renderActiveCharts() {
    if (activeView === 'dashboard') {
      renderDashboardChart();
    } else if (activeView === 'reports') {
      renderReportCharts();
    }
  }

  /* ========================================================================
     Theme & Dark Mode Management
     ======================================================================== */
  function applyThemeUI(theme) {
    const isDark = theme === 'dark';
    Store.setTheme(theme);

    const toggle = document.getElementById('darkModeToggle');
    if (toggle) toggle.checked = isDark;

    document.getElementById('themeChoiceLight')?.classList.toggle('active', !isDark);
    document.getElementById('themeChoiceDark')?.classList.toggle('active', isDark);

    const lightTag = document.getElementById('lightActiveTag');
    const darkTag = document.getElementById('darkActiveTag');
    if (lightTag) lightTag.style.display = isDark ? 'none' : 'inline-flex';
    if (darkTag) darkTag.style.display = isDark ? 'inline-flex' : 'none';

    const themeIconMarkup = isDark
      ? '<circle cx="12" cy="12" r="5"></circle><line x1="12" y1="1" x2="12" y2="3"></line><line x1="12" y1="21" x2="12" y2="23"></line><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"></line><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"></line><line x1="1" y1="12" x2="3" y2="12"></line><line x1="21" y1="12" x2="23" y2="12"></line><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"></line><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"></line>'
      : '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path>';

    const quickIcon = document.getElementById('quickThemeIcon');
    if (quickIcon) quickIcon.innerHTML = themeIconMarkup;
    const authIcon = document.getElementById('authThemeIcon');
    if (authIcon) authIcon.innerHTML = themeIconMarkup;

    if (window.google?.accounts?.id && Auth?.getGoogleConfig) {
      const cfg = Auth.getGoogleConfig();
      if (cfg.googleOAuthConfigured && cfg.googleClientId) {
        renderGoogleButtons(cfg.googleClientId);
      }
    }

    // Redraw visible charts to match new CSS variables
    requestAnimationFrame(() => renderActiveCharts());
    window.FleetLiveMap?.syncTheme?.();
  }

  function setThemeWithFeedback(theme) {
    applyThemeUI(theme);
    Sound?.play('theme');
    UI.toast('Theme Updated', `${theme === 'dark' ? 'Dark' : 'Light'} mode enabled and saved.`, 'info', true);
  }

  function applySoundUI(enabled) {
    const toggle = document.getElementById('soundEffectsToggle');
    if (toggle) toggle.checked = enabled;

    const btn = document.getElementById('quickSoundBtn');
    const icon = document.getElementById('quickSoundIcon');
    if (btn) {
      btn.title = enabled ? 'Mute Sound Effects' : 'Enable Sound Effects';
      btn.setAttribute('aria-label', btn.title);
    }
    if (icon) {
      icon.innerHTML = enabled
        ? '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><path d="M19.07 4.93a10 10 0 0 1 0 14.14"></path><path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path>'
        : '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><line x1="23" y1="9" x2="17" y2="15"></line><line x1="17" y1="9" x2="23" y2="15"></line>';
    }
  }

  /* ========================================================================
     Topbar: Global Search, Notifications, User Profile
     ======================================================================== */
  function bindGlobalSearch() {
    const input = document.getElementById('globalSearchInput');
    const resultsBox = document.getElementById('globalSearchResults');
    if (!input || !resultsBox) return;

    document.addEventListener('keydown', (e) => {
      if (!Auth?.isAuthenticated()) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        input.focus();
      }
      if (e.key === 'Escape') {
        resultsBox.classList.remove('open');
        input.blur();
      }
    });

    input.addEventListener('input', () => {
      const q = input.value.trim().toLowerCase();
      if (!q) {
        resultsBox.classList.remove('open');
        resultsBox.innerHTML = '';
        return;
      }

      const { vehicles, drivers, maintenance } = Store.getState();
      const matchedVehicles = vehicles.filter((v) =>
        `${v.name} ${v.model} ${v.registration} ${v.fuelType}`.toLowerCase().includes(q)
      ).slice(0, 4);

      const matchedDrivers = drivers.filter((d) =>
        `${d.name} ${d.license} ${d.phone}`.toLowerCase().includes(q)
      ).slice(0, 4);

      const matchedMaint = maintenance.filter((m) => {
        const veh = vehicles.find((v) => v.id === m.vehicleId);
        return `${m.serviceType} ${m.provider} ${veh ? veh.name : ''}`.toLowerCase().includes(q);
      }).slice(0, 3);

      let html = '';

      if (matchedVehicles.length) {
        html += '<div class="search-result-group">Vehicles</div>';
        matchedVehicles.forEach((v) => {
          html += `
            <div class="search-result-item" data-search-nav="vehicles" data-search-query="${UI.escapeHtml(v.registration)}">
              <div class="search-result-main">
                <span class="search-result-title">${UI.escapeHtml(v.name)}</span>
                <span class="search-result-meta">${UI.escapeHtml(v.model)} • ${UI.escapeHtml(v.registration)}</span>
              </div>
              ${UI.statusBadge(v.status)}
            </div>`;
        });
      }

      if (matchedDrivers.length) {
        html += '<div class="search-result-group">Drivers</div>';
        matchedDrivers.forEach((d) => {
          html += `
            <div class="search-result-item" data-search-nav="drivers" data-search-query="${UI.escapeHtml(d.name)}">
              <div class="search-result-main">
                <span class="search-result-title">${UI.escapeHtml(d.name)}</span>
                <span class="search-result-meta">${UI.escapeHtml(d.license)} • ${UI.escapeHtml(d.phone)}</span>
              </div>
              ${UI.statusBadge(d.availability)}
            </div>`;
        });
      }

      if (matchedMaint.length) {
        html += '<div class="search-result-group">Maintenance</div>';
        matchedMaint.forEach((m) => {
          const veh = vehicles.find((v) => v.id === m.vehicleId);
          html += `
            <div class="search-result-item" data-search-nav="maintenance" data-search-query="${UI.escapeHtml(m.serviceType)}">
              <div class="search-result-main">
                <span class="search-result-title">${UI.escapeHtml(m.serviceType)}</span>
                <span class="search-result-meta">${UI.escapeHtml(veh ? veh.name : 'Vehicle')} • ${UI.escapeHtml(m.scheduledDate)}</span>
              </div>
              ${UI.statusBadge(m.status)}
            </div>`;
        });
      }

      if (!html) {
        html = '<div class="empty-state" style="padding: 24px;"><p>No matching fleet records found.</p></div>';
      }

      resultsBox.innerHTML = html;
      resultsBox.classList.add('open');

      resultsBox.querySelectorAll('.search-result-item').forEach((item) => {
        item.addEventListener('click', () => {
          const targetView = item.getAttribute('data-search-nav');
          const queryVal = item.getAttribute('data-search-query');
          resultsBox.classList.remove('open');
          input.value = '';
          navigateTo(targetView);
          if (targetView === 'vehicles') {
            document.getElementById('vehicleSearchInput').value = queryVal;
            renderVehicles();
          } else if (targetView === 'drivers') {
            document.getElementById('driverSearchInput').value = queryVal;
            renderDrivers();
          } else if (targetView === 'maintenance') {
            document.getElementById('maintSearchInput').value = queryVal;
            renderMaintenance();
          }
        });
      });
    });

    document.addEventListener('click', (e) => {
      if (!document.getElementById('globalSearchWrap')?.contains(e.target)) {
        resultsBox.classList.remove('open');
      }
    });
  }

  function bindTopbarDropdowns() {
    const notifBtn = document.getElementById('notifToggleBtn');
    const notifDropdown = document.getElementById('notifDropdown');
    const profileBtn = document.getElementById('profileToggleBtn');
    const profileDropdown = document.getElementById('profileDropdown');

    notifBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      profileDropdown?.classList.remove('open');
      const willOpen = !notifDropdown?.classList.contains('open');
      notifDropdown?.classList.toggle('open');
      if (willOpen) Sound?.play('notify');
    });

    profileBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      notifDropdown?.classList.remove('open');
      profileDropdown?.classList.toggle('open');
    });

    document.getElementById('markAllReadBtn')?.addEventListener('click', () => {
      Store.markAllNotificationsRead();
      renderNotifications();
      UI.toast('Notifications Cleared', 'All alerts marked as read.', 'success');
    });

    document.getElementById('quickSoundBtn')?.addEventListener('click', () => {
      if (!Sound) return;
      const next = Sound.toggle();
      applySoundUI(next);
      UI.toast('Sound Effects', next ? 'UI & telemetry sounds enabled.' : 'Sound effects muted.', 'info', true);
    });

    document.getElementById('quickThemeBtn')?.addEventListener('click', () => {
      const next = Store.getTheme() === 'dark' ? 'light' : 'dark';
      setThemeWithFeedback(next);
    });

    document.getElementById('openProfileModalBtn')?.addEventListener('click', () => {
      profileDropdown?.classList.remove('open');
      const { profile } = Store.getState();
      document.getElementById('profName').value = profile.name;
      document.getElementById('profRole').value = profile.role;
      document.getElementById('profEmail').value = profile.email;
      UI.openModal('profileModalBackdrop');
    });

    document.getElementById('profileGoSettingsBtn')?.addEventListener('click', () => {
      profileDropdown?.classList.remove('open');
      navigateTo('settings');
    });

    document.getElementById('signOutBtn')?.addEventListener('click', handleSignOut);
    document.getElementById('settingsSignOutBtn')?.addEventListener('click', handleSignOut);
    document.getElementById('settingsEditProfileBtn')?.addEventListener('click', () => {
      const { profile } = Store.getState();
      document.getElementById('profName').value = profile.name;
      document.getElementById('profRole').value = profile.role;
      document.getElementById('profEmail').value = profile.email;
      UI.openModal('profileModalBackdrop');
    });

    document.addEventListener('click', () => {
      notifDropdown?.classList.remove('open');
      profileDropdown?.classList.remove('open');
    });

    notifDropdown?.addEventListener('click', (e) => e.stopPropagation());
    profileDropdown?.addEventListener('click', (e) => e.stopPropagation());
  }

  function renderHeaderProfile() {
    const { profile } = Store.getState();
    const initials = UI.initials(profile.name);
    document.getElementById('headerUserAvatar').textContent = initials;
    document.getElementById('headerUserName').textContent = profile.name;
    document.getElementById('headerUserRole').textContent = profile.role;
    document.getElementById('dropdownUserName').textContent = profile.name;
    document.getElementById('dropdownUserEmail').textContent = profile.email;

    const settingsAvatar = document.getElementById('settingsUserAvatar');
    const settingsName = document.getElementById('settingsUserName');
    const settingsMeta = document.getElementById('settingsUserMeta');
    if (settingsAvatar) settingsAvatar.textContent = initials;
    if (settingsName) settingsName.textContent = profile.name;
    if (settingsMeta) settingsMeta.textContent = `${profile.role} • ${profile.email}`;
  }

  function renderNotifications() {
    const { notifications } = Store.getState();
    const unreadCount = notifications.filter((n) => !n.read).length;
    const badge = document.getElementById('notifCountBadge');
    if (badge) {
      badge.textContent = unreadCount;
      badge.classList.toggle('hidden', unreadCount === 0);
    }

    const list = document.getElementById('notifList');
    if (!list) return;

    if (!notifications.length) {
      list.innerHTML = '<div class="empty-state" style="padding: 26px;"><p>No alerts right now.</p></div>';
      return;
    }

    list.innerHTML = notifications
      .map(
        (n) => `
      <div class="notif-item ${n.read ? '' : 'unread'}" data-notif-id="${n.id}">
        <div class="notif-icon-wrap ${UI.escapeHtml(n.type)}">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <circle cx="12" cy="12" r="10"></circle>
            <line x1="12" y1="8" x2="12" y2="12"></line>
            <line x1="12" y1="16" x2="12.01" y2="16"></line>
          </svg>
        </div>
        <div class="notif-content">
          <h4>${UI.escapeHtml(n.title)}</h4>
          <p>${UI.escapeHtml(n.message)}</p>
          <span class="notif-time">${UI.escapeHtml(n.time)}</span>
        </div>
      </div>`
      )
      .join('');

    list.querySelectorAll('.notif-item').forEach((el) => {
      el.addEventListener('click', () => {
        Store.markNotificationRead(el.getAttribute('data-notif-id'));
        renderNotifications();
      });
    });
  }

  function renderMaintenanceBadge() {
    const { maintenance } = Store.getState();
    const openCount = maintenance.filter((m) => m.status !== 'Completed').length;
    const badge = document.getElementById('navMaintenanceBadge');
    if (badge) {
      badge.textContent = openCount;
      badge.style.display = openCount > 0 ? 'inline-flex' : 'none';
    }
  }

  /* ========================================================================
     1. DASHBOARD VIEW
     ======================================================================== */
  function renderDashboard() {
    const { vehicles, activities, trips, maintenance, preferences } = Store.getState();

    const total = vehicles.length;
    const active = vehicles.filter((v) => v.status === 'Active').length;
    const inMaint = vehicles.filter((v) => v.status === 'Maintenance').length;
    const avgFuel = total ? Math.round(vehicles.reduce((s, v) => s + Number(v.fuelLevel), 0) / total) : 0;
    const readiness = total ? Math.round(((total - inMaint) / total) * 100) : 100;
    const efficiency = Math.min(99, Math.round(readiness * 0.65 + avgFuel * 0.35));

    const kpis = [
      {
        label: 'Total Vehicles',
        value: total,
        tone: 'blue',
        trend: `${vehicles.filter((v) => v.fuelType === 'Electric' || v.fuelType === 'Hybrid').length} Eco EV/Hybrid`,
        trendClass: 'up',
        icon: '<path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2"/><circle cx="7" cy="17" r="2"/><path d="M9 17h6"/><circle cx="17" cy="17" r="2"/>'
      },
      {
        label: 'Active Vehicles',
        value: active,
        tone: 'green',
        trend: `${total ? Math.round((active / total) * 100) : 0}% on road`,
        trendClass: 'up',
        icon: '<polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/>'
      },
      {
        label: 'Under Maintenance',
        value: inMaint,
        tone: 'amber',
        trend: `${maintenance.filter((m) => m.status !== 'Completed').length} open tickets`,
        trendClass: inMaint > 0 ? 'warn' : 'up',
        icon: '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>'
      },
      {
        label: 'Fleet Efficiency',
        value: `${efficiency}%`,
        tone: 'cyan',
        trend: `Avg fuel ${avgFuel}%`,
        trendClass: 'up',
        icon: '<path d="M12 20V10"/><path d="M18 20V4"/><path d="M6 20v-4"/>'
      }
    ];

    document.getElementById('dashboardKpis').innerHTML = kpis
      .map(
        (k) => `
      <div class="kpi-card">
        <div class="kpi-top">
          <div>
            <div class="kpi-label">${k.label}</div>
            <div class="kpi-value" style="margin-top: 8px;">${k.value}</div>
          </div>
          <div class="kpi-icon ${k.tone}">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${k.icon}</svg>
          </div>
        </div>
        <div class="kpi-meta">
          <span class="trend-pill ${k.trendClass}">${k.trend}</span>
          <span>Live fleet metric</span>
        </div>
      </div>`
      )
      .join('');

    // Recent Vehicle Activity
    document.getElementById('dashActivityList').innerHTML = activities
      .slice(0, 5)
      .map(
        (a) => `
      <div class="activity-item">
        <div class="activity-dot ${UI.escapeHtml(a.tone)}">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="4"></circle></svg>
        </div>
        <div class="activity-body">
          <div class="activity-title">${UI.escapeHtml(a.title)}</div>
          <div class="activity-desc">${UI.escapeHtml(a.desc)}</div>
        </div>
        <span class="activity-time">${UI.escapeHtml(a.time)}</span>
      </div>`
      )
      .join('');

    // Recent Trips
    const { drivers } = Store.getState();
    document.getElementById('dashTripsBody').innerHTML = trips
      .slice(0, 5)
      .map((t) => {
        const veh = vehicles.find((v) => v.id === t.vehicleId);
        const drv = drivers.find((d) => d.id === t.driverId);
        return `
        <tr>
          <td>
            <div class="cell-title">${UI.escapeHtml(veh ? veh.name : 'Removed Vehicle')}</div>
            <div class="cell-sub">${UI.escapeHtml(t.date)}</div>
          </td>
          <td>${UI.escapeHtml(drv ? drv.name : 'Unassigned')}</td>
          <td>${UI.escapeHtml(t.route)}</td>
          <td><strong>${UI.formatDistance(t.distance)}</strong></td>
          <td>${UI.statusBadge(t.status)}</td>
        </tr>`;
      })
      .join('');

    // Maintenance Status & Alerts
    const alerts = buildMaintenanceReminders(preferences);
    const alertsWrap = document.getElementById('dashMaintAlerts');
    if (!alerts.length) {
      alertsWrap.innerHTML = '<div class="empty-state" style="padding: 20px;"><p>All vehicles are up to date on servicing.</p></div>';
    } else {
      alertsWrap.innerHTML = alerts
        .slice(0, 4)
        .map(
          (al) => `
        <div class="alert-item ${al.severity}">
          <div class="alert-info">
            <h4>${UI.escapeHtml(al.title)}</h4>
            <p>${UI.escapeHtml(al.subtitle)}</p>
          </div>
          ${UI.statusBadge(al.badge)}
        </div>`
        )
        .join('');
    }
  }

  function renderDashboardChart() {
    const unit = Store.getState().preferences.distanceUnit || 'km';
    const factor = unit === 'mi' ? 0.621371 : 1;
    const labels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    const raw = [1420, 1680, 1590, 1890, 2140, 1240, 980].map((v) => Math.round(v * factor));
    Charts.drawBarChart('dashUsageChart', labels, raw, unit);
  }

  /* ========================================================================
     2. VEHICLE MANAGEMENT VIEW
     ======================================================================== */
  function renderVehicles() {
    const { vehicles, drivers, preferences } = Store.getState();
    const q = (document.getElementById('vehicleSearchInput')?.value || '').trim().toLowerCase();
    const statusFilter = document.getElementById('vehicleStatusFilter')?.value || 'all';
    const fuelFilter = document.getElementById('vehicleFuelFilter')?.value || 'all';

    const filtered = vehicles.filter((v) => {
      const matchesQ = !q || `${v.name} ${v.model} ${v.registration}`.toLowerCase().includes(q);
      const matchesStatus = statusFilter === 'all' || v.status === statusFilter;
      const matchesFuel = fuelFilter === 'all' || v.fuelType === fuelFilter;
      return matchesQ && matchesStatus && matchesFuel;
    });

    const tbody = document.getElementById('vehiclesTableBody');
    if (!tbody) return;

    if (!filtered.length) {
      tbody.innerHTML = `
        <tr>
          <td colspan="8">
            <div class="empty-state">
              <h4>No vehicles match your filters</h4>
              <p>Try adjusting your search query or add a new vehicle to the fleet.</p>
            </div>
          </td>
        </tr>`;
      return;
    }

    tbody.innerHTML = filtered
      .map((v) => {
        const drv = drivers.find((d) => d.id === v.assignedDriverId);
        const fuelCls = UI.fuelClass(v.fuelLevel, preferences.lowFuelThreshold);
        return `
        <tr>
          <td>
            <div class="cell-main">
              <div class="cell-icon">${UI.initials(v.name)}</div>
              <div>
                <div class="cell-title">${UI.escapeHtml(v.name)}</div>
                <div class="cell-sub">${UI.escapeHtml(v.model)}</div>
              </div>
            </div>
          </td>
          <td><span class="mono-tag">${UI.escapeHtml(v.registration)}</span></td>
          <td>${UI.escapeHtml(v.fuelType)}</td>
          <td>${UI.statusBadge(v.status)}</td>
          <td><strong>${UI.formatDistance(v.mileage)}</strong></td>
          <td>
            <div class="meter-wrap">
              <div class="meter-label">
                <span>${v.fuelType === 'Electric' ? 'Charge' : 'Fuel'}</span>
                <span>${v.fuelLevel}%</span>
              </div>
              <div class="meter-track">
                <div class="meter-fill ${fuelCls}" style="width: ${v.fuelLevel}%;"></div>
              </div>
            </div>
          </td>
          <td>${drv ? UI.escapeHtml(drv.name) : '<span class="cell-sub">Unassigned</span>'}</td>
          <td>
            <div style="display:flex; gap:4px;">
              <button class="action-icon-btn" data-edit-vehicle="${v.id}" title="Edit vehicle" aria-label="Edit vehicle">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>
              </button>
              <button class="action-icon-btn danger" data-delete-vehicle="${v.id}" title="Delete vehicle" aria-label="Delete vehicle">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
              </button>
            </div>
          </td>
        </tr>`;
      })
      .join('');

    tbody.querySelectorAll('[data-edit-vehicle]').forEach((btn) => {
      btn.addEventListener('click', () => openVehicleModal(btn.getAttribute('data-edit-vehicle')));
    });

    tbody.querySelectorAll('[data-delete-vehicle]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-delete-vehicle');
        const veh = Store.getState().vehicles.find((x) => x.id === id);
        UI.confirm({
          title: 'Delete Vehicle',
          message: `Are you sure you want to remove "${veh ? veh.name : 'this vehicle'}" (${veh ? veh.registration : ''}) from the fleet? Related maintenance records will also be removed.`,
          confirmLabel: 'Delete Vehicle',
          onConfirm: () => {
            Store.deleteVehicle(id);
            renderAll();
            UI.toast('Vehicle Removed', `${veh ? veh.name : 'Vehicle'} deleted successfully.`, 'warning');
          }
        });
      });
    });
  }

  /* ========================================================================
     3. DRIVER MANAGEMENT VIEW
     ======================================================================== */
  function renderDrivers() {
    const { drivers, vehicles, activities } = Store.getState();
    const q = (document.getElementById('driverSearchInput')?.value || '').trim().toLowerCase();
    const avail = document.getElementById('driverAvailabilityFilter')?.value || 'all';

    const filtered = drivers.filter((d) => {
      const matchesQ = !q || `${d.name} ${d.license} ${d.phone}`.toLowerCase().includes(q);
      const matchesAvail = avail === 'all' || d.availability === avail;
      return matchesQ && matchesAvail;
    });

    const grid = document.getElementById('driversGrid');
    if (grid) {
      if (!filtered.length) {
        grid.innerHTML = `
          <div class="card" style="grid-column: 1 / -1;">
            <div class="empty-state">
              <h4>No drivers found</h4>
              <p>Try clearing your filters or onboard a new driver.</p>
            </div>
          </div>`;
      } else {
        grid.innerHTML = filtered
          .map((d) => {
            const veh = vehicles.find((v) => v.id === d.assignedVehicleId);
            return `
            <div class="driver-card">
              <div class="driver-card-top">
                <div class="driver-identity">
                  <div class="driver-avatar">${UI.initials(d.name)}</div>
                  <div class="driver-meta">
                    <h3>${UI.escapeHtml(d.name)}</h3>
                    <p>${UI.escapeHtml(d.phone)}${d.email ? ` • ${UI.escapeHtml(d.email)}` : ''}</p>
                  </div>
                </div>
                ${UI.statusBadge(d.availability)}
              </div>

              <div class="driver-details-grid">
                <div>
                  <div class="driver-stat-label">License</div>
                  <div class="driver-stat-val">${UI.escapeHtml(d.license)}</div>
                </div>
                <div>
                  <div class="driver-stat-label">Safety Score</div>
                  <div class="driver-stat-val">${d.safetyScore}% • ${d.tripsCompleted} trips</div>
                </div>
                <div style="grid-column: 1 / -1;">
                  <div class="driver-stat-label">Assigned Vehicle</div>
                  <div class="driver-stat-val">${veh ? `${UI.escapeHtml(veh.name)} (${UI.escapeHtml(veh.registration)})` : 'Unassigned'}</div>
                </div>
                <div style="grid-column: 1 / -1;">
                  <div class="driver-stat-label">Recent Activity</div>
                  <div class="cell-sub" style="margin-top:2px;">${UI.escapeHtml(d.lastActivity)}</div>
                </div>
              </div>

              <div class="driver-card-footer">
                <button class="btn btn-secondary btn-sm" data-assign-driver="${d.id}" type="button">
                  ${veh ? 'Reassign Vehicle' : 'Assign Vehicle'}
                </button>
                <div style="display:flex; align-items:center; gap:6px;">
                  <button class="btn btn-secondary btn-sm" data-edit-driver="${d.id}" type="button" title="Edit driver details">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>
                    Edit Details
                  </button>
                  <button class="action-icon-btn danger" data-delete-driver="${d.id}" title="Delete driver" aria-label="Delete driver">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
                  </button>
                </div>
              </div>
            </div>`;
          })
          .join('');

        grid.querySelectorAll('[data-assign-driver]').forEach((btn) => {
          btn.addEventListener('click', () => openAssignModal(btn.getAttribute('data-assign-driver')));
        });
        grid.querySelectorAll('[data-edit-driver]').forEach((btn) => {
          btn.addEventListener('click', () => openDriverModal(btn.getAttribute('data-edit-driver')));
        });
        grid.querySelectorAll('[data-delete-driver]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const id = btn.getAttribute('data-delete-driver');
            const drv = Store.getState().drivers.find((x) => x.id === id);
            UI.confirm({
              title: 'Remove Driver',
              message: `Are you sure you want to delete driver "${drv ? drv.name : 'this driver'}"? Any assigned vehicle will become unassigned.`,
              confirmLabel: 'Remove Driver',
              onConfirm: () => {
                Store.deleteDriver(id);
                renderAll();
                UI.toast('Driver Removed', `${drv ? drv.name : 'Driver'} removed from roster.`, 'warning');
              }
            });
          });
        });
      }
    }

    const feed = document.getElementById('driverActivityFeed');
    if (feed) {
      feed.innerHTML = activities
        .slice(0, 4)
        .map(
          (a) => `
        <div class="activity-item">
          <div class="activity-dot ${UI.escapeHtml(a.tone)}">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle></svg>
          </div>
          <div class="activity-body">
            <div class="activity-title">${UI.escapeHtml(a.title)}</div>
            <div class="activity-desc">${UI.escapeHtml(a.desc)}</div>
          </div>
          <span class="activity-time">${UI.escapeHtml(a.time)}</span>
        </div>`
        )
        .join('');
    }
  }

  /* ========================================================================
     4. MAINTENANCE MANAGEMENT VIEW
     ======================================================================== */
  function buildMaintenanceReminders(preferences) {
    const { maintenance, vehicles } = Store.getState();
    const leadDays = Number(preferences?.reminderLeadDays || 14);
    const lowFuel = Number(preferences?.lowFuelThreshold || 20);
    const reminders = [];

    maintenance.forEach((m) => {
      if (m.status === 'Completed') return;
      const veh = vehicles.find((v) => v.id === m.vehicleId);
      const diff = UI.daysUntil(m.scheduledDate);

      if (diff < 0) {
        reminders.push({
          severity: 'overdue',
          badge: 'Overdue',
          title: `${veh ? veh.name : 'Vehicle'} — ${m.serviceType}`,
          subtitle: `Scheduled ${Math.abs(diff)} day(s) ago (${m.scheduledDate}) at ${m.provider}`
        });
      } else if (diff <= leadDays) {
        reminders.push({
          severity: 'due-soon',
          badge: diff === 0 ? 'In Progress' : 'Scheduled',
          title: `${veh ? veh.name : 'Vehicle'} — ${m.serviceType}`,
          subtitle: diff === 0 ? `Due today at ${m.provider}` : `Due in ${diff} day(s) (${m.scheduledDate}) • ${m.provider}`
        });
      }
    });

    vehicles.forEach((v) => {
      if (v.fuelLevel <= lowFuel) {
        reminders.push({
          severity: 'due-soon',
          badge: 'In Progress',
          title: `${v.name} (${v.registration}) — Low ${v.fuelType === 'Electric' ? 'Battery' : 'Fuel'}`,
          subtitle: `Currently at ${v.fuelLevel}% (below ${lowFuel}% alert threshold)`
        });
      }
    });

    return reminders;
  }

  function renderMaintenance() {
    const { maintenance, vehicles, preferences } = Store.getState();
    const q = (document.getElementById('maintSearchInput')?.value || '').trim().toLowerCase();

    // Automated reminders card
    const reminders = buildMaintenanceReminders(preferences);
    const remContainer = document.getElementById('maintenanceRemindersList');
    if (remContainer) {
      remContainer.innerHTML = reminders.length
        ? reminders
            .map(
              (r) => `
          <div class="alert-item ${r.severity}">
            <div class="alert-info">
              <h4>${UI.escapeHtml(r.title)}</h4>
              <p>${UI.escapeHtml(r.subtitle)}</p>
            </div>
            ${UI.statusBadge(r.badge)}
          </div>`
            )
            .join('')
        : '<div class="empty-state" style="padding: 18px;"><p>No urgent reminders. All upcoming services are outside your alert window.</p></div>';
    }

    const filtered = maintenance.filter((m) => {
      const veh = vehicles.find((v) => v.id === m.vehicleId);
      const matchesTab =
        maintTab === 'all' ||
        (maintTab === 'upcoming' && m.status !== 'Completed') ||
        (maintTab === 'completed' && m.status === 'Completed');
      const matchesQ =
        !q || `${m.serviceType} ${m.provider} ${veh ? veh.name + ' ' + veh.registration : ''}`.toLowerCase().includes(q);
      return matchesTab && matchesQ;
    });

    const tbody = document.getElementById('maintenanceTableBody');
    if (!tbody) return;

    if (!filtered.length) {
      tbody.innerHTML = `
        <tr>
          <td colspan="7">
            <div class="empty-state">
              <h4>No maintenance records found</h4>
              <p>Schedule a new vehicle service or switch tabs to view history.</p>
            </div>
          </td>
        </tr>`;
      return;
    }

    tbody.innerHTML = filtered
      .map((m) => {
        const veh = vehicles.find((v) => v.id === m.vehicleId);
        const diff = UI.daysUntil(m.scheduledDate);
        const displayStatus = m.status !== 'Completed' && diff < 0 ? 'Overdue' : m.status;
        return `
        <tr>
          <td>
            <div class="cell-title">${UI.escapeHtml(veh ? veh.name : 'Removed Vehicle')}</div>
            <div class="cell-sub">${UI.escapeHtml(veh ? veh.registration : '—')}</div>
          </td>
          <td>
            <div class="cell-title">${UI.escapeHtml(m.serviceType)}</div>
            ${m.notes ? `<div class="cell-sub">${UI.escapeHtml(m.notes)}</div>` : ''}
          </td>
          <td>${UI.escapeHtml(m.scheduledDate)}</td>
          <td>${UI.escapeHtml(m.provider)}</td>
          <td><strong>${UI.formatCurrency(m.cost)}</strong></td>
          <td>${UI.statusBadge(displayStatus)}</td>
          <td>
            <div style="display:flex; gap:4px;">
              ${
                m.status !== 'Completed'
                  ? `<button class="action-icon-btn success" data-complete-maint="${m.id}" title="Mark as completed" aria-label="Mark completed">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="20 6 9 17 4 12"></polyline></svg>
                    </button>`
                  : ''
              }
              <button class="action-icon-btn" data-edit-maint="${m.id}" title="Edit record" aria-label="Edit record">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>
              </button>
              <button class="action-icon-btn danger" data-delete-maint="${m.id}" title="Delete record" aria-label="Delete record">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
              </button>
            </div>
          </td>
        </tr>`;
      })
      .join('');

    tbody.querySelectorAll('[data-complete-maint]').forEach((btn) => {
      btn.addEventListener('click', () => {
        Store.completeMaintenance(btn.getAttribute('data-complete-maint'));
        renderAll();
        UI.toast('Service Completed', 'Vehicle marked active and service logged in history.', 'success');
      });
    });

    tbody.querySelectorAll('[data-edit-maint]').forEach((btn) => {
      btn.addEventListener('click', () => openMaintModal(btn.getAttribute('data-edit-maint')));
    });

    tbody.querySelectorAll('[data-delete-maint]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-delete-maint');
        UI.confirm({
          title: 'Delete Maintenance Record',
          message: 'Are you sure you want to delete this maintenance log?',
          confirmLabel: 'Delete Record',
          onConfirm: () => {
            Store.deleteMaintenance(id);
            renderAll();
            UI.toast('Record Deleted', 'Maintenance entry has been removed.', 'warning');
          }
        });
      });
    });
  }

  /* ========================================================================
     5. REPORTS & ANALYTICS VIEW
     ======================================================================== */
  function renderReports() {
    const { vehicles, maintenance, drivers, preferences } = Store.getState();
    const range = document.getElementById('reportRangeSelect')?.value || '6m';
    const multiplier = range === '1m' ? 0.22 : range === '3m' ? 0.55 : 1;

    const totalMileage = Math.round(vehicles.reduce((s, v) => s + Number(v.mileage), 0) * multiplier);
    const totalMaintCost = Math.round(maintenance.reduce((s, m) => s + Number(m.cost), 0) * (range === '1m' ? 0.45 : range === '3m' ? 0.75 : 1));
    const estFuelLiters = Math.round(totalMileage * 0.14);
    const avgSafety = drivers.length
      ? Math.round(drivers.reduce((s, d) => s + Number(d.safetyScore || 95), 0) / drivers.length)
      : 97;

    const kpis = [
      { label: 'Total Fleet Distance', value: UI.formatDistance(totalMileage), note: 'Logged odometer span', tone: 'blue' },
      { label: 'Fuel / Energy Volume', value: `${estFuelLiters.toLocaleString()} L eq.`, note: 'Diesel, petrol & EV eq.', tone: 'cyan' },
      { label: 'Maintenance Spend', value: UI.formatCurrency(totalMaintCost), note: `${maintenance.length} service records`, tone: 'amber' },
      { label: 'Fleet Performance Score', value: `${avgSafety}%`, note: 'On-time & safety index', tone: 'green' }
    ];

    const kpiWrap = document.getElementById('reportKpis');
    if (kpiWrap) {
      kpiWrap.innerHTML = kpis
        .map(
          (k) => `
        <div class="kpi-card">
          <div class="kpi-top">
            <div>
              <div class="kpi-label">${k.label}</div>
              <div class="kpi-value" style="margin-top: 8px;">${k.value}</div>
            </div>
            <div class="kpi-icon ${k.tone}">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="20" x2="18" y2="10"></line><line x1="12" y1="20" x2="12" y2="4"></line><line x1="6" y1="20" x2="6" y2="14"></line></svg>
            </div>
          </div>
          <div class="kpi-meta"><span>${k.note}</span></div>
        </div>`
        )
        .join('');
    }
  }

  function renderReportCharts() {
    const { vehicles, maintenance, preferences } = Store.getState();
    const range = document.getElementById('reportRangeSelect')?.value || '6m';
    const unit = preferences.distanceUnit || 'km';
    const factor = (unit === 'mi' ? 0.621371 : 1) * (range === '1m' ? 0.2 : range === '3m' ? 0.55 : 1);

    // 1. Vehicle Usage Bar Chart
    const topVehicles = vehicles.slice(0, 6);
    Charts.drawBarChart(
      'reportUsageChart',
      topVehicles.map((v) => v.name.split(' ').slice(0, 2).join(' ')),
      topVehicles.map((v) => Math.round(v.mileage * factor)),
      unit
    );

    // 2. Fuel Consumption Line Chart
    const monthsAll = ['Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const fuelAll = [3420, 3690, 3510, 3880, 3620, 3290];
    const sliceCount = range === '1m' ? 4 : range === '3m' ? 3 : 6;
    const fuelLabels = range === '1m' ? ['Wk 1', 'Wk 2', 'Wk 3', 'Wk 4'] : monthsAll.slice(-sliceCount);
    const fuelVals = range === '1m' ? [820, 890, 845, 735] : fuelAll.slice(-sliceCount);
    Charts.drawLineChart('reportFuelChart', fuelLabels, fuelVals, 'L eq.');

    // 3. Maintenance Expenses Donut Chart
    const categories = {};
    maintenance.forEach((m) => {
      const cat = m.serviceType.split('&')[0].trim();
      categories[cat] = (categories[cat] || 0) + Number(m.cost);
    });
    const segments = Object.entries(categories)
      .map(([label, value]) => ({ label, value }))
      .slice(0, 5);
    if (!segments.length) segments.push({ label: 'Preventive', value: 500 });
    Charts.drawDonutChart('reportExpenseChart', segments, preferences.currency || '$');

    // 4. Fleet Performance Analytics Line Chart
    const perfLabels = range === '1m' ? ['Wk 1', 'Wk 2', 'Wk 3', 'Wk 4'] : monthsAll.slice(-sliceCount);
    const perfVals = range === '1m' ? [94, 96, 95, 98] : [91, 93, 92, 95, 96, 97].slice(-sliceCount);
    Charts.drawLineChart('reportPerformanceChart', perfLabels, perfVals, '% Score', '#10b981');
  }

  function exportReportCsv() {
    const { vehicles, drivers, preferences } = Store.getState();
    const rows = [
      ['Vehicle Name', 'Model', 'Registration', 'Fuel Type', 'Status', `Mileage (${preferences.distanceUnit})`, 'Fuel Level (%)', 'Assigned Driver']
    ];
    vehicles.forEach((v) => {
      const drv = drivers.find((d) => d.id === v.assignedDriverId);
      const dist = preferences.distanceUnit === 'mi' ? Math.round(v.mileage * 0.621371) : v.mileage;
      rows.push([v.name, v.model, v.registration, v.fuelType, v.status, dist, v.fuelLevel, drv ? drv.name : 'Unassigned']);
    });

    const csv = rows.map((r) => r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `fleetpulse-report-${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    UI.toast('Report Exported', 'CSV fleet summary downloaded.', 'success');
  }

  /* ========================================================================
     6. SETTINGS & PREFERENCES
     ======================================================================== */
  function bindSettings() {
    document.getElementById('darkModeToggle')?.addEventListener('change', (e) => {
      setThemeWithFeedback(e.target.checked ? 'dark' : 'light');
    });

    document.getElementById('soundEffectsToggle')?.addEventListener('change', (e) => {
      if (!Sound) return;
      const enabled = Sound.setEnabled(e.target.checked);
      applySoundUI(enabled);
      UI.toast('Sound Effects', enabled ? 'UI & telemetry sounds enabled.' : 'Sound effects muted.', 'info', true);
    });

    document.querySelectorAll('[data-theme-select]').forEach((btn) => {
      btn.addEventListener('click', () => {
        setThemeWithFeedback(btn.getAttribute('data-theme-select'));
      });
    });

    document.getElementById('preferencesForm')?.addEventListener('submit', (e) => {
      e.preventDefault();
      Store.updatePreferences({
        distanceUnit: document.getElementById('prefDistanceUnit').value,
        currency: document.getElementById('prefCurrency').value,
        lowFuelThreshold: Number(document.getElementById('prefLowFuel').value) || 20,
        reminderLeadDays: Number(document.getElementById('prefReminderDays').value) || 14
      });
      renderAll();
      UI.toast('Preferences Saved', 'Fleet units, currency, and alert thresholds updated.', 'success');
    });

    document.getElementById('resetDemoDataBtn')?.addEventListener('click', () => {
      UI.confirm({
        title: 'Reset Demo Data',
        message: 'Restore all vehicles, drivers, maintenance logs, and notifications to their initial demo values? Your current theme setting will be preserved.',
        confirmLabel: 'Reset Data',
        onConfirm: () => {
          Store.resetDemoData();
          renderAll();
          UI.toast('Demo Data Restored', 'FleetPulse reset to default dataset.', 'info');
        }
      });
    });
  }

  function renderPreferencesForm() {
    const { preferences } = Store.getState();
    document.getElementById('prefDistanceUnit').value = preferences.distanceUnit;
    document.getElementById('prefCurrency').value = preferences.currency;
    document.getElementById('prefLowFuel').value = preferences.lowFuelThreshold;
    document.getElementById('prefReminderDays').value = preferences.reminderLeadDays;
  }

  /* ========================================================================
     Modals, Filters & Forms
     ======================================================================== */
  function bindModalsAndForms() {
    // Close modal buttons & backdrop clicks
    document.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', () => UI.closeModal(btn.getAttribute('data-close-modal')));
    });
    document.querySelectorAll('.modal-backdrop').forEach((backdrop) => {
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop && backdrop.id !== 'confirmModalBackdrop') {
          backdrop.classList.remove('open');
        }
      });
    });

    // Filters
    ['vehicleSearchInput', 'vehicleStatusFilter', 'vehicleFuelFilter'].forEach((id) => {
      document.getElementById(id)?.addEventListener('input', renderVehicles);
      document.getElementById(id)?.addEventListener('change', renderVehicles);
    });
    document.getElementById('resetVehicleFiltersBtn')?.addEventListener('click', () => {
      document.getElementById('vehicleSearchInput').value = '';
      document.getElementById('vehicleStatusFilter').value = 'all';
      document.getElementById('vehicleFuelFilter').value = 'all';
      renderVehicles();
    });

    ['driverSearchInput', 'driverAvailabilityFilter'].forEach((id) => {
      document.getElementById(id)?.addEventListener('input', renderDrivers);
      document.getElementById(id)?.addEventListener('change', renderDrivers);
    });

    document.getElementById('maintSearchInput')?.addEventListener('input', renderMaintenance);
    document.querySelectorAll('#maintTabPills .tab-pill').forEach((pill) => {
      pill.addEventListener('click', () => {
        document.querySelectorAll('#maintTabPills .tab-pill').forEach((p) => p.classList.remove('active'));
        pill.classList.add('active');
        maintTab = pill.getAttribute('data-tab');
        renderMaintenance();
      });
    });

    document.getElementById('reportRangeSelect')?.addEventListener('change', () => {
      renderReports();
      renderReportCharts();
    });
    document.getElementById('exportReportCsvBtn')?.addEventListener('click', exportReportCsv);

    // Open Add Triggers
    document.getElementById('openAddVehicleBtn')?.addEventListener('click', () => openVehicleModal());
    document.getElementById('dashAddVehicleBtn')?.addEventListener('click', () => openVehicleModal());
    document.getElementById('openAddDriverBtn')?.addEventListener('click', () => openDriverModal());
    document.getElementById('openScheduleMaintBtn')?.addEventListener('click', () => openMaintModal());
    document.getElementById('dashScheduleMaintBtn')?.addEventListener('click', () => openMaintModal());
    document.getElementById('logTripQuickBtn')?.addEventListener('click', openTripModal);

    // Fuel slider label sync
    const fuelSlider = document.getElementById('vehFuelLevel');
    fuelSlider?.addEventListener('input', () => {
      document.getElementById('vehFuelLevelLabel').textContent = fuelSlider.value;
    });

    // Vehicle Form Submit
    document.getElementById('vehicleForm')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const editId = document.getElementById('vehicleEditId').value || null;
      const payload = {
        name: document.getElementById('vehName').value.trim(),
        model: document.getElementById('vehModel').value.trim(),
        registration: document.getElementById('vehReg').value.trim().toUpperCase(),
        fuelType: document.getElementById('vehFuelType').value,
        status: document.getElementById('vehStatus').value,
        mileage: Number(document.getElementById('vehMileage').value) || 0,
        fuelLevel: Number(document.getElementById('vehFuelLevel').value) || 0
      };
      Store.saveVehicle(payload, editId);
      UI.closeModal('vehicleModalBackdrop');
      renderAll();
      UI.toast(editId ? 'Vehicle Updated' : 'Vehicle Added', `${payload.name} (${payload.registration}) saved.`, 'success');
    });

    // Driver Form Submit
    document.getElementById('driverForm')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const editId = document.getElementById('driverEditId').value || null;
      const safetyVal = Math.max(0, Math.min(100, Number(document.getElementById('drvSafetyScore').value ?? 100)));
      const tripsVal = Math.max(0, Number(document.getElementById('drvTripsCompleted').value || 0));
      const notesVal = document.getElementById('drvNotes').value.trim();
      const payload = {
        name: document.getElementById('drvName').value.trim(),
        phone: document.getElementById('drvPhone').value.trim(),
        email: document.getElementById('drvEmail').value.trim(),
        license: document.getElementById('drvLicense').value.trim().toUpperCase(),
        availability: document.getElementById('drvAvailability').value,
        assignedVehicleId: document.getElementById('drvVehicle').value || null,
        safetyScore: Number.isNaN(safetyVal) ? 100 : safetyVal,
        tripsCompleted: Number.isNaN(tripsVal) ? 0 : tripsVal
      };
      if (notesVal) {
        payload.lastActivity = notesVal;
      }
      Store.saveDriver(payload, editId);
      UI.closeModal('driverModalBackdrop');
      renderAll();
      UI.toast(editId ? 'Driver Updated' : 'Driver Added', `${payload.name} saved to roster.`, 'success');
    });

    // Assign Vehicle Form Submit
    document.getElementById('assignForm')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const driverId = document.getElementById('assignDriverId').value;
      const vehicleId = document.getElementById('assignVehicleSelect').value || null;
      Store.assignVehicleToDriver(driverId, vehicleId);
      UI.closeModal('assignModalBackdrop');
      renderAll();
      UI.toast('Assignment Updated', 'Driver vehicle assignment saved.', 'success');
    });

    // Maintenance Form Submit
    document.getElementById('maintForm')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const editId = document.getElementById('maintEditId').value || null;
      const payload = {
        vehicleId: document.getElementById('maintVehicleId').value,
        serviceType: document.getElementById('maintServiceType').value,
        scheduledDate: document.getElementById('maintDate').value,
        provider: document.getElementById('maintProvider').value.trim(),
        cost: Number(document.getElementById('maintCost').value) || 0,
        status: document.getElementById('maintStatus').value,
        notes: document.getElementById('maintNotes').value.trim()
      };
      Store.saveMaintenance(payload, editId);
      UI.closeModal('maintModalBackdrop');
      renderAll();
      UI.toast(editId ? 'Service Updated' : 'Service Scheduled', `${payload.serviceType} scheduled for ${payload.scheduledDate}.`, 'success');
    });

    // Trip Form Submit
    document.getElementById('tripForm')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const payload = {
        vehicleId: document.getElementById('tripVehicleId').value,
        driverId: document.getElementById('tripDriverId').value,
        route: document.getElementById('tripRoute').value.trim(),
        distance: Number(document.getElementById('tripDistance').value) || 10,
        status: document.getElementById('tripStatus').value
      };
      Store.addTrip(payload);
      UI.closeModal('tripModalBackdrop');
      renderAll();
      UI.toast('Trip Recorded', `${payload.route} logged.`, 'success');
    });

    // Profile Form Submit
    document.getElementById('profileForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const updated = {
        name: document.getElementById('profName').value.trim(),
        role: document.getElementById('profRole').value.trim(),
        email: document.getElementById('profEmail').value.trim()
      };
      const submitBtn = e.target.querySelector('button[type="submit"]');
      if (Auth?.isAuthenticated()) {
        setButtonBusy(submitBtn, true);
        const authRes = await Auth.updateCurrentUserProfile(updated);
        setButtonBusy(submitBtn, false);
        if (!authRes.ok) {
          UI.toast('Profile Update Failed', authRes.error, 'danger');
          return;
        }
      }
      Store.updateProfile(updated);
      UI.closeModal('profileModalBackdrop');
      renderHeaderProfile();
      UI.toast('Profile Updated', 'Account details saved.', 'success');
    });
  }

  function openVehicleModal(editId = null) {
    const form = document.getElementById('vehicleForm');
    form.reset();
    document.getElementById('vehicleEditId').value = editId || '';
    document.getElementById('vehicleModalTitle').textContent = editId ? 'Edit Vehicle' : 'Add New Vehicle';

    if (editId) {
      const v = Store.getState().vehicles.find((item) => item.id === editId);
      if (v) {
        document.getElementById('vehName').value = v.name;
        document.getElementById('vehModel').value = v.model;
        document.getElementById('vehReg').value = v.registration;
        document.getElementById('vehFuelType').value = v.fuelType;
        document.getElementById('vehStatus').value = v.status;
        document.getElementById('vehMileage').value = v.mileage;
        document.getElementById('vehFuelLevel').value = v.fuelLevel;
        document.getElementById('vehFuelLevelLabel').textContent = v.fuelLevel;
      }
    } else {
      document.getElementById('vehFuelLevel').value = 80;
      document.getElementById('vehFuelLevelLabel').textContent = '80';
    }
    UI.openModal('vehicleModalBackdrop');
  }

  function populateVehicleOptions(selectEl, includeUnassigned = false, selectedId = '') {
    const { vehicles } = Store.getState();
    let html = includeUnassigned ? '<option value="">Unassigned</option>' : '';
    html += vehicles
      .map((v) => `<option value="${v.id}" ${v.id === selectedId ? 'selected' : ''}>${UI.escapeHtml(v.name)} (${UI.escapeHtml(v.registration)})</option>`)
      .join('');
    selectEl.innerHTML = html;
  }

  function openDriverModal(editId = null) {
    const form = document.getElementById('driverForm');
    form.reset();
    document.getElementById('driverEditId').value = editId || '';
    document.getElementById('driverModalTitle').textContent = editId ? 'Edit Driver Details' : 'Add Driver';

    const vehSelect = document.getElementById('drvVehicle');
    if (editId) {
      const d = Store.getState().drivers.find((item) => item.id === editId);
      populateVehicleOptions(vehSelect, true, d?.assignedVehicleId || '');
      if (d) {
        document.getElementById('drvName').value = d.name || '';
        document.getElementById('drvPhone').value = d.phone || '';
        document.getElementById('drvEmail').value = d.email || '';
        document.getElementById('drvLicense').value = d.license || '';
        document.getElementById('drvAvailability').value = d.availability || 'Available';
        document.getElementById('drvSafetyScore').value = d.safetyScore ?? 100;
        document.getElementById('drvTripsCompleted').value = d.tripsCompleted ?? 0;
        document.getElementById('drvNotes').value = d.lastActivity || '';
      }
    } else {
      populateVehicleOptions(vehSelect, true, '');
      document.getElementById('drvSafetyScore').value = 100;
      document.getElementById('drvTripsCompleted').value = 0;
    }
    UI.openModal('driverModalBackdrop');
  }

  function openAssignModal(driverId) {
    const d = Store.getState().drivers.find((item) => item.id === driverId);
    if (!d) return;
    document.getElementById('assignDriverId').value = d.id;
    document.getElementById('assignDriverName').textContent = d.name;
    populateVehicleOptions(document.getElementById('assignVehicleSelect'), true, d.assignedVehicleId || '');
    UI.openModal('assignModalBackdrop');
  }

  function openMaintModal(editId = null) {
    const form = document.getElementById('maintForm');
    form.reset();
    document.getElementById('maintEditId').value = editId || '';
    document.getElementById('maintModalTitle').textContent = editId ? 'Edit Maintenance Record' : 'Schedule Vehicle Servicing';

    const vehSelect = document.getElementById('maintVehicleId');
    if (editId) {
      const m = Store.getState().maintenance.find((item) => item.id === editId);
      populateVehicleOptions(vehSelect, false, m?.vehicleId || '');
      if (m) {
        document.getElementById('maintServiceType').value = m.serviceType;
        document.getElementById('maintDate').value = m.scheduledDate;
        document.getElementById('maintProvider').value = m.provider;
        document.getElementById('maintCost').value = m.cost;
        document.getElementById('maintStatus').value = m.status;
        document.getElementById('maintNotes').value = m.notes || '';
      }
    } else {
      populateVehicleOptions(vehSelect, false);
      const tomorrow = new Date();
      tomorrow.setDate(tomorrow.getDate() + 3);
      document.getElementById('maintDate').value = tomorrow.toISOString().split('T')[0];
    }
    UI.openModal('maintModalBackdrop');
  }

  function openTripModal() {
    const { vehicles, drivers } = Store.getState();
    if (!vehicles.length || !drivers.length) {
      UI.toast('Cannot Log Trip', 'Add at least one vehicle and one driver first.', 'warning');
      return;
    }
    document.getElementById('tripForm').reset();
    populateVehicleOptions(document.getElementById('tripVehicleId'), false);
    document.getElementById('tripDriverId').innerHTML = drivers
      .map((d) => `<option value="${d.id}">${UI.escapeHtml(d.name)} (${UI.escapeHtml(d.availability)})</option>`)
      .join('');
    UI.openModal('tripModalBackdrop');
  }
})();
