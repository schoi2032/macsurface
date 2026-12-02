(() => {
  const canvas = document.querySelector('canvas');
  const context = canvas.getContext('2d', { alpha: false });
  const motion = window.macSurfaceMotion ?? matchMedia('(prefers-reduced-motion: reduce)');
  let name = '';
  let scene;
  const ink = startInk(document.querySelector('#ink'), false);
  const inkCanvas = ink.canvas;
  const tau = Math.PI * 2;
  const pointer = { x: 0, y: 0, strength: 0, at: -Infinity };
  let width, height, background, lastFrame = -Infinity, animation = 0;
  const ripples = [];
  const sparks = [];
  const trail = [];
  let trailSequence = 0;

  // The base compositions stay consistent each time a scene is opened.
  let seed = 14933;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }

  const stars = Array.from({length: 220}, (_, index) => {
    const phase = random() * tau;
    const band = (random() + random() + random() - 1.5) * .38;
    const x = random();
    const y = index < 128 ? .72 - x * .40 + band : random();
    return { x, y, phase, radius: .35 + random() ** 3 * 2.2 };
  });
  const embers = Array.from({length: 130}, () => ({
    x: random(), y: random(), phase: random() * tau, radius: .65 + random() ** 2 * 3.5,
    speed: .02 + random() * .06
  }));

  function circle(x, y, radius) {
    context.beginPath();
    context.arc(x, y, radius, 0, tau);
  }

  function atmosphere() {
    const palettes = {
      tide: ['#081923', '#102b3f', '#090f20'],
      atlas: ['#10162d', '#24224b', '#080b18'],
      embers: ['#170e24', '#452136', '#0f0c1d']
    };
    const [base, glow, edge] = scene.colors ?? palettes[name] ?? palettes.atlas;
    context.fillStyle = base;
    context.fillRect(0, 0, width, height);
    const gradient = context.createRadialGradient(width * .63, height * .55, 0,
      width * .62, height * .68, Math.max(width, height) * .72);
    gradient.addColorStop(0, glow);
    gradient.addColorStop(1, edge);
    context.fillStyle = gradient;
    context.fillRect(0, 0, width, height);
  }

  function tide(t) {
    const step = Math.max(9, width / 150);
    context.lineWidth = 1;
    for (let index = 0; index < 39; index++) {
      const row = .33 + index * .018;
      const hue = 166 + index * 1.8;
      const gradient = context.createLinearGradient(0, 0, width, 0);
      gradient.addColorStop(0, 'transparent');
      gradient.addColorStop(.34, `hsla(${hue}, 78%, 55%, .24)`);
      gradient.addColorStop(.65, `hsla(${hue + 15}, 92%, 72%, .63)`);
      gradient.addColorStop(1, 'transparent');
      context.strokeStyle = gradient;
      context.beginPath();
      for (let x = 0; x <= width + step; x += step) {
        const u = x / width;
        const center = row * height + Math.sin(u * 7 + row * 7 - t * .48) * height * .09;
        const wake = Math.exp(-(((x - pointer.x) / (width * .15)) ** 2
                               + ((center - pointer.y) / (height * .22)) ** 2));
        let y = center + Math.sin(u * 14 - row * 9 + t * .37) * height * .037;
        y += Math.sin((x - pointer.x) * .019 - t * 3) * wake * height * .11 * pointer.strength;
        for (const ripple of ripples) {
          const distance = Math.hypot(x - ripple.x, center - ripple.y);
          const wave = (distance - ripple.age * 240) / 28;
          y += Math.sin(wave * 1.65) * Math.exp(-wave * wave * .42) * 26 * (1 - ripple.age / 1.8);
        }
        if (x === 0) context.moveTo(x, y);
        else context.lineTo(x, y);
      }
      context.stroke();
    }
  }

  function atlas(t) {
    const reach = Math.min(width, height) * .29;
    const nearby = [];
    for (const star of stars) {
      let x = star.x * width + Math.cos(t * .19 + star.phase) * 7;
      let y = star.y * height + Math.sin(t * .21 + star.phase) * 5;
      const distance = Math.hypot(x - pointer.x, y - pointer.y);
      const lift = Math.max(0, 1 - distance / reach) * pointer.strength;
      x += (pointer.x - x) * lift * .18;
      y += (pointer.y - y) * lift * .18;
      if (lift > .04 && star.radius > .75) nearby.push({ x, y, lift });
      const glow = .3 + .22 * Math.sin(t * .8 + star.phase) + lift * .59;
      context.fillStyle = `rgba(196, 221, 255, ${glow})`;
      circle(x, y, star.radius * (1 + lift * .65));
      context.fill();
      if (star.radius > 1.8 && glow > .44) {
        context.strokeStyle = `rgba(151, 190, 255, ${glow * .35})`;
        context.beginPath();
        context.moveTo(x - 6, y); context.lineTo(x + 6, y);
        context.moveTo(x, y - 6); context.lineTo(x, y + 6);
        context.stroke();
      }
    }
    context.lineWidth = .85;
    for (let index = 0; index < nearby.length; index++) {
      const a = nearby[index];
      for (let next = index + 1; next < nearby.length; next++) {
        const b = nearby[next];
        const gap = Math.hypot(a.x - b.x, a.y - b.y);
        if (gap > reach * .44) continue;
        context.strokeStyle = `rgba(142, 188, 255, ${(1 - gap / (reach * .44)) * a.lift * b.lift * .8})`;
        context.beginPath();
        context.moveTo(a.x, a.y); context.lineTo(b.x, b.y);
        context.stroke();
      }
    }
    for (const ripple of ripples) {
      context.strokeStyle = `rgba(156, 199, 255, ${(1 - ripple.age / 1.8) ** 2 * .48})`;
      circle(ripple.x, ripple.y, 12 + ripple.age * 160);
      context.stroke();
    }
  }

  function ember(x, y, radius, warmth, opacity) {
    context.fillStyle = `hsla(${warmth}, 94%, 59%, ${opacity * .13})`;
    circle(x, y, radius * 3.3);
    context.fill();
    context.fillStyle = `hsla(${warmth + 8}, 100%, 77%, ${opacity})`;
    circle(x, y, radius);
    context.fill();
  }

  function garden(t) {
    for (const light of embers) {
      let x = light.x * width + Math.sin(t * .72 + light.phase) * 26;
      let y = (1 - ((light.y + t * light.speed) % 1)) * height;
      const distance = Math.hypot(x - pointer.x, y - pointer.y);
      const lift = Math.max(0, 1 - distance / 210) * pointer.strength;
      x += Math.sin(light.phase + t) * lift * 40;
      y -= lift * 41;
      const opacity = (.28 + .33 * (1 + Math.sin(t * 1.5 + light.phase)) / 2 + lift * .32)
        * Math.min(1, y / 90, (height - y) / 90);
      ember(x, y, light.radius + lift, 14 + light.radius * 5, Math.max(0, opacity));
    }
    for (const spark of sparks) {
      const remaining = 1 - spark.age / spark.life;
      ember(spark.x, spark.y, spark.radius * (.42 + remaining * .58), spark.hue, remaining ** 1.6);
    }
  }

  const scenes = {
    tide: { title: 'Tidal Glass', draw: tide },
    atlas: { title: 'Star Atlas', draw: atlas },
    embers: { title: 'Ember Garden', draw: garden },
    ...window.macSurfaceScenes,
    ...window.macSurfaceSurfaces,
    ...window.macSurfaceWorlds,
    ...window.macSurfaceAmbient
  };

  function emit(x, y, pressed) {
    if (name === 'ink' || motion.matches || scene.behavior === 'animated' || scene.behavior === 'static') return;
    const now = performance.now();
    const distance = Math.hypot(x - pointer.x, y - pointer.y);
    if (name === 'embers' && (distance > 5 || pressed)) {
      for (let index = 0; index < (pressed ? 26 : 3); index++) {
        const angle = random() * tau, speed = 20 + random() * (pressed ? 170 : 63);
        sparks.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - 30,
          life: .72 + random() * 1.2, age: 0, radius: 1 + random() * 2.5, hue: 8 + random() * 32 });
      }
      if (sparks.length > 220) sparks.splice(0, sparks.length - 220);
    } else if (pressed) {
      ripples.push({ x, y, age: 0 });
      if (ripples.length > 6) ripples.shift();
    }
    if (scene.recordsTrail && (distance >= 3 || pressed || trail.length === 0)) {
      trail.push({ x, y, at: now / 1000, seed: trailSequence++ });
      if (trail.length > 144) trail.shift();
    }
    Object.assign(pointer, { x, y, at: now });
  }

  function draw(t) {
    context.drawImage(background, 0, 0, width, height);
    scene.draw(t, { context, width, height, pointer, ripples, trail });
  }

  function resize() {
    width = Math.max(1, innerWidth);
    height = Math.max(1, innerHeight);
    const ratio = Math.min(devicePixelRatio, 1.75, 2560 / width, 1600 / height);
    canvas.width = Math.max(1, Math.round(width * ratio));
    canvas.height = Math.max(1, Math.round(height * ratio));
    if (!background) background = document.createElement('canvas');
    background.width = canvas.width;
    background.height = canvas.height;
    context.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
    atmosphere();
    background.getContext('2d').drawImage(canvas, 0, 0);
    draw(0);
  }

  function frame(now) {
    if (now - lastFrame >= 16) {
      const dt = lastFrame === -Infinity ? 0 : Math.min(.05, (now - lastFrame) / 1000);
      lastFrame = now;
      while (trail.length && now / 1000 - trail[0].at > 7) trail.shift();
      pointer.strength += ((now - pointer.at < 720 ? 1 : 0) - pointer.strength) * Math.min(1, dt * 5);
      for (let i = ripples.length - 1; i >= 0; i--) {
        ripples[i].age += dt;
        if (ripples[i].age >= 1.8) ripples.splice(i, 1);
      }
      for (let i = sparks.length - 1; i >= 0; i--) {
        const spark = sparks[i];
        spark.age += dt;
        if (spark.age >= spark.life) {
          sparks.splice(i, 1);
          continue;
        }
        spark.x += spark.vx * dt;
        spark.y += spark.vy * dt;
        spark.vy -= 22 * dt;
      }
      draw(now / 1000);
    }
    animation = requestAnimationFrame(frame);
  }

  function updateMotion() {
    cancelAnimationFrame(animation);
    pointer.strength = 0;
    ripples.length = 0;
    sparks.length = 0;
    trail.length = 0;
    lastFrame = -Infinity;
    if (name === 'ink') return;
    if (motion.matches || scene.behavior === 'static') draw(0);
    else animation = requestAnimationFrame(frame);
  }

  // Keep both renderers warm; a selection only redraws the existing canvases.
  window.macSurfaceSelectWallpaper = next => {
    name = next === 'ink' || scenes[next] ? next : 'atlas';
    scene = scenes[name] ?? scenes.atlas;
    const isInk = name === 'ink';
    canvas.hidden = isInk;
    inkCanvas.hidden = !isInk;
    ink.setActive(isInk);
    document.title = isInk ? 'Ink Bloom' : scene.title;
    canvas.setAttribute('aria-label', document.title);
    delete window.macSurfacePointer;
    if (isInk) window.macSurfacePointer = ink.pointer;
    else if (scene.behavior !== 'animated' && scene.behavior !== 'static') {
      window.macSurfacePointer = emit;
    }
    pointer.at = -Infinity;
    pointer.strength = 0;
    trailSequence = 0;
    cancelAnimationFrame(animation);
    ripples.length = sparks.length = trail.length = 0;
    if (!isInk) resize();
    updateMotion();
  };
  canvas.addEventListener('pointermove', event => emit(event.clientX, event.clientY, false));
  canvas.addEventListener('pointerdown', event => emit(event.clientX, event.clientY, true));
  window.addEventListener('resize', () => { if (name !== 'ink') resize(); });
  motion.addEventListener('change', updateMotion);
  window.macSurfaceSelectWallpaper(location.hash.slice(1));
})();
