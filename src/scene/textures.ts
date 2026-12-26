import * as THREE from 'three';
import { mulberry32 } from './random';

export type FacadeStyle = 'stucco' | 'brick' | 'panel';

function createCanvas(width: number, height = width): CanvasRenderingContext2D {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas.getContext('2d')!;
}

function toTexture(
  ctx: CanvasRenderingContext2D,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(ctx.canvas);
  tex.anisotropy = Math.max(1, maxAnisotropy);
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Texture that tiles in both directions, `repeat` times per UV unit. */
function toTiledTexture(
  ctx: CanvasRenderingContext2D,
  maxAnisotropy: number,
  repeatX = 1,
  repeatY = repeatX
): THREE.CanvasTexture {
  const tex = toTexture(ctx, maxAnisotropy);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  return tex;
}

function drawWrapped(
  S: number,
  x: number,
  y: number,
  margin: number,
  drawAt: (px: number, py: number) => void
): void {
  const oxs = [0];
  const oys = [0];
  if (x < margin) oxs.push(S);
  if (x > S - margin) oxs.push(-S);
  if (y < margin) oys.push(S);
  if (y > S - margin) oys.push(-S);
  for (const ox of oxs) {
    for (const oy of oys) {
      drawAt(x + ox, y + oy);
    }
  }
}

export function createSoftCircleTexture(
  innerColor: string,
  outerColor: string,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const ctx = createCanvas(64);
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  g.addColorStop(0, innerColor);
  g.addColorStop(1, outerColor);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return toTexture(ctx, maxAnisotropy);
}

/** Near-white wall texture; the building tints it through vertex colors. */
export function createFacadeTexture(
  style: FacadeStyle,
  seed: number,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const rand = mulberry32(seed);
  const S = 256;
  const ctx = createCanvas(S);

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, S, S);

  if (style === 'brick') {
    const rows = 16;
    const cols = 8;
    const rh = S / rows;
    const cw = S / cols;
    for (let r = 0; r < rows; r++) {
      for (let col = -1; col <= cols; col++) {
        const tone = Math.round(214 + rand() * 30);
        ctx.fillStyle = `rgb(${tone},${tone - 6},${tone - 10})`;
        ctx.beginPath();
        ctx.roundRect(
          col * cw + (r % 2) * cw * 0.5 + 1.5,
          r * rh + 1.5,
          cw - 3,
          rh - 3,
          2
        );
        ctx.fill();
      }
    }
  } else if (style === 'panel') {
    const step = S / 4;
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 4; col++) {
        ctx.fillStyle = `rgba(42, 56, 94, ${rand() * 0.06})`;
        ctx.fillRect(col * step, row * step, step, step);
        ctx.strokeStyle = 'rgba(40, 48, 76, 0.2)';
        ctx.lineWidth = 2;
        ctx.strokeRect(col * step, row * step, step, step);
      }
    }
  } else {
    for (let i = 0; i < 40; i++) {
      const rx = 12 + rand() * 26;
      const ry = 5 + rand() * 9;
      ctx.fillStyle = 'rgba(150, 84, 50, 0.045)';
      drawWrapped(S, rand() * S, rand() * S, 40, (px, py) => {
        ctx.beginPath();
        ctx.ellipse(px, py, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();
      });
    }
  }

  return toTiledTexture(ctx, maxAnisotropy, 0.08);
}

export function createSidewalkTexture(
  maxAnisotropy: number
): THREE.CanvasTexture {
  const S = 512;
  const ctx = createCanvas(S);
  const rand = mulberry32(1414);

  ctx.fillStyle = '#f8e2bb';
  ctx.fillRect(0, 0, S, S);

  const grid = 8;
  const step = S / grid;
  const tones = ['#ffefd0', '#fdebca', '#fff2d8', '#fce8c4'];

  for (let r = 0; r < grid; r++) {
    for (let col = 0; col < grid; col++) {
      const x = col * step;
      const y = r * step;
      ctx.fillStyle = tones[Math.floor(rand() * tones.length)];
      ctx.beginPath();
      ctx.roundRect(x + 2, y + 2, step - 4, step - 4, 6);
      ctx.fill();

      // Subtle inner chamfer highlight
      ctx.strokeStyle = 'rgba(255, 252, 245, 0.3)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(x + 6, y + step - 6);
      ctx.lineTo(x + 6, y + 6);
      ctx.lineTo(x + step - 6, y + 6);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(176, 124, 72, 0.2)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(x + 2, y + 2, step - 4, step - 4, 6);
      ctx.stroke();

      // Fine mineral aggregate grain inside each paver
      for (let g = 0; g < 16; g++) {
        ctx.fillStyle =
          rand() > 0.5
            ? 'rgba(255, 252, 244, 0.28)'
            : 'rgba(132, 108, 86, 0.14)';
        ctx.fillRect(
          x + 6 + rand() * (step - 12),
          y + 6 + rand() * (step - 12),
          1.6,
          1.6
        );
      }
    }
  }

  return toTiledTexture(ctx, maxAnisotropy, 20, 33);
}

export function createPathPaverTexture(
  maxAnisotropy: number
): THREE.CanvasTexture {
  const S = 512;
  const ctx = createCanvas(S);
  const rand = mulberry32(1717);

  ctx.fillStyle = '#e79f74';
  ctx.fillRect(0, 0, S, S);

  const rows = 8;
  const cols = 8;
  const rh = S / rows;
  const cw = S / cols;
  const tones = ['#f9b78c', '#f6b184', '#fabc93', '#f4ac7e'];

  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * (cw * 0.5);
    for (let col = -1; col <= cols; col++) {
      const x = col * cw + offset;
      const y = r * rh;
      ctx.fillStyle = tones[Math.floor(rand() * tones.length)];
      ctx.beginPath();
      ctx.roundRect(x + 2, y + 2, cw - 4, rh - 4, 5);
      ctx.fill();

      ctx.strokeStyle = 'rgba(128, 102, 78, 0.22)';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      for (let g = 0; g < 10; g++) {
        ctx.fillStyle =
          rand() > 0.5
            ? 'rgba(255, 250, 240, 0.26)'
            : 'rgba(140, 114, 88, 0.12)';
        ctx.fillRect(
          x + 5 + rand() * (cw - 10),
          y + 5 + rand() * (rh - 10),
          1.5,
          1.5
        );
      }
    }
  }

  return toTiledTexture(ctx, maxAnisotropy, 1.6);
}

export function createParkingTexture(
  maxAnisotropy: number
): THREE.CanvasTexture {
  const S = 512;
  const ctx = createCanvas(S);
  const rand = mulberry32(2929);

  ctx.fillStyle = '#646880';
  ctx.fillRect(0, 0, S, S);

  // Subtle surface wear patches (wrapped seamlessly)
  for (let i = 0; i < 64; i++) {
    const px = rand() * S;
    const py = rand() * S;
    const rad = 18 + rand() * 34;
    ctx.fillStyle =
      rand() > 0.5 ? 'rgba(255, 248, 236, 0.035)' : 'rgba(26, 22, 42, 0.05)';
    drawWrapped(S, px, py, rad + 2, (wx, wy) => {
      ctx.beginPath();
      ctx.arc(wx, wy, rad, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  // Crisp mineral aggregate speckles
  for (let i = 0; i < 2200; i++) {
    ctx.fillStyle =
      rand() > 0.5 ? 'rgba(255, 248, 235, 0.095)' : 'rgba(26, 22, 42, 0.14)';
    const sz = 1.1 + rand() * 2.0;
    ctx.beginPath();
    ctx.arc(rand() * S, rand() * S, sz * 0.65, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.strokeStyle = 'rgba(255, 246, 227, 0.44)';
  ctx.lineWidth = 4.5;
  ctx.lineCap = 'round';
  for (let x = 64; x < S; x += 128) {
    ctx.beginPath();
    ctx.moveTo(x, 24);
    ctx.lineTo(x, 196);
    ctx.moveTo(x, 316);
    ctx.lineTo(x, 488);
    ctx.stroke();
  }
  // Subtle center spine line
  ctx.strokeStyle = 'rgba(255, 246, 227, 0.24)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, 196);
  ctx.lineTo(S, 196);
  ctx.moveTo(0, 316);
  ctx.lineTo(S, 316);
  ctx.stroke();

  return toTiledTexture(ctx, maxAnisotropy, 0.08);
}

export function createGrassTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const S = 512;
  const ctx = createCanvas(S);
  const rand = mulberry32(3131);

  ctx.fillStyle = '#7fd957';
  ctx.fillRect(0, 0, S, S);

  for (let i = 0; i < 65; i++) {
    const ex = rand() * S;
    const ey = rand() * S;
    const rx = 22 + rand() * 44;
    const ry = 14 + rand() * 30;
    const rot = rand() * Math.PI;
    ctx.fillStyle =
      rand() > 0.48 ? 'rgba(178, 240, 104, 0.34)' : 'rgba(52, 176, 84, 0.24)';
    drawWrapped(S, ex, ey, 50, (px, py) => {
      ctx.beginPath();
      ctx.ellipse(px, py, rx, ry, rot, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  // Fine lawn grain
  for (let i = 0; i < 1200; i++) {
    ctx.fillStyle =
      rand() > 0.5 ? 'rgba(195, 248, 170, 0.18)' : 'rgba(54, 144, 80, 0.14)';
    ctx.fillRect(rand() * S, rand() * S, 1.5, 2.5);
  }

  // Crisp grass blade tufts
  ctx.strokeStyle = '#3b9256';
  ctx.lineWidth = 2.2;
  ctx.lineCap = 'round';
  for (let i = 0; i < 140; i++) {
    const gx = 10 + rand() * (S - 20);
    const gy = 14 + rand() * (S - 20);
    ctx.beginPath();
    ctx.moveTo(gx, gy);
    ctx.lineTo(gx - 4.5, gy - 8.5);
    ctx.moveTo(gx, gy);
    ctx.lineTo(gx, gy - 10.5);
    ctx.moveTo(gx, gy);
    ctx.lineTo(gx + 4.5, gy - 7.5);
    ctx.stroke();
  }

  // Delicate coastal daisies
  for (let i = 0; i < 38; i++) {
    const dx = 10 + rand() * (S - 20);
    const dy = 10 + rand() * (S - 20);
    ctx.fillStyle = rand() > 0.35 ? '#fffdf8' : '#ffe378';
    for (let p = 0; p < 5; p++) {
      const a = (p / 5) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(
        dx + Math.cos(a) * 3.6,
        dy + Math.sin(a) * 3.6,
        2.2,
        0,
        Math.PI * 2
      );
      ctx.fill();
    }
    ctx.fillStyle = '#f59c42';
    ctx.beginPath();
    ctx.arc(dx, dy, 1.9, 0, Math.PI * 2);
    ctx.fill();
  }

  return toTiledTexture(ctx, maxAnisotropy, 0.035);
}

export function createPitchTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const S = 512;
  const ctx = createCanvas(S);
  const rand = mulberry32(3636);

  // Alternating mowed turf / sports court bands
  const bandW = S / 8;
  for (let b = 0; b < 8; b++) {
    ctx.fillStyle = b % 2 === 0 ? '#4fc46a' : '#6ad67d';
    ctx.fillRect(b * bandW, 0, bandW, S);
  }

  // Fine synthetic turf / court grain
  for (let i = 0; i < 1800; i++) {
    ctx.fillStyle =
      rand() > 0.5 ? 'rgba(230, 255, 214, 0.18)' : 'rgba(58, 138, 72, 0.14)';
    ctx.fillRect(rand() * S, rand() * S, 1.6, 2.2);
  }

  return toTiledTexture(ctx, maxAnisotropy, 0.045);
}

export function createWaterTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const S = 512;
  const ctx = createCanvas(S);
  const rand = mulberry32(4545);

  // Pacific coastal Bahía de Todos Santos turquoise-cerulean
  ctx.fillStyle = '#1fb5dc';
  ctx.fillRect(0, 0, S, S);

  // Broad soft swells, wrapped so scrolling is seamless
  for (let i = 0; i < 26; i++) {
    const rx = 40 + rand() * 70;
    const ry = 12 + rand() * 18;
    ctx.fillStyle =
      i % 2 ? 'rgba(96, 218, 240, 0.3)' : 'rgba(10, 128, 190, 0.2)';
    drawWrapped(S, rand() * S, rand() * S, 120, (px, py) => {
      ctx.beginPath();
      ctx.ellipse(px, py, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  // Sparse hand-drawn wave crests
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  for (let r = 0; r < 6; r++) {
    for (let col = 0; col < 3; col++) {
      const w = 13 + rand() * 9;
      const wx = (col + (r % 2) * 0.5 + rand() * 0.35) * (S / 3);
      const wy = (r + 0.3 + rand() * 0.4) * (S / 6);
      drawWrapped(S, wx, wy, 100, (px, py) => {
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.quadraticCurveTo(px + w, py - w * 0.7, px + w * 2, py);
        ctx.quadraticCurveTo(px + w * 3, py - w * 0.7, px + w * 4, py);
        ctx.stroke();
      });
    }
  }

  return toTiledTexture(ctx, maxAnisotropy, 0.014);
}

export function createDioramaEarthTexture(
  maxAnisotropy: number
): THREE.CanvasTexture {
  const W = 1024;
  const H = 256;
  const ctx = createCanvas(W, H);
  const rand = mulberry32(909);

  ctx.fillStyle = '#c47b5a';
  ctx.fillRect(0, 0, W, H);

  const drawWaveBand = (
    yBase: number,
    amp: number,
    freq: number,
    color: string
  ) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, yBase);
    for (let x = 0; x <= W; x += 24) {
      ctx.lineTo(x, yBase + Math.sin((x / W) * Math.PI * freq) * amp);
    }
    ctx.lineTo(W, H);
    ctx.lineTo(0, H);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(38, 30, 53, 0.28)';
    ctx.lineWidth = 4;
    ctx.stroke();
  };

  drawWaveBand(72, 12, 6, '#ad684e');
  drawWaveBand(136, 10, 8, '#915543');
  drawWaveBand(196, 8, 10, '#78463a');

  // Subtle vertical soil grain streaks
  for (let i = 0; i < 240; i++) {
    ctx.fillStyle =
      rand() > 0.5 ? 'rgba(255, 226, 194, 0.09)' : 'rgba(54, 28, 24, 0.11)';
    ctx.fillRect(rand() * W, rand() * H, 2 + rand() * 3, 10 + rand() * 24);
  }

  // Embedded cobbles and pebbles with highlight/shadow
  for (let i = 0; i < 64; i++) {
    const px = rand() * W;
    const py = 28 + rand() * (H - 48);
    const rx = 6 + rand() * 12;
    const ry = 4 + rand() * 7;
    const rot = rand() * Math.PI;
    const light = rand() > 0.45;
    drawWrapped(W, px, py, 24, (wx, wy) => {
      ctx.fillStyle = light ? '#dfa886' : '#643b33';
      ctx.beginPath();
      ctx.ellipse(wx, wy, rx, ry, rot, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(38, 30, 53, 0.24)';
      ctx.lineWidth = 1.6;
      ctx.stroke();
    });
  }

  const tex = toTexture(ctx, maxAnisotropy);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(6, 1);
  return tex;
}

/** Near-white roof texture; the building tints it through vertex colors. */
export function createRoofTexture(
  kind: 'tile' | 'slab',
  maxAnisotropy: number
): THREE.CanvasTexture {
  const S = 512;
  const ctx = createCanvas(S);
  const rand = mulberry32(kind === 'tile' ? 771 : 882);

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, S, S);

  if (kind === 'tile') {
    // Overlapping scallops, drawn bottom row first so each row laps the next
    const count = 10;
    const step = S / count;
    ctx.strokeStyle = 'rgba(90, 24, 30, 0.34)';
    ctx.lineWidth = 3;
    for (let r = count; r >= -1; r--) {
      for (let col = -1; col <= count; col++) {
        const tone = Math.round(232 + rand() * 23);
        ctx.fillStyle = `rgb(${tone},${tone - 4},${tone - 8})`;
        ctx.beginPath();
        ctx.roundRect(
          (col + (Math.abs(r) % 2) * 0.5) * step,
          (r - 0.5) * step,
          step,
          step * 1.5,
          [0, 0, step * 0.5, step * 0.5]
        );
        ctx.fill();
        ctx.stroke();
      }
    }
  } else {
    const step = S / 4;
    for (let r = 0; r < 4; r++) {
      for (let col = 0; col < 4; col++) {
        ctx.fillStyle = `rgba(40, 44, 80, ${rand() * 0.08})`;
        ctx.fillRect(col * step, r * step, step, step);
      }
    }
    ctx.strokeStyle = 'rgba(40, 44, 80, 0.24)';
    ctx.lineWidth = 3;
    for (let i = 0; i <= S; i += step) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, S);
      ctx.moveTo(0, i);
      ctx.lineTo(S, i);
      ctx.stroke();
    }
  }

  return toTiledTexture(ctx, maxAnisotropy, 0.06);
}

export function createWindowGlassTexture(
  maxAnisotropy: number
): THREE.CanvasTexture {
  const S = 128;
  const ctx = createCanvas(S);

  const g = ctx.createLinearGradient(0, 0, 0, S);
  g.addColorStop(0, '#2f6fa8');
  g.addColorStop(1, '#6cc3ea');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);

  // Diagonal reflection bands
  ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
  for (const [x, w] of [
    [14, 24],
    [48, 9],
  ]) {
    ctx.beginPath();
    ctx.moveTo(x, S);
    ctx.lineTo(x + w, S);
    ctx.lineTo(x + w + 52, 0);
    ctx.lineTo(x + 52, 0);
    ctx.closePath();
    ctx.fill();
  }

  return toTexture(ctx, maxAnisotropy);
}

export function createFoliageTexture(
  maxAnisotropy: number
): THREE.CanvasTexture {
  const S = 512;
  const ctx = createCanvas(S);
  const rand = mulberry32(501);

  ctx.fillStyle = '#d3efc4';
  ctx.fillRect(0, 0, S, S);

  // Mid-shadow leaf clusters (wrapped seamlessly)
  for (let i = 0; i < 64; i++) {
    const lx = rand() * S;
    const ly = rand() * S;
    const rad = 18 + rand() * 26;
    ctx.fillStyle = 'rgba(120, 190, 120, 0.3)';
    drawWrapped(S, lx, ly, rad + 2, (px, py) => {
      ctx.beginPath();
      ctx.arc(px, py, rad, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  // Sunlit gouache leaf clusters
  for (let i = 0; i < 160; i++) {
    const lx = rand() * S;
    const ly = rand() * S;
    const rad = 10 + rand() * 22;
    ctx.fillStyle = rand() > 0.34 ? '#eefbdc' : '#fdffe0';
    drawWrapped(S, lx, ly, rad + 2, (px, py) => {
      ctx.beginPath();
      ctx.arc(px, py, rad, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  // Fine storybook leaf-scallop arcs
  ctx.strokeStyle = 'rgba(38, 30, 53, 0.14)';
  ctx.lineWidth = 3.2;
  ctx.lineCap = 'round';
  for (let i = 0; i < 64; i++) {
    const ax = 20 + rand() * (S - 40);
    const ay = 20 + rand() * (S - 40);
    const rad = 14 + rand() * 14;
    ctx.beginPath();
    ctx.arc(ax, ay, rad, 0.12, Math.PI - 0.12);
    ctx.stroke();
  }

  return toTiledTexture(ctx, maxAnisotropy);
}
