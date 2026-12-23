/* SneakPlay – Spiellogik ohne Oberfläche
   Rollen verteilen, Begriffe ohne Wiederholung ziehen, Stimmen auszählen,
   Punkte und Auszeichnungen berechnen. validate.js lädt diese Datei in einer
   Sandbox und prüft sie mit vielen Zufallsrunden. */
"use strict";

const MODES = ["imposter", "missions", "explain", "bomb", "pairs", "post"];
const MODE_ICON = { imposter: "🎭", missions: "🎯", explain: "🗣️", bomb: "💣", pairs: "🧠", post: "🖍️" };
const MIN_PLAYERS = { imposter: 3, missions: 3, explain: 0, bomb: 2, pairs: 5, post: 3 };
const MIN_TWO_IMPOSTERS = 6;
const MIN_CLUELESS = 5;
const USED_MAX = 600;
const BOMB_LEN = { short: [15, 30], mid: [25, 50], long: [40, 75] };

/* Hochstapler: k Hochstapler, auf Wunsch ein Ahnungsloser, Rest Crew.
   Wer anfängt, ist immer aus der Crew – sonst müsste der Hochstapler als
   Erster ohne jeden Hinweis ein Wort nennen. */
function assignImposter(n, opt) {
  const k = opt.imps === 2 && n >= MIN_TWO_IMPOSTERS ? 2 : 1;
  const idx = shuffle(range(n));
  const role = Array(n).fill("crew");
  idx.slice(0, k).forEach(i => { role[i] = "imp"; });
  if (opt.clueless && n >= MIN_CLUELESS) role[idx[k]] = "clue";
  const crew = range(n).filter(i => role[i] === "crew");
  return { role, starter: pick(crew) };
}

/* Zieht ein Element, das zuletzt nicht dran war. used: Schlüssel, neueste
   hinten. Ist der Vorrat erschöpft, beginnt er für diesen Vorrat von vorn. */
function pickFresh(pool, keyOf, used) {
  let list = Array.isArray(used) ? used.slice() : [];
  const usedSet = new Set(list);
  let fresh = pool.filter(x => !usedSet.has(keyOf(x)));
  if (!fresh.length) {
    const poolKeys = new Set(pool.map(keyOf));
    const last = list.filter(k => poolKeys.has(k)).pop();
    list = list.filter(k => !poolKeys.has(k));
    /* Nicht mit dem Begriff neu beginnen, der gerade erst dran war */
    fresh = pool.filter(x => keyOf(x) !== last);
    if (!fresh.length) fresh = pool;
  }
  const item = pick(fresh);
  list.push(keyOf(item));
  return { item, used: list.slice(-USED_MAX) };
}
function pickManyFresh(pool, keyOf, used, count) {
  const items = [];
  let list = used;
  for (let i = 0; i < count; i++) {
    const rest = pool.filter(x => !items.includes(x));
    const r = pickFresh(rest.length ? rest : pool, keyOf, list);
    items.push(r.item); list = r.used;
  }
  return { items, used: list };
}

/* Stimmen auszählen: votes[i] = Index der verdächtigten Person (oder null) */
function tally(votes, n) {
  const counts = Array(n).fill(0);
  votes.forEach(v => { if (Number.isInteger(v) && v >= 0 && v < n) counts[v]++; });
  const max = Math.max(0, ...counts);
  const top = max > 0 ? range(n).filter(i => counts[i] === max) : [];
  return { counts, top };
}

/* Wertung Hochstapler
   st: { role[], accused, judged{index: true|false}, votes[]|null }
   Hochstapler entlarvt → alle anderen +1 · Hochstapler unentdeckt → +2
   entlarvt, aber Begriff erraten → +3 für ihn, die anderen gehen leer aus
   zweiter Hochstapler unentdeckt → +2 · Ahnungsloser rät richtig → +2 */
function scoreImposter(st) {
  const n = st.role.length, d = Array(n).fill(0), aw = [];
  const a = st.accused, caught = st.role[a] === "imp";
  const imps = range(n).filter(i => st.role[i] === "imp");
  const clue = st.role.indexOf("clue");
  if (caught) {
    if (st.judged[a] === true) { d[a] += 3; aw.push({ icon: "🛟", key: "rescue", who: [a] }); }
    else { range(n).forEach(i => { if (st.role[i] !== "imp") d[i] += 1; }); aw.push({ icon: "🔍", key: "sleuths", who: null }); }
    imps.filter(i => i !== a).forEach(i => { d[i] += 2; aw.push({ icon: "🌑", key: "shadow", who: [i] }); });
  } else {
    imps.forEach(i => { d[i] += 2; });
    aw.push({ icon: "🃏", key: "bluffer", who: imps });
    aw.push({ icon: "👀", key: "suspect", who: [a] });
  }
  if (clue >= 0) {
    if (st.judged[clue] === true) { d[clue] += 2; aw.push({ icon: "🔮", key: "mindreader", who: [clue] }); }
    else aw.push({ icon: "🤷", key: "clueless", who: [clue] });
  }
  if (Array.isArray(st.votes)) {
    const sharp = range(n).filter(i => st.role[i] !== "imp" && st.role[st.votes[i]] === "imp");
    if (sharp.length) aw.push({ icon: "🎯", key: "sharp", who: sharp });
  }
  return { delta: d, awards: aw };
}

/* Wertung Geheime Missionen
   st: { n, none, accused, res{index: "ok"|"seen"|"fail"}, votes[]|null }
   Missionsloser enttarnt → alle anderen +1 · nicht enttarnt → +2 für ihn
   Mission unbemerkt → +2 · Mission erraten → je +1 für beide */
function scoreMissions(st) {
  const n = st.n, d = Array(n).fill(0), aw = [];
  const holders = range(n).filter(i => i !== st.none);
  const found = st.accused === st.none;
  if (found) { holders.forEach(i => { d[i] += 1; }); aw.push({ icon: "🔍", key: "sleuthsM", who: null }); }
  else {
    d[st.none] += 2;
    aw.push({ icon: "😐", key: "pokerface", who: [st.none] });
    aw.push({ icon: "👀", key: "suspectM", who: [st.accused] });
  }
  const ok = holders.filter(i => st.res[i] === "ok");
  const seen = holders.filter(i => st.res[i] === "seen");
  const fail = holders.filter(i => st.res[i] === "fail");
  ok.forEach(i => { d[i] += 2; });
  seen.forEach(i => { d[i] += 1; d[st.none] += 1; });
  if (ok.length) aw.push({ icon: "🕶️", key: "agent", who: ok });
  if (seen.length >= 2) aw.push({ icon: "🧠", key: "observer", who: [st.none], n: seen.length });
  if (fail.length) aw.push({ icon: "🙈", key: "impossible", who: fail });
  if (Array.isArray(st.votes)) {
    const sharp = holders.filter(i => st.votes[i] === st.none);
    if (sharp.length) aw.push({ icon: "🎯", key: "sharpM", who: sharp });
  }
  return { delta: d, awards: aw };
}

/* Wertung Wort-Bombe: alle außer der Person mit der Bombe +1 */
function scoreBomb(n, loser) {  // n Spieler oder Teams
  const d = range(n).map(i => (i === loser ? 0 : 1));
  return { delta: d, awards: [{ icon: "💥", key: "boom", who: [loser] }, { icon: "😎", key: "survivors", who: range(n).filter(i => i !== loser) }] };
}

/* Wort-Bombe: Dauer in ms (verdeckt) und Abstand der Ticks (wird schneller) */
function bombDuration(len) {
  const [a, b] = BOMB_LEN[len] || BOMB_LEN.mid;
  return randBetween(a, b) * 1000;
}
function tickInterval(frac) {
  const f = Math.min(1, Math.max(0, frac));
  return Math.max(150, Math.round(900 - 750 * Math.pow(f, 1.4)));
}

/* Namen eindeutig machen: „Anna“, „Anna 2“, … */
function uniqueName(name, taken) {
  let v = name, k = 2;
  while (taken.includes(v)) v = name.slice(0, MAX_NAME - 3) + " " + k++;
  return v;
}

/* Eigene Begriffe: Komma, Semikolon oder Zeilenumbruch trennen; doppelte raus */
function parseWords(text) {
  const seen = new Set(), out = [];
  String(text || "").split(/[\n,;]+/).forEach(w => {
    const c = cleanText(w, 40);
    const k = c.toLowerCase();
    if (c && !seen.has(k)) { seen.add(k); out.push(c); }
  });
  return out.slice(0, 300);
}

/* =====================================================================
   Teams, Niveau, ähnlicher Begriff
   ===================================================================== */
const TEAM_COLORS = ["#FF5D8F", "#6EA8FF", "#3DDC97", "#FFD25D"];
const MIN_TEAMS = 2, MAX_TEAMS = 4;
function levelOk(lv, max) { return (lv || 1) <= (max || 3); }

/* Begriff für den Hochstapler in der Variante „Ähnlicher Begriff“:
   der hinterlegte verwandte Begriff, sonst ein anderer aus derselben Kategorie */
function similarFor(item, pool) {
  if (item.near && item.near.length) return pick(item.near);      // Zahlen-Hochstapler
  if (item.s && item.s.toLowerCase() !== item.word.toLowerCase()) return item.s;
  const same = pool.filter(x => x.cat === item.cat && x.word.toLowerCase() !== item.word.toLowerCase());
  return same.length ? pick(same).word : "";
}

/* Erklär-Modus: Punkte eines Durchgangs. res: "ok" | "taboo" | "skip" */
function explainPoints(log, penalty) {
  return log.reduce((s, x) => s + (x.res === "ok" ? 1 : x.res === "taboo" && penalty ? -1 : 0), 0);
}

/* =====================================================================
   Eigene Karten: Eingabe, Text- und QR-Austausch (ohne Server)
   ===================================================================== */
const CARD_MAX = 300, FORBID_MAX = 6;
function cleanField(s, max) { return cleanText(String(s == null ? "" : s).replace(/[|]/g, "/"), max); }

/* Zahlen in eigenen Karten: Das Komma in 0,75 und der Doppelpunkt in 3:4 oder
   48 : 2 trennen nichts. Zwei oder mehr Kommas (2,3,5) sind eine Aufzählung.
   Ohne Lookbehind geschrieben – den kennt Safari erst ab iOS 16.4. */
const DIGIT = "0-9²³¹⁰⁴-⁹½¼¾⅓⅔⅕⅖⅛";
function splitList(s, sep) {
  const KEEP = "\u0001";
  return s.replace(/\d+(?:,\d+)+/g, m => (m.split(",").length === 2 ? m.replace(",", KEEP) : m))
    .split(sep).map(x => x.split(KEEP).join(","));
}
/* Stelle des Doppelpunkts zwischen Begriff und verbotenen Wörtern, sonst -1 */
function colonPos(line) {
  const ratio = new RegExp(`[${DIGIT}]( ?)$`), num = new RegExp(`^( ?)[${DIGIT}]`);
  for (let i = line.indexOf(":"); i >= 0; i = line.indexOf(":", i + 1)) {
    const a = ratio.exec(line.slice(0, i)), b = num.exec(line.slice(i + 1));
    if (!(a && b && a[1] === b[1])) return i;
  }
  return -1;
}
/* Pro Zeile „Begriff“ oder „Begriff: verboten, verboten, …“.
   Zeilen ohne Doppelpunkt dürfen mehrere Begriffe mit Komma enthalten. */
function parseCards(text) {
  const seen = new Set(), out = [];
  const add = (w, f) => {
    const c = cleanField(w, 40), k = c.toLowerCase();
    if (!c || seen.has(k) || out.length >= CARD_MAX) return;
    seen.add(k);
    const fs = [], fk = new Set([k]);
    (f || []).forEach(x => { const v = cleanField(x, 30), vk = v.toLowerCase(); if (v && !fk.has(vk) && fs.length < FORBID_MAX) { fk.add(vk); fs.push(v); } });
    out.push({ w: c, f: fs });
  };
  String(text || "").split(/\r?\n/).forEach(line => {
    const i = colonPos(line);
    if (i > 0) add(line.slice(0, i), splitList(line.slice(i + 1), /[,;]/));
    else splitList(line, /[,;]/).forEach(w => add(w));
  });
  return out;
}
function cardsToText(cards) { return cards.map(c => c.f.length ? c.w + ": " + c.f.join(", ") : c.w).join("\n"); }

const SHARE_HEAD = "SneakPlay-Karten v1";
function encodeSet(set) {
  return [SHARE_HEAD, cleanField(set.name, 24)].concat(set.cards.map(c => [c.w].concat(c.f).map(x => cleanField(x, 40)).join("|"))).join("\n");
}
/* Liefert {name, cards} oder null. Toleriert Text drumherum (z. B. aus einem Messenger). */
function decodeSet(text) {
  const s = String(text || "").replace(/\r/g, "");
  const i = s.indexOf(SHARE_HEAD);
  if (i < 0) return null;
  const lines = s.slice(i).split("\n");
  const name = cleanField(lines[1] || "", 24);
  const seen = new Set(), cards = [];
  for (const ln of lines.slice(2)) {
    const parts = ln.split("|").map(x => cleanField(x, 40));
    const w = parts[0], k = (w || "").toLowerCase();
    if (!w || seen.has(k)) continue;
    seen.add(k);
    cards.push({ w, f: parts.slice(1).map(x => x.slice(0, 30)).filter(x => x && x.toLowerCase() !== k).slice(0, FORBID_MAX) });
    if (cards.length >= CARD_MAX) break;
  }
  return name && cards.length >= 3 ? { name, cards } : null;
}

/* Große Sets passen nicht in einen gut lesbaren QR-Code: in Teile zerlegen.
   Jeder Teil: SPQ|kennung|nr|anzahl|daten */
const QR_PART_BYTES = 560, QR_MAX_PARTS = 40;
function utf8Len(s) { return new TextEncoder().encode(s).length; }
function qrParts(text) {
  const chunks = [];
  let cur = "", curLen = 0;
  for (const ch of text) {
    const l = utf8Len(ch);
    if (curLen + l > QR_PART_BYTES) { chunks.push(cur); cur = ""; curLen = 0; }
    cur += ch; curLen += l;
  }
  if (cur || !chunks.length) chunks.push(cur);
  const id = range(4).map(() => "0123456789abcdefghijklmnopqrstuvwxyz"[rnd(36)]).join("");
  return chunks.map((c, i) => `SPQ|${id}|${i + 1}|${chunks.length}|${c}`);
}
function parseQrPart(s) {
  const m = /^SPQ\|([0-9a-z]{4})\|(\d{1,2})\|(\d{1,2})\|([\s\S]*)$/.exec(String(s || ""));
  if (!m) return null;
  const i = +m[2], n = +m[3];
  return i >= 1 && n >= 1 && i <= n && n <= QR_MAX_PARTS ? { id: m[1], i, n, data: m[4] } : null;
}
/* Sammler für gescannte Teile; liefert den Gesamttext, sobald alle da sind */
function partCollector() {
  let id = null, n = 0, got = {};
  return {
    add(p) {
      if (p.id !== id) { id = p.id; n = p.n; got = {}; }
      got[p.i] = p.data;
      return this.done() ? range(n).map(k => got[k + 1]).join("") : null;
    },
    done() { return n > 0 && range(n).every(k => got[k + 1] != null); },
    progress() { return { have: Object.keys(got).length, n }; }
  };
}

/* =====================================================================
   Menschen-Paare: Die Gruppe ist das Legespiel. Sucher verlassen den
   Raum, alle anderen bekommen eine Karte – je zwei gehören zusammen
   (gleiche Pantomime oder zwei Hälften wie ¾ und 0,75). Die Sucher tippen
   zwei Personen an, die führen vor; die App sagt, ob es ein Paar ist.
   ===================================================================== */
const MAX_SEEKERS = 2;
function minPairsPlayers(k) { return k === 2 ? 6 : MIN_PLAYERS.pairs; }
/* Sucher: möglichst nicht dieselben wie in der letzten Runde */
function pickSeekers(n, k, last) {
  k = Math.max(1, Math.min(MAX_SEEKERS, k, n - 4));
  const prev = new Set(Array.isArray(last) ? last : []);
  const fresh = range(n).filter(i => !prev.has(i));
  const from = fresh.length >= k ? fresh : range(n);
  return shuffle(from).slice(0, k).sort((a, b) => a - b);
}
/* Karten verteilen: card[i] = { p: Paar, side: 0|1 } · { joker: true } · null (Sucher) */
function dealPairs(n, seekers, pairs) {
  const holders = shuffle(range(n).filter(i => !seekers.includes(i)));
  const card = Array(n).fill(null);
  const np = Math.min(pairs.length, Math.floor(holders.length / 2));
  for (let p = 0; p < np; p++) { card[holders[2 * p]] = { p, side: 0 }; card[holders[2 * p + 1]] = { p, side: 1 }; }
  for (let k = 2 * np; k < holders.length; k++) card[holders[k]] = { joker: true };
  return { card, pairs: pairs.slice(0, np) };
}
function isPair(card, i, j) {
  const a = card[i], b = card[j];
  return i !== j && !!a && !!b && !a.joker && !b.joker && a.p === b.p;
}
/* Wertung Menschen-Paare
   st: { n, seekers[], found{sucher: Anzahl}, misses{sucher: Anzahl}, total, card[], gaveUp }
   Ein Sucher: alles gefunden mit höchstens halb so vielen Fehlversuchen wie
   Paaren → +3 · höchstens so vielen → +2 · sonst +1 · aufgegeben → 0
   Zwei Sucher: +1 je gefundenem Paar, wer mehr hat, gewinnt */
function scorePairs(st) {
  const d = Array(st.n).fill(0), aw = [], S = st.seekers;
  const f = i => (st.found && st.found[i]) || 0, m = i => (st.misses && st.misses[i]) || 0;
  if (S.length === 1) {
    const s = S[0], miss = m(s);
    if (st.gaveUp) aw.push({ icon: "🏳️", key: "memGiveUp", who: [s], n: f(s) });
    else {
      d[s] = miss <= st.total / 2 ? 3 : miss <= st.total ? 2 : 1;
      aw.push(d[s] === 3 ? { icon: "🐘", key: "memAce", who: [s], n: miss } : { icon: "🧠", key: "memDone", who: [s], n: miss });
    }
  } else {
    S.forEach(i => { d[i] = f(i); });
    const best = Math.max(...S.map(f));
    const top = S.filter(i => f(i) === best);
    if (best > 0) aw.push(top.length > 1 ? { icon: "🤝", key: "memTie", who: top, n: best } : { icon: "🏅", key: "memWin", who: top, n: best });
  }
  const joker = range(st.n).filter(i => st.card[i] && st.card[i].joker);
  if (joker.length) aw.push({ icon: "🤷", key: "memJoker", who: joker });
  return { delta: d, awards: aw };
}

/* =====================================================================
   Kritzel-Post: Stille Post mit Stift. Das Handy wandert einmal durch die
   Runde, abwechselnd wird gezeichnet und geraten. Jede Person sieht nur
   den Schritt direkt davor.
   ===================================================================== */
/* order: Spieler-Indizes in Reihenfolge · start: "app" (Begriff von der
   App, erste Person zeichnet) oder "self" (erste Person schreibt selbst) */
function postSteps(order, start) {
  return order.map((who, k) => ({ who, type: start === "self" ? (k === 0 ? "write" : k % 2 ? "draw" : "guess") : (k % 2 ? "guess" : "draw") }));
}
/* Schritte, die bewertet werden: jedes Raten direkt nach einem Bild */
function postLinks(steps) { return range(steps.length).filter(k => k > 0 && steps[k].type === "guess" && steps[k - 1].type === "draw"); }
/* Wertung: Bild erkannt → Zeichner und Rater je +1 · ganze Kette gehalten → alle +1 */
function scorePost(st) {
  const d = Array(st.n).fill(0), aw = [], L = postLinks(st.steps);
  const hit = L.filter(k => st.judged[k] === true);
  hit.forEach(k => { d[st.steps[k - 1].who] += 1; d[st.steps[k].who] += 1; });
  if (L.length && hit.length === L.length) {
    range(st.n).forEach(i => { d[i] += 1; });
    aw.push({ icon: "🔗", key: "postPerfect", who: null });
  } else if (L.length) {
    const k = L.find(x => st.judged[x] !== true);
    aw.push({ icon: "🌀", key: "postTwist", who: [st.steps[k - 1].who, st.steps[k].who] });
  }
  const artists = [...new Set(hit.map(k => st.steps[k - 1].who))];
  if (artists.length) aw.push({ icon: "🎨", key: "postArtist", who: artists });
  return { delta: d, awards: aw };
}
/* Zeichnung: Striche { c: Farbe, w: Stärke, p: [x0, y0, x1, y1, …] } mit
   Koordinaten 0…1000 (Breite) bzw. 0…750 (Höhe). Punkte, die näher als
   min am vorigen liegen, fallen weg – so bleibt der Rundenstand klein. */
const POST_W = 1000, POST_H = 750, POST_MAX_POINTS = 12000;
function addPoint(stroke, x, y, min = 4) {
  const p = stroke.p, cx = Math.round(Math.max(0, Math.min(POST_W, x))), cy = Math.round(Math.max(0, Math.min(POST_H, y)));
  const n = p.length;
  if (n >= 2 && Math.hypot(cx - p[n - 2], cy - p[n - 1]) < min) return false;
  p.push(cx, cy);
  return true;
}
function strokePoints(strokes) { return (strokes || []).reduce((s, x) => s + x.p.length / 2, 0); }
/* Vergleich von Begriffen (Groß-/Kleinschreibung, Leerraum, Satzzeichen egal) */
function sameText(a, b) {
  const n = s => String(s || "").toLowerCase().replace(/[\s.,!?;:„“"'’()-]+/g, " ").trim();
  return !!n(a) && n(a) === n(b);
}
