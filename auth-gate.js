/* BoomJay login gate + local accounts + admin panel.
 *
 * Loaded before the app bundle. The app only starts once a valid account is
 * signed in, and the Base44 SDK auth calls are pointed at this local session so
 * the app sees the signed-in user (with free VIP/PRO for the two admin accounts).
 */
(function () {
  'use strict';

  var ACCOUNTS_KEY = 'boomboard_accounts_v1';
  var SESSION_KEY = 'boomboard_session_v1';
  var TOKEN_KEY = 'base44_access_token';
  var APP_SCRIPT = '/web.js';

  var BUILTIN = [
    {
      id: 'bb-jayden',
      username: 'Jayden',
      password: 'Jay123',
      email: 'jayden@boomjay.app',
      role: 'admin',
      pro: true
    },
    {
      id: 'bb-abraham',
      username: 'Abraham',
      password: 'A1033710337',
      email: 'abraham@boomjay.app',
      role: 'admin',
      owner: true,
      pro: true
    }
  ];

  function readAdded() {
    try {
      var list = JSON.parse(localStorage.getItem(ACCOUNTS_KEY) || '[]');
      return Array.isArray(list) ? list : [];
    } catch (e) {
      return [];
    }
  }

  function saveAdded(list) {
    try {
      localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(list));
    } catch (e) {}
  }

  function accounts() {
    return BUILTIN.concat(readAdded());
  }

  function findAccount(identifier) {
    var name = String(identifier || '').trim().toLowerCase();
    var all = accounts();
    for (var i = 0; i < all.length; i++) {
      if (
        String(all[i].username || '').toLowerCase() === name ||
        String(all[i].email || '').toLowerCase() === name
      ) {
        return all[i];
      }
    }
    return null;
  }

  var memorySession = null;

  function session() {
    if (memorySession) return memorySession;
    try {
      var user = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null');
      return user && user.id ? user : null;
    } catch (e) {
      return null;
    }
  }

  function saveSession(user) {
    memorySession = user;
    try {
      localStorage.setItem(SESSION_KEY, JSON.stringify(user));
      localStorage.setItem(TOKEN_KEY, 'bb-local-' + user.id);
    } catch (e) {}
  }

  function clearSession() {
    memorySession = null;
    try {
      localStorage.removeItem(SESSION_KEY);
      localStorage.removeItem(TOKEN_KEY);
    } catch (e) {}
  }

  function login(username, password) {
    var account = findAccount(username);
    if (!account || account.password !== String(password || '').trim()) {
      return { ok: false, error: 'Invalid username or password.' };
    }
    var user = {
      id: account.id,
      email: account.email,
      full_name: account.username,
      role: account.role || 'user',
      pro: !!account.pro,
      username: account.username
    };
    saveSession(user);
    return { ok: true, user: user };
  }

  function slugify(name) {
    return String(name)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
  }

  function addAccount(username, password, vip) {
    var name = String(username || '').trim();
    var pass = String(password || '');
    if (name.length < 2) return { ok: false, error: 'Username must be at least 2 characters.' };
    if (!/^[A-Za-z0-9._-]+$/.test(name)) return { ok: false, error: 'Username can only use letters, numbers, dot, dash and underscore.' };
    if (pass.length < 3) return { ok: false, error: 'Password must be at least 3 characters.' };
    if (findAccount(name)) return { ok: false, error: 'That username is already taken.' };
    var slug = slugify(name) || 'player';
    var account = {
      id: 'bb-user-' + slug + '-' + Date.now().toString(36),
      username: name,
      password: pass,
      email: slug + '@boomjay.app',
      role: 'user',
      pro: !!vip
    };
    var list = readAdded();
    list.push(account);
    saveAdded(list);
    return { ok: true, account: account };
  }

  function removeAccount(id) {
    var list = readAdded().filter(function (account) {
      return account.id !== id;
    });
    saveAdded(list);
    var current = session();
    if (current && current.id === id) clearSession();
  }

  function isAdmin(user) {
    return !!user && user.role === 'admin';
  }

  /* Abraham owns the site; Jayden is an admin without sound or ad powers. */
  function isOwner(user) {
    return !!user && user.id === 'bb-abraham';
  }

  /* Regular users keep control of their own uploads; admin powers belong to the owner. */
  function canModifySounds(user) {
    if (!user) return false;
    return user.role === 'admin' ? isOwner(user) : true;
  }

  function canManageAds(user) {
    return isOwner(user);
  }

  /* The Tab Cloak & Panic tools are owner-only, and only for these two accounts. */
  function canUseTabCloak(user) {
    return !!user && (user.id === 'bb-abraham' || user.id === 'bb-jayden');
  }

  /* Point the app's SDK auth at this local session. */
  function install(auth) {
    if (!auth || auth.__bbLocalAuth) return;
    auth.__bbLocalAuth = true;

    auth.isAuthenticated = function () {
      return Promise.resolve(!!session());
    };

    auth.me = function () {
      var user = session();
      if (user) return Promise.resolve(user);
      var error = new Error('Not authenticated');
      error.status = 401;
      return Promise.reject(error);
    };

    auth.updateMe = function (patch) {
      var user = session();
      if (!user) return Promise.reject(new Error('Not authenticated'));
      var next = Object.assign({}, user, patch || {});
      saveSession(next);
      return Promise.resolve(next);
    };

    auth.logout = function () {
      clearSession();
      window.location.reload();
      return Promise.resolve();
    };

    auth.redirectToLogin = function () {
      clearSession();
      window.location.reload();
    };
  }

  var appLoading = false;

  function loadApp() {
    var user = session();
    if (!user || appLoading) return;
    appLoading = true;
    try {
      if (!localStorage.getItem(TOKEN_KEY)) {
        localStorage.setItem(TOKEN_KEY, 'bb-local-' + user.id);
      }
    } catch (e) {}
    var root = document.getElementById('root');
    if (root) root.innerHTML = '';
    var script = document.createElement('script');
    script.type = 'module';
    script.src = APP_SCRIPT;
    script.onerror = function () {
      appLoading = false;
      var box = document.getElementById('root');
      if (box) {
        box.innerHTML =
          '<div class="bb-gate"><div class="bb-gate__card">' +
          '<div class="bb-gate__brand">BOOMJAY</div>' +
          '<p class="bb-gate__tagline">The app could not load. Check your connection and reload the page.</p>' +
          '</div></div>';
      }
    };
    document.body.appendChild(script);
    mountAdminLauncher(user);
  }

  function renderLogin() {
    var root = document.getElementById('root');
    if (!root) return;
    root.innerHTML =
      '<div class="bb-gate">' +
      '  <div class="bb-gate__card">' +
      '    <div class="bb-gate__brand">BOOMJAY</div>' +
      '    <p class="bb-gate__tagline">Log in to play the sounds</p>' +
      '    <form id="bb-login-form" autocomplete="off">' +
      '      <label class="bb-gate__label" for="bb-username">Username</label>' +
      '      <input class="bb-gate__field" id="bb-username" name="username" type="text" autocomplete="username" autocapitalize="none" required>' +
      '      <label class="bb-gate__label" for="bb-password">Password</label>' +
      '      <input class="bb-gate__field" id="bb-password" name="password" type="password" autocomplete="current-password" required>' +
      '      <div class="bb-gate__error" id="bb-login-error"></div>' +
      '      <button class="bb-gate__submit" type="submit">Log in</button>' +
      '    </form>' +
      '    <p class="bb-gate__note">Accounts are handed out by the BoomJay admins.</p>' +
      '  </div>' +
      '</div>';

    var form = document.getElementById('bb-login-form');
    var error = document.getElementById('bb-login-error');
    var button = form.querySelector('button[type="submit"]');
    form.addEventListener('submit', function (event) {
      event.preventDefault();
      var username = document.getElementById('bb-username').value;
      var password = document.getElementById('bb-password').value;
      var result;
      try {
        result = login(username, password);
      } catch (e) {
        result = { ok: false, error: 'Could not sign in. Reload the page and try again.' };
      }
      if (!result.ok) {
        error.textContent = result.error;
        error.className = 'bb-gate__error bb-gate__error--visible';
        return;
      }
      error.className = 'bb-gate__error';
      button.disabled = true;
      button.textContent = 'Loading sounds…';
      loadApp();
    });
  }

  /* ---------- Admin panel ---------- */

  function esc(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function renderAdminList() {
    var list = document.getElementById('bb-admin-list');
    if (!list) return;
    var all = accounts();
    list.innerHTML = all
      .map(function (account) {
        var badges =
          (account.pro ? '<span class="bb-admin__badge bb-admin__badge--vip">VIP</span>' : '') +
          (account.role === 'admin' ? '<span class="bb-admin__badge bb-admin__badge--admin">Admin</span>' : '') +
          (account.builtin !== false && BUILTIN.some(function (b) { return b.id === account.id; })
            ? '<span class="bb-admin__badge bb-admin__badge--builtin">Fixed</span>'
            : '');
        var deleteButton = BUILTIN.some(function (b) { return b.id === account.id; })
          ? ''
          : '<button class="bb-admin__delete" type="button" data-remove="' + esc(account.id) + '">Remove</button>';
        return (
          '<div class="bb-admin__row">' +
          '  <div class="bb-admin__who">' +
          '    <div class="bb-admin__name">' + esc(account.username) + '</div>' +
          '    <div class="bb-admin__email">' + esc(account.email) + '</div>' +
          '  </div>' +
          '  <div class="bb-admin__badges">' + badges + deleteButton + '</div>' +
          '</div>'
        );
      })
      .join('');

    Array.prototype.forEach.call(list.querySelectorAll('[data-remove]'), function (button) {
      button.addEventListener('click', function () {
        removeAccount(button.getAttribute('data-remove'));
        renderAdminList();
        showAdminMessage('Account removed.', 'ok');
      });
    });
  }

  function showAdminMessage(text, kind) {
    var message = document.getElementById('bb-admin-msg');
    if (!message) return;
    message.textContent = text;
    message.className = 'bb-admin__msg ' + (kind === 'ok' ? 'bb-admin__msg--ok' : 'bb-admin__msg--error');
  }

  function openAdminPanel() {
    var current = session();
    if (!isAdmin(current)) return;
    if (document.getElementById('bb-admin-panel')) return;

    var panel = document.createElement('div');
    panel.className = 'bb-admin';
    panel.id = 'bb-admin-panel';
    panel.innerHTML =
      '<div class="bb-admin__card" role="dialog" aria-modal="true" aria-label="Admin panel">' +
      '  <div class="bb-admin__head">' +
      '    <div>' +
      '      <h2 class="bb-admin__title">Admin Panel</h2>' +
      '      <p class="bb-admin__subtitle">Create accounts so people can log in and play sounds.</p>' +
      '    </div>' +
      '    <button class="bb-admin__close" type="button" aria-label="Close">&times;</button>' +
      '  </div>' +
      '  <div class="bb-admin__body">' +
      '    <form class="bb-admin__form" id="bb-admin-form" autocomplete="off">' +
      '      <input class="bb-gate__field" id="bb-new-username" placeholder="Username" required>' +
      '      <input class="bb-gate__field" id="bb-new-password" placeholder="Password" required>' +
      '      <label class="bb-admin__check"><input type="checkbox" id="bb-new-vip"> Give this account free VIP</label>' +
      '      <button class="bb-gate__submit bb-admin__wide" type="submit">Add account</button>' +
      '      <div class="bb-admin__msg" id="bb-admin-msg"></div>' +
      '    </form>' +
      '    <p class="bb-admin__section">Accounts</p>' +
      '    <div class="bb-admin__list" id="bb-admin-list"></div>' +
      '    <p class="bb-admin__foot">Jayden and Abraham always have VIP and admin access. Added accounts are saved in this browser.</p>' +
      '  </div>' +
      '</div>';

    document.body.appendChild(panel);
    renderAdminList();

    panel.querySelector('.bb-admin__close').addEventListener('click', function () {
      panel.remove();
    });
    panel.addEventListener('click', function (event) {
      if (event.target === panel) panel.remove();
    });
    document.addEventListener('keydown', function onKey(event) {
      if (event.key === 'Escape') {
        panel.remove();
        document.removeEventListener('keydown', onKey);
      }
    });

    document.getElementById('bb-admin-form').addEventListener('submit', function (event) {
      event.preventDefault();
      var username = document.getElementById('bb-new-username').value;
      var password = document.getElementById('bb-new-password').value;
      var vip = document.getElementById('bb-new-vip').checked;
      var result = addAccount(username, password, vip);
      if (!result.ok) {
        showAdminMessage(result.error, 'error');
        return;
      }
      document.getElementById('bb-admin-form').reset();
      renderAdminList();
      showAdminMessage('Account "' + result.account.username + '" added. They can log in now.', 'ok');
    });
  }

  function mountAdminLauncher(user) {
    if (!isAdmin(user) || document.getElementById('bb-admin-launch')) return;
    var button = document.createElement('button');
    button.type = 'button';
    button.id = 'bb-admin-launch';
    button.className = 'bb-admin-launch';
    button.innerHTML =
      '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="vertical-align:-2px"><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/></svg> Admin';
    button.title = 'Manage accounts';
    button.addEventListener('click', openAdminPanel);
    document.body.appendChild(button);
  }

  window.__bbAuth = {
    install: install,
    login: login,
    logout: function () {
      clearSession();
      window.location.reload();
    },
    session: session,
    accounts: accounts,
    isOwner: isOwner,
    canModifySounds: canModifySounds,
    canManageAds: canManageAds,
    canUseTabCloak: canUseTabCloak
  };

  window.__bbAdmin = {
    open: openAdminPanel,
    addAccount: addAccount,
    removeAccount: removeAccount
  };

  function boot() {
    if (session()) loadApp();
    else renderLogin();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
