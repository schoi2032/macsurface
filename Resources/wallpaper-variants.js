window.macSurfaceScenes = (() => {
  const tau = Math.PI * 2;
  const random = (() => {
    let seed = 38461;
    return () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
  })();
  const orbiters = Array.from({length: 230}, () => ({
    angle: random() * tau, distance: random() ** .7, size: .5 + random() ** 2 * 2,
    speed: .12 + random() * .51, tint: random()
  }));
  const drops = Array.from({length: 115}, () => ({
    x: random(), y: random(), speed: .046 + random() * .17, size: 1.4 + random() * 3.7
  }));

  function circle(ctx, x, y, radius) {
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, tau);
  }

  function aurora(t, { context: ctx, width: w, height: h, pointer }) {
    for (let band = 0; band < 8; band++) {
      const base = (.24 + band * .055) * h;
      const gradient = ctx.createLinearGradient(0, 0, w, 0);
      gradient.addColorStop(0, 'transparent');
      gradient.addColorStop(.23, 'rgba(42, 133, 236, .10)');
      gradient.addColorStop(.54, `hsla(${153 + band * 8}, 95%, 64%, .23)`);
      gradient.addColorStop(.76, 'rgba(135, 94, 243, .18)');
      gradient.addColorStop(1, 'transparent');
      ctx.fillStyle = gradient;
      ctx.strokeStyle = gradient;
      ctx.lineWidth = 2;
      ctx.beginPath();
      const wave = (x, vertical) => {
        const u = x / w;
        const drift = Math.sin(u * 6 + t * .39 + band * .28) * h * .13;
        const folds = Math.sin(u * 14 - t * .44 + band * .34) * h * .043;
        const influence = Math.exp(-(((x - pointer.x) / (w * .24)) ** 2)) * pointer.strength;
        return base + drift + folds + (pointer.y - base) * .37 * influence + vertical;
      };
      for (let i = 0; i <= 88; i++) {
        const x = i / 88 * w;
        if (i === 0) ctx.moveTo(x, wave(x, 0));
        else ctx.lineTo(x, wave(x, 0));
      }
      ctx.stroke();
      for (let i = 88; i >= 0; i--) {
        const x = i / 88 * w;
        ctx.lineTo(x, wave(x, -h * (.015 + .08 * Math.sin(i / 88 * Math.PI))));
      }
      ctx.closePath();
      ctx.fill();
    }
  }

  function sonar(t, { context: ctx, width: w, height: h, pointer, ripples }) {
    const short = Math.min(w, h);
    const x = w * .5 + (pointer.x - w * .5) * pointer.strength * .72;
    const y = h * .5 + (pointer.y - h * .5) * pointer.strength * .72;
    const outer = Math.hypot(w, h) * .62;
    ctx.lineWidth = 1;
    for (let row = 24; row < h; row += 27) {
      for (let col = 24; col < w; col += 27) {
        ctx.fillStyle = 'rgba(112, 194, 179, .19)';
        ctx.fillRect(col, row, 1.5, 1.5);
      }
    }
    for (let index = 0; index < 13; index++) {
      const progress = (index / 13 + t * .078) % 1;
      const radius = 12 + outer * progress;
      ctx.strokeStyle = `rgba(108, 255, 207, ${(.08 + pointer.strength * .18) * (1 - progress)})`;
      circle(ctx, x, y, radius);
      ctx.stroke();
      const sweep = t * .6 + index * .45;
      ctx.strokeStyle = `rgba(169, 255, 231, ${.56 * (1 - progress)})`;
      ctx.beginPath();
      ctx.arc(x, y, radius, sweep, sweep + .42 + .25 * pointer.strength);
      ctx.stroke();
    }
    for (const ripple of ripples) {
      ctx.strokeStyle = `rgba(176, 255, 239, ${.76 * (1 - ripple.age / 1.8)})`;
      circle(ctx, ripple.x, ripple.y, 5 + ripple.age * short * .62);
      ctx.stroke();
    }
    ctx.fillStyle = '#b0fdec';
    circle(ctx, x, y, 2.7);
    ctx.fill();
  }

  function gravity(t, { context: ctx, width: w, height: h, pointer }) {
    const short = Math.min(w, h);
    const x = w * .50 + (pointer.x - w * .50) * pointer.strength * .64;
    const y = h * .50 + (pointer.y - h * .50) * pointer.strength * .64;
    const scale = short * (.48 - pointer.strength * .11);
    const glow = ctx.createRadialGradient(x, y, 0, x, y, short * .33);
    glow.addColorStop(0, 'rgba(174, 121, 255, .18)');
    glow.addColorStop(1, 'transparent');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-.32 + Math.sin(t * .15) * .15);
    for (const stone of orbiters) {
      const angle = stone.angle + t * stone.speed;
      const radius = scale * (.12 + stone.distance * .88);
      const px = Math.cos(angle) * radius * 1.55;
      const py = Math.sin(angle) * radius * .65;
      ctx.fillStyle = `hsla(${241 + stone.tint * 73}, 96%, ${67 + stone.tint * 23}%, ${.28 + stone.tint * .62})`;
      circle(ctx, px, py, stone.size);
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(205, 178, 255, .25)';
    ctx.beginPath();
    ctx.ellipse(0, 0, scale * 1.33, scale * .56, 0, 0, tau);
    ctx.stroke();
    ctx.restore();
    ctx.fillStyle = '#e8d7ff';
    circle(ctx, x, y, 3.8);
    ctx.fill();
  }

  function rain(t, { context: ctx, width: w, height: h, pointer, ripples }) {
    for (const drop of drops) {
      const y = ((drop.y + t * drop.speed) % 1.18) * h - h * .12;
      const originalX = drop.x * w;
      const distance = Math.hypot(originalX - pointer.x, y - pointer.y);
      const shift = pointer.strength * Math.max(0, 1 - distance / 230);
      const x = originalX + (originalX > pointer.x ? 1 : -1) * shift * 56;
      const streak = 13 + drop.size * 12;
      const gradient = ctx.createLinearGradient(x, y - streak, x, y);
      gradient.addColorStop(0, 'transparent');
      gradient.addColorStop(1, `rgba(170, 216, 250, ${.24 + shift * .54})`);
      ctx.strokeStyle = gradient;
      ctx.lineWidth = Math.max(1, drop.size * .27);
      ctx.beginPath();
      ctx.moveTo(originalX, y - streak);
      ctx.quadraticCurveTo(x, y - streak * .43, x, y);
      ctx.stroke();
      ctx.fillStyle = `rgba(210, 234, 255, ${.29 + shift * .50})`;
      circle(ctx, x, y, drop.size * .47);
      ctx.fill();
    }
    for (const ripple of ripples) {
      ctx.strokeStyle = `rgba(177, 220, 255, ${(1 - ripple.age / 1.8) * .42})`;
      circle(ctx, ripple.x, ripple.y, 4 + ripple.age * 108);
      ctx.stroke();
    }
  }

  function grid(t, { context: ctx, width: w, height: h, pointer }) {
    const horizon = h * .39;
    const center = w * .50 + (pointer.x - w * .50) * pointer.strength * .34;
    const floor = h - horizon;
    const glow = ctx.createLinearGradient(0, horizon, 0, h);
    glow.addColorStop(0, 'rgba(255, 100, 187, .35)');
    glow.addColorStop(1, 'rgba(132, 62, 239, .68)');
    ctx.strokeStyle = glow;
    ctx.lineWidth = 1;
    for (let line = -18; line <= 18; line++) {
      ctx.beginPath();
      ctx.moveTo(center + line * w * .006, horizon);
      ctx.lineTo(center + line * w * .095, h);
      ctx.stroke();
    }
    for (let row = 0; row < 22; row++) {
      const depth = ((row + t * 3.1) % 22) / 22;
      const y = horizon + depth ** 2.55 * floor;
      ctx.beginPath();
      ctx.moveTo(center - w * (.11 + depth * 1.7), y);
      ctx.lineTo(center + w * (.11 + depth * 1.7), y);
      ctx.stroke();
    }
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, w, horizon);
    ctx.clip();
    const x = center, y = horizon - h * .11;
    const radius = Math.min(w, h) * .16;
    const sun = ctx.createLinearGradient(x, y - radius, x, horizon);
    sun.addColorStop(0, '#ffd29b');
    sun.addColorStop(1, '#e44a99');
    ctx.fillStyle = sun;
    circle(ctx, x, y, radius);
    ctx.fill();
    ctx.restore();
  }

  function kaleidoscope(t, { context: ctx, width: w, height: h, pointer }) {
    const short = Math.min(w, h);
    const x = w * .50 + (pointer.x - w * .50) * pointer.strength * .22;
    const y = h * .50 + (pointer.y - h * .50) * pointer.strength * .22;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(t * .075 + pointer.strength * (pointer.x / w - .5) * .8);
    for (let layer = 0; layer < 9; layer++) {
      const radius = short * (.08 + layer * .055);
      const bend = (Math.sin(t * .50 + layer * .68) * .25 + .53) * (1 + pointer.strength * .50);
      const hue = 177 + layer * 14;
      const petals = 12;
      for (let petal = 0; petal < petals; petal++) {
        ctx.save();
        ctx.rotate(petal / petals * tau + layer * .26);
        ctx.beginPath();
        ctx.moveTo(radius * .42, 0);
        ctx.quadraticCurveTo(radius * .86, -radius * bend, radius * 1.1, 0);
        ctx.quadraticCurveTo(radius * .86, radius * bend, radius * .42, 0);
        ctx.fillStyle = `hsla(${hue}, 88%, 50%, .023)`;
        ctx.strokeStyle = `hsla(${hue}, 89%, 73%, ${.25 + pointer.strength * .15})`;
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }
    ctx.restore();
  }

  return {
    aurora: { title: 'Aurora Veil', draw: aurora, colors: ['#08131c', '#15254a', '#040b1d'] },
    sonar: { title: 'Sonar Field', draw: sonar, colors: ['#071519', '#10363a', '#050f19'] },
    gravity: { title: 'Gravity Well', draw: gravity, colors: ['#100f21', '#271943', '#090b1d'] },
    rain: { title: 'Rain on Glass', draw: rain, colors: ['#0b1926', '#293952', '#0b1523'] },
    grid: { title: 'Neon Horizon', draw: grid, colors: ['#1e0a23', '#462047', '#0c0a22'] },
    kaleidoscope: { title: 'Kaleidoscope', draw: kaleidoscope, colors: ['#131021', '#1d2541', '#090d1e'] }
  };
})();
