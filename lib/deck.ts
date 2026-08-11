/**
 * Deterministic HTML slide-deck renderer (v2). The model only ever produces the
 * structured SlideDeck data; this module owns the HTML/CSS/JS skeleton and
 * escapes every model-supplied string, so a deck can never inject script or
 * markup (no XSS). Pure — no Cloudflare binding import, so it is unit-testable.
 *
 * Design (inspired by structured-DSL deck tools like open-kimi-ppt, adapted to a
 * safe HTML pipeline): a fixed 1280×720 "stage" scaled to fit the viewport gives
 * a predictable PowerPoint-like look; rich per-slide layouts; presets themes;
 * keyboard/click navigation; speaker notes; and clean one-slide-per-page print.
 */
export type DeckColumn = { heading?: string; bullets: string[] };
export type DeckMetric = { value: string; label: string; caption?: string };
export type DeckSlide = {
  layout: "cover" | "agenda" | "section" | "bullets" | "two-column" | "comparison" | "metrics" | "quote" | "closing";
  kicker?: string;
  heading: string;
  subheading?: string;
  bullets?: string[];
  columns?: DeckColumn[];
  metrics?: DeckMetric[];
  body?: string;
  notes?: string;
};
export type DeckTheme = "minimal" | "corporate" | "midnight" | "slate" | "warm" | "forest";
export type Deck = { title: string; subtitle?: string; theme: DeckTheme; slides: DeckSlide[] };

export function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const ul = (items: string[] = []) =>
  `<ul>${items.filter(Boolean).map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>`;

function columnsFrom(slide: DeckSlide): DeckColumn[] {
  if (slide.columns && slide.columns.length) return slide.columns;
  const bullets = (slide.bullets || []).filter(Boolean);
  const mid = Math.ceil(bullets.length / 2);
  return [{ bullets: bullets.slice(0, mid) }, { bullets: bullets.slice(mid) }];
}

function slideBody(slide: DeckSlide): string {
  const heading = escapeHtml(slide.heading);
  const kicker = slide.kicker ? `<div class="kicker">${escapeHtml(slide.kicker)}</div>` : "";
  const sub = slide.subheading ? `<div class="sub">${escapeHtml(slide.subheading)}</div>` : "";
  const body = slide.body ? `<p class="body">${escapeHtml(slide.body)}</p>` : "";

  switch (slide.layout) {
    case "cover":
      return `<div class="fill center cover">${kicker}<h1>${heading}</h1>${sub}${body}</div>`;
    case "section":
      return `<div class="fill center section">${kicker}<h1>${heading}</h1>${sub}</div>`;
    case "closing":
      return `<div class="fill center closing">${kicker}<h1>${heading}</h1>${sub}${body}</div>`;
    case "quote":
      return `<div class="fill center quote">${kicker}<blockquote>${escapeHtml(slide.body || slide.heading)}</blockquote>${slide.body ? `<div class="cite">— ${heading}</div>` : ""}</div>`;
    case "agenda":
      return `${kicker}<h2>${heading}</h2>${sub}<ol class="agenda">${(slide.bullets || []).filter(Boolean).map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ol>`;
    case "metrics": {
      const cards = (slide.metrics || []).map((metric) =>
        `<div class="metric"><div class="mval">${escapeHtml(metric.value)}</div><div class="mlabel">${escapeHtml(metric.label)}</div>${metric.caption ? `<div class="mcap">${escapeHtml(metric.caption)}</div>` : ""}</div>`).join("");
      return `${kicker}<h2>${heading}</h2>${sub}<div class="metrics">${cards}</div>${body}`;
    }
    case "two-column":
    case "comparison": {
      const cols = columnsFrom(slide).map((col) =>
        `<div class="col">${col.heading ? `<h3>${escapeHtml(col.heading)}</h3>` : ""}${ul(col.bullets)}</div>`).join("");
      return `${kicker}<h2>${heading}</h2>${sub}<div class="cols">${cols}</div>${body}`;
    }
    default:
      return `${kicker}<h2>${heading}</h2>${sub}${ul(slide.bullets)}${body}`;
  }
}

function renderSlide(slide: DeckSlide, deckTitle: string, index: number, total: number): string {
  const notes = slide.notes ? `<aside class="notes">${escapeHtml(slide.notes)}</aside>` : "";
  const footer = slide.layout === "cover"
    ? ""
    : `<footer class="foot"><span>${escapeHtml(deckTitle)}</span><span>${index + 1} / ${total}</span></footer>`;
  return `<section class="slide slide-${slide.layout}"><div class="content">${slideBody(slide)}</div>${footer}${notes}</section>`;
}

const THEMES: Record<DeckTheme, string> = {
  minimal: "--bg:#ffffff;--ink:#141414;--muted:#6b6b6b;--accent:#141414;--accent2:#7c7c7c;--card:#f4f4f5",
  corporate: "--bg:#0e1b33;--ink:#f4f7ff;--muted:#9fb3d9;--accent:#5b8cff;--accent2:#8fb0ff;--card:#152b44",
  midnight: "--bg:#0b0d12;--ink:#f2f3f5;--muted:#9aa0ab;--accent:#8a7bf0;--accent2:#b3a8ff;--card:#171a22",
  slate: "--bg:#1f2937;--ink:#f8fafc;--muted:#a8b3c2;--accent:#38bdf8;--accent2:#7dd3fc;--card:#28323f",
  warm: "--bg:#faf6f0;--ink:#2b2118;--muted:#7a6a58;--accent:#c2622d;--accent2:#e08a4e;--card:#f1e8dc",
  forest: "--bg:#0f1f18;--ink:#eef7f1;--muted:#9dbcac;--accent:#3fbb7a;--accent2:#78d6a2;--card:#16261e",
};

export function renderDeck(deck: Deck): string {
  const theme: DeckTheme = THEMES[deck.theme] ? deck.theme : "minimal";
  const total = deck.slides.length;
  const slides = deck.slides.map((slide, index) => renderSlide(slide, deck.title, index, total)).join("\n");
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(deck.title)}</title>
<style>
:root{${THEMES[theme]}}
*{box-sizing:border-box;margin:0}
html,body{height:100%;background:#0a0a0c;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif}
.viewport{position:fixed;inset:0;display:flex;align-items:center;justify-content:center;overflow:hidden}
.stage{width:1280px;height:720px;position:relative;transform-origin:center center}
.slide{position:absolute;inset:0;display:none;background:var(--bg);color:var(--ink);overflow:hidden}
.slide.active{display:block}
.content{position:absolute;inset:0;padding:72px 96px;display:flex;flex-direction:column;justify-content:center}
h1{font-size:60px;line-height:1.06;letter-spacing:-.01em;font-weight:760}
h2{font-size:40px;line-height:1.12;font-weight:720;color:var(--accent);margin-bottom:26px}
h3{font-size:22px;color:var(--accent);margin-bottom:12px}
.kicker{font-size:15px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:var(--accent);margin-bottom:18px}
.sub{font-size:24px;color:var(--muted);margin-top:16px;line-height:1.4}
.body{font-size:22px;color:var(--muted);line-height:1.55;margin-top:16px;max-width:60ch}
.fill{flex:1;justify-content:center}
.center{align-items:flex-start}
.cover h1{font-size:76px} .cover{justify-content:center}
.section{align-items:flex-start;border-left:8px solid var(--accent);padding-left:28px}
.section h1{font-size:56px;color:var(--ink)}
.closing{align-items:center;text-align:center}
ul,ol{padding-left:1.1em} li{font-size:26px;line-height:1.75;margin:6px 0;color:var(--ink)}
.agenda{counter-reset:a;list-style:none;padding:0} .agenda li{counter-increment:a;position:relative;padding-left:64px;font-size:28px;margin:14px 0}
.agenda li::before{content:counter(a,decimal-leading-zero);position:absolute;left:0;top:2px;font-size:22px;font-weight:800;color:var(--accent);font-variant-numeric:tabular-nums}
.cols{display:flex;gap:48px;margin-top:8px}.col{flex:1;background:var(--card);border-radius:16px;padding:26px 30px}.col li{font-size:22px}
.metrics{display:flex;gap:28px;margin-top:14px}.metric{flex:1;background:var(--card);border-radius:18px;padding:30px 26px;text-align:center}
.mval{font-size:64px;font-weight:800;color:var(--accent);letter-spacing:-.02em}.mlabel{font-size:19px;margin-top:8px}.mcap{font-size:15px;color:var(--muted);margin-top:8px}
.quote blockquote{font-size:40px;font-style:italic;line-height:1.35;max-width:22ch}.cite{font-size:22px;color:var(--muted);margin-top:24px}
.foot{position:absolute;left:96px;right:96px;bottom:34px;display:flex;justify-content:space-between;font-size:14px;color:var(--muted);font-variant-numeric:tabular-nums}
.notes{display:none}
.bar{position:fixed;left:0;right:0;bottom:0;height:4px;background:rgba(127,127,127,.18);z-index:5}.bar span{display:block;height:100%;background:var(--accent);transition:width .25s}
body.shownotes .notes{display:block;position:fixed;left:20px;right:20px;bottom:24px;background:rgba(10,10,12,.92);color:#fff;padding:14px 18px;border-radius:12px;font-size:15px;z-index:6;transform:none}
@media print{
  @page{size:1280px 720px;margin:0}
  html,body{background:#fff}
  .viewport{position:static;display:block}
  .stage{width:1280px;height:auto;transform:none!important}
  .slide{position:relative;display:block!important;width:1280px;height:720px;page-break-after:always;break-after:page}
  .bar,.notes{display:none!important}
}
</style>
</head>
<body>
<div class="viewport"><div class="stage" id="stage">
${slides}
</div></div>
<div class="bar"><span id="prog"></span></div>
<script>
(function(){
  var stage=document.getElementById('stage'),s=stage.querySelectorAll('.slide'),i=0,n=${total};
  function fit(){var k=Math.min(window.innerWidth/1280,window.innerHeight/720);stage.style.transform='scale('+k+')';}
  function show(x){i=Math.max(0,Math.min(n-1,x));for(var j=0;j<s.length;j++)s[j].classList.toggle('active',j===i);
    document.getElementById('prog').style.width=((i+1)/n*100)+'%';location.hash=(i+1);}
  window.addEventListener('resize',fit);
  document.addEventListener('keydown',function(e){
    if(e.key==='ArrowRight'||e.key===' '||e.key==='PageDown'){show(i+1);e.preventDefault();}
    else if(e.key==='ArrowLeft'||e.key==='PageUp'){show(i-1);e.preventDefault();}
    else if(e.key==='Home'){show(0);} else if(e.key==='End'){show(n-1);}
    else if(e.key.toLowerCase()==='n'){document.body.classList.toggle('shownotes');}
  });
  document.addEventListener('click',function(e){show(e.clientX/window.innerWidth<0.25?i-1:i+1);});
  fit();show((parseInt(location.hash.slice(1),10)||1)-1);
})();
</script>
</body>
</html>`;
}
