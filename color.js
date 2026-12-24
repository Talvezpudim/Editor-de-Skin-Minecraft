// Seletor HSV. Só confirma a alteração quando o usuário aplica a cor.
function setupColorStudio(trigger, readColor, applyColor) {
  const dialog = document.getElementById('colorStudio');
  const canvas = document.getElementById('spectrum');
  const ctx = canvas.getContext('2d');
  const modes = dialog.querySelectorAll('[data-shape]');
  const sliders = [...dialog.querySelectorAll('input[type=range]')];
  const fields = [...dialog.querySelectorAll('input[type=number]')];
  const hex = document.getElementById('studioHex');
  const old = document.getElementById('studioOld');
  const preview = document.getElementById('studioNew');
  const picker = document.getElementById('studioPick');
  const apply = document.getElementById('studioApply');
  const key = 'editor-skins-3d.selector';
  let shape = 'triangle', h = 0, s = 1, v = 1, drag = null, original;
  try {
    const pref = localStorage.getItem(key);
    if (['triangle', 'square', 'wheel'].includes(pref)) shape = pref;
  } catch {}
  const clamp = n => Math.min(1, Math.max(0,n));
  const tau = Math.PI * 2;
  const rgbHex = rgb => '#' + rgb.map(n => Math.round(n).toString(16).padStart(2,'0')).join('');
  function rgb(hue, sat, val) {
    return [5,3,1].map(n => {
      const k = (n + hue / 60) % 6;
      return 255 * val * (1 - sat * clamp(Math.min(k, 4-k)));
    });
  }
  function fromRgb(channels) {
    const [r,g,b] = channels.map(n => n/255);
    v = Math.max(r,g,b);
    const d = v - Math.min(r,g,b);
    s = v ? d/v : 0;
    if (!d) return;
    const sector = v === r ? (g-b)/d : v === g ? 2+(b-r)/d : 4+(r-g)/d;
    h = (60*sector + 360) % 360;
  }

  // Coordenadas lógicas com o centro em (0,0). Os vértices do triângulo
  // representam a cor pura, o branco e o preto.
  const radius = 98, half = radius * Math.sqrt(3)/2, square = 70;
  const ticks = ['#f00','#ff0','#0f0','#0ff','#00f','#f0f','#f00'];
  const layer = document.createElement('canvas');
  layer.width = layer.height = canvas.width;
  const g = layer.getContext('2d');
  let cached = '';
  function background() {
    const next = shape + ':' + (shape === 'wheel' ? v : h);
    if (cached === next) return;
    cached = next;
    g.setTransform(2,0,0,2,280,280);
    g.clearRect(-140,-140,280,280);
    const gradient = g.createConicGradient(-Math.PI/2,0,0);
    ticks.forEach((c,i) => gradient.addColorStop(i/6,c));
    g.beginPath();
    g.arc(0,0,133,0,tau);
    if (shape !== 'wheel') g.arc(0,0,110,0,tau,true);
    g.fillStyle = gradient;
    g.fill('evenodd');
    if (shape === 'wheel') {
      const white = g.createRadialGradient(0,0,0,0,0,133);
      white.addColorStop(0,'white');
      white.addColorStop(1,'rgba(255,255,255,0)');
      g.fillStyle = white;
      g.fill();
      g.fillStyle = 'rgba(0,0,0,' + (1-v) + ')';
      g.fill();
      return;
    }
    const pure = rgb(h,1,1);
    if (shape === 'square') {
      const sat = g.createLinearGradient(-square,0,square,0);
      sat.addColorStop(0,'white');
      sat.addColorStop(1,rgbHex(pure));
      const dark = g.createLinearGradient(0,-square,0,square);
      dark.addColorStop(0,'rgba(0,0,0,0)');
      dark.addColorStop(1,'black');
      for (const fill of [sat,dark]) {
        g.fillStyle = fill;
        g.fillRect(-square,-square,square*2,square*2);
      }
      return;
    }
    const image = g.getImageData(80,84,400,300);
    const data = image.data;
    for (let y=0; y<294; y++) {
      const down = (y+0.5)/294;
      for (let x=0; x<400; x++) {
        const distance = (x+0.5-200)/(2*half);
        if (Math.abs(distance)>down) continue;
        const white = (down-distance)*127.5;
        const i = (y*400+x)*4;
        data[i] = pure[0]*(1-down)+white;
        data[i+1] = pure[1]*(1-down)+white;
        data[i+2] = pure[2]*(1-down)+white;
        data[i+3] = 255;
      }
    }
    g.putImageData(image,80,84);
  }
  function marker(x,y,fill) {
    ctx.beginPath();
    ctx.arc(x,y,6.5,0,tau);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = '#10121a';
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  function draw(value) {
    background();
    ctx.setTransform(1,0,0,1,0,0);
    ctx.clearRect(0,0,560,560);
    ctx.drawImage(layer,0,0);
    ctx.setTransform(2,0,0,2,280,280);
    const angle = h*tau/360;
    const wheel = shape === 'wheel';
    const r = wheel ? 133*s : 121.5;
    marker(r*Math.sin(angle),-r*Math.cos(angle),wheel ? value : rgbHex(rgb(h,1,1)));
    if (shape === 'square') marker(square*(2*s-1),square*(1-2*v),value);
    if (shape === 'triangle') marker(half*(1-2*v+v*s),radius*(0.5-1.5*v*s),value);
  }
  function update(source) {
    const channels = rgb(h,s,v).map(Math.round);
    const value = rgbHex(channels);
    preview.style.background = value;
    if (source !== hex) hex.value = value;
    fields.forEach((f,i) => { if (f !== source) f.value = channels[i]; });
    for (const f of [hex,...fields]) f.removeAttribute('aria-invalid');
    apply.disabled = false;
    const values = [Math.round(h)%360,Math.round(s*100),Math.round(v*100)];
    sliders.forEach((el,i) => {
      el.value = values[i];
      el.nextElementSibling.textContent = values[i]+(i ? '%' : '°');
    });
    sliders[1].style.background = 'linear-gradient(90deg,'+rgbHex(rgb(h,0,v))+','+rgbHex(rgb(h,1,v))+')';
    sliders[2].style.background = 'linear-gradient(90deg,#000,'+rgbHex(rgb(h,s,1))+')';
    modes.forEach(b => b.setAttribute('aria-pressed',String(shape===b.dataset.shape)));
    draw(value);
  }
  function load(value) {
    fromRgb(value.replace('#','').match(/../g).map(n => parseInt(n,16)));
    update();
  }
  function point(e) {
    const box = canvas.getBoundingClientRect();
    return [(e.clientX-box.left)*280/box.width-140,(e.clientY-box.top)*280/box.height-140];
  }
  function move(e) {
    if (!drag || drag.id !== e.pointerId) return;
    const [x,y] = point(e);
    const distance = Math.hypot(x,y);
    if (drag.zone === 'hue' || shape === 'wheel') {
      if (distance > 0.01) h = (Math.atan2(x,-y)*360/tau+360)%360;
      if (shape === 'wheel') s = clamp(distance/133);
    } else if (shape === 'square') {
      s = clamp((x/square+1)/2);
      v = clamp((1-y/square)/2);
    } else {
      const down = clamp((y/radius+1)/1.5);
      const black = clamp((x/half+down)/2);
      v = 1-Math.min(down,black);
      s = v > 0 ? clamp((1-down)/v) : 0;
    }
    update();
  }
  canvas.addEventListener('pointerdown',e => {
    if (drag || e.button !== 0) return;
    const [x,y] = point(e);
    const distance = Math.hypot(x,y);
    if (distance > 140) return;
    drag = {id:e.pointerId, zone:distance >= 105 ? 'hue' : 'sv'};
    canvas.setPointerCapture(e.pointerId);
    move(e);
  });
  canvas.addEventListener('pointermove',move);
  canvas.addEventListener('lostpointercapture',() => { drag = null; });
  modes.forEach(b => b.onclick = () => {
    shape = b.dataset.shape;
    try { localStorage.setItem(key,shape); } catch {}
    update();
  });
  sliders.forEach((el,i) => el.oninput = () => {
    if (i === 0) h = Number(el.value);
    if (i === 1) s = el.value/100;
    if (i === 2) v = el.value/100;
    update();
  });
  for (const f of [hex,...fields]) {
    f.oninput = () => {
      const valid = f===hex ? /^#?[0-9a-f]{6}$/i.test(hex.value) :
        fields.every(el => el.value !== '' && el.validity.valid);
      if (!valid) {
        f.setAttribute('aria-invalid','true');
        apply.disabled = true;
        return;
      }
      fromRgb(f===hex ? hex.value.replace('#','').match(/../g).map(n => parseInt(n,16)) :
        fields.map(el => Number(el.value)));
      update(f);
    };
  }
  trigger.onclick = () => {
    original = readColor();
    old.style.background = original;
    load(original);
    dialog.showModal();
  };
  old.onclick = () => load(original);
  document.getElementById('studioClose').onclick = () => dialog.close();
  picker.hidden = !window.EyeDropper;
  picker.onclick = async () => {
    try {
      const result = await new EyeDropper().open();
      if (dialog.open) load(result.sRGBHex);
    } catch { /* Captura cancelada. */ }
  };
  apply.onclick = () => {
    applyColor(rgbHex(rgb(h,s,v)));
    dialog.close();
  };
  dialog.addEventListener('keydown',e => {
    e.stopPropagation();
    if (e.key === 'Enter' && e.target.tagName === 'INPUT') {
      e.preventDefault();
      apply.click();
    }
  });
}
