window.macSurfaceSurfaces = (() => {
  const header = `#version 300 es
    precision highp float;
    uniform vec2 resolution, pointer;
    uniform vec3 marks[6];
    uniform float time, influence;
    out vec4 outputColor;

    float noise(vec2 p) {
      vec2 cell = floor(p), f = fract(p);
      vec4 v = fract(sin(vec4(
        dot(cell, vec2(113.1, 271.9)), dot(cell + vec2(1, 0), vec2(113.1, 271.9)),
        dot(cell + vec2(0, 1), vec2(113.1, 271.9)),
        dot(cell + vec2(1), vec2(113.1, 271.9))
      )) * 43758.54);
      f = f * f * (3.0 - 2.0 * f);
      return mix(mix(v.x, v.y, f.x), mix(v.z, v.w, f.x), f.y);
    }
    float fbm(vec2 p) {
      float value = 0.0;
      float amplitude = 0.5;
      for (int i = 0; i < 5; ++i) {
        value += noise(p) * amplitude;
        p = mat2(1.76, 1.23, -1.23, 1.76) * p + 2.17;
        amplitude *= 0.5;
      }
      return value;
    }
    vec2 coordinate(vec2 pixel) { return (pixel - resolution * 0.5) / resolution.y; }
  `;

  const chrome = `
    float elevation(vec2 p) {
      vec2 warp = vec2(sin(p.y * 11.0 + time * 0.32), cos(p.x * 8.2 - time * 0.22));
      vec2 q = p + warp * 0.073;
      float surface = sin(q.x * 9.0 + q.y * 8.3 + time * 0.43) * 0.029
                    + sin(q.x * 14.1 - q.y * 15.0 - time * 0.62) * 0.012
                    + sin(length(q + vec2(0.39, -0.27)) * 21.0 - time * 0.39) * 0.009;
      vec2 cursor = p - coordinate(pointer);
      float r = length(cursor);
      surface += influence * (0.085 * exp(-r * r * 46.0) - 0.030 * exp(-pow((r - 0.19) * 17.0, 2.0)));
      for (int i = 0; i < 6; ++i) {
        vec2 delta = p - coordinate(marks[i].xy);
        float lengthSquared = dot(delta, delta);
        surface += marks[i].z * 0.026 * exp(-lengthSquared * 385.0);
      }
      return surface;
    }

    void main() {
      vec2 p = coordinate(gl_FragCoord.xy);
      float stepSize = 0.003;
      float dx = (elevation(p + vec2(stepSize, 0)) - elevation(p - vec2(stepSize, 0))) / (2.0 * stepSize);
      float dy = (elevation(p + vec2(0, stepSize)) - elevation(p - vec2(0, stepSize))) / (2.0 * stepSize);
      vec3 normal = normalize(vec3(-dx, -dy, 1));
      vec3 view = normalize(vec3(p * .45, -1));
      vec3 reflection = reflect(view, normal);
      float blueLight = pow(max(0.0, dot(reflection, normalize(vec3(-0.52, 0.42, 0.71)))), 7.0);
      float pinkLight = pow(max(0.0, dot(reflection, normalize(vec3(0.46, 0.22, 0.68)))), 16.0);
      float strip = exp(-pow((reflection.y - reflection.x * 0.14 + 0.24) * 14.0, 2.0));
      float edge = pow(1.0 - max(0.0, dot(normal, -view)), 2.8);
      vec3 color = vec3(.025, .031, .061) + vec3(.14, .37, .98) * blueLight * .79
                 + vec3(.68, .16, .92) * pinkLight * .68
                 + vec3(.59, .73, .98) * strip * .58
                 + vec3(.38, .24, .68) * edge * .47;
      color *= 1.0 - smoothstep(.25, 1.8, length(p)) * .35;
      outputColor = vec4(color, 1);
    }
  `;

  const clouds = `
    float channel(vec2 p) {
      float opening = influence * exp(-dot(p - coordinate(pointer), p - coordinate(pointer)) * 12.0);
      for (int i = 0; i < 6; ++i) {
        vec2 delta = p - coordinate(marks[i].xy);
        opening = max(opening, marks[i].z * .78 * exp(-dot(delta, delta) * 32.0));
      }
      return opening;
    }
    float density(vec2 p) {
      vec2 q = p * 4.6 + vec2(time * .063, time * -.029);
      vec2 flow = vec2(fbm(q * 1.03 + 4.5), fbm(q * 1.02 - 7.2));
      float billows = fbm(q + (flow - .5) * 2.0);
      return smoothstep(.31, .72, billows - channel(p) * .31);
    }
    void main() {
      vec2 p = coordinate(gl_FragCoord.xy);
      float front = density(p);
      float lit = density(p + vec2(.027, .041));
      float edge = max(0.0, front - lit);
      float moon = exp(-length((p - vec2(.25, .16)) * vec2(.92, 1.17)) * 2.8);
      vec3 clearSky = vec3(.015, .027, .062) + vec3(.13, .27, .48) * moon * (.22 + channel(p) * .33);
      vec3 cloud = mix(vec3(.06, .079, .16), vec3(.36, .44, .66), front * .73 + moon * .2);
      vec3 color = mix(clearSky, cloud, front) + vec3(.58, .71, 1.0) * edge * (.29 + moon * .31);
      outputColor = vec4(color, 1);
    }
  `;

  function createSurface(fragment) {
    const surface = document.createElement('canvas');
    const gl = surface.getContext('webgl2', { alpha: false, antialias: false, depth: false });
    if (!gl) return null;
    const program = gl.createProgram();
    const vertex = `#version 300 es
      void main() {
        vec2 position = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
        gl_Position = vec4(position * 2.0 - 1.0, 0.0, 1.0);
      }`;
    for (const [type, code] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, header + fragment]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, code);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        console.warn(gl.getShaderInfoLog(shader));
        return null;
      }
      gl.attachShader(program, shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
    const uniforms = Object.fromEntries(['resolution', 'pointer', 'marks[0]', 'time', 'influence']
      .map(name => [name, gl.getUniformLocation(program, name)]));
    gl.useProgram(program);
    gl.bindVertexArray(gl.createVertexArray());
    const marks = new Float32Array(18);
    return { surface, gl, uniforms, marks };
  }

  function scene(shader, fallbackColor) {
    let renderer;
    return function draw(t, {context, width, height, pointer, trail}) {
      if (renderer === undefined) renderer = createSurface(shader);
      if (!renderer) {
        const glow = context.createRadialGradient(pointer.x, pointer.y, 0,
          pointer.x, pointer.y, Math.max(width, height) * .58);
        glow.addColorStop(0, fallbackColor);
        glow.addColorStop(1, 'transparent');
        context.fillStyle = glow;
        context.fillRect(0, 0, width, height);
        return;
      }
      const { surface, gl, uniforms, marks } = renderer;
      const scale = Math.min(.85, 1440 / width, 900 / height);
      const w = Math.max(1, Math.round(width * scale));
      const h = Math.max(1, Math.round(height * scale));
      if (surface.width !== w || surface.height !== h) {
        surface.width = w;
        surface.height = h;
        gl.viewport(0, 0, w, h);
      }
      marks.fill(0);
      for (let i = 0; i < 6; i++) {
        const point = trail[trail.length - 1 - i * 4];
        if (!point) break;
        marks[i * 3] = point.x * w / width;
        marks[i * 3 + 1] = (height - point.y) * h / height;
        marks[i * 3 + 2] = Math.max(0, 1 - (t - point.at) / 2.8);
      }
      gl.uniform2f(uniforms.resolution, w, h);
      gl.uniform2f(uniforms.pointer, pointer.x * w / width, (height - pointer.y) * h / height);
      gl.uniform1f(uniforms.time, t);
      gl.uniform1f(uniforms.influence, pointer.strength);
      gl.uniform3fv(uniforms['marks[0]'], marks);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      context.drawImage(surface, 0, 0, width, height);
    };
  }

  return {
    chrome: { recordsTrail: true, title: 'Liquid Chrome', draw: scene(chrome, '#5b50a9'), colors: ['#10132a', '#283652', '#090d21'] },
    cloudbreaker: { recordsTrail: true, title: 'Cloudbreaker', draw: scene(clouds, '#324671'), colors: ['#121b32', '#2b3854', '#0d1527'] }
  };
})();
