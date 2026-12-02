window.macSurfaceAmbient = (() => {
  const tau = Math.PI * 2;
  const chance = n => {
    const value = Math.sin(n * 127.1 + 311.7) * 43758.5453;
    return value - Math.floor(value);
  };

  function disk(ctx, x, y, radius, fill) {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, tau);
    ctx.fill();
  }

  function glow(ctx, x, y, radius, color) {
    const fill = ctx.createRadialGradient(x, y, 0, x, y, radius);
    fill.addColorStop(0, color);
    fill.addColorStop(1, 'transparent');
    disk(ctx, x, y, radius, fill);
  }

  function ridge(ctx, w, h, level, amplitude, seed, fill) {
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (let i = 0; i <= 100; i++) {
      const u = i / 100;
      const y = level + Math.sin(u * 7 + seed) * amplitude
        + Math.sin(u * 15 + seed * 2) * amplitude * .23;
      ctx.lineTo(u * w, y * h);
    }
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
  }

  function stars(ctx, w, h, t, count = 85) {
    for (let i = 0; i < count; i++) {
      const alpha = .2 + .4 * (.5 + .5 * Math.sin(t * .35 + i));
      disk(ctx, chance(i + 1) * w, chance(i + 112) * h * .68,
        .45 + chance(i + 223) * 1.2, `rgba(211, 229, 255, ${alpha})`);
    }
  }

  function moonlake(t, {context: ctx, width: w, height: h}) {
    stars(ctx, w, h, t);
    const mx = w * .69, my = h * .23, radius = Math.min(w, h) * .049;
    glow(ctx, mx, my, radius * 5, 'rgba(157, 193, 246, .22)');
    disk(ctx, mx, my, radius, '#dce9f2');
    ridge(ctx, w, h, .53, .08, 1.4, '#17293d');
    ridge(ctx, w, h, .58, .055, 3.7, '#0c1b2c');
    const water = ctx.createLinearGradient(0, h * .61, 0, h);
    water.addColorStop(0, '#152e42');
    water.addColorStop(1, '#07121e');
    ctx.fillStyle = water;
    ctx.fillRect(0, h * .61, w, h * .39);
    ctx.lineWidth = 1.3;
    for (let i = 0; i < 78; i++) {
      const u = i / 78;
      const y = h * (.615 + u * .39);
      const spread = w * (.018 + u * .15);
      const center = mx + Math.sin(i * 2.3 + t * .64) * spread * .24;
      const half = spread * (.25 + chance(i * 2.13) * .75);
      ctx.strokeStyle = `rgba(178, 216, 241, ${(.10 + chance(i) * .27) * (1 - u * .7)})`;
      ctx.beginPath();
      ctx.moveTo(center - half, y);
      ctx.lineTo(center + half, y + Math.sin(t + i) * 1.2);
      ctx.stroke();
    }
    ridge(ctx, w, h, .97, .035, 2, '#060e19');
  }

  function snowfall(t, {context: ctx, width: w, height: h}) {
    glow(ctx, w * .34, h * .20, h * .5, 'rgba(151, 170, 204, .16)');
    ridge(ctx, w, h, .65, .07, 1, '#28394c');
    ridge(ctx, w, h, .79, .06, 4, '#3d5267');
    ridge(ctx, w, h, .95, .045, 2, '#6d8296');
    for (let i = 0; i < 160; i++) {
      const depth = .25 + chance(i + 41) * .75;
      const x = ((chance(i + 11) * w + Math.sin(t * .24 + i) * 25 + t * depth * 8) % (w + 30)) - 15;
      const y = ((chance(i + 81) * (h + 30) + t * (12 + depth * 29)) % (h + 30)) - 15;
      disk(ctx, x, y, .6 + depth * 2, `rgba(231, 241, 255, ${.2 + depth * .58})`);
    }
  }

  function nebula(t, {context: ctx, width: w, height: h}) {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    for (let i = 0; i < 13; i++) {
      const x = w * (.12 + i / 17 + Math.sin(t * .045 + i * 1.5) * .09);
      const y = h * (.51 + Math.sin(i * .58 + t * .06) * .22);
      const hue = 201 + i * 7;
      glow(ctx, x, y, Math.min(w, h) * (.21 + chance(i) * .19), `hsla(${hue}, 74%, 51%, .17)`);
    }
    ctx.restore();
    stars(ctx, w, h * 1.45, t, 180);
  }

  function fireflies(t, {context: ctx, width: w, height: h}) {
    glow(ctx, w * .57, h * .49, h * .48, 'rgba(50, 101, 67, .22)');
    ridge(ctx, w, h, .70, .09, 2, '#102820');
    ridge(ctx, w, h, .83, .07, 4, '#0a1d18');
    ctx.lineWidth = 1;
    for (let i = 0; i < 95; i++) {
      const x = chance(i + 3) * w, y = h * (.81 + chance(i + 42) * .21);
      ctx.strokeStyle = '#1c3a2b';
      ctx.beginPath();
      ctx.moveTo(x, h);
      ctx.quadraticCurveTo(x - 9, y, x + Math.sin(i) * 17, y - 20);
      ctx.stroke();
    }
    for (let i = 0; i < 62; i++) {
      const x = chance(i + 6) * w + Math.sin(t * .28 + i * 3) * 24;
      const y = h * (.35 + chance(i + 122) * .60) + Math.cos(t * .37 + i) * 18;
      const pulse = (.5 + .5 * Math.sin(t * 1.15 + i * 2.37)) ** 3;
      glow(ctx, x, y, 9 + pulse * 9, `rgba(190, 235, 104, ${pulse * .26})`);
      disk(ctx, x, y, 1 + pulse, `rgba(230, 249, 155, ${.09 + pulse * .85})`);
    }
  }

  function jellyfish(t, {context: ctx, width: w, height: h}) {
    for (let i = 0; i < 8; i++) {
      const size = Math.min(w, h) * (.03 + chance(i + 4) * .045);
      const x = w * (.1 + chance(i + 21) * .8) + Math.sin(t * .17 + i) * size;
      const y = ((chance(i + 55) * (h + size * 6) - t * (7 + chance(i) * 8)) % (h + size * 6) + h + size * 6) % (h + size * 6) - size * 3;
      const pulse = 1 + Math.sin(t * 1.6 + i) * .09;
      const hue = 178 + i * 13;
      glow(ctx, x, y, size * 2.1, `hsla(${hue}, 80%, 65%, .13)`);
      ctx.fillStyle = `hsla(${hue}, 80%, 73%, .23)`;
      ctx.strokeStyle = `hsla(${hue}, 92%, 84%, .55)`;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.ellipse(x, y, size * pulse, size * .72 / pulse, 0, Math.PI, tau);
      ctx.bezierCurveTo(x + size * .6, y + size * .17, x - size * .6, y + size * .17, x - size * pulse, y);
      ctx.fill();
      ctx.stroke();
      for (let leg = 0; leg < 7; leg++) {
        ctx.beginPath();
        for (let step = 0; step <= 28; step++) {
          const u = step / 28;
          const tx = x + (leg / 6 - .5) * size * 1.35 + Math.sin(u * 8 - t * 1.3 + leg + i) * size * .28 * u;
          const ty = y + u * size * (2 + chance(leg + i * 7));
          if (step === 0) ctx.moveTo(tx, ty);
          else ctx.lineTo(tx, ty);
        }
        ctx.strokeStyle = `hsla(${hue}, 85%, 78%, .29)`;
        ctx.stroke();
      }
    }
  }

  function colorflow(t, {context: ctx, width: w, height: h}) {
    for (let i = 0; i < 5; i++) {
      const x = w * (.5 + Math.sin(t * .085 + i * 1.9) * .36);
      const y = h * (.5 + Math.cos(t * .07 + i * 2.4) * .37);
      glow(ctx, x, y, Math.max(w, h) * .52, `hsla(${207 + i * 33}, 82%, 65%, .48)`);
    }
  }

  function dunes(t, {context: ctx, width: w, height: h}) {
    glow(ctx, w * .72, h * .27, h * .27, 'rgba(255, 202, 143, .30)');
    disk(ctx, w * .72, h * .27, Math.min(w, h) * .065, '#f3bc8e');
    const layers = ['#a26968', '#96565e', '#824552', '#683746', '#492a3d'];
    layers.forEach((color, i) => ridge(ctx, w, h, .49 + i * .115, .06 + i * .009, i * 1.7 + 1, color));
  }

  function alpine(t, {context: ctx, width: w, height: h}) {
    stars(ctx, w, h, 0, 45);
    disk(ctx, w * .77, h * .25, Math.min(w, h) * .042, '#f4d7cb');
    for (let layer = 0; layer < 4; layer++) {
      const colors = ['#77728c', '#555b79', '#353f61', '#1d2c48'];
      ctx.beginPath();
      ctx.moveTo(0, h);
      for (let i = 0; i <= 18; i++) {
        const y = h * (.46 + layer * .13 - chance(i + layer * 23) * .23);
        ctx.lineTo(w * i / 18, y);
      }
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fillStyle = colors[layer];
      ctx.fill();
    }
  }

  function paper(t, {context: ctx, width: w, height: h}) {
    const colors = ['#7161a6', '#8876bb', '#a68bc9', '#c4a4d4', '#dfbad8', '#eccbdc'];
    colors.forEach((color, i) => {
      ctx.save();
      ctx.shadowColor = 'rgba(25, 17, 52, .30)';
      ctx.shadowBlur = 18;
      ctx.shadowOffsetY = -6;
      ridge(ctx, w, h, .25 + i * .13, .09, i * .66 + .4, color);
      ctx.restore();
    });
  }

  return {
    moonlake: {title: 'Moonlit Lake', behavior: 'animated', draw: moonlake, colors: ['#0a1429', '#1d3150', '#070e1c']},
    snowfall: {title: 'Quiet Snowfall', behavior: 'animated', draw: snowfall, colors: ['#182737', '#34475d', '#101c2a']},
    nebula: {title: 'Nebula Drift', behavior: 'animated', draw: nebula, colors: ['#080d21', '#171a3c', '#050817']},
    fireflies: {title: 'Firefly Meadow', behavior: 'animated', draw: fireflies, colors: ['#0a1718', '#16302b', '#060f13']},
    jellyfish: {title: 'Jellyfish Ballet', behavior: 'animated', draw: jellyfish, colors: ['#061323', '#122e49', '#040c1c']},
    colorflow: {title: 'Color Flow', behavior: 'animated', draw: colorflow, colors: ['#171d3c', '#2d3159', '#11152d']},
    dunes: {title: 'Desert Dunes', behavior: 'static', draw: dunes, colors: ['#332c4b', '#b57880', '#3d304f']},
    alpine: {title: 'Alpine Dusk', behavior: 'static', draw: alpine, colors: ['#343a60', '#b28b9d', '#242c4f']},
    paper: {title: 'Paper Waves', behavior: 'static', draw: paper, colors: ['#2b254f', '#5c4f8a', '#282145']}
  };
})();
