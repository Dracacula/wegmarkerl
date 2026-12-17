// Shared building blocks for the journal book v2 design sheets.
// Throwaway generator: `node _src/build.mjs` rewrites direction-a.html and direction-b.html.

export const PAGE_W = 492;
export const PAGE_H = 664;

/* ---------- icons (24 grid, 1.6 stroke, currentColor) ---------- */
const I = {
  grid: '<rect x="3" y="3" width="8" height="8" rx="1"/><rect x="13" y="3" width="8" height="5" rx="1"/><rect x="13" y="10" width="8" height="11" rx="1"/><rect x="3" y="13" width="8" height="8" rx="1"/>',
  map: '<path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2z"/><path d="M9 4v14M15 6v14"/>',
  stamp: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="5" stroke-dasharray="2 2.2"/>',
  stops: '<circle cx="6" cy="5" r="2"/><circle cx="6" cy="19" r="2"/><path d="M6 7v10M11 5h9M11 12h6M11 19h9"/>',
  gallery: '<rect x="3" y="3" width="12" height="12" rx="1"/><path d="M18 8h3v13H8v-3"/>',
  photo: '<rect x="3" y="4" width="18" height="16" rx="1.5"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="m4 17 5-5 4 4 3-2 4 4"/>',
  note: '<path d="M5 3h14v12l-6 6H5z"/><path d="M19 15h-6v6M8 8h8M8 12h5"/>',
  sticker: '<path d="M12 3a9 9 0 1 0 9 9c-5 0-9-4-9-9z"/><path d="M12 3c2 5 4 7 9 9"/>',
  stats: '<path d="M5 20V11M10.5 20V5M16 20v-6M21 20H3"/>',
  quote: '<path d="M5 17c2-1 3-3 3-5H5V7h5v5c0 3-2 5-5 5zM14 17c2-1 3-3 3-5h-3V7h5v5c0 3-2 5-5 5z"/>',
  ticket: '<path d="M3 8a2 2 0 0 0 0 4v5h18v-5a2 2 0 0 1 0-4V7H3z"/><path d="M14.5 7v10" stroke-dasharray="2 2"/>',
  weather: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4"/>',
  checklist: '<rect x="4" y="5" width="4" height="4" rx=".6"/><rect x="4" y="14" width="4" height="4" rx=".6"/><path d="M11 7h9M11 16h9"/>',
  pin: '<path d="M12 21s7-6.2 7-11a7 7 0 0 0-14 0c0 4.8 7 11 7 11z"/><circle cx="12" cy="10" r="2.5"/>',
  divider: '<path d="M3 12h6M15 12h6"/><path d="m12 9 3 3-3 3-3-3z"/>',
  strip: '<rect x="7" y="2" width="10" height="20" rx="1"/><path d="M9.5 5h5v4h-5zM9.5 10.5h5v4h-5zM9.5 16h5v3h-5z"/>',
  undo: '<path d="M8 6 4 10l4 4"/><path d="M4 10h10a5 5 0 0 1 0 10h-3"/>',
  redo: '<path d="m16 6 4 4-4 4"/><path d="M20 10H10a5 5 0 0 0 0 10h3"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/>',
  left: '<path d="m14 6-6 6 6 6"/>',
  right: '<path d="m10 6 6 6-6 6"/>',
  down: '<path d="m6 10 6 6 6-6"/>',
  sliders: '<path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.5"/><circle cx="8" cy="17" r="2.5"/>',
  share: '<path d="M12 15V4M8 8l4-4 4 4M5 13v6h14v-6"/>',
  more: '<circle cx="6" cy="12" r="1.3" fill="currentColor"/><circle cx="12" cy="12" r="1.3" fill="currentColor"/><circle cx="18" cy="12" r="1.3" fill="currentColor"/>',
  rotate: '<path d="M20 12a8 8 0 1 1-2.6-5.9"/><path d="M20 4v5h-5"/>',
  layers: '<path d="m12 4 9 5-9 5-9-5z"/><path d="m3 14 9 5 9-5"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="1.5"/><path d="M16 8V4H4v12h4"/>',
  swap: '<path d="M4 8h14l-3-3M20 16H6l3 3"/>',
  pencil: '<path d="m4 20 1-4L16 5l3 3L8 19z"/><path d="m14 7 3 3"/>',
  list: '<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1" fill="currentColor"/><circle cx="4.5" cy="12" r="1" fill="currentColor"/><circle cx="4.5" cy="18" r="1" fill="currentColor"/>',
  wand: '<path d="m5 19 9-9"/><path d="M15 4l1 2.2 2.2 1L16 8.2 15 10.4 14 8.2l-2.2-1 2.2-1zM19.5 13l.6 1.4 1.4.6-1.4.6-.6 1.4-.6-1.4-1.4-.6 1.4-.6z"/>',
  assist: '<path d="M12 3v3M12 18v3M3 12h3M18 12h3"/><circle cx="12" cy="12" r="4"/><path d="m10.5 12 1 1 2-2.2"/>',
  eyeoff: '<path d="M3 3l18 18M10.6 6.2A9.6 9.6 0 0 1 12 6c5 0 9 6 9 6a15 15 0 0 1-3 3.4M6.5 7.8C4.3 9.4 3 12 3 12s4 6 9 6c1.2 0 2.3-.3 3.3-.8"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4"/>',
  moon: '<path d="M20 14A8 8 0 0 1 10 4a8 8 0 1 0 10 10z"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3 2"/>',
  bookmark: '<path d="M7 3h10v18l-5-4-5 4z"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  book: '<path d="M12 6c-2-1.6-5-2-8-2v14c3 0 6 .4 8 2 2-1.6 5-2 8-2V4c-3 0-6 .4-8 2zM12 6v14"/>',
  swipe: '<path d="M4 12h16M8 8l-4 4 4 4M16 8l4 4-4 4"/>',
  camera: '<path d="M4 8h3l1.5-2h7L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
  warn: '<path d="M12 4 2.5 20h19z"/><path d="M12 10v5M12 17.5v.01"/>',
};
export const ic = (name, size = 18) =>
  `<svg class="ic" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${I[name] || ''}</svg>`;

/* ---------- textures (from frontend/src/theme/tokens.css) ---------- */
export const LINEN =
  `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16' viewBox='0 0 16 16'%3E%3Cg fill='none'%3E%3Cpath d='M0 2h16M0 6h16M0 10h16M0 14h16' stroke='%23FFFFFF' stroke-opacity='0.045' stroke-width='1'/%3E%3Cpath d='M2 0v16M6 0v16M10 0v16M14 0v16' stroke='%23000000' stroke-opacity='0.065' stroke-width='1'/%3E%3Cpath d='M0 4h8M8 12h8' stroke='%23FFFFFF' stroke-opacity='0.03' stroke-width='1'/%3E%3Cpath d='M4 0v8M12 8v8' stroke='%23000000' stroke-opacity='0.035' stroke-width='1'/%3E%3C/g%3E%3C/svg%3E")`;
export const GRAIN = (op = 0.05) =>
  `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='140' height='140' viewBox='0 0 140 140'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.82' numOctaves='3' stitchTiles='stitch'/%3E%3CfeColorMatrix type='saturate' values='0'/%3E%3C/filter%3E%3Crect width='140' height='140' filter='url(%23n)' opacity='${op}'/%3E%3C/svg%3E")`;

/* ---------- placeholder "photos": small flat scenes, drawn once, reused with <use> ---------- */
export const DEFS = `
<svg width="0" height="0" style="position:absolute" aria-hidden="true" focusable="false">
<defs>
  <linearGradient id="g-day" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8FBBD3"/><stop offset="1" stop-color="#EEDFC2"/></linearGradient>
  <linearGradient id="g-noon" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6FA9CC"/><stop offset="1" stop-color="#CFE3EA"/></linearGradient>
  <linearGradient id="g-dusk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#56658F"/><stop offset=".55" stop-color="#D98F74"/><stop offset="1" stop-color="#F3C98F"/></linearGradient>
  <linearGradient id="g-sea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2D7193"/><stop offset="1" stop-color="#69A9BF"/></linearGradient>
  <pattern id="p-tile" width="30" height="30" patternUnits="userSpaceOnUse"><rect width="30" height="30" fill="#F4F1E8"/><path d="M15 3 27 15 15 27 3 15z" fill="none" stroke="#2C5C9A" stroke-width="1.6"/><circle cx="15" cy="15" r="4.5" fill="#2C5C9A"/><circle cx="15" cy="15" r="1.8" fill="#E7B93F"/><path d="M0 0h6a6 6 0 0 1-6 6zM30 0v6a6 6 0 0 1-6-6zM0 30v-6a6 6 0 0 1 6 6zM30 30h-6a6 6 0 0 1 6-6z" fill="#5C8AC4"/><path d="M0 0h30v30H0z" fill="none" stroke="#D9D3C2" stroke-width=".6"/></pattern>
  <filter id="f-ink" x="-5%" y="-5%" width="110%" height="110%"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" seed="4" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="1.6"/></filter>

  <g id="sc-roofs"><rect width="120" height="90" fill="url(#g-day)"/><rect y="34" width="120" height="16" fill="#6C9CB4"/><rect y="32" width="120" height="3" fill="#8FA59A"/><rect x="57" y="18" width="7" height="26" fill="#F4EEE0"/><path d="M55.500 18l5-8 5 8z" fill="#B4532F"/>
    <rect x="0" y="50" width="27" height="40" fill="#F1E6D2"/><path d="M-3 50 13 39l16 11z" fill="#C2623D"/><rect x="27" y="57" width="22" height="33" fill="#EBD3BF"/><path d="M25 57 38 47l13 10z" fill="#B4532F"/>
    <rect x="49" y="48" width="21" height="42" fill="#F6EFE2"/><path d="M47 48 59.500 38 72 48z" fill="#CC6E45"/><rect x="70" y="59" width="26" height="31" fill="#DDE3DD"/><path d="M68 59 83 49l15 10z" fill="#BD5B36"/>
    <rect x="96" y="53" width="24" height="37" fill="#F3E2CF"/><path d="M94 53 108 44l14 9z" fill="#C7673F"/>
    <g fill="#55707C"><rect x="6" y="58" width="4" height="7"/><rect x="16" y="58" width="4" height="7"/><rect x="32" y="65" width="4" height="7"/><rect x="41" y="65" width="4" height="7"/><rect x="54" y="56" width="4" height="7"/><rect x="62" y="56" width="4" height="7"/><rect x="76" y="67" width="4" height="7"/><rect x="87" y="67" width="4" height="7"/><rect x="102" y="61" width="4" height="7"/><rect x="111" y="61" width="4" height="7"/></g><path d="M4 76h20M30 80h17" stroke="#fff" stroke-width=".7"/></g>

  <g id="sc-tower"><rect width="120" height="90" fill="url(#g-noon)"/><rect y="60" width="120" height="30" fill="url(#g-sea)"/><rect y="58" width="120" height="3" fill="#88A38F"/>
    <g fill="#E9DDC3"><rect x="30" y="48" width="34" height="16"/><rect x="50" y="22" width="20" height="42"/><rect x="47" y="34" width="26" height="4"/><rect x="48" y="18" width="4" height="6"/><rect x="58" y="16" width="4" height="8"/><rect x="68" y="18" width="4" height="6"/><rect x="28" y="44" width="5" height="6"/><rect x="38" y="44" width="5" height="6"/></g>
    <g fill="#B9A988"><rect x="57" y="27" width="6" height="5"/><rect x="57" y="42" width="6" height="8"/><rect x="36" y="54" width="4" height="5"/><rect x="45" y="54" width="4" height="5"/></g><path d="M30 68h36M36 73h26M44 78h14" stroke="#DDEAEC" stroke-width="1" opacity=".6"/><circle cx="98" cy="16" r="6" fill="#FBF3D8" opacity=".8"/></g>

  <g id="sc-tiles"><rect width="120" height="90" fill="url(#p-tile)"/></g>

  <g id="sc-pena"><rect width="120" height="90" fill="url(#g-noon)"/><path d="M0 62 28 44l22 10 26-16 44 22v30H0z" fill="#557F55"/><path d="M0 72 30 58l30 12 32-10 28 12v18H0z" fill="#3E6846"/>
    <rect x="42" y="32" width="26" height="22" fill="#E3B23B"/><rect x="40" y="29" width="30" height="4" fill="#C99A2B"/><circle cx="55" cy="29" r="6" fill="#E3B23B"/><rect x="70" y="20" width="12" height="34" fill="#BE4630"/><path d="M68 20h16v-4h-3v2h-3v-2h-4v2h-3v-2h-3z" fill="#A53A27"/><rect x="30" y="38" width="12" height="16" fill="#BE4630"/><path d="M29 38h14l-7-7z" fill="#8E3323"/>
    <g fill="#5A4636"><rect x="47" y="40" width="4" height="7"/><rect x="58" y="40" width="4" height="7"/><rect x="74" y="28" width="4" height="7"/></g><g fill="#2F5639"><circle cx="18" cy="62" r="7"/><circle cx="96" cy="60" r="8"/><circle cx="106" cy="66" r="6"/></g></g>

  <g id="sc-bridge"><rect width="120" height="90" fill="url(#g-dusk)"/><rect y="62" width="120" height="28" fill="#3B5878"/>
    <g><rect x="0" y="40" width="11" height="24" fill="#E9C7A6"/><rect x="11" y="46" width="9" height="18" fill="#C9664A"/><rect x="20" y="42" width="10" height="22" fill="#EAD9B8"/><rect x="92" y="44" width="10" height="20" fill="#D9A06A"/><rect x="102" y="38" width="9" height="26" fill="#EDE0C6"/><rect x="111" y="46" width="9" height="18" fill="#B9583E"/></g>
    <g stroke="#27323C" fill="none" stroke-linecap="round"><path d="M14 62Q60 6 106 62" stroke-width="2.4"/><path d="M0 30h120" stroke-width="2.2"/><path d="M8 62h104" stroke-width="1.8"/><path d="M30 30v15M42 30v8M54 30v4M66 30v4M78 30v8M90 30v15M24 52v10M36 42v20M48 36v26M60 34v28M72 36v26M84 42v20M96 52v10" stroke-width=".9"/></g>
    <path d="M20 70h30M60 76h36M34 82h22" stroke="#F3C98F" stroke-width="1" opacity=".55"/></g>

  <g id="sc-nata"><rect width="120" height="90" fill="#DCC7A6"/><path d="M0 0h120v20H0z" fill="#CDB691"/><circle cx="54" cy="50" r="31" fill="#FBFAF4"/><circle cx="54" cy="50" r="24" fill="none" stroke="#E4E0D3" stroke-width="1"/>
    <circle cx="54" cy="50" r="17" fill="#B8762B"/><circle cx="54" cy="50" r="13" fill="#E8AE3F"/><g fill="#7B4A1D"><circle cx="50" cy="46" r="3"/><circle cx="59" cy="53" r="2.4"/><circle cx="52" cy="56" r="1.6"/><circle cx="60" cy="45" r="1.4"/></g>
    <circle cx="104" cy="22" r="14" fill="#FBFAF4"/><circle cx="104" cy="22" r="10" fill="#4A2D1D"/><path d="M0 78h20l6 12H0z" fill="#2C5C9A" opacity=".8"/></g>

  <g id="sc-coast"><rect width="120" height="90" fill="url(#g-noon)"/><rect y="46" width="120" height="44" fill="url(#g-sea)"/><path d="M52 90 60 62l14-10 16-2 12-10h18v50z" fill="#B58A55"/><path d="M60 62l14-10 16-2 12-10h18v8l-14 4-12 10-16 2z" fill="#6F8D4F"/>
    <rect x="98" y="22" width="6" height="19" fill="#F6F2E8"/><rect x="97" y="18" width="8" height="5" fill="#BE4630"/><path d="M6 60h22M18 70h26M4 80h30M36 56h14" stroke="#E6F1F2" stroke-width="1" opacity=".7"/></g>

  <g id="sc-douro"><rect width="120" height="90" fill="url(#g-day)"/><path d="M0 40 40 26l30 10 50-14v68H0z" fill="#7C9A5A"/><path d="M0 52 46 40l40 10 34-8v48H0z" fill="#5F8349"/><path d="M0 90V66c30-10 50 6 78-2 18-5 30-8 42-6v32z" fill="#587F97"/>
    <g stroke="#48693A" stroke-width=".8" fill="none"><path d="M2 46c14-4 26-7 38-10M2 50c16-4 30-8 44-10M52 46c12 2 24 4 34 4M56 52c10 1 20 2 30 2"/></g><rect x="88" y="36" width="12" height="8" fill="#F4EEE0"/><path d="M86 36l8-5 8 5z" fill="#B4532F"/></g>

  <g id="sc-tram"><rect width="120" height="90" fill="#CFE0E6"/><path d="M0 0h34v90H0z" fill="#E7C4A2"/><path d="M86 0h34v90H86z" fill="#DCE5DF"/><path d="M34 90 52 30h16l18 60z" fill="#B9B2A4"/><g fill="#6A7F88"><rect x="6" y="10" width="8" height="12"/><rect x="20" y="10" width="8" height="12"/><rect x="6" y="32" width="8" height="12"/><rect x="20" y="32" width="8" height="12"/><rect x="92" y="12" width="8" height="12"/><rect x="106" y="12" width="8" height="12"/><rect x="92" y="36" width="8" height="12"/><rect x="106" y="36" width="8" height="12"/></g>
    <path d="M0 6h120" stroke="#3A4A52" stroke-width=".6"/><path d="M60 6v24" stroke="#3A4A52" stroke-width=".8"/>
    <rect x="40" y="30" width="40" height="40" rx="4" fill="#F0BE2A"/><rect x="40" y="30" width="40" height="8" rx="3" fill="#FBF6E6"/><rect x="44" y="41" width="14" height="12" rx="1" fill="#33464F"/><rect x="62" y="41" width="14" height="12" rx="1" fill="#33464F"/><rect x="40" y="58" width="40" height="5" fill="#FBF6E6"/><circle cx="60" cy="66" r="2.2" fill="#FFF7D6"/><text x="60" y="37" font-size="5.500" text-anchor="middle" font-family="sans-serif" font-weight="700" fill="#33464F">28</text><path d="M52 90l4-20M68 90l-4-20" stroke="#8D877B" stroke-width="1.2"/></g>

  <!-- map plate: Portugal's west coast, route Lisbon > Sintra > Porto > Pinhao -->
  <g id="plate-map">
    <rect x="-70" y="-10" width="440" height="250" fill="var(--plate-sea)"/>
    <path d="M104 0C100 14 108 26 112 38c2 14-2 26 0 40 1 14-8 26-12 38-4 10-12 18-20 26-8 4-20 6-24 12 4 6 14 6 22 8 6 4 14 2 18 8-4 8-10 14-8 26 2 10 8 16 10 34H370V-10H104z" fill="var(--plate-land)" stroke="var(--plate-coast)" stroke-width="1"/>
    <path d="M96 170c8-6 18-10 28-12-8 8-16 14-26 16z" fill="var(--plate-sea)" stroke="var(--plate-coast)" stroke-width=".8"/>
    <g fill="none" stroke="var(--plate-grid)" stroke-width=".6"><path d="M-70 58h440M-70 116h440M-70 174h440M0 -10v250M75 -10v250M150 -10v250M225 -10v250M300 -10v250"/></g>
    <g fill="none" stroke="var(--plate-river)" stroke-width="1.4" stroke-linecap="round"><path d="M112 42c20 2 36-8 56-4 16 3 30-4 44 0 20 4 40-6 88-2"/><path d="M122 158c26-6 50 2 76-6 30-8 60 0 102-10"/></g>
    <g fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="M92 160C80 156 72 154 62 152M62 152l-10 4" stroke="var(--plate-casing)" stroke-width="4.5"/><path d="M92 160c8-40 16-76 26-118" stroke="var(--plate-casing)" stroke-width="4.5"/><path d="M118 42c24-6 48-8 72-6" stroke="var(--plate-casing)" stroke-width="4.5"/>
      <path d="M92 160C80 156 72 154 62 152M62 152l-10 4" stroke="var(--plate-route)" stroke-width="2"/><path d="M92 160c8-40 16-76 26-118" stroke="var(--plate-route)" stroke-width="2"/><path d="M118 42c24-6 48-8 72-6" stroke="var(--plate-route)" stroke-width="2" stroke-dasharray="5 4"/></g>
    <g fill="var(--plate-casing)" stroke="var(--plate-route)" stroke-width="1.6"><circle cx="92" cy="160" r="4.5"/><circle cx="118" cy="42" r="4.5"/><circle cx="62" cy="152" r="3"/><circle cx="52" cy="156" r="3"/><circle cx="190" cy="36" r="3"/></g>
    <g font-family="'Barlow Semi Condensed','Arial Narrow',sans-serif" fill="var(--plate-ink)"><text x="102" y="176" font-size="12" font-weight="600">Lisboa</text><text x="128" y="56" font-size="12" font-weight="600">Porto</text><text x="48" y="143" font-size="9">Sintra</text><text x="14" y="168" font-size="9">Cabo da Roca</text><text x="196" y="30" font-size="9">Pinhão</text>
      <text x="24" y="96" font-size="9" letter-spacing="2.500" fill="var(--plate-muted)" font-style="italic">ATLANTIC</text><text x="206" y="70" font-size="8" fill="var(--plate-river-ink)" font-style="italic">Douro</text><text x="210" y="142" font-size="8" fill="var(--plate-river-ink)" font-style="italic">Tejo</text></g>
    <g stroke="var(--plate-ink)" fill="none" stroke-width="1"><path d="M228 208h50M228 205v6M253 206v4M278 205v6"/></g><text x="253" y="222" font-size="8" text-anchor="middle" font-family="'Barlow Semi Condensed','Arial Narrow',sans-serif" fill="var(--plate-ink)">100 km</text>
    <g transform="translate(266 32)" stroke="var(--plate-ink)" fill="none" stroke-width=".9"><circle r="11"/><path d="M0-15V15M-15 0H15"/><path d="M0-11 3 0 0 11-3 0z" fill="var(--plate-ink)"/></g>
  </g>

  <path id="stamp-arc" d="M60 60m-43 0a43 43 0 1 1 86 0a43 43 0 1 1-86 0"/>
  <g id="stamp-pt" fill="none" stroke="currentColor">
    <circle cx="60" cy="60" r="56" stroke-width="2.4"/><circle cx="60" cy="60" r="51" stroke-width=".9"/><circle cx="60" cy="60" r="33" stroke-width="1" stroke-dasharray="3 2.500"/>
    <text font-family="'Barlow Semi Condensed','Arial Narrow',sans-serif" font-size="11.500" font-weight="600" letter-spacing="2.200" fill="currentColor" stroke="none"><textPath href="#stamp-arc" startOffset="2%">PORTUGAL  ✦  LISBOA  ✦  ENTRADA  ✦</textPath></text>
    <text x="60" y="56" text-anchor="middle" font-family="'Barlow Semi Condensed','Arial Narrow',sans-serif" font-size="15" font-weight="600" fill="currentColor" stroke="none">03 MAY</text>
    <text x="60" y="72" text-anchor="middle" font-family="'Barlow Semi Condensed','Arial Narrow',sans-serif" font-size="12" letter-spacing="2" fill="currentColor" stroke="none">2026</text>
    <path d="M40 80h40" stroke-width="1"/>
  </g>
  <g id="st-compass" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"><circle cx="30" cy="30" r="26"/><circle cx="30" cy="30" r="20" stroke-dasharray="1.500 3"/><path d="M30 6 35 25 54 30 35 35 30 54 25 35 6 30 25 25z"/><path d="M30 6 30 54M6 30h48" stroke-width=".7"/><path d="M30 6 35 25 30 30z" fill="currentColor"/><path d="M30 54 25 35 30 30z" fill="currentColor"/></g>
  <g id="st-sun" fill="none" stroke="currentColor" stroke-width="1.600" stroke-linecap="round"><circle cx="30" cy="30" r="11" fill="currentColor" fill-opacity=".22"/><path d="M30 6v8M30 46v8M6 30h8M46 30h8M13 13l6 6M41 41l6 6M13 47l6-6M41 19l6-6"/></g>
</defs></svg>`.replace(/(\d)\.(\d)00\b/g, '$1.$2');

/* ---------- page elements ---------- */
const esc = (s) => s.replace(/&/g, '&amp;');
export const photoSvg = (scene) =>
  `<svg class="ph" viewBox="0 0 120 90" preserveAspectRatio="xMidYMid slice" role="img" aria-label="Photo placeholder"><use href="#sc-${scene}"/></svg>`;

export const el = {
  photo: ({ scene, cap, tape }) =>
    `${tape ? `<i class="tape tape-${tape}"></i>` : ''}<div class="ph-box">${photoSvg(scene)}</div>${cap ? `<span class="cap">${esc(cap)}</span>` : ''}`,
  gallery: ({ scenes }) => scenes.map((s, i) => `<div class="g g${i + 1}">${photoSvg(s)}</div>`).join(''),
  strip: ({ scenes }) => `<div class="strip">${scenes.map((s) => `<div class="fr">${photoSvg(s)}</div>`).join('')}</div>`,
  note: ({ title, text }) => `${title ? `<h4>${esc(title)}</h4>` : ''}<p>${esc(text)}</p>`,
  stops: ({ title, items, planned }) =>
    `${title ? `<h4>${esc(title)}</h4>` : ''}<ol class="${planned ? 'planned' : ''}">${items
      .map(([t, n]) => `<li><time>${t}</time><span>${esc(n)}</span></li>`)
      .join('')}</ol>`,
  map: ({ vb = '0 0 300 230' } = {}) => `<i class="tape tape-l"></i><i class="tape tape-r"></i><svg class="plate" viewBox="${vb}" preserveAspectRatio="xMidYMid slice" role="img" aria-label="Route map: Lisbon, Sintra, Porto, Pinhão"><use href="#plate-map"/></svg>`,
  stamp: () => `<svg viewBox="0 0 120 120" role="img" aria-label="Passport stamp Portugal, 3 May 2026"><use href="#stamp-pt"/></svg>`,
  stats: ({ items }) => `<dl>${items.map(([v, l]) => `<div><dd>${v}</dd><dt>${l}</dt></div>`).join('')}</dl>`,
  quote: ({ text, by }) => `<blockquote>${esc(text)}</blockquote>${by ? `<cite>${esc(by)}</cite>` : ''}`,
  ticket: () =>
    `<div class="tk-main"><span class="tk-op">CP Alfa Pendular 123</span><div class="tk-route"><span><b>Lisboa</b><i>Santa Apolónia</i></span><svg width="34" height="10" viewBox="0 0 34 10" fill="none" stroke="currentColor" stroke-width="1.2" aria-hidden="true"><path d="M0 5h32M28 1l4 4-4 4"/></svg><span><b>Porto</b><i>Campanhã</i></span></div><div class="tk-times"><span><b>09:39</b> dep.</span><span><b>12:34</b> arr.</span><span>Wed 6 May 2026</span></div></div><div class="tk-stub"><span>Coach</span><b>3</b><span>Seat</span><b>54</b></div>`,
  weather: ({ temp, text, pending }) =>
    pending
      ? `${ic('clock', 20)}<div><b>Forecast</b><span>${text}</span></div>`
      : `${ic('sun', 26)}<div><b>${temp}</b><span>${text}</span></div>`,
  checklist: ({ title, items }) =>
    `<h4>${esc(title)}</h4><ul>${items.map(([done, t]) => `<li class="${done ? 'done' : ''}"><i>${done ? ic('check', 11) : ''}</i><span>${esc(t)}</span></li>`).join('')}</ul>`,
  pin: ({ name, sub }) => `${ic('pin', 18)}<div><b>${esc(name)}</b><span>${sub}</span></div>`,
  divider: () => `<i></i><svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M7 1l6 6-6 6-6-6z" fill="none" stroke="currentColor" stroke-width="1.2"/></svg><i></i>`,
  sticker: ({ kind }) =>
    kind === 'tape' ? '' : `<svg viewBox="0 0 60 60" aria-hidden="true"><use href="#st-${kind}"/></svg>`,
  slot: ({ icon, label }) => `<span class="slot-in">${ic(icon, 20)}<b>${label}</b></span>`,
  head: ({ day, title, date, upcoming }) =>
    `<span class="h-day">${day}</span><h3>${esc(title)}</h3><span class="h-date">${date}</span>${upcoming ? `<span class="h-up">${ic('clock', 12)}${upcoming}</span>` : ''}`,
  title: ({ no, title, dates, sub }) => `<span class="t-no">${no}</span><h2>${esc(title)}</h2><span class="t-dates">${dates}</span><span class="t-sub">${sub}</span>`,
};

/** One element. spec = [type, x, y, w, h, rotDeg, props, extraClass] */
export const E = ([type, x, y, w, h, r = 0, props = {}, cls = '']) =>
  `<div class="el el-${type}${props.kind ? ` k-${props.kind}` : ''}${cls ? ` ${cls}` : ''}" style="left:${x}px;top:${y}px;width:${w}px;height:${h}px;${r ? `--r:${r}deg` : ''}">${el[type](props)}</div>`;

/** A full 492x664 page inside its scaled wrapper. */
export const page = (specs, { s = 1, folio = '', head = '', side = 'r', cls = '', extra = '', overlay = '' } = {}) =>
  `<div class="pg ${cls}" style="--s:${s}"><div class="page side-${side}">${head ? `<span class="run-head">${head}</span>` : ''}${specs.map(E).join('')}${folio ? `<span class="folio">${folio}</span>` : ''}${extra}</div>${overlay}</div>`;

/* ---------- toolbox content: 4 groups, 15 element types ---------- */
export const LAYOUTS = [
  ['Blank', []],
  ['Photo and note', [[10, 14, 80, 46, 'p'], [10, 64, 80, 24, 'n']]],
  ['Big photo', [[6, 5, 88, 90, 'p']]],
  ['Two photos', [[10, 14, 80, 35, 'p'], [10, 53, 80, 35, 'p']]],
  ['Photo grid', [[10, 14, 38, 29, 'p'], [52, 14, 38, 29, 'p'], [10, 47, 38, 29, 'p'], [52, 47, 38, 29, 'p'], [10, 80, 80, 9, 'n']]],
  ['Map and stops', [[10, 14, 80, 42, 'm'], [10, 60, 80, 28, 's']]],
  ['Diary entry', [[10, 14, 80, 56, 'n'], [10, 74, 38, 15, 'p'], [52, 74, 38, 15, 's']]],
  ['Ticket and note', [[10, 14, 80, 20, 't'], [10, 38, 80, 50, 'n']]],
];
export const LAYOUT_DAY3 = ['Day mix', [[10, 15, 80, 35, 'p'], [10, 53, 38, 22, 'p'], [52, 53, 38, 22, 'n'], [10, 78, 80, 13, 's']]];
export const layoutThumb = ([name, rects], sel = false) =>
  `<button type="button" class="lay${sel ? ' is-sel' : ''}"${sel ? ' aria-pressed="true"' : ''}><span class="lay-pg">${rects
    .map(([x, y, w, h, k]) => `<i class="lk-${k}" style="left:${x}%;top:${y}%;width:${w}%;height:${h}%"></i>`)
    .join('')}</span><span class="lay-nm">${name}</span></button>`;

export const GROUPS = [
  { id: 'layouts', icon: 'grid', label: 'Layouts', hint: 'Start every page here' },
  {
    id: 'trip', icon: 'map', label: 'From the trip', hint: 'Stays in sync with your trip',
    items: [['map', 'Map'], ['stops', 'Stops'], ['stats', 'Trip stats'], ['weather', 'Weather'], ['stamp', 'Stamp'], ['pin', 'Place pin']],
  },
  {
    id: 'memories', icon: 'photo', label: 'Memories', hint: 'Your photos and words',
    items: [['photo', 'Photo'], ['gallery', 'Gallery'], ['strip', 'Photo strip'], ['note', 'Note'], ['quote', 'Quote'], ['checklist', 'Checklist'], ['ticket', 'Ticket']],
  },
  { id: 'decor', icon: 'sticker', label: 'Decor', hint: 'Stickers, tape and dividers', items: [['sticker', 'Stickers'], ['divider', 'Divider']] },
];
export const tile = ([icon, label]) => `<button type="button" class="tile">${ic(icon, 22)}<span>${label}</span></button>`;

/* ---------- copy shared by both directions ---------- */
export const FILL_MODES = [
  { id: 'auto', icon: 'wand', name: 'Autopilot', line: 'The book fills itself.', body: 'Photos, stops, the map and the weather land on each day page, already arranged. You only read. Change anything whenever you like.' },
  { id: 'assist', icon: 'assist', name: 'Assist', line: 'The book brings the content, you arrange it.', body: 'Each day page collects its photos, stops and notes and suggests two or three layouts. You pick one and move things around.' },
  { id: 'manual', icon: 'pencil', name: 'Manual', line: 'You make every page.', body: 'Day pages start empty. Pick a layout, then add what you want. Nothing appears on its own.' },
];
export const FILL_RULES = [
  'A page you arranged yourself is never rearranged again, in any mode.',
  'Things you delete stay deleted.',
  'Map, stops and gallery always follow the trip.',
];

/* ---------- document shell ---------- */
export const themeBlocks = (light, dark) => `
:root,.force-light{color-scheme:light;${light}}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]){color-scheme:dark;${dark}}}
:root[data-theme="dark"],.force-dark{color-scheme:dark;${dark}}`;

export const BASE_CSS = `
*,*::before,*::after{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;-webkit-font-smoothing:antialiased;text-rendering:optimizeLegibility}
button{font:inherit;color:inherit;background:none;border:0;padding:0;cursor:pointer;-webkit-tap-highlight-color:transparent}
h1,h2,h3,h4,p,ol,ul,dl,dd,figure,blockquote{margin:0;padding:0}
ol,ul{list-style:none}
.ic{flex:none;display:block}
:focus-visible{outline:2px solid var(--focus);outline-offset:2px}
/* page stage: fixed 492x664, one transform */
.pg{position:relative;flex:none;width:calc(492px*var(--s));height:calc(664px*var(--s))}
.page{position:absolute;left:0;top:0;width:492px;height:664px;transform-origin:0 0;transform:scale(var(--s));overflow:hidden}
.el{position:absolute;transform:rotate(var(--r,0deg))}
.ph{display:block;width:100%;height:100%}
.ph-box{position:relative;width:100%;height:100%;overflow:hidden}
.plate{display:block;width:100%;height:100%}
/* sheet document */
.doc{max-width:1264px;margin:0 auto;padding:0 32px 96px}
.doc-top{display:flex;flex-wrap:wrap;align-items:center;gap:12px 20px;padding:20px 0}
.doc-top a{color:inherit}
.doc-top .sp{flex:1}
.sheet{padding-top:56px}
.sheet-head{display:grid;grid-template-columns:minmax(0,5fr) minmax(0,7fr);gap:8px 48px;align-items:end;margin-bottom:20px}
.sheet-head p{max-width:62ch}
.ab-fit{overflow:hidden}
.ab{position:relative;overflow:hidden}
.ab-desk{width:1200px;height:750px}
.ab-row{display:flex;flex-wrap:wrap;gap:32px;align-items:flex-start}
.notes{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:12px 32px;margin-top:16px}
.notes li{padding-inline-start:14px;position:relative;max-width:46ch}
.notes li::before{content:"";position:absolute;inset-inline-start:0;top:.62em;width:6px;height:6px;border-radius:50%}
.phone{position:relative;width:390px;height:844px;flex:none;overflow:hidden}
.phone-wrap{flex:none}
.phone-cap{margin-top:12px;max-width:390px}
@media (max-width:760px){.doc{padding:0 16px 64px}.sheet-head{grid-template-columns:minmax(0,1fr)}}
@media (prefers-reduced-motion:reduce){*,*::before,*::after{transition:none!important;animation:none!important}}
`;

export const DOC_JS = `
(function(){
  var root=document.documentElement, KEY='jb2-theme';
  function current(){return root.getAttribute('data-theme')||(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light');}
  function paint(){var t=current();document.querySelectorAll('[data-theme-btn]').forEach(function(b){b.setAttribute('aria-pressed',String(b.getAttribute('data-theme-btn')===t));});}
  try{var s=localStorage.getItem(KEY);if(s)root.setAttribute('data-theme',s);}catch(e){}
  document.addEventListener('click',function(e){var b=e.target.closest('[data-theme-btn]');if(!b)return;var t=b.getAttribute('data-theme-btn');root.setAttribute('data-theme',t);try{localStorage.setItem(KEY,t);}catch(e){}paint();});
  function fit(){document.querySelectorAll('.ab-fit').forEach(function(w){var a=w.firstElementChild,need=+a.getAttribute('data-w');a.style.zoom=Math.min(1,w.clientWidth/need);});}
  addEventListener('resize',fit);fit();paint();
})();`;

export const docShell = ({ title, search, fonts, css, body }) => `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<meta name="claude:search" content="${search}">
<!-- Preview convenience only. Production self-hosts these faces as WOFF2 (the app CSP blocks Google Fonts). -->
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="${fonts}">
<style>${css}</style>
</head>
<body>
${DEFS}
${body}
<script>${DOC_JS}</script>
</body>
</html>
`;

export const themeToggle = () =>
  `<div class="theme-tg" role="group" aria-label="Theme"><button type="button" data-theme-btn="light">${ic('sun', 15)}Light</button><button type="button" data-theme-btn="dark">${ic('moon', 15)}Dark</button></div>`;
export const fitAb = (w, inner, cls = '') => `<div class="ab-fit"><div class="ab ${cls}" data-w="${w}" style="width:${w}px">${inner}</div></div>`;
