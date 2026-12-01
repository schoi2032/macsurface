window.macSurfaceWorlds = (() => {
  const tau = Math.PI * 2;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  function chance(index) {
    const value = Math.sin(index * 91.137 + 22.401) * 46491.491;
    return value - Math.floor(value);
  }
  function path(ctx, points) {
    ctx.beginPath();
    ctx.moveTo(points[0][0], points[0][1]);
    for (let i = 1; i < points.length; i++) ctx.lineTo(points[i][0], points[i][1]);
  }
  function polygon(ctx, points, color) {
    path(ctx, points);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  }
  function dot(ctx, x, y, size, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, size, 0, tau);
    ctx.fill();
  }

  function ocean(t, {context: ctx, width: w, height: h, pointer, trail}) {
    ctx.lineWidth = 1;
    for (let i = 0; i < 52; i++) {
      const row = (i + .5) / 52 * h;
      ctx.beginPath();
      for (let point = 0; point <= 64; point++) {
        const u = point / 64;
        const x = u * w;
        const distance = Math.hypot(x - pointer.x, row - pointer.y);
        const wake = Math.exp(-distance * distance / 27000) * pointer.strength;
        const y = row + Math.sin(u * 13 + i * .21 - t * .6) * h * .023
          + Math.sin(u * 22 - i * .08 + t * .4) * h * .013 + wake * 25 * Math.sin(distance * .059 - t * 5);
        if (point === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = `rgba(62, 154, 174, ${.045 + chance(i) * .14})`;
      ctx.stroke();
    }

    for (let i = 0; i < trail.length; i++) {
      const point = trail[i];
      const age = t - point.at;
      if (age > 3.6) continue;
      const opacity = (1 - Math.max(age, 0) / 3.6) ** 2;
      const spread = 7 + age * 16;
      const glow = ctx.createRadialGradient(point.x, point.y, 0, point.x, point.y, Math.max(2, spread));
      glow.addColorStop(0, `rgba(30, 216, 194, ${opacity * .27})`);
      glow.addColorStop(1, 'transparent');
      ctx.fillStyle = glow;
      ctx.fillRect(point.x - spread, point.y - spread, spread * 2, spread * 2);
      for (let spark = 0; spark < 6; spark++) {
        const seed = point.seed + spark;
        const angle = chance(seed * 3.4) * tau;
        const radius = chance(seed * 4.7) * spread;
        dot(ctx, point.x + Math.cos(angle) * radius, point.y + Math.sin(angle) * radius,
          .65 + chance(seed * 2.8) * 1.5, `rgba(108, 255, 227, ${opacity * (.33 + chance(seed) * .48)})`);
      }
    }

    for (let school = 0; school < 3; school++) {
      const direction = school === 1 ? -1 : 1;
      const phase = t * (.052 + school * .012) * direction + school * .34;
      const baseX = (((phase % 1) + 1) % 1) * (w + 240) - 120;
      for (let fish = 0; fish < 23; fish++) {
        const id = school * 100 + fish;
        let x = baseX + (chance(id * 1.33) - .5) * 168;
        let y = h * (.28 + school * .24) + Math.sin(t * .56 + school) * 31 + (chance(id * 2.6) - .5) * 85;
        const dx = x - pointer.x, dy = y - pointer.y;
        const distance = Math.max(1, Math.hypot(dx, dy));
        const flee = Math.max(0, 1 - distance / 150) * pointer.strength * 105;
        x += dx / distance * flee;
        y += dy / distance * flee;
        const size = 2.3 + chance(id * 4.13) * 3;
        polygon(ctx, [[x + direction * size, y], [x - direction * size, y - 2.1],
          [x - direction * size * .46, y], [x - direction * size, y + 2.1]],
          `rgba(102, 196, 209, ${.26 + chance(id) * .44})`);
      }
    }
  }

  function obsidian(t, {context: ctx, width: w, height: h, trail}) {
    ctx.lineWidth = 1;
    for (let i = 0; i < 72; i++) {
      const x = chance(i * 3.1) * w;
      const y = chance(i * 4.8) * h;
      polygon(ctx, [[x - 75, y + 20], [x + 28, y - 57], [x + 122, y - 21], [x + 39, y + 56]],
        `rgba(119, 128, 152, ${chance(i) * .034})`);
    }
    for (let i = 1; i < trail.length; i++) {
      const a = trail[i - 1], b = trail[i];
      const age = Math.max(0, t - b.at);
      if (b.at - a.at > .22 || age > 7) continue;
      const dx = b.x - a.x, dy = b.y - a.y;
      const distance = Math.max(1, Math.hypot(dx, dy));
      const nx = -dy / distance, ny = dx / distance;
      const bend = (chance(b.seed) - .5) * 13;
      const center = [(a.x + b.x) * .5 + nx * bend, (a.y + b.y) * .5 + ny * bend];
      const lines = [[a.x, a.y], center, [b.x, b.y]];
      const heat = (1 - age / 7) ** 2;
      path(ctx, lines);
      ctx.lineWidth = 12;
      ctx.strokeStyle = `rgba(255, 60, 14, ${heat * .10})`;
      ctx.stroke();
      ctx.lineWidth = 3;
      ctx.strokeStyle = `rgba(255, 106, 32, ${heat * .82})`;
      ctx.stroke();
      ctx.lineWidth = 1;
      ctx.strokeStyle = `rgba(255, 211, 128, ${heat * .95})`;
      ctx.stroke();

      if (chance(b.seed * 3.88) > .55 || age > 4.2) continue;
      const direction = chance(b.seed * .71) > .5 ? 1 : -1;
      const scale = (18 + chance(b.seed * 2.07) * 95) * direction;
      const branch = [center[0] + nx * scale * .72 + dx * .3, center[1] + ny * scale * .72 + dy * .3];
      const tip = [center[0] + nx * scale - dx * .24, center[1] + ny * scale - dy * .24];
      path(ctx, [center, branch, tip]);
      ctx.lineWidth = 1.4;
      ctx.strokeStyle = `rgba(255, 119, 48, ${(1 - age / 4.2) ** 2 * .73})`;
      ctx.stroke();
    }
  }

  function midnight(t, {context: ctx, width: w, height: h, pointer, trail}) {
    const spacing = Math.max(12, Math.min(w, h) / 50);
    const radius = Math.min(w, h) * .50;
    const glow = ctx.createRadialGradient(pointer.x, pointer.y, 0, pointer.x, pointer.y, radius);
    glow.addColorStop(0, `rgba(96, 109, 220, ${pointer.strength * .26})`);
    glow.addColorStop(1, 'transparent');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);
    const wake = trail[Math.max(0, trail.length - 7)];
    for (let y = spacing / 2; y < h; y += spacing) {
      for (let x = spacing / 2; x < w; x += spacing) {
        const dx = pointer.x - x, dy = pointer.y - y;
        const distance = Math.max(1, Math.hypot(dx, dy));
        const pull = Math.max(0, 1 - distance / radius) ** 1.55 * pointer.strength;
        const lingering = wake ? Math.max(0, 1 - Math.hypot(wake.x - x, wake.y - y) / (radius * .75))
          * Math.max(0, 1 - (t - wake.at) * 3) * .44 : 0;
        const bend = pull + lingering;
        const length = spacing * (.26 + bend * 1.25);
        const tipX = x + dx / distance * length * bend + Math.sin(t + y / 90) * length * .12;
        const tipY = y + dy / distance * length * bend - length * (.45 + bend * .63);
        const side = spacing * (.16 + bend * .19);
        polygon(ctx, [[x - side, y], [x + side, y], [tipX, tipY]], `hsl(${217 + bend * 65}, 29%, ${12 + bend * 29}%)`);
        path(ctx, [[x - side, y], [tipX, tipY]]);
        ctx.lineWidth = .7;
        ctx.strokeStyle = `rgba(${130 + Math.round(bend * 100)}, ${140 + Math.round(bend * 78)}, 255, ${.14 + bend * .6})`;
        ctx.stroke();
      }
    }
  }

  function prism(ctx, x, y, size, tilt, hue, opacity) {
    const skew = size * tilt;
    const r = size * .25;
    const crown = [x + skew, y - size];
    const left = [x + skew - r * .7, y - size * .73];
    const right = [x + skew + r * .8, y - size * .82];
    const seam = [x + skew * .76 + r * .19, y - size * .73];
    const rootA = [x - r * .77, y];
    const rootB = [x + r * .84, y + r * .24];
    const rootC = [x + r * .09, y + r * .44];
    polygon(ctx, [rootA, left, seam, rootC], `hsla(${hue + 9}, 72%, 46%, ${opacity})`);
    polygon(ctx, [rootC, seam, right, rootB], `hsla(${hue - 26}, 81%, 70%, ${opacity * .91})`);
    polygon(ctx, [left, crown, right, seam], `hsla(${hue + 34}, 96%, 88%, ${opacity * .96})`);
    path(ctx, [rootA, left, crown, right, rootB]);
    ctx.strokeStyle = `hsla(${hue}, 95%, 91%, ${opacity * .5})`;
    ctx.lineWidth = .85;
    ctx.stroke();
  }

  function reef(t, {context: ctx, width: w, height: h, pointer, trail}) {
    for (let i = 0; i < 21; i++) {
      const x = chance(i * 1.39) * w;
      const y = h * (.57 + chance(i * 2.99) * .43);
      const pulse = pointer.strength * Math.max(0, 1 - Math.hypot(x - pointer.x, y - pointer.y) / 215);
      prism(ctx, x, y, 19 + 69 * chance(i * 3.17), chance(i * 1.11) - .5,
        187 + Math.sin(t * .48 + i) * 24 + pulse * 80, .18 + pulse * .62);
    }
    for (let i = 0; i < trail.length; i += 5) {
      const point = trail[i];
      const age = Math.max(0, t - point.at);
      if (age > 7) continue;
      const growth = Math.min(1, age / .72);
      for (let branch = 0; branch < 5; branch++) {
        const seed = point.seed + branch * 2.32;
        const scale = chance(seed * 1.75);
        const fade = clamp((5.2 + scale * 1.8 - age) / 2.2, 0, 1);
        if (fade === 0) continue;
        const size = (20 + scale * 62) * (.08 + growth * .92);
        const x = point.x + (chance(seed) - .5) * 40;
        const y = point.y + (chance(seed * 3.37) - .5) * 20;
        const hover = pointer.strength * Math.max(0, 1 - Math.hypot(x - pointer.x, y - pointer.y) / 145);
        prism(ctx, x, y, size, (chance(seed * .39) - .5) * 1.1,
          183 + chance(seed * 5.7) * 68 + hover * 84, (.38 + growth * .42) * fade);
      }
    }
  }

  function silk(t, {context: ctx, width: w, height: h, pointer}) {
    const top = [], bottom = [], lightEdge = [];
    for (let i = 0; i <= 126; i++) {
      const u = i / 126;
      const x = (u * 1.18 - .09) * w;
      const center = h * (.5 + .13 * Math.sin(u * 10 - t * .62) + .09 * Math.sin(u * 5 + t * .31));
      const wake = Math.exp(-(((x - pointer.x) / (w * .17)) ** 2)) * pointer.strength;
      const y = center + (pointer.y - center) * wake * .51;
      const twist = Math.sin(u * 14 + t * .69 + wake * 3.4);
      const ribbon = h * (.09 + .065 * Math.abs(twist)) * Math.sin(u * Math.PI);
      top.push([x, y - ribbon * twist]);
      bottom.push([x, y + ribbon * twist]);
      lightEdge.push([x, y - ribbon * twist * .67]);
    }
    const fill = ctx.createLinearGradient(0, h * .22, w, h * .78);
    fill.addColorStop(0, 'rgba(141, 97, 209, .06)');
    fill.addColorStop(.25, 'rgba(164, 144, 255, .43)');
    fill.addColorStop(.50, 'rgba(116, 205, 252, .54)');
    fill.addColorStop(.75, 'rgba(244, 123, 209, .40)');
    fill.addColorStop(1, 'rgba(140, 108, 211, .07)');
    polygon(ctx, [...top, ...bottom.reverse()], fill);
    for (const [line, opacity, width] of [[top, .50, 1.2], [bottom, .34, 1.4], [lightEdge, .18, 3]]) {
      path(ctx, line);
      ctx.lineWidth = width;
      ctx.strokeStyle = `rgba(216, 230, 255, ${opacity})`;
      ctx.stroke();
    }
  }

  function city(t, {context: ctx, width: w, height: h, pointer}) {
    const pitch = Math.max(56, Math.min(w, h) / 10);
    const street = pitch * .20;
    const columns = Math.ceil(w / pitch), rows = Math.ceil(h / pitch);
    ctx.fillStyle = '#0c1424';
    ctx.fillRect(0, 0, w, h);
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < columns; col++) {
        const seed = col * 113.3 + row * 15.17;
        const x = col * pitch + street + chance(seed * 6.4) * street * .30;
        const y = row * pitch + street + chance(seed * 4.6) * street * .22;
        const span = pitch - street * (1.25 + chance(seed * 3.4) * .9);
        const light = Math.max(0, 1 - Math.hypot(x - pointer.x, y - pointer.y) / (pitch * 3.9)) ** 1.7 * pointer.strength;
        const depth = 4 + chance(seed * 2) * 12;
        ctx.fillStyle = `hsl(224, 38%, ${11 + chance(seed) * 8 + light * 19}%)`;
        ctx.fillRect(x, y, span, span * .83);
        polygon(ctx, [[x, y + span * .83], [x + span, y + span * .83], [x + span + depth, y + span * .83 + 7], [x + depth, y + span * .83 + 7]],
          `hsl(232, 33%, ${11 + light * 8}%)`);
        ctx.strokeStyle = `rgba(168, 199, 228, ${.12 + light * .32})`;
        ctx.lineWidth = 1;
        ctx.strokeRect(x + 3, y + 3, span - 6, span * .83 - 6);
        if (chance(seed * 7.41) < .26) {
          ctx.fillStyle = `rgba(65, 147, 104, ${.10 + light * .66})`;
          ctx.fillRect(x + span * .17, y + span * .18, span * .48, span * .40);
          for (let tree = 0; tree < 5; tree++) {
            dot(ctx, x + span * (.20 + chance(seed + tree * 1.3) * .39),
              y + span * (.22 + chance(seed + tree * 2.3) * .27), 1.8,
              `rgba(135, 194, 126, ${.13 + light * .63})`);
          }
        } else {
          ctx.fillStyle = `rgba(126, 147, 176, ${.14 + light * .41})`;
          ctx.fillRect(x + span * .47, y + span * .25, span * .27, span * .21);
          ctx.fillRect(x + span * .64, y + span * .55, span * .10, span * .12);
        }
        for (let window = 0; window < 7; window++) {
          if (chance(seed + window * 8) < .46) continue;
          ctx.fillStyle = `rgba(255, 192, 111, ${.28 + chance(seed + window * 3) * .57})`;
          ctx.fillRect(x + depth * .7 + window * (span - 5) / 7, y + span * .83 + 2, 2.6, 2);
        }
      }
    }
    for (let i = 0; i < 22; i++) {
      const east = i % 2 === 0;
      const range = east ? w : h;
      const progress = ((chance(i * 3.31) * range + t * (28 + chance(i * 2.1) * 38)) % range + range) % range;
      const lane = Math.floor(chance(i * 4.54) * (east ? rows : columns)) * pitch + street * .42;
      const x = east ? progress : lane, y = east ? lane : progress;
      ctx.fillStyle = east ? '#fff1ba' : '#ed839e';
      ctx.fillRect(x, y, east ? 7 : 2, east ? 2 : 7);
    }
    const beam = ctx.createRadialGradient(pointer.x, pointer.y, 0, pointer.x, pointer.y, pitch * 3.5);
    beam.addColorStop(0, `rgba(124, 177, 223, ${pointer.strength * .13})`);
    beam.addColorStop(1, 'transparent');
    ctx.fillStyle = beam;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = `rgba(152, 204, 231, ${pointer.strength * .22})`;
    ctx.lineWidth = .8;
    ctx.beginPath();
    for (let drop = 0; drop < 80; drop++) {
      const x = pointer.x + (chance(drop * 2.4) - .5) * pitch * 5;
      const y = pointer.y + (((chance(drop * 3.53) + t * .83) % 1) - .5) * pitch * 5;
      ctx.moveTo(x, y);
      ctx.lineTo(x - 3, y + 9);
    }
    ctx.stroke();
  }

  return {
    ocean: { recordsTrail: true,title: 'Bioluminescent Ocean', draw: ocean, colors: ['#071625', '#103644', '#050c18']},
    obsidian: { recordsTrail: true,title: 'Obsidian Bloom', draw: obsidian, colors: ['#121319', '#24202a', '#090a10']},
    midnight: { recordsTrail: true,title: 'Magnetic Midnight', draw: midnight, colors: ['#101122', '#1a1a33', '#080912']},
    reef: { recordsTrail: true,title: 'Crystal Reef', draw: reef, colors: ['#0b152a', '#173751', '#080c1e']},
    silk: {title: 'Silk in Zero Gravity', draw: silk, colors: ['#161229', '#2a2646', '#0d1024']},
    city: {title: 'Miniature Night City', draw: city, colors: ['#10182a', '#223050', '#0b1220']}
  };
})();
