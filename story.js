/* The standings as a picture for a story: 1080 x 1920, in our own showcard frame.
   Shapes are one SVG; words go on with canvas text, because a picture made from SVG can't use the page's fonts */
const Story = (() => {
  const W = 1080, H = 1920, NAVY = '#1e2475', GOLD = '#f6c437', PALE = '#ffe98a', CREAM = '#fff7d7', TAN = '#f3e2b4', PLUM = '#5b2d6a', BODY = 'Roboto, "Helvetica Neue", Arial, sans-serif', DISP = '"Barlow Condensed", "Arial Narrow", sans-serif', MID = 548;
  const place = (svg, x, y, w, h) => svg.replace(/<svg [^>]*?viewBox="([^"]+)"[^>]*>/, `<svg x="${x}" y="${y}" width="${w}" height="${h}" overflow="visible" viewBox="$1">`).replace(/<g class="rim">.*?<\/g>/g, '');
  /* a gold ribbon with stepped corners */
  const ribbon = (i, s) => { const a = i, b = W - i, c = i, d = H - i, k = 3 * s;
    return `M${a + k} ${c}H${b - k}v${s}h${s}v${s}h${s}v${s}h${s}V${d - k}h${-s}v${s}h${-s}v${s}h${-s}v${s}H${a + k}v${-s}h${-s}v${-s}h${-s}v${-s}h${-s}V${c + k}h${s}v${-s}h${s}v${-s}h${s}z` };
  /* one side of the crest: goose feathers, longest on top */
  const wing = c => [0, 1, 2, 3, 4].map(i => { const L = 268 - i * 30; return `<g transform="rotate(${-20 + i * 14})"><path d="M30 0C${L * .4} ${-30} ${L * .8} ${-30} ${L} -4 ${L * .85} 24 ${L * .4} 26 30 14Z" fill="${c}" stroke="${NAVY}" stroke-width="7" stroke-linejoin="round"/><path d="M60 2Q${L * .6} -6 ${L - 34} -3" fill="none" stroke="${NAVY}" stroke-width="4" stroke-linecap="round" opacity=".55"/></g>` }).reverse().join('');
  function frame(c) {
    const line = (d, w, st) => `<path d="${d}" fill="none" stroke="${st}" stroke-width="${w}" stroke-linejoin="miter"/>`, r = ribbon(62, 30);
    const gem = (x, y) => `<g transform="translate(${x} ${y})"><path d="M0-46 26 0 0 46-26 0Z" fill="${c}" stroke="${NAVY}" stroke-width="8"/><path d="M0-22 12 0 0 22-12 0Z" fill="${PALE}" stroke="${NAVY}" stroke-width="4"/></g>`;
    const fold = (x, y, a) => `<g transform="translate(${x} ${y}) rotate(${a})"><path d="M-30-13H30l-12 13 12 13H-30l-12-13z" fill="${PALE}" stroke="${NAVY}" stroke-width="6" stroke-linejoin="round"/></g>`;
    return `${line(r, 30, NAVY)}${line(r, 17, GOLD)}${line(r, 5, PALE)}${line(ribbon(92, 30), 5, NAVY)}
    ${[[320, 62, 0], [760, 62, 180], [250, H - 62, 0], [830, H - 62, 180], [62, 700, 90], [62, 1220, -90], [W - 62, 700, 90], [W - 62, 1220, -90]].map(a => fold(...a)).join('')}${gem(62, 960)}${gem(W - 62, 960)}`;
  }
  const crest = (c, bust) => `<g transform="translate(540 172)"><g transform="translate(40 26)">${wing(c)}</g><g transform="translate(-40 26) scale(-1 1)">${wing(c)}</g>
    <path id="egg" d="M0-128C58-128 92-44 92 14 92 72 50 108 0 108S-92 72-92 14C-92-44-58-128 0-128Z" fill="${GOLD}" stroke="${NAVY}" stroke-width="9"/><path d="M0-104C44-104 70-36 70 14 70 60 38 86 0 86S-70 60-70 14C-70-36-44-104 0-104Z" fill="${PLUM}" stroke="${NAVY}" stroke-width="6"/>
    <clipPath id="in"><path d="M0-104C44-104 70-36 70 14 70 60 38 86 0 86S-70 60-70 14C-70-36-44-104 0-104Z"/></clipPath><g clip-path="url(#in)">${place(bust, -66, -74, 134, 176)}</g></g>`;
  /* our own nameplate: a purple foil plate with small stepped corners */
  const plate = cy => { const w = 352, h = 82, q = 16, d = `M${-w + 2 * q} ${-h}H${w - 2 * q}v${q}h${q}v${q}h${q}V${h - 2 * q}h${-q}v${q}h${-q}v${q}H${-w + 2 * q}v${-q}h${-q}v${-q}h${-q}V${-h + 2 * q}h${q}v${-q}h${q}z`;
    return `<radialGradient id="p1" gradientUnits="userSpaceOnUse" cx="-190" cy="-40" r="300"><stop stop-color="#12807a" stop-opacity=".8"/><stop offset="1" stop-color="#12807a" stop-opacity="0"/></radialGradient><radialGradient id="p2" gradientUnits="userSpaceOnUse" cx="170" cy="30" r="320"><stop stop-color="#2a62c9" stop-opacity=".8"/><stop offset="1" stop-color="#2a62c9" stop-opacity="0"/></radialGradient>
    <g transform="translate(540 ${cy})"><path d="${d}" fill="${PLUM}" stroke="${NAVY}" stroke-width="30"/><path d="${d}" fill="${PLUM}" stroke="${GOLD}" stroke-width="16"/><path d="${d}" fill="url(#p1)"/><path d="${d}" fill="url(#p2)"/><path d="${d}" fill="none" stroke="${NAVY}" stroke-width="5"/></g>` };
  const rays = (x, y, r) => `<g transform="translate(${x} ${y})" fill="url(#ray)">${Array.from({length: 16}, (_, i) => { const a = i * Math.PI / 8, b = a + Math.PI / 16; return `<path d="M0 0 ${Math.cos(a) * r} ${Math.sin(a) * r} ${Math.cos(b) * r} ${Math.sin(b) * r}Z"/>` }).join('')}</g>`;
  const load = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('picture')); i.src = src });

  /* o: {title, head, sub, foot, lead (colour), lit, geese: [{svg, name, rank, medal, big, unit, small, y, mid}], tall} with y, mid and tall in the tower's own units */
  async function draw(o) {
    /* with a photo, the tower moves up and the photo takes the bottom, sideways */
    const ph = o.photo && {x: 180, y: 1290, w: 720, h: 405}, u = Math.min(2.9, (ph ? 618 - (o.title ? 24 : 0) : 810) / o.tall), tall = o.tall * u, floor = ph ? 1198 : 1055 + tall / 2, up = y => floor - y * u, sign = Math.max(floor + 122, (floor + 1745) / 2 - 20);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><defs><radialGradient id="bg" cx=".5" cy=".5" r=".75"><stop offset=".35" stop-color="${CREAM}"/><stop offset="1" stop-color="${TAN}"/></radialGradient><linearGradient id="foil" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#5b2d6a"/><stop offset=".5" stop-color="#3d2a86"/><stop offset="1" stop-color="#5b2d6a"/></linearGradient><radialGradient id="ray" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="470"><stop offset=".25" stop-color="#fedf52"/><stop offset="1" stop-color="#fedf52" stop-opacity="0"/></radialGradient></defs>
    <rect width="${W}" height="${H}" fill="url(#foil)"/>${[[130, 380, 640, '#12807a', .8], [640, 60, 560, '#2a62c9', .85], [1000, 700, 520, '#4d7a35', .7], [80, 1150, 620, '#2454bf', .8], [1010, 1400, 600, '#8c2f9f', .75], [150, 1830, 520, '#127a80', .7]].map(([x, y, r, c, o], i) => `<radialGradient id="f${i}" gradientUnits="userSpaceOnUse" cx="${x}" cy="${y}" r="${r}"><stop stop-color="${c}" stop-opacity="${o}"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient><rect width="${W}" height="${H}" fill="url(#f${i})"/>`).join('')}<path d="${ribbon(62, 30)}" fill="url(#bg)"/>${o.lit ? rays(MID, up(o.geese[0].mid + 8), 470) : ''}${frame(o.lead)}${crest(o.lead, o.bust)}
    <path d="M122 ${floor}H958" stroke="${NAVY}" stroke-width="9" stroke-linecap="round"/>
    ${[...o.geese].reverse().map(g => place(g.svg, MID - 82 * u, up(g.y) - 90 * u, 164 * u, 92 * u)).join('')}
    ${ph ? `<rect x="${ph.x}" y="${ph.y}" width="${ph.w}" height="${ph.h}" fill="${CREAM}" stroke="${NAVY}" stroke-width="34"/><rect x="${ph.x}" y="${ph.y}" width="${ph.w}" height="${ph.h}" fill="none" stroke="${GOLD}" stroke-width="20"/><rect x="${ph.x}" y="${ph.y}" width="${ph.w}" height="${ph.h}" fill="none" stroke="${PALE}" stroke-width="6"/>` : plate(sign)}
    ${place(o.nest, 375, H - 128, 330, 75)}</svg>`;
    const [img] = await Promise.all([load('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)), ...['800 90px "Barlow Condensed"', 'italic 800 90px "Barlow Condensed"', '600 40px "Barlow Condensed"', '700 40px Roboto', '400 40px Roboto', '400 40px "Krona One"'].map(f => document.fonts.load(f).catch(() => 0))]);
    const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'); x.drawImage(img, 0, 0, W, H); if (ph) { /* fill the frame, trimming a little more off the bottom than the top, where faces are */
      const i = o.photo, k = Math.max(ph.w / i.width, ph.h / i.height), w = ph.w / k, h = ph.h / k; x.drawImage(i, (i.width - w) / 2, (i.height - h) * .42, w, h, ph.x, ph.y, ph.w, ph.h); x.strokeStyle = NAVY; x.lineWidth = 6; x.strokeRect(ph.x, ph.y, ph.w, ph.h) }
    x.fillStyle = NAVY; x.textBaseline = 'alphabetic';
    /* one line that always fits: smaller first, then cut short */
    const put = (t, px, py, font, size, max, align = 'left', least = size * .55) => { let s = size; const f = () => { x.font = font.replace('#', s) }; f(); while (x.measureText(t).width > max && s > least) { s -= 1; f() } if (x.measureText(t).width > max) { const g = [...t]; while (g.length > 1 && x.measureText(g.join('') + '…').width > max) g.pop(); t = g.join('').trim() + '…' } x.textAlign = align; x.fillText(t, px, py); return {w: x.measureText(t).width, s} };
    const head = o.title ? 70 : 24;
    if (o.title) { x.fillStyle = PLUM; put(o.title, 540, 372, `800 #px ${DISP}`, 62, 800, 'center'); x.fillStyle = NAVY }
    x.font = `italic 800 82px ${DISP}`; let who = [...o.who.toUpperCase()], cut = ''; const rest = o.head.toUpperCase(); while (who.length > 4 && x.measureText(who.join('') + cut + rest).width > 825) { who.pop(); cut = '…' }
    put(who.join('').trim() + cut + rest, 540, 422 + head, `italic 800 #px ${DISP}`, 138, 830, 'center'); put(o.sub, 540, 492 + head, `600 #px ${DISP}`, 58, 800, 'center');
    const k = Math.min(1, u / 2.9), side = MID - 66 * u - 200;
    for (const g of o.geese) {
      const y = Math.min(up(g.mid), floor - 49 * k), row = g.i % 2 ? 0 : 30;
      if (g.medal) { const m = 58 * k, i = await load('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(o.medals[g.medal])); x.drawImage(i, 120, y - m * .66, m, m * 1.2); x.textAlign = 'center'; x.font = `800 ${m * .52}px ${DISP}`; x.fillText(g.rank, 120 + m / 2, y - m * .66 + m * .775 + m * .185) }
      else { x.textAlign = 'center'; x.font = `800 ${50 * k}px ${DISP}`; x.fillText(g.rank, 120 + 29 * k, y + 17 * k) }
      const nx = 120 + 74 * k, room = Math.max(120, side + row); x.font = `700 29px ${BODY}`; const nm = x.measureText(g.name).width > room && /\s/.test(g.name) ? g.name.split(/\s+/)[0] : g.name, r = put(nm, nx, y + 12 * k, `700 #px ${BODY}`, 43 * k, room, 'left', 25);
      x.fillStyle = g.color; x.fillRect(nx, y + 22 * k, r.w, 10 * k); x.fillStyle = NAVY;
      x.textAlign = 'right'; x.font = `800 ${38 * k}px ${DISP}`; x.fillText(g.unit, 958, y + (g.small ? 2 : 16) * k); const w = x.measureText(g.unit).width; x.font = `800 ${72 * k}px ${DISP}`; x.fillText(g.big, 958 - w - 9 * k, y + (g.small ? 2 : 16) * k);
      if (g.small) { x.font = `400 ${33 * k}px ${BODY}`; x.fillText(g.small, 958, y + 40 * k) }
    }
    if (!ph) { x.fillStyle = CREAM; put('Flip 7', 540, sign + 4, '400 #px "Krona One", "Arial Black", sans-serif', 78, 590, 'center'); x.fillStyle = PALE; put('With a Vengeance', 540, sign + 60, `600 #px ${DISP}`, 44, 560, 'center'); x.fillStyle = PLUM; put(o.foot, 540, sign + 146, `700 #px ${BODY}`, 30, 800, 'center') }
    return c;
  }
  return {draw};
})();
