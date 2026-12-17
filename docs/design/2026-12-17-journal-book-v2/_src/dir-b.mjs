// Direction B, "Edition": the quiet one. A printed travel book: typeset pages on a
// column grid, a table of contents in the margin and a route line that carries you through the days.
import { ic, page, GRAIN, BASE_CSS, themeBlocks, docShell, themeToggle, fitAb, LAYOUTS, LAYOUT_DAY3, layoutThumb, GROUPS, tile, FILL_MODES, FILL_RULES } from './shared.mjs';
import { B as P } from './pages.mjs';

const LIGHT = `
--doc:#F7F8F5;--canvas:#EDF0EB;--canvas-ink:#15222B;--canvas-muted:#566773;--line:rgb(21 34 43/.13);--line-soft:rgb(21 34 43/.07);
--paper:#FDFCF9;--paper-2:#F3F2EC;--paper-edge:#DEDED5;
--ink:#15222B;--ink-2:#3C505C;--ink-3:#5A6B78;--ghost:#9AA7AF;
--route:#1B5E4B;--route-ink:#174F40;--route-soft:rgb(27 94 75/.09);--on-route:#FFFFFF;
--amber:#C97A16;--amber-ink:#8A4F07;--amber-soft:rgb(201 122 22/.13);
--stamp:#93402F;--danger:#B83B2E;--danger-ink:#9E2A1E;--danger-soft:rgb(184 59 46/.09);
--panel:#FFFFFF;--pop:#FFFFFF;--seg:rgb(21 34 43/.06);--inv:#15222B;--inv-ink:#F3F5F2;--focus:#1B5E4B;
--gutter-mid:rgb(21 34 43/.05);--gutter-deep:rgb(21 34 43/.16);--grain:${GRAIN(0.03)};
--shadow-book:0 0 0 1px rgb(21 34 43/.10),0 1px 2px rgb(21 34 43/.06),0 12px 24px -10px rgb(21 34 43/.18),0 30px 60px -30px rgb(21 34 43/.28);
--shadow-pop:0 0 0 1px rgb(21 34 43/.09),0 4px 8px -2px rgb(21 34 43/.08),0 14px 30px -8px rgb(21 34 43/.18);
--shadow-flat:0 0 0 1px rgb(21 34 43/.10),0 6px 14px -8px rgb(21 34 43/.2);
--plate-sea:#E3ECEA;--plate-land:#FBFAF5;--plate-coast:#9FB1AE;--plate-grid:rgb(21 34 43/.06);--plate-river:#B4CDD4;--plate-river-ink:#4F7C8C;--plate-route:#1B5E4B;--plate-casing:#FFFFFF;--plate-ink:#15222B;--plate-muted:#6E8791;`;
const DARK = `
--doc:#0A0F12;--canvas:#10171C;--canvas-ink:#E7ECEE;--canvas-muted:#93A1AA;--line:rgb(230 236 239/.14);--line-soft:rgb(230 236 239/.07);
--paper:#182127;--paper-2:#1F2A31;--paper-edge:#2A3740;
--ink:#EDF0EE;--ink-2:#C3CCD0;--ink-3:#92A0A8;--ghost:#5F6E77;
--route:#4FAE90;--route-ink:#86D0B6;--route-soft:rgb(95 190 160/.13);--on-route:#062019;
--amber:#E5A24A;--amber-ink:#F0BD77;--amber-soft:rgb(229 162 74/.15);
--stamp:#D98A74;--danger:#E0705F;--danger-ink:#F0998B;--danger-soft:rgb(224 112 95/.13);
--panel:#141C21;--pop:#1D272E;--seg:rgb(230 236 239/.07);--inv:#E7ECEE;--inv-ink:#10171C;--focus:#86D0B6;
--gutter-mid:rgb(0 0 0/.2);--gutter-deep:rgb(0 0 0/.5);--grain:${GRAIN(0.07)};
--shadow-book:0 0 0 1px rgb(230 236 239/.09),0 30px 60px -30px rgb(0 0 0/.8);
--shadow-pop:0 0 0 1px rgb(230 236 239/.12),0 14px 30px -8px rgb(0 0 0/.6);
--shadow-flat:0 0 0 1px rgb(230 236 239/.10);
--plate-sea:#141F25;--plate-land:#222E35;--plate-coast:#4A5D66;--plate-grid:rgb(255 255 255/.05);--plate-river:#3C5F6C;--plate-river-ink:#8FB7C4;--plate-route:#86D0B6;--plate-casing:#10171C;--plate-ink:#E7ECEE;--plate-muted:#7F9299;`;

const CSS = `
/* Layout idea: a fixed left margin column (contents when reading, tools when designing), the book on a column grid, a route line underneath. */
${themeBlocks(LIGHT, DARK)}
:root{--f-serif:'Spectral',Georgia,'Times New Roman',serif;--f-ui:'Instrument Sans','Instrument Sans Variable',ui-sans-serif,system-ui,sans-serif;--f-num:'Barlow Semi Condensed','Arial Narrow',sans-serif}
${BASE_CSS}
body{background:var(--doc);color:var(--canvas-ink);font:15px/1.55 var(--f-ui)}
.doc-top{border-bottom:1px solid var(--line);font-size:14px}
.doc-top .back{display:inline-flex;align-items:center;gap:6px;font-weight:600;text-decoration:none}
.doc-top .other{color:var(--canvas-muted)}
.theme-tg,.seg{display:inline-flex;padding:3px;border-radius:9px;background:var(--seg)}
.theme-tg button,.seg span{display:inline-flex;align-items:center;gap:6px;height:30px;padding:0 12px;border-radius:6px;font-weight:600;font-size:13px;color:var(--canvas-muted)}
.theme-tg button[aria-pressed="true"],.seg .on{background:var(--pop);color:var(--canvas-ink);box-shadow:0 0 0 1px var(--line),0 1px 2px rgb(21 34 43/.08)}
.intro{display:grid;grid-template-columns:minmax(0,5fr) minmax(0,7fr);gap:16px 48px;align-items:end;padding:44px 0 4px}
.intro h1{font:300 clamp(38px,5.6vw,64px)/1 var(--f-serif);letter-spacing:-.03em;text-wrap:balance}
.intro .tag{font:italic 300 20px/1.35 var(--f-serif);color:var(--canvas-muted);margin-top:10px}
.intro p{max-width:62ch}
.type-row{display:flex;flex-wrap:wrap;gap:10px 28px;margin-top:14px;font-size:13px;color:var(--canvas-muted)}
.type-row b{display:block;color:var(--canvas-ink);font-weight:400;font-size:22px;line-height:1.2}
.sheet h2{font:400 28px/1.1 var(--f-serif);letter-spacing:-.015em;text-wrap:balance}
.sheet-head .k{display:block;font:600 14px var(--f-num);letter-spacing:.04em;color:var(--route-ink);margin-bottom:4px}
.sheet-head p{color:var(--canvas-muted)}
.notes{font-size:14px;color:var(--canvas-muted)}.notes b{color:var(--canvas-ink);font-weight:600}
.notes li::before{background:var(--route)}
.ab{border-radius:8px;box-shadow:0 0 0 1px var(--line),0 24px 44px -30px rgb(21 34 43/.35);color:var(--canvas-ink);font:13px/1.4 var(--f-ui);background:var(--canvas)}
.pair{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:20px;margin-top:20px}
.pair figcaption,.phone-cap{font-size:13px;color:var(--canvas-muted);margin-top:10px}
.phone-cap b{display:block;color:var(--canvas-ink);font-size:14px}
.ab-row{gap:16px}.phone-wrap{zoom:.94}
@media (max-width:440px){.phone-wrap{zoom:.84}}
@media (max-width:760px){.intro,.pair{grid-template-columns:minmax(0,1fr)}}

/* ---- app chrome ---- */
.appbar{height:48px;display:flex;align-items:center;gap:22px;padding:0 20px;background:var(--panel);border-bottom:1px solid var(--line-soft);color:var(--ink-2)}
.appbar .wm{font:500 18px var(--f-serif);color:var(--ink);letter-spacing:-.01em}
.appbar nav{display:flex;gap:2px}.appbar nav span{padding:6px 11px;border-radius:7px;font-weight:500}
.appbar nav .on{color:var(--route-ink);background:var(--route-soft);font-weight:600}
.appbar .av{margin-inline-start:auto;width:28px;height:28px;border-radius:50%;background:var(--route);color:var(--on-route);display:grid;place-items:center;font-weight:600;font-size:11px}
.work{position:relative;height:702px}
.bookbar{height:52px;display:flex;align-items:center;gap:16px;padding:0 24px 0 20px}
.crumb{flex:1;min-width:0;display:flex;align-items:baseline;gap:8px;color:var(--canvas-muted)}
.crumb b{font:500 19px var(--f-serif);color:var(--canvas-ink);letter-spacing:-.01em}
.acts{flex:1;display:flex;justify-content:flex-end;align-items:center;gap:8px}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:7px;height:34px;padding:0 13px;border-radius:8px;font-weight:600;font-size:13px;white-space:nowrap;border:1px solid transparent}
.btn-quiet{box-shadow:inset 0 0 0 1px var(--line);color:var(--canvas-ink)}
.btn-primary{background:var(--route);color:var(--on-route)}
.btn-danger{background:var(--danger);color:#fff}
.btn-icon{width:34px;padding:0}
.btn:active{transform:scale(.97)}
.sq{width:32px;height:32px;border-radius:8px;display:grid;place-items:center;color:var(--canvas-ink);box-shadow:inset 0 0 0 1px var(--line)}

/* margin column: contents */
.toc{position:absolute;left:0;top:52px;bottom:0;width:248px;padding:10px 16px 16px 20px;border-inline-end:1px solid var(--line-soft)}
.toc h6{margin:0 0 8px;font:600 12.5px var(--f-num);letter-spacing:.06em;color:var(--canvas-muted)}
.toc li{display:flex;align-items:baseline;gap:8px;min-height:32px;padding:5px 0}
.toc .n{flex:none;width:14px;font:500 12px var(--f-num);color:var(--ghost);font-variant-numeric:tabular-nums}
.toc .t{font:400 15.5px/1.2 var(--f-serif);color:var(--canvas-ink);white-space:nowrap}
.toc .t small{font:500 11.5px var(--f-num);color:var(--canvas-muted);margin-inline-start:6px;letter-spacing:.03em}
.toc .ld{flex:1;min-width:8px;border-bottom:1px dotted var(--ghost);transform:translateY(-3px)}
.toc .p{font:500 12.5px var(--f-num);color:var(--canvas-muted);font-variant-numeric:tabular-nums}
.toc .open>.t{font-weight:600}
.toc .sub{margin:0 0 6px 22px;padding-inline-start:12px;border-inline-start:2px solid var(--route)}
.toc .sub li{min-height:26px;padding:3px 0}
.toc .sub .t{font-size:13.5px;color:var(--ink-2)}
.toc .sub .here .t{color:var(--canvas-ink);font-weight:600}
.toc .sub .today .t::after{content:"today";margin-inline-start:7px;padding:1px 6px;border-radius:4px;background:var(--route);color:var(--on-route);font:600 10.5px var(--f-ui)}
.toc .sub .up .t{color:var(--ghost);font-style:italic}.toc .sub .up .p{color:var(--ghost)}
.toc .all{display:inline-flex;align-items:center;gap:4px;margin-top:6px;font-weight:600;color:var(--route-ink)}

/* margin column: tools */
.rail{position:absolute;left:0;top:52px;bottom:0;width:60px;padding-top:6px;border-inline-end:1px solid var(--line-soft);display:flex;flex-direction:column;align-items:center;gap:2px}
.rb{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;width:52px;height:54px;border-radius:8px;font-size:10.5px;font-weight:600;color:var(--canvas-muted);text-align:center;line-height:1.1}
.rb.on{background:var(--route-soft);color:var(--route-ink)}
.tools{position:absolute;left:60px;top:52px;bottom:0;width:188px;padding:12px 12px 12px 14px;border-inline-end:1px solid var(--line-soft)}
.tools h6{margin:0;font:500 18px var(--f-serif);color:var(--canvas-ink)}
.tools p{font-size:12px;color:var(--canvas-muted);margin:2px 0 12px;line-height:1.4}
.lays{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px 4px}
.lay{display:flex;flex-direction:column;align-items:center;gap:5px;padding:6px 0 4px;border-radius:6px;border:1px solid transparent;min-width:0}
.lay-pg{position:relative;width:38px;height:51px;background:var(--paper);box-shadow:0 0 0 1px var(--line);border-radius:1px}
.lay-pg i{position:absolute}
.lk-p{background:var(--ghost);opacity:.55}.lk-m{background:color-mix(in oklab,var(--route) 45%,var(--paper))}
.lk-n{background:repeating-linear-gradient(var(--ink-3) 0 1px,transparent 1px 4px);opacity:.55}
.lk-s{background:repeating-linear-gradient(var(--route) 0 1.5px,transparent 1.5px 5px);opacity:.7}
.lk-t{box-shadow:inset 0 0 0 1px var(--ink-3)}
.lay-nm{font-size:10.5px;font-weight:500;color:var(--ink-3);text-align:center;line-height:1.15;max-width:100%}
.lay.is-sel{background:var(--route-soft);border-color:var(--route)}.lay.is-sel .lay-nm{color:var(--canvas-ink);font-weight:600}
.tile{display:flex;align-items:center;gap:10px;height:40px;padding:0 10px;border-radius:8px;font-size:13px;font-weight:500;color:var(--ink);white-space:nowrap}
.tile .ic{color:var(--route-ink)}

/* ---- the book ---- */
.book{position:absolute;display:flex;box-shadow:var(--shadow-book);border-radius:2px}
.leaf{position:relative}
.leaf .pg{overflow:hidden}
.leaf-l{box-shadow:-1px 1px 0 var(--paper-edge),-2px 1px 0 var(--paper),-3px 2px 0 var(--paper-edge)}
.leaf-r{box-shadow:1px 1px 0 var(--paper-edge),2px 1px 0 var(--paper),3px 2px 0 var(--paper-edge),4px 2px 0 var(--paper),5px 3px 0 var(--paper-edge),6px 3px 0 var(--paper),7px 4px 0 var(--paper-edge)}
.leaf::after{content:"";position:absolute;inset:0;pointer-events:none}
.leaf-l::after{background:linear-gradient(90deg,transparent 88%,var(--gutter-mid) 95%,var(--gutter-deep))}
.leaf-r::after{background:linear-gradient(270deg,transparent 88%,var(--gutter-mid) 95%,var(--gutter-deep))}
.curl{position:absolute;right:0;bottom:0;width:38px;height:38px;z-index:3}
.curl::before{content:"";position:absolute;inset:0;clip-path:polygon(100% 0,100% 100%,0 100%);background:linear-gradient(135deg,rgb(21 34 43/.3) 50%,var(--paper-2) 62%)}
.curl i{position:absolute;inset:0;filter:drop-shadow(-1px -1px 2px rgb(21 34 43/.2))}
.curl i::before{content:"";position:absolute;inset:0;clip-path:polygon(0 0,100% 0,0 100%);background:linear-gradient(135deg,var(--paper) 0,var(--paper-2) 40%,var(--paper) 50%)}
.route{position:absolute;display:flex;align-items:flex-start;gap:10px;color:var(--canvas-muted)}
.route .end{flex:none;display:inline-flex;align-items:center;gap:2px;height:32px;font-weight:600;font-size:12.5px;white-space:nowrap}
.rt{flex:1;display:flex}
.rt li{flex:1;position:relative;padding:20px 0 5px;text-align:center;font:500 11.5px var(--f-num);letter-spacing:.03em;white-space:nowrap}
.rt li::before{content:"";position:absolute;top:8px;left:-50%;width:100%;border-top:2px solid var(--route)}
.rt li:first-child::before{display:none}
.rt li i{position:absolute;top:3px;left:50%;margin-left:-6px;width:12px;height:12px;border-radius:50%;background:var(--canvas);box-shadow:inset 0 0 0 2px var(--route)}
.rt .cur{background:var(--route-soft);color:var(--canvas-ink);font-weight:600}
.rt .cur.c1{border-radius:8px 0 0 8px}.rt .cur.c2{border-radius:0 8px 8px 0}.rt .cur.c1.c2{border-radius:8px}
.rt .today i{background:var(--route);box-shadow:0 0 0 3px var(--route-soft)}
.rt .today{color:var(--route-ink);font-weight:600}
.rt .up::before{border-top:2px dashed var(--ghost)}.rt .up i{box-shadow:inset 0 0 0 2px var(--ghost)}.rt .up{color:var(--ghost)}
.addpg{position:absolute;z-index:5;width:24px;height:24px;border-radius:6px;display:grid;place-items:center;background:var(--pop);color:var(--route-ink);box-shadow:0 0 0 1px var(--route)}
.addpg.on{background:var(--route);color:var(--on-route)}
.addpg::after{content:"";position:absolute;inset:-10px}
.qa{position:absolute;z-index:8;width:256px;padding:14px;border-radius:10px;background:var(--pop);box-shadow:var(--shadow-pop);color:var(--ink)}
.qa .d{font:600 12px var(--f-num);letter-spacing:.04em;color:var(--route-ink)}
.qa b{display:block;font:500 19px/1.2 var(--f-serif);margin:1px 0 10px}
.qa .row{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.qa .pb{display:flex;flex-direction:column;align-items:flex-start;gap:8px;padding:10px;border-radius:8px;box-shadow:inset 0 0 0 1px var(--line);font-weight:600;font-size:13px}
.qa .pb .ic{color:var(--route-ink)}
.qa small{display:block;margin-top:10px;font-size:11.5px;color:var(--ink-3)}

/* flat spread for designing */
.spread{position:absolute;display:flex}
.pcol{position:relative}
.pcol .pg{box-shadow:var(--shadow-flat)}
.pcol.l .pg::after,.pcol.r .pg::after{content:"";position:absolute;top:0;bottom:0;width:10px;pointer-events:none}
.pcol.l .pg::after{right:0;background:linear-gradient(90deg,transparent,var(--gutter-mid))}
.pcol.r .pg::after{left:0;background:linear-gradient(270deg,transparent,var(--gutter-mid))}
.pchip{display:flex;align-items:center;gap:8px;height:34px;font-size:12px;color:var(--canvas-muted);white-space:nowrap}
.pcol.r .pchip{justify-content:flex-end;padding-inline-start:22px}.pcol.l .pchip{padding-inline-end:22px}
.pchip .no{font:600 13px var(--f-num);color:var(--canvas-ink);font-variant-numeric:tabular-nums}
.pchip b{font:500 14px var(--f-serif);color:var(--canvas-ink)}
.pchip .by{display:inline-flex;align-items:center;gap:4px}.pchip .by.you{color:var(--amber-ink)}
.mini{width:26px;height:22px;display:grid;place-items:center;border-radius:5px;color:var(--canvas-ink)}
.mini.on{background:var(--route-soft)}
.hint{position:absolute;display:inline-flex;align-items:center;gap:6px;font-size:12px;color:var(--canvas-muted);white-space:nowrap}
.page.show-grid::after{content:"";position:absolute;inset:44px;pointer-events:none;background:repeating-linear-gradient(90deg,var(--amber) 0 1px,transparent 1px 56.33px,var(--amber) 56.33px 57.33px,transparent 57.33px 69.33px);outline:1px dashed var(--amber);opacity:.38}

/* selection, guides */
.sel{position:absolute;z-index:6;box-shadow:0 0 0 1.5px var(--ink)}
.hd{position:absolute;width:9px;height:9px;background:var(--paper);box-shadow:0 0 0 1.5px var(--ink)}
.hd::after{content:"";position:absolute;inset:-17px}
.hd.nw{left:-5px;top:-5px}.hd.ne{right:-5px;top:-5px}.hd.sw{left:-5px;bottom:-5px}.hd.se{right:-5px;bottom:-5px}
.rot{position:absolute;right:-34px;top:-12px;width:22px;height:22px;border-radius:50%;display:grid;place-items:center;background:var(--paper);color:var(--ink);box-shadow:0 0 0 1.5px var(--ink)}
.abar{display:flex;margin-inline-start:auto;align-items:center;gap:1px;height:30px;padding:0 4px 0 11px;border-radius:8px;background:var(--inv);color:var(--inv-ink);white-space:nowrap;box-shadow:0 6px 14px -6px rgb(0 0 0/.4)}
.abar b{font:600 12.5px var(--f-ui);color:inherit;padding-inline-end:9px;margin-inline-end:3px;border-inline-end:1px solid color-mix(in oklab,var(--inv-ink) 28%,transparent)}
.abar .a{width:30px;height:28px;display:grid;place-items:center;border-radius:5px;opacity:.9}
.abar .a.del{color:color-mix(in oklab,var(--danger) 55%,var(--inv-ink))}
.gd{position:absolute;z-index:5;background:var(--amber);pointer-events:none}
.gd-v{top:0;bottom:0;width:1px}.gd-h{height:1px}
.gd em{position:absolute;font:600 10.5px var(--f-ui);font-style:normal;color:var(--on-route);background:var(--amber-ink);padding:2px 6px;border-radius:3px;white-space:nowrap}
.gd-v em{bottom:8px;left:5px}.gd-h em{right:0;top:5px}

/* ---- paper and what sits on it ---- */
.page{background:var(--grain),var(--paper);color:var(--ink);font-family:var(--f-serif)}
.run-head{position:absolute;left:44px;right:44px;top:24px;padding-bottom:7px;border-bottom:1px solid var(--line);font:500 11.5px var(--f-num);letter-spacing:.06em;color:var(--ink-3)}
.side-r .run-head{text-align:end}
.folio{position:absolute;bottom:22px;font:500 11.5px var(--f-num);letter-spacing:.06em;color:var(--ink-3);font-variant-numeric:tabular-nums}
.side-l .folio{left:44px}.side-r .folio{right:44px}
.el-title .t-no{display:block;font:500 13px var(--f-num);letter-spacing:.06em;color:var(--route-ink)}
.el-title h2{font:300 52px/1 var(--f-serif);letter-spacing:-.03em;margin-top:4px;white-space:nowrap}
.el-title .t-dates{display:inline-block;margin-top:12px;font:500 13.5px var(--f-num);letter-spacing:.04em;color:var(--ink-2)}
.el-title .t-sub{display:inline-block;margin-inline-start:12px;font:italic 300 15px var(--f-serif);color:var(--ink-3)}
.el-head{display:grid;grid-template-columns:1fr auto;align-items:end;column-gap:12px}
.el-head .h-day{grid-column:1/-1;font:600 12.5px/14px var(--f-num);letter-spacing:.06em;color:var(--route-ink)}
.el-head h3{font:400 32px/36px var(--f-serif);letter-spacing:-.02em;white-space:nowrap}
.el-head .h-date{font:italic 300 14px/28px var(--f-serif);color:var(--ink-3)}
.el-head .h-up{position:absolute;right:0;top:0;display:inline-flex;align-items:center;gap:5px;height:20px;padding:0 7px;border-radius:4px;background:var(--amber-soft);color:var(--amber-ink);font:600 11.5px var(--f-num);letter-spacing:.05em}
.el-photo:has(.cap) .ph-box{height:calc(100% - 22px)}
.el-photo .cap{position:absolute;left:0;right:0;bottom:0;font:italic 400 12px/16px var(--f-serif);color:var(--ink-3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ph-box::after,.el-gallery .g::after,.fr::after,.el-map::after{content:"";position:absolute;inset:0;outline:1px solid rgb(0 0 0/.1);outline-offset:-1px;pointer-events:none}
.tape{display:none}
.el-gallery .g{position:absolute;overflow:hidden}
.el-gallery .g1{left:0;top:0;width:calc(66.6% - 4px);height:100%}
.el-gallery .g2{right:0;top:0;width:calc(33.4% - 4px);height:calc(50% - 4px)}
.el-gallery .g3{right:0;bottom:0;width:calc(33.4% - 4px);height:calc(50% - 4px)}
.strip{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);gap:8px;height:100%}.fr{position:relative;overflow:hidden}
.el-stamp{color:var(--stamp);opacity:.8}.el-stamp svg{display:block;width:100%;height:100%}
.el-sticker{color:var(--ink-2)}.el-sticker.k-sun{color:var(--amber)}.el-sticker svg{display:block;width:100%;height:100%}
.el-stats{border-block:1px solid var(--ink)}
.el-stats dl{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));height:100%;align-items:center}
.el-stats dl div{display:flex;align-items:baseline;gap:7px}
.el-stats dd{font:300 30px/1 var(--f-serif);letter-spacing:-.02em;font-variant-numeric:tabular-nums}
.el-stats dt{font:500 11.5px/1.15 var(--f-num);letter-spacing:.04em;color:var(--ink-3)}
.el-note{padding-inline-start:13px;border-inline-start:1px solid var(--line)}
.el-note p{font:400 14.5px/22px var(--f-serif);color:var(--ink);text-wrap:pretty;hyphens:auto}
.el-stops h4,.el-checklist h4{font:600 12px var(--f-num);letter-spacing:.06em;color:var(--ink-3);padding-bottom:6px;border-bottom:1px solid var(--ink)}
.el-stops li{display:grid;grid-template-columns:38px minmax(0,1fr);gap:4px;padding:6px 0;border-bottom:1px solid var(--line);font:400 13.5px/1.25 var(--f-serif)}
.el-stops time{font:500 12.5px/17px var(--f-num);color:var(--ink-3);font-variant-numeric:tabular-nums}
.el-stops .planned li{color:var(--ghost);font-style:italic;border-bottom-style:dashed}.el-stops .planned time{color:var(--ghost);font-style:normal}
.el-weather,.el-pin{display:flex;align-items:center;gap:9px}
.el-weather{border-top:1px solid var(--line)}
.el-weather .ic{color:var(--amber);width:20px;height:20px}.el-weather b{display:inline;font:400 20px/1 var(--f-serif);margin-inline-end:7px}
.el-weather div{display:flex;align-items:baseline;flex-wrap:wrap}
.el-weather span,.el-pin span{font:500 12px var(--f-num);letter-spacing:.03em;color:var(--ink-3);white-space:nowrap}
.el-weather:has(.ic[stroke-width]) b{font-size:20px}
.el-weather:has(svg[width="20"]) b{font:600 12.5px var(--f-num);letter-spacing:.05em;color:var(--ghost)}.el-weather:has(svg[width="20"]) .ic{color:var(--ghost)}
.el-pin .ic{color:var(--route)}.el-pin b{display:block;font:500 14px/1.2 var(--f-serif)}
.el-quote{display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;border-block:1px solid var(--line)}
.el-quote blockquote{font:italic 300 23px/1.2 var(--f-serif);letter-spacing:-.01em;text-wrap:balance}
.el-quote blockquote::before{content:"\\201C"}.el-quote blockquote::after{content:"\\201D"}
.el-quote cite{display:block;margin-top:6px;font:500 11.5px var(--f-num);font-style:normal;letter-spacing:.05em;color:var(--ink-3)}
.el-ticket{display:flex;background:var(--paper-2);box-shadow:inset 0 0 0 1px var(--line);border-radius:3px;color:var(--ink)}
.tk-main{flex:none;width:78%;padding:11px 16px;border-inline-end:1px dashed var(--ink-3)}
.tk-op{font:600 12px var(--f-num);letter-spacing:.07em;color:var(--route-ink)}
.tk-route{display:flex;align-items:center;gap:12px;margin:5px 0 7px}
.tk-route b{display:block;font:400 24px/1 var(--f-serif);letter-spacing:-.015em}.tk-route i{font:500 11.5px var(--f-num);font-style:normal;color:var(--ink-3);letter-spacing:.03em}
.tk-times{display:flex;gap:16px;font:500 12px var(--f-num);color:var(--ink-3);letter-spacing:.03em}.tk-times b{color:var(--ink);font-size:14px;font-variant-numeric:tabular-nums}
.tk-stub{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;font:500 11px var(--f-num);letter-spacing:.06em;color:var(--ink-3)}
.tk-stub b{font:400 23px/1.1 var(--f-serif);color:var(--ink);margin-bottom:3px}
.el-checklist li{display:flex;gap:9px;align-items:flex-start;padding:6px 0;border-bottom:1px solid var(--line);font:400 13.5px/18px var(--f-serif)}
.el-checklist li i{flex:none;width:13px;height:13px;margin-top:2.5px;border-radius:2px;box-shadow:inset 0 0 0 1.5px var(--ink-3);display:grid;place-items:center;color:var(--route-ink)}
.el-checklist li.done span{color:var(--ink-3)}
.el-divider{display:flex;align-items:center;gap:10px;color:var(--ink-3)}.el-divider i{flex:1;height:1px;background:var(--ink-3);opacity:.5}
.el-slot{border:1px dashed var(--ghost);display:grid;place-items:center;color:var(--ink-3)}
.slot-in{display:flex;flex-direction:column;align-items:center;gap:6px;font:500 13px var(--f-ui);text-align:center;padding:0 12px}.slot-in b{font-weight:600}
.el-slot.is-target{border:1.5px solid var(--amber);background:var(--amber-soft);color:var(--amber-ink)}
.el-slot.is-ghost{background:repeating-linear-gradient(135deg,transparent 0 9px,var(--line-soft) 9px 10px)}

/* ---- component boards ---- */
.ab-comp{display:flex;flex-wrap:wrap;gap:40px;align-items:center;justify-content:center;padding:44px 32px}
.stagebox{position:relative;flex:none}
.menu{position:absolute;z-index:8;min-width:204px;padding:5px;border-radius:10px;background:var(--pop);box-shadow:var(--shadow-pop);color:var(--ink)}
.menu h5{margin:0;padding:6px 9px 4px;font:600 12px var(--f-ui);color:var(--ink-3)}
.mi{display:flex;align-items:center;gap:10px;height:36px;padding:0 9px;border-radius:6px;font-weight:500;font-size:13px;white-space:nowrap}
.mi .ic{color:var(--ink-3)}.mi.on{background:var(--seg)}.mi.del{color:var(--danger-ink)}.mi.del .ic{color:var(--danger-ink)}.mi.del.on{background:var(--danger-soft)}
.mi small{margin-inline-start:auto;padding-inline-start:14px;color:var(--ink-3);font-size:11.5px}
.menu hr{border:0;height:1px;background:var(--line-soft);margin:4px}
.dialog{flex:none;width:400px;padding:22px;border-radius:12px;background:var(--pop);box-shadow:var(--shadow-pop);color:var(--ink)}
.dialog h4{font:400 25px/1.15 var(--f-serif);letter-spacing:-.015em;margin:0 0 8px}
.dialog p{font-size:14px;line-height:1.5;color:var(--ink-2)}
.dialog table{width:100%;margin-top:14px;border-collapse:collapse;font-size:13px}
.dialog th{text-align:start;font:600 12px var(--f-num);letter-spacing:.05em;color:var(--ink-3);padding:0 0 6px;border-bottom:1px solid var(--ink)}
.dialog td{padding:7px 0;border-bottom:1px solid var(--line);vertical-align:top}
.dialog td+td,.dialog th+th{padding-inline-start:16px}
.dialog .gone{color:var(--danger-ink)}.dialog .kept{color:var(--route-ink)}
.dialog .row{display:flex;justify-content:flex-end;gap:8px;margin-top:18px}
.dialog .btn{height:38px;padding:0 16px}
.fill{flex:none;width:800px;max-width:100%;padding:24px 26px 20px;border-radius:12px;background:var(--pop);box-shadow:var(--shadow-pop);color:var(--ink)}
.fill .ey{font:600 13px var(--f-num);letter-spacing:.05em;color:var(--route-ink)}
.fill h4{font:400 28px/1.15 var(--f-serif);letter-spacing:-.02em;margin:0 0 4px}
.fill>p{font-size:14px;color:var(--ink-2);max-width:60ch}
.mtab{margin-top:16px;display:grid;grid-template-columns:minmax(0,1fr) 108px 108px;border-top:1px solid var(--ink)}
.mtab .th{padding:8px 0 7px;font:600 12px var(--f-num);letter-spacing:.05em;color:var(--ink-3);border-bottom:1px solid var(--line)}
.mtab .th.c,.mtab .c{text-align:center;justify-content:center}
.mrow{display:contents}
.mrow>*{padding:13px 0;border-bottom:1px solid var(--line);display:flex;align-items:center}
.mrow .who{flex-direction:column;gap:5px;font:500 11.5px var(--f-num);letter-spacing:.03em;color:var(--ink-3)}
.mrow .dot{width:14px;height:14px;border-radius:50%;box-shadow:inset 0 0 0 2px var(--ghost)}
.mrow .dot.full{background:var(--route);box-shadow:none}
.mrow .dot.half{background:linear-gradient(90deg,var(--route) 50%,transparent 50%);box-shadow:inset 0 0 0 2px var(--route)}
.mrow .lead{gap:14px;align-items:flex-start;padding-inline-end:20px}
.mrow .rad{flex:none;width:18px;height:18px;margin-top:3px;border-radius:50%;box-shadow:inset 0 0 0 1.5px var(--ink-3)}
.mrow.on .rad{box-shadow:inset 0 0 0 5.5px var(--route)}
.mrow.on>*{background:var(--route-soft)}
.mrow.on .lead{padding-inline-start:10px;margin-inline-start:-10px;border-radius:8px 0 0 8px}
.mrow b{display:flex;align-items:center;gap:7px;font:500 19px/1.2 var(--f-serif)}
.mrow .ln{display:block;font-size:13.5px;line-height:1.45;color:var(--ink-2);margin-top:2px;max-width:52ch}
.rules{margin-top:14px;display:grid;gap:5px;font-size:12.5px;color:var(--ink-2)}
.rules li{display:flex;gap:8px;align-items:flex-start}.rules .ic{color:var(--route-ink);margin-top:1px}
.fill .foot{display:flex;align-items:center;gap:12px;margin-top:16px;padding-top:14px;border-top:1px solid var(--line);font-size:13px;color:var(--ink-3)}.fill .foot .btn{margin-inline-start:auto}
.banner{display:inline-flex;align-items:center;gap:9px;height:36px;padding:0 13px;border-radius:8px;background:var(--amber-soft);font-size:13px;font-weight:500;color:var(--canvas-ink);white-space:nowrap}
.banner .ic{color:var(--amber-ink)}.banner b{font-weight:600}
.banner.plain{background:none;box-shadow:inset 0 0 0 1px var(--line)}.banner.plain .ic{color:var(--canvas-muted)}
.up-col{display:flex;flex-direction:column;align-items:center;gap:22px;width:100%}
.up-row{display:flex;flex-wrap:wrap;justify-content:center;gap:10px}
.groups{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:0;margin-top:20px;border-top:1px solid var(--canvas-ink)}
.grp{padding:14px 20px 10px 0}.grp+.grp{padding-inline-start:20px;border-inline-start:1px solid var(--line)}
.grp h5{margin:0;font:500 18px var(--f-serif)}
.grp p{font-size:12.5px;color:var(--canvas-muted);margin:0 0 8px}
.grp .tl{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0 8px}.grp .tile{padding:0;height:34px;color:var(--canvas-ink)}
@media (max-width:760px){.groups{grid-template-columns:minmax(0,1fr)}.grp+.grp{padding-inline-start:0;border-inline-start:0;border-top:1px solid var(--line)}}

/* ---- phone ---- */
.phone{border-radius:38px;background:var(--canvas);box-shadow:0 0 0 1px var(--line),0 0 0 9px var(--bezel,#11181D),0 0 0 10px var(--line),0 30px 50px -24px rgb(21 34 43/.5);margin:10px;color:var(--canvas-ink);font:13px/1.4 var(--f-ui)}
.p-status{height:40px;display:flex;align-items:flex-end;justify-content:space-between;padding:0 30px 6px;font-weight:600;font-size:14px}
.p-status i{width:24px;height:11px;border-radius:3px;box-shadow:inset 0 0 0 1.5px currentColor;opacity:.7}
.p-head{height:52px;display:flex;align-items:center;gap:8px;padding:0 12px 0 6px}
.p-head .tt2{flex:1;min-width:0}.p-head .tt2 b{display:block;font:500 17px/1.15 var(--f-serif);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.p-head .tt2 small{display:block;font-size:12px;color:var(--canvas-muted);white-space:nowrap}
.p-head .ib{width:40px;height:40px;display:grid;place-items:center;border-radius:8px}
.p-bar{position:absolute;left:0;right:0;bottom:0;height:98px;padding:8px 14px 34px;display:flex;align-items:center;gap:6px;background:var(--panel);box-shadow:0 -1px 0 var(--line-soft)}
.p-bar .tb{display:flex;flex-direction:column;align-items:center;gap:3px;width:68px;font-size:11px;font-weight:600;color:var(--ink-2)}
.fab{margin-inline-start:auto;display:inline-flex;align-items:center;gap:8px;height:44px;padding:0 16px 0 12px;border-radius:10px;background:var(--route);color:var(--on-route);font-weight:600;font-size:14px}
.home{position:absolute;left:50%;bottom:8px;width:134px;height:5px;margin-left:-67px;border-radius:3px;background:var(--canvas-ink);opacity:.35;z-index:9}
.peek{position:absolute;width:358px;background:var(--paper);box-shadow:var(--shadow-flat);opacity:.9}
.sheet-b{position:absolute;left:0;right:0;bottom:0;padding-bottom:34px;border-radius:14px 14px 0 0;background:var(--panel);box-shadow:0 0 0 1px var(--line),0 -12px 28px -14px rgb(21 34 43/.35);color:var(--ink)}
.grab{display:block;width:36px;height:4px;border-radius:2px;background:var(--ghost);margin:8px auto 2px}
.stabs{display:flex;padding:0 14px;border-bottom:1px solid var(--line-soft)}
.stabs span{display:inline-flex;align-items:center;height:40px;margin-inline-end:18px;font-weight:600;font-size:13.5px;color:var(--ink-3);white-space:nowrap}
.stabs .on{color:var(--ink);box-shadow:inset 0 -2px 0 var(--route)}
.sgrid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));padding:6px 8px 2px}
.sgrid .tile{flex-direction:column;justify-content:center;gap:5px;height:62px;padding:0;font-size:11.5px;font-weight:600;color:var(--ink-2)}
.ctx{display:flex;align-items:center;gap:2px;padding:2px 8px 6px 16px;border-bottom:1px solid var(--line-soft)}
.ctx b{flex:1;font:500 18px var(--f-serif)}
.ctx .a{width:44px;height:44px;display:grid;place-items:center;border-radius:8px;color:var(--ink-2)}.ctx .a.del{color:var(--danger-ink)}
.opt{display:flex;align-items:center;gap:8px;padding:10px 16px 4px;font-size:12.5px;color:var(--ink-3)}
.opt .ch{display:inline-flex;align-items:center;height:34px;padding:0 12px;border-radius:8px;font-weight:600;font-size:13px;color:var(--ink-2);box-shadow:inset 0 0 0 1px var(--line)}
.opt .ch.on{background:var(--route-soft);color:var(--route-ink);box-shadow:inset 0 0 0 1.5px var(--route)}
.opt .lb{width:58px;flex:none}
`;

/* ---------- pieces ---------- */
const appbar = () => `<div class="appbar"><span class="wm">Wegmarkerl</span><nav><span>Trips</span><span>Atlas</span><span class="on">Journal</span><span>Packing</span></nav><span class="av">AL</span></div>`;
const curl = `<span class="curl"><i></i></span>`;
const book = ({ x, y, L, R, single = false, curled = true }) => `
<div class="book" style="left:${x}px;top:${y}px">${single ? '' : `<div class="leaf leaf-l">${L}</div>`}<div class="leaf leaf-r">${R}${curled ? curl : ''}</div></div>`;

const STOPS = ['Opener', 'Day 1', 'Day 2', 'Day 3', 'Day 4', 'Day 5', 'Day 6', 'Day 7'];
const route = ({ x, y, w, cur, today = 3, upFrom = 4, short = false, ends = true, adds = [] }) => `
<div class="route" style="left:${x}px;top:${y}px;width:${w}px">
  ${ends ? `<span class="end">${ic('left', 15)}Lake Garda</span>` : ''}
  <ol class="rt">${STOPS.map((n, i) => {
    const c = cur.includes(i);
    return `<li class="${[c ? 'cur' : '', c && i === cur[0] ? 'c1' : '', c && i === cur[cur.length - 1] ? 'c2' : '', i === today ? 'today' : '', i >= upFrom ? 'up' : ''].filter(Boolean).join(' ')}"><i></i>${short ? (i === 0 ? ic('map', 12).replace('class="ic"', 'class="ic" style="margin:1px auto 0"') : i) : n}${adds.includes(i) ? `<button type="button" class="addpg${i === adds[0] ? ' on' : ''}" style="left:100%;top:-3px;margin-left:-12px" aria-label="Add a page after ${n}">${ic('plus', 14)}</button>` : ''}</li>`;
  }).join('')}</ol>
  ${ends ? `<span class="end">Dolomites${ic('right', 15)}</span>` : ''}
</div>`;

const sel = (s, [, x, y, w, h], label, withBar = true) => `
<div class="sel" style="left:${(x * s).toFixed(1)}px;top:${(y * s).toFixed(1)}px;width:${(w * s).toFixed(1)}px;height:${(h * s).toFixed(1)}px">
  <i class="hd nw"></i><i class="hd ne"></i><i class="hd sw"></i><i class="hd se"></i><span class="rot">${ic('rotate', 12)}</span>
</div>`;
const guides = (s, [, x, y, , h] = P.day2[1]) => `<i class="gd gd-v" style="left:${(x * s).toFixed(1)}px"><em>Left margin</em></i><i class="gd gd-h" style="top:${((y + h) * s).toFixed(1)}px;left:${(x * s).toFixed(1)}px;width:${(404 * s).toFixed(1)}px"><em>Bottom of Stops</em></i>`;

const ABAR = `<div class="abar" role="toolbar" aria-label="Selected photo"><b>Photo</b><span class="a" title="Replace photo">${ic('swap', 16)}</span><span class="a" title="Style">${ic('sliders', 16)}</span><span class="a" title="Bring forward">${ic('layers', 16)}</span><span class="a" title="Duplicate">${ic('copy', 16)}</span><span class="a del" title="Delete">${ic('trash', 16)}</span></div>`;
const pchip = (no, title, state, you, menuOn = false, bar = false) =>
  `<div class="pchip"><span class="no">${no}</span><b>${title}</b><span class="by${you ? ' you' : ''}">${ic(you ? 'pencil' : 'wand', 12)}${state}</span><button type="button" class="mini${menuOn ? ' on' : ''}" aria-label="Page options">${ic('more', 16)}</button>${bar ? ABAR : ''}</div>`;

const bookbar = (mode, right) => `
<div class="bookbar">
  <div class="crumb"><b>Journal</b><span>Lisbon &amp; Porto, chapter 4 of 9</span></div>
  <div class="seg" role="group" aria-label="Mode"><span class="${mode === 'read' ? 'on' : ''}">${ic('book', 15)}Read</span><span class="${mode === 'design' ? 'on' : ''}">${ic('pencil', 15)}Design</span></div>
  <div class="acts">${right}</div>
</div>`;

const TOC = `
<aside class="toc"><h6>Contents</h6><ol>
  <li><span class="n">1</span><span class="t">Vienna weekend</span><span class="ld"></span><span class="p">4</span></li>
  <li><span class="n">2</span><span class="t">Salzburg</span><span class="ld"></span><span class="p">8</span></li>
  <li><span class="n">3</span><span class="t">Lake Garda</span><span class="ld"></span><span class="p">10</span></li>
  <li class="open"><span class="n">4</span><span class="t">Lisbon &amp; Porto</span><span class="ld"></span><span class="p">12</span></li>
  <ol class="sub">
    <li class="here"><span class="t">Opener</span><span class="ld"></span><span class="p">12</span></li>
    <li class="here"><span class="t">Day 1, Alfama</span><span class="ld"></span><span class="p">13</span></li>
    <li><span class="t">Day 2, Belém</span><span class="ld"></span><span class="p">14</span></li>
    <li class="today"><span class="t">Day 3, Sintra</span><span class="ld"></span><span class="p">15</span></li>
    <li class="up"><span class="t">Day 4, Train to Porto</span><span class="ld"></span><span class="p">16</span></li>
    <li class="up"><span class="t">3 more upcoming days</span><span class="ld"></span><span class="p">17</span></li>
  </ol>
  <li><span class="n">5</span><span class="t">Dolomites</span><span class="ld"></span><span class="p">24</span></li>
  <li><span class="n">6</span><span class="t">Kyoto</span><span class="ld"></span><span class="p">42</span></li>
</ol><span class="all">All 9 chapters${ic('right', 14)}</span></aside>`;

const S = 0.8, BX = 330, BY = 86;

/* ---------- a. read ---------- */
const readBoard = () => `${appbar()}
<div class="work">
  ${bookbar('read', `<button type="button" class="btn btn-primary">${ic('plus', 16)}Add to today</button><button type="button" class="btn btn-quiet">${ic('share', 16)}Share</button><button type="button" class="btn btn-quiet btn-icon" aria-label="Chapter settings">${ic('sliders', 17)}</button>`)}
  ${TOC}
  ${book({ x: BX, y: BY, L: page(P.opener, { s: S, folio: '12', side: 'l', head: 'Lisbon &amp; Porto' }), R: page(P.day1, { s: S, folio: '13', side: 'r', head: 'Day 1' }) })}
  <div class="qa" style="right:24px;top:50px"><span class="d">Today, Tue 5 May</span><b>Add to Day 3, Sintra</b><div class="row"><button type="button" class="pb">${ic('pencil', 18)}Write a note</button><button type="button" class="pb">${ic('camera', 18)}Add photos</button></div><small>Lands on today's page. You keep reading.</small></div>
  ${route({ x: BX - 40, y: BY + 664 * S + 22, w: 2 * 492 * S + 80, cur: [0, 1] })}
</div>`;

/* ---------- b. design ---------- */
const editBoard = () => {
  const pw = 492 * S;
  return `${appbar()}
<div class="work">
  ${bookbar('design', `<button type="button" class="btn btn-quiet btn-icon" aria-label="Undo">${ic('undo', 17)}</button><button type="button" class="btn btn-quiet btn-icon" aria-label="Redo" style="opacity:.45">${ic('redo', 17)}</button><button type="button" class="btn btn-primary">${ic('check', 16)}Done</button>`)}
  <div class="rail">${GROUPS.map((g, i) => `<span class="rb${i === 0 ? ' on' : ''}">${ic(g.icon, 20)}${g.label.replace('From the trip', 'Trip')}</span>`).join('')}</div>
  <div class="tools"><h6>Layouts</h6><p>For page 15, Day 3. Your content moves into the new slots.</p><div class="lays">${layoutThumb(LAYOUT_DAY3, true)}${LAYOUTS.map((l) => layoutThumb(l)).join('')}</div></div>
  <div class="spread" style="left:${BX}px;top:${BY - 34}px">
    <div class="pcol l">${pchip(14, 'Day 2', 'By you', true, false, true)}${page(P.day2, { s: S, folio: '14', side: 'l', head: 'Lisbon &amp; Porto', cls: 'gridded', overlay: guides(S) + sel(S, P.day2[1], 'Photo') }).replace('class="page side-l"', 'class="page side-l show-grid"')}</div>
    <div class="pcol r">${pchip(15, 'Day 3, Sintra', 'Empty, pick a layout', false)}${page(P.day3slots, { s: S, folio: '15', side: 'r', head: 'Day 3' })}</div>
  </div>
  <button type="button" class="addpg" style="left:${BX + pw - 12}px;top:${BY - 34}px" aria-label="Add a page between 14 and 15">${ic('plus', 14)}</button>
  <button type="button" class="addpg" style="left:${BX + 2 * pw + 10}px;top:${BY - 34}px" aria-label="Add a page after 15">${ic('plus', 14)}</button>
  <button type="button" class="sq" style="position:absolute;left:${BX + 2 * pw + 8}px;top:${BY + 250}px" aria-label="Next pages">${ic('right', 17)}</button>
  <button type="button" class="sq" style="position:absolute;left:${BX - 40}px;top:${BY + 250}px" aria-label="Previous pages">${ic('left', 17)}</button>
  ${route({ x: BX - 40, y: BY + 664 * S + 22, w: 2 * pw + 80, cur: [2, 3] })}
</div>`;
};

/* ---------- c. pages in the book ---------- */
const pagesBoard = () => {
  const s = 0.44, pw = 492 * s, phh = 664 * s;
  return `
<div class="stagebox" style="width:${2 * pw + 236}px;height:${phh + 190}px">
  <div class="spread" style="left:0;top:0">
    <div class="pcol l">${pchip(14, 'Day 2', 'By you', true)}${page(P.day2.map((e) => (e[7] ? [...e.slice(0, 7), ''] : e)), { s, side: 'l', head: 'Lisbon &amp; Porto' })}</div>
    <div class="pcol r">${pchip(15, 'Day 3', 'Autopilot', false, true)}${page(P.day3, { s, side: 'r', head: 'Day 3' })}</div>
  </div>
  <button type="button" class="addpg on" style="left:${pw - 12}px;top:5px" aria-label="Add a page between 14 and 15">${ic('plus', 14)}</button>
  <div class="menu" style="left:${pw - 102}px;top:${34 + phh + 14}px">
    <h5>New page between 14 and 15</h5>
    <div class="mi on">${ic('grid', 17)}Pick a layout</div>
    <div class="mi">${ic('note', 17)}Blank page</div>
  </div>
  <i style="position:absolute;left:${pw}px;top:30px;height:${phh + 18}px;border-left:1px dashed var(--route)"></i>
  <div class="menu" style="left:${2 * pw + 14}px;top:0">
    <div class="mi">${ic('grid', 17)}Change layout</div>
    <div class="mi">${ic('wand', 17)}Arrange again<small>Autopilot</small></div>
    <div class="mi">${ic('copy', 17)}Duplicate page</div>
    <div class="mi">${ic('swap', 17)}Move earlier or later</div>
    <hr>
    <div class="mi del on">${ic('trash', 17)}Delete page…</div>
  </div>
</div>
<div class="dialog" role="alertdialog" aria-labelledby="b-del-t">
  <h4 id="b-del-t">Delete page 15?</h4>
  <p>Day 3, Sintra will be removed from the book. A deleted day page does not come back on its own.</p>
  <table><thead><tr><th>Deleted with the page</th><th>Stays in your trip</th></tr></thead>
  <tbody><tr><td class="gone">1 quote</td><td class="kept">3 photos</td></tr><tr><td class="gone">1 sticker</td><td class="kept">3 stops</td></tr><tr><td class="gone">The arrangement</td><td class="kept">Weather</td></tr></tbody></table>
  <div class="row"><button type="button" class="btn btn-quiet">Keep page</button><button type="button" class="btn btn-danger">Delete page</button></div>
</div>`;
};

/* ---------- d. fill mode ---------- */
const WHO = { auto: ['full', 'full'], assist: ['full', 'half'], manual: ['', ''] };
const WHO_TXT = { full: 'The book', half: 'Suggested, you pick', '': 'You' };
const fillBoard = () => `
<div class="fill">
  <span class="ey">Chapter settings, Lisbon &amp; Porto</span>
  <h4>Fill mode</h4>
  <p>Decide how much the book does on its own in this chapter. You can change it at any time.</p>
  <div class="mtab" role="radiogroup" aria-label="Fill mode">
    <span class="th">Mode</span><span class="th c">Content</span><span class="th c">Arrangement</span>
    ${FILL_MODES.map((m) => `<div class="mrow${m.id === 'assist' ? ' on' : ''}" role="radio" aria-checked="${m.id === 'assist'}">
      <div class="lead"><span class="rad"></span><span><b>${m.name}</b><span class="ln">${m.body}</span></span></div>
      ${WHO[m.id].map((w) => `<div class="who c"><span class="dot ${w}"></span>${WHO_TXT[w]}</div>`).join('')}
    </div>`).join('')}
  </div>
  <ul class="rules">${FILL_RULES.map((r) => `<li>${ic('check', 15)}<span>${r}</span></li>`).join('')}</ul>
  <div class="foot"><span>Changing the mode affects the 5 pages you have not arranged yet. The other 4 stay as they are.</span><button type="button" class="btn btn-primary">Done</button></div>
</div>`;

/* ---------- e. upcoming ---------- */
const upcomingBoard = () => {
  const s = 0.62;
  return `<div class="up-col">
  <div class="up-row"><span class="banner">${ic('clock', 16)}<span><b>Lisbon &amp; Porto starts in 12 days.</b> These day pages are drafts you can decorate now.</span></span><span class="banner plain">${ic('eyeoff', 16)}Share links skip upcoming days</span></div>
  <div class="stagebox" style="width:${2 * 492 * s + 8}px;height:${664 * s + 70}px">${book({ x: 0, y: 0, L: page(P.up3, { s, folio: '15', side: 'l', head: 'Lisbon &amp; Porto' }), R: page(P.up4, { s, folio: '16', side: 'r', head: 'Day 4' }) })}${route({ x: 0, y: 664 * s + 22, w: 2 * 492 * s, cur: [3, 4], today: -1, upFrom: 1, ends: false })}</div>
</div>`;
};

/* ---------- f. phone ---------- */
const PS = 358 / 492;
const pStatus = `<div class="p-status"><span>9:41</span><i></i></div>`;
const phoneRead = () => `
<div class="phone">${pStatus}
  <div class="p-head"><span class="ib">${ic('left', 20)}</span><div class="tt2"><b>Lisbon &amp; Porto</b><small>Day 3 of 7, today</small></div><button type="button" class="btn btn-quiet">${ic('pencil', 15)}Design</button></div>
  ${book({ x: 14, y: 100, single: true, R: page(P.day3, { s: PS, folio: '15', side: 'r', head: 'Day 3' }) })}
  ${route({ x: 14, y: 608, w: 362, cur: [3], short: true, ends: false })}
  <div style="position:absolute;left:0;right:0;top:662px;text-align:center;font:500 12px var(--f-num);letter-spacing:.04em;color:var(--canvas-muted)">Page 15 of 86</div>
  <div class="p-bar"><span class="tb">${ic('list', 20)}Contents</span><span class="tb">${ic('book', 20)}Chapters</span><button type="button" class="fab">${ic('plus', 18)}Add to today</button></div>
  <i class="home"></i>
</div>`;

const phoneEdit = (selected) => {
  const top = 98;
  const plain = P.day2.map((e) => (e[7] === 'is-sel' ? [...e.slice(0, 7), ''] : e));
  return `
<div class="phone">${pStatus}
  <div class="p-head"><button type="button" class="btn btn-primary" style="margin-inline-start:8px">Done</button><div class="tt2" style="padding-inline-start:6px"><b>Day 2, Belém</b><small>page 14</small></div><span class="ib">${ic('undo', 19)}</span><span class="ib" style="opacity:.4">${ic('redo', 19)}</span><span class="ib">${ic('more', 20)}</span></div>
  <i class="peek" style="left:${16 - 358 - 8}px;top:${top}px;height:483px"></i>
  <i class="peek" style="left:${16 + 358 + 8}px;top:${top}px;height:483px"></i>
  <div class="spread" style="left:16px;top:${top}px"><div class="pcol">${selected ? page(P.day2, { s: PS, folio: '14', side: 'l', head: 'Lisbon &amp; Porto', overlay: guides(PS) + sel(PS, P.day2[1], 'Photo', false) }).replace('class="page side-l"', 'class="page side-l show-grid"') : page(plain, { s: PS, folio: '14', side: 'l', head: 'Lisbon &amp; Porto' })}</div></div>
  ${route({ x: 14, y: top + 483 + 12, w: 362, cur: [2], short: true, ends: false, adds: [2] })}
  ${selected
    ? `<div class="sheet-b"><i class="grab"></i>
        <div class="ctx"><b>Photo</b><span class="a" title="Replace">${ic('swap', 20)}</span><span class="a" title="Straighten">${ic('rotate', 20)}</span><span class="a" title="Bring forward">${ic('layers', 20)}</span><span class="a" title="Duplicate">${ic('copy', 20)}</span><span class="a del" title="Delete">${ic('trash', 20)}</span></div>
        <div class="opt"><span class="lb">Caption</span><span class="ch">Below</span><span class="ch on">None</span></div>
        <div class="opt" style="padding-bottom:8px"><span class="lb">Crop</span><span class="ch on">Fill</span><span class="ch">Fit</span><span class="ch">Square</span></div>
      </div>`
    : `<div class="sheet-b"><i class="grab"></i>
        <div class="stabs"><span>Layouts</span><span>Trip</span><span class="on">Memories</span><span>Decor</span></div>
        <div class="sgrid">${GROUPS[2].items.map(tile).join('')}</div>
      </div>`}
  <i class="home"></i>
</div>`;
};

/* ---------- document ---------- */
const sheet = (k, title, lede, inner, notes) => `
<section class="sheet" id="${k}">
  <div class="sheet-head"><div><span class="k">Sheet ${k}</span><h2>${title}</h2></div><p>${lede}</p></div>
  ${inner}
  ${notes ? `<ul class="notes">${notes.map((n) => `<li>${n}</li>`).join('')}</ul>` : ''}
</section>`;

export const buildB = () =>
  docShell({
    title: 'Journal book v2, direction B: Edition',
    search: 'Design sheets for direction B of the Wegmarkerl travel journal redesign, called Edition. Static mockups of a quiet, typeset travel book with a contents column and a route line for navigation: reading spread, design mode with a column grid and snap guides, adding and deleting pages, chapter fill modes, upcoming draft pages and phone screens, in light and dark.',
    fonts: 'https://fonts.googleapis.com/css2?family=Barlow+Semi+Condensed:wght@500;600&amp;family=Instrument+Sans:wght@400..700&amp;family=Spectral:ital,wght@0,300;0,400;0,500;0,600;1,300;1,400&amp;display=swap',
    css: CSS,
    body: `
<div class="doc">
  <div class="doc-top"><a class="back" href="index.html">${ic('left', 16)}All sheets</a><a class="other" href="direction-a.html">Compare with direction A</a><span class="sp"></span>${themeToggle()}</div>
  <header class="intro">
    <div><h1>Direction B: Edition</h1><p class="tag">A printed travel book. Typeset pages, tools kept in the margin.</p></div>
    <div><p>The pages look published: plates on a six-column grid, running heads, captions, a timetable for the stops. Around the book there is almost nothing. One margin column holds the contents while you read and the tools while you design, so the book never moves. Underneath runs a route line with one stop per page: solid where you have been, dashed where the trip has not happened yet.</p>
    <div class="type-row"><span><b style="font-family:var(--f-serif);font-weight:300">Spectral</b>titles and text on the page</span><span><b style="font-family:var(--f-num);font-weight:600">Barlow Semi Condensed</b>times, folios, labels</span><span><b style="font-family:var(--f-ui);font-weight:600">Instrument Sans</b>controls</span></div></div>
  </header>

  ${sheet('a', 'Reading on desktop', 'Contents on the left like the front of a book, the spread in the middle, the route line below. Quick add opens from one button.',
    fitAb(1200, readBoard(), 'ab-desk') +
    `<div class="pair"><figure><div class="force-light">${fitAb(1200, readBoard(), 'ab-desk')}</div><figcaption>Light</figcaption></figure><figure><div class="force-dark">${fitAb(1200, readBoard(), 'ab-desk')}</div><figcaption>Dark: slate paper, the route green lifts for contrast</figcaption></figure></div>`,
    ['<b>Still a physical book,</b> drawn finely: a hairline page stack that is thicker on the unread side, a soft spine shadow, light grain and a small lifted corner for the finger-following turn.',
     '<b>Contents is a real table of contents</b> with dotted leaders and page numbers. The open chapter lists its days; upcoming days are grey and italic.',
     '<b>The route line is the page strip.</b> Every stop is a page, the shaded pair is the open spread, the filled stop is today, dashed means upcoming.',
     '<b>Quick add</b> is the one green button. It names the day it will add to before you choose.'])}

  ${sheet('b', 'Designing on desktop', 'The contents column turns into the tool column. The book stays exactly where it was, at the same size.',
    fitAb(1200, editBoard(), 'ab-desk') +
    `<div class="groups">${GROUPS.slice(1).map((g) => `<div class="grp"><h5>${g.label}</h5><p>${g.hint}</p><div class="tl">${g.items.map(tile).join('')}</div></div>`).join('')}</div>`,
    ['<b>Layouts come first.</b> The rail opens on Layouts; the empty page shows its slots on the paper and the amber one is where a dragged photo will land.',
     '<b>Four rail entries hold all 15 element types</b> (listed above). Style options appear on the selected element, never in the tool column.',
     '<b>A six-column grid appears while you drag.</b> Amber lines name what you snapped to: margin, column, or the edge of a neighbour.',
     '<b>Turning pages works here:</b> arrows at the page edges, arrow keys, a swipe on empty paper, or a click on any stop of the route line.',
     '<b>Arranged by you</b> above the page means Autopilot and Assist will not touch it again.'])}

  ${sheet('c', 'Adding and deleting pages, in the book', 'Plus buttons sit in the row above the pages, exactly at the position where the new page will go. Delete is in the menu of each page.',
    fitAb(1200, pagesBoard(), 'ab-comp'),
    ['<b>The plus marks a position,</b> shown by the dashed line through the gutter. On phones the same plus sits on the route line.',
     '<b>The warning is a two-column list:</b> what goes with the page, what stays in the trip. No fear of losing photos.',
     '<b>Undo</b> brings the page back until you leave design mode.'])}

  ${sheet('d', 'How a chapter fills', 'One table answers the two questions that matter: who brings the content, who arranges it.',
    fitAb(1200, fillBoard(), 'ab-comp'),
    ['<b>Filled dot: the book does it.</b> Half: the book suggests, you pick. Empty: you do it. The same dots as on the route line.',
     '<b>The three promises</b> under the table hold in every mode.'])}

  ${sheet('e', 'Before the trip: upcoming pages', 'Each planned day has a draft page from the itinerary. The route line is dashed all the way because nothing has happened yet.',
    fitAb(1200, upcomingBoard(), 'ab-comp'),
    ['<b>Amber means upcoming,</b> everywhere: the label on the page, the banner, the dashed route.',
     '<b>Planned stops are set in grey italics;</b> they turn upright and dark when the day arrives. Photo areas are hatched placeholders.',
     '<b>Real things can go in now:</b> the booked ticket, a checklist, a note to self. Share links leave upcoming pages out.'])}

  ${sheet('f', 'Phone', 'One page at the fixed 492 by 664 ratio. The route line sits under the page as the swipe indicator, tools come up in a sheet.',
    `<div class="ab-row">
      <div class="phone-wrap">${phoneRead()}<p class="phone-cap"><b>Read</b>The route line shows where you are in the chapter and which days are still ahead. Quick add is the one green button.</p></div>
      <div class="phone-wrap">${phoneEdit(false)}<p class="phone-cap"><b>Design: add things</b>Neighbouring pages peek in at both edges. Swipe the paper or tap a stop to move; the plus on the line adds a page after this one.</p></div>
      <div class="phone-wrap">${phoneEdit(true)}<p class="phone-cap"><b>Design: something selected</b>The sheet switches to the selected item: actions on top, its few style options below. The column grid shows while you drag.</p></div>
    </div>`,
    ['<b>Touch rule:</b> tap selects, a second touch drags. Any swipe that does not start on the selected item turns the page.',
     '<b>The sheet respects the safe area</b> and has a grab handle; pulled up it shows the whole group.'])}
</div>`,
  });
