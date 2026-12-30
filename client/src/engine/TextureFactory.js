import * as THREE from 'three';

function makeCanvas(size = 512) {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  return c;
}

function finalizeTexture(canvas, repeatX = 1, repeatY = 1, isColor = true) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function seededRandom(seed) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

export class TextureFactory {
  constructor() {
    this.cache = new Map();
  }

  getCobblestone() {
    if (this.cache.has('cobble')) return this.cache.get('cobble');
    const size = 512;
    const col = makeCanvas(size);
    const bump = makeCanvas(size);
    const ctx = col.getContext('2d');
    const btx = bump.getContext('2d');
    const rnd = seededRandom(101);

    // Mortar base
    ctx.fillStyle = '#5c5a54';
    ctx.fillRect(0, 0, size, size);
    btx.fillStyle = '#222';
    btx.fillRect(0, 0, size, size);

    const rows = 10;
    const rowH = size / rows;
    for (let r = 0; r < rows; r++) {
      const cols = 7;
      const offset = (r % 2) * (size / cols) * 0.5;
      for (let c = -1; c <= cols; c++) {
        const w = size / cols - 6;
        const h = rowH - 6;
        const x = c * (size / cols) + offset + 3 + (rnd() - 0.5) * 3;
        const y = r * rowH + 3;
        const shade = Math.floor(132 + (rnd() - 0.5) * 44);
        const warm = Math.floor((rnd() - 0.4) * 18);
        ctx.fillStyle = `rgb(${shade + warm},${shade + 2},${shade - 6})`;
        ctx.beginPath();
        ctx.roundRect(x, y, w, h, 8);
        ctx.fill();

        const bs = Math.floor(170 + (rnd() - 0.5) * 55);
        btx.fillStyle = `rgb(${bs},${bs},${bs})`;
        btx.beginPath();
        btx.roundRect(x + 1, y + 1, w - 2, h - 2, 7);
        btx.fill();
      }
    }

    const res = {
      map: finalizeTexture(col, 14, 10, true),
      bumpMap: finalizeTexture(bump, 14, 10, false)
    };
    this.cache.set('cobble', res);
    return res;
  }

  getPierWood() {
    if (this.cache.has('pierWood')) return this.cache.get('pierWood');
    const size = 512;
    const col = makeCanvas(size);
    const bump = makeCanvas(size);
    const ctx = col.getContext('2d');
    const btx = bump.getContext('2d');
    const rnd = seededRandom(202);

    ctx.fillStyle = '#332922';
    ctx.fillRect(0, 0, size, size);
    btx.fillStyle = '#181818';
    btx.fillRect(0, 0, size, size);

    const planks = 8;
    const pH = size / planks;
    for (let i = 0; i < planks; i++) {
      const y = i * pH + 2;
      const h = pH - 4;
      const baseR = 112 + Math.floor((rnd() - 0.5) * 32);
      const baseG = 92 + Math.floor((rnd() - 0.5) * 26);
      const baseB = 72 + Math.floor((rnd() - 0.5) * 22);
      ctx.fillStyle = `rgb(${baseR},${baseG},${baseB})`;
      ctx.fillRect(0, y, size, h);

      btx.fillStyle = `rgb(${180 + Math.floor((rnd() - 0.5) * 40)},180,180)`;
      btx.fillRect(0, y, size, h);

      // Subtle wood grain lines
      for (let g = 0; g < 16; g++) {
        ctx.strokeStyle = `rgba(38,26,18,${0.08 + rnd() * 0.12})`;
        ctx.lineWidth = 1 + rnd() * 1.5;
        ctx.beginPath();
        const gy = y + rnd() * h;
        ctx.moveTo(0, gy);
        ctx.bezierCurveTo(size * 0.33, gy + (rnd() - 0.5) * 5, size * 0.66, gy + (rnd() - 0.5) * 5, size, gy);
        ctx.stroke();
      }

      // Plank nails
      ctx.fillStyle = '#2d2d2f';
      for (const nx of [28, size - 28]) {
        ctx.beginPath();
        ctx.arc(nx, y + 10, 3, 0, Math.PI * 2);
        ctx.arc(nx, y + h - 10, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    const res = {
      map: finalizeTexture(col, 1, 1, true),
      bumpMap: finalizeTexture(bump, 1, 1, false)
    };
    this.cache.set('pierWood', res);
    return res;
  }

  getStoneWall() {
    if (this.cache.has('stoneWall')) return this.cache.get('stoneWall');
    const size = 512;
    const col = makeCanvas(size);
    const bump = makeCanvas(size);
    const ctx = col.getContext('2d');
    const btx = bump.getContext('2d');
    const rnd = seededRandom(303);

    ctx.fillStyle = '#474c4f';
    ctx.fillRect(0, 0, size, size);
    btx.fillStyle = '#202020';
    btx.fillRect(0, 0, size, size);

    const rows = 8;
    const rowH = size / rows;
    for (let r = 0; r < rows; r++) {
      let x = -(r % 2) * 52;
      while (x < size) {
        const w = 78 + rnd() * 58;
        const v = 108 + Math.floor((rnd() - 0.5) * 34);
        ctx.fillStyle = `rgb(${v + 4},${v + 5},${v + 2})`;
        ctx.fillRect(x + 3, r * rowH + 3, w - 6, rowH - 6);
        const bv = 165 + Math.floor((rnd() - 0.5) * 50);
        btx.fillStyle = `rgb(${bv},${bv},${bv})`;
        btx.fillRect(x + 3, r * rowH + 3, w - 6, rowH - 6);
        x += w;
      }
    }

    const res = {
      map: finalizeTexture(col, 12, 2, true),
      bumpMap: finalizeTexture(bump, 12, 2, false)
    };
    this.cache.set('stoneWall', res);
    return res;
  }

  getSiding(baseHex) {
    const key = `siding_${baseHex}`;
    if (this.cache.has(key)) return this.cache.get(key);
    const size = 256;
    const col = makeCanvas(size);
    const bump = makeCanvas(size);
    const ctx = col.getContext('2d');
    const btx = bump.getContext('2d');
    const c = new THREE.Color(baseHex);
    const rnd = seededRandom(baseHex.length * 91 + baseHex.charCodeAt(1) * 13);

    const rows = 10;
    const h = size / rows;
    for (let i = 0; i < rows; i++) {
      const f = 0.92 + rnd() * 0.14;
      const r = Math.min(255, Math.floor(c.r * 255 * f));
      const g = Math.min(255, Math.floor(c.g * 255 * f));
      const b = Math.min(255, Math.floor(c.b * 255 * f));
      const grad = ctx.createLinearGradient(0, i * h, 0, (i + 1) * h);
      grad.addColorStop(0, `rgb(${Math.min(255, r + 10)},${Math.min(255, g + 10)},${Math.min(255, b + 10)})`);
      grad.addColorStop(0.86, `rgb(${r},${g},${b})`);
      grad.addColorStop(1, `rgb(${Math.floor(r * 0.65)},${Math.floor(g * 0.65)},${Math.floor(b * 0.65)})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, i * h, size, h);

      const bGrad = btx.createLinearGradient(0, i * h, 0, (i + 1) * h);
      bGrad.addColorStop(0, '#eee');
      bGrad.addColorStop(0.9, '#999');
      bGrad.addColorStop(1, '#333');
      btx.fillStyle = bGrad;
      btx.fillRect(0, i * h, size, h);
    }

    const res = {
      map: finalizeTexture(col, 2, 1.5, true),
      bumpMap: finalizeTexture(bump, 2, 1.5, false)
    };
    this.cache.set(key, res);
    return res;
  }

  getShingles(baseHex) {
    const key = `shingle_${baseHex}`;
    if (this.cache.has(key)) return this.cache.get(key);
    const size = 256;
    const col = makeCanvas(size);
    const ctx = col.getContext('2d');
    const c = new THREE.Color(baseHex);
    const rnd = seededRandom(404 + baseHex.charCodeAt(2) * 19);

    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, size, size);

    const rows = 10;
    const cols = 8;
    const rH = size / rows;
    const cW = size / cols;
    for (let r = 0; r < rows; r++) {
      const off = (r % 2) * (cW * 0.5);
      for (let i = -1; i <= cols; i++) {
        const f = 0.78 + rnd() * 0.36;
        ctx.fillStyle = `rgb(${Math.floor(c.r * 255 * f)},${Math.floor(c.g * 255 * f)},${Math.floor(c.b * 255 * f)})`;
        ctx.fillRect(i * cW + off + 1, r * rH + 1, cW - 2, rH - 2);
        ctx.fillStyle = 'rgba(0,0,0,0.22)';
        ctx.fillRect(i * cW + off, (r + 1) * rH - 3, cW, 3);
      }
    }

    const tex = finalizeTexture(col, 3, 2, true);
    this.cache.set(key, tex);
    return tex;
  }

  getSignTexture(title, subtitle, accentColor = '#2b5876') {
    const key = `sign_${title}`;
    if (this.cache.has(key)) return this.cache.get(key);
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 148;
    const ctx = c.getContext('2d');

    ctx.fillStyle = '#1b2730';
    ctx.fillRect(0, 0, c.width, c.height);

    // Outer painted trim frame
    ctx.strokeStyle = '#d7c39c';
    ctx.lineWidth = 6;
    ctx.strokeRect(10, 10, c.width - 20, c.height - 20);

    // Accent stripe
    ctx.fillStyle = accentColor;
    ctx.fillRect(16, 16, c.width - 32, 10);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#f2ead8';
    ctx.font = '700 34px "Barlow Condensed", "Segoe UI", sans-serif';
    ctx.fillText(title.toUpperCase(), c.width / 2, 66);

    ctx.fillStyle = '#c5b89e';
    ctx.font = '500 18px "Inter", "Segoe UI", sans-serif';
    ctx.fillText(subtitle.toUpperCase(), c.width / 2, 106);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    this.cache.set(key, tex);
    return tex;
  }

  getCompassRose() {
    if (this.cache.has('compass')) return this.cache.get('compass');
    const size = 512;
    const c = makeCanvas(size);
    const ctx = c.getContext('2d');
    const cx = size / 2;
    const cy = size / 2;

    ctx.fillStyle = '#8b877d';
    ctx.fillRect(0, 0, size, size);

    ctx.strokeStyle = '#4f4c45';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(cx, cy, 232, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#c9beab';
    ctx.beginPath();
    ctx.arc(cx, cy, 224, 0, Math.PI * 2);
    ctx.fill();

    // 8-point compass star
    for (let i = 0; i < 8; i++) {
      const ang = (i * Math.PI) / 4;
      const len = i % 2 === 0 ? 195 : 132;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(ang);
      ctx.fillStyle = i % 2 === 0 ? '#2b4759' : '#6f6556';
      ctx.beginPath();
      ctx.moveTo(0, -len);
      ctx.lineTo(24, 0);
      ctx.lineTo(0, 0);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = i % 2 === 0 ? '#b7a98f' : '#968c79';
      ctx.beginPath();
      ctx.moveTo(0, -len);
      ctx.lineTo(-24, 0);
      ctx.lineTo(0, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.cache.set('compass', tex);
    return tex;
  }

  getBark() {
    if (this.cache.has('bark')) return this.cache.get('bark');
    const c = makeCanvas(256);
    const ctx = c.getContext('2d');
    const rnd = seededRandom(888);
    ctx.fillStyle = '#4a3629';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 90; i++) {
      const x = rnd() * 256;
      const w = 2 + rnd() * 6;
      const dark = Math.floor(40 + rnd() * 40);
      ctx.fillStyle = `rgb(${dark + 22},${dark + 10},${dark})`;
      ctx.fillRect(x, 0, w, 256);
    }
    const tex = finalizeTexture(c, 1, 2, true);
    this.cache.set('bark', tex);
    return tex;
  }
}
