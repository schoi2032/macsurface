/* Ink travels through a screen-space fluid. The dye has its own finer grid so
   the flow can be solved cheaply without blurring the visible strands. */
function startInkGPU(canvas, initiallyActive = true) {
  const gl = canvas.getContext('webgl2', {
    alpha: false, antialias: false, depth: false, stencil: false
  });
  if (!gl || !gl.getExtension('EXT_color_buffer_float')) return false;

  const vertex = `#version 300 es
    out vec2 uv;
    void main() {
      vec2 position = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
      uv = position;
      gl_Position = vec4(position * 2.0 - 1.0, 0.0, 1.0);
    }`;
  const header = `#version 300 es
    precision highp float;
    in vec2 uv;
    out vec4 result;
    uniform sampler2D source, auxiliary;
    uniform vec2 grid, point, direction;
    uniform vec3 pigment;
    uniform float aspect, radius, strength, retention;
  `;
  function shader(type, code) {
    const object = gl.createShader(type);
    gl.shaderSource(object, code);
    gl.compileShader(object);
    if (!gl.getShaderParameter(object, gl.COMPILE_STATUS)) {
      throw new Error(gl.getShaderInfoLog(object));
    }
    return object;
  }

  const vertexShader = shader(gl.VERTEX_SHADER, vertex);
  function program(body) {
    const object = gl.createProgram();
    const fragment = shader(gl.FRAGMENT_SHADER, header + body);
    gl.attachShader(object, vertexShader);
    gl.attachShader(object, fragment);
    gl.linkProgram(object);
    gl.deleteShader(fragment);
    if (!gl.getProgramParameter(object, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(object));
    }
    const uniforms = {};
    for (let index = 0; index < gl.getProgramParameter(object, gl.ACTIVE_UNIFORMS); index++) {
      const { name } = gl.getActiveUniform(object, index);
      uniforms[name] = gl.getUniformLocation(object, name);
    }
    return { object, uniforms };
  }

  const advection = program(`
    void main() {
      vec2 velocity = texture(auxiliary, uv).xy;
      vec2 path = uv - velocity * grid;
      result = texture(source, clamp(path, 0.0, 1.0)) * retention;
    }
  `);

  const curlField = program(`
    void main() {
      float left = texture(source, uv - vec2(grid.x, 0)).y;
      float right = texture(source, uv + vec2(grid.x, 0)).y;
      float down = texture(source, uv - vec2(0, grid.y)).x;
      float up = texture(source, uv + vec2(0, grid.y)).x;
      result = vec4(0.5 * (right - left - up + down), 0, 0, 1);
    }
  `);

  const vorticity = program(`
    void main() {
      float left = abs(texture(auxiliary, uv - vec2(grid.x, 0)).x);
      float right = abs(texture(auxiliary, uv + vec2(grid.x, 0)).x);
      float down = abs(texture(auxiliary, uv - vec2(0, grid.y)).x);
      float up = abs(texture(auxiliary, uv + vec2(0, grid.y)).x);
      vec2 gradient = vec2(right - left, up - down);
      vec2 force = vec2(gradient.y, -gradient.x) / (length(gradient) + 0.09);
      vec2 velocity = texture(source, uv).xy;
      velocity += 0.52 * texture(auxiliary, uv).x * force;
      result = vec4(clamp(velocity, -12.0, 12.0), 0, 1);
    }
  `);

  const divergence = program(`
    void main() {
      vec2 center = texture(source, uv).xy;
      float left = uv.x < grid.x ? -center.x : texture(source, uv - vec2(grid.x, 0)).x;
      float right = uv.x > 1.0 - grid.x ? -center.x : texture(source, uv + vec2(grid.x, 0)).x;
      float down = uv.y < grid.y ? -center.y : texture(source, uv - vec2(0, grid.y)).y;
      float up = uv.y > 1.0 - grid.y ? -center.y : texture(source, uv + vec2(0, grid.y)).y;
      result = vec4(0.5 * (right - left + up - down), 0, 0, 1);
    }
  `);

  const jacobi = program(`
    void main() {
      float left = texture(source, uv - vec2(grid.x, 0)).x;
      float right = texture(source, uv + vec2(grid.x, 0)).x;
      float down = texture(source, uv - vec2(0, grid.y)).x;
      float up = texture(source, uv + vec2(0, grid.y)).x;
      result = vec4(0.25 * (left + right + down + up - texture(auxiliary, uv).x), 0, 0, 1);
    }
  `);

  const project = program(`
    void main() {
      float left = texture(auxiliary, uv - vec2(grid.x, 0)).x;
      float right = texture(auxiliary, uv + vec2(grid.x, 0)).x;
      float down = texture(auxiliary, uv - vec2(0, grid.y)).x;
      float up = texture(auxiliary, uv + vec2(0, grid.y)).x;
      result = vec4(texture(source, uv).xy - 0.5 * vec2(right - left, up - down), 0, 1);
    }
  `);

  const segment = `
    vec2 brushOffset() {
      vec2 offset = (uv - point) * vec2(aspect, 1.0);
      float along = clamp(dot(offset, direction) / max(dot(direction, direction), 0.000001), -1.0, 0.0);
      return offset - along * direction;
    }
  `;
  const stir = program(segment + `
    void main() {
      vec2 offset = brushOffset();
      vec2 heading = normalize(direction + vec2(0.00001, 0.0));
      vec2 normal = vec2(-heading.y, heading.x);
      vec2 a = (offset - normal * radius * 0.6) / radius;
      vec2 b = (offset + normal * radius * 0.6) / radius;
      vec2 roll = vec2(-a.y, a.x) * exp(-dot(a, a) * 2.4)
                - vec2(-b.y, b.x) * exp(-dot(b, b) * 2.4);
      float wake = exp(-dot(offset, offset) / (radius * radius));
      vec2 flow = (heading * wake + roll * 1.45) * strength;
      result = vec4(clamp(texture(source, uv).xy + flow, -12.0, 12.0), 0, 1);
    }
  `);

  const deposit = program(segment + `
    void main() {
      vec2 offset = brushOffset() / radius;
      float distance = dot(offset, offset);
      float core = exp(-distance * 3.8);
      float haze = exp(-distance * 0.9);
      vec3 dye = pigment * strength * (core + 0.19 * haze);
      result = vec4(min(texture(source, uv).rgb + dye, vec3(8.0)), 1.0);
    }
  `);

  const display = program(`
    void main() {
      vec3 dyed = texture(source, uv).rgb;
      vec3 upper = texture(source, uv + grid).rgb
                 + texture(source, uv + vec2(-grid.x, grid.y)).rgb;
      vec3 lower = texture(source, uv - grid).rgb
                 + texture(source, uv + vec2(grid.x, -grid.y)).rgb;
      vec3 light = 1.0 - exp(-1.39 * dyed - 0.085 * (upper + lower));
      float density = max(dyed.r, max(dyed.g, dyed.b));
      float ridge = clamp(dot(lower - upper, vec3(0.06, 0.20, 0.16)), -0.6, 0.6);
      float shine = 0.16 * smoothstep(0.8, 2.8, density);
      float edgeLight = max(ridge, 0.0) * smoothstep(0.012, 0.55, density);
      vec3 tint = vec3(0.44, 0.84, 1.0);
      vec3 litInk = light * (1.0 + 0.17 * ridge) + (shine + 0.13 * edgeLight) * tint;
      vec3 color = vec3(0.012, 0.017, 0.034) + litInk;
      result = vec4(clamp(color, 0.0, 1.0), 1);
    }
  `);

  function surface(width, height, smooth = false) {
    const texture = gl.createTexture();
    const framebuffer = gl.createFramebuffer();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, smooth ? gl.LINEAR : gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, smooth ? gl.LINEAR : gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, width, height, 0, gl.RGBA, gl.HALF_FLOAT, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
      throw new Error('Floating-point ink buffers are unavailable.');
    }
    return { width, height, texture, framebuffer };
  }

  let allocated = [];
  function allocate(width, height, smooth) {
    const target = surface(width, height, smooth);
    allocated.push(target);
    return target;
  }
  function pair(width, height, smooth) {
    return { read: allocate(width, height, smooth), write: allocate(width, height, smooth) };
  }
  function swap(pair) {
    [pair.read, pair.write] = [pair.write, pair.read];
  }
  function draw(pass, target, inputs = {}, values = {}) {
    gl.useProgram(pass.object);
    gl.bindFramebuffer(gl.FRAMEBUFFER, target?.framebuffer ?? null);
    gl.viewport(0, 0, target?.width ?? canvas.width, target?.height ?? canvas.height);
    let unit = 0;
    for (const [name, input] of Object.entries(inputs)) {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, input.texture);
      gl.uniform1i(pass.uniforms[name], unit++);
    }
    for (const [name, value] of Object.entries(values)) {
      const uniform = pass.uniforms[name];
      if (typeof value === 'number') gl.uniform1f(uniform, value);
      else if (value.length === 2) gl.uniform2fv(uniform, value);
      else gl.uniform3fv(uniform, value);
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  const reducedMotion = window.macSurfaceMotion ?? matchMedia('(prefers-reduced-motion: reduce)');
  const pending = [];
  const blue = [.018, .36, 1.0];
  const jade = [.025, .95, .3];
  let velocity, ink, pressure, spin, spread, grid, aspect;
  let lastPoint, lastInput = -Infinity, lastFrame = 0, active = false, lost = false;
  let idleVisibility = 1;
  let enabled = initiallyActive, animation = 0;
  gl.clearColor(0, 0, 0, 0);
  gl.bindVertexArray(gl.createVertexArray());

  const idleLimit = 12500;

  function paint() {
    const glow = 2.3 / ink.read.height;
    draw(display, null, {source: ink.read}, {grid: [glow / aspect, glow]});
  }
  function clear() {
    for (const surface of allocated) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, surface.framebuffer);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
    pending.length = 0;
    active = false;
    idleVisibility = 1;
    lastPoint = null;
    paint();
  }
  function resize() {
    for (const surface of allocated) {
      gl.deleteTexture(surface.texture);
      gl.deleteFramebuffer(surface.framebuffer);
    }
    allocated = [];
    const ratio = Math.min(devicePixelRatio, 2, 2880 / innerWidth, 1800 / innerHeight);
    canvas.width = Math.max(1, Math.round(innerWidth * ratio));
    canvas.height = Math.max(1, Math.round(innerHeight * ratio));
    aspect = canvas.width / canvas.height;
    const short = Math.min(canvas.width, canvas.height);
    function dimensions(limit) {
      const scale = Math.min(1, limit / short, (limit * 2.5) / Math.max(canvas.width, canvas.height));
      return [Math.max(4, Math.round(canvas.width * scale)), Math.max(4, Math.round(canvas.height * scale))];
    }
    const [width, height] = dimensions(156);
    velocity = pair(width, height, true);
    pressure = pair(width, height, false);
    spin = allocate(width, height, false);
    spread = allocate(width, height, false);
    grid = [1 / width, 1 / height];
    ink = pair(...dimensions(560), true);
    clear();
  }

  function pointer(x, y, pressed = false) {
    if (!enabled || reducedMotion.matches || lost) return;
    const now = performance.now();
    const point = [x / innerWidth, 1 - y / innerHeight];
    const previous = now - lastInput < 170 ? lastPoint : null;
    const direction = previous ? [(point[0] - previous[0]) * aspect, point[1] - previous[1]] : [0, 0];
    const distance = Math.hypot(...direction);
    if (previous && distance < .001 && !pressed) return;
    const hue = .5 + .5 * Math.sin(now * .0022 + point[0] * 5 - point[1] * 2);
    const pigment = blue.map((color, index) => color + (jade[index] - color) * hue);
    pending.push({point, direction, distance, pressed, pigment});
    if (pending.length > 10) pending.shift();
    lastPoint = point;
    lastInput = now;
    active = true;
  }

  function step(idleRetention) {
    for (const { point, direction, distance, pressed, pigment } of pending) {
      draw(stir, velocity.write, {source: velocity.read}, {
        point, direction, aspect, radius: .047,
        strength: Math.min(4.8, .48 + distance * 38)
      });
      swap(velocity);
      draw(deposit, ink.write, {source: ink.read}, {
        point, direction, aspect, pigment,
        radius: pressed ? .025 : .0185,
        strength: pressed ? 1.4 : .86
      });
      swap(ink);
    }
    pending.length = 0;

    draw(advection, velocity.write, {source: velocity.read, auxiliary: velocity.read}, {grid, retention: .991});
    swap(velocity);
    draw(curlField, spin, {source: velocity.read}, {grid});
    draw(vorticity, velocity.write, {source: velocity.read, auxiliary: spin}, {grid});
    swap(velocity);
    draw(divergence, spread, {source: velocity.read}, {grid});
    for (let pass = 0; pass < 12; pass++) {
      draw(jacobi, pressure.write, {source: pressure.read, auxiliary: spread}, {grid});
      swap(pressure);
    }
    draw(project, velocity.write, {source: velocity.read, auxiliary: pressure.read}, {grid});
    swap(velocity);
    draw(advection, ink.write, {source: ink.read, auxiliary: velocity.read}, {grid, retention: .983 * idleRetention});
    swap(ink);
  }

  function animate(now) {
    if (lost) return;
    if (active && (reducedMotion.matches || now - lastInput >= idleLimit)) {
      clear();
    } else if (active && now - lastFrame >= 22) {
      const fade = Math.max(0, (now - lastInput - 6500) / (idleLimit - 6500));
      const visibility = 1 - fade * fade * (3 - 2 * fade);
      const idleRetention = Math.min(1, visibility / Math.max(idleVisibility, 0.00001));
      step(idleRetention);
      idleVisibility = visibility;
      paint();
      lastFrame = now;
    }
    animation = requestAnimationFrame(animate);
  }

  resize();
  window.macSurfacePointer = pointer;
  canvas.addEventListener('pointermove', event => pointer(event.clientX, event.clientY, event.buttons !== 0));
  canvas.addEventListener('pointerdown', event => pointer(event.clientX, event.clientY, true));
  canvas.addEventListener('pointerleave', () => { lastPoint = null; });
  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    lost = true;
  });
  canvas.addEventListener('webglcontextrestored', () => location.reload());
  window.addEventListener('resize', resize);
  if (enabled) animation = requestAnimationFrame(animate);
  return {
    canvas,
    pointer,
    setActive(value) {
      if (enabled === value) return;
      enabled = value;
      cancelAnimationFrame(animation);
      if (enabled) {
        clear();
        animation = requestAnimationFrame(animate);
      }
    }
  };
}
