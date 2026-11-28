import * as THREE from 'three'

/*
 * Procedural VLCC-style crude oil tanker.
 * Units: 1 ≈ 26 m. x = length (stern -5 → bow +5.4), y = up, z = beam.
 */

const X0 = -5
const X1 = 5.4
const HB = 0.85 // half beam

const hb = (x: number) => {
  if (x > 2.4) {
    const t = Math.min(1, (x - 2.4) / (X1 - 2.4))
    return HB * Math.sqrt(Math.max(0, 1 - t * t))
  }
  if (x < -3.3) {
    const t = (-3.3 - x) / (-3.3 - X0)
    return HB * (1 - 0.2 * t * t)
  }
  return HB
}
const keel = (x: number) => {
  if (x > 4.3) {
    const t = (x - 4.3) / (X1 - 4.3)
    return 0.32 * t * t
  }
  if (x < -3.5) return 0.52 * Math.pow((-3.5 - x) / (-3.5 - X0), 1.4)
  return 0
}
export const deckZ = (x: number) => (x > 3.4 ? 1 + 0.14 * ((x - 3.4) / (X1 - 3.4)) ** 2 : 1)
const fullness = (x: number) => {
  if (x > 2.4) return 9 - 6.5 * Math.pow((x - 2.4) / (X1 - 2.4), 0.8)
  if (x < -3.3) return 9 - 5.5 * ((-3.3 - x) / (-3.3 - X0))
  return 9
}

function hullTexture() {
  const c = document.createElement('canvas')
  c.width = 4
  c.height = 512
  const g = c.getContext('2d')!
  const band = (v0: number, v1: number, color: string) => {
    g.fillStyle = color
    g.fillRect(0, (1 - v1) * 512, 4, (v1 - v0) * 512)
  }
  const v = (z: number) => z / 1.2
  band(0, v(0.44), '#8f2a20') // antifouling
  band(v(0.44), v(0.52), '#1a1a1a') // boot top
  band(v(0.52), v(0.97), '#12293d') // topside navy
  band(v(0.97), 1, '#e9e7e1') // sheer strake
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

function buildHull() {
  const S = 90
  const M = 22
  const R = 2 * M + 1
  const pos: number[] = []
  const uv: number[] = []
  const idx: number[] = []
  for (let i = 0; i < S; i++) {
    const x = X0 + ((X1 - X0) * i) / (S - 1)
    const b = hb(x)
    const k = keel(x)
    const d = deckZ(x)
    const n = fullness(x)
    for (let r = 0; r < R; r++) {
      const j = Math.abs(r - M)
      const side = r < M ? -1 : 1
      const phi = (-Math.PI / 2) * (1 - j / M)
      const c = Math.max(0, Math.cos(phi))
      const s = Math.max(0, -Math.sin(phi))
      const y = b * Math.pow(c, 2 / n)
      const z = d - (d - k) * Math.pow(s, 2 / n)
      pos.push(x, z, side * y)
      uv.push((x - X0) / (X1 - X0), z / 1.2)
    }
  }
  for (let i = 0; i < S - 1; i++)
    for (let r = 0; r < R - 1; r++) {
      const a = i * R + r
      const b = a + R
      idx.push(a, b, a + 1, b, b + 1, a + 1)
    }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  geo.setIndex(idx)
  geo.computeVertexNormals()

  // Transom: fan from centre to the stern section ring.
  const tpos: number[] = []
  const cz = (keel(X0) + deckZ(X0)) / 2
  for (let r = 0; r < R - 1; r++) {
    tpos.push(X0, cz, 0, pos[r * 3], pos[r * 3 + 1], pos[r * 3 + 2], pos[(r + 1) * 3], pos[(r + 1) * 3 + 1], pos[(r + 1) * 3 + 2])
  }
  tpos.push(X0, cz, 0, pos[(R - 1) * 3], pos[(R - 1) * 3 + 1], pos[(R - 1) * 3 + 2], pos[0], pos[1], pos[2])
  const transom = new THREE.BufferGeometry()
  transom.setAttribute('position', new THREE.Float32BufferAttribute(tpos, 3))
  transom.computeVertexNormals()

  // Cambered deck surface.
  const K = 9
  const dpos: number[] = []
  const didx: number[] = []
  for (let i = 0; i < S; i++) {
    const x = X0 + ((X1 - X0) * i) / (S - 1)
    const b = hb(x)
    for (let k = 0; k < K; k++) {
      const t = -1 + (2 * k) / (K - 1)
      dpos.push(x, deckZ(x) + 0.025 * (1 - t * t) * (b / HB), t * b)
    }
  }
  for (let i = 0; i < S - 1; i++)
    for (let k = 0; k < K - 1; k++) {
      const a = i * K + k
      didx.push(a, a + 1, a + K, a + 1, a + K + 1, a + K)
    }
  const deck = new THREE.BufferGeometry()
  deck.setAttribute('position', new THREE.Float32BufferAttribute(dpos, 3))
  deck.setIndex(didx)
  deck.computeVertexNormals()

  return { geo, transom, deck }
}

function textTexture(lines: string[], w = 1024, h = 128) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const g = c.getContext('2d')!
  g.fillStyle = '#ffffff'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  const size = h / (lines.length + 0.6)
  g.font = `700 ${size}px "Space Mono", "Arial Black", sans-serif`
  lines.forEach((l, i) => g.fillText(l.split('').join(String.fromCharCode(8202)), w / 2, (h / (lines.length + 1)) * (i + 1)))
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 4
  return t
}

export function buildTanker() {
  const ship = new THREE.Group()
  const std = (color: number | string, rough = 0.6, metal = 0.15) =>
    new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal })

  const M = {
    hull: new THREE.MeshStandardMaterial({ map: hullTexture(), roughness: 0.55, metalness: 0.2, side: THREE.DoubleSide }),
    navy: std('#12293d', 0.55, 0.2),
    deck: std('#3c6a50', 0.85, 0.05),
    white: std('#f1f0ea', 0.45, 0.05),
    glass: std('#0c1822', 0.15, 0.6),
    pipe: std('#c9c6bd', 0.4, 0.5),
    steel: std('#5a6168', 0.45, 0.6),
    yellow: std('#e7b52a', 0.5, 0.2),
    red: std('#b3261e', 0.5, 0.2),
    orange: std('#ff6a13', 0.45, 0.05),
    blue: std('#00a8e8', 0.4, 0.2),
    black: std('#141414', 0.6, 0.2),
  }

  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, p: [number, number, number] = [0, 0, 0], parent: THREE.Object3D = ship) => {
    const m = new THREE.Mesh(geo, mat)
    m.position.set(...p)
    m.castShadow = true
    m.receiveShadow = true
    parent.add(m)
    return m
  }
  const box = (w: number, h: number, d: number, mat: THREE.Material, p: [number, number, number]) =>
    add(new THREE.BoxGeometry(w, h, d), mat, p)
  const cyl = (r: number, len: number, mat: THREE.Material, p: [number, number, number], axis: 'x' | 'y' | 'z' = 'y', seg = 12) => {
    const g = new THREE.CylinderGeometry(r, r, len, seg)
    if (axis === 'x') g.rotateZ(Math.PI / 2)
    if (axis === 'z') g.rotateX(Math.PI / 2)
    return add(g, mat, p)
  }

  // ---- Hull & deck ----
  const { geo, transom, deck } = buildHull()
  add(geo, M.hull)
  add(transom, M.navy)
  add(deck, M.deck)

  // Deck railings
  const rail: number[] = []
  for (const side of [-1, 1]) {
    for (let x = -4.95; x < 5.2; x += 0.08) {
      const x2 = x + 0.08
      const y1 = deckZ(x) + 0.07
      const y2 = deckZ(x2) + 0.07
      rail.push(x, y1, side * hb(x) * 0.98, x2, y2, side * hb(x2) * 0.98)
      if (Math.round(x / 0.08) % 3 === 0) rail.push(x, deckZ(x), side * hb(x) * 0.98, x, y1, side * hb(x) * 0.98)
    }
  }
  const railGeo = new THREE.BufferGeometry()
  railGeo.setAttribute('position', new THREE.Float32BufferAttribute(rail, 3))
  ship.add(new THREE.LineSegments(railGeo, new THREE.LineBasicMaterial({ color: '#d8d6cf' })))

  // ---- Cargo deck: pipe rack, catwalk, tank domes ----
  for (const dz of [-0.16, -0.08, 0, 0.08]) cyl(0.022, 7.1, M.pipe, [0.35, 1.13, dz], 'x', 8)
  for (let x = -3.1; x <= 3.8; x += 0.5) {
    box(0.03, 0.12, 0.34, M.steel, [x, 1.07, -0.04])
  }
  box(7.1, 0.015, 0.1, M.steel, [0.35, 1.27, 0.24]) // catwalk
  for (let x = -3.1; x <= 3.8; x += 0.7) box(0.02, 0.24, 0.02, M.steel, [x, 1.14, 0.24])
  for (let i = 0; i < 6; i++) {
    const x = -2.6 + i * 1.05
    for (const z of [-0.5, 0.5]) {
      cyl(0.06, 0.05, M.pipe, [x, 1.04, z], 'y', 14)
      cyl(0.025, 0.14, M.red, [x + 0.25, 1.08, z * 0.7], 'y', 8) // vent / PV valve
    }
    box(0.04, 0.05, 1.3, M.steel, [x + 0.52, 1.03, 0]) // transverse web walk
  }

  // Midship manifold
  for (const dx of [-0.12, -0.04, 0.04, 0.12]) {
    cyl(0.026, 1.6, M.red, [0.3 + dx, 1.12, 0], 'z', 8)
    for (const s of [-1, 1]) cyl(0.04, 0.05, M.yellow, [0.3 + dx, 1.12, s * 0.78], 'z', 10)
  }
  box(0.5, 0.02, 1.62, M.steel, [0.3, 1.04, 0])

  // Hose-handling cranes
  for (const s of [-1, 1]) {
    cyl(0.045, 0.55, M.white, [0.75, 1.3, s * 0.55])
    const boom = new THREE.CylinderGeometry(0.022, 0.03, 1.0, 8)
    boom.translate(0, 0.5, 0)
    const b = add(boom, M.yellow, [0.75, 1.55, s * 0.55])
    b.rotation.set(s * 0.55, 0, -0.95)
    box(0.12, 0.1, 0.12, M.white, [0.75, 1.6, s * 0.55])
  }

  // ---- Forecastle ----
  box(0.9, 0.08, 0.9, M.deck, [4.55, 1.12, 0])
  for (const s of [-1, 1]) {
    cyl(0.06, 0.12, M.black, [4.6, 1.21, s * 0.25], 'z', 12) // windlass drums
    box(0.1, 0.1, 0.06, M.black, [4.95, 0.9, s * hb(4.95) * 0.95]) // hawse / anchor
  }
  cyl(0.025, 0.9, M.white, [4.3, 1.6, 0]) // foremast
  box(0.04, 0.03, 0.4, M.white, [4.3, 1.9, 0])
  cyl(0.02, 0.06, M.yellow, [4.3, 2.08, 0])

  // ---- Accommodation block ----
  const ax = -4.0
  const levels = 5
  const lh = 0.22
  for (let i = 0; i < levels; i++) {
    const w = 1.5 - i * 0.04
    const len = 1.15 - i * 0.03
    const y = 1.0 + lh * i + lh / 2
    box(len, lh, w, M.white, [ax, y, 0])
    // window bands on front and sides
    box(len + 0.012, 0.055, w * 0.86, M.glass, [ax, y + 0.02, 0])
    box(len * 0.82, 0.055, w + 0.012, M.glass, [ax, y + 0.02, 0])
    box(len + 0.03, 0.012, w + 0.03, M.white, [ax, y + lh / 2, 0]) // deck edge lip
  }
  const bridgeY = 1.0 + lh * levels
  box(0.9, 0.24, 1.25, M.white, [ax + 0.05, bridgeY + 0.12, 0]) // wheelhouse
  box(0.92, 0.09, 1.27, M.glass, [ax + 0.05, bridgeY + 0.15, 0]) // bridge windows
  box(0.5, 0.06, 2.05, M.white, [ax + 0.25, bridgeY + 0.05, 0]) // bridge wings
  box(0.52, 0.04, 2.08, M.glass, [ax + 0.25, bridgeY + 0.09, 0])
  box(1.0, 0.03, 1.35, M.white, [ax + 0.05, bridgeY + 0.255, 0]) // roof

  // Radar mast + rotating scanners
  cyl(0.03, 0.55, M.white, [ax - 0.1, bridgeY + 0.53, 0])
  box(0.05, 0.03, 0.7, M.white, [ax - 0.1, bridgeY + 0.62, 0])
  const radars: THREE.Mesh[] = []
  for (const [dx, dy] of [[0.18, 0.32], [-0.1, 0.82]] as const) {
    cyl(0.02, 0.05, M.steel, [ax + dx, bridgeY + dy - 0.03, 0])
    radars.push(box(0.03, 0.025, 0.36, M.white, [ax + dx, bridgeY + dy, 0]))
  }

  // Funnel (raked, elliptical)
  const fun = new THREE.Group()
  fun.position.set(-4.72, 1.0, 0)
  fun.rotation.z = 0.08
  ship.add(fun)
  const fgeo = (h: number, r: number) => {
    const g = new THREE.CylinderGeometry(r, r * 1.05, h, 24)
    g.scale(1.25, 1, 0.75)
    return g
  }
  add(fgeo(1.25, 0.24), M.navy, [0, 0.95, 0], fun)
  add(fgeo(0.16, 0.245), M.blue, [0, 1.3, 0], fun)
  add(fgeo(0.1, 0.245), M.black, [0, 1.62, 0], fun)
  cyl(0.05, 0.15, M.black, [-4.74, 2.72, 0.06])
  cyl(0.04, 0.12, M.black, [-4.7, 2.7, -0.08])

  // Free-fall lifeboat on stern ramp + provision cranes
  const lb = new THREE.Group()
  lb.position.set(-4.82, 1.45, 0)
  lb.rotation.z = 0.5
  ship.add(lb)
  const capsule = new THREE.CapsuleGeometry(0.11, 0.38, 6, 14)
  capsule.rotateZ(Math.PI / 2)
  add(capsule, M.orange, [0, 0.05, 0], lb)
  add(new THREE.BoxGeometry(0.62, 0.03, 0.3), M.steel, [0, -0.07, 0], lb)
  for (const s of [-1, 1]) {
    cyl(0.03, 0.4, M.white, [-3.25, 1.2, s * 0.62])
    const g = new THREE.CylinderGeometry(0.015, 0.02, 0.6, 6)
    g.translate(0, 0.3, 0)
    add(g, M.yellow, [-3.25, 1.38, s * 0.62]).rotation.set(0, 0, -1.1)
  }
  for (const s of [-1, 1]) box(0.25, 0.1, 0.12, M.orange, [-3.55, 1.18, s * 0.78]) // rescue boats

  // ---- Name decals ----
  const nameMat = new THREE.MeshBasicMaterial({ map: textTexture(['SEAMARINER']), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })
  for (const s of [-1, 1]) {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.175), nameMat)
    p.position.set(2.05, 0.8, s * (HB + 0.004))
    if (s < 0) p.rotation.y = Math.PI
    ship.add(p)
  }
  const stern = new THREE.Mesh(
    new THREE.PlaneGeometry(1.0, 0.25),
    new THREE.MeshBasicMaterial({ map: textTexture(['SEAMARINER', 'MONROVIA'], 1024, 256), transparent: true, depthWrite: false }),
  )
  stern.position.set(X0 - 0.004, 0.82, 0)
  stern.rotation.y = -Math.PI / 2
  ship.add(stern)

  // ---- Stern discharge marker (investigation pin) ----
  const pin = new THREE.Mesh(new THREE.SphereGeometry(0.07, 16, 16), new THREE.MeshBasicMaterial({ color: '#ef4444' }))
  pin.position.set(-4.95, 1.55, 0.62)
  ship.add(pin)
  const pinLine = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-4.95, 0.5, 0.62), new THREE.Vector3(-4.95, 1.55, 0.62)])
  ship.add(new THREE.Line(pinLine, new THREE.LineBasicMaterial({ color: '#ef4444' })))

  return { ship, radars, pin }
}

/* ---------------- Ocean ---------------- */

const oceanVert = /* glsl */ `
uniform float uTime;
varying vec3 vWorld;
float swell(vec2 p){
  return sin(p.x*0.55 + uTime*0.9)*0.035 + sin(p.y*0.7 - uTime*0.7 + p.x*0.2)*0.03 + sin((p.x+p.y)*1.3 + uTime*1.6)*0.012;
}
void main(){
  vec4 w = modelMatrix * vec4(position, 1.0);
  w.y += swell(w.xz);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`

const oceanFrag = /* glsl */ `
uniform float uTime;
uniform vec3 uDeep;
uniform vec3 uSky;
uniform vec3 uHorizon;
uniform vec3 uSun;
varying vec3 vWorld;

float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
float noise(vec2 p){
  vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y);
}
float fbm(vec2 p){ float v=0., a=.5; for(int i=0;i<5;i++){ v+=a*noise(p); p*=2.03; a*=.5; } return v; }

float ripples(vec2 p){
  return fbm(p*1.6 + vec2(uTime*0.25, uTime*0.12))*0.6 + fbm(p*4.1 - vec2(uTime*0.4, -uTime*0.2))*0.4;
}

void main(){
  vec2 p = vWorld.xz;

  // Oil slick trailing aft: smooths capillary ripples (that's what SAR sees) and shows a thin-film sheen.
  vec2 sp = p - vec2(-9.5, 1.4);
  sp.x *= 0.38; sp.y += sin(p.x*0.4 + uTime*0.2)*0.4;
  float slickShape = 1.0 - length(sp)/2.2 + (fbm(p*0.55 + uTime*0.03) - 0.5)*0.9;
  float slick = smoothstep(0.0, 0.25, slickShape) * smoothstep(-5.2, -6.2, p.x);

  float e = 0.04;
  float amp = mix(0.55, 0.06, slick);
  float h0 = ripples(p);
  vec3 n = normalize(vec3(-(ripples(p+vec2(e,0.))-h0)/e*amp*0.08, 1.0, -(ripples(p+vec2(0.,e))-h0)/e*amp*0.08));
  n = normalize(n + vec3(-cos(p.x*0.55+uTime*0.9)*0.02, 0.0, -cos(p.y*0.7-uTime*0.7+p.x*0.2)*0.02));

  vec3 v = normalize(cameraPosition - vWorld);
  float fres = 0.03 + 0.97*pow(1.0 - max(dot(n, v), 0.0), 5.0);
  vec3 r = reflect(-v, n);
  vec3 sky = mix(uHorizon, uSky, clamp(r.y*1.8, 0.0, 1.0));
  vec3 col = mix(uDeep, sky, fres);

  // Subsurface tint from wave crests
  col += vec3(0.0, 0.05, 0.06) * smoothstep(0.45, 0.8, h0);

  // Thin-film iridescence on the slick
  float th = fbm(p*0.9 + uTime*0.05)*3.0 + slickShape*2.0;
  vec3 irid = 0.5 + 0.5*cos(6.2831*(th + vec3(0.0, 0.33, 0.67)));
  col = mix(col, mix(vec3(0.02,0.02,0.03), irid*0.55, 0.45*fres + 0.25), slick*0.85);

  // Sun glint
  vec3 L = normalize(uSun);
  float spec = pow(max(dot(r, L), 0.0), mix(220.0, 900.0, slick)) * mix(3.0, 5.0, slick);
  col += spec * vec3(1.0, 0.92, 0.8);

  // Foam: hull-hugging bow/side wash + stern wake moving aft
  vec2 q = p / vec2(5.5, 0.92);
  float hullD = length(q * vec2(1.0, 1.0));
  float flow = fbm(vec2(p.x*2.2 + uTime*1.6, p.y*3.0));
  float hug = smoothstep(1.18, 0.98, hullD) * smoothstep(0.9, 1.0, hullD + 0.05);
  float wakeW = 0.55 + max(0.0, -5.0 - p.x)*0.22;
  float wake = (1.0 - smoothstep(0.0, wakeW, abs(p.y))) * smoothstep(-4.6, -5.4, p.x) * exp((p.x + 5.0)*0.09);
  float foam = (hug*1.2 + wake) * smoothstep(0.42, 0.7, flow + wake*0.15);
  // Kelvin wake arms
  float arm = abs(abs(p.y) - (-5.0 - p.x)*0.36);
  foam += smoothstep(0.18, 0.0, arm) * step(p.x, -5.2) * smoothstep(0.5, 0.75, flow) * exp((p.x + 5.0)*0.07) * 0.8;
  col = mix(col, vec3(0.92, 0.95, 0.96), clamp(foam, 0.0, 0.85) * (1.0 - slick*0.7));

  // Distance haze
  float d = length(cameraPosition - vWorld);
  col = mix(col, uHorizon, smoothstep(12.0, 42.0, d));

  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

export function buildOcean(sunDir: THREE.Vector3, horizon: THREE.Color, sky: THREE.Color) {
  const geo = new THREE.PlaneGeometry(90, 90, 160, 160)
  geo.rotateX(-Math.PI / 2)
  const mat = new THREE.ShaderMaterial({
    vertexShader: oceanVert,
    fragmentShader: oceanFrag,
    uniforms: {
      uTime: { value: 0 },
      uDeep: { value: new THREE.Color('#06202f') },
      uSky: { value: sky },
      uHorizon: { value: horizon },
      uSun: { value: sunDir },
    },
  })
  return new THREE.Mesh(geo, mat)
}

export function skyTexture(top: string, horizon: string, glow: string) {
  const c = document.createElement('canvas')
  c.width = 2
  c.height = 256
  const g = c.getContext('2d')!
  const grad = g.createLinearGradient(0, 0, 0, 256)
  grad.addColorStop(0, top)
  grad.addColorStop(0.62, horizon)
  grad.addColorStop(0.72, glow)
  grad.addColorStop(1, horizon)
  g.fillStyle = grad
  g.fillRect(0, 0, 2, 256)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}
