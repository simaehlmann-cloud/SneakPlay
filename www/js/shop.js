/* SneakPlay – Vollversion (In-App-Kauf) und Testrunden
   Dauerhaft gratis: der Hochstapler-Modus mit allen Kategorien, eigene
   Karten, QR-Austausch, Teams und Schulmodus. Die Vollversion schaltet
   Geheime Missionen, Erklär’s! und die Wort-Bombe unbegrenzt frei. Ohne
   Vollversion gibt es je Modus TRIALS Testrunden (mit allen Kategorien,
   auch Schule und Mathe), gezählt auf dem Gerät.

   Plugin: cordova-plugin-purchase (CdvPurchase, v13) wie bei MatheSnack und
   Drawmory – Kauf über die Kaufschnittstelle des jeweiligen Stores. Ohne
   Server gilt ein Kauf als bestätigt, sobald der Store ihn meldet. Im
   Browser (Entwicklung, Vorschau) gibt es keinen Kauf. */
"use strict";

const PRODUCT_ID = "de.sneakplay.app.vollversion";
const TRIALS = 2;
const FREE_MODES = ["imposter"];
const shop = { ready: false, price: "", busy: false, error: "", offline: false, loadingSince: 0, onChange: null };

function shopPlatform(C) { return platformId() === "android" ? C.Platform.GOOGLE_PLAY : C.Platform.APPLE_APPSTORE; }
function isPro() { return store.get("pro", false) === true; }
function isFreeMode(m) { return FREE_MODES.includes(m); }
function unlocked(m) { return isPro() || isFreeMode(m); }
function trialsLeft(m) { return Math.max(0, TRIALS - (Number(store.get("trial." + m, 0)) || 0)); }
function useTrial(m) { store.set("trial." + m, TRIALS - trialsLeft(m) + 1); }

function shopChanged() {
  if (shop.onChange) { try { shop.onChange(); } catch (e) { /* weiter */ } return; }
  if (shop.error) { toast(shop.error); shop.error = ""; }
  if (typeof current === "undefined" || shop.busy) return;
  if (current.name === "settings") screenSettings(true);
  /* Startseite nur neu zeichnen, wenn sich der Kaufstatus geändert hat – sonst
     ginge beim Start ein halb getippter Name verloren */
  else if (current.name === "home" && shop.homePro !== isPro()) screenHome(true);
}
function setPro() {
  if (isPro()) return;
  store.set("pro", true);
  shop.busy = false; shop.error = "";
  toast(t("pro.unlocked"));
  shopChanged();
}

/* Preis ist da: erst jetzt lässt sich kaufen */
function shopLoaded(p) {
  const price = p && p.pricing && p.pricing.price;
  if (!price) return;
  shop.price = price; shop.ready = true; shop.offline = false;
}
function shopAdapter() {
  try {
    const C = window.CdvPurchase, a = C.store.getAdapter(shopPlatform(C));
    return a && a.ready ? a : null;
  } catch (e) { return null; }
}

function initShop() {
  const C = window.CdvPurchase;
  if (!C || !C.store) return;
  const st = C.store, plat = shopPlatform(C), E = C.ErrorCode || {};
  st.register([{ id: PRODUCT_ID, type: C.ProductType.NON_CONSUMABLE, platform: plat }]);
  st.when()
    .productUpdated(p => {
      if (!p || p.id !== PRODUCT_ID) return;
      shopLoaded(p);
      if (p.owned) setPro();
      shopChanged();
    })
    .approved(tr => tr.verify())
    .verified(rc => rc.finish())
    .finished(tr => {
      /* Das Plugin meldet hier auch den Kaufbeleg der App selbst – der zählt nicht */
      if (!tr || !tr.products || !tr.products.some(x => x.id === PRODUCT_ID)) return;
      shop.busy = false; setPro(); shopChanged();
    });
  /* Meldungen des Plugins sind technisch und auf Englisch: nie anzeigen.
     Ladefehler (offline gestartet) stehen nur auf dem Kaufbildschirm, damit
     mitten im Spiel nichts aufploppt. Ein Abbruch ist kein Fehler. */
  if (st.error) st.error(err => {
    const code = err && err.code;
    if ([E.LOAD, E.SETUP, E.INVALID_PRODUCT_ID].includes(code)) {
      if (!shop.ready) shop.offline = true;
      shop.loadingSince = 0;
      if (shop.onChange) shopChanged();
      return;
    }
    if (!shop.busy) return;
    shop.busy = false;
    if (code !== E.PAYMENT_CANCELLED) shop.error = t("pro.failed");
    shopChanged();
  });
  Promise.resolve(st.initialize([plat])).then(() => {
    if (st.owned && st.owned(PRODUCT_ID)) setPro();
    shopChanged();
  }).catch(() => { shop.offline = true; if (shop.onChange) shopChanged(); });
  window.addEventListener("online", () => retryShop(true));
}

/* Preis nachladen, wenn die App ohne Internet gestartet ist.
   iOS: Das Plugin meldet einen fehlgeschlagenen Abruf nie zurück, initialize()
   bleibt dann für immer offen und store.update() tut nichts. Deshalb direkt
   über den Adapter. Android: Das Plugin versucht es selbst in wachsenden
   Abständen; das Ereignis „online“ löst den nächsten Versuch sofort aus. */
async function retryShop(now) {
  const C = window.CdvPurchase;
  if (!C || !C.store || shop.ready || isPro()) return;
  if (platformId() === "android") { document.dispatchEvent(new Event("online")); return; }
  const a = shopAdapter();
  /* Ein laufender Abruf bekommt 15 Sekunden – außer das Internet ist gerade erst da */
  if (!a || !a.loadProducts || (!now && Date.now() - shop.loadingSince < 15000)) return;
  shop.loadingSince = Date.now();
  try {
    const list = await a.loadProducts([{ id: PRODUCT_ID, type: C.ProductType.NON_CONSUMABLE, platform: shopPlatform(C) }]);
    shop.loadingSince = 0;
    shopLoaded((list || []).find(x => x && x.id === PRODUCT_ID));
    if (a.loadReceipts) await a.loadReceipts();
    if (C.store.owned && C.store.owned(PRODUCT_ID)) setPro();
  } catch (e) { shop.loadingSince = 0; }
  shopChanged();
}

function buyPro() {
  if (school()) return;
  const C = window.CdvPurchase;
  const p = C && C.store && C.store.get(PRODUCT_ID, shopPlatform(C));
  const offer = p && p.getOffer && p.getOffer();
  if (!offer) { shop.error = t("pro.unavailable"); shopChanged(); return; }
  shop.busy = true; shop.error = ""; shopChanged();
  Promise.resolve(offer.order()).then(err => {
    if (!err) {
      /* Erfolg meldet .finished(). Muss erst jemand zustimmen (z. B. die
         Eltern), bleibt der Kauf offen – dann nicht endlos warten lassen. */
      const open = (C.store.localTransactions || []).some(x => x.state === "pending" && x.products.some(y => y.id === PRODUCT_ID));
      if (open && !isPro()) { shop.busy = false; shop.error = t("pro.pending"); shopChanged(); return; }
      setTimeout(() => { if (shop.busy) { shop.busy = false; shopChanged(); } }, 20000);
      return;
    }
    shop.busy = false;
    const cancelled = C.ErrorCode && err.code === C.ErrorCode.PAYMENT_CANCELLED;
    if (!cancelled) shop.error = t("pro.failed");
    shopChanged();
  }).catch(() => { shop.busy = false; shop.error = t("pro.failed"); shopChanged(); });
}

function restorePro() {
  const C = window.CdvPurchase;
  if (!C || !C.store) { shop.error = t("pro.appOnly"); shopChanged(); return; }
  if (shop.busy) return;
  shop.busy = true; shop.error = ""; shopChanged();
  Promise.resolve(C.store.restorePurchases()).then(err => {
    shop.busy = false;
    const cancelled = err && C.ErrorCode && err.code === C.ErrorCode.PAYMENT_CANCELLED;
    if (C.store.owned(PRODUCT_ID)) setPro();
    else if (!cancelled) shop.error = err || !shopAdapter() ? t("pro.noNet") : t("pro.restoreNone");
    shopChanged();
  }).catch(() => { shop.busy = false; shop.error = t("pro.noNet"); shopChanged(); });
}

/* Vor jedem Rundenstart. Gratis-Modus oder Vollversion: sofort weiter.
   Sonst Testrunde anbieten oder – wenn aufgebraucht – die Vollversion zeigen. */
function requirePro(m, go) {
  if (unlocked(m)) { go(); return; }
  const left = trialsLeft(m);
  if (left <= 0) { screenPaywall(m); return; }
  const buttons = [{ label: t("cancel") }];
  if (!school()) buttons.push({ label: t("pro.trial.more"), action: () => { screenPaywall(m); } });
  buttons.push({ label: t("pro.trial.use"), primary: true, action: () => { useTrial(m); go(); } });
  dialog(t("pro.trial.title"), `<p>${esc(t("pro.trial.text", { mode: t("mode." + m), n: left, m: TRIALS }))}</p>`, buttons);
}

/* Bildschirm „Vollversion“ */
let payTimer = 0;
function screenPaywall(reasonMode) {
  if (!shop.busy) shop.error = "";
  const paint = () => {
    const pro = isPro(), sch = school(), app = inApp();
    const paid = MODES.filter(m => !isFreeMode(m));
    const buyLabel = !app ? t("pro.buyFor", { price: t("pro.price") }) : shop.price ? t("pro.buyFor", { price: shop.price }) : t("pro.loading");
    const canBuy = app && shop.ready && !shop.busy, canRestore = app && !shop.busy;
    const note = shop.error || (pro ? "" : !app ? t("pro.appOnly") : !shop.ready && shop.offline ? t("pro.offline") : "");
    show(`${backbar(t("pro.title"))}
      <div class="center pop"><div class="e-big">⭐</div><div class="big-h">${esc(t("pro.title"))}</div><p class="muted">${esc(t("pro.subtitle"))}</p></div>
      ${pro ? `<p class="badge center-block">✓ ${esc(t("pro.active"))}</p>` : reasonMode ? `<p class="notice">${esc(t("pro.reason", { mode: t("mode." + reasonMode), m: TRIALS }))}</p>` : ""}
      <section class="card"><h2>${esc(t("pro.includes"))}</h2><ul class="prolist">${paid.map(m => `<li><span aria-hidden="true">${MODE_ICON[m]}</span> <b>${esc(t("mode." + m))}</b> – ${esc(t("pro.what." + m))}</li>`).join("")}</ul></section>
      <ul class="facts">
        <li>✓ ${esc(t("pro.fact.once"))}</li>
        <li>✓ ${esc(t("pro.fact.free"))}</li>
        <li>✓ ${esc(t("pro.fact.school"))}</li>
        ${platformId() === "android" ? "" : `<li>✓ ${esc(t("pro.fact.family"))}</li>`}
      </ul>
      ${pro ? "" : sch ? `<p class="notice">${esc(t("pro.schoolHint"))}</p>` : `
        <button type="button" class="btn primary big" id="buyBtn"${canBuy ? "" : " disabled"}>${esc(buyLabel)}</button>
        <button type="button" class="btn wide" id="restoreBtn"${canRestore ? "" : " disabled"}>${esc(t("pro.restore"))}</button>`}
      <p class="msg" role="status" style="margin-top:10px">${esc(note)}</p>
      <p class="muted small center">${esc(t("pro.fine"))}</p>`, { name: "paywall", keepScroll: true });
    const b = document.getElementById("buyBtn"), r = document.getElementById("restoreBtn");
    if (b) b.onclick = buyPro;
    if (r) r.onclick = restorePro;
    shop.onChange = paint;
    leaveFns.push(() => { if (shop.onChange === paint) shop.onChange = null; });
  };
  window.scrollTo(0, 0);
  paint();
  /* Solange der Preis fehlt, weiter versuchen */
  clearInterval(payTimer);
  retryShop();
  payTimer = setInterval(() => { if (current.name !== "paywall" || shop.ready) clearInterval(payTimer); else retryShop(); }, 5000);
}

/* Kurzer Hinweis auf der Modus-Karte der Startseite */
function modeBadge(m) {
  if (isPro()) return "";
  if (isFreeMode(m)) return `<em class="mbadge free">${esc(t("pro.badge.free"))}</em>`;
  const left = trialsLeft(m);
  return `<em class="mbadge">${esc(left > 0 ? t("pro.badge.trials", { n: left }) : t("pro.badge.locked"))}</em>`;
}
