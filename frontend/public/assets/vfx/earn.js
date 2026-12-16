(function () {
  'use strict';
  var csrf = (document.querySelector('meta[name="csrf-token"]') || {}).content || '';
  function $(s) { return document.querySelector(s); }
  var toastEl = $('#toast'), tt;
  function toast(msg, ok) {
    toastEl.textContent = msg; toastEl.className = 'toast show ' + (ok ? 'ok' : 'err');
    clearTimeout(tt); tt = setTimeout(function () { toastEl.className = 'toast'; }, 3800);
  }
  function post(url, body) {
    return fetch(url, { method: 'POST', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json', 'X-XSRF-TOKEN': csrf },
      body: JSON.stringify(body || {}) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { j.__ok = r.ok; return j; }); });
  }
  function setCoins(n) { if (typeof n === 'number') { $('#coins').textContent = n; $('#coins2').textContent = n; } }
  function busy(b, on) { b.disabled = on; b.classList.toggle('loading', on); }
  function msg(j) { return j.message || (j.errors && j.errors[0] && j.errors[0].detail) || 'Something went wrong.'; }

  var d = $('#btnDaily');
  if (d) d.addEventListener('click', function () {
    busy(d, true);
    post('/api/vfx/daily').then(function (j) {
      toast(msg(j), j.__ok); setCoins(j.coins);
      if (j.__ok) { $('#dailyLabel').textContent = 'Claimed today ✓'; $('#streak').textContent = j.streak + '🔥'; d.disabled = true; busy(d, false); d.disabled = true; }
      else busy(d, false);
    }).catch(function () { busy(d, false); toast('Network error.', false); });
  });

  var cp = $('#btnCopy');
  if (cp) cp.addEventListener('click', function () {
    var i = $('#refLink'); i.select();
    (navigator.clipboard ? navigator.clipboard.writeText(i.value) : Promise.resolve(document.execCommand('copy')))
      .then(function () { toast('Referral link copied!', true); });
  });

  var wo = $('#btnWaOpen'), wc = $('#btnWaClaim');
  if (wo && wc) {
    var wait = Number(wc.dataset.wait || 20), timer;
    wo.addEventListener('click', function () {
      post('/api/vfx/whatsapp/start');
      wc.disabled = true; var left = wait;
      clearInterval(timer);
      timer = setInterval(function () {
        left--; $('#waLabel').textContent = left > 0 ? 'Claim in ' + left + 's' : 'Claim';
        if (left <= 0) { clearInterval(timer); wc.disabled = false; }
      }, 1000);
      $('#waLabel').textContent = 'Claim in ' + left + 's';
    });
    wc.addEventListener('click', function () {
      busy(wc, true);
      post('/api/vfx/whatsapp/claim').then(function (j) {
        toast(msg(j), j.__ok); setCoins(j.coins); busy(wc, false);
        if (j.__ok) setTimeout(function () { location.reload(); }, 1200);
      });
    });
  }

  var cr = $('#btnCreate');
  if (cr) cr.addEventListener('click', function () {
    var plan = document.querySelector('input[name="plan"]:checked');
    busy(cr, true);
    post('/api/vfx/servers', { name: $('#srvName').value, plan_id: plan ? plan.value : '', egg_id: $('#srvEgg').value })
      .then(function (j) {
        busy(cr, false); toast(msg(j), j.__ok); setCoins(j.coins);
        if (j.__ok && j.identifier) setTimeout(function () { location.href = '/server/' + j.identifier; }, 1200);
      }).catch(function () { busy(cr, false); toast('Network error.', false); });
  });
})();
