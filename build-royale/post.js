// Camera finish: smooth edges, glow around bright things, sharper detail and a warm film colour grade.
'use strict';
const post = (() => {
  const gl2 = renderer.capabilities.isWebGL2;
  if (!gl2) return { render: () => renderer.render(scene, camera) };
  const opts = { depthBuffer: true, stencilBuffer: false };
  const full = new THREE.WebGLMultisampleRenderTarget(4, 4, opts);
  full.samples = navigator.maxTouchPoints > 0 ? 2 : 4; full.texture.encoding = THREE.sRGBEncoding;
  const small = [0, 1].map(() => new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false }));
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), stage = new THREE.Scene();
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); quad.frustumCulled = false; stage.add(quad);
  const pass = (uniforms, frag) => new THREE.ShaderMaterial({ uniforms, depthTest: false, depthWrite: false,
    vertexShader: 'varying vec2 v; void main() { v = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: 'varying vec2 v; uniform sampler2D map; ' + frag });
  const bright = pass({ map: { value: null }, px: { value: new THREE.Vector2() } }, `uniform vec2 px;
    void main() { vec3 c = vec3(0.0); for (int x = -1; x <= 1; x += 2) for (int y = -1; y <= 1; y += 2) c += texture2D(map, v + vec2(x, y) * px).rgb;
      c *= 0.25; float l = dot(c, vec3(0.299, 0.587, 0.114)); gl_FragColor = vec4(c * smoothstep(0.72, 1.0, l), 1.0); }`);
  const blur = pass({ map: { value: null }, dir: { value: new THREE.Vector2() } }, `uniform vec2 dir;
    void main() { vec3 c = texture2D(map, v).rgb * 0.227;
      c += (texture2D(map, v + dir * 1.385).rgb + texture2D(map, v - dir * 1.385).rgb) * 0.316;
      c += (texture2D(map, v + dir * 3.23).rgb + texture2D(map, v - dir * 3.23).rgb) * 0.07;
      gl_FragColor = vec4(c, 1.0); }`);
  const grade = pass({ map: { value: null }, glow: { value: null }, px: { value: new THREE.Vector2() } }, `uniform sampler2D glow; uniform vec2 px;
    void main() { vec3 c = texture2D(map, v).rgb;
      vec3 around = (texture2D(map, v + vec2(px.x, 0.0)).rgb + texture2D(map, v - vec2(px.x, 0.0)).rgb + texture2D(map, v + vec2(0.0, px.y)).rgb + texture2D(map, v - vec2(0.0, px.y)).rgb) * 0.25;
      c += clamp(c - around, -0.08, 0.08) * 0.55;
      c += texture2D(glow, v).rgb * 0.45;
      float l = dot(c, vec3(0.299, 0.587, 0.114));
      c = mix(vec3(l), c, 1.04);
      c = mix(c, c * c * (3.0 - 2.0 * c), 0.22);
      c *= mix(vec3(0.96, 0.99, 1.06), vec3(1.04, 1.01, 0.95), smoothstep(0.15, 0.75, l));
      vec2 d = v - 0.5; c *= 1.0 - dot(d, d) * 0.32;
      gl_FragColor = vec4(c, 1.0); }`);
  let w = 0, h = 0;
  const size = new THREE.Vector2();
  function draw(material, target) { quad.material = material; renderer.setRenderTarget(target); renderer.render(stage, cam); }
  renderer.info.autoReset = false;
  return {
    render() {
      renderer.info.reset();
      if (quality < 2) { renderer.render(scene, camera); return; } // slow phone: plain picture
      renderer.getDrawingBufferSize(size);
      if (size.x !== w || size.y !== h) { w = size.x; h = size.y; full.setSize(w, h); for (const t of small) t.setSize(w >> 2, h >> 2); }
      renderer.setRenderTarget(full); renderer.render(scene, camera);
      bright.uniforms.map.value = full.texture; bright.uniforms.px.value.set(1 / w, 1 / h); draw(bright, small[0]);
      blur.uniforms.map.value = small[0].texture; blur.uniforms.dir.value.set(4 / w, 0); draw(blur, small[1]);
      blur.uniforms.map.value = small[1].texture; blur.uniforms.dir.value.set(0, 4 / h); draw(blur, small[0]);
      grade.uniforms.map.value = full.texture; grade.uniforms.glow.value = small[0].texture; grade.uniforms.px.value.set(1 / w, 1 / h); draw(grade, null);
    },
  };
})();
