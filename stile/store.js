/* UniThread: link agli store e interruttore del lancio, in un solo punto.
   AL LANCIO: mettere a true la piattaforma appena l'app è pubblica sul suo store.
   Vale per tutto il sito (home, Chi siamo) e per unithread.it/scarica (il QR dei volantini). */
var UNITHREAD_STORE = {
  disponibile: { ios: true, android: false },
  ios: 'https://apps.apple.com/it/app/id6810596502',
  android: 'https://play.google.com/store/apps/details?id=org.unibooks.app',
  // Provider token di App Store Connect (App Analytics → Campagne → "Genera un link": è il numero dopo pt=).
  // Vuoto = Apple ignora la campagna (ct). Non è un segreto.
  appleProviderToken: '129184126'
};

/* Da dove arriva chi scarica: ?da=instagram (bio, post), ?da=volantino, ecc.
   Senza ?da: "volantino" su /scarica (il QR stampato), "sito" sulle altre pagine.
   Finisce solo nelle statistiche aggregate degli store (App Store Connect → Campagne,
   Play Console → Acquisizione utenti): nessun cookie, nessun dato personale. */
(function () {
  var S = UNITHREAD_STORE;
  var m = /[?&]da=([a-z0-9-]{1,30})/i.exec(location.search);
  var fonte = m ? m[1].toLowerCase() : (/\/scarica(\/(index\.html)?)?$/.test(location.pathname) ? 'volantino' : 'sito');
  S.fonte = fonte;
  S.ios += '?ct=' + fonte + '&mt=8' + (S.appleProviderToken ? '&pt=' + S.appleProviderToken : '');
  S.android += '&referrer=' + encodeURIComponent('utm_source=' + fonte + '&utm_medium=' +
    (fonte === 'sito' ? 'web' : fonte === 'volantino' ? 'qr' : 'social') + '&utm_campaign=lancio');
})();

(function () {
  var S = UNITHREAD_STORE;
  function applica() {
    var qualcuna = S.disponibile.ios || S.disponibile.android;
    // Badge: <a data-store="ios|android"> con dentro <small data-store-etichetta>
    document.querySelectorAll('[data-store]').forEach(function (a) {
      var k = a.getAttribute('data-store');
      a.href = S[k];
      if (!S.disponibile[k]) {
        a.classList.add('in-arrivo');
        a.removeAttribute('href');
        a.setAttribute('aria-disabled', 'true');
        var e = a.querySelector('[data-store-etichetta]');
        if (e) e.textContent = 'In arrivo su';
      }
    });
    // Blocchi da mostrare solo prima / solo dopo il lancio
    document.querySelectorAll('[data-store-attesa]').forEach(function (el) { el.hidden = qualcuna; });
    document.querySelectorAll('[data-store-pronto]').forEach(function (el) { el.hidden = !qualcuna; });
    // Invito tester Android: visibile finché l'app non è su Google Play
    document.querySelectorAll('[data-android-attesa]').forEach(function (el) { el.hidden = S.disponibile.android; });
    document.querySelectorAll('[data-android-pronto]').forEach(function (el) { el.hidden = !S.disponibile.android; });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', applica);
  else applica();
})();
