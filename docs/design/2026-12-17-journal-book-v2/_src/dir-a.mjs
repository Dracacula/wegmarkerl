// Direction A, "Fieldbook": the tactile one. A linen hardcover on a cloth desk,
// taped prints, handwriting, a ribbon for today and index tabs for chapters.
import { ic, page, E, photoSvg, LINEN, GRAIN, BASE_CSS, themeBlocks, docShell, themeToggle, fitAb, LAYOUTS, LAYOUT_DAY3, layoutThumb, GROUPS, tile, FILL_MODES, FILL_RULES } from './shared.mjs';
import { A as P } from './pages.mjs';

const LIGHT = `
--doc:#F5F1E7;--desk:#E2DAC8;--desk-calm:#EAE4D6;--desk-ink:#2A2920;--desk-muted:#675F4E;--desk-line:rgb(60 48 20/.16);
--linen:#1B5E4B;--linen-edge:#124033;--paper:#FAF7F0;--paper-warm:#F3EDE0;--paper-edge:#E6DFCE;--deck:#CFC6AF;--print:#FFFEFA;--print-ink:#3A3A36;
--ink:#15222B;--ink-2:#3C505C;--ink-3:#5A6B78;--pencil:#8D979C;
--brass:#B5873A;--brass-ink:#7A5514;--brass-soft:rgb(181 135 58/.14);--ribbon:linear-gradient(90deg,#8E6A22,#C9A14E 45%,#9F7A2C);
--green:#1B5E4B;--green-ink:#174F40;--green-soft:rgb(27 94 75/.10);--on-green:#FFFFFF;
--stamp:#A8402B;--danger:#B83B2E;--danger-ink:#9E2A1E;--danger-soft:rgb(184 59 46/.10);--chalk:#D2452D;
--thread:#8E6A22;--foil:linear-gradient(168deg,#F3E0A6,#C9A14E 42%,#8E6A22 58%,#E6CB85);--foil-flat:#DDBE72;--ep-bg:#E9DFC6;--ep-dot:rgb(27 94 75/.32);--pin:radial-gradient(circle at 34% 28%,#FBEBB9,#C9A14E 52%,#7A5514);
--tray:#FBF8F1;--pop:#FFFDF8;--seg:rgb(60 48 20/.09);--kraft:#E9DCC0;
--rule:rgb(21 34 43/.09);--rule-strong:rgb(21 34 43/.2);--tape:rgb(224 198 142/.74);--washi:rgb(27 94 75/.26);
--bar:#FFFFFF;--bar-line:rgb(21 34 43/.08);--focus:#1B5E4B;
--edge-shade:rgb(118 102 74/.10);--page-hi:rgb(255 253 246/.28);--gutter-mid:rgb(42 35 24/.09);--gutter-deep:rgb(28 24 18/.24);
--corner-fold:#E4DCC9;--corner-under:#EFE8D8;--grain:${GRAIN(0.05)};
--shadow-photo:0 1px 2px rgb(40 30 10/.16),0 6px 14px -4px rgb(40 30 10/.24);
--shadow-pop:0 0 0 1px rgb(60 48 20/.10),0 4px 10px -2px rgb(40 30 10/.12),0 16px 32px -8px rgb(40 30 10/.24);
--shadow-flat:0 0 0 1px rgb(60 48 20/.12),0 2px 4px -1px rgb(40 30 10/.10),0 10px 20px -10px rgb(40 30 10/.20);
--plate-sea:#DCE6E4;--plate-land:#F4EFE2;--plate-coast:#9FB1AE;--plate-grid:rgb(21 34 43/.07);--plate-river:#A9C6CF;--plate-river-ink:#4F7C8C;--plate-route:#1B5E4B;--plate-casing:#FFFEFA;--plate-ink:#15222B;--plate-muted:#6E8791;`;
const DARK = `
--doc:#0A100F;--desk:#101816;--desk-calm:#131B19;--desk-ink:#E9E4D6;--desk-muted:#9AA29B;--desk-line:rgb(255 244 214/.13);
--linen:#143C31;--linen-edge:#0A211A;--paper:#1B2429;--paper-warm:#222D33;--paper-edge:#2C3941;--deck:#11181C;--print:#E9E5DA;--print-ink:#3A3A36;
--ink:#EEE9DC;--ink-2:#C5CAC6;--ink-3:#95A2A6;--pencil:#6B797F;
--brass:#D4A44C;--brass-ink:#E3BE74;--brass-soft:rgb(212 164 76/.16);--ribbon:linear-gradient(90deg,#7C5C1C,#B8923F 45%,#8C6A24);
--green:#3F9C80;--green-ink:#7FCBB0;--green-soft:rgb(95 180 150/.14);--on-green:#06201A;
--stamp:#E27F66;--danger:#E0705F;--danger-ink:#F0998B;--danger-soft:rgb(224 112 95/.14);--chalk:#FF8364;
--thread:#E3BE74;--foil:linear-gradient(168deg,#F3E0A6,#C9A14E 42%,#8E6A22 58%,#E6CB85);--foil-flat:#DDBE72;--ep-bg:#24302D;--ep-dot:rgb(212 164 76/.28);--pin:radial-gradient(circle at 34% 28%,#FBEBB9,#C9A14E 52%,#7A5514);
--tray:#182126;--pop:#1F2A30;--seg:rgb(255 244 214/.08);--kraft:#3A3628;
--rule:rgb(230 236 239/.09);--rule-strong:rgb(230 236 239/.22);--tape:rgb(214 184 122/.42);--washi:rgb(95 180 150/.3);
--bar:#141C20;--bar-line:rgb(255 255 255/.07);--focus:#7FCBB0;
--edge-shade:rgb(0 0 0/.24);--page-hi:rgb(255 244 220/.045);--gutter-mid:rgb(0 0 0/.22);--gutter-deep:rgb(0 0 0/.55);
--corner-fold:#2B3943;--corner-under:#232F36;--grain:${GRAIN(0.09)};
--shadow-photo:0 1px 3px rgb(0 0 0/.4),0 8px 16px -4px rgb(0 0 0/.5);
--shadow-pop:0 0 0 1px rgb(255 244 214/.11),0 16px 32px -8px rgb(0 0 0/.6);
--shadow-flat:0 0 0 1px rgb(255 244 214/.09),0 10px 20px -10px rgb(0 0 0/.6);
--plate-sea:#18272E;--plate-land:#27343B;--plate-coast:#4A5D66;--plate-grid:rgb(255 255 255/.05);--plate-river:#3C5F6C;--plate-river-ink:#8FB7C4;--plate-route:#7FCBB0;--plate-casing:#141C20;--plate-ink:#E6E1D3;--plate-muted:#7F9299;`;

const CSS = `
/* Layout idea: the book is the only loud object. It sits on a quiet cloth desk; every control is a small paper or brass thing lying next to it. */
${themeBlocks(LIGHT, DARK)}
:root{--f-display:'Fraunces',Georgia,'Times New Roman',serif;--f-hand:'Kalam','Segoe Print','Bradley Hand',cursive;--f-ui:'Instrument Sans','Instrument Sans Variable',ui-sans-serif,system-ui,sans-serif;--f-num:'Barlow Semi Condensed','Arial Narrow',sans-serif;--weave:${LINEN}}
${BASE_CSS}
body{background:var(--doc);color:var(--desk-ink);font:15px/1.55 var(--f-ui)}
.doc-top{border-bottom:1px solid var(--desk-line);font-size:14px}
.doc-top .back{display:inline-flex;align-items:center;gap:6px;font-weight:600;text-decoration:none}
.doc-top .other{color:var(--desk-muted)}
.theme-tg,.seg{display:inline-flex;padding:3px;border-radius:999px;background:var(--seg)}
.theme-tg button,.seg span{display:inline-flex;align-items:center;gap:6px;height:30px;padding:0 13px;border-radius:999px;font-weight:600;font-size:13px;color:var(--desk-muted)}
.theme-tg button[aria-pressed="true"],.seg .on{background:var(--pop);color:var(--desk-ink);box-shadow:0 0 0 1px var(--desk-line),0 1px 2px rgb(40 30 10/.12)}
.intro{display:grid;grid-template-columns:minmax(0,5fr) minmax(0,7fr);gap:16px 48px;align-items:end;padding:44px 0 4px}
.intro h1{font:500 clamp(36px,5.4vw,60px)/1 var(--f-display);letter-spacing:-.03em;text-wrap:balance}
.intro .tag{font:italic 400 19px/1.35 var(--f-display);color:var(--desk-muted);margin-top:10px}
.intro p{max-width:62ch}
.type-row{display:flex;flex-wrap:wrap;gap:10px 28px;margin-top:14px;font-size:13px;color:var(--desk-muted)}
.type-row b{display:block;color:var(--desk-ink);font-weight:400;font-size:22px;line-height:1.2}
.sheet h2{font:500 28px/1.1 var(--f-display);letter-spacing:-.015em;text-wrap:balance}
.sheet-head .k{display:block;font:600 14px var(--f-num);letter-spacing:.04em;color:var(--brass-ink);margin-bottom:4px}
.sheet-head p{color:var(--desk-muted)}
.notes{font-size:14px;color:var(--desk-muted)}.notes b{color:var(--desk-ink);font-weight:600}
.notes li::before{background:var(--brass)}
.ab{border-radius:10px;box-shadow:0 0 0 1px var(--desk-line),0 24px 44px -28px rgb(40 30 10/.4);color:var(--desk-ink);font:13px/1.4 var(--f-ui)}
.pair{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:20px;margin-top:20px}
.pair figcaption,.phone-cap{font-size:13px;color:var(--desk-muted);margin-top:10px}
.phone-cap b{display:block;color:var(--desk-ink);font-size:14px}
.ab-row{gap:16px}.phone-wrap{zoom:.94}
@media (max-width:440px){.phone-wrap{zoom:.84}}
@media (max-width:760px){.intro,.pair{grid-template-columns:minmax(0,1fr)}}

/* ---- app chrome ---- */
.appbar{height:48px;display:flex;align-items:center;gap:22px;padding:0 20px;background:var(--bar);border-bottom:1px solid var(--bar-line);color:var(--ink-2)}
.appbar .wm{font:600 17px var(--f-display);color:var(--ink);letter-spacing:-.01em}
.appbar nav{display:flex;gap:2px}.appbar nav span{padding:6px 11px;border-radius:7px;font-weight:500}
.appbar nav .on{color:var(--green-ink);background:var(--green-soft);font-weight:600}
.appbar .av{margin-inline-start:auto;width:28px;height:28px;border-radius:50%;background:var(--green);color:var(--on-green);display:grid;place-items:center;font-weight:600;font-size:11px}
.desk{position:relative;height:702px;background:var(--weave),var(--desk)}
.desk.is-calm{background:var(--desk-calm)}
.bookbar{height:56px;display:flex;align-items:center;gap:16px;padding:0 24px}
.crumb{flex:1;min-width:0;display:flex;align-items:baseline;gap:8px;color:var(--desk-muted)}
.crumb b{font:600 18px var(--f-display);color:var(--desk-ink);letter-spacing:-.01em}
.acts{flex:1;display:flex;justify-content:flex-end;align-items:center;gap:8px}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:7px;height:36px;padding:0 15px;border-radius:999px;font-weight:600;font-size:13px;white-space:nowrap;border:1px solid transparent}
.btn-quiet{box-shadow:inset 0 0 0 1px var(--desk-line);color:var(--desk-ink)}
.btn-primary{background:var(--green);color:var(--on-green)}
.btn-danger{background:var(--danger);color:#fff}
.btn-icon{width:36px;padding:0}
.btn:active{transform:scale(.97)}
.rnd{width:36px;height:36px;border-radius:50%;display:grid;place-items:center;background:var(--pop);color:var(--desk-ink);box-shadow:0 0 0 1px var(--desk-line),0 1px 2px rgb(40 30 10/.12)}
.rnd.brass{box-shadow:0 0 0 1.5px var(--brass),0 1px 3px rgb(40 30 10/.2);color:var(--brass-ink)}

/* ---- the book ---- */
.book{position:absolute;display:flex;padding:12px 16px;border-radius:8px;background:var(--weave),linear-gradient(155deg,rgb(255 255 255/.09),transparent 42%,rgb(0 0 0/.22)),var(--linen);
  box-shadow:0 0 0 1px var(--linen-edge),0 1px 2px rgb(16 26 32/.18),0 8px 18px -4px rgb(16 26 32/.22),0 22px 44px -12px rgb(16 26 32/.3),0 36px 68px -20px rgb(16 26 32/.2),inset 0 1px 0 rgb(255 255 255/.16)}
.leaf{position:relative}
.leaf .pg{overflow:hidden;border-radius:inherit}
.leaf-l{border-radius:3px 0 0 3px;box-shadow:-1px 0 0 var(--paper-edge),-2px 1px 0 var(--deck),-3px 1px 0 var(--paper-edge),-4px 2px 0 var(--deck)}
.leaf-r{border-radius:0 3px 3px 0;box-shadow:1px 0 0 var(--paper-edge),2px 1px 0 var(--deck),3px 1px 0 var(--paper-edge),4px 2px 0 var(--deck),5px 2px 0 var(--paper-edge),6px 3px 0 var(--deck),7px 3px 0 var(--paper-edge),8px 4px 0 var(--deck)}
.leaf::after{content:"";position:absolute;inset:0;pointer-events:none;border-radius:inherit}
.leaf-l::after{background:linear-gradient(90deg,var(--edge-shade),transparent 6%,transparent 80%,var(--page-hi) 90%,var(--gutter-mid) 96%,var(--gutter-deep))}
.leaf-r::after{background:linear-gradient(270deg,var(--edge-shade),transparent 6%,transparent 80%,var(--page-hi) 90%,var(--gutter-mid) 96%,var(--gutter-deep))}
.curl{position:absolute;right:0;bottom:0;width:58px;height:58px;z-index:3}
.curl::before{content:"";position:absolute;inset:0;clip-path:polygon(100% 0,100% 100%,0 100%);background:linear-gradient(135deg,rgb(20 16 8/.34) 50%,var(--corner-under) 60%)}
.curl i{position:absolute;inset:0;filter:drop-shadow(-2px -2px 3px rgb(20 16 8/.22))}
.curl i::before{content:"";position:absolute;inset:0;clip-path:polygon(0 0,100% 0,0 100%);background:linear-gradient(135deg,var(--paper) 0,var(--corner-fold) 34%,var(--paper) 44%,var(--corner-fold) 50%)}
.ribbon{position:absolute;width:13px;background:var(--ribbon);z-index:4;box-shadow:1px 0 2px rgb(0 0 0/.25);clip-path:polygon(0 0,100% 0,100% 100%,50% calc(100% - 7px),0 100%)}
.ribbon.is-in{top:0;height:calc(100% + 26px)}
.ribbon.is-tail{top:calc(100% - 14px);height:40px}
.tabs{position:absolute;top:34px;left:calc(100% - 9px);display:flex;flex-direction:column;gap:5px;z-index:0}
.tab{writing-mode:vertical-rl;padding:12px 6px 12px 7px;min-height:74px;border-radius:0 7px 7px 0;background:var(--paper-warm);color:var(--ink-3);font:600 11.5px var(--f-ui);box-shadow:1px 1px 0 var(--deck),2px 2px 5px rgb(20 16 8/.18);text-align:center;white-space:nowrap}
.tab.on{background:var(--paper);color:var(--ink);padding-inline-end:11px;box-shadow:inset -3px 0 0 var(--green),1px 1px 0 var(--deck),2px 2px 6px rgb(20 16 8/.22)}
.tab.more{background:none;box-shadow:none;color:var(--desk-muted);min-height:0;font-weight:500;margin-left:14px}
.pager{position:absolute;left:0;right:0;display:flex;justify-content:center;align-items:center;gap:14px;color:var(--desk-muted)}
.pager b{color:var(--desk-ink);font:600 14px var(--f-num);letter-spacing:.02em;font-variant-numeric:tabular-nums}
.pager .lnk{display:inline-flex;align-items:center;gap:6px;font-weight:600;color:var(--desk-ink)}
.pager .sep{width:1px;height:18px;background:var(--desk-line)}
.pad{position:absolute;width:156px;padding:22px 12px 12px;border-radius:3px;background:var(--paper);box-shadow:0 0 0 1px var(--desk-line),2px 2px 0 var(--paper-edge),4px 4px 0 var(--deck),6px 10px 18px -6px rgb(40 30 10/.35);color:var(--ink)}
.pad::before{content:"";position:absolute;inset:0 0 auto 0;height:12px;border-radius:3px 3px 0 0;background:var(--weave),var(--linen)}
.pad .d{display:block;font:600 12px var(--f-num);letter-spacing:.04em;color:var(--green-ink)}
.pad b{display:block;font:500 17px/1.15 var(--f-display);margin:2px 0 10px}
.pad .pb{display:flex;align-items:center;gap:8px;width:100%;height:38px;padding:0 10px;margin-top:6px;border-radius:8px;font-weight:600;font-size:13px;background:var(--brass-soft);color:var(--ink)}
.pad .pb .ic{color:var(--brass-ink)}
.pad small{display:block;margin-top:10px;font-size:11.5px;line-height:1.35;color:var(--ink-3)}

/* flat book for designing */
.spread{position:absolute;display:flex}
.pcol{position:relative}
.pcol .pg{box-shadow:var(--shadow-flat)}
.pcol.l .pg::after,.pcol.r .pg::after{content:"";position:absolute;top:0;bottom:0;width:14px;pointer-events:none}
.pcol.l .pg::after{right:0;background:linear-gradient(90deg,transparent,var(--gutter-mid))}
.pcol.r .pg::after{left:0;background:linear-gradient(270deg,transparent,var(--gutter-mid))}
.ptab{position:absolute;bottom:calc(100% - 2px);left:16px;z-index:1;display:flex;align-items:center;gap:8px;height:34px;padding:0 4px 6px 10px;border-radius:5px 5px 0 0;background:var(--grain),var(--paper-warm);box-shadow:0 0 0 1px var(--desk-line),0 -2px 5px -1px rgb(20 16 8/.2);font-size:12px;color:var(--ink-3);white-space:nowrap}
.leaf-r .ptab{left:auto;right:16px}
.leaf-l.is-board{box-shadow:none}
.ptab b{color:var(--ink);font:600 13px var(--f-num);letter-spacing:.02em}
.ptab .by{display:inline-flex;align-items:center;gap:4px;padding-inline-start:8px;border-inline-start:1px solid var(--rule-strong);white-space:nowrap}
.ptab .by.you{color:var(--brass-ink)}
.mini{width:26px;height:24px;display:grid;place-items:center;border-radius:5px;color:var(--ink-2)}
.mini.on{background:var(--brass-soft);color:var(--ink)}
.addpg{position:absolute;z-index:5;width:28px;height:28px;border-radius:50%;display:grid;place-items:center;background:var(--pin);color:#35260A;box-shadow:inset 0 1px 0 rgb(255 255 255/.45),0 0 0 1px #7A5514,0 2px 3px rgb(30 20 0/.4),2px 5px 6px -2px rgb(30 20 0/.35)}
.addpg.on{box-shadow:inset 0 1px 0 rgb(255 255 255/.45),0 0 0 1px #7A5514,0 0 0 4px var(--brass-soft),0 0 0 5px var(--brass),0 2px 3px rgb(30 20 0/.4)}
.addpg::after{content:"";position:absolute;inset:-8px}
.tip{position:absolute;z-index:6;padding:4px 9px 2px;border-radius:2px;background:var(--kraft);color:var(--ink);box-shadow:0 1px 2px rgb(40 30 10/.3);font:700 13.5px/1.3 var(--f-hand);white-space:nowrap;transform:rotate(-1.5deg)}
.page.show-margins::after{content:"";position:absolute;inset:28px;border:1px dashed var(--rule-strong);pointer-events:none}

/* tools on the paper: stitched thread, brass pins, a chalk line */
.sel{position:absolute;z-index:6;--st:repeating-linear-gradient(90deg,var(--thread) 0 7px,transparent 7px 11px);--sv:repeating-linear-gradient(0deg,var(--thread) 0 7px,transparent 7px 11px);
  background:var(--st) top/100% 1.5px no-repeat,var(--st) bottom/100% 1.5px no-repeat,var(--sv) left/1.5px 100% no-repeat,var(--sv) right/1.5px 100% no-repeat;filter:drop-shadow(0 1px .5px rgb(30 20 0/.4))}
.hd{position:absolute;width:13px;height:13px;border-radius:50%;background:var(--pin);box-shadow:0 0 0 .5px #7A5514,1px 2px 2px rgb(30 20 0/.45),3px 5px 4px -2px rgb(30 20 0/.35)}
.hd::after{content:"";position:absolute;inset:-16px}
.hd.nw{left:-7px;top:-7px}.hd.ne{right:-7px;top:-7px}.hd.sw{left:-7px;bottom:-7px}.hd.se{right:-7px;bottom:-7px}
.rot{position:absolute;left:50%;top:100%;margin:16px 0 0 -12px;width:24px;height:24px;border-radius:50%;display:grid;place-items:center;background:var(--pin);color:#35260A;box-shadow:inset 0 1px 0 rgb(255 255 255/.45),0 0 0 1px #7A5514,1px 3px 3px rgb(30 20 0/.4)}
.rot::before{content:"";position:absolute;left:50%;bottom:100%;width:1.5px;height:16px;margin-left:-.75px;background:var(--thread)}
.abar{position:absolute;left:50%;bottom:calc(100% + 14px);transform:translateX(-50%);display:flex;align-items:center;gap:2px;height:38px;padding:0 5px 0 9px;border-radius:5px;background:var(--grain),var(--pop);box-shadow:var(--shadow-pop);color:var(--ink);white-space:nowrap}
.abar::before{content:"";flex:none;width:10px;height:10px;margin-inline-end:8px;border-radius:50%;background:var(--desk);box-shadow:0 0 0 2px var(--brass),inset 0 1px 1px rgb(0 0 0/.4)}
.abar::after{content:"";position:absolute;left:50%;top:100%;width:1.5px;height:14px;margin-left:-.75px;background:var(--thread)}
.abar b{font-weight:600;font-size:12.5px;padding-inline-end:8px;margin-inline-end:4px;border-inline-end:1px solid var(--rule-strong)}
.abar .a{width:32px;height:30px;display:grid;place-items:center;border-radius:6px;color:var(--ink-2)}
.abar .a.del{color:var(--danger-ink)}
.phone .abar{height:40px}.phone .abar .a{width:38px;height:36px}
.gd{position:absolute;z-index:5;background:var(--chalk);pointer-events:none;box-shadow:0 0 3px color-mix(in oklab,var(--chalk) 55%,transparent)}
.gd-v{top:0;bottom:0;width:1.5px}.gd-h{height:1.5px}
.gd::before,.gd::after{content:"";position:absolute;width:7px;height:7px;border-radius:50%;background:var(--pin);box-shadow:1px 1px 1px rgb(30 20 0/.4)}
.gd-v::before{left:-2.75px;top:5px}.gd-v::after{left:-2.75px;bottom:5px}
.gd-h::before{top:-2.75px;left:-3px}.gd-h::after{top:-2.75px;right:-3px}
.gd em{position:absolute;font:700 13px/1 var(--f-hand);font-style:normal;color:var(--danger-ink);background:var(--grain),var(--pop);box-shadow:0 0 0 1px var(--chalk),0 1px 2px rgb(30 20 0/.25);padding:4px 7px 3px;border-radius:2px;white-space:nowrap;transform:rotate(-1.5deg)}
.gd-v em{top:16px;left:7px}.gd-h em{left:10px;top:8px}
.cv-emblem svg{display:block;width:100%;height:100%}.cv-title .caret{background:var(--foil-flat)}
.caret{display:inline-block;width:1.5px;height:.9em;margin-inline-start:2px;vertical-align:-.08em;background:currentColor}
.tw{position:relative;display:inline-block}

/* tray */
.tray::before{content:"";position:absolute;inset:-5px 0 auto 0;height:5px;background:var(--weave),var(--linen);box-shadow:0 -1px 0 var(--linen-edge)}
.tray{position:absolute;left:0;right:0;bottom:0;background:var(--grain),var(--tray);box-shadow:0 -1px 0 var(--desk-line),0 -10px 24px -14px rgb(40 30 10/.3);color:var(--ink)}
.tray-tabs{display:flex;align-items:center;gap:4px;height:40px;padding:0 20px;border-bottom:1px solid var(--rule)}
.tt{display:inline-flex;align-items:center;gap:7px;height:30px;padding:0 12px;border-radius:8px;font-weight:600;font-size:13px;color:var(--ink-3);white-space:nowrap}
.tt.on{background:var(--brass-soft);color:var(--ink);box-shadow:inset 0 -2px 0 var(--brass)}
.tray-row{display:flex;gap:10px;padding:10px 20px 12px;overflow:hidden}
.lay{display:flex;flex-direction:column;align-items:center;gap:5px;flex:none;width:78px;padding:6px 4px 4px;border-radius:8px;border:1px solid transparent}
.lay-pg{position:relative;width:40px;height:54px;background:var(--paper);box-shadow:0 0 0 1px var(--rule-strong),0 1px 2px rgb(40 30 10/.12);border-radius:1.5px}
.lay-pg i{position:absolute;border-radius:1px}
.lk-p{background:color-mix(in oklab,var(--brass) 42%,var(--paper))}.lk-m{background:color-mix(in oklab,var(--green) 38%,var(--paper))}
.lk-n{background:repeating-linear-gradient(var(--ink-3) 0 1px,transparent 1px 4px);opacity:.5}
.lk-s{background:radial-gradient(circle at 3px 50%,var(--green) 0 2px,transparent 2.5px) 0 0/100% 5px repeat-y}
.lk-t{background:var(--kraft);box-shadow:inset 0 0 0 1px var(--brass)}
.lay-nm{font-size:11px;font-weight:500;color:var(--ink-2);white-space:nowrap}
.lay.is-sel{background:var(--brass-soft);border-color:var(--brass)}.lay.is-sel .lay-nm{color:var(--ink);font-weight:600}
.tile{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;flex:none;width:78px;height:72px;border-radius:10px;background:var(--paper);box-shadow:0 0 0 1px var(--rule-strong),0 2px 3px -1px rgb(40 30 10/.2);font-size:11.5px;font-weight:600;color:var(--ink-2);white-space:nowrap}
.tile .ic{color:var(--brass-ink)}

/* ---- paper and what sits on it ---- */
.page{background:var(--grain),var(--paper);color:var(--ink);font-family:var(--f-display)}
.folio{position:absolute;bottom:18px;font:500 11.5px var(--f-num);letter-spacing:.06em;color:var(--ink-3)}
.side-l .folio{left:40px}.side-r .folio{right:40px}
.run-head{display:none}
.el-title .t-no{display:block;font:600 13px var(--f-num);letter-spacing:.08em;color:var(--brass-ink)}
.el-title h2{font:500 46px/1 var(--f-display);letter-spacing:-.025em;margin-top:6px;white-space:nowrap}
.el-title .t-dates{display:block;margin-top:12px;font:500 14px var(--f-num);letter-spacing:.04em;color:var(--ink-2)}
.el-title .t-sub{display:block;font:italic 400 15px var(--f-display);color:var(--ink-3)}
.el-head .h-day{display:block;font:600 13px/14px var(--f-num);letter-spacing:.06em;color:var(--green-ink)}
.el-head h3{font:500 31px/34px var(--f-display);letter-spacing:-.02em;white-space:nowrap}
.el-head .h-date{display:block;font:italic 400 13.5px/16px var(--f-display);color:var(--ink-3)}
.el-head .h-up{position:absolute;right:0;top:6px;display:inline-flex;align-items:center;gap:5px;padding:5px 10px;border:1.5px dashed var(--pencil);border-radius:5px;font:700 14px var(--f-hand);color:var(--ink-3);transform:rotate(3deg)}
.el-photo,.el-map,.el-gallery .g{background:var(--print);padding:7px;box-shadow:var(--shadow-photo)}
.el-photo:has(.cap){padding-bottom:28px}
.el-photo .cap{position:absolute;left:8px;right:8px;bottom:4px;font:400 14.5px/20px var(--f-hand);color:var(--print-ink);text-align:center;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ph-box::after,.el-gallery .g::after,.fr::after{content:"";position:absolute;inset:0;outline:1px solid rgb(0 0 0/.1);outline-offset:-1px;pointer-events:none}
.el-gallery .g::after{inset:7px}
.tape{position:absolute;z-index:2;width:76px;height:20px;background:var(--tape);box-shadow:0 1px 1px rgb(0 0 0/.08);clip-path:polygon(0 0,3% 22%,0 42%,3% 62%,0 82%,2% 100%,98% 100%,100% 80%,97% 60%,100% 40%,97% 20%,100% 0)}
.tape-t{left:50%;top:-11px;margin-left:-38px;transform:rotate(-2deg)}
.tape-l{left:-24px;top:8px;transform:rotate(-40deg)}.tape-r{right:-24px;top:8px;transform:rotate(40deg)}
.el-gallery .g{position:absolute}
.el-gallery .g1{left:0;top:0;width:62%;height:100%;transform:rotate(-1.5deg)}
.el-gallery .g2{left:65%;top:0;width:35%;height:47%;transform:rotate(2deg)}
.el-gallery .g3{left:64%;top:52%;width:36%;height:48%;transform:rotate(-2deg)}
.el-strip{background:var(--print);padding:6px;box-shadow:var(--shadow-photo)}
.strip{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);gap:5px;height:100%}.fr{position:relative;overflow:hidden}
.el-stamp{color:var(--stamp);opacity:.86}.el-stamp svg{display:block;width:100%;height:100%;filter:url(#f-ink)}
.el-sticker{color:var(--green-ink)}.el-sticker.k-sun{color:var(--brass)}.el-sticker svg{display:block;width:100%;height:100%}
.el-sticker.k-tape{background:repeating-linear-gradient(115deg,var(--washi) 0 7px,transparent 7px 12px),var(--tape);clip-path:polygon(0 0,3% 25%,0 50%,3% 75%,0 100%,100% 100%,97% 75%,100% 50%,97% 25%,100% 0)}
.el-stats{border-block:1px dashed var(--brass);padding:10px 0}
.el-stats dl{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));height:100%;align-items:center}
.el-stats dl div+div{border-inline-start:1px solid var(--rule)}.el-stats dl div{padding-inline-start:14px}.el-stats dl div:first-child{padding-inline-start:2px}
.el-stats dd{font:500 28px/1 var(--f-display);letter-spacing:-.02em;font-variant-numeric:tabular-nums}
.el-stats dt{font:500 12px var(--f-num);letter-spacing:.06em;color:var(--ink-3);margin-top:5px}
.el-note{background:repeating-linear-gradient(transparent 0 23px,var(--rule) 23px 24px)}
.el-note p{font:400 16.5px/24px var(--f-hand);color:var(--ink);padding-top:3px;text-wrap:pretty}
.el-stops h4,.el-checklist h4{font:600 12.5px var(--f-num);letter-spacing:.06em;color:var(--ink-3);margin-bottom:8px}
.el-stops li{position:relative;padding:0 0 10px 18px;font:400 13.5px/1.25 var(--f-display)}
.el-stops li::before{content:"";position:absolute;left:0;top:4px;width:8px;height:8px;border-radius:50%;background:var(--paper);box-shadow:0 0 0 2px var(--green)}
.el-stops li::after{content:"";position:absolute;left:3.5px;top:15px;bottom:-2px;border-left:1.5px dotted var(--green)}
.el-stops li:last-child::after{display:none}
.el-stops time{display:block;font:500 11.5px var(--f-num);letter-spacing:.04em;color:var(--ink-3);font-variant-numeric:tabular-nums}
.el-stops .planned li{color:var(--ink-3)}.el-stops .planned li::before{box-shadow:0 0 0 1.5px var(--pencil)}.el-stops .planned li::after{border-color:var(--pencil)}
.el-weather,.el-pin{display:flex;align-items:center;gap:10px}
.el-weather .ic{color:var(--brass)}.el-weather b{display:block;font:500 24px/1 var(--f-display)}
.el-weather span,.el-pin span{display:block;font:500 12px var(--f-num);letter-spacing:.03em;color:var(--ink-3);white-space:nowrap}
.el-weather.is-compact{gap:6px}.el-weather.is-compact b{font-size:21px}.el-weather.is-compact span{font-size:11px}
.el-weather:has(.ic[width="20"]) b{font:600 14px var(--f-num);letter-spacing:.04em;color:var(--ink-3)}.el-weather:has(.ic[width="20"]) .ic{color:var(--pencil)}
.el-pin{padding:0 12px;border-radius:24px;box-shadow:inset 0 0 0 1px var(--rule-strong)}
.el-pin .ic{color:var(--green)}.el-pin b{display:block;font:500 14px/1.2 var(--f-display);white-space:nowrap}
.el-quote{text-align:center}
.el-quote blockquote{font:italic 400 24px/1.2 var(--f-display);letter-spacing:-.01em;text-wrap:balance}
.el-quote blockquote::before{content:"\\201C"}.el-quote blockquote::after{content:"\\201D"}
.el-quote cite{display:block;margin-top:8px;font:400 15px var(--f-hand);color:var(--ink-3)}
.el-ticket{display:flex;background:var(--kraft);color:var(--ink);box-shadow:var(--shadow-photo);border-radius:5px;-webkit-mask:radial-gradient(circle 7px at 76% 0,#0000 98%,#000) top/100% 51% no-repeat,radial-gradient(circle 7px at 76% 100%,#0000 98%,#000) bottom/100% 51% no-repeat;mask:radial-gradient(circle 7px at 76% 0,#0000 98%,#000) top/100% 51% no-repeat,radial-gradient(circle 7px at 76% 100%,#0000 98%,#000) bottom/100% 51% no-repeat}
.tk-main{flex:none;width:76%;padding:12px 16px;border-inline-end:1.5px dashed var(--brass)}
.tk-op{font:600 12px var(--f-num);letter-spacing:.08em;color:var(--brass-ink)}
.tk-route{display:flex;align-items:center;gap:12px;margin:6px 0 8px}
.tk-route b{display:block;font:500 24px/1 var(--f-display);letter-spacing:-.015em}.tk-route i{font:500 11.5px var(--f-num);font-style:normal;color:var(--ink-3);letter-spacing:.03em}
.tk-times{display:flex;gap:16px;font:500 12px var(--f-num);color:var(--ink-3);letter-spacing:.03em}.tk-times b{color:var(--ink);font-size:14px;font-variant-numeric:tabular-nums}
.tk-stub{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;font:500 11px var(--f-num);letter-spacing:.06em;color:var(--ink-3)}
.tk-stub b{font:500 24px/1.1 var(--f-display);color:var(--ink);margin-bottom:4px}
.el-checklist{background:var(--paper-warm);padding:12px 14px;box-shadow:var(--shadow-photo);transform:rotate(-1.5deg)}
.el-checklist li{display:flex;gap:8px;align-items:flex-start;font:400 15.5px/22px var(--f-hand);margin-bottom:5px}
.el-checklist li i{flex:none;width:14px;height:14px;margin-top:3px;border-radius:2px;box-shadow:inset 0 0 0 1.5px var(--ink-3);display:grid;place-items:center;color:var(--green-ink)}
.el-checklist li.done span{color:var(--ink-3);text-decoration:line-through}
.el-divider{display:flex;align-items:center;gap:10px;color:var(--brass)}.el-divider i{flex:1;height:1px;background:var(--brass);opacity:.6}
.el-slot{border:1.5px dashed var(--pencil);border-radius:6px;display:grid;place-items:center;color:var(--ink-3)}
.slot-in{display:flex;flex-direction:column;align-items:center;gap:6px;font:500 13px var(--f-ui);text-align:center;padding:0 12px}.slot-in b{font-weight:600}
.el-slot.is-target{border:2px solid var(--brass);background:var(--brass-soft);color:var(--brass-ink)}
.el-slot.is-ghost{border-style:dotted;background:repeating-linear-gradient(135deg,transparent 0 9px,var(--rule) 9px 10px)}

/* ---- component boards ---- */
.ab-comp{display:flex;flex-wrap:wrap;gap:40px;align-items:center;justify-content:center;padding:44px 32px;background:var(--desk-calm)}
.ab-comp.weave{background:var(--weave),var(--desk)}
.stagebox{position:relative;flex:none}
.menu{position:absolute;z-index:8;min-width:208px;padding:6px;border-radius:12px;background:var(--pop);box-shadow:var(--shadow-pop);color:var(--ink)}
.menu h5{margin:0;padding:6px 10px 4px;font:600 12px var(--f-ui);color:var(--ink-3)}
.mi{display:flex;align-items:center;gap:10px;height:38px;padding:0 10px;border-radius:7px;font-weight:500;font-size:13px;white-space:nowrap}
.mi .ic{color:var(--ink-3)}.mi.on{background:var(--brass-soft)}.mi.del{color:var(--danger-ink)}.mi.del .ic{color:var(--danger-ink)}
.mi small{margin-inline-start:auto;padding-inline-start:14px;color:var(--ink-3);font-size:11.5px}
.menu hr{border:0;height:1px;background:var(--rule);margin:5px 4px}
.dialog{flex:none;width:392px;padding:22px;border-radius:16px;background:var(--pop);box-shadow:var(--shadow-pop);color:var(--ink)}
.dialog .dl-ic{width:40px;height:40px;border-radius:10px;display:grid;place-items:center;background:var(--danger-soft);color:var(--danger-ink)}
.dialog h4{font:500 23px/1.15 var(--f-display);letter-spacing:-.015em;margin:14px 0 8px}
.dialog p{font-size:14px;line-height:1.5;color:var(--ink-2)}
.dialog .loss{margin:14px 0 0;padding:12px 14px;border-radius:10px;background:var(--paper-warm);font-size:13px;display:grid;gap:7px}
.dialog .loss li{display:flex;gap:9px;align-items:center}.dialog .loss .ic{color:var(--ink-3)}
.dialog .loss .keep{color:var(--green-ink)}.dialog .loss .keep .ic{color:var(--green-ink)}
.dialog .row{display:flex;justify-content:flex-end;gap:8px;margin-top:20px}
.dialog .btn{height:40px;padding:0 18px}
.fill{flex:none;width:880px;max-width:100%;padding:26px 28px 22px;border-radius:6px;background:var(--grain),var(--paper);box-shadow:var(--shadow-pop);color:var(--ink);position:relative}
.fill::before{content:"";position:absolute;inset:0 0 auto 0;height:8px;border-radius:6px 6px 0 0;background:var(--weave),var(--linen)}
.fill .ey{font:600 13px var(--f-num);letter-spacing:.05em;color:var(--brass-ink)}
.fill h4{font:500 26px/1.15 var(--f-display);letter-spacing:-.02em;margin:2px 0 18px}
.modes{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}
.mode{position:relative;display:block;text-align:start;padding:14px 14px 16px;border-radius:12px;box-shadow:inset 0 0 0 1px var(--rule-strong);background:var(--pop)}
.mode.on{box-shadow:inset 0 0 0 2px var(--green);background:var(--green-soft)}
.mode .rad{position:absolute;top:14px;inset-inline-end:14px;width:18px;height:18px;border-radius:50%;box-shadow:inset 0 0 0 1.5px var(--ink-3)}
.mode.on .rad{box-shadow:inset 0 0 0 5.5px var(--green)}
.mode .dia{display:flex;gap:8px;align-items:flex-end;height:74px;margin-bottom:12px}
.mode .lay-pg{width:50px;height:68px}
.mode .who{font-size:11.5px;color:var(--ink-3);line-height:1.3}
.mode b{display:flex;align-items:center;gap:7px;font:600 17px var(--f-display)}
.mode b .ic{color:var(--green-ink)}
.mode .ln{display:block;font-weight:600;font-size:13px;margin:4px 0 4px}
.mode .bd{display:block;font-size:13px;line-height:1.45;color:var(--ink-2)}
.rules{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin-top:16px;padding-top:14px;border-top:1px dashed var(--brass);font-size:12.5px;color:var(--ink-2)}
.rules li{display:flex;gap:8px;align-items:flex-start}.rules .ic{color:var(--brass-ink);margin-top:1px}
.fill .foot{display:flex;align-items:center;gap:12px;margin-top:18px;font-size:13px;color:var(--ink-3)}.fill .foot .btn{margin-inline-start:auto}
.banner{display:inline-flex;align-items:center;gap:9px;height:38px;padding:0 15px;border-radius:999px;background:var(--pop);box-shadow:0 0 0 1px var(--desk-line),0 2px 6px -2px rgb(40 30 10/.2);font-size:13px;font-weight:500;color:var(--ink);white-space:nowrap}
.banner .ic{color:var(--brass-ink)}.banner b{font-weight:600}
.up-col{display:flex;flex-direction:column;align-items:center;gap:22px;width:100%}
.up-row{display:flex;flex-wrap:wrap;justify-content:center;gap:10px}
.groups{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px;margin-top:20px}
.grp{padding:14px 16px 16px;border-radius:12px;background:var(--tray);box-shadow:0 0 0 1px var(--desk-line);color:var(--ink)}
.grp h5{margin:0;display:flex;align-items:center;gap:8px;font:600 14px var(--f-ui)}.grp h5 .ic{color:var(--brass-ink)}
.grp p{font-size:12.5px;color:var(--ink-3);margin:2px 0 12px}
.grp .tl{display:flex;flex-wrap:wrap;gap:8px}.grp .tile{width:74px;height:66px}
@media (max-width:760px){.groups{grid-template-columns:minmax(0,1fr)}}

/* ---- cover ---- */
.ab-cover{width:640px;height:560px;background:var(--weave),var(--desk)}
.ab-cover>.seg{position:absolute;left:50%;top:14px;transform:translateX(-50%)}
.cover{position:absolute;width:calc(492px*var(--s) + 22px);height:calc(664px*var(--s) + 18px)}
.cover .tabs{top:30px}
.cv-board{position:absolute;inset:0;border-radius:3px 7px 7px 3px;background:var(--weave),linear-gradient(155deg,rgb(255 255 255/.10),transparent 42%,rgb(0 0 0/.24)),var(--linen);
  box-shadow:0 0 0 1px var(--linen-edge),2px 2px 0 var(--paper-edge),3px 3px 0 var(--deck),5px 5px 0 var(--paper-edge),6px 6px 0 var(--deck),8px 8px 0 var(--linen-edge),0 10px 20px -4px rgb(16 26 32/.3),0 30px 56px -18px rgb(16 26 32/.42),inset 0 1px 0 rgb(255 255 255/.16)}
.cv-board::before{content:"";position:absolute;left:20px;top:0;bottom:0;width:5px;background:linear-gradient(90deg,rgb(0 0 0/.3),rgb(255 255 255/.1))}
.cv-board::after{content:"";position:absolute;inset:18px 18px 18px 40px;border:1px solid rgb(0 0 0/.24);border-radius:2px;box-shadow:0 1px 0 rgb(255 255 255/.1),inset 0 1px 0 rgb(255 255 255/.07);pointer-events:none}
.cv-in{position:absolute;inset:18px 18px 18px 40px;display:flex;flex-direction:column;align-items:center;text-align:center;padding:10% 7% 0}
.cv-emblem{flex:none;width:23%;aspect-ratio:1;color:var(--foil-flat);filter:drop-shadow(0 1px 0 rgb(0 0 0/.4))}
.cv-title{font:500 29px/1.06 var(--f-display);letter-spacing:-.012em;text-wrap:balance;background:linear-gradient(176deg,#F6E6B4,#D2AC57 55%,#B08A36) 0 0/100% 1.06em;-webkit-background-clip:text;background-clip:text;color:transparent;filter:drop-shadow(0 1px 0 rgb(0 0 0/.42))}
.cv-in .tw{margin-top:8%;color:var(--foil-flat)}
.cv-owner{margin-top:9px;font:600 11.5px var(--f-num);letter-spacing:.08em;color:var(--foil-flat)}
.cv-window{position:relative;flex:none;margin-top:auto;margin-bottom:11%;width:60%;aspect-ratio:4/3;box-shadow:0 0 0 3px rgb(0 0 0/.14),0 1px 0 3px rgb(255 255 255/.1)}
.cv-window::after{content:"";position:absolute;inset:0;box-shadow:inset 0 3px 7px rgb(0 0 0/.6),inset 0 0 0 1px rgb(0 0 0/.3)}
.curl.is-cover{width:46px;height:46px}
.curl.is-cover::before{background:linear-gradient(135deg,rgb(20 16 8/.5) 50%,var(--paper) 62%)}
.curl.is-cover i::before{background:radial-gradient(circle,var(--ep-dot) 0 1.2px,transparent 1.6px) 0 0/9px 9px,linear-gradient(135deg,var(--ep-bg) 0,color-mix(in oklab,var(--ep-bg) 80%,#000) 36%,var(--ep-bg) 50%)}
.mat{position:absolute;display:flex;flex-direction:column;gap:9px}
.mat h5{margin:0;align-self:flex-start;padding:2px 9px 1px;border-radius:2px;background:var(--kraft);box-shadow:0 1px 2px rgb(40 30 10/.28);font:700 14px/1.3 var(--f-hand);color:var(--ink);transform:rotate(-1.5deg)}
.mat .rw{display:flex;gap:9px;align-items:flex-start}
.oc{display:flex;flex-direction:column;align-items:center;gap:5px;font-size:11px;font-weight:600;color:var(--desk-muted);white-space:nowrap}
.oc.on{color:var(--desk-ink)}
.sw{position:relative;filter:drop-shadow(0 2px 2px rgb(40 30 10/.32))}
.sw i{display:block;width:36px;height:50px;background:var(--weave),linear-gradient(155deg,rgb(255 255 255/.1),transparent 50%,rgb(0 0 0/.18)),var(--c);clip-path:polygon(0 4%,10% 0,20% 4%,30% 0,40% 4%,50% 0,60% 4%,70% 0,80% 4%,90% 0,100% 4%,100% 96%,90% 100%,80% 96%,70% 100%,60% 96%,50% 100%,40% 96%,30% 100%,20% 96%,10% 100%,0 96%)}
.sw.on{transform:translateY(-5px) rotate(-3deg)}
.sw.on::after{content:"";position:absolute;left:50%;top:5px;width:11px;height:11px;margin-left:-5.5px;border-radius:50%;background:var(--pin);box-shadow:1px 2px 2px rgb(30 20 0/.5)}
.fo{width:32px;height:32px;border-radius:50%;box-shadow:inset 0 1px 0 rgb(255 255 255/.5),0 0 0 1px rgb(0 0 0/.25),0 2px 3px rgb(30 20 0/.3)}
.oc.on .fo,.oc.on .die{outline:1.5px dashed var(--thread);outline-offset:3px}
.die{width:38px;height:38px;border-radius:50%;display:grid;place-items:center;background:var(--pin);color:#35260A;box-shadow:inset 0 1px 0 rgb(255 255 255/.45),0 0 0 1px #7A5514,0 2px 3px rgb(30 20 0/.35)}
.die svg{width:24px;height:24px}
.die.none{background:none;box-shadow:inset 0 0 0 1.5px var(--pencil);color:var(--desk-muted)}
.fopt{position:relative;width:38px;height:50px;border-radius:1px 3px 3px 1px;background:var(--weave),var(--linen);box-shadow:0 0 0 1px var(--linen-edge),0 2px 3px rgb(30 20 0/.3)}
.fopt i{position:absolute;left:24%;right:18%}
.fopt .t{top:22%;height:3px;background:var(--foil-flat)}
.fopt .w{bottom:16%;height:28%;background:#8FBBD3;box-shadow:inset 0 1px 2px rgb(0 0 0/.5)}
.fopt .l{bottom:18%;height:22%;background:var(--paper);box-shadow:0 0 0 1px var(--foil-flat)}
.oc.on .fopt{outline:1.5px dashed var(--thread);outline-offset:3px}

/* ---- inside cover and contents page ---- */
.desk.is-short{height:592px}.ab-desk.is-short{height:640px}
.page.endp{background:radial-gradient(circle,var(--ep-dot) 0 1.6px,transparent 2.1px) 0 0/16px 16px,radial-gradient(circle,var(--ep-dot) 0 1.6px,transparent 2.1px) 8px 8px/16px 16px,var(--ep-bg)}
.plate-own{position:absolute;left:126px;top:232px;width:240px;padding:20px 16px 18px;text-align:center;background:var(--grain),var(--paper);box-shadow:0 0 0 1px var(--brass),0 0 0 4px var(--paper),0 0 0 5px var(--brass),var(--shadow-photo);transform:rotate(-1deg)}
.plate-own svg{width:38px;height:38px;color:var(--green-ink);margin:0 auto 8px;display:block}
.plate-own span{display:block;font:600 12px var(--f-num);letter-spacing:.08em;color:var(--ink-3)}
.plate-own b{display:block;margin-top:4px;font:400 24px/1.2 var(--f-hand);color:var(--ink)}
.toc{position:absolute;left:40px;right:40px;top:46px}
.toc h3{font:500 40px/1 var(--f-display);letter-spacing:-.025em}
.toc .epi{margin-top:12px;font:400 17px/24px var(--f-hand);color:var(--ink-2)}
.toc ol{margin-top:22px}
.toc li{display:flex;align-items:baseline;gap:9px;height:38px;padding:0 8px;margin:0 -8px;border-radius:6px;font:500 17px/38px var(--f-display);white-space:nowrap}
.toc li b{font-weight:500}
.toc li small{font:500 12px var(--f-num);letter-spacing:.04em;color:var(--ink-3)}
.toc li .ld{flex:1;min-width:16px;align-self:center;margin-top:9px;border-bottom:1.5px dotted var(--rule-strong)}
.toc li .p{min-width:20px;text-align:end;font:600 14px var(--f-num);color:var(--ink-2);font-variant-numeric:tabular-nums}
.toc li.up b,.toc li.up .p{color:var(--pencil);font-style:italic;font-weight:400}
.toc li.now small.td{padding:2px 7px;border-radius:3px;background:var(--brass-soft);color:var(--brass-ink);font-weight:600}
.toc li.hid b{color:var(--pencil);text-decoration:line-through}.toc li.hid .ld{border-color:transparent}.toc li.hid .p{color:var(--pencil)}
.toc li.hov{background:var(--brass-soft)}
.toc .rc{display:inline-flex;gap:4px;align-self:center}
.toc .rc span{width:28px;height:28px;display:grid;place-items:center;border-radius:6px;background:var(--pop);box-shadow:0 0 0 1px var(--rule-strong),0 1px 2px rgb(40 30 10/.15);color:var(--ink-2)}
.toc li.pen b{box-shadow:0 1.5px 0 var(--thread)}
/* ---- cover as a stiff board, half open ---- */
.ab-open{width:640px;height:580px;background:var(--weave),var(--desk)}
.ab-open>.seg{position:absolute;left:50%;top:14px;transform:translateX(-50%)}
.opening{position:absolute;width:calc(492px*var(--s) + 22px);height:calc(664px*var(--s) + 18px);perspective:2200px;perspective-origin:0 50%}
.op-back{position:absolute;inset:0;border-radius:3px 7px 7px 3px;background:var(--weave),linear-gradient(155deg,rgb(255 255 255/.10),transparent 42%,rgb(0 0 0/.24)),var(--linen);box-shadow:0 0 0 1px var(--linen-edge),0 10px 20px -4px rgb(16 26 32/.3),0 30px 56px -18px rgb(16 26 32/.42)}
.op-under{position:absolute;left:12px;top:9px}
.op-sh{position:absolute;left:12px;top:9px;width:calc(492px*var(--s));height:calc(664px*var(--s));overflow:hidden;pointer-events:none}
.op-sh i{position:absolute;left:-6%;top:-3%;width:62%;height:106%;background:linear-gradient(90deg,rgb(20 16 8/.5),rgb(20 16 8/.24) 55%,transparent);filter:blur(9px);transform:skewY(-3deg)}
.op-hinge{position:absolute;inset:0;transform-origin:0 50%;transform:rotateY(-64deg);transform-style:preserve-3d}
.op-hinge .cv-board{backface-visibility:hidden;box-shadow:0 0 0 1px var(--linen-edge)}
.op-dim{position:absolute;inset:0;border-radius:3px 7px 7px 3px;background:#000;opacity:.26;pointer-events:none}
.op-edge{position:absolute;left:100%;top:2px;width:9px;height:calc(100% - 4px);transform-origin:0 50%;transform:rotateY(90deg);background:linear-gradient(90deg,var(--linen-edge),color-mix(in oklab,var(--linen-edge) 70%,#000))}
.op-desk-sh{position:absolute;left:0;bottom:-14px;width:78%;height:22px;background:rgb(20 16 8/.38);filter:blur(12px);transform:skewX(-18deg)}
/* ---- bookplate states ---- */
.ab-plate{width:640px;height:470px;background:var(--weave),var(--desk)}
.ab-plate .pg{position:absolute;left:36px;top:16px}
.plate-own .tw{display:block;position:relative}
.plate-own.is-own span.nm{color:var(--ink)}
.pl-tag{position:absolute;display:inline-flex;align-items:center;gap:7px;padding:4px 10px 2px;border-radius:2px;background:var(--kraft);color:var(--ink);box-shadow:0 1px 2px rgb(40 30 10/.3);font:700 14px/1.3 var(--f-hand);white-space:nowrap;transform:rotate(-1.5deg)}
.pl-tag .ic{color:var(--brass-ink)}
.pl-cord{position:absolute;width:1.5px;background:var(--thread);box-shadow:0 1px .5px rgb(30 20 0/.4)}
.pl-reset{position:absolute;display:inline-flex;align-items:center;gap:7px;height:36px;padding:0 14px;border-radius:999px;font:600 13px var(--f-ui);background:var(--pop);color:var(--ink);box-shadow:var(--shadow-pop)}
.pl-reset .ic{color:var(--brass-ink)}
.pl-foil{position:absolute;left:372px;top:24px;width:230px;padding:14px 16px;border-radius:3px 7px 7px 3px;background:var(--weave),linear-gradient(155deg,rgb(255 255 255/.10),transparent 42%,rgb(0 0 0/.24)),var(--linen);box-shadow:0 0 0 1px var(--linen-edge),0 8px 18px -6px rgb(16 26 32/.4);text-align:center}
.pl-foil small{display:block;font:600 10.5px var(--f-ui);letter-spacing:.06em;text-transform:uppercase;color:var(--foil-flat);opacity:.75;margin-bottom:4px}
.pl-foil b{display:block;font:600 14px/1.25 var(--f-num);letter-spacing:.08em;color:var(--foil-flat)}
/* ---- contents: chapters, with the open one folded out ---- */
.toc li .fd{flex:none;width:18px;align-self:center;display:grid;place-items:center;margin-left:-6px;color:var(--ink-3)}
.toc li.day{height:30px;padding-inline-start:34px;font:400 15.5px/30px var(--f-hand)}
.toc li.day b{font-weight:400}
.toc li.day small{font-size:11.5px}
.toc li.day .ld{margin-top:7px}
.toc li.day .p{font-size:13px}
.toc li.day.up b{font-style:normal;color:var(--pencil)}
.toc li.day.now b{box-shadow:0 1.5px 0 var(--thread)}
.toc li.open>b{font-weight:600}

.changed{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:10px 28px;margin-top:28px;padding:18px 20px;border-radius:10px;background:var(--brass-soft);font-size:14px}
.changed h2{grid-column:1/-1;font:500 21px/1.2 var(--f-display);letter-spacing:-.01em}
.changed a{color:inherit;font-weight:600}
.changed p{color:var(--desk-muted)}

/* ---- phone ---- */
.phone{border-radius:38px;background:var(--desk);box-shadow:0 0 0 1px var(--desk-line),0 0 0 9px #11181D,0 0 0 10px var(--desk-line),0 30px 50px -24px rgb(20 16 8/.5);margin:10px;color:var(--desk-ink);font:13px/1.4 var(--f-ui)}
.phone.is-calm{background:var(--desk-calm)}
.phone.weave{background:var(--weave),var(--desk)}
.p-status{height:40px;display:flex;align-items:flex-end;justify-content:space-between;padding:0 30px 6px;font-weight:600;font-size:14px}
.p-status i{width:24px;height:11px;border-radius:3px;box-shadow:inset 0 0 0 1.5px currentColor;opacity:.7}
.p-head{height:52px;display:flex;align-items:center;gap:8px;padding:0 12px 0 6px}
.p-head .tt2{flex:1;min-width:0}.p-head .tt2 b{display:block;font:600 16px/1.15 var(--f-display);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.p-head .tt2 small{display:block;font-size:12px;color:var(--desk-muted);white-space:nowrap}
.p-head .ib{width:40px;height:40px;display:grid;place-items:center;border-radius:50%}
.p-bar{position:absolute;left:0;right:0;bottom:0;height:98px;padding:8px 14px 34px;display:flex;align-items:center;gap:6px;background:var(--tray);box-shadow:0 -1px 0 var(--desk-line)}
.p-bar .tb{display:flex;flex-direction:column;align-items:center;gap:3px;width:68px;font-size:11px;font-weight:600;color:var(--ink-2)}
.fab{margin-inline-start:auto;display:inline-flex;align-items:center;gap:8px;height:46px;padding:0 18px 0 14px;border-radius:999px;background:var(--pop);color:var(--ink);font-weight:600;font-size:14px;box-shadow:0 0 0 1.5px var(--brass),0 4px 10px -3px rgb(40 30 10/.35)}
.fab .ic{color:var(--brass-ink)}
.home{position:absolute;left:50%;bottom:8px;width:134px;height:5px;margin-left:-67px;border-radius:3px;background:var(--desk-ink);opacity:.35;z-index:9}
.scrub{position:absolute;left:0;right:0;display:flex;justify-content:center;gap:7px}
.scrub span{position:relative;width:27px;height:36px;border-radius:2px;background:var(--paper);box-shadow:0 0 0 1px var(--desk-line),0 1px 2px rgb(40 30 10/.15);display:grid;place-items:center;font:600 11px var(--f-num);color:var(--ink-3)}
.scrub .now{box-shadow:0 0 0 2px var(--brass),0 2px 5px rgb(40 30 10/.3);color:var(--ink);transform:translateY(-3px)}
.scrub .up{background:none;box-shadow:inset 0 0 0 1px var(--pencil);border-radius:2px}
.scrub .now::after{content:"";position:absolute;left:50%;top:-7px;width:6px;height:12px;margin-left:-3px;background:var(--ribbon)}
.peek{position:absolute;width:358px;background:var(--paper);box-shadow:var(--shadow-flat);opacity:.9}
.dots{display:flex;align-items:center;gap:6px;font:600 12px var(--f-num);color:var(--desk-muted);font-variant-numeric:tabular-nums}
.dots span{min-width:24px;height:24px;display:grid;place-items:center;border-radius:12px}
.dots .now{background:var(--pop);color:var(--desk-ink);box-shadow:0 0 0 1px var(--desk-line)}
.sheet-b{position:absolute;left:0;right:0;bottom:0;padding-bottom:34px;border-radius:18px 18px 0 0;background:var(--tray);box-shadow:0 0 0 1px var(--desk-line),0 -12px 28px -12px rgb(40 30 10/.4);color:var(--ink)}
.grab{display:block;width:38px;height:5px;border-radius:3px;background:var(--pencil);margin:8px auto 4px}
.sheet-b .tray-tabs{padding:0 10px;gap:0;height:42px}.sheet-b .tt{padding:0 10px;height:32px}
.sheet-b .tray-row{padding:10px 12px 6px;gap:8px}
.sheet-b .cap2{padding:0 14px 6px;font-size:12px;color:var(--ink-3)}
.ctx{display:flex;align-items:center;gap:2px;padding:4px 8px 8px 14px;border-bottom:1px solid var(--rule)}
.ctx b{flex:1;font:600 15px var(--f-display)}
.ctx .a{width:44px;height:44px;display:grid;place-items:center;border-radius:10px;color:var(--ink-2)}.ctx .a.del{color:var(--danger-ink)}
.opt{display:flex;align-items:center;gap:8px;padding:10px 14px 4px;font-size:12.5px;color:var(--ink-3)}
.opt .ch{display:inline-flex;align-items:center;height:34px;padding:0 13px;border-radius:999px;font-weight:600;font-size:13px;color:var(--ink-2);box-shadow:inset 0 0 0 1px var(--rule-strong)}
.opt .ch.on{background:var(--brass-soft);color:var(--ink);box-shadow:inset 0 0 0 1.5px var(--brass)}
.opt .lb{width:52px;flex:none}
`;

/* ---------- pieces ---------- */
const appbar = () => `<div class="appbar"><span class="wm">Wegmarkerl</span><nav><span>Trips</span><span>Atlas</span><span class="on">Journal</span><span>Packing</span></nav><span class="av">AL</span></div>`;
const curl = `<span class="curl"><i></i></span>`;

const TABS = ['Contents', 'Lisbon &amp; Porto', 'Dolomites', 'Kyoto'];
const tabsHtml = (on, more = true) => `<div class="tabs">${TABS.map((t, i) => `<span class="tab${i === on ? ' on' : ''}">${t}</span>`).join('')}${more ? '<span class="tab more">5 more</span>' : ''}</div>`;
const book = ({ x, y, L, R, ribbon = '', tabs = true, tabOn = 1, single = false, fl = '', fr = '', extra = '', board = false }) => `
<div class="book" style="left:${x}px;top:${y}px${single ? ';padding:9px 15px 9px 7px' : ''}">
  ${single ? '' : `<div class="leaf leaf-l${board ? ' is-board' : ''}">${L}${fl}</div>`}
  <div class="leaf leaf-r">${R}${curl}${fr}</div>
  ${ribbon ? `<i class="ribbon ${ribbon === 'in' ? 'is-in' : 'is-tail'}" style="${single ? 'left:11px' : ribbon === 'in' ? 'left:calc(50% + 4px)' : 'left:calc(50% + 52px)'}"></i>` : ''}
  ${tabs ? tabsHtml(tabOn) : ''}
  ${extra}
</div>`;
const pins = `<i class="hd nw"></i><i class="hd ne"></i><i class="hd sw"></i><i class="hd se"></i>`;
const selText = `<span class="sel" style="inset:-7px -12px">${pins}</span>`;
const bookbar = (mode, crumb, sub = '') => `<div class="bookbar">
    <div class="crumb"><span>Journal</span><span>/</span><b>${crumb}</b>${sub ? `<span>${sub}</span>` : ''}</div>
    <div class="seg" role="group" aria-label="Mode"><span${mode === 'read' ? ' class="on"' : ''}>${ic('book', 15)}Read</span><span${mode === 'edit' ? ' class="on"' : ''}>${ic('pencil', 15)}Design</span></div>
    <div class="acts">${mode === 'read'
      ? `<button type="button" class="btn btn-quiet">${ic('share', 16)}Share</button><button type="button" class="btn btn-quiet btn-icon" aria-label="Book settings">${ic('sliders', 17)}</button>`
      : `<button type="button" class="btn btn-quiet btn-icon" aria-label="Undo">${ic('undo', 17)}</button><button type="button" class="btn btn-quiet btn-icon" aria-label="Redo" style="opacity:.45">${ic('redo', 17)}</button><button type="button" class="btn btn-primary">${ic('check', 16)}Done</button>`}</div>
  </div>`;

const sel = (s, [, x, y, w, h], label, withBar = true) => `
<div class="sel" style="left:${(x * s).toFixed(1)}px;top:${(y * s).toFixed(1)}px;width:${(w * s).toFixed(1)}px;height:${(h * s).toFixed(1)}px">
  <i class="hd nw"></i><i class="hd ne"></i><i class="hd sw"></i><i class="hd se"></i><span class="rot">${ic('rotate', 12)}</span>
  ${withBar ? `<div class="abar"><b>${label}</b><span class="a" title="Replace photo">${ic('swap', 17)}</span><span class="a" title="Style">${ic('sliders', 17)}</span><span class="a" title="Bring forward">${ic('layers', 17)}</span><span class="a" title="Duplicate">${ic('copy', 17)}</span><span class="a del" title="Delete">${ic('trash', 17)}</span></div>` : ''}
</div>`;
const guides = (s, [, x, y, w, h] = P.day2[1], [, x2, , w2] = P.day2[2]) => `<i class="gd gd-v" style="left:${((x + w / 2) * s).toFixed(1)}px"><em>Page centre</em></i><i class="gd gd-h" style="top:${((y + h / 2) * s).toFixed(1)}px;left:${(x * s).toFixed(1)}px;width:${((x2 + w2 - x) * s).toFixed(1)}px"><em>In line with Weather</em></i>`;

const ptab = (day, pg, state, you, menuOn = false, short = false) =>
  `<div class="ptab"><b>${day}</b><span>${short ? 'p.' : 'page'} ${pg}</span><span class="by${you ? ' you' : ''}">${ic(you ? 'pencil' : 'wand', 12)}${state}</span><button type="button" class="mini${menuOn ? ' on' : ''}" aria-label="Page options">${ic('more', 16)}</button></div>`;

const trayTabs = (on) => GROUPS.map((g) => `<span class="tt${g.id === on ? ' on' : ''}">${ic(g.icon, 16)}${g.label}</span>`).join('');

/* ---------- a. read ---------- */
const readBoard = () => {
  const s = 0.8;
  return `${appbar()}
<div class="desk">
  <div class="bookbar">
    <div class="crumb"><span>Journal</span><span>/</span><b>Lisbon &amp; Porto</b><span>Chapter 4 of 9</span></div>
    <div class="seg" role="group" aria-label="Mode"><span class="on">${ic('book', 15)}Read</span><span>${ic('pencil', 15)}Design</span></div>
    <div class="acts"><button type="button" class="btn btn-quiet">${ic('share', 16)}Share</button><button type="button" class="btn btn-quiet btn-icon" aria-label="Chapter settings">${ic('sliders', 17)}</button></div>
  </div>
  <div class="pad" style="left:18px;top:414px">
    <span class="d">Today, Tue 5 May</span><b>Day 3, Sintra</b>
    <button type="button" class="pb">${ic('pencil', 16)}Write a note</button>
    <button type="button" class="pb">${ic('camera', 16)}Add photos</button>
  </div>
  ${book({ x: 190, y: 68, ribbon: 'tail', L: page(P.opener, { s, folio: '12', side: 'l' }), R: page(P.day1, { s, folio: '13', side: 'r' }) })}
  <div class="pager" style="top:646px">
    <button type="button" class="rnd" aria-label="Previous pages">${ic('left', 18)}</button>
    <b>Pages 12 and 13 of 86</b>
    <button type="button" class="rnd" aria-label="Next pages">${ic('right', 18)}</button>
    <span class="sep"></span>
    <span class="lnk">${ic('bookmark', 15)}Go to today</span>
  </div>
</div>`;
};

/* ---------- b. design: the same physical book ---------- */
const ES = 0.64;
const editDesk = ({ crumb, bookArgs, trayOn, trayRow }) => {
  const s = ES, bw = 2 * 492 * s + 32, bh = 664 * s + 24;
  const x0 = Math.round((1200 - bw) / 2), y0 = 84;
  return `${appbar()}
<div class="desk">
  ${bookbar('edit', crumb)}
  <button type="button" class="rnd" style="position:absolute;left:${x0 - 76}px;top:${y0 + bh / 2 - 18}px" aria-label="Previous pages">${ic('left', 18)}</button>
  <button type="button" class="rnd" style="position:absolute;left:${x0 + bw + 62}px;top:${y0 + bh / 2 - 18}px" aria-label="Next pages">${ic('right', 18)}</button>
  ${book({ x: x0, y: y0, ribbon: 'tail', ...bookArgs })}
  <div class="tray">
    <div class="tray-tabs">${trayTabs(trayOn)}</div>
    <div class="tray-row">${trayRow}</div>
  </div>
</div>`;
};
const plusMid = (on = false) => `<button type="button" class="addpg${on ? ' on' : ''}" style="left:calc(50% - 14px);top:calc(100% - 13px)" aria-label="Add a page between these two">${ic('plus', 16)}</button>`;
const plusEnd = `<button type="button" class="addpg" style="left:calc(100% + 30px);top:calc(100% - 40px)" aria-label="Add a page after this one">${ic('plus', 16)}</button>`;
const editBoard = () =>
  editDesk({
    crumb: 'Lisbon &amp; Porto',
    bookArgs: {
      L: page(P.day2, { s: ES, folio: '14', side: 'l', cls: 'ed', overlay: guides(ES) + sel(ES, P.day2[1], 'Photo') }),
      R: page(P.day3slots, { s: ES, folio: '15', side: 'r' }),
      fl: ptab('Day 2', 14, 'Arranged by you', true),
      fr: ptab('Day 3', 15, 'Empty, pick a layout', false),
      extra: plusMid() + `<span class="tip" style="right:calc(50% + 22px);top:calc(100% - 11px)">Add a page here</span>` + plusEnd,
    },
    trayOn: 'layouts',
    trayRow: layoutThumb(LAYOUT_DAY3, true) + LAYOUTS.map((l) => layoutThumb(l)).join(''),
  });

/* ---------- c. pages in the book ---------- */
const pagesBoard = () => {
  const s = 0.44;
  const bw = 2 * 492 * s + 32, bh = 664 * s + 24;
  return `
<div class="stagebox" style="width:${bw + 222}px;height:${bh + 250}px">
  ${book({
    x: 0, y: 24, tabs: false,
    L: page(P.day2.map((e) => (e[7] ? [...e.slice(0, 7), ''] : e)), { s, side: 'l' }),
    R: page(P.day3, { s, side: 'r' }),
    fl: ptab('Day 2', 14, 'By you', true, false, true),
    fr: ptab('Day 3', 15, 'Autopilot', false, true, true),
    extra: plusMid(true),
  })}
  <div class="menu" style="left:${bw / 2 - 118}px;top:${24 + bh + 26}px">
    <h5>Add a page between 14 and 15</h5>
    <div class="mi on">${ic('grid', 17)}Pick a layout</div>
    <div class="mi">${ic('note', 17)}Blank page</div>
    <hr>
    <h5>Restore a day page</h5>
    <div class="mi">${ic('undo', 17)}Day 4, Train to Porto<small>goes back after Day 3</small></div>
  </div>
  <div class="menu" style="left:${bw + 12}px;top:14px">
    <div class="mi">${ic('grid', 17)}Change layout</div>
    <div class="mi">${ic('wand', 17)}Arrange again<small>Autopilot</small></div>
    <div class="mi">${ic('copy', 17)}Duplicate page</div>
    <div class="mi">${ic('swap', 17)}Move earlier or later</div>
    <hr>
    <div class="mi del on">${ic('trash', 17)}Delete page…</div>
  </div>
</div>
<div class="dialog" role="alertdialog" aria-labelledby="a-del-t">
  <span class="dl-ic">${ic('warn', 22)}</span>
  <h4 id="a-del-t">Delete page 15, Day 3 in Sintra?</h4>
  <p>The page and how it is arranged are removed from the book. Share links will no longer show this day.</p>
  <ul class="loss">
    <li>${ic('note', 16)}1 quote and 1 sticker are deleted with the page</li>
    <li class="keep">${ic('check', 16)}3 photos and 3 stops stay in your trip</li>
    <li class="keep">${ic('undo', 16)}You can restore the day page later from the plus button</li>
  </ul>
  <div class="row"><button type="button" class="btn btn-quiet">Keep page</button><button type="button" class="btn btn-danger">${ic('trash', 16)}Delete page</button></div>
</div>`;
};

/* ---------- g. the cover ---------- */
const EMB = {
  compass: `<svg viewBox="0 0 60 60" aria-hidden="true"><use href="#st-compass"/></svg>`,
  mountains: `<svg viewBox="0 0 60 60" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="M5 47 22 19l8 13 7-11 18 26z"/><path d="M17 28l5 4 4-5M33 27l4 3 4-4" stroke-width="1.8"/></svg>`,
  wave: `<svg viewBox="0 0 60 60" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" aria-hidden="true"><path d="M6 20c6-8 10-8 16 0s10 8 16 0 10-8 16 0M6 32c6-8 10-8 16 0s10 8 16 0 10-8 16 0M6 44c6-8 10-8 16 0s10 8 16 0 10-8 16 0"/></svg>`,
  plane: `<svg viewBox="0 0 60 60" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="M6 29 54 8 40 52 28 35z"/><path d="M28 35 54 8"/></svg>`,
};
const LINENS = [['#1B5E4B', 'Forest'], ['#22395C', 'Navy'], ['#7A2E2E', 'Oxblood'], ['#B9A57E', 'Sand'], ['#2F3438', 'Charcoal']];
const FOILS = [['Brass', 'background:var(--foil)'], ['Silver', 'background:linear-gradient(168deg,#F4F6F7,#B9C0C5 42%,#7C858B 58%,#DCE1E4)'], ['Blind', 'background:var(--weave),var(--linen);box-shadow:inset 0 2px 3px rgb(0 0 0/.55),0 1px 0 rgb(255 255 255/.25)']];
const cvIn = (edit = false) => `<div class="cv-in">
      <span class="cv-emblem">${EMB.compass}</span>
      <span class="tw"><h3 class="cv-title">Places we went${edit ? '<i class="caret"></i>' : ''}</h3>${edit ? selText : ''}</span>
      <span class="cv-owner">Mara and Jonas, since 2021</span>
      <div class="cv-window">${photoSvg('tram')}</div>
    </div>`;
const coverBook = ({ x, y, s = 0.56, edit = false }) => `
<div class="cover" style="left:${x}px;top:${y}px;--s:${s}">
  ${tabsHtml(-1, false)}
  <i class="ribbon is-tail" style="left:58%;z-index:0"></i>
  <div class="cv-board">
    ${cvIn(edit)}
    ${edit ? '' : `<span class="curl is-cover"><i></i></span>`}
  </div>
</div>`;
const segMini = (mode) => `<div class="seg" role="group" aria-label="Mode"><span${mode === 'read' ? ' class="on"' : ''}>${ic('book', 15)}Read</span><span${mode === 'edit' ? ' class="on"' : ''}>${ic('pencil', 15)}Design</span></div>`;
const coverRead = () => `${segMini('read')}
${coverBook({ x: 171, y: 64 })}
<div class="pager" style="top:494px"><button type="button" class="rnd" style="opacity:.4" aria-label="Previous" disabled>${ic('left', 18)}</button><b>Front cover</b><button type="button" class="rnd" aria-label="Open the book">${ic('right', 18)}</button></div>`;
const coverEdit = () => `${segMini('edit')}
${coverBook({ x: 34, y: 64, edit: true })}
<div class="mat" style="left:384px;top:62px"><h5>Linen</h5><div class="rw">${LINENS.map(([c, n], i) => `<span class="sw${i === 0 ? ' on' : ''}" title="${n}" style="--c:${c}"><i></i></span>`).join('')}</div></div>
<div class="mat" style="left:384px;top:168px"><h5>Foil</h5><div class="rw" style="gap:18px">${FOILS.map(([n, st], i) => `<span class="oc${i === 0 ? ' on' : ''}"><i class="fo" style="${st}"></i>${n}</span>`).join('')}</div></div>
<div class="mat" style="left:384px;top:274px"><h5>Emblem</h5><div class="rw">${Object.entries(EMB).map(([k, v], i) => `<span class="oc${i === 0 ? ' on' : ''}" title="${k}"><span class="die">${v}</span></span>`).join('')}<span class="oc" title="No emblem"><span class="die none">${ic('x', 16)}</span></span></div></div>
<div class="mat" style="left:384px;top:364px"><h5>Front</h5><div class="rw" style="gap:22px"><span class="oc on"><span class="fopt"><i class="t"></i><i class="w"></i></span>Photo</span><span class="oc"><span class="fopt"><i class="t"></i><i class="l"></i></span>Label</span><span class="oc"><span class="fopt"><i class="t"></i></span>Plain</span></div></div>`;

/* the board is rigid: it turns on the spine as one piece, shows its thickness and casts its own shadow on the page below */
const coverOpening = () => `${segMini('read')}
<div class="opening" style="left:171px;top:96px;--s:0.56">
  <div class="op-back"></div>
  <div class="leaf leaf-r op-under">${tocPage(0.56, false)}</div>
  <div class="op-sh"><i></i></div>
  <div class="op-hinge">
    <div class="cv-board">${cvIn(false)}<span class="op-dim"></span></div>
    <i class="op-edge"></i>
  </div>
</div>`;

/* ---------- h. inside cover and contents ---------- */
const CHAPS = [
  ['Lake Garda', 'June 2024', 2], ['Vienna in winter', 'December 2024', 5], ['Hamburg for work', 'March 2025', 9, 'hid'],
  ['Lisbon &amp; Porto', 'May 2026', 12, 'now'], ['Dolomites', 'July 2026', 30, 'up'], ['Kyoto', 'October 2026', 42, 'up'],
];
/* the open chapter is the one you are in; only it folds out its days */
const DAYS = [['Alfama', 'Day 1', 13], ['Belém', 'Day 2', 14], ['Sintra', 'Day 3', 15, 'now'], ['Train to Porto', 'Day 4', 16, 'up'], ['Douro valley', 'Day 5', 17, 'up'], ['Ribeira', 'Day 6', 18, 'up'], ['Home again', 'Day 7', 19, 'up']];
const tocRow = ([t, d, pg, st = ''], edit) => {
  const open = st === 'now';
  return `<li class="${st}${open ? ' open' : ''}${edit && t === 'Dolomites' ? ' hov' : ''}"><span class="fd">${ic(open ? 'down' : 'right', 14)}</span><b>${t}</b><small>${st === 'hid' ? 'hidden' : d}</small>${st === 'now' ? '<small class="td">today</small>' : ''}<i class="ld"></i>${
    edit && t === 'Dolomites' ? `<span class="rc"><span title="Rename in the contents">${ic('pencil', 15)}</span><span title="Hide from the contents">${ic('eyeoff', 15)}</span></span>` : ''}${
    edit && st === 'hid' ? `<span class="rc"><span title="Show again">${ic('undo', 15)}</span></span>` : ''}<span class="p">${pg}</span></li>` +
    (open ? DAYS.map(([n, dn, pn, ds = '']) => `<li class="day ${ds}"><b>${n}</b><small>${dn}</small>${ds === 'now' ? '<small class="td">today</small>' : ''}<i class="ld"></i><span class="p">${pn}</span></li>`).join('') : '');
};
const tocPage = (s, edit) =>
  page([['photo', 338, 38, 114, 88, 5, { scene: 'coast', tape: 't' }], ['sticker', 44, 560, 66, 66, -8, { kind: 'compass' }]], {
    s, folio: '1', side: 'r',
    extra: `<div class="toc"><span class="tw"><h3>Contents${edit ? '<i class="caret"></i>' : ''}</h3>${edit ? selText : ''}</span><p class="epi">For all the days we want to keep.</p><ol>${CHAPS.filter((c) => edit || c[3] !== 'hid').map((c) => tocRow(c, edit)).join('')}</ol></div>`,
  });
const COVER_NAME = 'Mara and Jonas, since 2021';
const endPage = (s, own = false) => `<div class="pg" style="--s:${s}"><div class="page side-l endp"><div class="plate-own${own ? ' is-own' : ''}">${EMB.compass}<span>This book belongs to</span><b>${own ? 'Mara &amp; Jonas Weber<i class="caret"></i>' : COVER_NAME}</b>${own ? selText.replace('inset:-7px -12px', 'inset:-9px -9px') : ''}</div></div></div>`;
/* the bookplate follows the cover's name line until you write your own wording on it */
const plateStates = () => {
  const s = 0.72, px = 36 + 126 * s, py = 16 + 232 * s;
  const state = (own) => `${endPage(s, own)}
    <div class="pl-foil"><small>Cover, name line</small><b>${COVER_NAME}</b></div>
    ${own
      ? `<span class="pl-tag" style="left:${Math.round(px + 10)}px;top:${Math.round(py + 118)}px">${ic('pencil', 14)}Own wording</span><button type="button" class="pl-reset" style="left:${Math.round(px + 10)}px;top:${Math.round(py + 158)}px">${ic('undo', 15)}Follow the cover again</button>`
      : `<span class="pl-tag" style="left:${Math.round(px + 10)}px;top:${Math.round(py + 118)}px">${ic('book', 14)}Follows the cover</span>`}`;
  return `<div class="pair"><figure>${fitAb(640, state(false), 'ab-plate')}<figcaption>Default: the plate repeats the cover's name line and changes when the cover does.</figcaption></figure><figure>${fitAb(640, state(true), 'ab-plate')}<figcaption>Written over: the plate keeps its own wording until it is set back to follow the cover.</figcaption></figure></div>`;
};
const contentsRead = () => {
  const s = 0.66, bw = 2 * 492 * s + 32;
  return `${appbar()}
<div class="desk is-short">
  ${bookbar('read', 'Contents')}
  ${book({ x: Math.round((1200 - bw) / 2), y: 66, L: endPage(s), R: tocPage(s, false), board: true, tabOn: 0 })}
  <div class="pager" style="top:544px">
    <button type="button" class="rnd" aria-label="Close the book">${ic('left', 18)}</button><b>Inside cover and page 1 of 86</b><button type="button" class="rnd" aria-label="Next pages">${ic('right', 18)}</button>
  </div>
</div>`;
};
const stickerTile = (k, label) => `<span class="tile"><svg viewBox="0 0 60 60" width="32" height="32" style="color:var(--green-ink)" aria-hidden="true"><use href="#st-${k}"/></svg><span>${label}</span></span>`;
const contentsEdit = () =>
  editDesk({
    crumb: 'Contents',
    bookArgs: {
      L: endPage(ES), R: tocPage(ES, true), board: true, tabOn: 0,
      fr: ptab('Contents', 1, 'Lists itself', false),
    },
    trayOn: 'decor',
    trayRow: GROUPS[3].items.map(tile).join('') + stickerTile('compass', 'Compass') + stickerTile('sun', 'Sun') + `<span class="tile"><i class="tape" style="position:static;width:44px;height:14px"></i><span>Tape</span></span>`,
  });

/* ---------- d. fill mode ---------- */
const DIA = {
  auto: [LAYOUTS[1][1], 'Filled and arranged for you'],
  assist: [LAYOUT_DAY3[1], 'Filled, you choose the layout'],
  manual: [[], 'Empty until you add things'],
};
const fillBoard = () => `
<div class="fill">
  <span class="ey">Chapter settings, Lisbon &amp; Porto</span>
  <h4>How should this chapter fill its pages?</h4>
  <div class="modes" role="radiogroup" aria-label="Fill mode">
    ${FILL_MODES.map((m) => `<div role="radio" tabindex="${m.id === 'assist' ? 0 : -1}" aria-checked="${m.id === 'assist'}" class="mode${m.id === 'assist' ? ' on' : ''}">
      <span class="rad"></span>
      <span class="dia"><span class="lay-pg">${DIA[m.id][0].map(([x, y, w, h, k]) => `<i class="lk-${m.id === 'assist' ? 'x' : k}" style="left:${x}%;top:${y}%;width:${w}%;height:${h}%;${m.id === 'assist' ? 'box-shadow:inset 0 0 0 1px var(--brass);background:var(--brass-soft)' : ''}"></i>`).join('')}</span><span class="who">${DIA[m.id][1]}</span></span>
      <b>${ic(m.icon, 18)}${m.name}</b><span class="ln">${m.line}</span><span class="bd">${m.body}</span>
    </div>`).join('')}
  </div>
  <ul class="rules">${FILL_RULES.map((r, i) => `<li>${ic(['pencil', 'trash', 'map'][i], 15)}<span>${r}</span></li>`).join('')}</ul>
  <div class="foot"><span>Changing the mode affects the 5 pages you have not arranged yet. The other 4 stay as they are.</span><button type="button" class="btn btn-primary">Done</button></div>
</div>`;

/* ---------- e. upcoming ---------- */
const upcomingBoard = () => {
  const s = 0.62;
  const bw = 2 * 492 * s + 32;
  return `<div class="up-col">
  <div class="up-row"><span class="banner">${ic('clock', 16)}<span><b>Lisbon &amp; Porto starts in 12 days.</b> These day pages are drafts you can decorate now.</span></span><span class="banner">${ic('eyeoff', 16)}Share links skip upcoming days</span></div>
  <div class="stagebox" style="width:${bw + 30}px;height:${664 * s + 40}px">${book({ x: 0, y: 0, L: page(P.up3, { s, folio: '15', side: 'l' }), R: page(P.up4, { s, folio: '16', side: 'r' }) })}</div>
</div>`;
};

/* ---------- f. phone ---------- */
const PS = 358 / 492;
const pStatus = `<div class="p-status"><span>9:41</span><i></i></div>`;
const phoneRead = () => `
<div class="phone weave">${pStatus}
  <div class="p-head"><span class="ib">${ic('left', 20)}</span><div class="tt2"><b>Lisbon &amp; Porto</b><small>Day 3 of 7, today</small></div><button type="button" class="btn btn-quiet">${ic('pencil', 15)}Design</button></div>
  ${book({ x: 9, y: 100, single: true, tabs: false, ribbon: 'in', R: page(P.day3, { s: PS, folio: '15', side: 'r' }) })}
  <div class="pager" style="top:612px;gap:18px"><button type="button" class="rnd" aria-label="Previous page">${ic('left', 18)}</button><b>Page 15 of 86</b><button type="button" class="rnd" aria-label="Next page">${ic('right', 18)}</button></div>
  <div class="scrub" style="top:670px"><span>${ic('map', 13)}</span><span>1</span><span>2</span><span class="now">3</span><span class="up">4</span><span class="up">5</span><span class="up">6</span><span class="up">7</span></div>
  <div class="p-bar"><span class="tb">${ic('list', 20)}Contents</span><span class="tb">${ic('book', 20)}Chapters</span><button type="button" class="fab">${ic('plus', 18)}Add to today</button></div>
  <i class="home"></i>
</div>`;

const phoneEdit = (selected) => `
<div class="phone weave">${pStatus}
  <div class="p-head"><button type="button" class="btn btn-primary" style="height:34px;margin-inline-start:6px">Done</button><div class="tt2" style="padding-inline-start:6px"><b>Day 2, Belém</b><small>page 14, arranged by you</small></div><span class="ib">${ic('undo', 19)}</span><span class="ib" style="opacity:.4">${ic('redo', 19)}</span><span class="ib">${ic('more', 20)}</span></div>
  ${book({ x: 9, y: 98, single: true, tabs: false, R: page(selected ? P.day2 : P.day2.map((e) => (e[7] === 'is-sel' ? [...e.slice(0, 7), ''] : e)), { s: PS, folio: '14', side: 'r', overlay: selected ? guides(PS) + sel(PS, P.day2[1], 'Photo') : '' }) })}
  <div class="pager" style="top:603px;gap:10px"><span class="ib" style="display:grid;place-items:center;width:32px;height:32px">${ic('left', 18)}</span><span class="dots"><span>13</span><span class="now">14</span><span>15</span></span><button type="button" class="addpg" style="position:relative" aria-label="Add a page after page 14">${ic('plus', 15)}</button><span class="ib" style="display:grid;place-items:center;width:32px;height:32px">${ic('right', 18)}</span></div>
  ${selected
    ? `<div class="sheet-b"><i class="grab"></i>
        <div class="ctx" style="padding:8px 14px 10px"><b>Photo style</b></div>
        <div class="opt"><span class="lb">Frame</span><span class="ch on">Print</span><span class="ch">Polaroid</span><span class="ch">None</span></div>
        <div class="opt" style="padding-bottom:8px"><span class="lb">Tape</span><span class="ch">Top</span><span class="ch">Corners</span><span class="ch on">Off</span></div>
      </div>`
    : `<div class="sheet-b"><i class="grab"></i>
        <div class="tray-tabs">${trayTabs('memories')}</div>
        <div class="tray-row">${GROUPS[2].items.map(tile).join('')}</div>
      </div>`}
  <i class="home"></i>
</div>`;

/* ---------- document ---------- */
const sheet = (k, title, lede, inner, notes) => `
<section class="sheet" id="${k}">
  <div class="sheet-head"><div><span class="k">Sheet ${k}</span><h2>${title}</h2></div><p>${lede}</p></div>
  ${inner}
  ${notes ? `<ul class="notes">${notes.map((n) => `<li>${n}</li>`).join('')}</ul>` : ''}
</section>`;

export const buildA = () =>
  docShell({
    title: 'Journal book v2, direction A: Fieldbook',
    search: 'Design sheets for direction A of the Wegmarkerl travel journal redesign, called Fieldbook. The chosen direction. Static mockups of a linen hardcover scrapbook on a cloth desk: reading spread, design mode on the same physical book with brass pins and chalk lines, adding, deleting and restoring pages, chapter fill modes, upcoming draft pages, phone screens, the editable front cover and the editable contents page, in light and dark.',
    fonts: 'https://fonts.googleapis.com/css2?family=Barlow+Semi+Condensed:wght@500;600&amp;family=Fraunces:ital,opsz,wght@0,9..144,400..700;1,9..144,400..500&amp;family=Instrument+Sans:wght@400..700&amp;family=Kalam:wght@400;700&amp;display=swap',
    css: CSS,
    body: `
<div class="doc">
  <div class="doc-top"><a class="back" href="index.html">${ic('left', 16)}All sheets</a><a class="other" href="direction-b.html">Direction B, not chosen</a><span class="sp"></span>${themeToggle()}</div>
  <header class="intro">
    <div><h1>Direction A: Fieldbook</h1><p class="tag">A real book on a cloth desk. Prints are taped in, notes are handwritten.</p></div>
    <div><p>The book is the only loud object on screen. It keeps the green linen cover, shows its page stack and a curling corner, and wears a ribbon that always marks today. Every control is a small paper or brass thing next to it: index tabs for chapters, a notepad for quick adds, one tray under the book for everything you can place. Designing happens on the same book: nothing goes flat when you pick up a tool.</p>
    <div class="type-row"><span><b style="font-family:var(--f-display);font-weight:500">Fraunces</b>titles on the page</span><span><b style="font-family:var(--f-hand)">Kalam</b>notes and captions</span><span><b style="font-family:var(--f-num);font-weight:600">Barlow Semi Condensed</b>dates, stamps, tickets</span><span><b style="font-family:var(--f-ui);font-weight:600">Instrument Sans</b>controls</span></div></div>
  </header>
  <div class="changed">
    <h2>Chosen direction. What changed in round 2</h2>
    <p><a href="#b">Sheets b, c and f:</a> design mode keeps the whole book. Pages curl here too. Selection is a stitched thread with brass pins, snap lines are chalk lines.</p>
    <p><a href="#g">Sheet g, new:</a> the front cover is the first page of the book. Title, name line, linen, foil, emblem and front are edited on the cover itself.</p>
    <p><a href="#h">Sheet h, new:</a> the contents page lists the chapters on its own and can be retitled, given a dedication and decorated.</p>
    <p><a href="#g">Round 3:</a> the cover opens as a stiff board with thickness and its own shadow. The bookplate follows the cover's name line unless overwritten. The contents list chapters only and fold out the open chapter's days. No instruction text around the book.</p>
    <p><a href="#c">Decisions shown:</a> the action tag floats above the selected thing, and a deleted day page can be restored from the plus button.</p>
  </div>

  ${sheet('a', 'Reading on desktop', 'Two pages, the full hardcover, nothing to grab by accident. Turning follows the finger from any page corner.',
    fitAb(1200, readBoard(), 'ab-desk') +
    `<div class="pair"><figure>${`<div class="force-light">${fitAb(1200, readBoard(), 'ab-desk')}</div>`}<figcaption>Light</figcaption></figure><figure>${`<div class="force-dark">${fitAb(1200, readBoard(), 'ab-desk')}</div>`}<figcaption>Dark: night paper, the linen and brass stay</figcaption></figure></div>`,
    ['<b>Feels like a book.</b> Linen cover, page stack that is thicker on the side with more pages, spine shadow, paper grain, a lifted corner that invites the turn.',
     '<b>Chapters are index tabs</b> on the fore-edge. Contents is the first tab. With many trips the list shortens to the nearest ones.',
     '<b>The ribbon is today.</b> Its tail sticks out of the book wherever you are; one click opens today\'s page.',
     '<b>Quick add is a notepad on the desk.</b> Always visible, no menu. A note or photos land on today\'s page without leaving reading.'])}

  ${sheet('b', 'Designing on desktop', 'The same book on the same desk: linen cover, page stack, spine shadow, ribbon, curling corner. Design mode only lays tools next to it.',
    fitAb(1200, editBoard(), 'ab-desk') +
    `<div class="pair"><figure>${`<div class="force-light">${fitAb(1200, editBoard(), 'ab-desk')}</div>`}<figcaption>Light</figcaption></figure><figure>${`<div class="force-dark">${fitAb(1200, editBoard(), 'ab-desk')}</div>`}<figcaption>Dark</figcaption></figure></div>` +
    `<div class="groups">${GROUPS.slice(1).map((g) => `<div class="grp"><h5>${ic(g.icon, 17)}${g.label}</h5><p>${g.hint}</p><div class="tl">${g.items.map(tile).join('')}</div></div>`).join('')}</div>`,
    ['<b>Nothing goes flat.</b> The book you read is the book you design. Paper flags on the top edge name each page and hold its menu.',
     '<b>The tools are things.</b> The selection is a stitched thread held by four brass pins; pull a pin to resize, turn the brass knob to rotate. Snap lines are chalk lines pinned across the page, with a paper label that says what they met.',
     '<b>The action tag floats above the selected thing,</b> tied to it by a thread: replace, style, bring forward, duplicate, delete.',
     '<b>Pages curl here too.</b> Pull a corner, swipe paper that is not the selected thing, use the arrows or the arrow keys. The page follows your finger exactly as it does when reading.',
     '<b>Layouts come first.</b> An empty page shows its slots on the paper. The tray opens on Layouts; all 15 element types sit in the next three tabs (shown above).',
     '<b>Arranged by you</b> on the page flag means Autopilot and Assist will leave this page alone.'])}

  ${sheet('c', 'Adding, deleting and restoring pages, in the book', 'Pages are added where they go and removed from the page itself. A day page you deleted is never gone for good.',
    fitAb(1200, pagesBoard(), 'ab-comp weave'),
    ['<b>Brass plus buttons sit on the spine</b> between two pages and at the fore-edge after the last one. They offer a layout, a blank page, or a day page you removed earlier.',
     '<b>Restore a day page</b> lists the removed days of this chapter. A restored page goes back to its place in the trip, filled by the chapter\'s fill mode.',
     '<b>Every page has a flag</b> with its day, page number and a menu. Delete is in that menu, last and in red.',
     '<b>The warning counts what is lost and what is kept,</b> and says how to get the page back. Undo also works until you leave design mode.'])}

  ${sheet('d', 'How a chapter fills', 'One setting per chapter with three levels. Each card shows a tiny page so the difference is visible before reading a word.',
    fitAb(1200, fillBoard(), 'ab-comp weave'),
    ['<b>Plain language first:</b> who does the filling, who does the arranging.',
     '<b>The three promises</b> sit under the cards and hold in every mode.',
     '<b>The footer says what a change touches</b> before you commit to it.'])}

  ${sheet('e', 'Before the trip: upcoming pages', 'The chapter exists as soon as the trip does. Each planned day already has a page you can dress up.',
    fitAb(1200, upcomingBoard(), 'ab-comp weave'),
    ['<b>Pencil means not yet.</b> Planned stops are drawn in pencil grey, photo areas are hatched placeholders, the day carries a pencilled Upcoming mark.',
     '<b>What you already know is real:</b> the train ticket, a checklist, a reminder note, stickers and tape can go on now.',
     '<b>On the day</b> the pencil turns to ink: stops, weather and photos fill in around what you placed. Share links leave these pages out until then.'])}

  ${sheet('f', 'Phone', 'One page at the fixed 492 by 664 ratio, never stretched. The book keeps its cover, page stack and corner in both modes. Tools live in a bottom sheet with a grab handle above the home indicator.',
    `<div class="ab-row">
      <div class="phone-wrap">${phoneRead()}<p class="phone-cap"><b>Read</b>Ribbon on today's page, page strip for the chapter (outlined pages are upcoming), quick add as the one brass button.</p></div>
      <div class="phone-wrap">${phoneEdit(false)}<p class="phone-cap"><b>Design: add things</b>Same book, same curling corner. The brass plus next to the page numbers adds a page right there.</p></div>
      <div class="phone-wrap">${phoneEdit(true)}<p class="phone-cap"><b>Design: something selected</b>Thread, pins and chalk line as on desktop. The action tag floats above the photo; its style options sit in the sheet under your thumb.</p></div>
    </div>`,
    ['<b>Touch rule:</b> tap selects, a second touch drags. Any swipe that does not start on the selected thing curls the page.',
     '<b>The sheet has two heights:</b> one row of tiles, or pulled up for the full group. It respects the safe area.'])}

  ${sheet('g', 'The front cover', 'The cover is the first page of the book. Closed, the book lies on the desk; opening it swings the board over like any other page.',
    `<div class="pair"><figure>${fitAb(640, coverRead(), 'ab-cover')}<figcaption>Read: the closed book. Chapter tabs and the ribbon still stick out, so you can jump straight in.</figcaption></figure><figure>${fitAb(640, coverEdit(), 'ab-cover')}<figcaption>Design: type on the cover, pick materials from the samples beside it.</figcaption></figure></div>
     <div class="pair"><figure>${`<div class="force-dark">${fitAb(640, coverRead(), 'ab-cover')}</div>`}<figcaption>Dark, read</figcaption></figure><figure>${`<div class="force-dark">${fitAb(640, coverEdit(), 'ab-cover')}</div>`}<figcaption>Dark, design</figcaption></figure></div>
     <div class="pair"><figure>${fitAb(640, coverOpening(), 'ab-open')}<figcaption>Opening: the board is rigid. It turns on the spine as one piece, shows its thickness and casts its own shadow on the page below.</figcaption></figure><figure>${`<div class="force-dark">${fitAb(640, coverOpening(), 'ab-open')}</div>`}<figcaption>Dark, opening</figcaption></figure></div>`,
    ['<b>The cover opens as a stiff board:</b> it swings on the spine without bending, so you see its edge, never a curl. Pages after it curl; the board does not.',
     '<b>Typed on the cover:</b> the book title and the name line under it. Click, type, done. The foil lettering updates as you type.',
     '<b>Linen</b> comes as five fabric samples with pinked edges. The pinned one is on the book.',
     '<b>Foil</b> is brass, silver, or blind (pressed in, no metal). It applies to title, name line and emblem together.',
     '<b>Emblem</b> is one of four brass dies (compass, mountains, wave, plane) or none.',
     '<b>Front</b> is a photo window cut into the board, a paper label plate, or plain linen. The photo is one of your trip photos.'])}

  ${sheet('h', 'Inside cover and contents page', 'Open the cover and the contents page is page 1, opposite the endpaper with the bookplate. It writes itself and still takes your hand.',
    fitAb(1200, contentsRead(), 'ab-desk is-short') + `<div style="height:20px"></div>` + fitAb(1200, contentsEdit(), 'ab-desk') + plateStates(),
    ['<b>The contents list chapters only,</b> in trip order with dates and page numbers. The chapter you are in is open and folds out its days below it; the chevron opens or closes any chapter. Every row jumps to its page. Trips and days that have not happened yet are written in pencil.',
     '<b>The bookplate follows the cover.</b> It repeats the name line from the cover until you write your own wording on it; one tag sets it back.',
     '<b>You can type</b> the heading and the dedication line under it, straight on the page.',
     '<b>Per chapter:</b> rename it for the contents (the trip keeps its name) or hide it from the contents. A hidden chapter stays in the book and shows here only while designing.',
     '<b>Decorate it like any page:</b> photos, stickers and tape from the same tray. The list itself keeps its place.',
     '<b>The order is not yours to break.</b> It follows the trip dates, so the contents can never disagree with the book. A long book continues the list on a second contents page.'])}
</div>`,
  });
