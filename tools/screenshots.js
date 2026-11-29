/* SneakPlay – Store-Bildschirmfotos erzeugen (nicht Teil der App)
   Vorher im Repo-Ordner: python3 -m http.server 8765
   Dann:                  node tools/screenshots.js
   Legt store-assets/screens/ an: phone69-* (1320 × 2868, iPhone 6,9″),
   phone63-* (1206 × 2622, iPhone 6,3″ – „mittleres Display“),
   ipad13-* (2064 × 2752, iPad 13″)
   und play-* (1080 × 1920) je Sprache, dunkles Design. */
"use strict";
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");

const ROOT = process.env.BASE || "http://localhost:8765";
const OUT = path.join(__dirname, "..", "store-assets", "screens");
const TARGETS = { phone69: { width: 440, height: 956 }, phone63: { width: 402, height: 874 }, ipad13: { width: 1032, height: 1376, scale: 2 }, play: { width: 360, height: 640 } };
const NAMES = { de: ["Anna", "Ben", "Cleo", "Dana", "Emil", "Finn"], en: ["Amy", "Ben", "Chloe", "Dan", "Ella", "Finn"] };

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  for (const [target, vp] of Object.entries(TARGETS)) {
    for (const lang of ["de", "en"]) {
      const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: vp.scale || 3, locale: lang });
      await ctx.addInitScript(() => { window.__SNEAKPLAY_TEST__ = true; });
      const page = await ctx.newPage();
      const shot = async n => { await page.waitForTimeout(500); await page.screenshot({ path: path.join(OUT, `${target}-${lang}-${n}.png`) }); };
      const act = (a, v) => page.click(v == null ? `[data-act="${a}"]` : `[data-act="${a}"][data-v="${v}"]`);
      await page.goto(ROOT + "/www/index.html");
      await page.evaluate(([lang, names]) => {
        localStorage.clear();
        const set = (k, v) => localStorage.setItem("sneakplay." + k, JSON.stringify(v));
        set("lang", lang); set("theme", "dark"); set("pro", true); set("coach", { imposter: true, missions: true, explain: true, bomb: true, pairs: true, post: true }); set("players", names); set("seenRules", true); set("sound", false); set("world", "free");
        set("imp", { cats: ["food", "everyday", "animals", "music"], imps: 1, clueless: false, hint: true, timer: 3, vote: "secret" });
      }, [lang, NAMES[lang]]);
      await page.goto(ROOT + "/www/index.html");
      await page.addStyleTag({ content: ".fp,.bomb.live{animation:none!important}" });
      await page.evaluate(() => window.scrollTo(0, 0));
      await shot(1);                                             // Startseite

      /* Karte mit Begriff aufgedeckt */
      await act("start");
      await page.evaluate(() => { R.role = R.role.map((r, i) => (i === 1 ? "imp" : "crew")); R.starter = 0; });
      const hold = async () => { const b = await page.locator("#hold").boundingBox(); await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down(); };
      await hold(); await shot(2); await page.mouse.up(); await page.click("#nextBtn");

      /* Zahlen-Hochstapler: gleichwertige Darstellung */
      await page.evaluate(() => goHome());
      await page.evaluate(() => { localStorage.setItem("sneakplay.world", JSON.stringify("school")); localStorage.setItem("sneakplay.imp.s", JSON.stringify({ cats: ["m_equiv_num"], imps: 1, clueless: false, hint: "similar", timer: 3, vote: "secret" })); localStorage.setItem("sneakplay.level", "1"); });
      await act("start");
      await page.evaluate(() => { const g = EQUIV[LANG].m_equiv_num.groups[2]; R.reps = g.reps; R.role = R.role.map((r, i) => (i === 3 ? "imp" : "crew")); R.val = R.role.map((r, i) => (r === "crew" ? g.reps[(i + 1) % g.reps.length] : "")); R.alt = g.near[0]; R.word = g.reps[0]; });
      await hold(); await shot(3); await page.mouse.up();

      /* Erklär’s! mit Mathe-Karte */
      await page.evaluate(() => goHome());
      await page.evaluate(() => { localStorage.setItem("sneakplay.exp.s", JSON.stringify({ decks: ["m_space"], time: 60, rounds: 3, penalty: true })); localStorage.setItem("sneakplay.level", "2"); });
      await act("mode", "explain");
      await act("start");
      await act("exGo");
      await page.evaluate(() => { R.card = R.pool.find(c => /Parallelogra/.test(c.w)) || R.card; R.log = [{ w: "x", res: "ok" }, { w: "y", res: "ok" }]; screenExplain(); TIMER.pause(); TIMER.left = 37000; TIMER.onTick(37000); });
      await shot("3b");

      /* Missionen */

      await page.evaluate(() => goHome());
      await act("mode", "missions");
      await act("start");
      await page.evaluate(() => { R.none = 3; });
      await hold(); await shot(4); await page.mouse.up();

      /* Wort-Bombe mit Mathe-Aufgaben */
      await page.evaluate(() => goHome());
      await act("mode", "bomb");
      await act("bombSrc", "math");
      await act("start");
      await page.evaluate(() => { BOMB_LEN.mid = [60, 60]; });
      await act("bombGo");
      await shot(5);

      /* Menschen-Paare: Pantomime-Karte aufgedeckt */
      await page.evaluate(() => goHome());
      await act("mode", "pairs");
      await act("start");
      await page.evaluate(() => {
        const j = R.order.find(i => !R.card[i].joker), o = R.order[0];   // erste Karte darf nicht der Joker sein
        [R.card[o], R.card[j]] = [R.card[j], R.card[o]];
        const frog = Object.assign({ deck: "pm_animals", same: true }, PAIRS[LANG].pm_animals.pairs[0]);
        R.pairs[R.card[R.order[0]].p] = frog;
        R.state = "pass"; R.step = 0; screenPass();
      });
      await hold(); await shot("p"); await page.mouse.up();

      /* Kritzel-Post: die aufgedeckte Kette */
      await page.evaluate(() => goHome());
      await act("mode", "post");
      await act("start");
      await page.evaluate(lang => {
        const S = (c, w, pts) => ({ c, w, p: pts.flat().map(Math.round) });
        const spiral = (cx, cy, r0, r1, turns, n = 90) => Array.from({ length: n }, (_, k) => { const f = k / (n - 1), a = f * turns * 2 * Math.PI, r = r0 + (r1 - r0) * f; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; });
        const arc = (cx, cy, rx, ry, a0, a1, n = 40) => Array.from({ length: n }, (_, k) => { const a = a0 + (a1 - a0) * k / (n - 1); return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)]; });
        const snail = [
          S(3, 1, arc(470, 560, 330, 70, Math.PI * 0.95, Math.PI * 2.05)),
          S(5, 1, spiral(560, 390, 12, 175, 2.6)),
          S(3, 1, [[205, 520], [180, 380]]), S(3, 1, [[240, 515], [270, 370]]),
          S(0, 1, [[180, 372]]), S(0, 1, [[272, 362]]),
          S(4, 0, arc(840, 140, 55, 55, 0, Math.PI * 2)),
        ];
        const roll = [
          S(2, 1, arc(500, 520, 380, 110, 0, Math.PI * 2, 60)),
          S(5, 1, spiral(500, 430, 10, 150, 3.2, 110)),
          S(0, 0, [[420, 200], [400, 150], [430, 100], [410, 50]]), S(0, 0, [[520, 190], [500, 140], [530, 90], [510, 40]]), S(0, 0, [[620, 200], [600, 150], [630, 100], [610, 50]]),
        ];
        const T = lang === "de" ? ["Schnecke", "Zimtschnecke", "Ein Wirbelsturm"] : ["Snail", "Cinnamon roll", "A hurricane"];
        R.word = T[0]; R.icon = "🐌"; R.start = "app";
        R.steps = [{ who: 0, type: "draw", strokes: snail }, { who: 1, type: "guess", text: T[1] }, { who: 2, type: "draw", strokes: roll }, { who: 3, type: "guess", text: T[2] }];
        R.state = "reveal"; R.shown = 4; R.judged = { 1: true, 3: false };
        screenPost(); scrollTo(0, 0);
      }, lang);
      await page.evaluate(() => scrollTo(0, 0));
      await shot("k");

      /* Auszeichnungen */
      await page.evaluate(() => goHome());
      await act("mode", "imposter");
      await act("start");
      await page.evaluate(() => {
        R.role = R.role.map((r, i) => (i === 2 ? "imp" : "crew")); R.accused = 4; R.judged = {}; R.votes = [2, 4, 4, 2, 2, 4];
        localStorage.setItem("sneakplay.scores", JSON.stringify({}));
        finishRound();
      });
      await shot(6);

      /* Eigene Karten per QR-Code teilen */
      await page.evaluate(lang => {
        const cards = lang === "de"
          ? "Bruchrechnung: Zähler, Nenner, kürzen, erweitern\nKehrwert: umdrehen, Bruch, Zähler, Nenner\nDreisatz: drei, Schritte, Zuordnung, eins"
          : "Fraction: numerator, denominator, simplify, part\nReciprocal: flip, fraction, numerator, denominator\nRatio: compare, parts, colon, share";
        const l = storeList(null, lang === "de" ? "Mathe 7b" : "Maths 7B", parseCards(cards));
        screenShare(l.id);
      }, lang);
      await shot(7);

      /* Vollversion – nur für die Prüfung des In-App-Kaufs, nicht für den Store-Eintrag */
      await page.evaluate(([target, lang]) => {
        localStorage.removeItem("sneakplay.pro");
        window.cordova = { platformId: target === "play" ? "android" : "ios" };   // wie in der App
        shop.ready = true; shop.price = lang === "de" ? "3,99 €" : "€3.99";
        screenPaywall(null);
      }, [target, lang]);
      await page.waitForTimeout(400);
      await page.screenshot({ path: path.join(OUT, "..", `review-paywall-${target}-${lang}.png`) });
      await ctx.close();
    }
  }
  await browser.close();
  console.log("Bildschirmfotos in " + OUT);
})().catch(e => { console.error(e); process.exit(1); });
