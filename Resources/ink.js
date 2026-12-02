function startInk(canvas, initiallyActive = true) {
if (typeof startInkGPU === 'function') {
  try {
    const renderer = startInkGPU(canvas, initiallyActive);
    if (renderer) return renderer;
  } catch (error) {
    console.warn('Ink Bloom is using its fallback renderer.', error);
  }
  const fallback = canvas.cloneNode();
  canvas.replaceWith(fallback);
  canvas = fallback;
}
const display = canvas.getContext('2d', { alpha: false });
const buffer = document.createElement('canvas');
const context = buffer.getContext('2d', { alpha: false });
const reduced = window.macSurfaceMotion ?? matchMedia('(prefers-reduced-motion: reduce)');
const blue = [.025, .32, 1];
const green = [.04, 1, .43];
let width, height, size, image, vx, vy, advX, advY, pressure, nextPressure, divergence, curl;
let pigment, nextPigment;
let lastInk = -Infinity;
let lastFrame = 0;
let needsClear = false;
let enabled = initiallyActive;
let animation = 0;
let lastPoint = null;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

function reset() {
  canvas.width = Math.max(1, Math.round(innerWidth * Math.min(devicePixelRatio, 1.5)));
  canvas.height = Math.max(1, Math.round(innerHeight * Math.min(devicePixelRatio, 1.5)));
  const longest = Math.max(canvas.width, canvas.height);
  width = Math.max(8, Math.round(192 * canvas.width / longest));
  height = Math.max(8, Math.round(192 * canvas.height / longest));
  size = width * height;
  const field = () => new Float32Array(size);
  [vx, vy, advX, advY, pressure, nextPressure, divergence, curl] = Array.from({length: 8}, field);
  pigment = [field(), field(), field()];
  nextPigment = [field(), field(), field()];
  buffer.width = width;
  buffer.height = height;
  image = context.createImageData(width, height);
  lastPoint = null;
  lastInk = -Infinity;
  needsClear = false;
  paint();
}

function drop(x, y, dx, dy, color, radius, amount) {
  const flowRadius = radius * 2.9;
  const reach = Math.ceil(flowRadius * 2.1);
  const speed = Math.hypot(dx, dy);
  const normalX = speed > .01 ? -dy / speed : 0;
  const normalY = speed > .01 ? dx / speed : 1;
  const offset = flowRadius * .54;
  const twist = .24 + Math.min(.54, speed * .33);
  for (let row = Math.max(1, Math.floor(y) - reach); row < Math.min(height - 1, y + reach); row++) {
    for (let col = Math.max(1, Math.floor(x) - reach); col < Math.min(width - 1, x + reach); col++) {
      const a = col - x, b = row - y;
      const distance = a * a + b * b;
      const cell = col + row * width;
      const flow = Math.exp(-distance / (flowRadius * flowRadius));
      const across = a * normalX + b * normalY;
      const spread = (across / flowRadius) * flow * .3;
      vx[cell] += dx * flow + normalX * spread;
      vy[cell] += dy * flow + normalY * spread;

      // The current acts over a much wider area than the point that deposits dye.
      // Opposing vortices roll the narrow ribbon outward as it travels.
      for (const direction of [-1, 1]) {
        const vxOffset = a - normalX * offset * direction;
        const vyOffset = b - normalY * offset * direction;
        const vortex = Math.exp(-(vxOffset * vxOffset + vyOffset * vyOffset)
                               / (flowRadius * flowRadius * .48)) * twist * direction;
        vx[cell] += vyOffset * vortex / flowRadius;
        vy[cell] -= vxOffset * vortex / flowRadius;
      }
      if (distance < radius * radius * 7) {
        const dye = amount * Math.exp(-distance / (radius * radius));
        for (let channel = 0; channel < 3; channel++) {
          pigment[channel][cell] = Math.min(5, pigment[channel][cell] + color[channel] * dye);
        }
      }
    }
  }
}

function sample(field, x, y) {
  x = clamp(x, .5, width - 1.501);
  y = clamp(y, .5, height - 1.501);
  const ix = Math.floor(x), iy = Math.floor(y), a = x - ix, b = y - iy;
  const i = ix + iy * width;
  return (field[i] * (1 - a) + field[i + 1] * a) * (1 - b)
       + (field[i + width] * (1 - a) + field[i + width + 1] * a) * b;
}

function advance() {
  for (let i = 0; i < size; i++) {
    const x = i % width - vx[i], y = Math.floor(i / width) - vy[i];
    advX[i] = sample(vx, x, y) * .991;
    advY[i] = sample(vy, x, y) * .991;
  }
  [vx, advX] = [advX, vx];
  [vy, advY] = [advY, vy];

  // Return some curl lost during advection so ink rolls into persistent eddies.
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = x + y * width;
      curl[i] = .5 * (vy[i + 1] - vy[i - 1] - vx[i + width] + vx[i - width]);
    }
  }
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = x + y * width;
      const dx = Math.abs(curl[i + 1]) - Math.abs(curl[i - 1]);
      const dy = Math.abs(curl[i + width]) - Math.abs(curl[i - width]);
      const force = .38 * curl[i] / (Math.hypot(dx, dy) + .025);
      vx[i] += dy * force;
      vy[i] -= dx * force;
    }
  }

  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = x + y * width;
      divergence[i] = .5 * (vx[i + 1] - vx[i - 1] + vy[i + width] - vy[i - width]);
    }
  }
  pressure.fill(0);
  for (let pass = 0; pass < 9; pass++) {
    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        const i = x + y * width;
        nextPressure[i] = .25 * (pressure[i - 1] + pressure[i + 1] + pressure[i - width] + pressure[i + width] - divergence[i]);
      }
    }
    [pressure, nextPressure] = [nextPressure, pressure];
  }
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = x + y * width;
      vx[i] -= .5 * (pressure[i + 1] - pressure[i - 1]);
      vy[i] -= .5 * (pressure[i + width] - pressure[i - width]);
    }
  }
  for (let i = 0; i < size; i++) {
    const x = i % width - vx[i], y = Math.floor(i / width) - vy[i];
    for (let channel = 0; channel < 3; channel++) {
      nextPigment[channel][i] = sample(pigment[channel], x, y) * .983;
    }
  }
  [pigment, nextPigment] = [nextPigment, pigment];
}

function paint() {
  const base = [4, 6, 13];
  for (let i = 0; i < size; i++) {
    const density = Math.max(pigment[1][i], pigment[2][i]);
    const highlight = .35 * Math.pow(density / (density + 1.25), 2);
    for (let channel = 0; channel < 3; channel++) {
      const dye = pigment[channel][i];
      const light = Math.pow(dye / (dye + .34), .66);
      image.data[i * 4 + channel] = base[channel] + (255 - base[channel]) * Math.min(1, light + highlight);
    }
    image.data[i * 4 + 3] = 255;
  }
  context.putImageData(image, 0, 0);
  display.imageSmoothingQuality = 'high';
  display.drawImage(buffer, 0, 0, canvas.width, canvas.height);
}

function trail(clientX, clientY, pressed = false) {
  if (!enabled || reduced.matches || !width) return;
  const now = performance.now();
  const x = clientX * width / innerWidth, y = clientY * height / innerHeight;
  const previous = now - lastInk < 180 ? lastPoint : null;
  const dx = previous ? x - previous.x : 0;
  const dy = previous ? y - previous.y : 0;
  if (previous && Math.hypot(dx, dy) < .08 && !pressed) return;
  const distance = Math.hypot(dx, dy);
  const steps = Math.min(36, Math.max(1, Math.ceil(distance / 1.35)));
  const radius = Math.max(1.45, Math.min(width, height) * .023) * (pressed ? 1.35 : 1);
  for (let step = 1; step <= steps; step++) {
    const fraction = step / steps;
    const px = x - dx * (1 - fraction), py = y - dy * (1 - fraction);
    const blend = .5 + .5 * Math.sin(px * .115 + py * .085 + now * .0025);
    const color = blue.map((component, index) => component + (green[index] - component) * blend);
    const push = 1.5 / (distance + 6);
    drop(px, py, dx * push + .05, dy * push - .07,
         color, radius, pressed ? .82 : .58);
  }
  lastPoint = { x, y };
  lastInk = now;
  needsClear = true;
}

window.macSurfacePointer = trail;
canvas.addEventListener('pointermove', (event) => trail(event.clientX, event.clientY, event.buttons !== 0));
canvas.addEventListener('pointerdown', (event) => trail(event.clientX, event.clientY, true));
canvas.addEventListener('pointerleave', () => { lastPoint = null; });
addEventListener('resize', reset);
reset();

function animate(now) {
  if (needsClear && (reduced.matches || now - lastInk > 14000)) {
    reset();
  } else if (needsClear && now - lastFrame >= 30) {
    lastFrame = now;
    advance();
    paint();
  }
  animation = requestAnimationFrame(animate);
}
if (enabled) animation = requestAnimationFrame(animate);
return {
  canvas,
  pointer: trail,
  setActive(value) {
    if (enabled === value) return;
    enabled = value;
    cancelAnimationFrame(animation);
    if (enabled) {
      reset();
      animation = requestAnimationFrame(animate);
    }
  }
};
}
