// Install gate: on phones the app must be added to the Home Screen first.
// - Already running as an installed app (standalone) -> nothing happens.
// - Android Chrome/Edge: one-tap "Install app" (beforeinstallprompt).
// - iPhone Safari / Chrome: step-by-step "Share -> Add to Home Screen" with a pointer.
// - Instagram / TikTok / Facebook in-app browsers can't install: "Open in Safari/Chrome".
// Testing bypass: add ?web=1 to the URL once (remembered on that device).
(function () {
  var standalone = window.matchMedia('(display-mode: standalone)').matches || window.matchMedia('(display-mode: fullscreen)').matches || window.navigator.standalone === true;
  try {
    if (/[?&]web=1\b/.test(location.search)) localStorage.setItem('coach.webok', '1');
  } catch (e) {}
  var bypass = false;
  try { bypass = localStorage.getItem('coach.webok') === '1'; } catch (e) {}
  var ua = navigator.userAgent || '';
  var ios = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  var android = /Android/.test(ua);
  var phone = ios || android || window.matchMedia('(pointer: coarse)').matches;
  if (standalone || bypass || !phone) return;

  document.documentElement.classList.add('install-gated');
  // Modal sheets (welcome etc.) sit in the browser's top layer and would cover the gate.
  if (window.HTMLDialogElement) HTMLDialogElement.prototype.showModal = function () {};
  var inApp = /Instagram|FBAN|FBAV|FB_IAB|TikTok|musical_ly|Bytedance|Snapchat|Line\/|Twitter|LinkedInApp|Pinterest|GSA\//.test(ua);
  var iosChrome = ios && /CriOS|FxiOS|EdgiOS/.test(ua);
  var deferred = null;
  var root;

  var SHARE = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12"/><path d="M7 8l5-5 5 5"/><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/></svg>';
  var PLUS = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3" y="3" width="18" height="18" rx="5"/><path d="M12 8v8M8 12h8"/></svg>';
  var DOTS = '<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><circle cx="12" cy="5" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="12" cy="19" r="2"/></svg>';

  function shell(body) {
    return '<div class="ig-card">' +
      '<img class="ig-icon" src="apple-touch-icon.png" alt="">' +
      '<small class="ig-kicker">AI Calisthenics Coach</small>' +
      body + '</div>';
  }
  function steps(list) {
    return '<ol class="ig-steps">' + list.map(function (s, i) {
      return '<li><span class="ig-n">' + (i + 1) + '</span><span class="ig-t">' + s[1] + '</span><span class="ig-i">' + (s[0] || '') + '</span></li>';
    }).join('') + '</ol>';
  }
  var WHY = '<p class="ig-why">Full screen · faster · camera and voice coach work best · works offline</p>';

  function render() {
    var html, pointer = '';
    if (inApp) {
      html = shell('<h1>Open in your browser</h1><p class="ig-sub">This app can’t be installed from inside Instagram, TikTok or Facebook.</p>' +
        steps([[DOTS, 'Tap the <b>•••</b> menu (top right)'], ['', 'Choose <b>Open in ' + (ios ? 'Safari' : 'Chrome') + '</b>'], ['', 'Then add it to your Home Screen']]) +
        '<button class="ig-btn" data-ig="copy">Copy link</button>');
      pointer = '<div class="ig-pointer top">↑</div>';
    } else if (ios) {
      html = shell('<h1>Install the app</h1><p class="ig-sub">Add Coach to your Home Screen. It takes 5 seconds.</p>' +
        steps([[SHARE, iosChrome ? 'Tap <b>Share</b> at the top right' : 'Tap <b>Share</b> at the bottom (newer iPhones: tap <b>•••</b> first)'], [PLUS, 'Scroll down, tap <b>Add to Home Screen</b>'], ['', 'Tap <b>Add</b>, then open <b>Coach</b> from your Home Screen']]) + WHY);
      pointer = '<div class="ig-pointer ' + (iosChrome ? 'top' : 'bottom') + '">' + (iosChrome ? '↑' : '↓') + '</div>';
    } else if (deferred) {
      html = shell('<h1>Install the app</h1><p class="ig-sub">One tap. It goes on your Home Screen like any other app.</p>' +
        '<button class="ig-btn" data-ig="install">Install app</button>' + WHY);
    } else {
      html = shell('<h1>Install the app</h1><p class="ig-sub">Add Coach to your Home Screen. It takes 5 seconds.</p>' +
        steps([[DOTS, 'Tap the <b>⋮</b> menu (top right)'], [PLUS, 'Tap <b>Install app</b> or <b>Add to Home screen</b>'], ['', 'Open <b>Coach</b> from your Home Screen']]) + WHY);
      pointer = '<div class="ig-pointer top">↑</div>';
    }
    root.innerHTML = html + pointer;
  }

  function done() {
    root.innerHTML = shell('<h1>Installed ✓</h1><p class="ig-sub">Open <b>Coach</b> from your Home Screen to start training.</p>' +
      steps([['', 'Go to your Home Screen'], ['', 'Tap the gold <b>Coach</b> icon']]));
  }

  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    deferred = e;
    if (root) render();
  });
  window.addEventListener('appinstalled', function () { if (root) done(); });

  function mount() {
    root = document.createElement('div');
    root.className = 'install-gate';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    document.body.appendChild(root);
    render();
    root.addEventListener('click', function (e) {
      var a = e.target.closest('[data-ig]');
      if (!a) return;
      if (a.dataset.ig === 'install' && deferred) {
        deferred.prompt();
        deferred.userChoice.then(function (r) {
          deferred = null;
          if (r.outcome === 'accepted') done(); else render();
        });
      }
      if (a.dataset.ig === 'copy') {
        var url = location.origin + location.pathname;
        (navigator.clipboard ? navigator.clipboard.writeText(url) : Promise.reject()).then(function () { a.textContent = 'Link copied ✓'; }, function () { a.textContent = url; });
      }
    });
  }
  if (document.body) mount(); else document.addEventListener('DOMContentLoaded', mount);
})();
