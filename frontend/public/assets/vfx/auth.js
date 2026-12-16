/* VFX PANEL — auth form controller (VFX STUDIO). No dependencies. */
(function () {
  'use strict';
  var csrf = (document.querySelector('meta[name="csrf-token"]') || {}).content || '';

  function $(s, r) { return (r || document).querySelector(s); }
  function show(el, type, msg) {
    if (!el) return;
    el.className = 'alert show ' + type;
    el.textContent = msg;
  }
  function hide(el) { if (el) el.className = 'alert'; }

  function post(url, body) {
    return fetch(url, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json', 'X-XSRF-TOKEN': csrf },
      body: JSON.stringify(body)
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) { return { ok: r.ok, status: r.status, json: j }; });
    });
  }
  function errText(res) {
    var j = res.json || {};
    if (j.errors && j.errors[0] && j.errors[0].detail) return j.errors[0].detail;
    if (res.status === 419) return 'Session expired. Reload the page and try again.';
    if (res.status === 429) return 'Too many attempts. Please wait a minute and try again.';
    return 'Something went wrong (' + res.status + '). Please try again.';
  }
  function busy(btn, on) { btn.disabled = on; btn.classList.toggle('loading', on); }

  // show / hide password
  document.querySelectorAll('.toggle-pw').forEach(function (b) {
    b.addEventListener('click', function () {
      var i = b.parentElement.querySelector('input');
      i.type = i.type === 'password' ? 'text' : 'password';
    });
  });

  // password strength meter
  var pw = $('#password'), meter = $('#meter i'), hint = $('#pwhint');
  if (pw && meter) {
    pw.addEventListener('input', function () {
      var v = pw.value, s = 0;
      if (v.length >= 8) s++;
      if (/[a-z]/.test(v) && /[A-Z]/.test(v)) s++;
      if (/\d/.test(v)) s++;
      if (/[^A-Za-z0-9]/.test(v) || v.length >= 14) s++;
      var cols = ['#ff5d7a', '#ff9f5d', '#f5d35d', '#3ddc97', '#3ddc97'];
      var names = ['Too short', 'Weak', 'Okay', 'Strong', 'Excellent'];
      meter.style.width = (v ? Math.max(1, s) * 25 : 0) + '%';
      meter.style.background = cols[s];
      if (hint) hint.textContent = v ? names[s] : 'Use 8+ characters with letters and numbers.';
    });
  }

  // LOGIN
  var login = $('#loginForm');
  if (login) {
    var alertEl = $('#alert'), btn = $('#submitBtn'), token = '';
    var step1 = $('#step1'), step2 = $('#step2');
    login.addEventListener('submit', function (e) {
      e.preventDefault(); hide(alertEl); busy(btn, true);
      var twofa = step2.classList.contains('show');
      var p = twofa
        ? post('/auth/login/checkpoint', (function () {
            var code = $('#code').value.trim();
            var o = { confirmation_token: token };
            if (/^\d{6}$/.test(code)) o.authentication_code = code; else o.recovery_token = code;
            return o;
          })())
        : post('/auth/login', { user: $('#user').value.trim(), password: $('#password').value });
      p.then(function (res) {
        if (!res.ok) { busy(btn, false); show(alertEl, 'err', errText(res)); return; }
        var d = (res.json && res.json.data) || {};
        if (d.complete === false && d.confirmation_token) {
          token = d.confirmation_token;
          step1.classList.remove('show'); step2.classList.add('show');
          busy(btn, false); $('#btnLabel').textContent = 'Verify & Sign in';
          setTimeout(function () { $('#code').focus(); }, 50);
          return;
        }
        show(alertEl, 'ok', 'Welcome back! Redirecting…');
        window.location.href = d.intended || '/';
      }).catch(function () { busy(btn, false); show(alertEl, 'err', 'Network error. Check your connection.'); });
    });
  }

  // REGISTER
  var reg = $('#registerForm');
  if (reg) {
    var ra = $('#alert'), rb = $('#submitBtn');
    reg.addEventListener('submit', function (e) {
      e.preventDefault(); hide(ra);
      if ($('#password').value !== $('#password_confirmation').value) { show(ra, 'err', 'Passwords do not match.'); return; }
      busy(rb, true);
      post('/auth/register', {
        name_first: $('#name_first').value.trim(), name_last: $('#name_last').value.trim(),
        username: $('#username').value.trim(), email: $('#email').value.trim(),
        password: $('#password').value, password_confirmation: $('#password_confirmation').value,
        website: $('#website').value, ref: ($('#ref') || {}).value || ''
      }).then(function (res) {
        if (!res.ok) { busy(rb, false); show(ra, 'err', errText(res)); return; }
        show(ra, 'ok', 'Account created! Redirecting to your dashboard…');
        window.location.href = ((res.json && res.json.data) || {}).intended || '/';
      }).catch(function () { busy(rb, false); show(ra, 'err', 'Network error. Check your connection.'); });
    });
  }
})();
