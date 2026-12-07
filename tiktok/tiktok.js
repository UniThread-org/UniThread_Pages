/* Strumento interno "Post to TikTok" (5/12/2026).
   Login Kit (user.info.basic) + Content Posting API (video.publish post diretto, video.upload bozza).
   Il segreto dell'app TikTok resta nella Edge Function tiktok-pubblica: qui passa solo il codice OAuth. */
(function () {
  'use strict';
  var BACKEND = 'https://ubceumtnggycthxolbhs.supabase.co/functions/v1/tiktok-pubblica'; // staging (sandbox TikTok)
  var REDIRECT = location.origin + '/tiktok/';
  var MUSICA = 'https://www.tiktok.com/legal/page/global/music-usage-confirmation/en';
  var BRANDED = 'https://www.tiktok.com/legal/page/global/bc-policy/en';
  var ETICHETTE = { PUBLIC_TO_EVERYONE: 'Everyone', MUTUAL_FOLLOW_FRIENDS: 'Friends', FOLLOWER_OF_CREATOR: 'Followers', SELF_ONLY: 'Only me' };
  var MAX_BYTE = 60 * 1024 * 1024;

  var $ = function (id) { return document.getElementById(id); };
  Array.prototype.forEach.call(document.querySelectorAll('.tt-avatar'), function (img) {
    img.addEventListener('load', function () { img.classList.add('pronto'); });
  });
  var creatore = null, file = null, durata = 0, urlAnteprima = null, inCorso = false;

  function token() {
    var t = sessionStorage.getItem('tt_token'), s = Number(sessionStorage.getItem('tt_scade') || 0);
    if (t && Date.now() < s) return t;
    sessionStorage.removeItem('tt_token');
    return null;
  }

  function chiama(corpo) {
    var h = { 'Content-Type': 'application/json' };
    var t = token(); if (t) h['x-tiktok-token'] = t;
    return fetch(BACKEND, { method: 'POST', headers: h, body: JSON.stringify(corpo) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { d._status = r.status; return d; }); });
  }

  function erroreTikTok(d) {
    if (d.error && typeof d.error === 'string') return d.error;
    if (d.error && d.error.code && d.error.code !== 'ok') return d.error.message || d.error.code;
    if (d._status >= 400) return 'Request failed (' + d._status + ').';
    return null;
  }

  function casuale() {
    var a = new Uint8Array(16); crypto.getRandomValues(a);
    return Array.prototype.map.call(a, function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
  }

  // ---------- 1. Login Kit ----------
  $('btn-accedi').addEventListener('click', function () {
    var b = this; b.disabled = true;
    chiama({ azione: 'config' }).then(function (c) {
      if (!c.client_key) { alertInline('sez-accesso', erroreTikTok(c) || 'TikTok is not configured yet.'); b.disabled = false; return; }
      var state = casuale();
      sessionStorage.setItem('tt_state', state);
      location.href = 'https://www.tiktok.com/v2/auth/authorize/?' + new URLSearchParams({
        client_key: c.client_key, scope: c.scope, response_type: 'code', redirect_uri: REDIRECT, state: state
      }).toString();
    }).catch(function () { alertInline('sez-accesso', 'Network error, try again.'); b.disabled = false; });
  });

  $('btn-esci').addEventListener('click', function () {
    sessionStorage.removeItem('tt_token'); sessionStorage.removeItem('tt_scade');
    location.replace(REDIRECT);
  });

  function alertInline(sezione, testo) {
    var p = $(sezione).querySelector('.tt-errore-inline');
    if (!p) { p = document.createElement('p'); p.className = 'tt-avviso tt-errore-inline'; $(sezione).appendChild(p); }
    p.textContent = testo;
  }

  function ritornoOAuth() {
    var q = new URLSearchParams(location.search);
    if (!q.has('code') && !q.has('error')) return Promise.resolve();
    history.replaceState(null, '', REDIRECT);
    if (q.get('error')) { alertInline('sez-accesso', 'TikTok login cancelled: ' + (q.get('error_description') || q.get('error'))); return Promise.resolve(); }
    if (q.get('state') !== sessionStorage.getItem('tt_state')) { alertInline('sez-accesso', 'Login check failed (state mismatch). Try again.'); return Promise.resolve(); }
    sessionStorage.removeItem('tt_state');
    return chiama({ azione: 'token', code: q.get('code'), redirect_uri: REDIRECT }).then(function (d) {
      if (!d.access_token) { alertInline('sez-accesso', erroreTikTok(d) || 'Login failed.'); return; }
      sessionStorage.setItem('tt_token', d.access_token);
      sessionStorage.setItem('tt_scade', String(Date.now() + (Number(d.expires_in) || 3600) * 1000 - 60000));
    });
  }

  // ---------- Account (user.info.basic) ----------
  function caricaAccount() {
    return chiama({ azione: 'utente' }).then(function (d) {
      var e = erroreTikTok(d);
      if (e) { sessionStorage.removeItem('tt_token'); alertInline('sez-accesso', e); return false; }
      var u = (d.data && d.data.user) || {};
      $('acc-nome').textContent = u.display_name || 'TikTok user';
      if (u.avatar_url) $('acc-avatar').src = u.avatar_url;
      $('sez-accesso').classList.add('nascosto');
      $('sez-account').classList.remove('nascosto');
      return true;
    });
  }

  // ---------- 2. Creator info (aggiornata ogni volta che si apre la composizione) ----------
  function caricaCreatore() {
    return chiama({ azione: 'creatore' }).then(function (d) {
      $('sez-post').classList.remove('nascosto');
      var e = erroreTikTok(d);
      if (e) {
        $('cr-blocco').textContent = (d.error && d.error.code === 'spam_risk_too_many_posts')
          ? 'This account has reached its posting limit for now. Please try again later.'
          : 'TikTok says this account cannot post right now (' + e + '). Please try again later.';
        $('cr-blocco').classList.remove('nascosto');
        creatore = null; aggiorna(); return;
      }
      creatore = d.data || {};
      $('cr-nome').textContent = (creatore.creator_nickname || '') + (creatore.creator_username ? ' (@' + creatore.creator_username + ')' : '');
      if (creatore.creator_avatar_url) $('cr-avatar').src = creatore.creator_avatar_url;
      var sel = $('privacy');
      (creatore.privacy_level_options || []).forEach(function (v) {
        var o = document.createElement('option'); o.value = v; o.textContent = ETICHETTE[v] || v; sel.appendChild(o);
      });
      [['c-commenti', creatore.comment_disabled, 'Comments'], ['c-duet', creatore.duet_disabled, 'Duet'], ['c-stitch', creatore.stitch_disabled, 'Stitch']].forEach(function (x) {
        if (x[1]) { var c = $(x[0]); c.checked = false; c.disabled = true; c.parentNode.classList.add('spento'); c.parentNode.title = x[2] + ' are turned off in this account\'s TikTok settings.'; }
      });
      aggiorna();
    });
  }

  // ---------- Video e anteprima ----------
  $('file').addEventListener('change', function () {
    var f = this.files && this.files[0];
    $('err-video').textContent = '';
    if (!f) return;
    if (['video/mp4', 'video/quicktime', 'video/webm'].indexOf(f.type) < 0) { $('err-video').textContent = 'Use an MP4, MOV or WebM video.'; return; }
    if (f.size > MAX_BYTE) { $('err-video').textContent = 'The video is larger than 60 MB.'; return; }
    if (urlAnteprima) URL.revokeObjectURL(urlAnteprima);
    urlAnteprima = URL.createObjectURL(f);
    var v = $('anteprima');
    v.onloadedmetadata = function () {
      durata = v.duration || 0;
      var max = creatore && creatore.max_video_post_duration_sec;
      if (max && durata > max) { $('err-video').textContent = 'This video is ' + Math.round(durata) + ' s long; this account can post up to ' + max + ' s.'; file = null; }
      aggiorna();
    };
    v.src = urlAnteprima;
    file = f;
    v.classList.remove('nascosto'); $('btn-cambia').classList.remove('nascosto'); $('scegli').classList.add('nascosto');
    aggiorna();
  });
  $('btn-cambia').addEventListener('click', function () { $('file').value = ''; $('file').click(); });

  // ---------- Didascalia, privacy, divulgazione ----------
  $('titolo').addEventListener('input', function () { $('conta').textContent = this.value.length; });
  ['privacy', 'c-divulga', 'c-brand', 'c-branded'].forEach(function (id) { $(id).addEventListener('change', aggiorna); });

  function aggiorna() {
    var divulga = $('c-divulga').checked, brand = $('c-brand').checked, branded = $('c-branded').checked;
    $('divulga-opz').classList.toggle('nascosto', !divulga);
    if (!divulga) { $('c-brand').checked = false; $('c-branded').checked = false; brand = branded = false; }

    // Branded content: mai "Only me".
    var privata = $('privacy').value === 'SELF_ONLY';
    var cb = $('c-branded');
    cb.disabled = privata; $('lab-branded').classList.toggle('spento', privata);
    $('lab-branded').title = privata ? 'Branded content visibility cannot be set to private.' : '';
    if (privata && cb.checked) { cb.checked = false; branded = false; }
    Array.prototype.forEach.call($('privacy').options, function (o) {
      if (o.value === 'SELF_ONLY') { o.disabled = branded; o.title = branded ? 'Branded content visibility cannot be set to private.' : ''; }
    });

    var esito = '';
    if (divulga && branded) esito = 'Your video will be labeled as ‘Paid partnership’.';
    else if (divulga && brand) esito = 'Your video will be labeled as ‘Promotional content’.';
    else if (divulga) esito = 'You need to indicate if your content promotes yourself, a third party, or both.';
    $('divulga-esito').textContent = esito;

    var link = function (u, t) { return '<a href="' + u + '" target="_blank" rel="noopener">' + t + '</a>'; };
    $('consenso').innerHTML = branded
      ? 'By posting, you agree to TikTok’s ' + link(BRANDED, 'Branded Content Policy') + ' and ' + link(MUSICA, 'Music Usage Confirmation') + '.'
      : 'By posting, you agree to TikTok’s ' + link(MUSICA, 'Music Usage Confirmation') + '.';

    var manca = [];
    if (!creatore) manca.push('a TikTok account that can post');
    if (!file) manca.push('a video');
    if (!$('privacy').value) manca.push('who can view the video');
    if (divulga && !brand && !branded) manca.push('a content disclosure option');
    $('btn-pubblica').disabled = inCorso || manca.length > 0;
    $('btn-pubblica').title = (divulga && !brand && !branded) ? 'You need to indicate if your content promotes yourself, a third party, or both.' : '';
    $('btn-bozza').disabled = inCorso || !creatore || !file;
    $('mancano').textContent = manca.length && !inCorso ? 'To post, choose ' + manca.join(', ') + '.' : '';
  }

  // ---------- Conferma ----------
  var modoScelto = null;
  function apriConferma(modo) {
    modoScelto = modo;
    var r = $('conf-riepilogo'); r.innerHTML = '';
    var riga = function (k, v) { var dt = document.createElement('dt'); dt.textContent = k; var dd = document.createElement('dd'); dd.textContent = v; r.appendChild(dt); r.appendChild(dd); };
    riga('Account', $('cr-nome').textContent);
    riga('Video', file.name + ' · ' + (file.size / 1048576).toFixed(1) + ' MB · ' + Math.round(durata) + ' s');
    if (modo === 'diretto') {
      riga('Caption', $('titolo').value || '(none)');
      riga('Visibility', ETICHETTE[$('privacy').value]);
      riga('Allow', [$('c-commenti').checked && 'Comment', $('c-duet').checked && 'Duet', $('c-stitch').checked && 'Stitch'].filter(Boolean).join(', ') || 'Nothing');
      riga('Disclosure', !$('c-divulga').checked ? 'Off' : [$('c-brand').checked && 'Your brand', $('c-branded').checked && 'Branded content'].filter(Boolean).join(' + '));
      $('conf-titolo').textContent = 'Post this video to TikTok?';
      $('conf-nota').textContent = 'The video will be uploaded and posted on the account above.';
      $('conf-ok').textContent = 'Confirm and post';
    } else {
      $('conf-titolo').textContent = 'Send this video to TikTok as a draft?';
      $('conf-nota').textContent = 'The video goes to your TikTok inbox. You finish editing and post it from the TikTok app.';
      $('conf-ok').textContent = 'Confirm and send';
    }
    $('conferma').classList.remove('nascosto');
    $('conf-ok').focus();
  }
  $('btn-pubblica').addEventListener('click', function () { apriConferma('diretto'); });
  $('btn-bozza').addEventListener('click', function () { apriConferma('bozza'); });
  $('conf-annulla').addEventListener('click', function () { $('conferma').classList.add('nascosto'); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') $('conferma').classList.add('nascosto'); });
  $('conf-ok').addEventListener('click', function () { $('conferma').classList.add('nascosto'); invia(modoScelto); });

  // ---------- 3. Invio e stato ----------
  function passi(lista, attivo, errore) {
    var ol = $('passi'); ol.innerHTML = '';
    lista.forEach(function (t, i) {
      var li = document.createElement('li'); li.textContent = t;
      li.className = i < attivo ? 'fatto' : i === attivo ? (errore ? 'errore' : 'attivo') : '';
      ol.appendChild(li);
    });
  }

  function invia(modo) {
    inCorso = true; aggiorna();
    var lista = modo === 'diretto'
      ? ['Preparing the upload', 'Uploading the video', 'TikTok is processing the video', 'Posted']
      : ['Preparing the upload', 'Uploading the video', 'TikTok is processing the video', 'Sent to your TikTok inbox'];
    $('sez-stato').classList.remove('nascosto'); $('btn-nuovo').classList.add('nascosto');
    $('stato-nota').textContent = '';
    $('sez-stato').scrollIntoView({ behavior: 'smooth', block: 'start' });
    passi(lista, 0);
    var corpo = { azione: 'avvia', modo: modo, video_size: file.size };
    if (modo === 'diretto') corpo.post_info = {
      title: $('titolo').value, privacy_level: $('privacy').value,
      disable_comment: !$('c-commenti').checked, disable_duet: !$('c-duet').checked, disable_stitch: !$('c-stitch').checked,
      brand_organic_toggle: $('c-divulga').checked && $('c-brand').checked,
      brand_content_toggle: $('c-divulga').checked && $('c-branded').checked
    };
    var fallisci = function (i, testo) { passi(lista, i, true); $('stato-nota').textContent = testo; fine(); };
    chiama(corpo).then(function (d) {
      var e = erroreTikTok(d);
      if (e || !d.data || !d.data.upload_url) return fallisci(0, e || 'TikTok did not accept the upload.');
      var pid = d.data.publish_id;
      passi(lista, 1);
      return fetch(BACKEND, { method: 'PUT', headers: { 'Content-Type': file.type, 'x-upload-url': d.data.upload_url, 'x-tiktok-token': token() }, body: file })
        .then(function (r) {
          if (!r.ok) return fallisci(1, 'Upload failed (' + r.status + ').');
          passi(lista, 2);
          $('stato-nota').textContent = 'TikTok may take a few minutes to process the video, so it may not appear on the profile right away.';
          controllaStato(pid, lista, 0);
        });
    }).catch(function () { fallisci(0, 'Network error.'); });
  }

  function controllaStato(pid, lista, n) {
    setTimeout(function () {
      chiama({ azione: 'stato', publish_id: pid }).then(function (d) {
        var s = d.data && d.data.status;
        if (s === 'PUBLISH_COMPLETE' || s === 'SEND_TO_USER_INBOX') {
          passi(lista, 4);
          $('stato-nota').textContent = s === 'SEND_TO_USER_INBOX'
            ? 'Done. Open the TikTok app and check your inbox notifications to finish and post the draft.'
            : 'Done. The video is on the profile (it can take a few minutes to show up).';
          return fine();
        }
        if (s === 'FAILED') { passi(lista, 2, true); $('stato-nota').textContent = 'TikTok could not process the video: ' + (d.data.fail_reason || 'unknown reason') + '.'; return fine(); }
        if (d.error && d.error.code && d.error.code !== 'ok') { passi(lista, 2, true); $('stato-nota').textContent = 'TikTok status error: ' + (d.error.message || d.error.code) + '.'; return fine(); }
        if (s) $('stato-nota').textContent = 'TikTok status: ' + s + (d.data.uploaded_bytes ? ' (' + Math.round(d.data.uploaded_bytes / 1024) + ' KB received)' : '') + '. Processing may take a few minutes.';
        if (n >= 40) { $('stato-nota').textContent = 'TikTok did not finish in time (last status: ' + (s || 'unknown') + '). Check the TikTok app before trying again.'; return fine(); }
        controllaStato(pid, lista, n + 1);
      }).catch(function () { controllaStato(pid, lista, n + 1); });
    }, n === 0 ? 3000 : 6000);
  }

  function fine() { inCorso = false; $('btn-nuovo').classList.remove('nascosto'); aggiorna(); }
  $('btn-nuovo').addEventListener('click', function () { location.replace(REDIRECT); });

  // ---------- Avvio ----------
  aggiorna();
  ritornoOAuth().then(function () {
    if (!token()) return;
    return caricaAccount().then(function (ok) { if (ok) return caricaCreatore(); });
  }).catch(function () { alertInline('sez-accesso', 'Network error, try again.'); });
})();
