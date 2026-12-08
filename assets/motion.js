function initLiquidChrome(motion){
  const mount = document.querySelector('.liquid-frame');
  const canvas = document.getElementById('liquidCanvas');
  if(!mount || !canvas) return;

  const gl = canvas.getContext('webgl', { alpha:true, antialias:true, depth:false, stencil:false, premultipliedAlpha:true });
  if (!gl) return;

  const vertSrc = `
    attribute vec2 aPosition;
    varying vec2 vUv;
    void main(){
      vUv = (aPosition + 1.0) * 0.5;
      gl_Position = vec4(aPosition, 0.0, 1.0);
    }
  `;

  const fragSrc = `
    precision highp float;
    varying vec2 vUv;

    uniform float uTime;
    uniform vec2  uResolution;
    uniform vec3  uBaseColor;
    uniform vec3  uAccentColor;
    uniform float uAccentMix;   // how much silver to blend
    uniform float uAmplitude;
    uniform float uFrequencyX;
    uniform float uFrequencyY;
    uniform vec2  uMouse;       // kept fixed (non-interactive)

    // simple "chrome" bands + fresnel-ish boost
    float metallicMask(vec2 uv, float t){
      float bx = sin(uv.x * 7.0 - t * 0.8);
      float by = cos(uv.y * 5.0 + t * 0.6);
      float bands = abs(bx * by);              // interference pattern
      bands = pow(bands, 1.2);                 // harder edges
      float vign = smoothstep(1.3, 0.25, length(uv));
      // Fake fresnel: brighter at edges (higher |uv|)
      float fres = smoothstep(0.2, 1.0, length(uv));
      return clamp(bands * vign * (0.65 + 0.35 * fres), 0.0, 1.0);
    }

    vec4 renderImage(vec2 uvCoord){
      vec2 fragCoord = uvCoord * uResolution.xy;
      vec2 uv = (2.0 * fragCoord - uResolution.xy) / min(uResolution.x, uResolution.y);

      // Organic warping
      for (float i = 1.0; i < 10.0; i++){
        uv.x += uAmplitude / i * cos(i * uFrequencyX * uv.y + uTime + uMouse.x * 3.14159);
        uv.y += uAmplitude / i * cos(i * uFrequencyY * uv.x + uTime + uMouse.y * 3.14159);
      }

      // Base field (pink)
      vec3 baseCol = uBaseColor / abs(sin(uTime - uv.y - uv.x));

      // Metallic mask (0..1), stronger = more silver
      float m = metallicMask(uv, uTime);
      vec3 mixed = mix(baseCol, uAccentColor, m * uAccentMix);

      // Gentle tone-map so highlights don't nuke detail
      mixed = mixed / (mixed + vec3(0.6));

      return vec4(mixed, 1.0);
    }

    void main(){
      vec4 col = vec4(0.0);
      for (int i=-1; i<=1; i++){
        for (int j=-1; j<=1; j++){
          vec2 offset = vec2(float(i), float(j)) * (1.0 / min(uResolution.x, uResolution.y));
          col += renderImage(vUv + offset);
        }
      }
      gl_FragColor = col / 9.0;
    }
  `;

  function compile(type, src){
    const sh = gl.createShader(type); gl.shaderSource(sh, src); gl.compileShader(sh);
    if(!gl.getShaderParameter(sh, gl.COMPILE_STATUS)){ console.error('Shader compile error:', gl.getShaderInfoLog(sh)); gl.deleteShader(sh); return null; }
    return sh;
  }

  const vs = compile(gl.VERTEX_SHADER,   vertSrc);
  const fs = compile(gl.FRAGMENT_SHADER, fragSrc);
  if (!vs || !fs) return;
  const prog = gl.createProgram();
  gl.attachShader(prog, vs); gl.attachShader(prog, fs); gl.linkProgram(prog);
  if(!gl.getProgramParameter(prog, gl.LINK_STATUS)){ console.error('Program link error:', gl.getProgramInfoLog(prog)); return; }
  gl.useProgram(prog);

  // Full-screen triangle
  const verts = new Float32Array([ -1,-1,  3,-1,  -1,3 ]);
  const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);
  const aPos = gl.getAttribLocation(prog, 'aPosition'); gl.enableVertexAttribArray(aPos); gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

  // Uniforms
  const uTime       = gl.getUniformLocation(prog, 'uTime');
  const uResolution = gl.getUniformLocation(prog, 'uResolution');
  const uBaseColor  = gl.getUniformLocation(prog, 'uBaseColor');
  const uAccentColor= gl.getUniformLocation(prog, 'uAccentColor');
  const uAccentMix  = gl.getUniformLocation(prog, 'uAccentMix');
  const uAmplitude  = gl.getUniformLocation(prog, 'uAmplitude');
  const uFrequencyX = gl.getUniformLocation(prog, 'uFrequencyX');
  const uFrequencyY = gl.getUniformLocation(prog, 'uFrequencyY');
  const uMouse      = gl.getUniformLocation(prog, 'uMouse');

  // Theme (NOTE: colours are 0..1 — not 0..255)
  gl.uniform3f(uBaseColor,   1.00, 0.56, 0.82);  // pink
  gl.uniform3f(uAccentColor, 0.90, 0.92, 0.98);  // cool silver
  gl.uniform1f(uAccentMix,   0.65);              // 0..1 — increase for more silver
  gl.uniform1f(uAmplitude,   0.45);              // wave strength
  gl.uniform1f(uFrequencyX,  3.0);
  gl.uniform1f(uFrequencyY,  2.6);

  // Non-interactive: fixed centre (no handlers added)
  gl.uniform2f(uMouse, 0.5, 0.5);

  let previousFrame = 0;
  let speed = 1;
  let frameId = 0;
  let visible = true;
  let lastTime = 0;

  function draw(time) {
    gl.uniform1f(uTime, time);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function resize() {
    const scale = Math.min(window.devicePixelRatio || 1, 1.5);
    canvas.width = Math.max(1, Math.round(mount.clientWidth * scale));
    canvas.height = Math.max(1, Math.round(mount.clientHeight * scale));
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(uResolution, canvas.width, canvas.height);
    draw(lastTime);
  }

  function animate(now) {
    if (previousFrame) lastTime += (now - previousFrame) * speed / 2500;
    previousFrame = now;
    draw(lastTime);
    frameId = requestAnimationFrame(animate);
  }

  function syncAnimation() {
    const shouldPlay = visible && !document.hidden && !motion.matches && speed > 0;
    if (shouldPlay && !frameId) frameId = requestAnimationFrame(animate);
    if (!shouldPlay && frameId) {
      cancelAnimationFrame(frameId);
      frameId = 0;
      previousFrame = 0;
    }
  }

  const controls = document.getElementById('lab-controls');
  if (controls) {
    const { colour, distortion, speed: speedInput } = controls.elements;
    function updateControls() {
      const rgb = colour.value.slice(1).match(/../g).map(channel => parseInt(channel, 16) / 255);
      gl.uniform3fv(uBaseColor, rgb);
      gl.uniform1f(uAmplitude, distortion.valueAsNumber);
      speed = speedInput.valueAsNumber;
      draw(lastTime);
      syncAnimation();
    }
    controls.addEventListener('input', updateControls);
    controls.addEventListener('reset', () => queueMicrotask(updateControls));
    controls.hidden = false;
    document.getElementById('lab-unavailable').hidden = true;
  }

  resize();
  new ResizeObserver(resize).observe(mount);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    syncAnimation();
  }).observe(mount);
  document.addEventListener('visibilitychange', syncAnimation);
  motion.addEventListener('change', syncAnimation);
  syncAnimation();
}

const motion = matchMedia('(prefers-reduced-motion: reduce)');
const hero = document.querySelector('.liquid-hero');
const layers = hero ? [...hero.querySelectorAll('[data-depth]')] : [];
let scrollFrame = 0;

function updateParallax() {
  scrollFrame = 0;
  const scroll = motion.matches ? 0 : Math.min(window.scrollY, hero.offsetHeight);
  for (const layer of layers) layer.style.setProperty('--parallax-y', `${scroll * Number(layer.dataset.depth)}px`);
}

if (hero) {
  window.addEventListener('scroll', () => {
    if (!scrollFrame && !motion.matches) scrollFrame = requestAnimationFrame(updateParallax);
  }, { passive: true });
  motion.addEventListener('change', updateParallax);
  updateParallax();
}
initLiquidChrome(motion);
