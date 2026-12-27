(() => {
  'use strict';

  const TEX = 64;
  const MAX_UNDO = 50;
  const DEFAULT_NOTE = 'Botão direito ou Espaço: girar · Roda: zoom';

  const stage = document.getElementById('stage');
  const coordsEl = document.getElementById('coords');
  const noteEl = document.getElementById('note');
  const failEl = document.getElementById('fail');

  noteEl.textContent = DEFAULT_NOTE;

  if (typeof THREE === 'undefined') { failEl.hidden = false; return; }

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  } catch (err) {
    failEl.hidden = false;
    return;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0x000000, 0);
  stage.prepend(renderer.domElement);
  const dom = renderer.domElement;

  // No celular o navegador pode soltar o 3D ao trocar de app: redesenha quando voltar
  dom.addEventListener('webglcontextrestored', () => { texture.needsUpdate = true; invalidate(); });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) { invalidate(); invalidate2D(); }
  });

  /* ============================================================
     Textura da skin (64x64) — é nela que a pintura acontece
     ============================================================ */
  const skinCanvas = document.createElement('canvas');
  skinCanvas.width = skinCanvas.height = TEX;
  // skinCanvas é o resultado final: a composição de todas as skins visíveis.
  // É ele que vira a textura do 3D e o PNG baixado.
  const compCtx = skinCanvas.getContext('2d', { willReadFrequently: true });
  // ctx aponta para a skin ativa: é nela que a pintura acontece.
  let ctx = null;

  const texture = new THREE.CanvasTexture(skinCanvas);
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;

  function refreshTexture() {
    recomposite();
    drawThumb(activeSkin());
    updateHistory();
  }

  // Base padrão: skin "Pérola" (modelo clássico), embutida no código
  const BASE_NAME = 'Pérola';
  const baseImg = new Image();
  const baseReady = new Promise(resolve => {
    baseImg.onload = () => resolve(true);
    baseImg.onerror = () => resolve(false);
  });
  baseImg.src = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAYAAACqaXHeAAACrklEQVR4Ae3BsWrkRhzA4Z8GseyeGLJ7gmH3ijSpQiBp0qTYZwj7Bpsyb5InyFsc7oJfIBiXSWHjzuBijUBIZvgzYjBsToVhCKs5n3Vgw+j7Mj7jwT0eiTg7vyBmv9tmvGGKxCkSp0icInGKxCkSp0hc9uAejwwQ5ykWM4aI8xSLGUPEeYrFjCHiPB/ev8t4RUqc5xRxnp44zyniPD1xnlPEeXriPKeI87wFihPEeWLEeWLEeWLEed6KnE/EeWLEeWLEeWLEed4qReKUlY4hVjqsdAyx0mGlY4iVDisdQ6x0vLacT6x0xFjpiLHSEWOl463KWyukLON/Lq/ujgSub24J7XfbjIjLq7sjEdc3t8Tsd9uMiAf3eCRwdn5BaL/bZnwBReIUiVMkLvvr76sjA6qq5v5QEVpvDMaUPPn3n2vWG0Pv/lDRW28Mp9wfKnrrjaF3f6jorTeGU+4PFb//9itDxHmsdIR0MadYzHjyzSLPiMi/+3bNkHKlMaYkVK40S10QKleanjElvXKlOcWYkl650vSMKemVK80pxpSI8wyx0tFaYYyckcqVZqkLQktdELPUBaGlLngtOSMtdYEu5oR0MSdGF3NCupjzWhSJUyROkThF4nJGaq3wpLVCTGuFUGuFmNYKMa0V6sYyhiJxisTlrRWG1I2lqmpi6sbypG4sMXVjCdWNJaZuLDF1Y6mqmslkMplMJpPJZDKZTCaTL5HxlV1e3R0JXN/cEtrvthkRD+7xSODs/ILQfrfN+IoUiVMkTpG4jJH++PPjkcB6YzCm5DmqquaXn38gpIs5xWLGc4jzfHj/LmOEnJF+/Ol7QuVKs9QFz1GuNK0VXspKx1iKxCkSp0icInGKxCkSl/PK6sbyUq0VxlIkTpG4nJGqqual6sZSVTUvVTeWsf4D69QLoo4HrZ0AAAAASUVORK5CYII=';

  function drawBase(target) {
    const c = target || ctx;
    c.clearRect(0, 0, TEX, TEX);
    c.imageSmoothingEnabled = false;
    c.drawImage(baseImg, 0, 0);
  }

  /* ============================================================
     Cena, câmera e orbitação
     ============================================================ */
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 500);

  const DEFAULT_ORBIT = { theta: 0.55, phi: 1.4, radius: 80 };
  const orbit = { ...DEFAULT_ORBIT, target: new THREE.Vector3(0, 16, 0) };

  let dirty = true;
  function invalidate() { dirty = true; }

  // Textura 2D: precisa redesenhar quando a skin, a visibilidade ou o modelo mudam
  let dirty2D = true;
  let maskDirty = true;
  let hoverRect = null;          // pixel(s) sob o mouse, em coordenadas da textura
  let faceMap = null;            // para cada pixel da textura, a face do boneco dona dele
  function invalidate2D() { dirty2D = true; }

  function updateCamera() {
    const sp = Math.sin(orbit.phi);
    camera.position.set(
      orbit.target.x + orbit.radius * sp * Math.sin(orbit.theta),
      orbit.target.y + orbit.radius * Math.cos(orbit.phi),
      orbit.target.z + orbit.radius * sp * Math.cos(orbit.theta)
    );
    camera.lookAt(orbit.target);
    camera.updateMatrixWorld();
    invalidate();
  }

  function zoom(factor) {
    orbit.radius = Math.min(180, Math.max(28, orbit.radius * factor));
    updateCamera();
  }

  function resize() {
    const w = stage.clientWidth, h = stage.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    invalidate();
  }

  /* ============================================================
     Modelo: cada parte do corpo vira duas caixas (base e externa),
     com UVs montados exatamente como o layout de skin 64x64
     ============================================================ */
  const PARTS = [
    { label: 'Cabeça',          w: 8, h: 8,  d: 8, base: [0, 0],   outer: [32, 0],  pos: [0, 28, 0],  grow: 0.5 },
    { label: 'Corpo',           w: 8, h: 12, d: 4, base: [16, 16], outer: [16, 32], pos: [0, 18, 0],  grow: 0.25 },
    { label: 'Braço direito',   arm: true, w: 4, h: 12, d: 4, base: [40, 16], outer: [40, 32], pos: [-6, 18, 0], grow: 0.25 },
    { label: 'Braço esquerdo',  arm: true, w: 4, h: 12, d: 4, base: [32, 48], outer: [48, 48], pos: [6, 18, 0],  grow: 0.25 },
    { label: 'Perna direita',   w: 4, h: 12, d: 4, base: [0, 16],  outer: [0, 32],  pos: [-2, 6, 0],  grow: 0.25 },
    { label: 'Perna esquerda',  w: 4, h: 12, d: 4, base: [16, 48], outer: [0, 48],  pos: [2, 6, 0],   grow: 0.25 }
  ];

  // Seis faces da caixa. Para cada uma: a região da textura (rect) e onde
  // ficam, no espaço 3D, os cantos da imagem (tl, tr, bl, br).
  function faceSpecs(w, h, d, u, v, hx, hy, hz) {
    return [
      { n: [0, 0, 1],  shade: 0.92, rect: [u + d, v + d, w, h],
        tl: [-hx, hy, hz],  tr: [hx, hy, hz],   bl: [-hx, -hy, hz],  br: [hx, -hy, hz] },   // frente
      { n: [0, 0, -1], shade: 0.92, rect: [u + 2 * d + w, v + d, w, h],
        tl: [hx, hy, -hz],  tr: [-hx, hy, -hz], bl: [hx, -hy, -hz],  br: [-hx, -hy, -hz] }, // costas
      { n: [-1, 0, 0], shade: 0.8,  rect: [u, v + d, d, h],
        tl: [-hx, hy, -hz], tr: [-hx, hy, hz],  bl: [-hx, -hy, -hz], br: [-hx, -hy, hz] },  // lado direito do boneco
      { n: [1, 0, 0],  shade: 0.8,  rect: [u + d + w, v + d, d, h],
        tl: [hx, hy, hz],   tr: [hx, hy, -hz],  bl: [hx, -hy, hz],   br: [hx, -hy, -hz] },  // lado esquerdo do boneco
      { n: [0, 1, 0],  shade: 1.0,  rect: [u + d, v, w, d],
        tl: [-hx, hy, -hz], tr: [hx, hy, -hz],  bl: [-hx, hy, hz],   br: [hx, hy, hz] },    // topo
      { n: [0, -1, 0], shade: 0.65, rect: [u + d + w, v, w, d],
        tl: [-hx, -hy, -hz], tr: [hx, -hy, -hz], bl: [-hx, -hy, hz], br: [hx, -hy, hz] }    // base
    ];
  }

  function buildBox(part, u, v, grow) {
    const hx = part.w / 2 + grow, hy = part.h / 2 + grow, hz = part.d / 2 + grow;
    const specs = faceSpecs(part.w, part.h, part.d, u, v, hx, hy, hz);

    const pos = [], uv = [], col = [], idx = [], faces = [];

    specs.forEach((f, i) => {
      const [rx, ry, rw, rh] = f.rect;
      const corners = [f.tl, f.tr, f.br, f.bl];
      const uvs = [[rx, ry], [rx + rw, ry], [rx + rw, ry + rh], [rx, ry + rh]];

      corners.forEach((c, k) => {
        pos.push(c[0], c[1], c[2]);
        uv.push(uvs[k][0] / TEX, 1 - uvs[k][1] / TEX);
        col.push(f.shade, f.shade, f.shade);
      });

      // Garante que o triângulo aponte para fora da caixa
      const A = new THREE.Vector3(...f.tl), B = new THREE.Vector3(...f.tr), C = new THREE.Vector3(...f.br);
      const normal = new THREE.Vector3().subVectors(B, A).cross(new THREE.Vector3().subVectors(C, B));
      const outward = new THREE.Vector3(...f.n);
      const b = i * 4;
      if (normal.dot(outward) > 0) idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
      else idx.push(b, b + 2, b + 1, b, b + 3, b + 2);

      faces.push({
        rect: f.rect,
        tl: A,
        tr: B,
        bl: new THREE.Vector3(...f.bl),
        n: outward
      });
    });

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    return { geo, faces };
  }

  const materials = {
    base:  new THREE.MeshBasicMaterial({ map: texture, transparent: true, alphaTest: 0.01, vertexColors: true }),
    outer: new THREE.MeshBasicMaterial({ map: texture, transparent: true, alphaTest: 0.01, vertexColors: true })
  };

  const layers = { base: [], outer: [] };
  const meshesByPart = [];      // meshesByPart[i] = { base, outer }
  const model = new THREE.Group();

  // Articulações locais: pescoço e ombros ligados ao tronco, pernas ao quadril.
  const pivots = PARTS.map(() => new THREE.Group());
  model.add(pivots[1], pivots[4], pivots[5]);
  pivots[1].add(pivots[0],pivots[2],pivots[3]);

  function placePart(i) {
    const p = PARTS[i];
    const y = i===0 ? 4 : i===1 ? 6 : p.arm ? -4 : -6;
    pivots[i].position.set(p.pos[0], p.arm ? 10 : 12, 0);
    for (const layer of ['base','outer']) meshesByPart[i][layer].position.set(0,y,0);
  }

  PARTS.forEach((part, i) => {
    meshesByPart[i] = {};
    const parent = pivots[i];
    ['base', 'outer'].forEach(layer => {
      const [u, v] = part[layer];
      const grow = layer === 'outer' ? part.grow : 0;
      const { geo, faces } = buildBox(part, u, v, grow);
      const mesh = new THREE.Mesh(geo, materials[layer]);
      mesh.renderOrder = layer === 'outer' ? 1 : 0;
      mesh.userData = { faces, label: part.label, layer, partIndex: i };
      parent.add(mesh);
      layers[layer].push(mesh);
      meshesByPart[i][layer] = mesh;
    });
    placePart(i);
  });
  scene.add(model);

  // Marca no chão para dar noção de profundidade
  let groundMesh = null;
  (function addGround() {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grad.addColorStop(0, 'rgba(94, 234, 212, 0.22)');
    grad.addColorStop(1, 'rgba(94, 234, 212, 0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(40, 40),
      new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.05;
    scene.add(ground);
    groundMesh = ground;
  })();

  // Contorno do pixel sob o mouse
  const cursorGeo = new THREE.BufferGeometry();
  cursorGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(12), 3));
  const cursorMat = new THREE.LineBasicMaterial({ color: 0xffffff });
  const cursor = new THREE.LineLoop(cursorGeo, cursorMat);
  cursor.visible = false;
  cursor.renderOrder = 10;
  cursor.frustumCulled = false;
  const reflectedCursor = cursor.clone();
  reflectedCursor.geometry = cursorGeo.clone();
  reflectedCursor.material = cursorMat.clone();
  let reflectedRect = null;
  scene.add(cursor, reflectedCursor);

  scene.updateMatrixWorld(true);

  /* ============================================================
     Estado do editor
     ============================================================ */
  let color = '#4f9dff';

  // Lembra as últimas escolhas (ferramenta, cor, pincel...) entre uma visita e outra
  let uiReady = false;
  let markHook = null;         // avisa a seção da marca d'água quando a textura muda
  function remember(key, value) {
    if (!uiReady) return;
    ui[key] = value;
    saveUI();
  }
  let tool = 'paint';
  let spaceDown = false;
  let brushSize = 1;
  let strokePushed = false;
  let mode = null;            // 'paint' | 'orbit' | null
  let lastX = 0, lastY = 0;

  const colorPicker = document.getElementById('colorPicker');
  const hexInput = document.getElementById('hexInput');
  const swatchBox = document.getElementById('swatches');
  const toolButtons = document.querySelectorAll('.tool');
  const shadeToggle = document.getElementById('shadeToggle');
  const bodyMap = document.getElementById('bodyMap');
  const modelButtons = document.querySelectorAll('.seg[data-model]');
  const fileInput = document.getElementById('fileInput');

  let noteTimer = null;
  function flash(msg) {
    noteEl.textContent = msg;
    clearTimeout(noteTimer);
    noteTimer = setTimeout(() => { noteEl.textContent = DEFAULT_NOTE; }, 3500);
  }

  /* ---------- Cor ---------- */
  const PALETTE = [
    '#000000', '#ffffff', '#6b6b6b', '#b8b8b8',
    '#f1c9a5', '#d99c73', '#a86b45', '#6e4326',
    '#3b2414', '#8b5a2b', '#e6c229', '#d94141',
    '#e8832b', '#4caf50', '#1e6b3a', '#5eead4',
    '#4f9dff', '#2b4fa8', '#7c4dff', '#b04dd6',
    '#ff7eb6', '#14161c', '#3f3f46', '#c9a46c'
  ];

  PALETTE.forEach(c => {
    const b = document.createElement('button');
    b.className = 'swatch';
    b.style.background = c;
    b.setAttribute('aria-label', 'Usar cor ' + c);
    b.addEventListener('click', () => useColor(c));
    swatchBox.appendChild(b);
  });

  // A escala permanece fixa ao alternar entre suas cores.
  const tones = document.getElementById('tones');
  const paletteButtons = document.querySelectorAll('[data-palette]');
  const toneHint = document.getElementById('toneHint');
  const paletteKey = 'editor-skins-3d.palette';
  let toneBase = color;
  let artistic = true;
  try { artistic = localStorage.getItem(paletteKey) !== 'classic'; } catch {}

  function traditionalTone(rgb, amount) {
    const end = amount < 0 ? 0 : 255;
    return '#' + rgb.map(v => Math.round(v + (end - v) * Math.abs(amount))
      .toString(16).padStart(2, '0')).join('');
  }

  function brightness(c) {
    return 0.299 * c.r + 0.587 * c.g + 0.114 * c.b;
  }

  function artisticTone(base, amount) {
    const { h, s } = base.getHSL({});
    const depth = Math.abs(amount);
    const shadow = amount < 0;
    // Desloca o matiz pelo caminho mais curto até o violeta ou o dourado.
    const target = shadow ? 255 : 46;
    const delta = (target - h * 360 + 540) % 360 - 180;
    const hue = s < 0.06 ? target : h * 360 + Math.max(-32, Math.min(32, delta * 0.55)) * depth;
    const saturation = s < 0.06 ? s + depth * 0.17
      : shadow ? s + (0.45 - s) * depth * 0.65 : s * (1 - depth * 0.46);
    // Compensa a diferença de brilho entre matizes para ordenar os tons.
    const light = brightness(base);
    const goal = light + ((shadow ? 0 : 1) - light) * depth;
    const tone = new THREE.Color();
    let low = 0, high = 1;
    for (let i = 0; i < 14; i++) {
      const mid = (low + high) / 2;
      tone.setHSL(hue / 360, saturation, mid);
      if (brightness(tone) < goal) low = mid;
      else high = mid;
    }
    return '#' + tone.toArray().map(v => Math.round(v * 255).toString(16).padStart(2, '0')).join('');
  }

  const harmonyMode = document.getElementById('harmonyMode');
  const harmonies = document.getElementById('harmonies');
  const harmonySteps = {
    complement: [0, 180], analog: [0, -30, 30], triad: [0, 120, 240],
    split: [0, 150, 210], square: [0, 90, 180, 270]
  };
  let harmonyBase = color;

  function buildHarmony() {
    const { h, s, l } = new THREE.Color(harmonyBase).getHSL({});
    const neutral = s < 0.04 || l < 0.03 || l > 0.97;
    const steps = harmonySteps[harmonyMode.value];
    const info = document.getElementById('harmonyInfo');
    info.textContent = neutral ? 'Para tons neutros, sugerimos cores a partir do azul.'
      : 'Matizes a ' + steps.map(n => n + '°').join(' · ') + ' da cor de origem.';
    harmonies.replaceChildren();
    for (const angle of steps) {
      const sample = new THREE.Color().setHSL((neutral ? 210 / 360 : h) + angle / 360,
        neutral ? 0.48 : s, neutral ? 0.55 : l);
      const hex = angle === 0 ? harmonyBase : '#' + sample.toArray()
        .map(v => Math.round(255 * v).toString(16).padStart(2, '0')).join('');
      const b = document.createElement('button');
      b.style.background = hex;
      b.style.color = brightness(new THREE.Color(hex)) > 0.56 ? '#11151d' : '#fff';
      b.textContent = hex;
      b.dataset.hex = hex;
      b.setAttribute('aria-label', 'Usar ' + hex + ' na pintura');
      b.addEventListener('click', () => {
        setColor(hex, false, true);
        if (!['fill', 'replace'].includes(tool)) setTool('paint');
      });
      harmonies.append(b);
    }
    markTone();
  }
  harmonyMode.addEventListener('change', buildHarmony);
  buildHarmony();

  function buildTones(hex) {
    toneBase = hex.toLowerCase();
    const rgb = toneBase.slice(1).match(/../g).map(v => parseInt(v, 16));
    const base = new THREE.Color(toneBase);
    const palette = new Set();
    for (const amount of [-0.65, -0.45, -0.28, -0.14, 0, 0.16, 0.32, 0.5, 0.72]) {
      if (!amount) palette.add(toneBase);
      else palette.add(artistic ? artisticTone(base, amount) : traditionalTone(rgb, amount));
    }
    tones.replaceChildren();
    for (const tone of palette) {
      const button = document.createElement('button');
      button.style.background = tone;
      button.dataset.tone = tone;
      button.title = tone;
      button.setAttribute('aria-label', 'Usar tom ' + tone);
      button.addEventListener('click', () => {
        setColor(tone, true);
        if (!['fill', 'replace'].includes(tool)) setTool('paint');
      });
      tones.append(button);
    }
    markTone();
  }

  function markTone() {
    for (const b of harmonies.children) b.setAttribute('aria-pressed', String(b.dataset.hex === color));
    for (const b of tones.children) b.setAttribute('aria-pressed', String(b.dataset.tone === color));
  }
  function renderPaletteMode() {
    paletteButtons.forEach(b => b.setAttribute('aria-pressed',
      String(b.dataset.palette === (artistic ? 'art' : 'classic'))));
    toneHint.textContent = artistic
      ? 'Sombras frias e luzes quentes com variação de saturação.'
      : 'Misturas da cor original com preto e branco.';
    buildTones(toneBase);
  }

  paletteButtons.forEach(b => b.addEventListener('click', () => {
    const next = b.dataset.palette === 'art';
    if (next === artistic) return;
    artistic = next;
    try { localStorage.setItem(paletteKey, b.dataset.palette); } catch {}
    renderPaletteMode();
    setColor(toneBase, true);
  }));
  renderPaletteMode();

  function setColor(c, keepTones = false, keepHarmony = false) {
    if (!keepHarmony && !keepTones) {
      harmonyBase = c.toLowerCase();
      buildHarmony();
    }
    if (!keepTones) buildTones(c);
    color = c.toLowerCase();
    colorPicker.style.backgroundColor = color;
    hexInput.value = color;
    markTone();
    hexInput.removeAttribute('aria-invalid');
    remember('color', color);
  }

  colorPicker.style.backgroundColor = color;
  setupColorStudio(colorPicker, () => color, useColor);

  hexInput.addEventListener('input', e => {
    let v = e.target.value.trim();
    if (!v.startsWith('#')) v = '#' + v;
    if (/^#[0-9a-f]{6}$/i.test(v)) {
      color = v.toLowerCase();
      colorPicker.style.backgroundColor = color;
      harmonyBase = color;
      buildHarmony();
      buildTones(color);
      hexInput.removeAttribute('aria-invalid');
    } else {
      hexInput.setAttribute('aria-invalid', 'true');
    }
  });

  /* ---------- Ferramentas ---------- */
  function updateCursorStyle() {
    dom.style.cursor = (tool === 'orbit' || spaceDown) ? 'grab' : 'crosshair';
  }

  function setTool(t) {
    tool = t;
    if (t !== 'orbit') remember('tool', t);
    document.getElementById('replaceOptions').hidden = t !== 'replace';
    document.querySelector('.brush-options').hidden = t === 'replace';
    toolButtons.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.tool === t)));
    updateCursorStyle();
    hideCursor();
  }

  toolButtons.forEach(b => b.addEventListener('click', () => setTool(b.dataset.tool)));

  /* ---------- Visibilidade: camadas e partes ---------- */
  const layerVisible = { base: true, outer: true };
  const partVisible = PARTS.map(() => true);
  const partButtons = [];
  let previewQueued = false;

  let paintTarget = 'auto';
  const targetButtons = document.querySelectorAll('[data-target]');
  const eyes = document.querySelectorAll('[data-eye]');

  function canPaint(mesh) {
    return mesh.visible && (paintTarget === 'auto' || mesh.userData.layer === paintTarget);
  }

  function chooseTarget(name) {
    if (mode === 'paint' || tex2dMode) return;
    paintTarget = name;
    remember('target', name);
    targetButtons.forEach(btn => btn.setAttribute('aria-pressed', String(btn.dataset.target === name)));
    if (name !== 'auto') setLayerVisible(name, true);
    else applyVisibility();
  }

  targetButtons.forEach(btn => btn.addEventListener('click', () => chooseTarget(btn.dataset.target)));
  eyes.forEach(btn => btn.addEventListener('click', () => {
    const name = btn.dataset.eye;
    setLayerVisible(name, !layerVisible[name]);
  }));

  function applyVisibility() {
    hideCursor();
    coordsEl.textContent = paintTarget !== 'auto' && !layerVisible[paintTarget]
      ? 'Camada selecionada oculta · clique no olho para pintar'
      : 'Passe o mouse sobre o boneco';
    meshesByPart.forEach((pair, i) => {
      pair.base.visible = partVisible[i] && layerVisible.base;
      pair.outer.visible = partVisible[i] && layerVisible.outer;
    });
    maskDirty = true;
    invalidate2D();
    invalidate();
    schedulePreview();
  }

  function setLayerVisible(l, on) {
    layerVisible[l] = on;
    eyes.forEach(btn => btn.setAttribute('aria-pressed', String(layerVisible[btn.dataset.eye])));
    applyVisibility();
    if (!on && paintTarget === l) flash('Pintura bloqueada. Selecione uma camada visível ou reative o olho.');
  }

  function applyShading() {
    Object.values(materials).forEach(m => {
      m.vertexColors = shadeToggle.checked;
      m.needsUpdate = true;
    });
    invalidate();
  }
  shadeToggle.addEventListener('change', applyShading);

  /* ---------- Mapa de partes do corpo (vista frontal) ---------- */
  const BODY_SCALE = 4;
  const CHECK_SVG =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" ' +
    'stroke="#fff" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  function buildBodyMap() {
    bodyMap.textContent = '';
    partButtons.length = 0;

    const makePart = i => {
      const p = PARTS[i];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'part';
      btn.title = p.label;
      btn.setAttribute('role', 'checkbox');
      btn.setAttribute('aria-label', p.label);
      btn.setAttribute('aria-checked', String(partVisible[i]));
      btn.style.width = p.w * BODY_SCALE + 'px';
      btn.style.height = p.h * BODY_SCALE + 'px';

      const c = document.createElement('canvas');
      c.width = p.w;
      c.height = p.h;
      btn.appendChild(c);
      btn.insertAdjacentHTML('beforeend', CHECK_SVG);

      btn.addEventListener('click', () => {
        partVisible[i] = !partVisible[i];
        btn.setAttribute('aria-checked', String(partVisible[i]));
        applyVisibility();
        hideCursor();
      });

      partButtons[i] = { btn, canvas: c };
      return btn;
    };

    // Vista de frente: o braço direito do boneco fica à esquerda da tela
    [[0], [2, 1, 3], [4, 5]].forEach(ids => {
      const row = document.createElement('div');
      row.className = 'body-row';
      ids.forEach(i => row.appendChild(makePart(i)));
      bodyMap.appendChild(row);
    });
    schedulePreview();
  }

  // Desenha em cada botão a frente da parte, tirada da própria textura
  function drawPreview() {
    PARTS.forEach((p, i) => {
      const pb = partButtons[i];
      if (!pb) return;
      const c = pb.canvas.getContext('2d');
      c.clearRect(0, 0, p.w, p.h);
      c.imageSmoothingEnabled = false;
      ['base', 'outer'].forEach(layer => {
        if (!layerVisible[layer]) return;
        const [u, v] = p[layer];
        c.drawImage(skinCanvas, u + p.d, v + p.d, p.w, p.h, 0, 0, p.w, p.h);
      });
    });
  }

  function schedulePreview() {
    if (previewQueued) return;
    previewQueued = true;
    requestAnimationFrame(() => { previewQueued = false; drawPreview(); });
  }

  /* ---------- Modelo: clássico (braço de 4 px) ou slim (3 px) ---------- */
  let isSlim = false;
  function setModel(slim) {
    isSlim = slim;
    modelButtons.forEach(b =>
      b.setAttribute('aria-pressed', String((b.dataset.model === 'slim') === slim))
    );

    PARTS.forEach((p, i) => {
      if (!p.arm) return;
      p.w = slim ? 3 : 4;
      p.pos[0] = Math.sign(p.pos[0]) * (4 + p.w / 2);   // encosta o braço no corpo

      ['base', 'outer'].forEach(layer => {
        const mesh = meshesByPart[i][layer];
        const [u, v] = p[layer];
        const { geo, faces } = buildBox(p, u, v, layer === 'outer' ? p.grow : 0);
        mesh.geometry.dispose();
        mesh.geometry = geo;
        mesh.userData.faces = faces;
      });
      placePart(i);
    });

    scene.updateMatrixWorld(true);
    followFocus();
    faceMap = null;
    maskDirty = true;
    invalidate2D();
    buildBodyMap();
    hideCursor();
    invalidate();
    scheduleSave();
  }

  modelButtons.forEach(b =>
    b.addEventListener('click', () => setModel(b.dataset.model === 'slim'))
  );

  /* ---------- Várias skins (pilha de camadas, como no Nova Skin) ---------- */
  const MAX_SKINS = 12;
  const skins = [];            // índice 0 = topo da pilha
  let activeIdx = 0;
  let skinCounter = 0;

  const skinList = document.getElementById('skinList');
  const skinMenuBtn = document.getElementById('skinMenuBtn');
  const skinMenu = document.getElementById('skinMenu');

  const activeSkin = () => skins[activeIdx];

  function createSkin(name) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = TEX;
    skinCounter++;
    return {
      name: name || 'Skin ' + skinCounter,
      canvas,
      ctx: canvas.getContext('2d', { willReadFrequently: true }),
      visible: true,
      undo: [],
      redo: [],
      thumb: null
    };
  }

  function drawThumb(s) {
    if (!s || !s.thumb) return;
    const t = s.thumb.getContext('2d');
    t.clearRect(0, 0, TEX, TEX);
    t.drawImage(s.canvas, 0, 0);
  }

  // Junta as skins visíveis, de baixo para cima, na textura que o 3D usa
  function recomposite() {
    compCtx.clearRect(0, 0, TEX, TEX);
    for (let i = skins.length - 1; i >= 0; i--) {
      if (skins[i].visible) compCtx.drawImage(skins[i].canvas, 0, 0);
    }
    texture.needsUpdate = true;
    invalidate();
    invalidate2D();
    schedulePreview();
    scheduleSave();
    if (markHook) markHook();
  }

  function selectSkin(i) {
    activeIdx = clamp(i, 0, skins.length - 1);
    ctx = skins[activeIdx].ctx;
    updateHistory();
    skinList.querySelectorAll('.skin-select').forEach((b, k) =>
      b.setAttribute('aria-pressed', String(k === activeIdx))
    );
    updateMenuState();
    hideCursor();
    scheduleSave();
  }

  const TRASH_SVG =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M10 7V4h4v3m-8 0l1 13h8l1-13" fill="none" ' +
    'stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  function removeSkin(i) {
    if (skins.length <= 1) { flash('É preciso manter pelo menos uma skin.'); return; }
    if (!confirm('Excluir "' + skins[i].name + '"? Isso não pode ser desfeito.')) return;
    skins.splice(i, 1);
    let next = activeIdx;
    if (i < activeIdx) next = activeIdx - 1;
    else if (i === activeIdx) next = Math.min(i, skins.length - 1);
    selectSkin(next);
    renderSkinList();
    recomposite();
  }

  function renderSkinList() {
    skinList.textContent = '';

    skins.forEach((s, i) => {
      const item = document.createElement('div');
      item.className = 'skin-item';
      item.dataset.hidden = String(!s.visible);

      const sel = document.createElement('button');
      sel.type = 'button';
      sel.className = 'skin-select';
      sel.title = s.name;
      sel.setAttribute('aria-label', 'Selecionar ' + s.name);
      sel.setAttribute('aria-pressed', String(i === activeIdx));

      const box = document.createElement('div');
      box.className = 'thumb';
      const c = document.createElement('canvas');
      c.width = c.height = TEX;
      box.appendChild(c);

      const cap = document.createElement('span');
      cap.className = 'skin-name';
      cap.textContent = s.name;

      sel.append(box, cap);
      sel.addEventListener('click', () => selectSkin(i));
      sel.addEventListener('dblclick', () => { selectSkin(i); skinActions.rename(); });

      const vis = document.createElement('button');
      vis.type = 'button';
      vis.className = 'skin-vis';
      vis.setAttribute('role', 'checkbox');
      vis.setAttribute('aria-checked', String(s.visible));
      vis.setAttribute('aria-label', 'Mostrar ' + s.name);
      vis.innerHTML = CHECK_SVG;
      vis.addEventListener('click', () => {
        s.visible = !s.visible;
        vis.setAttribute('aria-checked', String(s.visible));
        item.dataset.hidden = String(!s.visible);
        recomposite();
      });

      item.append(sel, vis);

      // Lixeira no canto superior direito (só aparece se houver mais de uma skin)
      if (skins.length > 1) {
        const del = document.createElement('button');
        del.type = 'button';
        del.className = 'skin-del';
        del.title = 'Excluir ' + s.name;
        del.setAttribute('aria-label', 'Excluir ' + s.name);
        del.innerHTML = TRASH_SVG;
        del.addEventListener('click', e => { e.stopPropagation(); removeSkin(i); });
        item.appendChild(del);
      }
      skinList.appendChild(item);

      s.thumb = c;
      drawThumb(s);
    });

    updateMenuState();
  }

  function updateMenuState() {
    const set = (action, off) => {
      const b = skinMenu.querySelector('[data-action="' + action + '"]');
      if (b) b.disabled = off;
    };
    const full = skins.length >= MAX_SKINS;
    const last = activeIdx >= skins.length - 1;
    set('new', full);
    set('duplicate', full);
    set('importPng', full);
    set('up', activeIdx === 0);
    set('down', last);
    set('merge', last);
    set('remove', skins.length <= 1);
  }

  // Nova skin entra logo acima da ativa e já fica selecionada
  function insertSkin(s) {
    skins.splice(activeIdx, 0, s);
    selectSkin(activeIdx);
    renderSkinList();
    recomposite();
  }

  const skinActions = {
    new() {
      if (skins.length >= MAX_SKINS) return;
      insertSkin(createSkin());
    },
    duplicate() {
      if (skins.length >= MAX_SKINS) return;
      const src = activeSkin();
      const s = createSkin(src.name.slice(0, 16) + ' (cópia)');
      s.ctx.drawImage(src.canvas, 0, 0);
      insertSkin(s);
    },
    importPng() {
      fileInput.click();
    },
    rename() {
      const s = activeSkin();
      const n = prompt('Nome da skin:', s.name);
      if (n && n.trim()) {
        s.name = n.trim().slice(0, 24);
        renderSkinList();
      }
    },
    up() {
      if (activeIdx === 0) return;
      [skins[activeIdx - 1], skins[activeIdx]] = [skins[activeIdx], skins[activeIdx - 1]];
      selectSkin(activeIdx - 1);
      renderSkinList();
      recomposite();
    },
    down() {
      if (activeIdx >= skins.length - 1) return;
      [skins[activeIdx + 1], skins[activeIdx]] = [skins[activeIdx], skins[activeIdx + 1]];
      selectSkin(activeIdx + 1);
      renderSkinList();
      recomposite();
    },
    merge() {
      if (activeIdx >= skins.length - 1) return;
      const top = activeSkin(), below = skins[activeIdx + 1];
      if (!confirm('Mesclar "' + top.name + '" com "' + below.name + '"? Isso não pode ser desfeito.')) return;
      below.ctx.drawImage(top.canvas, 0, 0);
      skins.splice(activeIdx, 1);
      selectSkin(activeIdx);
      renderSkinList();
      recomposite();
    },
    remove() {
      removeSkin(activeIdx);
    }
  };

  function openMenu(open) {
    skinMenu.hidden = !open;
    skinMenuBtn.setAttribute('aria-expanded', String(open));
    if (open) {
      updateMenuState();
      const first = skinMenu.querySelector('button:not(:disabled)');
      if (first) first.focus();
    }
  }

  skinMenuBtn.addEventListener('click', e => {
    e.stopPropagation();
    openMenu(skinMenu.hidden);
  });

  skinMenu.addEventListener('click', e => {
    const b = e.target.closest('button[data-action]');
    if (!b || b.disabled) return;
    openMenu(false);
    skinActions[b.dataset.action]();
  });

  document.addEventListener('click', e => {
    if (!skinMenu.hidden && !skinMenu.contains(e.target)) openMenu(false);
  });

  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !skinMenu.hidden) {
      openMenu(false);
      skinMenuBtn.focus();
    }
  });

  /* ============================================================
     Salvamento automático (localStorage)
     ============================================================ */
  const STORE_KEY = 'editor-skins-3d.v1';
  let saveTimer = null;
  let restored = false;

  function scheduleSave() {
    if (!restored) return;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveNow, 500);
  }

  function saveNow() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({
        slim: isSlim,
        active: activeIdx,
        skins: skins.map(s => ({ name: s.name, visible: s.visible, data: s.canvas.toDataURL('image/png') }))
      }));
    } catch (err) { /* armazenamento indisponível ou cheio: segue sem salvar */ }
  }

  function loadSaved() {
    return new Promise(resolve => {
      let data = null;
      try { data = JSON.parse(localStorage.getItem(STORE_KEY)); } catch (err) { /* ignora */ }
      if (!data || !Array.isArray(data.skins) || !data.skins.length) return resolve(null);

      const list = data.skins.slice(0, MAX_SKINS)
        .filter(d => d && typeof d.data === 'string' && d.data.startsWith('data:image/png'));
      if (!list.length) return resolve(null);

      Promise.all(list.map(d => new Promise(r => {
        const img = new Image();
        img.onload = () => r(img);
        img.onerror = () => r(null);
        img.src = d.data;
      }))).then(imgs => {
        const built = [];
        list.forEach((d, i) => {
          if (!imgs[i]) return;
          const s = createSkin(String(d.name || '').slice(0, 24) || undefined);
          s.visible = d.visible !== false;
          s.ctx.drawImage(imgs[i], 0, 0);
          built.push(s);
        });
        if (!built.length) return resolve(null);
        resolve({ skins: built, slim: !!data.slim, active: data.active | 0 });
      });
    });
  }

  /* ============================================================
     Importar: arquivo, arrastar e soltar, colar
     ============================================================ */
  // Skins antigas (64x32) não têm braço/perna esquerdos: espelha os da direita
  function convertLegacy(target, img) {
    const c = target;
    c.imageSmoothingEnabled = false;
    c.drawImage(img, 0, 0);
    const flip = (x, y, w, h, dx, dy) => {
      c.save();
      c.translate(dx + w, dy);
      c.scale(-1, 1);
      c.drawImage(c.canvas, x, y, w, h, 0, 0, w, h);
      c.restore();
    };
    const limb = (sx, sy, dx, dy) => {
      flip(sx + 4,  sy,     4, 4,  dx + 4,  dy);
      flip(sx + 8,  sy,     4, 4,  dx + 8,  dy);
      flip(sx + 4,  sy + 4, 4, 12, dx + 4,  dy + 4);
      flip(sx + 12, sy + 4, 4, 12, dx + 12, dy + 4);
      flip(sx,      sy + 4, 4, 12, dx + 8,  dy + 4);
      flip(sx + 8,  sy + 4, 4, 12, dx,      dy + 4);
    };
    limb(0, 16, 16, 48);    // perna
    limb(40, 16, 32, 48);   // braço
  }

  function loadImage(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('read')); };
      img.src = url;
    });
  }

  async function importFiles(fileList) {
    const all = Array.from(fileList);
    const jsonFiles = all.filter(f => /\.json$/i.test(f.name));
    jsonFiles.forEach(importBackup);
    const files = all.filter(f => f.type.startsWith('image/') || /\.png$/i.test(f.name));
    if (!files.length) { if (!jsonFiles.length) flash('Solte um arquivo de imagem PNG.'); return; }

    let added = 0, wrongSize = 0, unreadable = 0, full = false;

    for (const file of files) {
      if (skins.length >= MAX_SKINS) { full = true; break; }
      let img;
      try { img = await loadImage(file); } catch (err) { unreadable++; continue; }

      const legacy = img.width === TEX && img.height === TEX / 2;
      if (!legacy && (img.width !== TEX || img.height !== TEX)) { wrongSize++; continue; }

      const name = (file.name || '').replace(/\.[a-z0-9]+$/i, '').slice(0, 24) || undefined;
      const s = createSkin(name);
      if (legacy) convertLegacy(s.ctx, img); else s.ctx.drawImage(img, 0, 0);
      insertSkin(s);
      added++;
    }

    const parts = [];
    if (added) parts.push(added === 1 ? 'Skin importada como nova skin.' : added + ' skins importadas.');
    if (wrongSize) parts.push(wrongSize + ' com tamanho inválido (use 64 × 64 ou 64 × 32 px).');
    if (unreadable) parts.push(unreadable + ' não pôde ser lida.');
    if (full) parts.push('Limite de ' + MAX_SKINS + ' skins atingido.');
    flash(parts.join(' '));
  }

  const dropOverlay = document.getElementById('dropOverlay');
  let dragDepth = 0;
  const hasFiles = e => e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files');

  window.addEventListener('dragenter', e => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    dragDepth++;
    dropOverlay.classList.add('on');
  });
  window.addEventListener('dragover', e => {
    if (!hasFiles(e)) return;
    e.preventDefault();               // sem isso o navegador não aceita o drop
    e.dataTransfer.dropEffect = 'copy';
  });
  window.addEventListener('dragleave', e => {
    if (!hasFiles(e)) return;
    dragDepth = Math.max(0, dragDepth - 1);
    if (!dragDepth) dropOverlay.classList.remove('on');
  });
  window.addEventListener('drop', e => {
    if (document.querySelector('dialog[open]')) { e.preventDefault(); return; }
    if (!hasFiles(e)) return;
    e.preventDefault();               // evita o navegador abrir a imagem
    dragDepth = 0;
    dropOverlay.classList.remove('on');
    importFiles(e.dataTransfer.files);
  });

  document.addEventListener('paste', e => {
    if (e.target instanceof Element && e.target.matches('input[type="text"], input[type="search"], select')) return;
    const files = e.clipboardData && e.clipboardData.files;
    if (files && files.length) { e.preventDefault(); importFiles(files); }
  });

  /* ============================================================
     Skins salvas (galeria com favoritas)
     ============================================================ */
  const LIB_KEY = 'editor-skins-3d.library.v1';
  const MAX_LIB = 100;
  let library = [];
  let onlyFavs = false;

  const libGrid = document.getElementById('libGrid');
  const libEmpty = document.getElementById('libEmpty');
  const libFavFilter = document.getElementById('libFavFilter');
  const libFileInput = document.getElementById('libFileInput');

  const validEntry = e => e && typeof e.id === 'string' && typeof e.name === 'string' &&
    typeof e.data === 'string' && e.data.startsWith('data:image/png');

  try {
    const d = JSON.parse(localStorage.getItem(LIB_KEY));
    if (Array.isArray(d)) library = d.filter(validEntry).slice(0, MAX_LIB);
  } catch (err) { /* sem biblioteca salva */ }

  function persistLibrary() {
    try {
      localStorage.setItem(LIB_KEY, JSON.stringify(library));
      return true;
    } catch (err) {
      flash('Não foi possível guardar: o armazenamento do navegador está cheio ou bloqueado.');
      return false;
    }
  }

  const ICON = {
    star: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 16.9l-5.2 2.8 1-5.9L3.5 9.7l5.9-.8L12 3.5z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>',
    edit: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16v4z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>',
    down: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11m0 0l-4-4m4 4l4-4M5 20h14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    del: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M10 7V4h4v3m-8 0l1 13h8l1-13" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>'
  };

  // Em cada braço, o modelo Slim deixa duas faixas livres na textura.
  // Só consideramos braços com pixels para evitar confundir uma skin vazia.
  function detectSlim(cx, name = '') {
    const rgba = cx.getImageData(0,0,TEX,TEX).data;
    function ink(x,y,w,h) {
      let count = 0;
      for (let row=y; row<y+h; row++) {
        for (let col=x; col<x+w; col++) {
          if (rgba[(row*TEX+col)*4+3]) count++;
        }
      }
      return count;
    }
    const votes = [];
    for (const [x,y] of [[40,16],[32,48],[40,32],[48,48]]) {
      const body = ink(x,y+4,14,12);
      const reserved = ink(x+14,y+4,2,12) + ink(x+10,y,2,4);
      if (reserved >= 16) votes.push(-1);
      else if (body >= 48 && reserved <= 2 && ink(x+13,y+4,1,12) >= 5) votes.push(1);
    }
    const sum = votes.reduce((a,b) => a+b,0);
    if (sum) return sum > 0;
    return /(?:^|[^a-z0-9])slim(?:$|[^a-z0-9])/i.test(name);
  }

  function thumbnail(img, cv, title, savedModel) {
    const src = document.createElement('canvas');
    src.width = src.height = TEX;
    const cx = src.getContext('2d');
    const legacy = img.width === TEX && img.height === 32;
    if (legacy) convertLegacy(cx,img);
    else cx.drawImage(img,0,0);
    const slim = !legacy && (typeof savedModel === 'boolean' ? savedModel : detectSlim(cx,title));
    drawFigure(cv,src,slim);
    return slim;
  }

  function showModel(badge, slim) {
    badge.className = 'skin-model';
    badge.textContent = typeof slim === 'boolean' ? (slim ? 'Slim' : 'Clássico') : '…';
    badge.dataset.model = typeof slim === 'boolean' ? (slim ? 'slim' : 'classic') : '';
    badge.title = typeof slim === 'boolean' ? 'Braços de ' + (slim ? 3 : 4) + ' pixels' : 'Carregando';
  }

  function openDetected(sk, slim) {
    insertSkin(sk);
    if (isSlim !== slim) setModel(slim);
    flash('“' + sk.name + '” aberta como nova camada · ' + (slim ? 'Slim' : 'Clássico'));
  }

  // Desenha o boneco de frente (16x32) a partir da textura 64x64
  function drawFigure(canvas, src, slim = false) {
    const w = slim ? 3 : 4;
    const c = canvas.getContext('2d');
    c.clearRect(0, 0, 16, 32);
    c.imageSmoothingEnabled = false;
    const parts = [
      [8, 8, 8, 8, 4, 0],    [40, 8, 8, 8, 4, 0],      // cabeça + chapéu
      [20, 20, 8, 12, 4, 8], [20, 36, 8, 12, 4, 8],    // corpo + jaqueta
      [44, 20, w, 12, 4-w, 8], [44, 36, w, 12, 4-w, 8],    // braço direito
      [36, 52, w, 12, 12, 8],[52, 52, w, 12, 12, 8],   // braço esquerdo
      [4, 20, 4, 12, 4, 20], [4, 36, 4, 12, 4, 20],    // perna direita
      [20, 52, 4, 12, 8, 20],[4, 52, 4, 12, 8, 20]     // perna esquerda
    ];
    parts.forEach(([sx, sy, w, h, dx, dy]) => c.drawImage(src, sx, sy, w, h, dx, dy, w, h));
  }

  function downloadDataUrl(url, filename) {
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  const slug = t => (t || 'skin').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'skin';

  function renderLibrary() {
    updateSavedNick();
    libGrid.textContent = '';
    const list = library
      .filter(e => !onlyFavs || e.fav)
      .sort((a, b) => (b.fav - a.fav) || (b.ts - a.ts));

    libEmpty.hidden = list.length > 0;
    libEmpty.textContent = library.length
      ? 'Nenhuma favorita ainda. Toque na estrela de uma skin para favoritar.'
      : 'Nenhuma skin salva ainda. Clique em "Salvar a skin atual" para guardar o resultado final.';

    list.forEach(entry => {
      const card = document.createElement('div');
      card.className = 'lib-card';
      card.dataset.fav = String(!!entry.fav);

      const open = document.createElement('button');
      open.type = 'button';
      open.className = 'lib-thumb';
      open.title = 'Abrir "' + entry.name + '" como nova camada';
      open.setAttribute('aria-label', 'Abrir ' + entry.name);
      const cv = document.createElement('canvas');
      cv.width = 16; cv.height = 32;
      open.appendChild(cv);

      const img = new Image();
      const badge = document.createElement('span');
      let slim;
      showModel(badge);
      open.disabled = true;
      img.onload = () => {
        slim = thumbnail(img,cv,entry.name,entry.slim);
        showModel(badge,slim);
        open.disabled = false;
      };
      img.onerror = () => { badge.textContent = 'Erro'; };
      img.src = entry.data;

      open.addEventListener('click', () => {
        if (skins.length >= MAX_SKINS) { flash('Limite de ' + MAX_SKINS + ' skins atingido.'); return; }
        const sk = createSkin(entry.name);
        if (img.height === 32) convertLegacy(sk.ctx,img);
        else sk.ctx.drawImage(img, 0, 0);
        openDetected(sk,slim);
      });

      const name = document.createElement('div');
      name.className = 'lib-name';
      name.textContent = entry.name;
      name.title = entry.name;

      const tools = document.createElement('div');
      tools.className = 'lib-tools';
      const mk = (cls, label, svg, fn) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'lib-ico ' + cls;
        b.title = label;
        b.setAttribute('aria-label', label + ': ' + entry.name);
        b.innerHTML = svg;
        b.addEventListener('click', fn);
        return b;
      };

      const fav = mk('fav', 'Favoritar', ICON.star, () => {
        entry.fav = !entry.fav;
        if (persistLibrary()) renderLibrary(); else entry.fav = !entry.fav;
      });
      fav.setAttribute('aria-pressed', String(!!entry.fav));

      tools.append(
        fav,
        mk('', 'Renomear', ICON.edit, () => {
          const n = prompt('Nome da skin:', entry.name);
          if (n && n.trim()) { entry.name = n.trim().slice(0, 24); persistLibrary(); renderLibrary(); }
        }),
        mk('', 'Baixar PNG', ICON.down, () => downloadDataUrl(entry.data, slug(entry.name) + '.png')),
        mk('', 'Excluir', ICON.del, () => {
          if (!confirm('Excluir "' + entry.name + '" das skins salvas? Isso não pode ser desfeito.')) return;
          library = library.filter(x => x !== entry);
          persistLibrary();
          renderLibrary();
        })
      );

      card.append(open, name, badge, tools);
      libGrid.appendChild(card);
    });
  }

  document.getElementById('libSaveBtn').addEventListener('click', () => {
    if (library.length >= MAX_LIB) { flash('Limite de ' + MAX_LIB + ' skins salvas atingido.'); return; }
    const n = prompt('Nome da skin salva:', activeSkin().name);
    if (n === null) return;
    const entry = {
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      name: n.trim().slice(0, 24) || 'Skin sem nome',
      fav: false,
      ts: Date.now(),
      slim: isSlim,
      data: skinCanvas.toDataURL('image/png')
    };
    library.unshift(entry);
    if (persistLibrary()) { renderLibrary(); flash('Skin salva em "Skins salvas".'); }
    else library.shift();
  });

  libFavFilter.addEventListener('click', () => {
    onlyFavs = !onlyFavs;
    libFavFilter.setAttribute('aria-pressed', String(onlyFavs));
    renderLibrary();
  });

  // Backup: leva as skins salvas para outro navegador ou aparelho
  document.getElementById('libExportBtn').addEventListener('click', () => {
    if (!library.length) { flash('Não há skins salvas para exportar.'); return; }
    const blob = new Blob([JSON.stringify({ app: 'editor-skins-3d', version: 1, skins: library })], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    downloadDataUrl(url, 'skins-salvas.json');
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });

  function importBackup(file) {
    file.text().then(txt => {
      const d = JSON.parse(txt);
      const incoming = (Array.isArray(d) ? d : d.skins);
      if (!Array.isArray(incoming)) throw new Error('formato');
      const have = new Set(library.map(e => e.id));
      let added = 0;
      incoming.filter(validEntry).forEach(e => {
        if (have.has(e.id) || library.length >= MAX_LIB) return;
        library.push({ id: e.id, slim: typeof e.slim === "boolean" ? e.slim : undefined, name: e.name.slice(0, 24), fav: !!e.fav, ts: +e.ts || Date.now(), data: e.data });
        added++;
      });
      if (added && persistLibrary()) renderLibrary();
      flash(added ? added + ' skins restauradas do backup.' : 'Nenhuma skin nova no backup.');
    }).catch(() => flash('Esse arquivo não é um backup válido.'));
  }

  document.getElementById('libImportBtn').addEventListener('click', () => libFileInput.click());
  libFileInput.addEventListener('change', () => {
    const f = libFileInput.files[0];
    libFileInput.value = '';
    if (f) importBackup(f);
  });

  /* ============================================================
     Galeria do site: lê os PNGs da pasta "skin" do repositório (API do GitHub)
     ============================================================ */
  const GALLERY_DIR = 'skin';
  const GALLERY_MAX = 80;
  const GALLERY_CACHE = 'editor-skins-3d.gallery.v1';
  const galGrid = document.getElementById('galGrid');
  const galMsg = document.getElementById('galMsg');
  const galSearch = document.getElementById('galSearch');
  let galleryItems = [];

  // No GitHub Pages descobre dono e repositório pelo endereço; fora dele usa o repositório padrão
  function repoInfo() {
    const host = location.hostname;
    if (host.endsWith('.github.io')) {
      const repo = location.pathname.split('/')[1];
      if (repo) return { owner: host.split('.')[0], repo };
    }
    return { owner: 'Talvezpudim', repo: 'Editor-de-Skin-Minecraft' };
  }

  const prettyName = file => file.replace(/\.[a-z0-9]+$/i, '').replace(/[-_]+/g, ' ').trim() || 'Skin';

  function buildGallery(files) {
    galleryItems = files.map(f => {
      const g = { file: f.name, title: prettyName(f.name), cv: document.createElement('canvas'), ok: false, bad: false };
      g.cv.width = 16; g.cv.height = 32;
      g.img = new Image();
      g.img.crossOrigin = 'anonymous';
      g.img.onload = () => {
        const w = g.img.width, h = g.img.height;
        if (w === TEX && (h === TEX || h === TEX / 2)) {
          g.ok = true;
          g.slim = thumbnail(g.img,g.cv,g.title);
          if (g.badge) showModel(g.badge,g.slim);
        } else {
          g.bad = true;
          renderGallery();
        }
      };
      g.img.onerror = () => { g.bad = true; renderGallery(); };
      g.img.src = f.url;
      return g;
    });
    renderGallery();
  }

  function galleryToSkin(g) {
    if (!g.ok) { flash('Essa skin ainda está carregando.'); return null; }
    const sk = createSkin(g.title.slice(0, 24));
    if (g.img.height === TEX / 2) convertLegacy(sk.ctx, g.img); else sk.ctx.drawImage(g.img, 0, 0);
    return sk;
  }

  function renderGallery() {
    galGrid.textContent = '';
    const q = galSearch.value.trim().toLowerCase();
    const list = galleryItems.filter(g => !g.bad && (!q || g.title.toLowerCase().includes(q)));

    if (!galleryItems.length) return;             // a mensagem de estado já está na tela
    galMsg.hidden = list.length > 0;
    if (!list.length) galMsg.textContent = q ? 'Nenhuma skin com esse nome.' : 'Nenhuma skin válida na pasta (use PNG de 64 × 64 ou 64 × 32).';

    list.forEach(g => {
      const card = document.createElement('div');
      card.className = 'lib-card';

      const open = document.createElement('button');
      open.type = 'button';
      open.className = 'lib-thumb';
      open.title = 'Abrir "' + g.title + '" como nova camada';
      open.setAttribute('aria-label', 'Abrir ' + g.title);
      open.appendChild(g.cv);
      g.badge = document.createElement('span');
      showModel(g.badge,g.slim);
      open.addEventListener('click', () => {
        if (skins.length >= MAX_SKINS) { flash('Limite de ' + MAX_SKINS + ' skins atingido.'); return; }
        const sk = galleryToSkin(g);
        if (sk) openDetected(sk,g.slim);
      });

      const name = document.createElement('div');
      name.className = 'lib-name';
      name.textContent = g.title;
      name.title = g.file;

      const tools = document.createElement('div');
      tools.className = 'lib-tools';
      const mk = (label, svg, fn) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'lib-ico';
        b.title = label;
        b.setAttribute('aria-label', label + ': ' + g.title);
        b.innerHTML = svg;
        b.addEventListener('click', fn);
        return b;
      };

      const BOOKMARK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4h10v16l-5-3.5L7 20V4z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>';

      tools.append(
        mk('Guardar nas minhas skins', BOOKMARK, () => {
          const id = 'site:' + g.file;
          if (library.some(e => e.id === id)) { flash('"' + g.title + '" já está nas suas skins salvas.'); return; }
          if (library.length >= MAX_LIB) { flash('Limite de ' + MAX_LIB + ' skins salvas atingido.'); return; }
          const sk = galleryToSkin(g);
          if (!sk) return;
          library.unshift({ id, slim:g.slim, name: g.title.slice(0, 24), fav: false, ts: Date.now(), data: sk.canvas.toDataURL('image/png') });
          if (persistLibrary()) { renderLibrary(); flash('"' + g.title + '" guardada nas suas skins salvas.'); }
          else library.shift();
        }),
        mk('Baixar PNG', ICON.down, () => {
          const sk = galleryToSkin(g);
          if (sk) downloadDataUrl(sk.canvas.toDataURL('image/png'), slug(g.title) + '.png');
        })
      );

      card.append(open, name, g.badge, tools);
      galGrid.appendChild(card);
    });
  }

  async function loadGallery(force) {
    const { owner, repo } = repoInfo();
    galGrid.textContent = '';
    galMsg.hidden = false;
    galMsg.textContent = 'Carregando a galeria…';
    galleryItems = [];

    try {
      let files = null;

      // guarda a lista por 10 minutos: a API do GitHub limita consultas sem login
      if (!force) {
        try {
          const c = JSON.parse(sessionStorage.getItem(GALLERY_CACHE));
          if (c && c.repo === owner + '/' + repo && Date.now() - c.t < 600000) files = c.files;
        } catch (err) { /* sem cache */ }
      }

      if (!files) {
        const res = await fetch('https://api.github.com/repos/' + owner + '/' + repo + '/contents/' + GALLERY_DIR);
        if (res.status === 404) { galMsg.textContent = 'A pasta "' + GALLERY_DIR + '" não foi encontrada no repositório.'; return; }
        if (res.status === 403) { galMsg.textContent = 'O GitHub limitou as consultas por agora. Tente de novo em alguns minutos.'; return; }
        if (!res.ok) throw new Error('http ' + res.status);
        const data = await res.json();
        files = data
          .filter(f => f.type === 'file' && /\.png$/i.test(f.name) && f.download_url)
          .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR', { numeric: true }))
          .slice(0, GALLERY_MAX)
          .map(f => ({ name: f.name, url: f.download_url }));
        try { sessionStorage.setItem(GALLERY_CACHE, JSON.stringify({ t: Date.now(), repo: owner + '/' + repo, files })); } catch (err) { /* ignora */ }
      }

      if (!files.length) {
        galMsg.textContent = 'Nenhuma skin na pasta "' + GALLERY_DIR + '" ainda. Envie PNGs de 64 × 64 para ela no GitHub.';
        return;
      }
      galMsg.hidden = true;
      buildGallery(files);
    } catch (err) {
      galMsg.textContent = 'Não foi possível carregar a galeria. Verifique sua conexão.';
    }
  }

  galSearch.addEventListener('input', renderGallery);
  document.getElementById('galReload').addEventListener('click', () => loadGallery(true));

  /* ============================================================
     Raycast: do ponto do mouse até o pixel exato da textura
     ============================================================ */
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  // Uma superfície escolhida recebe tinta até nas áreas transparentes.
  // O conta-gotas continua lendo a cor visível nas duas superfícies.
  function hitTest(cx, cy, sample = false) {
    const r = dom.getBoundingClientRect();
    ndc.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const automatic = sample || paintTarget === 'auto';
    const targets = (automatic ? [...layers.outer, ...layers.base] : layers[paintTarget]).filter(m => m.visible);
    if (!targets.length) return null;
    const hits = raycaster.intersectObjects(targets, false).filter(h => h.uv);
    if (!hits.length) return null;

    const toPixel = h => {
      const face = h.object.userData.faces[Math.floor(h.faceIndex / 2)];
      const [rx, ry, rw, rh] = face.rect;
      // clamp mantém o pixel dentro da região da face (evita "vazar" para a vizinha)
      const px = clamp(Math.floor(h.uv.x * TEX), rx, rx + rw - 1);
      const py = clamp(Math.floor((1 - h.uv.y) * TEX), ry, ry + rh - 1);
      return { px, py, mesh: h.object, face, layer: h.object.userData.layer };
    };

    if (!automatic) return toPixel(hits[0]);
    for (const h of hits) {
      const t = toPixel(h);
      if (compCtx.getImageData(t.px, t.py, 1, 1).data[3] > 0) return t;
    }
    const baseHit = hits.find(h => h.object.userData.layer === 'base');
    return toPixel(baseHit || hits[0]);
  }

  /* ---------- Contorno do pixel ---------- */
  const tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3();

  function pixelCorner(face, tx, ty) {
    const [rx, ry, rw, rh] = face.rect;
    const a = (tx - rx) / rw, b = (ty - ry) / rh;
    tmpA.subVectors(face.tr, face.tl);
    tmpB.subVectors(face.bl, face.tl);
    return new THREE.Vector3()
      .copy(face.tl)
      .addScaledVector(tmpA, a)
      .addScaledVector(tmpB, b)
      .addScaledVector(face.n, 0.04);
  }

  const mirrorButton = document.getElementById('mirror');
  let mirror = false;
  function toggleMirror() {
    if (mode || tex2dMode) return;
    mirror = !mirror;
    remember('mirror', mirror);
    mirrorButton.setAttribute('aria-pressed', String(mirror));
    hideCursor();
    flash(mirror ? 'Espelho ligado para o pincel e a borracha.' : 'Espelho desligado.');
  }
  mirrorButton.addEventListener('click', toggleMirror);

  // Troca os membros e as faces laterais e reflete o retângulo inteiro,
  // inclusive quando o pincel tem tamanho par ou encosta na borda.
  function reflection(hit, box) {
    if (!mirror || !['paint', 'erase'].includes(tool)) return null;
    const { partIndex, faces } = hit.mesh.userData;
    const opposite = [0, 1, 3, 2, 5, 4][partIndex];
    const mesh = meshesByPart[opposite][hit.layer];
    if (!canPaint(mesh)) return null;
    const face = mesh.userData.faces[[0, 1, 3, 2, 4, 5][faces.indexOf(hit.face)]];
    const [x, y] = hit.face.rect;
    const [u, v, width] = face.rect;
    const sum = u + width - 1 + x;
    return { mesh, face, box: {
      x0: sum - box.x1, x1: sum - box.x0,
      y0: v + box.y0 - y, y1: v + box.y1 - y
    }};
  }

  function outline(line, mesh, face, b) {
    const corners = [
      pixelCorner(face, b.x0, b.y0),
      pixelCorner(face, b.x1 + 1, b.y0),
      pixelCorner(face, b.x1 + 1, b.y1 + 1),
      pixelCorner(face, b.x0, b.y1 + 1)
    ];
    const attr = line.geometry.getAttribute('position');
    corners.forEach((c, i) => {
      mesh.localToWorld(c);
      attr.setXYZ(i, c.x, c.y, c.z);
    });
    attr.needsUpdate = true;

    // contorno escuro sobre cores claras, claro sobre cores escuras
    const d = compCtx.getImageData(b.x0, b.y0, 1, 1).data;
    const lum = d[3] === 0 ? 0 : 0.299 * d[0] + 0.587 * d[1] + 0.114 * d[2];
    line.material.color.set(lum > 140 ? 0x000000 : 0xffffff);

  }

  function showCursor(hit) {
    const { px, py, mesh, face } = hit;
    const b = (tool === 'paint' || tool === 'erase') ? brushRect(hit) : { x0: px, y0: py, x1: px, y1: py };
    outline(cursor, mesh, face, b);
    const other = reflection(hit, b);
    reflectedCursor.visible = !!other;
    reflectedRect = other ? other.box : null;
    if (other) outline(reflectedCursor, other.mesh, other.face, other.box);
    hoverRect = b;
    invalidate2D();
    cursor.visible = true;
    coordsEl.textContent = `${mesh.userData.label} (${hit.layer === 'outer' ? 'externa' : 'base'}) · x ${px}, y ${py}`;
    invalidate();
  }

  function hideCursor() {
    reflectedCursor.visible = false;
    reflectedRect = null;
    if (cursor.visible) { cursor.visible = false; invalidate(); }
    if (hoverRect) { hoverRect = null; invalidate2D(); }
  }

  /* ============================================================
     Pintura
     ============================================================ */
  // Área do pincel, sempre dentro da face onde o mouse está
  function brushRect(hit) {
    const [rx, ry, rw, rh] = hit.face.rect;
    const off = Math.floor((brushSize - 1) / 2);
    const x0 = clamp(hit.px - off, rx, rx + rw - 1);
    const y0 = clamp(hit.py - off, ry, ry + rh - 1);
    const x1 = clamp(hit.px - off + brushSize - 1, rx, rx + rw - 1);
    const y1 = clamp(hit.py - off + brushSize - 1, ry, ry + rh - 1);
    return { x0, y0, x1, y1 };
  }

  function applyPixel(hit) {
    // guarda o desfazer só quando algum pixel é de fato alterado
    if (!strokePushed) {
      pushUndo();
      strokePushed = true;
      if (tool === 'paint') addRecent(color);
    }
    const box = brushRect(hit);
    paintBox(box);
    const other = reflection(hit, box);
    if (other) paintBox(other.box);
  }

  function paintBox({ x0, y0, x1, y1 }) {
    const w = x1 - x0 + 1, h = y1 - y0 + 1;
    if (tool === 'erase') {
      ctx.clearRect(x0, y0, w, h);
    } else {
      ctx.fillStyle = color;
      ctx.fillRect(x0, y0, w, h);
    }
  }

  // Percorre o trajeto do mouse em pequenos passos para não deixar falhas
  function strokeTo(x, y) {
    const dx = x - lastX, dy = y - lastY;
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 2));
    let last = null;
    for (let i = 1; i <= steps; i++) {
      const hit = hitTest(lastX + (dx * i) / steps, lastY + (dy * i) / steps);
      if (hit) { applyPixel(hit); last = hit; }
    }
    lastX = x; lastY = y;
    refreshTexture();
    if (last) showCursor(last);
  }

  function updateHistory() {
    const s = activeSkin();
    document.getElementById('undoBtn').disabled = !s.undo.length;
    document.getElementById('redoBtn').disabled = !s.redo.length;
  }

  function pushUndo() {
    const s = activeSkin();
    s.undo.push(s.ctx.getImageData(0, 0, TEX, TEX));
    if (s.undo.length > MAX_UNDO) s.undo.shift();
    s.redo.length = 0;
  }

  function undo() {
    const s = activeSkin();
    const snap = s.undo.pop();
    if (!snap) { flash('Nada para desfazer.'); return; }
    s.redo.push(s.ctx.getImageData(0, 0, TEX, TEX));
    s.ctx.putImageData(snap, 0, 0);
    refreshTexture();
  }

  function redo() {
    const s = activeSkin();
    const snap = s.redo.pop();
    if (!snap) { flash('Nada para refazer.'); return; }
    s.undo.push(s.ctx.getImageData(0, 0, TEX, TEX));
    s.ctx.putImageData(snap, 0, 0);
    refreshTexture();
  }

  // keepTool: o botão do meio pega a cor sem trocar a ferramenta que você está usando
  function pickPixel(px, py, keepTool) {
    const [r, g, b, a] = compCtx.getImageData(px, py, 1, 1).data;
    if (a === 0) { flash('Esse pixel é transparente.'); return; }
    setColor('#' + [r, g, b].map(v => v.toString(16).padStart(2, '0')).join(''));
    if (!keepTool) setTool('paint');
  }

  function pickColorAt(x, y, keepTool) {
    const hit = hitTest(x, y, true);
    if (hit) pickPixel(hit.px, hit.py, keepTool);
  }

  const scope = document.getElementById('replaceScope');
  function explainReplacement() {
    document.getElementById('replaceHelp').textContent =
      'Escolha a nova cor e clique na antiga. ' + (scope.value === 'skin'
        ? 'Inclui a base, a externa e as partes ocultas.'
        : 'Respeita as partes visíveis e a camada selecionada.');
  }
  scope.addEventListener('change', explainReplacement);
  explainReplacement();

  function replaceAt(hit) {
    if (!hit) return;
    const image = ctx.getImageData(0, 0, TEX, TEX);
    const data = image.data;
    const offset = 4 * (hit.py * TEX + hit.px);
    if (!data[offset + 3]) return flash('Escolha um pixel com cor na skin ativa.');
    const [r, g, b] = data.slice(offset, offset + 3);
    const rgb = color.slice(1).match(/../g).map(v => parseInt(v, 16));
    if (r === rgb[0] && g === rgb[1] && b === rgb[2]) return flash('Escolha uma cor diferente.');
    const faces = getFaceMap();
    let count = 0;
    for (let i = 0; i < data.length; i += 4) {
      const f = faces[i / 4];
      if (!f || (scope.value === 'editable' && !canPaint(f.mesh))) continue;
      if (data[i + 3] && data[i] === r && data[i + 1] === g && data[i + 2] === b) {
        data.set(rgb, i);
        count++;
      }
    }
    if (!count) return;
    pushUndo();
    ctx.putImageData(image, 0, 0);
    refreshTexture();
    addRecent(color);
    flash(count + (count === 1 ? ' pixel alterado.' : ' pixels alterados.') + ' Ctrl+Z para desfazer.');
  }

  // Balde: preenche a área contínua de mesma cor, dentro da face onde você clicou
  function floodFill(hit) {
    const [rx, ry, rw, rh] = hit.face.rect;
    const data = compCtx.getImageData(rx, ry, rw, rh).data;
    const t = ((hit.py - ry) * rw + (hit.px - rx)) * 4;
    const tr = data[t], tg = data[t + 1], tb = data[t + 2], ta = data[t + 3];
    const fr = parseInt(color.slice(1, 3), 16);
    const fg = parseInt(color.slice(3, 5), 16);
    const fb = parseInt(color.slice(5, 7), 16);
    if (ta === 255 && tr === fr && tg === fg && tb === fb) { flash('Essa área já está dessa cor.'); return; }

    const same = i => data[i + 3] === ta && (ta === 0 || (data[i] === tr && data[i + 1] === tg && data[i + 2] === tb));
    const seen = new Uint8Array(rw * rh);
    const stack = [[hit.px, hit.py]];
    const pts = [];
    while (stack.length) {
      const [x, y] = stack.pop();
      if (x < rx || y < ry || x >= rx + rw || y >= ry + rh) continue;
      const k = (y - ry) * rw + (x - rx);
      if (seen[k]) continue;
      seen[k] = 1;
      if (!same(k * 4)) continue;
      pts.push(x, y);
      stack.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
    }

    pushUndo();
    ctx.fillStyle = color;
    for (let i = 0; i < pts.length; i += 2) ctx.fillRect(pts[i], pts[i + 1], 1, 1);
    refreshTexture();
    addRecent(color);
  }

  /* ---------- Eventos do mouse/toque ---------- */
  // Dois dedos: pinça dá zoom e arrastar gira o boneco. Um dedo continua pintando.
  const touches = new Map();
  let gesture = null;
  let gestureLock = false;     // depois do gesto, ignora o dedo que sobrou até ele sair

  function gestureState() {
    const [a, b] = [...touches.values()];
    return { dist: Math.hypot(a.x - b.x, a.y - b.y) || 1, cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 };
  }

  function startGesture() {
    mode = 'gesture';          // encerra qualquer pincelada em andamento
    hideCursor();
    touches.forEach((_, id) => { try { dom.setPointerCapture(id); } catch (err) { /* ignora */ } });
    gesture = gestureState();
  }

  function moveGesture() {
    const g = gestureState();
    zoom(gesture.dist / g.dist);
    orbit.theta -= (g.cx - gesture.cx) * 0.008;
    orbit.phi = clamp(orbit.phi - (g.cy - gesture.cy) * 0.008, 0.08, Math.PI - 0.08);
    gesture = g;
    updateCamera();
  }

  dom.addEventListener('contextmenu', e => e.preventDefault());
  // evita o "autoscroll" do navegador ao apertar o botão do meio
  dom.addEventListener('mousedown', e => { if (e.button === 1) e.preventDefault(); });

  dom.addEventListener('pointerdown', e => {
    if (e.pointerType === 'touch') {
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (touches.size >= 2) { startGesture(); return; }
      if (gestureLock) return;
    }
    // botão do meio (roda): conta-gotas, em qualquer ferramenta
    if (e.button === 1) {
      pickColorAt(e.clientX, e.clientY, true);
      return;
    }
    const wantsOrbit = e.button === 2 || tool === 'orbit' || spaceDown;
    if (!wantsOrbit && e.button !== 0) return;

    focusPart.blur();
    dom.setPointerCapture(e.pointerId);
    lastX = e.clientX; lastY = e.clientY;

    if (wantsOrbit) {
      mode = 'orbit';
      hideCursor();
      dom.style.cursor = 'grabbing';
      return;
    }

    if (tool === 'pick') { pickColorAt(e.clientX, e.clientY); return; }

    if (!activeSkin().visible) {
      flash('Essa skin está oculta. Marque o visto dela para pintar.');
      return;
    }
    if (paintTarget !== 'auto' && !layerVisible[paintTarget]) {
      flash('A camada selecionada está oculta. Clique no olho para pintar.');
      return;
    }
    if (![...layers.base, ...layers.outer].some(m => m.visible)) {
      flash('Tudo está oculto. Ligue uma camada ou parte do corpo para pintar.');
      return;
    }
    if (tool === 'replace') return replaceAt(hitTest(e.clientX, e.clientY));
    if (tool === 'fill') {
      const fillHit = hitTest(e.clientX, e.clientY);
      if (fillHit) floodFill(fillHit);
      return;
    }
    strokePushed = false;
    mode = 'paint';
    const hit = hitTest(e.clientX, e.clientY);
    if (hit) { applyPixel(hit); refreshTexture(); showCursor(hit); }
  });

  dom.addEventListener('pointermove', e => {
    if (e.pointerType === 'touch' && touches.has(e.pointerId)) {
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (mode === 'gesture') { moveGesture(); return; }
      if (gestureLock) return;
    }
    if (mode === 'orbit') {
      orbit.theta -= (e.clientX - lastX) * 0.008;
      orbit.phi = clamp(orbit.phi - (e.clientY - lastY) * 0.008, 0.08, Math.PI - 0.08);
      lastX = e.clientX; lastY = e.clientY;
      updateCamera();
      return;
    }
    if (mode === 'paint') { strokeTo(e.clientX, e.clientY); return; }

    if (tool === 'orbit' || spaceDown) { hideCursor(); return; }
    const hit = hitTest(e.clientX, e.clientY, tool === 'pick');
    if (hit) showCursor(hit);
    else { hideCursor(); coordsEl.textContent = 'Passe o mouse sobre o boneco'; }
  });

  function endPointer(e) {
    if (e.pointerType === 'touch') {
      touches.delete(e.pointerId);
      if (mode === 'gesture') {
        if (touches.size >= 2) { gesture = gestureState(); return; }
        gestureLock = touches.size > 0;
      } else if (!touches.size) {
        gestureLock = false;
      }
    }
    mode = null;
    if (dom.hasPointerCapture(e.pointerId)) dom.releasePointerCapture(e.pointerId);
    updateCursorStyle();
  }
  dom.addEventListener('pointerup', endPointer);
  dom.addEventListener('pointercancel', endPointer);
  dom.addEventListener('pointerleave', () => {
    if (mode) return;
    hideCursor();
    coordsEl.textContent = 'Passe o mouse sobre o boneco';
  });

  dom.addEventListener('wheel', e => {
    e.preventDefault();
    zoom(Math.exp(e.deltaY * 0.0012));
  }, { passive: false });

  const focusPart = document.getElementById('focusPart');
  PARTS.forEach((part, i) => focusPart.add(new Option(part.label, String(i))));
  function followFocus() {
    if (!focusPart.value) return;
    meshesByPart[Number(focusPart.value)].base.getWorldPosition(orbit.target);
    updateCamera();
  }

  function focusCamera() {
    hideCursor();
    if (!focusPart.value) {
      orbit.target.set(0, 16, 0);
      orbit.radius = aerial(pose) ? Math.max(80,69/camera.aspect) : DEFAULT_ORBIT.radius;
    } else {
      const i = Number(focusPart.value);
      const p = PARTS[i];
      meshesByPart[i].base.getWorldPosition(orbit.target);
      orbit.radius = Math.max(28, 2.9 * p.h, 2.65 * (p.w + 1) / camera.aspect);
      if (!partVisible[i]) flash('Essa parte está oculta. Clique nela no bonequinho para mostrar.');
    }
    updateCamera();
  }
  focusPart.addEventListener('change', focusCamera);
  document.getElementById('quickOpen').onclick = () => fileInput.click();
  document.getElementById('quickSave').onclick = () => document.getElementById('downloadBtn').click();

  /* ---------- Botões de câmera ---------- */
  document.getElementById('zoomIn').addEventListener('click', () => zoom(0.85));
  document.getElementById('zoomOut').addEventListener('click', () => zoom(1.18));
  function centerPoseCamera() {
    focusPart.value = '';
    Object.assign(orbit, DEFAULT_ORBIT);
    if (aerial(pose)) {
      orbit.theta = 1.08;
      orbit.phi = 1.23;
    }
    focusCamera();
  }
  document.getElementById('resetCam').addEventListener('click', centerPoseCamera);

  /* ---------- Ações da skin ---------- */
  document.getElementById('undoBtn').addEventListener('click', undo);
  document.getElementById('redoBtn').addEventListener('click', redo);

  const sizeButtons = document.querySelectorAll('.bsize');
  function setBrushSize(n) {
    brushSize = clamp(n, 1, 3);
    remember('brush', brushSize);
    sizeButtons.forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.size === brushSize)));
    hideCursor();
  }
  sizeButtons.forEach(b => b.addEventListener('click', () => setBrushSize(+b.dataset.size)));

  function clearLayer(layer, doneMsg) {
    pushUndo();
    PARTS.forEach(p => {
      const [u, v] = p[layer];
      ctx.clearRect(u, v, 2 * (p.d + p.w), p.d + p.h);
    });
    refreshTexture();
    flash(doneMsg);
  }
  document.getElementById('clearOuterBtn').addEventListener('click', () => clearLayer('outer', 'Camada externa limpa. Dá para desfazer.'));
  document.getElementById('clearBaseBtn').addEventListener('click', () => clearLayer('base', 'Camada base limpa. Dá para desfazer.'));

  document.getElementById('steveBtn').addEventListener('click', () => {
    pushUndo();
    drawBase();
    refreshTexture();
  });

  document.getElementById('importBtn').addEventListener('click', () => fileInput.click());

  fileInput.addEventListener('change', () => {
    const files = Array.from(fileInput.files);
    fileInput.value = '';
    if (files.length) importFiles(files);
  });

  const paperDialog = document.getElementById('paperDialog');
  const paperPreview = document.getElementById('paperPreview');
  const paperDownload = document.getElementById('paperDownload');
  document.getElementById('paperClose').onclick = () => paperDialog.close();
  paperDialog.addEventListener('keydown', e => e.stopPropagation());
  paperDialog.addEventListener('close', () => { paperDownload.onclick = null; });

  document.getElementById('paperBtn').addEventListener('click', () => {
    const pieces = PARTS.map((p,i) => ({
      label: i===1 ? 'Tronco' : p.label, w:p.w, h:p.h, d:p.d,
      base: meshesByPart[i].base.userData.faces,
      outer: meshesByPart[i].outer.userData.faces
    }));
    const filled = compCtx.getImageData(0,0,TEX,TEX).data;
    if (!getFaceMap().some((face,i) => face && filled[4*i+3])) {
      flash('Abra ou pinte uma skin antes de baixar o molde.');
      return;
    }
    const name = activeSkin().name;
    const pdf = createPapercraft(skinCanvas,pieces,isSlim,name,paperPreview);
    paperDownload.onclick = () => {
      const url = URL.createObjectURL(pdf);
      downloadDataUrl(url,slug(name)+'-papercraft.pdf');
      setTimeout(() => URL.revokeObjectURL(url),30000);
    };
    paperDialog.showModal();
    document.getElementById('paperSheet').scrollTop = 0;
  });

  // Baixa a textura em 64x64 reais, com transparência
  document.getElementById('downloadBtn').addEventListener('click', () => {
    pngCanvas().toBlob(blob => {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'skin.png';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }, 'image/png');
  });

  // Ícones vetoriais da barra de ferramentas.
  const glyphs = {
    paint: 'M9 13 18 3Q21 1 22 4L12 16ZM9 13Q4 12 4 17Q4 20 2 21Q13 22 12 16Z',
    erase: 'M3 14 14 3Q15 2 16 3L21 8Q22 9 21 10L11 20H7L3 16Q2 15 3 14ZM8 9 16 15M11 20H22',
    fill: 'M3 12 12 3 21 12 12 21ZM4 12H20M6 2 12 9M21 16Q17 21 21 21Q24 21 21 16Z',
    pick: 'M14 7 18 3Q21 1 22 5L17 10M11 5 19 13M12 7 4 15 3 21 9 19 17 11M6 14H13',
    orbit: 'M20.5 10A8.6 8.6 0 1 0 20 16M20.5 4V10H14.5',
    replace: 'M3 7H20L16 3M21 17H4L8 21M4 11H10V14H4ZM14 10H20V13H14Z',
    mirror: 'M12 2V5M12 9V15M12 19V22M8 5 2 18H8ZM16 5 22 18H16Z',
    undoBtn: 'M9 4 3 10 9 16M4 10H14Q21 10 21 19',
    redoBtn: 'M15 4 21 10 15 16M20 10H10Q3 10 3 19'
  };
  document.querySelectorAll('.tools button, #mirror, #undoBtn, #redoBtn').forEach(b => {
    const key = b.dataset.tool || b.id;
    const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(svg.namespaceURI, 'path');
    path.setAttribute('d', glyphs[key]);
    svg.append(path);
    b.prepend(svg);
  });

  const fullBtn = document.getElementById('fullBtn');
  function syncFull() {
    const active = !!document.fullscreenElement || document.body.classList.contains('expanded');
    const label = active ? 'Sair da tela cheia' : 'Tela cheia';
    fullBtn.setAttribute('aria-pressed', String(active));
    fullBtn.setAttribute('aria-label', label);
    fullBtn.title = label + ' (F)';
    fullBtn.querySelector('span').textContent = active ? 'Sair' : label;
    fullBtn.querySelector('path').setAttribute('d', active
      ? 'M4 9H9V4M15 4V9H20M4 15H9V20M15 20V15H20'
      : 'M9 4H4v5m11-5h5v5M4 15v5h5m6 0h5v-5');
    requestAnimationFrame(resize);
  }
  async function toggleFullscreen() {
    if (document.fullscreenElement) {
      await document.exitFullscreen();
    } else if (document.body.classList.contains('expanded')) {
      document.body.classList.remove('expanded');
    } else {
      try { await document.documentElement.requestFullscreen(); }
      catch {
        document.body.classList.add('expanded');
        flash('Tela cheia indisponível neste navegador. Área de edição ampliada.');
      }
    }
    syncFull();
  }
  fullBtn.addEventListener('click', toggleFullscreen);
  document.addEventListener('fullscreenchange', syncFull);
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && document.body.classList.contains('expanded')) toggleFullscreen();
  });

  /* ---------- Atalhos ---------- */
  document.addEventListener('keydown', e => {
    if (e.target instanceof Element && e.target.matches('input[type="text"], input[type="search"], select')) return;
    const k = e.key.toLowerCase();

    if ((e.ctrlKey || e.metaKey) && k === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
    if ((e.ctrlKey || e.metaKey) && k === 'y') { e.preventDefault(); redo(); return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return;

    if (e.code === 'Space' && e.target === document.body) {
      e.preventDefault();
      if (!spaceDown) { spaceDown = true; hideCursor(); updateCursorStyle(); }
      return;
    }
    if (['0', '1', '2'].includes(k)) chooseTarget(['auto', 'base', 'outer'][Number(k)]);
    else if (k === 'm' && !e.repeat) toggleMirror();
    else if (k === 'x') setTool('replace');
    else if (k === 'f' && !e.repeat) toggleFullscreen();
    else if (k === 'b') setTool('paint');
    else if (k === 'e') setTool('erase');
    else if (k === 'g') setTool('fill');
    else if (k === 'i') setTool('pick');
    else if (k === 't') toggleTex();
    else if (k === 'p') togglePause();
    else if (k === 'r') setTool('orbit');
    else if (k === 'o') setLayerVisible('outer', !layerVisible.outer);
    else if (k === '[') setBrushSize(brushSize - 1);
    else if (k === ']') setBrushSize(brushSize + 1);
  });

  document.addEventListener('keyup', e => {
    if (e.code === 'Space') { spaceDown = false; updateCursorStyle(); }
  });

  /* ============================================================
     Cores recentes e paleta salva
     ============================================================ */
  const COLORS_KEY = 'editor-skins-3d.colors.v1';
  const MAX_RECENT = 12;
  const MAX_SAVED = 32;
  const isHex = c => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c);
  let recentColors = [];
  let savedColors = [];

  try {
    const d = JSON.parse(localStorage.getItem(COLORS_KEY));
    if (d) {
      recentColors = (d.recent || []).filter(isHex).map(c => c.toLowerCase()).slice(0, MAX_RECENT);
      savedColors = (d.saved || []).filter(isHex).map(c => c.toLowerCase()).slice(0, MAX_SAVED);
    }
  } catch (err) { /* sem cores guardadas */ }

  function persistColors() {
    try { localStorage.setItem(COLORS_KEY, JSON.stringify({ recent: recentColors, saved: savedColors })); }
    catch (err) { /* sem armazenamento: segue sem guardar */ }
  }

  const recentBox = document.getElementById('recentSwatches');
  const savedBox = document.getElementById('savedSwatches');
  const recentEmpty = document.getElementById('recentEmpty');
  const savedEmpty = document.getElementById('savedEmpty');

  // Escolher uma cor: borracha, conta-gotas e girar voltam para o pincel; o balde continua
  function useColor(c) {
    setColor(c);
    if (tool === 'erase' || tool === 'pick' || tool === 'orbit') setTool('paint');
  }

  function makeSwatch(c) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'swatch';
    b.style.background = c;
    b.title = c;
    b.setAttribute('aria-label', 'Usar cor ' + c);
    b.addEventListener('click', () => useColor(c));
    return b;
  }

  function renderColors() {
    recentBox.textContent = '';
    recentColors.forEach(c => recentBox.appendChild(makeSwatch(c)));
    recentEmpty.hidden = recentColors.length > 0;

    savedBox.textContent = '';
    savedColors.forEach(c => {
      const wrap = document.createElement('div');
      wrap.className = 'swatch-wrap';
      const x = document.createElement('button');
      x.type = 'button';
      x.className = 'swatch-x';
      x.textContent = '×';
      x.title = 'Remover da paleta';
      x.setAttribute('aria-label', 'Remover ' + c + ' da paleta');
      x.addEventListener('click', () => {
        savedColors = savedColors.filter(v => v !== c);
        persistColors();
        renderColors();
      });
      wrap.append(makeSwatch(c), x);
      savedBox.appendChild(wrap);
    });
    savedEmpty.hidden = savedColors.length > 0;
  }

  function addRecent(c) {
    c = c.toLowerCase();
    if (recentColors[0] === c) return;
    recentColors = [c, ...recentColors.filter(v => v !== c)].slice(0, MAX_RECENT);
    persistColors();
    renderColors();
  }

  document.getElementById('palAdd').addEventListener('click', () => {
    if (savedColors.includes(color)) { flash('Essa cor já está na sua paleta.'); return; }
    if (savedColors.length >= MAX_SAVED) { flash('Paleta cheia (' + MAX_SAVED + ' cores). Remova alguma.'); return; }
    savedColors.push(color);
    persistColors();
    renderColors();
    flash('Cor salva na paleta.');
  });

  // Pega as cores mais usadas da skin e coloca na paleta
  document.getElementById('palFromSkin').addEventListener('click', () => {
    const d = compCtx.getImageData(0, 0, TEX, TEX).data;
    const counts = new Map();
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 128) continue;
      const hex = '#' + [d[i], d[i + 1], d[i + 2]].map(v => v.toString(16).padStart(2, '0')).join('');
      counts.set(hex, (counts.get(hex) || 0) + 1);
    }
    const room = MAX_SAVED - savedColors.length;
    const top = [...counts.entries()].sort((a, b) => b[1] - a[1]).map(e => e[0])
      .filter(c => !savedColors.includes(c)).slice(0, Math.min(12, room));
    if (!top.length) { flash(room ? 'Não há cores novas na skin.' : 'Paleta cheia. Remova alguma cor.'); return; }
    savedColors.push(...top);
    persistColors();
    renderColors();
    flash(top.length + (top.length === 1 ? ' cor adicionada' : ' cores adicionadas') + ' da skin.');
  });

  renderColors();

  /* ============================================================
     Textura 2D: a skin inteira (64x64) para pintar direto
     ============================================================ */
  const workspace = document.getElementById('workspace');
  const texPanel = document.getElementById('texPanel');
  const texToggle = document.getElementById('texToggle');
  const texGrid = document.getElementById('texGrid');
  const texCanvas = document.getElementById('texCanvas');
  const tctx = texCanvas.getContext('2d');
  const TEX_RES = 512;
  const TS = TEX_RES / TEX;           // tamanho de cada pixel da skin na tela 2D
  texCanvas.width = texCanvas.height = TEX_RES;

  const UI_KEY = 'editor-skins-3d.ui.v1';
  let ui = {};
  try { ui = JSON.parse(localStorage.getItem(UI_KEY)) || {}; } catch (err) { ui = {}; }
  function saveUI() {
    try { localStorage.setItem(UI_KEY, JSON.stringify(ui)); } catch (err) { /* ignora */ }
  }

  const makeCanvas = () => {
    const c = document.createElement('canvas');
    c.width = c.height = TEX_RES;
    return c;
  };

  // Fundo xadrez (transparência) e grade: desenhados uma vez só
  const checkerCv = makeCanvas();
  (function () {
    const c = checkerCv.getContext('2d');
    const q = TS / 2;
    for (let y = 0; y < TEX_RES / q; y++) {
      for (let x = 0; x < TEX_RES / q; x++) {
        c.fillStyle = (x + y) % 2 ? '#2a2e3b' : '#232734';
        c.fillRect(x * q, y * q, q, q);
      }
    }
  })();

  const gridCv = makeCanvas();
  (function () {
    const c = gridCv.getContext('2d');
    for (let i = 0; i <= TEX; i++) {
      c.fillStyle = i % 8 === 0 ? 'rgba(255,255,255,0.24)' : 'rgba(255,255,255,0.07)';
      c.fillRect(Math.min(i * TS, TEX_RES - 1), 0, 1, TEX_RES);
      c.fillRect(0, Math.min(i * TS, TEX_RES - 1), TEX_RES, 1);
    }
  })();

  const maskCv = makeCanvas();
  const mctx = maskCv.getContext('2d');

  function getFaceMap() {
    if (faceMap) return faceMap;
    faceMap = new Array(TEX * TEX).fill(null);
    ['base', 'outer'].forEach(layer => layers[layer].forEach(mesh => {
      mesh.userData.faces.forEach(face => {
        const [rx, ry, rw, rh] = face.rect;
        for (let y = ry; y < ry + rh; y++) {
          for (let x = rx; x < rx + rw; x++) faceMap[y * TEX + x] = { mesh, face };
        }
      });
    }));
    return faceMap;
  }

  // Escurece o que não recebe tinta: fora do boneco ou parte/camada oculta
  function buildMask() {
    const map = getFaceMap();
    mctx.clearRect(0, 0, TEX_RES, TEX_RES);
    mctx.fillStyle = 'rgba(8, 10, 15, 0.68)';
    for (let y = 0; y < TEX; y++) {
      for (let x = 0; x < TEX; x++) {
        const f = map[y * TEX + x];
        if (!f || !canPaint(f.mesh)) mctx.fillRect(x * TS, y * TS, TS, TS);
      }
    }
    maskDirty = false;
  }

  // Faixa entre as faces superiores da cabeça e do chapéu, nos dois modelos.
  // A assinatura pertence à exportação e nunca entra na textura do modelo.
  const markMode = document.getElementById('markMode');
  const markIcon = document.getElementById('markIcon');
  const markWarn = document.getElementById('markWarn');
  const markLabel = markIcon.closest('.mark-setting');
  const markTitle = markLabel.title;
  const markColors = { mint: '#5eead4', white: '#f4f4f3', ink: '#111111' };
  const logo = [
    '..###......',
    '.#..#.#...#',
    '#...#..#.#.',
    '#####...#..',
    '#...#..#.#.',
    '#####.#...#',
    '.#..#.#####',
    '..###..###.'
  ];
  const markWidth = logo[0].length;
  const markHeight = logo.length;
  const markPixels = [];
  logo.forEach((row,y) => [...row].forEach((pixel,x) => {
    if (pixel === '#') markPixels.push([x,y]);
  }));
  const markStamps = {};
  for (const [key, shade] of Object.entries(markColors)) {
    const stamp = document.createElement('canvas');
    stamp.width = markWidth;
    stamp.height = markHeight;
    const brush = stamp.getContext('2d');
    brush.fillStyle = shade;
    for (const [x,y] of markPixels) brush.fillRect(x,y,1,1);
    markStamps[key] = stamp;
  }

  // Marca "Personagem": arte 8 × 32 na coluna da direita da textura (x 56–63, y 16–47),
  // outro trecho que não aparece no jogo. As cores são fixas.
  const artPalette = {a: '#ffd552', b: '#fff7d7', c: '#87320c', d: '#c35808', e: '#ea8808', f: '#ffe16a', g: '#ffb62d', h: '#382014'};
  const artRows = [
    '..a.....',
    '.aba....',
    '..a...a.',
    '.....aba',
    '......a.',
    '..cccc..',
    '.cbddde.',
    '.ddeece.',
    '.edfgge.',
    '.gffffg.',
    '.fhffhg.',
    'gffffffg',
    'beggggeb',
    '.bbbbbb.',
    '.ceddec.',
    '.edcede.',
    '.ge..dc.',
    '.de..eg.',
    '..d..ed.',
    '..g..e..',
    '..e..g..',
    '..e..d.e',
    '..d..e.g',
    '..g..e..',
    'e.e..d..',
    'g.e.....',
    '..d..e..',
    '..g..g..',
    '....e...',
    '.e..d...',
    '.g..g...',
    '....e...'
  ];
  const ART_X = 56, ART_Y = 16, ART_W = 8, ART_H = 32;
  const artGrid = artRows.map(row => [...row].map(ch => ch === '.' ? -1 : parseInt(artPalette[ch].slice(1), 16)));
  const artStamp = document.createElement('canvas');
  artStamp.width = ART_W;
  artStamp.height = ART_H;
  (function () {
    const brush = artStamp.getContext('2d');
    artGrid.forEach((row, y) => row.forEach((rgb, x) => {
      if (rgb < 0) return;
      brush.fillStyle = '#' + rgb.toString(16).padStart(6, '0');
      brush.fillRect(x, y, 1, 1);
    }));
  })();

  function refreshMarkIcon() {
    const icon = markIcon.getContext('2d');
    icon.clearRect(0,0,markWidth,markHeight);
    if (markMode.value === 'art') icon.drawImage(artStamp,0,5,8,8,1,0,8,8);   // rosto do personagem
    else icon.drawImage(markStamps[markMode.value] || markStamps.white,0,0);
    markIcon.classList.toggle('light',markMode.value === 'ink');
    markIcon.classList.toggle('inactive',markMode.value === 'off');
    invalidate2D();
    refreshMarkState();
  }
  if (['mint','ink','white','art','off'].includes(ui.mark)) markMode.value = ui.mark;
  markMode.onchange = () => {
    ui.mark = markMode.value;
    saveUI();
    refreshMarkIcon();
  };
  refreshMarkIcon();

  function markPosition() {
    const pixels = compCtx.getImageData(24,0,16,8).data;
    const map = getFaceMap();
    let free = null;
    for (const left of [26,27,25,28,24,29]) {
      if (markPixels.some(([x,y]) => map[y*TEX+left+x])) continue;
      const offsets = markPixels.map(([x,y]) => (16*y+left-24+x)*4);
      if (free === null && offsets.every(i => !pixels[i+3])) free = left;
      // Reconhece apenas uma assinatura completa do editor ao reimportar.
      for (const shade of Object.values(markColors)) {
        const rgb = parseInt(shade.slice(1),16);
        if (offsets.every(i => pixels[i+3]===255 &&
          ((pixels[i]<<16) | (pixels[i+1]<<8) | pixels[i+2])===rgb)) {
          return {left, existing:true};
        }
      }
    }
    return {left:free, existing:false};
  }

  // Livre (vazio), já presente (igual à arte) ou ocupado por outra coisa.
  function artPosition() {
    const map = getFaceMap();
    for (let y = 0; y < ART_H; y++) {
      for (let x = 0; x < ART_W; x++) if (map[(ART_Y + y) * TEX + ART_X + x]) return {left:null, existing:false};
    }
    const d = compCtx.getImageData(ART_X, ART_Y, ART_W, ART_H).data;
    let empty = true, same = true;
    for (let y = 0; y < ART_H; y++) {
      for (let x = 0; x < ART_W; x++) {
        const i = (y * ART_W + x) * 4, a = d[i + 3], rgb = artGrid[y][x];
        if (a) empty = false;
        if (rgb < 0 ? a !== 0 : !(a === 255 && ((d[i] << 16) | (d[i + 1] << 8) | d[i + 2]) === rgb)) same = false;
      }
    }
    if (empty) return {left:ART_X, existing:false};
    return same ? {left:ART_X, existing:true} : {left:null, existing:false};
  }

  // Deixa visível quando a marca não cabe: antes o aviso só aparecia ao baixar.
  function refreshMarkState() {
    const mode = markMode.value;
    const blocked = mode === 'art' ? artPosition().left === null
      : !!markStamps[mode] && markPosition().left === null;
    markWarn.hidden = !blocked;
    markIcon.classList.toggle('blocked', blocked);
    markLabel.title = blocked ? 'O espaço da marca está ocupado: o PNG sai sem a marca.' : markTitle;
  }
  // Partes da textura que nenhum modelo usa (nem clássico nem slim): não aparecem no jogo,
  // então limpar é seguro. Cada skin guarda um passo de desfazer.
  let usableMask = null;
  function getUsableMask() {
    if (usableMask) return usableMask;
    usableMask = new Uint8Array(TEX * TEX);
    for (const part of PARTS) {
      const w = part.arm ? 4 : part.w, h = part.h, d = part.d;   // braço clássico = união dos dois modelos
      for (const [u, v] of [part.base, part.outer]) {
        for (const [x, y, rw, rh] of [
          [u + d, v, w, d], [u + d + w, v, w, d],
          [u, v + d, d, h], [u + d, v + d, w, h], [u + d + w, v + d, d, h], [u + 2 * d + w, v + d, w, h]
        ]) {
          for (let j = y; j < y + rh; j++) for (let i = x; i < x + rw; i++) usableMask[j * TEX + i] = 1;
        }
      }
    }
    return usableMask;
  }

  function clearUnusable() {
    const usable = getUsableMask();
    let touched = 0, pixels = 0;
    skins.forEach(sk => {
      const before = sk.ctx.getImageData(0, 0, TEX, TEX);
      const img = sk.ctx.getImageData(0, 0, TEX, TEX);
      const d = img.data;
      let n = 0;
      for (let i = 0; i < TEX * TEX; i++) {
        if (usable[i] || !d[i * 4 + 3]) continue;
        d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = d[i * 4 + 3] = 0;
        n++;
      }
      if (!n) return;
      sk.undo.push(before);
      if (sk.undo.length > MAX_UNDO) sk.undo.shift();
      sk.redo.length = 0;
      sk.ctx.putImageData(img, 0, 0);
      touched++;
      pixels += n;
    });
    recomposite();
    flash(touched
      ? 'Partes não usáveis limpas em ' + touched + (touched === 1 ? ' skin' : ' skins') + ' (' + pixels + ' pixels). Ctrl+Z desfaz.'
      : 'Não havia nada para limpar: só há pixels nas partes usadas pelo boneco.');
  }
  document.getElementById('markFree').addEventListener('click', clearUnusable);
  document.getElementById('clearUnusable').addEventListener('click', clearUnusable);

  let markQueued = false;
  markHook = () => {
    if (markQueued) return;
    markQueued = true;
    requestAnimationFrame(() => { markQueued = false; refreshMarkState(); });
  };

  function pngCanvas() {
    const mode = markMode.value;
    const strip = markPosition(), art = artPosition();
    const wantArt = mode === 'art', stamp = markStamps[mode];
    if ((wantArt && art.left === null) || (stamp && strip.left === null)) {
      flash('Espaço da marca ocupado. PNG preservado sem adicionar a marca.');
      return skinCanvas;
    }
    // uma marca do editor que já está na textura e não é a escolhida sai do PNG
    const dropStrip = strip.existing && !stamp;
    const dropArt = art.existing && !wantArt;
    if (!wantArt && !stamp && !dropStrip && !dropArt) return skinCanvas;
    const out = document.createElement('canvas');
    out.width = out.height = TEX;
    const c = out.getContext('2d');
    c.drawImage(skinCanvas,0,0);
    if (dropStrip) for (const [x,y] of markPixels) c.clearRect(strip.left+x,y,1,1);
    if (dropArt) c.clearRect(ART_X,ART_Y,ART_W,ART_H);
    if (stamp) c.drawImage(stamp,strip.left,0);
    if (wantArt) c.drawImage(artStamp,ART_X,ART_Y);
    return out;
  }

  // Na textura 2D a marca aparece por cima da área escura, como será no PNG
  function previewMark() {
    const mode = markMode.value;
    const strip = markPosition(), art = artPosition();
    const wantArt = mode === 'art', stamp = markStamps[mode];
    if (strip.existing && !stamp) {
      for (const [x,y] of markPixels) {
        const a = (strip.left+x)*TS, b = y*TS;
        for (const source of [checkerCv,maskCv]) tctx.drawImage(source,a,b,TS,TS,a,b,TS,TS);
      }
    }
    if (art.existing && !wantArt) {
      const a = ART_X*TS, b = ART_Y*TS, w = ART_W*TS, h = ART_H*TS;
      for (const source of [checkerCv,maskCv]) tctx.drawImage(source,a,b,w,h,a,b,w,h);
    }
    if (stamp && strip.left !== null) tctx.drawImage(stamp,strip.left*TS,0,markWidth*TS,markHeight*TS);
    if (wantArt && art.left !== null) tctx.drawImage(artStamp,ART_X*TS,ART_Y*TS,ART_W*TS,ART_H*TS);
  }

  function draw2D() {
    dirty2D = false;
    if (texPanel.hidden) return;
    if (maskDirty) buildMask();
    tctx.imageSmoothingEnabled = false;
    tctx.clearRect(0, 0, TEX_RES, TEX_RES);
    tctx.drawImage(checkerCv, 0, 0);
    tctx.drawImage(skinCanvas, 0, 0, TEX_RES, TEX_RES);
    tctx.drawImage(maskCv, 0, 0);
    previewMark();
    if (texGrid.checked) tctx.drawImage(gridCv, 0, 0);
    for (const rect of [hoverRect, reflectedRect]) {
      if (!rect) continue;
      const { x0, y0, x1, y1 } = rect;
      const x = x0 * TS, y = y0 * TS, w = (x1 - x0 + 1) * TS, h = (y1 - y0 + 1) * TS;
      tctx.lineWidth = 3;
      tctx.strokeStyle = '#000';
      tctx.strokeRect(x, y, w, h);
      tctx.lineWidth = 1.5;
      tctx.strokeStyle = '#fff';
      tctx.strokeRect(x, y, w, h);
    }
  }

  function setTexVisible(on) {
    workspace.classList.toggle('has-tex', on);
    texPanel.hidden = !on;
    texToggle.setAttribute('aria-pressed', String(on));
    ui.tex = on;
    saveUI();
    invalidate2D();
  }
  function toggleTex() { setTexVisible(texPanel.hidden); }
  texToggle.addEventListener('click', toggleTex);
  texGrid.checked = ui.grid !== false;
  texGrid.addEventListener('change', () => { ui.grid = texGrid.checked; saveUI(); invalidate2D(); });

  function texPixel(e) {
    const r = texCanvas.getBoundingClientRect();
    return {
      x: clamp(Math.floor(((e.clientX - r.left) / r.width) * TEX), 0, TEX - 1),
      y: clamp(Math.floor(((e.clientY - r.top) / r.height) * TEX), 0, TEX - 1)
    };
  }

  function hit2D(px, py) {
    const f = getFaceMap()[py * TEX + px];
    return f ? { px, py, mesh: f.mesh, face: f.face, layer: f.mesh.userData.layer } : null;
  }

  let tex2dMode = null;
  let tlx = 0, tly = 0;

  texCanvas.addEventListener('contextmenu', e => e.preventDefault());
  texCanvas.addEventListener('mousedown', e => { if (e.button === 1) e.preventDefault(); });

  texCanvas.addEventListener('pointerdown', e => {
    const { x, y } = texPixel(e);
    if (e.button === 1) { pickPixel(x, y, true); return; }
    if (e.button !== 0) return;
    if (tool === 'pick') { pickPixel(x, y, false); return; }
    if (tool === 'orbit') { flash('Girar vale só para o boneco. Escolha o pincel para pintar aqui.'); return; }

    if (!activeSkin().visible) { flash('Essa skin está oculta. Marque o visto dela para pintar.'); return; }
    const hit = hit2D(x, y);
    if (!hit) { flash('Essa área da textura não é usada pelo boneco.'); return; }
    if (!hit.mesh.visible) { flash('Essa parte ou camada está oculta. Ligue-a para pintar.'); return; }

    if (!canPaint(hit.mesh)) { flash('Selecione a camada correspondente ou use Auto.'); return; }
    if (tool === 'replace') return replaceAt(hit);
    if (tool === 'fill') { floodFill(hit); showCursor(hit); return; }

    texCanvas.setPointerCapture(e.pointerId);
    strokePushed = false;
    tex2dMode = 'paint';
    tlx = x; tly = y;
    applyPixel(hit);
    refreshTexture();
    showCursor(hit);
  });

  texCanvas.addEventListener('pointermove', e => {
    const { x, y } = texPixel(e);

    if (tex2dMode === 'paint') {
      // percorre o trajeto pixel a pixel para não deixar falhas
      const dx = x - tlx, dy = y - tly;
      const steps = Math.max(Math.abs(dx), Math.abs(dy), 1);
      let last = null;
      for (let i = 1; i <= steps; i++) {
        const hit = hit2D(Math.round(tlx + (dx * i) / steps), Math.round(tly + (dy * i) / steps));
        if (hit && canPaint(hit.mesh)) { applyPixel(hit); last = hit; }
      }
      tlx = x; tly = y;
      refreshTexture();
      if (last) showCursor(last);
      return;
    }

    const hit = hit2D(x, y);
    if (hit && canPaint(hit.mesh)) { showCursor(hit); return; }
    hideCursor();
    hoverRect = { x0: x, y0: y, x1: x, y1: y };
    invalidate2D();
    coordsEl.textContent = `Textura · x ${x}, y ${y}` + (hit ? ' (protegido)' : ' (fora do boneco)');
  });

  function endTexPointer(e) {
    tex2dMode = null;
    if (texCanvas.hasPointerCapture(e.pointerId)) texCanvas.releasePointerCapture(e.pointerId);
  }
  texCanvas.addEventListener('pointerup', endTexPointer);
  texCanvas.addEventListener('pointercancel', endTexPointer);
  texCanvas.addEventListener('pointerleave', () => {
    if (tex2dMode) return;
    hideCursor();
    coordsEl.textContent = 'Passe o mouse sobre o boneco';
  });

  setTexVisible(ui.tex === undefined ? window.innerWidth >= 1300 : !!ui.tex);

  /* ============================================================
     Poses e animações
     ============================================================ */
  const POSES = {
    idle: { label: 'Parado' },
    walk: { label: 'Andando', anim: true, speed: 5.2, amp: 0.62 },
    run: { label: 'Correndo', anim: true, speed: 9.5, amp: 1 },
    wave: { label: 'Acenando', anim: true },
    crouch: { label: 'Agachar', anim: true },
    swim: { label: 'Nadar', anim: true },
    fly: { label: 'Voar', anim: true },
    tpose: { label: 'Braços abertos' },
    sit: { label: 'Sentado' },
    custom: { label: 'Personalizar pose' }
  };
  const poseGrid = document.getElementById('poseGrid');
  const posePauseBtn = document.getElementById('posePause');
  const poseButtons = {};
  const manual = document.getElementById('poseEditor');
  const jointChoice = document.getElementById('jointChoice');
  const jointRanges = [...manual.querySelectorAll('input[type=range]')];
  const rad = Math.PI / 180;
  const blankPose = () => PARTS.map(() => [0,0,0]);
  let custom = blankPose();
  if (Array.isArray(ui.joints) && ui.joints.length === 6 && ui.joints.every(row =>
    Array.isArray(row) && row.length === 3 && row.every(v => Number.isFinite(v) && Math.abs(v)<=180))) {
    custom = ui.joints;
  }
  let pose = 'idle', posePaused = false, poseTime = 0, lastTick = performance.now();
  const aerial = name => name === 'swim' || name === 'fly';

  // O quadril é a origem do tronco. Ombros e pescoço acompanham a rotação dele.
  function applyPose(name,t) {
    const angles = name === 'custom' ? custom : blankPose();
    const [head,body,right,left,legR,legL] = angles;
    let dy = 0, pitch = 0, roll = 0, dz = 0;
    const p = POSES[name];
    if (name === 'walk' || name === 'run') {
      const step = Math.sin(t*p.speed)*p.amp;
      legR[0] = step/rad;
      legL[0] = -legR[0];
      right[0] = -legR[0]*0.9;
      left[0] = -right[0];
      body[0] = name === 'run' ? 13 : 3;
      head[0] = -body[0]*0.72;
      body[1] = step*7;
      dy = 12*(Math.cos(step)-1)*0.38;
    } else if (name === 'wave') {
      right[2] = -139-20*Math.sin(t*7);
      left[2] = 5;
      head[2] = 6;
    } else if (name === 'tpose') {
      right[2] = -90; left[2] = 90;
      legR[2] = -7; legL[2] = 7;
    } else if (name === 'sit') {
      legR[0] = legL[0] = -90;
      right[0] = left[0] = -51;
      dy = -10;
    } else if (name === 'crouch') {
      const phase = (1-Math.cos(t*3.3))/2;
      const bend = phase*phase*(3-2*phase);
      body[0] = 39*bend;
      head[0] = -30*bend;
      right[0] = left[0] = -49*bend;
      right[2] = -9*bend; left[2] = 9*bend;
      legR[0] = legL[0] = -28*bend;
      dz = -12*Math.sin(28*rad*bend);
      dy = 12*(Math.cos(28*rad*bend)-1)+2*Math.sin(28*rad*bend);
    } else if (name === 'swim') {
      const phase = t*3.5;
      pitch = 86 + 3*Math.sin(phase*2);
      roll = 14*Math.sin(phase);
      head[0] = -34;
      head[1] = -12*Math.sin(phase);
      right[0] = phase/rad - 180;
      left[0] = phase/rad;
      right[2] = -12; left[2] = 12;
      legR[0] = 16*Math.sin(phase*2);
      legL[0] = -legR[0];
      dy = 0.42*Math.sin(phase*2);
    } else if (name === 'fly') {
      pitch = 74 + 3*Math.sin(t*2);
      roll = 8*Math.sin(t*1.45);
      head[0] = -56;
      left[0] = -165;
      left[2] = 13;
      right[0] = 15+5*Math.sin(t*2);
      right[2] = -18;
      legR[0] = 5+6*Math.sin(t*2);
      legL[0] = -10+5*Math.cos(t*2);
      dy = 1.1*Math.sin(t*2);
    }
    angles.forEach(([x,y,z],i) => pivots[i].rotation.set(x*rad,y*rad,z*rad,'YXZ'));
    model.rotation.set(pitch*rad,0,roll*rad);
    model.position.set(0,16+dy,dz).sub(new THREE.Vector3(0,16,0).applyQuaternion(model.quaternion));
    if (groundMesh) groundMesh.visible = !aerial(name);
    model.updateMatrixWorld(true);
    followFocus();
    invalidate();
  }

  Object.entries(POSES).forEach(([key, p]) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn seg';
    b.dataset.pose = key;
    b.textContent = p.label;
    b.setAttribute('aria-pressed', String(key === pose));
    b.addEventListener('click', () => setPose(key));
    poseGrid.appendChild(b);
    poseButtons[key] = b;
  });

  function updatePauseButton() {
    posePauseBtn.disabled = !POSES[pose].anim;
    posePauseBtn.textContent = posePaused ? 'Continuar animação' : 'Pausar animação';
  }
  function setPose(name) {
    const changeView = aerial(name) !== aerial(pose);
    pose = name;
    posePaused = false;
    poseTime = 0;
    manual.hidden = pose !== 'custom';
    Object.entries(poseButtons).forEach(([k,b]) => b.setAttribute('aria-pressed',String(k === name)));
    updatePauseButton();
    hideCursor();
    if (changeView) centerPoseCamera();
    applyPose(name,0);
  }

  PARTS.forEach((part,i) => jointChoice.add(new Option(i===1 ? 'Tronco' : part.label,String(i))));
  function syncJoint() {
    jointRanges.forEach((input,i) => {
      input.value = custom[jointChoice.value][i];
      input.nextElementSibling.textContent = input.value+'°';
    });
  }
  function changeJoint() {
    syncJoint();
    ui.joints = custom;
    saveUI();
    hideCursor();
    applyPose('custom',0);
  }
  jointChoice.onchange = syncJoint;
  jointRanges.forEach((input,i) => input.oninput = () => {
    custom[jointChoice.value][i] = Number(input.value);
    changeJoint();
  });
  document.getElementById('resetJoint').onclick = () => { custom[jointChoice.value] = [0,0,0]; changeJoint(); };
  document.getElementById('resetPose').onclick = () => { custom = blankPose(); changeJoint(); };
  syncJoint();

  function togglePause() {
    if (!POSES[pose].anim) { flash('Essa pose não tem animação.'); return; }
    posePaused = !posePaused;
    updatePauseButton();
    flash(posePaused ? 'Animação pausada.' : 'Animação retomada.');
  }
  posePauseBtn.addEventListener('click', togglePause);

  function tickPose(now) {
    const dt = clamp((now-lastTick)/1000,0,0.05);
    lastTick = now;
    if (!POSES[pose].anim || posePaused || mode === 'paint' || tex2dMode === 'paint' || document.querySelector('dialog[open]')) return;
    poseTime += dt;
    applyPose(pose,poseTime);
  }
  updatePauseButton();
  applyPose('idle',0);
  /* ============================================================
     Salvar imagem do boneco (render 3D em PNG)
     ============================================================ */
  // Prévia isolada: não usa a câmera, a pose ou o histórico do editor.
  const byId = id => document.getElementById(id);
  const imageStudio = byId('imageStudio');
  const picture = byId('imagePreview');
  const draft = document.createElement('canvas');
  draft.width = draft.height = TEX;
  const draftCtx = draft.getContext('2d');
  const pictureMap = new THREE.CanvasTexture(draft);
  pictureMap.magFilter = pictureMap.minFilter = THREE.NearestFilter;
  pictureMap.generateMipmaps = false;
  const studioScene = new THREE.Scene();
  const studioCam = new THREE.OrthographicCamera(-1,1,1,-1,0.1,200);
  const studioMaterial = new THREE.MeshBasicMaterial({map:pictureMap,transparent:true,alphaTest:0.01,vertexColors:true});
  let studioRenderer, avatarMode, originalData, targetSkin, showOriginal = false, crop = 'face';
  const adjustInputs = ['adjustH','adjustS','adjustB'].map(byId);
  const degrees = new Set(['adjustH','avatarYaw']);
  const backgrounds = {
    mint:['#74f5ce','#187987','#122348'],
    sun:['#ffda84','#f17664','#8c2361'],
    violet:['#e6abff','#8052dd','#261650']
  };
  function drawStudio(size = 512) {
    const face = avatarMode && crop === 'face';
    const yaw = avatarMode ? Number(byId('avatarYaw').value)*rad : Number(byId('adjustView').value);
    const zoom = avatarMode ? Number(byId('avatarZoom').value)/100 : 1;
    const half = (face ? 8 : avatarMode ? 9.8 : 18.8)/zoom;
    const center = face ? 28 : avatarMode ? 24.6 : 16;
    Object.assign(studioCam,{left:-half,right:half,top:half,bottom:-half});
    studioCam.updateProjectionMatrix();
    studioCam.position.set(65*Math.sin(yaw),center+Math.abs(Math.sin(yaw))*18,65*Math.cos(yaw));
    studioCam.lookAt(0,center,0);
    for (const mesh of studioScene.children) mesh.visible = !face || mesh.userData.part===0;
    studioRenderer.setSize(size,size,false);
    studioRenderer.render(studioScene,studioCam);
    const canvas = size===512 ? picture : document.createElement('canvas');
    canvas.width = canvas.height = size;
    const c = canvas.getContext('2d');
    const bg = byId('avatarBg').value;
    if (avatarMode && bg !== 'transparent') {
      if (bg === 'solid') c.fillStyle = byId('avatarSolid').value;
      else {
        const gradient = c.createLinearGradient(0,0,size*0.6,size);
        backgrounds[bg].forEach((color,i) => gradient.addColorStop(i/2,color));
        c.fillStyle = gradient;
      }
      c.fillRect(0,0,size,size);
      c.shadowColor = '#0005';
      c.shadowBlur = size*0.042;
      c.shadowOffsetY = size*0.035;
    }
    c.drawImage(studioRenderer.domElement,0,0);
    picture.parentElement.classList.toggle('show-guide',avatarMode && byId('avatarGuide').checked);
    byId('avatarSolid').hidden = bg !== 'solid';
    imageStudio.querySelectorAll('input[type=range]').forEach(el => {
      el.nextElementSibling.textContent = el.value+(degrees.has(el.id) ? '°' : '%');
    });
    return canvas;
  }

  function adjustPreview() {
    const [hue,sat,light] = adjustInputs.map(input=>Number(input.value));
    const image = draftCtx.createImageData(TEX,TEX);
    image.data.set(originalData.data);
    const d = image.data;
    const map = getFaceMap();
    const temp = new THREE.Color(), hsl = {};
    const changed = hue || sat || light;
    if (changed && !showOriginal) {
      for (let i=0;i<d.length;i+=4) {
        if (!d[i+3] || !map[i/4]) continue;
        temp.setRGB(d[i]/255,d[i+1]/255,d[i+2]/255).getHSL(hsl);
        const l = light<0 ? hsl.l*(1+light/100) : hsl.l+(1-hsl.l)*light/100;
        temp.setHSL(hsl.h+hue/360,clamp(hsl.s*(1+sat/100),0,1),l);
        d[i]=Math.round(temp.r*255);
        d[i+1]=Math.round(temp.g*255);
        d[i+2]=Math.round(temp.b*255);
      }
    }
    draftCtx.putImageData(image,0,0);
    pictureMap.needsUpdate = true;
    imageStudio.querySelectorAll('[data-compare]').forEach(b =>
      b.setAttribute('aria-pressed',String(showOriginal === (b.dataset.compare==='before'))));
    byId('applyAdjust').disabled = !changed || showOriginal;
    drawStudio();
  }

  function openImageStudio(avatar) {
    if (!studioRenderer) {
      try { studioRenderer = new THREE.WebGLRenderer({alpha:true, antialias:true}); }
      catch { flash('Não foi possível iniciar a prévia 3D.'); return; }
    }
    avatarMode = avatar;
    byId('imageTitle').textContent = avatar ? 'Criar avatar' : 'Ajustar cores';
    byId('avatarTools').hidden = !avatar;
    byId('adjustTools').hidden = avatar;
    studioScene.clear();
    PARTS.forEach((part,i) => {
      for (const layer of ['base','outer']) {
        const mesh = new THREE.Mesh(meshesByPart[i][layer].geometry,studioMaterial);
        mesh.userData.part = i;
        mesh.position.set(...part.pos);
        mesh.renderOrder = layer === 'base' ? 0 : 1;
        studioScene.add(mesh);
      }
    });
    hideCursor();
    if (avatar) {
      draftCtx.clearRect(0,0,TEX,TEX);
      draftCtx.drawImage(skinCanvas,0,0);
      pictureMap.needsUpdate = true;
      drawStudio();
    } else {
      targetSkin = activeSkin();
      originalData = ctx.getImageData(0,0,TEX,TEX);
      byId('adjustName').textContent = 'Skin ativa · '+targetSkin.name+' — inclui base e camada externa.';
      adjustInputs.forEach(input => input.value = 0);
      showOriginal = false;
      adjustPreview();
    }
    imageStudio.showModal();
  }
  byId('avatarBtn').onclick = () => openImageStudio(true);
  byId('adjustBtn').onclick = () => openImageStudio(false);
  byId('imageClose').onclick = () => imageStudio.close();
  imageStudio.addEventListener('keydown',e=>e.stopPropagation());
  byId('avatarTools').oninput = () => drawStudio();
  imageStudio.querySelectorAll('[data-crop]').forEach(b => b.onclick = () => {
    crop = b.dataset.crop;
    imageStudio.querySelectorAll('[data-crop]').forEach(el=>el.setAttribute('aria-pressed',String(el===b)));
    drawStudio();
  });
  byId('saveAvatar').onclick = () => {
    const out = drawStudio(1024);
    downloadDataUrl(out.toDataURL('image/png'),slug(activeSkin().name)+'-avatar.png');
  };
  byId('adjustView').onchange = () => drawStudio();
  imageStudio.querySelectorAll('[data-compare]').forEach(b => b.onclick = () => {
    showOriginal = b.dataset.compare==='before';
    adjustPreview();
  });
  adjustInputs.forEach(input=>input.oninput = () => { showOriginal = false; adjustPreview(); });
  byId('clearAdjust').onclick = () => {
    adjustInputs.forEach(input => input.value=0);
    showOriginal = false;
    adjustPreview();
  };
  byId('applyAdjust').onclick = () => {
    imageStudio.close();
    if (activeSkin()!==targetSkin || showOriginal) return;
    pushUndo();
    ctx.putImageData(draftCtx.getImageData(0,0,TEX,TEX),0,0);
    refreshTexture();
    flash('Cores aplicadas. Ctrl+Z para desfazer.');
  };

  const capCam = new THREE.PerspectiveCamera(35, 1, 0.1, 500);

  function saveBodyImage() {
    const SIZE = 1024;
    const transparent = document.getElementById('shotTransparent').checked;

    // enquadra o boneco inteiro, no mesmo ângulo em que você está vendo
    scene.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(model);
    const center = box.getCenter(new THREE.Vector3());
    const corners = [];
    for (const x of [box.min.x, box.max.x]) {
      for (const y of [box.min.y, box.max.y]) {
        for (const z of [box.min.z, box.max.z]) corners.push(new THREE.Vector3(x, y, z));
      }
    }
    const dir = new THREE.Vector3(
      Math.sin(orbit.phi) * Math.sin(orbit.theta),
      Math.cos(orbit.phi),
      Math.sin(orbit.phi) * Math.cos(orbit.theta)
    );
    capCam.aspect = 1;
    capCam.updateProjectionMatrix();
    let dist = 90;
    for (let i = 0; i < 4; i++) {
      capCam.position.copy(center).addScaledVector(dir, dist);
      capCam.lookAt(center);
      capCam.updateMatrixWorld(true);
      let m = 0;
      corners.forEach(c => {
        const p = c.clone().project(capCam);
        m = Math.max(m, Math.abs(p.x), Math.abs(p.y));
      });
      dist = clamp(dist * (m / 0.88), 30, 400);
    }
    capCam.position.copy(center).addScaledVector(dir, dist);
    capCam.lookAt(center);
    capCam.updateMatrixWorld(true);

    // renderiza em tamanho fixo e devolve o visualizador ao normal
    const prevSize = new THREE.Vector2();
    renderer.getSize(prevSize);
    const prevRatio = renderer.getPixelRatio();
    const cursorWas = cursor.visible;
    const reflectionWas = reflectedCursor.visible;
    reflectedCursor.visible = false;
    const groundWas = groundMesh ? groundMesh.visible : false;
    cursor.visible = false;
    if (groundMesh) groundMesh.visible = false;
    renderer.setPixelRatio(1);
    renderer.setSize(SIZE, SIZE, false);
    renderer.setClearColor(0x1a1d26, transparent ? 0 : 1);
    renderer.render(scene, capCam);
    let url = null;
    try { url = dom.toDataURL('image/png'); } catch (err) { /* sem permissão */ }
    renderer.setClearColor(0x000000, 0);
    renderer.setPixelRatio(prevRatio);
    renderer.setSize(prevSize.x, prevSize.y, false);
    cursor.visible = cursorWas;
    reflectedCursor.visible = reflectionWas;
    if (groundMesh) groundMesh.visible = groundWas;
    invalidate();

    if (!url) { flash('Não foi possível gerar a imagem.'); return; }
    downloadDataUrl(url, slug(activeSkin().name) + '-boneco.png');
    flash('Imagem do boneco salva.');
  }
  document.getElementById('shotBtn').addEventListener('click', saveBodyImage);

  /* ============================================================
     Buscar skin pelo nick (MC-Heads)
     ============================================================ */
  const NICK_KEY = 'editor-skins-3d.nicks.v1';
  const NICK_RE = /^(?:[A-Za-z0-9_]{3,16}|[0-9a-fA-F]{32}|[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12})$/;
  const nickInput = document.getElementById('nickInput');
  const nickBtn = document.getElementById('nickBtn');
  const nickMsg = document.getElementById('nickMsg');
  const nickResult = document.getElementById('nickResult');
  const nickFigure = document.getElementById('nickFigure');
  const nickName = document.getElementById('nickName');
  const nickModel = document.getElementById('nickModel');
  const nickHistory = document.getElementById('nickHistory');

  let nickHist = [];
  try {
    const d = JSON.parse(localStorage.getItem(NICK_KEY));
    if (Array.isArray(d)) nickHist = d.filter(n => typeof n === 'string' && NICK_RE.test(n)).slice(0, 8);
  } catch (err) { /* sem histórico */ }

  let nickSkin = null;     // { name, canvas, slim, legacy }
  let nickToken = 0;       // ignora respostas de buscas antigas

  // A prévia usa uma cena própria, sem alterar a skin em edição.
  const nickViews = document.querySelectorAll('[data-view]');
  const nickSave = document.getElementById('nickSave');
  const nickClear = document.getElementById('nickClear');
  const nickScene = new THREE.Scene();
  const nickCam = new THREE.OrthographicCamera(-20.35,20.35,18.5,-18.5,0.1,160);
  let nickRenderer, nickTexture, nickAngle = -0.49, nickDrag = null;
  function turnNick(angle) {
    if (!nickRenderer || !nickSkin) return;
    nickAngle = angle;
    const tilt = Math.abs(Math.sin(angle)) * 0.28;
    nickCam.position.set(-60*Math.sin(angle),16+60*tilt,60*Math.cos(angle));
    nickCam.lookAt(0,16,0);
    nickRenderer.render(nickScene,nickCam);
    nickViews.forEach(btn => btn.setAttribute('aria-pressed', String(Math.cos(angle-Number(btn.dataset.view)) > 0.9999)));
  }

  function previewNick() {
    const {canvas,slim} = nickSkin;
    const face = document.getElementById('nickFace').getContext('2d');
    face.clearRect(0,0,8,8);
    for (const x of [8,40]) face.drawImage(canvas,x,8,8,8,0,0,8,8);
    if (!nickRenderer) {
      try {
        nickRenderer = new THREE.WebGLRenderer({canvas:nickFigure,alpha:true,antialias:true,preserveDrawingBuffer:true});
        nickRenderer.setSize(550,500,false);
      } catch {
        nickFigure.parentElement.classList.add('flat');
        drawFigure(nickFigure,canvas,slim);
        return;
      }
    }
    nickScene.children.slice().forEach(mesh => {
      nickScene.remove(mesh);
      mesh.geometry.dispose();
      mesh.material.dispose();
    });
    if (nickTexture) nickTexture.dispose();
    nickTexture = new THREE.CanvasTexture(canvas);
    nickTexture.magFilter = nickTexture.minFilter = THREE.NearestFilter;
    nickTexture.generateMipmaps = false;
    PARTS.forEach(original => {
      const part = {...original, pos:original.pos.slice()};
      if (part.arm) {
        part.w = slim ? 3 : 4;
        part.pos[0] = Math.sign(part.pos[0]) * (4 + part.w/2);
      }
      for (const key of ['base','outer']) {
        const [u,v] = part[key];
        const {geo} = buildBox(part,u,v,key==='outer' ? part.grow : 0);
        const material = new THREE.MeshBasicMaterial({map:nickTexture,vertexColors:true,transparent:true,alphaTest:0.01});
        const mesh = new THREE.Mesh(geo,material);
        mesh.position.set(...part.pos);
        mesh.renderOrder = key==='outer' ? 1 : 0;
        nickScene.add(mesh);
      }
    });
    turnNick(-0.49);
  }
  nickViews.forEach(btn => btn.onclick = () => turnNick(Number(btn.dataset.view)));
  document.querySelector('.turn-prev').onclick = () => turnNick(nickAngle-Math.PI/4);
  document.querySelector('.turn-next').onclick = () => turnNick(nickAngle+Math.PI/4);
  nickFigure.onpointerdown = e => {
    if (e.button !== 0 || !nickRenderer) return;
    nickFigure.setPointerCapture(e.pointerId);
    nickDrag = {x:e.clientX,angle:nickAngle};
  };
  nickFigure.onpointermove = e => {
    if (nickDrag && nickFigure.hasPointerCapture(e.pointerId)) turnNick(nickDrag.angle + (e.clientX-nickDrag.x)*0.024);
  };
  nickFigure.onlostpointercapture = () => { nickDrag = null; };
  nickFigure.title = 'Arraste para girar';
  function updateSavedNick() {
    if (!nickSkin) return;
    const id = 'nick:'+nickSkin.name.toLowerCase();
    const saved = library.some(entry => (entry.id === id || entry.id.startsWith(id+':')) && entry.data === nickSkin.data);
    nickSave.disabled = saved;
    nickSave.querySelector('span').textContent = saved ? 'Salva' : 'Salvar';
    nickSave.title = saved ? 'Já está nas suas skins' : 'Guardar nas minhas skins';
  }
  document.getElementById('nickCopy').onclick = async () => {
    if (!nickSkin) return;
    try {
      await navigator.clipboard.writeText(nickSkin.name);
      nickStatus('Copiado para a área de transferência.');
    } catch {
      nickInput.focus();
      nickInput.select();
      nickStatus('Use Ctrl+C para copiar o texto selecionado.');
    }
  };
  document.getElementById('nickForget').onclick = () => {
    nickHist = [];
    try { localStorage.removeItem(NICK_KEY); } catch {}
    renderNickHistory();
  };
  function resetNick() {
    nickToken++;
    nickSkin = null;
    nickResult.hidden = true;
    nickBtn.disabled = false;
    nickClear.hidden = !nickInput.value;
    nickInput.removeAttribute('aria-invalid');
    nickStatus('');
  }
  nickClear.onclick = () => { nickInput.value = ''; resetNick(); nickInput.focus(); };
  nickInput.addEventListener('input',resetNick);

  function nickStatus(text) {
    nickMsg.textContent = text;
    nickMsg.hidden = !text;
  }

  function renderNickHistory() {
    document.getElementById('nickRecent').hidden = !nickHist.length;
    nickHistory.textContent = '';
    nickHist.forEach(n => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'mini-btn';
      b.textContent = n;
      b.title = 'Buscar ' + n + ' de novo';
      b.addEventListener('click', () => { nickInput.value = n; searchNick(); });
      nickHistory.appendChild(b);
    });
  }

  function rememberNick(n) {
    nickHist = [n, ...nickHist.filter(v => v.toLowerCase() !== n.toLowerCase())].slice(0, 8);
    try { localStorage.setItem(NICK_KEY, JSON.stringify(nickHist)); } catch (err) { /* ignora */ }
    renderNickHistory();
  }

  function loadCorsImage(url) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      const timeout = setTimeout(() => { img.src = ''; reject(new Error('timeout')); },8000);
      img.onload = () => { clearTimeout(timeout); resolve(img); };
      img.onerror = () => { clearTimeout(timeout); reject(new Error('cors')); };
      img.src = url;
    });
  }

  // Baixa o PNG da skin do MC-Heads. Se o fetch for bloqueado, tenta como imagem com CORS.
  async function fetchNickImage(id) {
    const url = 'https://mc-heads.net/skin/' + encodeURIComponent(id);
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 12000);
    try {
      const r = await fetch(url, { signal: ctl.signal });
      if (!r.ok) throw new Error('http ' + r.status);
      return await loadImage(await r.blob());
    } catch (err) {
      return await loadCorsImage(url);
    } finally {
      clearTimeout(timer);
    }
  }

  async function searchNick() {
    const raw = nickInput.value.trim();
    resetNick();
    nickResult.hidden = true;
    if (!NICK_RE.test(raw)) {
      nickInput.setAttribute('aria-invalid','true');
      nickStatus('Nick inválido. Use de 3 a 16 letras, números ou _ (ou um UUID).');
      return;
    }
    const token = ++nickToken;
    nickBtn.disabled = true;
    nickStatus('Buscando "' + raw + '"…');

    try {
      const img = await fetchNickImage(raw);
      if (token !== nickToken) return;

      const legacy = img.width === TEX && img.height === TEX / 2;
      if (!legacy && !(img.width === TEX && img.height === TEX)) throw new Error('size');

      const c = document.createElement('canvas');
      c.width = c.height = TEX;
      const cx = c.getContext('2d');
      cx.imageSmoothingEnabled = false;
      if (legacy) convertLegacy(cx, img); else cx.drawImage(img, 0, 0);

      const slim = !legacy && detectSlim(cx);
      nickSkin = { name: raw, canvas: c, slim, legacy, data:c.toDataURL('image/png') };
      previewNick();
      updateSavedNick();
      nickName.textContent = raw;
      nickModel.textContent = (slim ? 'Slim' : 'Clássico') + (legacy ? ' · 64 × 32 convertida' : ' · 64 × 64 px');
      nickResult.hidden = false;
      nickStatus('');
      rememberNick(raw);
    } catch (err) {
      if (token !== nickToken) return;
      nickResult.hidden = true;
      if (err && err.message === 'size') {
        nickStatus('O serviço devolveu uma imagem que não é uma skin válida.');
      } else {
        nickMsg.textContent = 'Não foi possível buscar agora. O MC-Heads pode estar fora do ar ou bloqueando o acesso por este site. ';
        const a = document.createElement('a');
        a.href = 'https://mc-heads.net/download/' + encodeURIComponent(raw);
        a.target = '_blank';
        a.rel = 'noopener';
        a.textContent = 'Baixe a skin lá';
        nickMsg.append(a, ' e arraste o PNG para esta página.');
        nickMsg.hidden = false;
      }
    } finally {
      if (token === nickToken) nickBtn.disabled = false;
    }
  }

  nickBtn.addEventListener('click', searchNick);
  nickInput.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); searchNick(); } });

  document.getElementById('nickOpen').addEventListener('click', () => {
    if (!nickSkin) return;
    if (skins.length >= MAX_SKINS) { flash('Limite de ' + MAX_SKINS + ' skins atingido.'); return; }
    const sk = createSkin(nickSkin.name.slice(0, 24));
    sk.ctx.drawImage(nickSkin.canvas, 0, 0);
    insertSkin(sk);
    showTab('paint');
    document.querySelector('.tab-panes').scrollTop = 0;
    if (window.innerWidth <= 1150) stage.scrollIntoView({block:'start'});
    if (nickSkin.slim !== isSlim) {
      setModel(nickSkin.slim);
      flash('Skin de ' + nickSkin.name + ' aberta. Modelo trocado para ' + (nickSkin.slim ? 'Slim' : 'Clássico') + '.');
    } else {
      flash('Skin de ' + nickSkin.name + ' aberta como nova camada.');
    }
  });

  document.getElementById('nickSave').addEventListener('click', () => {
    if (!nickSkin) return;
    const id = 'nick:' + nickSkin.name.toLowerCase();
    if (nickSave.disabled) return;
    if (library.length >= MAX_LIB) { flash('Limite de ' + MAX_LIB + ' skins salvas atingido.'); return; }
    const unique = library.some(e => e.id === id) ? id + ':' + Date.now() : id;
    library.unshift({ id:unique, slim:nickSkin.slim, name:nickSkin.name.slice(0,24), fav:false, ts:Date.now(), data:nickSkin.data });
    if (persistLibrary()) { renderLibrary(); flash('Skin de ' + nickSkin.name + ' guardada nas suas skins salvas.'); }
    else library.shift();
  });

  document.getElementById('nickDl').addEventListener('click', () => {
    if (nickSkin) downloadDataUrl(nickSkin.data, slug(nickSkin.name) + '.png');
  });

  renderNickHistory();

  /* ============================================================
     Abas da barra lateral
     ============================================================ */
  const tabButtons = Array.from(document.querySelectorAll('.tab'));

  function showTab(name, focus) {
    tabButtons.forEach(b => {
      const on = b.dataset.tab === name;
      b.setAttribute('aria-selected', String(on));
      b.tabIndex = on ? 0 : -1;
      document.getElementById('pane-' + b.dataset.tab).hidden = !on;
      if (on && focus) b.focus();
    });
    document.querySelector('.tab-panes').scrollTop = 0;
    ui.tab = name;
    saveUI();
  }

  tabButtons.forEach((b, i) => {
    b.addEventListener('click', () => showTab(b.dataset.tab));
    b.addEventListener('keydown', e => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      e.preventDefault();
      const n = (i + (e.key === 'ArrowRight' ? 1 : -1) + tabButtons.length) % tabButtons.length;
      showTab(tabButtons[n].dataset.tab, true);
    });
  });

  // Guarda cada painel recolhido sem remover seus campos ou eventos.
  ui.folded = ui.folded || {};
  document.querySelectorAll('.pane > .panel').forEach((panel, i) => {
    const heading = panel.querySelector('h2');
    const label = heading.textContent.trim();
    const control = document.createElement('button');
    control.textContent = label;
    const content = document.createElement('div');
    content.id = 'panelContent' + i;
    while (heading.nextSibling) content.append(heading.nextSibling);
    panel.append(content);
    heading.replaceChildren(control);
    control.setAttribute('aria-controls', content.id);
    function renderFold() {
      content.hidden = !!ui.folded[label];
      control.setAttribute('aria-expanded', String(!content.hidden));
      panel.classList.toggle('folded', content.hidden);
    }
    control.addEventListener('click', () => {
      ui.folded[label] = !content.hidden;
      renderFold();
      saveUI();
    });
    renderFold();
  });

  showTab(tabButtons.some(b => b.dataset.tab === ui.tab) ? ui.tab : 'paint');

  // Volta para a ferramenta, a cor e o pincel da última vez
  if (/^#[0-9a-f]{6}$/i.test(ui.color)) setColor(ui.color);
  if (['paint', 'erase', 'fill', 'pick', 'replace'].includes(ui.tool)) setTool(ui.tool);
  if (ui.brush >= 1 && ui.brush <= 3) setBrushSize(ui.brush);
  if (['auto', 'base', 'outer'].includes(ui.target)) chooseTarget(ui.target);
  if (ui.mirror === true) { mirror = true; mirrorButton.setAttribute('aria-pressed', 'true'); }
  uiReady = true;

  /* ============================================================
     Inicialização
     ============================================================ */
  skins.push(createSkin(BASE_NAME));
  selectSkin(0);
  const firstSkin = skins[0];
  baseReady.then(ok => {
    if (!ok) return;
    drawBase(firstSkin.ctx);
    // se um trabalho salvo já substituiu as skins, não mexe
    if (skins.includes(firstSkin)) { recomposite(); drawThumb(firstSkin); }
  });
  renderSkinList();
  recomposite();
  applyShading();
  buildBodyMap();
  applyVisibility();
  updateCamera();
  updateCursorStyle();

  renderLibrary();
  loadGallery(false);

  loadSaved().then(saved => {
    if (saved) {
      skins.length = 0;
      skins.push(...saved.skins);
      selectSkin(clamp(saved.active, 0, skins.length - 1));
      renderSkinList();
      recomposite();
      if (saved.slim) setModel(true);
      flash('Seu trabalho anterior foi restaurado.');
    }
    restored = true;
  });

  new ResizeObserver(resize).observe(stage);
  resize();

  (function loop(now) {
    requestAnimationFrame(loop);
    tickPose(now);
    if (dirty2D) draw2D();
    if (!dirty) return;
    dirty = false;
    renderer.render(scene, camera);
  })(performance.now());
})();
