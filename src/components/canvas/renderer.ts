import type {
  Cooler,
  Cpu,
  FanCalc,
  Gpu,
  Locale,
  PcCase,
  Psu,
  RadiatorZone,
  SimConfig,
  ThermalResult,
} from '../../types/hardware';
import type { FanVisual, Geometry, HitTarget, Point, RadiatorTarget, Rect as SimRect } from '../../engine/geometry';
import type { AirflowSimulation, FlowField } from '../../engine/airflowSim';
import { fanFlowDirection, fieldBounds, heatColor, sampleFlow } from '../../engine/airflowSim';
import { fanLabel, formatNumber, shortName, translate } from '../../i18n/translations';

/** Layout of the canvas in CSS pixels. Sim-space → px: px = caseX + sx * scale. */
export interface CanvasLayout {
  cssW: number;
  cssH: number;
  caseX: number;
  caseY: number;
  caseW: number;
  caseH: number;
  scale: number;
}

/** Left / right / bottom margin around the case: room for external exhaust-recirculation arcs. */
export const CANVAS_PAD = 22;
/** Top offset of the CPU/GPU temperature HUD inside the top band. */
export const CANVAS_HUD_TOP = 10;
/**
 * Canvas top → case top: the CPU/GPU HUD sits at CANVAS_HUD_TOP..+41px and the remaining gap
 * above the case is used by the external exhaust-recirculation arcs (visual hint only).
 */
export const CANVAS_TOP_BAND = 92;

export function computeCanvasLayout(cssW: number, aspect: number): CanvasLayout {
  const width = Math.max(120, cssW);
  const pad=Math.max(CANVAS_PAD,Math.ceil(width*.12/(aspect+.24)));
  const caseW = width - pad * 2;
  const caseH = caseW / aspect;
  const top=Math.max(CANVAS_TOP_BAND,54+pad);
  return {
    cssW: width,
    cssH: caseH + top + pad,
    caseX: pad,
    caseY: top,
    caseW,
    caseH,
    scale: caseH,
  };
}

export interface RenderScene {
  minimal?:boolean; labels?:boolean;
  delta?:{cpu:number;gpu:number};
  geo: Geometry;
  thermal: ThermalResult;
  pcCase: PcCase;
  cpu: Cpu;
  gpu: Gpu;
  cooler: Cooler;
  psu: Psu;
  config: SimConfig;
  locale: Locale;
  selectedFanId: string | null;
  hovered: HitTarget;
  showHeatmap: boolean;
  showVectors: boolean;
  /** Available AIO radiator mount zones (targets shown while dragging the radiator). */
  radiatorTargets: RadiatorTarget[];
  /** Mount zone currently under the pointer during a radiator drag. */
  dragTargetZone: RadiatorZone | null;
  /** True while an AIO radiator (plate or bound fan) is being dragged. */
  draggingRadiator: boolean;
}

const FONT_SANS = 'Inter, "Segoe UI", system-ui, "Microsoft JhengHei", "PingFang TC", sans-serif';
const FONT_MONO = '"JetBrains Mono", "Cascadia Mono", Consolas, monospace';

const COL = {
  intake: '#22d3ee',
  exhaust: '#fb923c',
  none: '#64748b',
  aio: '#a78bfa',
  warn: '#fbbf24',
  danger: '#f87171',
};

function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const rad = Math.max(0, Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function pxRect(l: CanvasLayout, r: SimRect): { x: number; y: number; w: number; h: number } {
  return { x: l.caseX + r.x * l.scale, y: l.caseY + r.y * l.scale, w: r.w * l.scale, h: r.h * l.scale };
}

function hashString(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
}

function stateColor(state: FanCalc['state']): string {
  if (state === 'intake') return COL.intake;
  if (state === 'exhaust') return COL.exhaust;
  return COL.none;
}

function tempAccent(tempC: number, tjMax: number): string {
  const ratio = tempC / tjMax;
  if (tempC >= tjMax || ratio >= 0.995) return COL.danger;
  if (ratio >= 0.88) return COL.warn;
  return '#e2e8f0';
}

function drawChevron(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  dx: number,
  dy: number,
  size: number,
  color: string,
  alpha: number,
): void {
  const px = -dy;
  const py = dx;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.6;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(x - dx * size * 0.5 + px * size * 0.55, y - dy * size * 0.5 + py * size * 0.55);
  ctx.lineTo(x + dx * size * 0.5, y + dy * size * 0.5);
  ctx.lineTo(x - dx * size * 0.5 - px * size * 0.55, y - dy * size * 0.5 - py * size * 0.55);
  ctx.stroke();
  ctx.restore();
}

function drawPill(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  text: string,
  opts: { bg?: string; border?: string; color?: string; font?: string; padX?: number; h?: number; align?: 'left' | 'right' | 'center' },
): { x: number; y: number; w: number; h: number } {
  const padX = opts.padX ?? 7;
  const h = opts.h ?? 21;
  ctx.save();
  ctx.font = opts.font ?? `600 11px ${FONT_SANS}`;
  const tw = ctx.measureText(text).width;
  const w = tw + padX * 2;
  let left = x;
  if (opts.align === 'right') left = x - w;
  else if (opts.align === 'center') left = x - w / 2;
  ctx.fillStyle = opts.bg ?? 'rgba(4,9,20,0.84)';
  rr(ctx, left, y, w, h, h / 2);
  ctx.fill();
  if (opts.border) {
    ctx.strokeStyle = opts.border;
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  ctx.fillStyle = opts.color ?? '#e2e8f0';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText(text, left + padX, y + h / 2 + 0.5);
  ctx.restore();
  return { x: left, y, w, h };
}

// ---------------------------------------------------------------------------
// Heatmap helper (cached per flow field)
// ---------------------------------------------------------------------------

let heatCache: {field:FlowField;canvas:HTMLCanvasElement;img:ImageData}|undefined;

function getHeatCanvas(field: FlowField): HTMLCanvasElement | null {
  if(heatCache?.field===field)return heatCache.canvas;
  const canvas = heatCache?.canvas ?? document.createElement('canvas');
  const resize=canvas.width!==field.cols || canvas.height!==field.rows;
  if(resize){
    canvas.width=field.cols;
    canvas.height=field.rows;
  }
  const hctx = canvas.getContext('2d');
  if (!hctx) return null;
  const img = heatCache&&!resize?heatCache.img:hctx.createImageData(field.cols, field.rows);
  const b = fieldBounds(field);
  const domW = b.xMax - b.xMin;
  const domH = b.yMax - b.yMin;
  const hasExterior = b.xMin < -1e-6 || b.yMin < -1e-6 || b.xMax > field.aspect + 1e-6 || b.yMax > 1 + 1e-6;
  for (let j = 0; j < field.rows; j++) {
    for (let i = 0; i < field.cols; i++) {
      const idx = j * field.cols + i;
      const h = field.heat[idx];
      let r: number;
      let g: number;
      let bl: number;
      let alpha: number;
      let outside = false;
      if (hasExterior) {
        const sx = b.xMin + ((i + 0.5) / field.cols) * domW;
        const sy = b.yMin + ((j + 0.5) / field.rows) * domH;
        outside = sx < 0 || sx > field.aspect || sy < 0 || sy > 1;
      }
      if (outside) {
        // Exterior halo cells: only hot exhaust plumes are painted (ambient stays transparent). The
        // diluted plume is boosted with a gamma curve so ~0.01–0.1 of heatRef reads as a warm
        // orange/yellow plume, and alpha fades out towards the CFD domain edge (no hard rectangle).
        if (h < 0.006) {
          r = 56;
          g = 189;
          bl = 248;
          alpha = 0;
        } else {
          [r, g, bl] = heatColor(Math.min(1, Math.pow(h, 0.45) * 1.9));
          const nx = (i + 0.5) / field.cols;
          const ny = (j + 0.5) / field.rows;
          const edgeFade = Math.min(1, Math.min(nx, 1 - nx, ny, 1 - ny) / 0.04);
          alpha = Math.round(Math.min(225, Math.pow(h, 0.35) * 230) * edgeFade);
        }
      } else {
        [r, g, bl] = heatColor(Math.min(1, h * 1.18));
        alpha = Math.round(22 + Math.pow(h, 0.82) * 156);
      }
      img.data[idx * 4] = r;
      img.data[idx * 4 + 1] = g;
      img.data[idx * 4 + 2] = bl;
      img.data[idx * 4 + 3] = Math.max(0, Math.min(255, alpha));
    }
  }
  hctx.putImageData(img, 0, 0);
  heatCache={field,canvas,img};
  return canvas;
}

// ---------------------------------------------------------------------------
// Component painters
// ---------------------------------------------------------------------------

function drawPsuShroud(ctx: CanvasRenderingContext2D, l: CanvasLayout, geo: Geometry): void {
  if (!geo.psuShroud) return;
  const r = pxRect(l, geo.psuShroud);
  const grad = ctx.createLinearGradient(0, r.y, 0, r.y + r.h);
  grad.addColorStop(0, '#0c172b');
  grad.addColorStop(1, '#060c18');
  ctx.save();
  rr(ctx, r.x, r.y, r.w, r.h, 8);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(100,116,139,0.32)';
  ctx.lineWidth = 1;
  ctx.stroke();
  // Vent slits
  ctx.strokeStyle = 'rgba(148,163,184,0.16)';
  ctx.lineWidth = 2;
  const cx = r.x + r.w * 0.62;
  const cy = r.y + r.h * 0.5;
  for (let i = -3; i <= 3; i++) {
    ctx.beginPath();
    ctx.moveTo(cx + i * 7 - 5, cy + 9);
    ctx.lineTo(cx + i * 7 + 5, cy - 9);
    ctx.stroke();
  }
  ctx.font = `700 9px ${FONT_MONO}`;
  ctx.fillStyle = 'rgba(148,163,184,0.5)';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('PSU SHROUD', r.x + r.w * 0.83, cy, r.w * 0.26);
  ctx.restore();
}

function drawPsu(ctx: CanvasRenderingContext2D, l: CanvasLayout, scene: RenderScene, elapsed: number): void {
  const { geo, locale, psu, thermal } = scene;
  const { intakeFace, projected } = geo.psu;
  const { x, y, w, h } = pxRect(l, geo.psu.rect);
  const front = intakeFace === 'front';
  const radius = Math.min(18, h * 0.29);
  const cx = x + radius + h * 0.19;
  const cy = y + h * 0.5;
  const textLeft = intakeFace === 'side' ? cx + radius + 5
    : intakeFace === 'bottom' ? x + w * 0.34 + 2 : x + 7;
  const textRight = x + w - 6;
  const textWidth = textRight - textLeft;
  const warmth = Math.min(1, thermal.psu_heat_w / 75);
  const ex = l.caseX + geo.psu.exhaust.x * l.scale;
  const ey = l.caseY + geo.psu.exhaust.y * l.scale;

  ctx.save();
  const body = ctx.createLinearGradient(0, y, 0, y + h);
  body.addColorStop(0, 'rgba(36,52,79,0.32)');
  body.addColorStop(1, 'rgba(10,19,34,0.25)');
  rr(ctx, x, y, w, h, 5);
  ctx.fillStyle = body;
  ctx.fill();
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = 'rgba(148,163,184,0.64)';
  if (projected) ctx.setLineDash([3, 3]);
  ctx.stroke();
  ctx.setLineDash([]);

  if (thermal.psu_heat_w > 0) {
    const intake = front ? { x: x + w, y: y + h * 0.36 }
      : intakeFace === 'bottom' ? { x: x + w * 0.3, y: y + h } : { x: cx, y: cy };
    const bend = front ? { x: ex, y: intake.y }
      : { x: intake.x, y: y + h * (intakeFace === 'side' ? 0.12 : 0.54) };

    ctx.save();
    ctx.clip();
    drawPsuInternalAirflow(ctx, intake, bend, { x: ex, y: ey }, h, elapsed, warmth);
    ctx.restore();
  }

  // Cyan intake: draw the grille face-on or edge-on depending on the mounting.
  ctx.strokeStyle = COL.intake;
  ctx.globalAlpha = 0.64;
  ctx.beginPath();
  if (intakeFace === 'side') {
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.moveTo(cx + radius * 0.67, cy);
    ctx.arc(cx, cy, radius * 0.67, 0, Math.PI * 2);
    // Centre dot indicates air moving into the side-facing intake.
    ctx.moveTo(cx + 1.4, cy);
    ctx.arc(cx, cy, 1.4, 0, Math.PI * 2);
  } else if (front) {
    ctx.moveTo(x + w, y + h * 0.19);
    ctx.lineTo(x + w, y + h * 0.53);
    for (let i = 1; i <= 3; i++) {
      const sy = y + h * (0.20 + i * 0.08);
      ctx.moveTo(x + w - 5, sy);
      ctx.lineTo(x + w, sy);
    }
  } else {
    ctx.moveTo(x + w * 0.08, y + h);
    ctx.lineTo(x + w * 0.55, y + h);
    for (let i = 1; i <= 5; i++) {
      const sx = x + w * i / 10;
      ctx.moveTo(sx, y + h - 4);
      ctx.lineTo(sx, y + h);
    }
  }
  ctx.stroke();
  ctx.globalAlpha = 1;
  if (front) drawChevron(ctx, x + w - 9, y + h * 0.36, -1, 0, 6, COL.intake, 0.9);
  if (intakeFace === 'bottom') drawChevron(ctx, x + w * 0.3, y + h + 5, 0, -1, 5, COL.intake, 0.9);

  // The PSU has one intake fan; the outlet is a separate, passive exhaust grille.
  const span = Math.min(front ? w : h, 34) * 0.28;
  ctx.strokeStyle = `rgba(251,146,60,${0.46 + warmth * 0.45})`;
  ctx.beginPath();
  for (let i = -2; i <= 2; i++) {
    const tick = i * span / 2;
    ctx.moveTo(ex + (front ? tick : 0), ey + (front ? 0 : tick));
    ctx.lineTo(ex + (front ? tick : 4), ey + (front ? 4 : tick));
  }
  ctx.stroke();
  drawChevron(ctx, ex - (front ? 0 : 7), ey - (front ? 7 : 0), front ? 0 : -1, front ? -1 : 0, 6, COL.exhaust, 0.78);

  ctx.textAlign = front ? 'right' : 'left';
  ctx.textBaseline = 'middle';
  ctx.font = `700 ${Math.min(9, h * 0.37)}px ${FONT_SANS}`;
  ctx.fillStyle = '#a9bfd0';
  const caption = translate(locale, projected ? 'canvas.psuRear' : 'hw.cat.psu');
  const textX = front ? textRight : textLeft;
  if(!scene.minimal)ctx.fillText(`${caption} · ${psu.wattage_w} W`, textX, y + h * (front ? 0.57 : 0.32), textWidth);
  ctx.font = `700 ${Math.min(11, h * 0.44)}px ${FONT_SANS}`;
  ctx.fillStyle = '#fed7aa';
  if(!scene.minimal)ctx.fillText(translate(locale, 'canvas.psuHeat', { watts: formatNumber(thermal.psu_heat_w, 1) }), textX, y + h * (front ? 0.77 : 0.69), textWidth);
  ctx.restore();
}

function drawMotherboard(ctx: CanvasRenderingContext2D, l: CanvasLayout, geo: Geometry): void {
  const m = pxRect(l, geo.mobo);
  ctx.save();
  const grad = ctx.createLinearGradient(m.x, m.y, m.x + m.w, m.y + m.h);
  grad.addColorStop(0, '#0b1a2e');
  grad.addColorStop(1, '#091426');
  rr(ctx, m.x, m.y, m.w, m.h, 9);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(56,189,248,0.18)';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.save();
  rr(ctx, m.x, m.y, m.w, m.h, 9);
  ctx.clip();

  // PCB trace hints
  ctx.strokeStyle = 'rgba(56,189,248,0.1)';
  ctx.lineWidth = 1;
  const trace = (x1: number, y1: number, x2: number, y2: number): void => {
    ctx.beginPath();
    ctx.moveTo(m.x + x1 * m.w, m.y + y1 * m.h);
    ctx.lineTo(m.x + x2 * m.w, m.y + y2 * m.h);
    ctx.stroke();
  };
  trace(0.04, 0.2, 0.36, 0.2);
  trace(0.04, 0.26, 0.30, 0.26);
  trace(0.04, 0.72, 0.62, 0.72);
  trace(0.04, 0.8, 0.5, 0.8);
  trace(0.86, 0.06, 0.86, 0.6);
  trace(0.93, 0.1, 0.93, 0.56);

  // RAM sticks to the right of the CPU socket
  const sockPx = { x: l.caseX + geo.socket.x * l.scale, y: l.caseY + geo.socket.y * l.scale };
  const stickW = Math.max(5, 0.015 * l.scale);
  const stickH = Math.min(m.h * 0.42, 0.25 * l.scale);
  const startX = Math.min(m.x + m.w - stickW * 4.6, sockPx.x + 0.105 * l.scale);
  const topY = Math.max(m.y + 10, sockPx.y - stickH * 0.42);
  for (let i = 0; i < 4; i++) {
    const sx = startX + i * stickW * 1.55;
    const g = ctx.createLinearGradient(0, topY, 0, topY + stickH);
    g.addColorStop(0, 'rgba(129,140,248,0.55)');
    g.addColorStop(0.12, 'rgba(49,46,129,0.75)');
    g.addColorStop(1, 'rgba(30,27,75,0.75)');
    rr(ctx, sx, topY, stickW, stickH, 2);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = 'rgba(129,140,248,0.35)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  // Chipset heatsink
  const hs = Math.min(m.w, m.h) * 0.14;
  const hx = m.x + m.w * 0.74;
  const hy = m.y + m.h - hs - 14;
  rr(ctx, hx, hy, hs * 1.35, hs, 4);
  ctx.fillStyle = '#12203a';
  ctx.fill();
  ctx.strokeStyle = 'rgba(56,189,248,0.28)';
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(hx + 6, hy + hs - 6);
  ctx.lineTo(hx + hs * 1.35 - 6, hy + 6);
  ctx.strokeStyle = 'rgba(56,189,248,0.22)';
  ctx.stroke();

  // PCIe slots hint line near GPU
  ctx.strokeStyle = 'rgba(148,163,184,0.16)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(m.x + m.w * 0.08, m.y + m.h * 0.9);
  ctx.lineTo(m.x + m.w * 0.72, m.y + m.h * 0.9);
  ctx.stroke();

  ctx.restore();

  // Board label + screws (keep the label clear of top-mounted fans)
  const topFanBottom = geo.fans
    .filter((f) => f.zone === 'top' && !f.disabled)
    .reduce((max, f) => Math.max(max, (f.cy + f.ry) * l.scale), -Infinity);
  ctx.font = `700 8.5px ${FONT_MONO}`;
  ctx.fillStyle = 'rgba(148,163,184,0.42)';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText('MAINBOARD', m.x + 9, Math.max(m.y + 6, topFanBottom + 5));
  ctx.fillStyle = 'rgba(148,163,184,0.5)';
  for (const [fx, fy] of [
    [0.04, 0.05],
    [0.04, 0.95],
    [0.96, 0.05],
  ]) {
    ctx.beginPath();
    ctx.arc(m.x + m.w * fx, m.y + m.h * fy, 2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawRadiatorPlate(ctx: CanvasRenderingContext2D, l: CanvasLayout, geo: Geometry): void {
  if (!geo.radiator) return;
  const r = pxRect(l, geo.radiator.rect);
  ctx.save();
  ctx.shadowColor = 'rgba(167,139,250,0.35)';
  ctx.shadowBlur = 16;
  rr(ctx, r.x, r.y, r.w, r.h, 8);
  const g = ctx.createLinearGradient(r.x, r.y, r.x + r.w, r.y + r.h);
  g.addColorStop(0, '#1a2946');
  g.addColorStop(1, '#0b1424');
  ctx.fillStyle = g;
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = 'rgba(167,139,250,0.5)';
  ctx.lineWidth = 1.3;
  ctx.stroke();

  // Fin lines
  ctx.save();
  rr(ctx, r.x + 2, r.y + 2, r.w - 4, r.h - 4, 6);
  ctx.clip();
  ctx.strokeStyle = 'rgba(148,163,184,0.28)';
  ctx.lineWidth = 1;
  if (r.w >= r.h) {
    for (let x = r.x + 3; x < r.x + r.w; x += 5) {
      ctx.beginPath();
      ctx.moveTo(x + 0.5, r.y);
      ctx.lineTo(x + 0.5, r.y + r.h);
      ctx.stroke();
    }
  } else {
    for (let y = r.y + 3; y < r.y + r.h; y += 5) {
      ctx.beginPath();
      ctx.moveTo(r.x, y + 0.5);
      ctx.lineTo(r.x + r.w, y + 0.5);
      ctx.stroke();
    }
  }
  ctx.restore();
  ctx.restore();
}

function drawGpu(ctx: CanvasRenderingContext2D, l: CanvasLayout, scene: RenderScene, nowMs: number): void {
  const { geo, gpu, config } = scene;
  const g = geo.gpu;
  const r = pxRect(l, g.rect);
  const powerNorm = Math.min(1.15, (gpu.power_w[config.load] ?? 0) / 575);
  const time = nowMs / 1000;
  const brandAccent = /nvidia/i.test(gpu.brand) ? '#84cc16' : '#ef4444';

  ctx.save();
  if (!g.vertical) {
    // rear bracket
    const bg = ctx.createLinearGradient(r.x - 3, 0, r.x + 5, 0);
    bg.addColorStop(0, '#cbd5e1');
    bg.addColorStop(1, '#475569');
    rr(ctx, r.x - 3, r.y - 3, 7, r.h + 6, 2);
    ctx.fillStyle = bg;
    ctx.globalAlpha = 0.85;
    ctx.fill();
    ctx.globalAlpha = 1;

    // body
    ctx.shadowColor = 'rgba(0,0,0,0.5)';
    ctx.shadowBlur = 12;
    ctx.shadowOffsetY = 4;
    rr(ctx, r.x, r.y, r.w, r.h, 7);
    const body = ctx.createLinearGradient(0, r.y, 0, r.y + r.h);
    body.addColorStop(0, '#24344f');
    body.addColorStop(0.45, '#142036');
    body.addColorStop(1, '#0a1322');
    ctx.fillStyle = body;
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    ctx.strokeStyle = 'rgba(148,163,184,0.5)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // brand accent along the top edge
    ctx.save();
    rr(ctx, r.x, r.y, r.w, r.h, 7);
    ctx.clip();
    const acc = ctx.createLinearGradient(r.x, 0, r.x + r.w * 0.6, 0);
    acc.addColorStop(0, brandAccent);
    acc.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = 0.55;
    ctx.fillStyle = acc;
    ctx.fillRect(r.x, r.y, r.w * 0.6, 2.5);
    // backplate hatch
    ctx.globalAlpha = 0.06;
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1;
    for (let x = r.x - r.h; x < r.x + r.w; x += 12) {
      ctx.beginPath();
      ctx.moveTo(x, r.y + r.h);
      ctx.lineTo(x + r.h, r.y);
      ctx.stroke();
    }
    ctx.restore();

    // axial fans along the shroud side
    const fr = Math.min(r.h * 0.37, (r.w / g.fanCount) * 0.33);
    const cy = r.y + r.h * 0.54;
    for (let i = 0; i < g.fanCount; i++) {
      const cx = r.x + r.w * ((i + 0.5) / g.fanCount) * 0.86 + r.w * 0.07;
      drawGpuFan(ctx, cx, cy, fr, time * (0.5 + powerNorm * 3.4) + i * 1.7, brandAccent, powerNorm);
    }

    // flow-through glow strip above the card
    if (powerNorm > 0.05) {
      const glow = ctx.createLinearGradient(0, r.y - 16, 0, r.y + 2);
      glow.addColorStop(0, 'rgba(251,146,60,0)');
      glow.addColorStop(1, `rgba(251,146,60,${0.16 + powerNorm * 0.16})`);
      rr(ctx, r.x + r.w * 0.12, r.y - 16, r.w * 0.76, 18, 6);
      ctx.fillStyle = glow;
      ctx.fill();
    }
  } else {
    // Riser cable from the motherboard towards the vertical GPU
    const mobo = pxRect(l, geo.mobo);
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(mobo.x + mobo.w * 0.62, mobo.y + mobo.h * 0.86);
    ctx.quadraticCurveTo(mobo.x + mobo.w * 0.95, r.y + r.h * 0.78, r.x + 2, r.y + r.h * 0.88);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(148,163,184,0.35)';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    ctx.shadowColor = 'rgba(125,211,252,0.35)';
    ctx.shadowBlur = 20;
    rr(ctx, r.x, r.y, r.w, r.h, 13);
    const body = ctx.createLinearGradient(r.x, r.y, r.x + r.w, r.y + r.h);
    body.addColorStop(0, '#1a2944');
    body.addColorStop(0.5, '#0f1b31');
    body.addColorStop(1, '#0a1324');
    ctx.fillStyle = body;
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(125,211,252,0.55)';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    rr(ctx, r.x + 4, r.y + 4, r.w - 8, r.h - 8, 10);
    ctx.strokeStyle = 'rgba(255,255,255,0.07)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // brand accent edge
    const acc = ctx.createLinearGradient(0, r.y, 0, r.y + r.h * 0.5);
    acc.addColorStop(0, brandAccent);
    acc.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.save();
    rr(ctx, r.x, r.y, r.w, r.h, 13);
    ctx.clip();
    ctx.globalAlpha = 0.5;
    ctx.fillStyle = acc;
    ctx.fillRect(r.x + 2, r.y, 2.5, r.h * 0.5);
    ctx.restore();

    // face-on fans stacked along the card length
    const fr = Math.min(r.w * 0.4, (r.h / g.fanCount) * 0.39);
    for (let i = 0; i < g.fanCount; i++) {
      const cy = r.y + r.h * ((i + 0.5) / g.fanCount);
      drawGpuFan(ctx, r.x + r.w * 0.5, cy, fr, time * (0.5 + powerNorm * 3.4) + i * 2.1, brandAccent, powerNorm);
    }
  }
  ctx.restore();
}

function drawGpuFan(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  angle: number,
  accent: string,
  powerNorm: number,
): void {
  if (radius < 3) return;
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(2,6,18,0.42)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(148,163,184,0.42)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);
  const blades = 7;
  ctx.fillStyle = 'rgba(148,163,184,0.22)';
  ctx.strokeStyle = 'rgba(203,213,225,0.3)';
  ctx.lineWidth = 0.8;
  for (let b = 0; b < blades; b++) {
    ctx.rotate((Math.PI * 2) / blades);
    ctx.beginPath();
    ctx.moveTo(radius * 0.3, 0);
    ctx.quadraticCurveTo(radius * 0.66, -radius * 0.14, radius * 0.9, radius * 0.18);
    ctx.quadraticCurveTo(radius * 0.62, radius * 0.3, radius * 0.3, radius * 0.12);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();

  ctx.beginPath();
  ctx.arc(cx, cy, radius * 0.27, 0, Math.PI * 2);
  ctx.fillStyle = '#0d1729';
  ctx.fill();
  ctx.strokeStyle = accent;
  ctx.globalAlpha = 0.55 + powerNorm * 0.3;
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.restore();
}

function drawAirCooler(ctx: CanvasRenderingContext2D, l: CanvasLayout, scene: RenderScene, nowMs: number): void {
  if (geoIsAir(scene.geo)) {
    const r = pxRect(l, scene.geo.cooler.rect);
    const cooler = scene.cooler;
    const dual = cooler.type === 'air' && cooler.style === 'dual_tower';
    const dir = scene.config.airDirection === 'right_to_left' ? -1 : 1; // flow direction in x
    const time = nowMs / 1000;

    // s: 0 = intake edge, 1 = exhaust edge → screen x
    const sxAt = (s: number): number => (dir < 0 ? r.x + (1 - s) * r.w : r.x + s * r.w);

    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.55)';
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 4;
    rr(ctx, r.x, r.y, r.w, r.h, 7);
    ctx.fillStyle = 'rgba(8,15,28,0.92)';
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    ctx.strokeStyle = 'rgba(125,211,252,0.32)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Clip to cooler rect for internal elements
    ctx.save();
    rr(ctx, r.x, r.y, r.w, r.h, 7);
    ctx.clip();

    // Tower segments in flow order [s0, s1]
    const towers: Array<[number, number]> = dual
      ? [
          [0.15, 0.45],
          [0.56, 0.86],
        ]
      : [[0.27, 0.94]];
    for (const [s0, s1] of towers) {
      const xa = Math.min(sxAt(s0), sxAt(s1));
      const xb = Math.max(sxAt(s0), sxAt(s1));
      const tw = xb - xa;
      const g = ctx.createLinearGradient(xa, r.y, xa + tw, r.y);
      g.addColorStop(0, '#1c2c47');
      g.addColorStop(0.5, '#243758');
      g.addColorStop(1, '#16243c');
      rr(ctx, xa + 1.5, r.y + 5, tw - 3, r.h - 10, 3);
      ctx.fillStyle = g;
      ctx.fill();
      ctx.strokeStyle = 'rgba(148,163,184,0.45)';
      ctx.lineWidth = 1;
      ctx.stroke();

      // Horizontal fins
      ctx.strokeStyle = 'rgba(148,163,184,0.34)';
      ctx.lineWidth = 1;
      const fins = Math.max(8, Math.round(r.h / 7));
      for (let i = 1; i < fins; i++) {
        const fy = r.y + 6 + ((r.h - 12) * i) / fins;
        ctx.beginPath();
        ctx.moveTo(xa + 4, fy);
        ctx.lineTo(xb - 4, fy);
        ctx.stroke();
      }
      // Heatpipes
      ctx.strokeStyle = 'rgba(217,119,6,0.5)';
      ctx.lineWidth = 1.6;
      for (const f of [0.3, 0.5, 0.7]) {
        const px = xa + tw * f;
        ctx.beginPath();
        ctx.moveTo(px, r.y + 7);
        ctx.lineTo(px, r.y + r.h - 7);
        ctx.stroke();
      }
      // Exhaust-side warm glow
      if (s1 > 0.8) {
        const ex = dir < 0 ? xa : xb;
        const glow = ctx.createLinearGradient(ex - 10, 0, ex + 10, 0);
        glow.addColorStop(0, 'rgba(251,146,60,0)');
        glow.addColorStop(0.5, 'rgba(251,146,60,0.3)');
        glow.addColorStop(1, 'rgba(251,146,60,0)');
        ctx.fillStyle = glow;
        ctx.fillRect(ex - 10, r.y + 4, 20, r.h - 8);
      }
    }

    // Fan slices (edge-on): intake fan + middle fan for dual towers
    const fanSlices: Array<[number, number]> = dual
      ? [
          [0.0, 0.13],
          [0.46, 0.55],
        ]
      : [[0.02, 0.25]];
    for (const [s0, s1] of fanSlices) {
      const xa = Math.min(sxAt(s0), sxAt(s1));
      const xb = Math.max(sxAt(s0), sxAt(s1));
      rr(ctx, xa, r.y + 3, xb - xa, r.h - 6, 2.5);
      ctx.fillStyle = 'rgba(4,10,22,0.72)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(56,189,248,0.35)';
      ctx.lineWidth = 1;
      ctx.stroke();
      // motion streak lines
      ctx.save();
      rr(ctx, xa, r.y + 3, xb - xa, r.h - 6, 2.5);
      ctx.clip();
      const phase = (time * (0.35 + 0.5 * 0.7)) % 1;
      for (let k = 0; k < 5; k++) {
        const ly = r.y + 8 + ((r.h - 16) * ((k + phase) / 5));
        ctx.strokeStyle = 'rgba(125,211,252,0.22)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(xa + 2, ly);
        ctx.lineTo(xb - 2, ly);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Flow chevrons: cool (intake) → warm (exhaust)
    const chevS = dual ? [0.065, 0.505, 0.935] : [0.12, 0.58, 0.915];
    const chevColors = ['#22d3ee', '#fbbf24', '#fb923c'];
    for (let i = 0; i < chevS.length; i++) {
      const cx = sxAt(chevS[i]);
      const pulse = 0.65 + 0.3 * Math.sin(time * 3 + i * 1.3);
      drawChevron(ctx, cx, r.y + r.h / 2, dir, 0, Math.max(10, r.h * 0.085), chevColors[i], pulse);
    }

    ctx.restore();
    ctx.restore();
  }
}

function geoIsAir(geo: Geometry): geo is Geometry & { cooler: Extract<Geometry['cooler'], { kind: 'air' }> } {
  return geo.cooler.kind === 'air';
}

function drawAioTubes(ctx: CanvasRenderingContext2D, l: CanvasLayout, scene: RenderScene): void {
  if (scene.geo.cooler.kind !== 'aio') return;
  const pump = pxRect(l, scene.geo.cooler.pump.rect);
  const pc = { x: pump.x + pump.w / 2, y: pump.y + pump.h / 2 };

  // Silicone tubes from pump to radiator
  if (scene.geo.radiator) {
    const rad = pxRect(l, scene.geo.radiator.rect);
    const rc = { x: rad.x + rad.w / 2, y: rad.y + rad.h / 2 };
    const vx = rc.x - pc.x;
    const vy = rc.y - pc.y;
    const len = Math.hypot(vx, vy) || 1;
    const ux = vx / len;
    const uy = vy / len;
    const perpX = -uy;
    const perpY = ux;
    const start = { x: pc.x + ux * pump.w * 0.34, y: pc.y + uy * pump.h * 0.34 };
    // End points sit inside the radiator plate, offset along its long axis
    const horizontalRad = rad.w >= rad.h;
    const longOff = horizontalRad ? rad.w * 0.2 : rad.h * 0.2;
    const endBase = {
      x: rc.x - ux * (horizontalRad ? rad.h * 0.1 : rad.w * 0.1),
      y: rc.y - uy * (horizontalRad ? rad.h * 0.1 : rad.w * 0.1),
    };
    for (const sgn of [-1, 1]) {
      const off = sgn * Math.min(pump.w, pump.h) * 0.16;
      const s = { x: start.x + perpX * off, y: start.y + perpY * off };
      const e = horizontalRad
        ? { x: endBase.x + longOff * sgn, y: endBase.y }
        : { x: endBase.x, y: endBase.y + longOff * sgn };
      const c1 = { x: s.x + ux * len * 0.42 + perpX * sgn * 16, y: s.y + uy * len * 0.42 + perpY * sgn * 16 };
      const c2 = { x: e.x - ux * len * 0.25 + perpX * sgn * 10, y: e.y - uy * len * 0.25 + perpY * sgn * 10 };
      ctx.save();
      ctx.lineCap = 'round';
      const strokeTube = (color: string, width: number): void => {
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.beginPath();
        ctx.moveTo(s.x, s.y);
        ctx.bezierCurveTo(c1.x, c1.y, c2.x, c2.y, e.x, e.y);
        ctx.stroke();
      };
      strokeTube('#0f1b30', Math.max(5, pump.w * 0.085));
      strokeTube('#33465f', Math.max(3, pump.w * 0.055));
      strokeTube('rgba(203,213,225,0.3)', Math.max(1, pump.w * 0.014));
      ctx.restore();
    }
  }
}

function drawAioPump(ctx: CanvasRenderingContext2D, l: CanvasLayout, scene: RenderScene): void {
  if (scene.geo.cooler.kind !== 'aio') return;
  const pump = pxRect(l, scene.geo.cooler.pump.rect);
  const pc = { x: pump.x + pump.w / 2, y: pump.y + pump.h / 2 };

  // Pump block (drawn above the fans so it stays readable in compact cases)
  ctx.save();
  ctx.shadowColor = 'rgba(167,139,250,0.5)';
  ctx.shadowBlur = 18;
  rr(ctx, pump.x, pump.y, pump.w, pump.h, Math.min(14, pump.w * 0.26));
  const g = ctx.createLinearGradient(pump.x, pump.y, pump.x + pump.w, pump.y + pump.h);
  g.addColorStop(0, '#1b2c4b');
  g.addColorStop(1, '#0a1324');
  ctx.fillStyle = g;
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.strokeStyle = 'rgba(167,139,250,0.75)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  const ringR = Math.min(pump.w, pump.h) * 0.3;
  ctx.beginPath();
  ctx.arc(pc.x, pc.y, ringR, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(34,211,238,0.1)';
  ctx.fill();
  ctx.lineWidth = 2;
  const arcs: Array<[string, number, number]> = [
    ['#22d3ee', -0.4, 1.5],
    ['#a78bfa', 1.6, 3.6],
    ['#fb923c', 3.7, 5.6],
  ];
  for (const [c, a0, a1] of arcs) {
    ctx.beginPath();
    ctx.arc(pc.x, pc.y, ringR, a0, a1);
    ctx.strokeStyle = c;
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(pc.x, pc.y, Math.max(3, ringR * 0.26), 0, Math.PI * 2);
  ctx.fillStyle = '#e2e8f0';
  ctx.globalAlpha = 0.85;
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.restore();
}

function drawFanShape(
  ctx: CanvasRenderingContext2D,
  l: CanvasLayout,
  vis: FanVisual,
  fc: FanCalc,
  opts: { hovered: boolean; nowMs: number },
): void {
  const cx = l.caseX + vis.cx * l.scale;
  const cy = l.caseY + vis.cy * l.scale;
  const active = fc.state !== 'none';
  const color = stateColor(fc.state);
  const time = opts.nowMs / 1000;
  const hovered = opts.hovered;

  ctx.save();
  if (vis.shape === 'circle') {
    const r = vis.rx * l.scale;
    // face-on rotor
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = active ? 'rgba(7,14,28,0.72)' : 'rgba(10,17,32,0.5)';
    ctx.fill();
    ctx.lineWidth = active ? 1.8 : 1.2;
    ctx.strokeStyle = active ? color : 'rgba(100,116,139,0.6)';
    if (!active) ctx.setLineDash([4, 4]);
    ctx.stroke();
    ctx.setLineDash([]);

    if (active) {
      const seed = (hashString(vis.id) % 628) / 100;
      const angle = time * (0.5 + (fc.rpm_pct / 100) * 6.2) + seed;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(angle);
      const blades = 5;
      for (let b = 0; b < blades; b++) {
        const a0 = (b * Math.PI * 2) / blades;
        const hub = r * 0.27;
        const p0x = Math.cos(a0) * hub;
        const p0y = Math.sin(a0) * hub;
        const p1x = Math.cos(a0 + 0.58) * r * 0.88;
        const p1y = Math.sin(a0 + 0.58) * r * 0.88;
        const c1x = Math.cos(a0 + 0.06) * r * 0.74;
        const c1y = Math.sin(a0 + 0.06) * r * 0.74;
        const c2x = Math.cos(a0 + 0.74) * r * 0.56;
        const c2y = Math.sin(a0 + 0.74) * r * 0.56;
        const p2x = Math.cos(a0 + 0.36) * hub;
        const p2y = Math.sin(a0 + 0.36) * hub;
        ctx.beginPath();
        ctx.moveTo(p0x, p0y);
        ctx.quadraticCurveTo(c1x, c1y, p1x, p1y);
        ctx.quadraticCurveTo(c2x, c2y, p2x, p2y);
        ctx.closePath();
        ctx.fillStyle = color + '33';
        ctx.fill();
        ctx.strokeStyle = color + '66';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      ctx.restore();
    }

    // hub
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.27, 0, Math.PI * 2);
    ctx.fillStyle = '#0b1425';
    ctx.fill();
    ctx.strokeStyle = active ? color : 'rgba(100,116,139,0.5)';
    ctx.lineWidth = 1.3;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, Math.max(1.5, r * 0.07), 0, Math.PI * 2);
    ctx.fillStyle = active ? color : 'rgba(100,116,139,0.6)';
    ctx.fill();

    if (fc.is_radiator) {
      ctx.beginPath();
      ctx.arc(cx, cy, r + 3.2, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(167,139,250,0.8)';
      ctx.lineWidth = 1.3;
      ctx.stroke();
    }
    if (hovered) {
      ctx.beginPath();
      ctx.arc(cx, cy, r + 1.5, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.lineWidth = 1.8;
      ctx.stroke();
    }
  } else {
    // Edge-on slab fan
    const rx = vis.rx * l.scale;
    const ry = vis.ry * l.scale;
    const x = cx - rx;
    const y = cy - ry;
    const w = rx * 2;
    const h = ry * 2;
    const rad = Math.min(7, Math.min(w, h) * 0.32, 9);
    ctx.shadowColor = active ? color + '55' : 'transparent';
    ctx.shadowBlur = active ? 10 : 0;
    rr(ctx, x, y, w, h, rad);
    if (active) {
      const g = ctx.createLinearGradient(x, y, x + w, y + h);
      g.addColorStop(0, color + '30');
      g.addColorStop(0.5, 'rgba(8,16,30,0.86)');
      g.addColorStop(1, color + '22');
      ctx.fillStyle = g;
    } else {
      ctx.fillStyle = 'rgba(12,20,36,0.55)';
    }
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.strokeStyle = active ? color : 'rgba(100,116,139,0.55)';
    ctx.lineWidth = active ? 1.5 : 1.1;
    if (!active) ctx.setLineDash([4, 4]);
    ctx.stroke();
    ctx.setLineDash([]);

    if (fc.is_radiator) {
      rr(ctx, x - 2.5, y - 2.5, w + 5, h + 5, rad + 2);
      ctx.strokeStyle = 'rgba(167,139,250,0.78)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }

    if (active) {
      const d = fanFlowDirection(fc.slot.zone, fc.state, fc.slot.axis);
      const dx = Math.abs(d.x) > 0.5 ? Math.sign(d.x) : 0;
      const dy = Math.abs(d.x) > 0.5 ? 0 : Math.sign(d.y);
      const speedPhase = time * (0.6 + (fc.rpm_pct / 100) * 2.4);
      if (vis.shape === 'slab-y') {
        // top / bottom: two chevrons near the edges keep the centre label readable
        const chSize = Math.min(9, h * 0.3 + 2);
        for (let k = 0; k < 2; k++) {
          const px = x + w * (k === 0 ? 0.15 : 0.85);
          const py = cy + dy * (2 + 2 * Math.sin(speedPhase + k * 0.8));
          drawChevron(ctx, px, py, 0, dy, chSize, color, 0.55 + 0.35 * Math.sin(speedPhase + k * 1.1));
        }
      } else {
        const chSize = Math.min(9, w * 0.3 + 2);
        for (let k = 0; k < 2; k++) {
          const py = y + h * (k === 0 ? 0.15 : 0.85);
          const px = cx + dx * (2 + 2 * Math.sin(speedPhase + k * 0.8));
          drawChevron(ctx, px, py, dx, 0, chSize, color, 0.55 + 0.35 * Math.sin(speedPhase + k * 1.1));
        }
      }
    }
    if (hovered) {
      rr(ctx, x - 1.5, y - 1.5, w + 3, h + 3, rad + 1);
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.lineWidth = 1.8;
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawGlassTop(ctx: CanvasRenderingContext2D, l: CanvasLayout, scene: RenderScene): void {
  if (!scene.config.topGlass || !scene.pcCase.layout.supports_top_glass_mode) return;
  const x = l.caseX + 6;
  const w = l.caseW - 12;
  const h = Math.min(50, Math.max(30, (32 / scene.geo.heightMm) * l.scale));
  const y = l.caseY + 5;
  ctx.save();
  rr(ctx, x, y, w, h, 9);
  const g = ctx.createLinearGradient(x, y, x + w, y + h);
  g.addColorStop(0, 'rgba(125,211,252,0.2)');
  g.addColorStop(0.5, 'rgba(186,230,253,0.07)');
  g.addColorStop(1, 'rgba(125,211,252,0.16)');
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = 'rgba(125,211,252,0.6)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.save();
  rr(ctx, x, y, w, h, 9);
  ctx.clip();
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 10;
  for (let i = -1; i < 4; i++) {
    const gx = x + w * (0.14 + i * 0.26);
    ctx.beginPath();
    ctx.moveTo(gx, y + h);
    ctx.lineTo(gx + h * 0.8, y);
    ctx.stroke();
  }
  ctx.restore();
  const label = translate(scene.locale, 'canvas.glassTop');
  ctx.font = `700 10.5px ${FONT_SANS}`;
  ctx.fillStyle = 'rgba(186,230,253,0.92)';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x + w / 2, y + h / 2 + 0.5);
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Overlays: heatmap, vectors, particles
// ---------------------------------------------------------------------------

function drawHeatOverlay(ctx: CanvasRenderingContext2D, l: CanvasLayout, field: FlowField): void {
  const heat = getHeatCanvas(field);
  if (!heat) return;
  // The CFD grid can cover an exterior halo around the case (bounds extend past [0, aspect] × [0, 1]).
  const b = fieldBounds(field);
  const fx = l.caseX + b.xMin * l.scale;
  const fy = l.caseY + b.yMin * l.scale;
  const fw = (b.xMax - b.xMin) * l.scale;
  const fh = (b.yMax - b.yMin) * l.scale;
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.globalAlpha = 0.68;
  ctx.drawImage(heat, fx, fy, fw, fh);
  ctx.restore();
}

function drawVectorOverlay(ctx: CanvasRenderingContext2D, l: CanvasLayout, field: FlowField): void {
  ctx.save();
  ctx.lineCap = 'round';
  const b = fieldBounds(field);
  const domW = b.xMax - b.xMin;
  const domH = b.yMax - b.yMin;
  const step = Math.max(3, Math.round(field.rows / 9));
  for (let j = Math.floor(step / 2); j < field.rows; j += step) {
    for (let i = Math.floor(step / 2); i < field.cols; i += step) {
      const sx = b.xMin + ((i + 0.5) / field.cols) * domW;
      const sy = b.yMin + ((j + 0.5) / field.rows) * domH;
      const [vx, vy] = sampleFlow(field, sx, sy);
      const speed = Math.hypot(vx, vy);
      if (speed < 0.05) continue;
      const x0 = l.caseX + sx * l.scale;
      const y0 = l.caseY + sy * l.scale;
      const len = Math.min(0.065, Math.max(0.016, speed * 0.04)) * l.scale;
      const nx = vx / speed;
      const ny = vy / speed;
      const x1 = x0 + nx * len;
      const y1 = y0 + ny * len;
      const alpha = Math.min(0.82, 0.28 + speed * 0.45);
      ctx.strokeStyle = `rgba(186,230,253,${alpha})`;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      const ang = Math.atan2(ny, nx);
      const head = Math.min(6, len * 0.55);
      ctx.moveTo(x1 - Math.cos(ang - 0.52) * head, y1 - Math.sin(ang - 0.52) * head);
      ctx.lineTo(x1, y1);
      ctx.lineTo(x1 - Math.cos(ang + 0.52) * head, y1 - Math.sin(ang + 0.52) * head);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawParticleStreak(
  ctx: CanvasRenderingContext2D,
  x: number, y: number, px: number, py: number,
  heat: number, size: number, alpha = 1,
): void {
  const dx=px-x,dy=py-y,d2=dx*dx+dy*dy;
  if(d2>42*42){
    const scale=42/Math.sqrt(d2);
    px=x+dx*scale;
    py=y+dy*scale;
  }
  const [r, g, b] = heatColor(heat);
  ctx.strokeStyle = `rgba(${r},${g},${b},${0.16 * alpha})`;
  ctx.lineWidth = size * 3.1;
  ctx.beginPath();
  ctx.moveTo(px, py);
  ctx.lineTo(x, y);
  ctx.stroke();
  ctx.strokeStyle = `rgba(${r},${g},${b},${0.9 * alpha})`;
  ctx.lineWidth = size;
  ctx.stroke();
}

/** Project the flow inside the PSU enclosure; heat enters the case model only at the outlet. */
function drawPsuInternalAirflow(
  ctx: CanvasRenderingContext2D,
  intake: Point,
  bend: Point,
  exhaust: Point,
  height: number,
  elapsed: number,
  warmth: number,
): void {
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';
  const phase = elapsed * (0.72 + warmth * 0.44);
  const count = Math.ceil(5 + warmth * 4);
  const spread = Math.min(16, height * 0.22);
  for (let i = 0; i < count; i++) {
    const t = (phase + i * 0.618) % 1;
    const tail = Math.max(0, t - 0.12);
    const lane = ((i * 0.37) % 1 - 0.5) * spread;
    const headBlend = 2 * t * (1 - t);
    const tailBlend = 2 * tail * (1 - tail);
    const x = (1 - t) ** 2 * intake.x + headBlend * (bend.x + lane) + t ** 2 * exhaust.x;
    const y = (1 - t) ** 2 * intake.y + headBlend * (bend.y - lane) + t ** 2 * exhaust.y;
    const px = (1 - tail) ** 2 * intake.x + tailBlend * (bend.x + lane) + tail ** 2 * exhaust.x;
    const py = (1 - tail) ** 2 * intake.y + tailBlend * (bend.y - lane) + tail ** 2 * exhaust.y;
    drawParticleStreak(ctx, x, y, px, py, 0.08 + (0.58 + warmth * 0.23) * t, 1.25 + warmth * 0.35);
  }
}

function drawParticles(ctx: CanvasRenderingContext2D, l: CanvasLayout, sim: AirflowSimulation, scene: RenderScene): void {
  // Clipped to the canvas backdrop by the caller so tracers can also be seen in the exterior CFD halo.
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';
  for (const p of sim.particles) {
    if (!p.alive) continue;
    const x = l.caseX + p.x * l.scale;
    const y = l.caseY + p.y * l.scale;
    const px = l.caseX + (p.trail?.x??p.px) * l.scale;
    const py = l.caseY + (p.trail?.y??p.py) * l.scale;
    drawParticleStreak(ctx, x, y, px, py, p.heat, p.size);
  }

  // Rear-venting PSUs have their own exhaust path, outside the main chamber's
  // simulated slice. Start at the projected grille and fade into the rear margin.
  if (!sim.field?.solid && !scene.geo.psu.heatRegion && scene.thermal.psu_heat_w > 0) {
    const { exhaust, rect } = scene.geo.psu;
    const strength = Math.min(1, scene.thermal.psu_heat_w / 80);
    const startX = l.caseX + exhaust.x * l.scale;
    const startY = l.caseY + exhaust.y * l.scale;
    const distance = startX - 4;
    const spread = Math.min(15, rect.h * l.scale * 0.18);
    const count = Math.ceil(2 + strength * 12);
    for (let i = 0; i < count; i++) {
      const t = (sim.elapsed * (0.73 + strength * 0.43) + i * 0.618) % 1;
      const tail = Math.max(0, t - 0.12);
      const drift = ((i * 0.37) % 1 - 0.5) * spread;
      const y = startY + drift * (1 + t) - 9 * t * t;
      const py = startY + drift * (1 + tail) - 9 * tail * tail;
      drawParticleStreak(ctx, startX - distance * t, y, startX - distance * tail, py,
        0.50 + strength * 0.27 - t * 0.16, 1.05 + strength * 0.6, (1 - t) * (0.55 + strength * 0.4));
    }
  }
  ctx.restore();
}

function drawFanHighlights(
  ctx: CanvasRenderingContext2D,
  l: CanvasLayout,
  geo: Geometry,
  selectedFanId: string | null,
  hovered: HitTarget,
): void {
  const draw = (id: string, strong: boolean): void => {
    const vis = geo.fans.find((f) => f.id === id);
    if (!vis || vis.disabled) return;
    const cx = l.caseX + vis.cx * l.scale;
    const cy = l.caseY + vis.cy * l.scale;
    ctx.save();
    ctx.strokeStyle = strong ? '#f8fafc' : 'rgba(255,255,255,0.6)';
    ctx.lineWidth = strong ? 2.2 : 1.4;
    ctx.shadowColor = strong ? 'rgba(255,255,255,0.55)' : 'transparent';
    ctx.shadowBlur = strong ? 10 : 0;
    if (vis.shape === 'circle') {
      ctx.beginPath();
      ctx.arc(cx, cy, vis.rx * l.scale + 5.5, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      const rx = vis.rx * l.scale + 4.5;
      const ry = vis.ry * l.scale + 4.5;
      rr(ctx, cx - rx, cy - ry, rx * 2, ry * 2, 9);
      ctx.stroke();
    }
    ctx.restore();
  };
  if (hovered && hovered.type === 'fan' && hovered.id !== selectedFanId) draw(hovered.id, false);
  if (selectedFanId) draw(selectedFanId, true);
}

// ---------------------------------------------------------------------------
// Labels & badges
// ---------------------------------------------------------------------------

function drawFanLabels(
  ctx: CanvasRenderingContext2D,
  l: CanvasLayout,
  scene: RenderScene,
  vis: FanVisual,
  fc: FanCalc,
): void {
  if (fc.disabled) return;
  const cx = l.caseX + vis.cx * l.scale;
  const cy = l.caseY + vis.cy * l.scale;
  const active = fc.state !== 'none';
  const color = stateColor(fc.state);
  const name = fanLabel(scene.locale, fc.slot);
  const compact = l.scale < 390;
  const nameFont = `600 ${compact ? 9 : 10}px ${FONT_SANS}`;
  const statFont = `700 ${compact ? 8.5 : 9.5}px ${FONT_MONO}`;

  let status = '';
  if (active) {
    const d = fanFlowDirection(fc.slot.zone, fc.state, fc.slot.axis);
    const arrow = Math.abs(d.x) > 0.9 && d.y > 0.15 ? '↘' : Math.abs(d.x) > 0.9 && d.y < -0.15 ? '↗' : Math.abs(d.x) >= Math.abs(d.y) ? (d.x > 0 ? '→' : '←') : d.y > 0 ? '↓' : '↑';
    status = `${arrow} ${Math.round(fc.rpm_pct)}%`;
  }

  ctx.save();
  if(scene.labels===false){
    ctx.fillStyle='#04101ed9';
    ctx.beginPath();ctx.arc(cx,cy,10,0,Math.PI*2);ctx.fill();
    ctx.textBaseline='middle';ctx.textAlign='center';
    ctx.fillStyle=active?color:'#94a3b8';ctx.font='bold 14px '+FONT_SANS;
    ctx.fillText(status[0]||'+',cx,cy);
    ctx.restore();return;
  }
  ctx.textBaseline = 'middle';
  if (vis.shape === 'circle') {
    // Skip labels that would sit inside the AIO pump block (compact cases) to avoid clutter.
    if (scene.geo.cooler.kind === 'aio') {
      const pr = pxRect(l, scene.geo.cooler.pump.rect);
      if (cx > pr.x && cx < pr.x + pr.w && cy > pr.y && cy < pr.y + pr.h) {
        ctx.restore();
        return;
      }
    }
    const r = vis.rx * l.scale;
    ctx.textAlign = 'center';
    if (!active) {
      ctx.font = nameFont;
      ctx.fillStyle = 'rgba(148,163,184,0.85)';
      ctx.fillText(name, cx, cy);
    } else if (r < 27) {
      ctx.font = statFont;
      ctx.fillStyle = color;
      ctx.fillText(`${Math.round(fc.rpm_pct)}%`, cx, cy);
    } else {
      ctx.font = nameFont;
      ctx.fillStyle = 'rgba(226,232,240,0.95)';
      ctx.fillText(name, cx, cy - 6);
      ctx.font = statFont;
      ctx.fillStyle = color;
      ctx.fillText(status, cx, cy + 7);
    }
    if (fc.is_radiator) {
      ctx.font = `700 7.5px ${FONT_MONO}`;
      ctx.fillStyle = 'rgba(196,181,253,0.95)';
      ctx.fillText(translate(scene.locale, 'canvas.aio'), cx, cy - r + 11);
    }
  } else if (vis.shape === 'slab-y') {
    // top / bottom slab: label inside the pill
    ctx.textAlign = 'center';
    const w = vis.rx * l.scale * 2;
    if (w < 44) {
      ctx.font = statFont;
      ctx.fillStyle = active ? color : 'rgba(148,163,184,0.75)';
      ctx.fillText(active ? `${Math.round(fc.rpm_pct)}%` : '—', cx, cy);
    } else if (!active) {
      ctx.font = nameFont;
      ctx.fillStyle = 'rgba(148,163,184,0.8)';
      ctx.fillText(name, cx, cy);
    } else {
      ctx.font = nameFont;
      ctx.fillStyle = 'rgba(241,245,249,0.96)';
      ctx.fillText(name, cx, cy - (compact ? 5 : 6));
      ctx.font = statFont;
      ctx.fillStyle = color;
      ctx.fillText(status, cx, cy + (compact ? 5.5 : 6.5));
    }
  } else {
    // vertical slab (front / rear): one-line pill beside the fan
    ctx.font = `600 ${compact ? 9 : 9.5}px ${FONT_SANS}`;
    const arrow = active ? status.split(' ')[0] : '';
    const pct = active ? `${Math.round(fc.rpm_pct)}%` : translate(scene.locale, 'fanState.none');
    const text = `${name} ${arrow}${pct}`.replace('  ', ' ');
    const textW = ctx.measureText(text).width;
    const padX = 6;
    const pillW = textW + padX * 2;
    const pillH = 20;
    const isFront = fc.slot.zone === 'front';
    const px = isFront ? cx - vis.rx * l.scale - 6 - pillW : cx + vis.rx * l.scale + 6;
    const py = cy - pillH / 2;
    ctx.fillStyle = 'rgba(4,9,20,0.82)';
    rr(ctx, px, py, pillW, pillH, 6);
    ctx.fill();
    ctx.strokeStyle = active ? color + '66' : 'rgba(100,116,139,0.4)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.textAlign = 'left';
    ctx.fillStyle = active ? 'rgba(241,245,249,0.95)' : 'rgba(148,163,184,0.85)';
    ctx.fillText(text, px + padX, cy + 0.5);
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Centre-of-case CPU / GPU temperature HUD
// ---------------------------------------------------------------------------

export interface TempHudLayout {
  x: number;
  y: number;
  w: number;
  h: number;
  /** Exact centre of the case rectangle. */
  cx: number;
  cy: number;
  fontPx: number;
  padX: number;
  dividerGap: number;
  /** Width of each half; equal halves put the divider right on the case centre. */
  cellW: number;
}

/**
 * Pure layout helper for the CPU/GPU temperature HUD drawn in the band ABOVE the case.
 * `cpuEntryW` / `gpuEntryW` are measured entry widths (dot + gap + text, in px) at `fontPx`.
 * The HUD is centred horizontally over the case, sits fully above the case rectangle (inside the
 * top band) and shrinks (via `cellW`) so it never spills outside narrow canvases.
 */
export function tempHudLayout(l: CanvasLayout, cpuEntryW: number, gpuEntryW: number, fontPx: number): TempHudLayout {
  const padX = Math.round(fontPx * 0.65);
  const dividerGap = Math.round(fontPx * 0.3);
  const widest = Math.max(cpuEntryW, gpuEntryW);
  const maxW = Math.max(96, l.caseW - 16);
  const wantedHalf = widest + padX * 2 + dividerGap;
  const cellW = Math.max(32, Math.min(maxW / 2, Math.ceil(wantedHalf)));
  const w = cellW * 2;
  const h = Math.round(fontPx * 2.15);
  const cx = l.caseX + l.caseW / 2;
  const cy = CANVAS_HUD_TOP + h / 2;
  return { x: cx - w / 2, y: CANVAS_HUD_TOP, w, h, cx, cy, fontPx, padX, dividerGap, cellW };
}

function drawTempHud(ctx: CanvasRenderingContext2D, l: CanvasLayout, scene: RenderScene): void {
  const { thermal, cpu, gpu } = scene;
  const cpuText = `CPU ${thermal.cpu_temp_c.toFixed(1)}°C`;
  const gpuText = `GPU ${thermal.gpu_temp_c.toFixed(1)}°C`;
  const formatDelta=(v=0)=>v?(v<0?' ↓':' ↑')+Math.abs(v).toFixed(1):'';
  const cpuDelta=formatDelta(scene.delta?.cpu),gpuDelta=formatDelta(scene.delta?.gpu);
  const cpuAccent = tempAccent(thermal.cpu_temp_c, cpu.thermal_spec.tj_max_c);
  const gpuAccent = tempAccent(thermal.gpu_temp_c, gpu.thermal_spec.tj_max_c);
  const cpuDot = cpuAccent === '#e2e8f0' ? COL.intake : cpuAccent;
  const gpuDot = gpuAccent === '#e2e8f0' ? COL.exhaust : gpuAccent;

  // Largest readable size that fits the case width (narrow phones shrink a step or two).
  const maxFont = 19;
  let fontPx = maxFont;
  let entryCpu = 0;
  let entryGpu = 0;
  let hud = tempHudLayout(l, 0, 0, fontPx);
  for (; fontPx >= 10; fontPx -= 1) {
    ctx.font = `800 ${fontPx}px ${FONT_MONO}`;
    const dotR = Math.max(2.2, fontPx * 0.16);
    const dotGap = Math.round(fontPx * 0.42);
    entryCpu = dotR * 2 + dotGap + ctx.measureText(cpuText+cpuDelta).width;
    entryGpu = dotR * 2 + dotGap + ctx.measureText(gpuText+gpuDelta).width;
    hud = tempHudLayout(l, entryCpu, entryGpu, fontPx);
    if (Math.max(entryCpu, entryGpu) + hud.padX * 2 + hud.dividerGap <= hud.cellW + 0.01) break;
  }
  fontPx = Math.max(10, fontPx);
  const dotR = Math.max(2.2, fontPx * 0.16);
  const dotGap = Math.round(fontPx * 0.42);
  const radius = Math.min(hud.h * 0.32, 18);

  ctx.save();
  // Dark glass panel with a soft drop shadow
  ctx.shadowColor = 'rgba(0,0,0,0.6)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 5;
  rr(ctx, hud.x, hud.y, hud.w, hud.h, radius);
  const bg = ctx.createLinearGradient(0, hud.y, 0, hud.y + hud.h);
  bg.addColorStop(0, 'rgba(12,24,44,0.94)');
  bg.addColorStop(1, 'rgba(4,9,20,0.94)');
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  ctx.strokeStyle = 'rgba(125,211,252,0.55)';
  ctx.lineWidth = 1.3;
  ctx.stroke();

  // Divider exactly on the case centre line
  ctx.strokeStyle = 'rgba(148,163,184,0.3)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(Math.round(hud.cx) + 0.5, hud.y + 7);
  ctx.lineTo(Math.round(hud.cx) + 0.5, hud.y + hud.h - 7);
  ctx.stroke();

  const drawEntry = (text: string, change:string, entryW: number, centerX: number, textColor: string, dotColor: string): void => {
    const left = centerX - entryW / 2;
    ctx.beginPath();
    ctx.arc(left + dotR, hud.cy + 0.5, dotR, 0, Math.PI * 2);
    ctx.fillStyle = dotColor;
    ctx.fill();
    ctx.font = `800 ${fontPx}px ${FONT_MONO}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = textColor;
    const x=left+dotR*2+dotGap;
    ctx.save();
    ctx.translate(centerX,hud.cy+.5);
    ctx.scale(Math.min(1,(hud.cellW-6)/entryW),1);
    ctx.fillText(text,x-centerX,0);
    ctx.fillStyle=change.includes('↓')?'#34d399':'#fb7185';
    ctx.fillText(change,x-centerX+ctx.measureText(text).width,0);
    ctx.restore();
  };
  // Each label + value is centred in its own half (left = CPU, right = GPU).
  drawEntry(cpuText,cpuDelta, entryCpu, hud.cx - hud.cellW / 2, cpuAccent, cpuDot);
  drawEntry(gpuText,gpuDelta, entryGpu, hud.cx + hud.cellW / 2, gpuAccent, gpuDot);
  ctx.restore();
}

/**
 * While an AIO radiator is being dragged, outline every legal mount zone, highlight the zone
 * under the pointer and show a zone label so it is obvious where the radiator will land.
 */
function drawRadiatorDragHints(ctx: CanvasRenderingContext2D, l: CanvasLayout, scene: RenderScene): void {
  if (!scene.draggingRadiator || scene.geo.cooler.kind !== 'aio') return;
  const { radiatorTargets, dragTargetZone, config, locale } = scene;
  for (const t of radiatorTargets) {
    const r = pxRect(l, t.rect);
    const isTarget = t.zone === dragTargetZone;
    const isCurrent = t.zone === config.aioZone;
    const highlight = isTarget && !isCurrent;
    ctx.save();
    rr(ctx, r.x, r.y, r.w, r.h, 10);
    if (highlight) {
      ctx.fillStyle = 'rgba(167,139,250,0.2)';
      ctx.fill();
      ctx.setLineDash([]);
      ctx.strokeStyle = 'rgba(196,181,253,0.95)';
      ctx.lineWidth = 2.2;
      ctx.shadowColor = 'rgba(167,139,250,0.65)';
      ctx.shadowBlur = 14;
    } else if (isTarget && isCurrent) {
      ctx.fillStyle = 'rgba(148,163,184,0.08)';
      ctx.fill();
      ctx.setLineDash([6, 5]);
      ctx.strokeStyle = 'rgba(203,213,225,0.8)';
      ctx.lineWidth = 1.6;
    } else {
      ctx.fillStyle = 'rgba(167,139,250,0.05)';
      ctx.fill();
      ctx.setLineDash([5, 5]);
      ctx.strokeStyle = isCurrent ? 'rgba(167,139,250,0.32)' : 'rgba(167,139,250,0.62)';
      ctx.lineWidth = 1.4;
    }
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    const label = translate(locale, 'zone.' + t.zone);
    const pillH = highlight ? 24 : 20;
    const pillY = Math.max(l.caseY + 4, Math.min(l.caseY + l.caseH - pillH - 4, r.y + r.h / 2 - pillH / 2));
    drawPill(ctx, r.x + r.w / 2, pillY, label, {
      align: 'center',
      bg: highlight ? 'rgba(76,29,149,0.95)' : 'rgba(4,9,20,0.86)',
      border: highlight ? 'rgba(196,181,253,0.95)' : 'rgba(167,139,250,0.45)',
      color: highlight ? '#f5f3ff' : 'rgba(221,214,254,0.9)',
      font: `700 ${highlight ? 12 : 10.5}px ${FONT_SANS}`,
      h: pillH,
    });
    ctx.restore();
  }
  // Short instruction near the bottom of the case while dragging.
  const hint =
    dragTargetZone && dragTargetZone !== config.aioZone
      ? translate(locale, 'aio.dragDrop', { zone: translate(locale, 'zone.' + dragTargetZone) })
      : translate(locale, 'aio.dragCurrent');
  drawPill(ctx, l.caseX + l.caseW / 2, l.caseY + l.caseH - 30, hint, {
    align: 'center',
    bg: 'rgba(4,9,20,0.9)',
    border: 'rgba(148,163,184,0.4)',
    color: 'rgba(226,232,240,0.92)',
    font: `600 10.5px ${FONT_SANS}`,
    h: 21,
  });
}

// ---------------------------------------------------------------------------
// External exhaust recirculation arrows (visual hint only — numbers come from the thermal model)
// ---------------------------------------------------------------------------

interface VentAnchor {
  x: number;
  y: number;
  nx: number;
  ny: number;
}

function ventAnchor(l: CanvasLayout, vis: FanVisual): VentAnchor {
  const cx = l.caseX + vis.cx * l.scale;
  const cy = l.caseY + vis.cy * l.scale;
  const rx = vis.rx * l.scale;
  const ry = vis.ry * l.scale;
  if (vis.zone === 'top') return { x: cx, y: cy - ry, nx: 0, ny: -1 };
  if (vis.zone === 'bottom') return { x: cx, y: cy + ry, nx: 0, ny: 1 };
  if (vis.zone === 'rear') return { x: cx - rx, y: cy, nx: -1, ny: 0 };
  return { x: cx + rx, y: cy, nx: 1, ny: 0 }; // front / side / angled vents exit toward +x
}

/**
 * Draws animated dashed loops outside the case from each strong exhaust vent to the nearby intake
 * vent that breathes it back in (thermal.exhaust_recirc_pairs). Pure overlay: it never changes any
 * simulated value.
 */
function drawExhaustRecircArrows(ctx: CanvasRenderingContext2D, l: CanvasLayout, scene: RenderScene, nowMs: number): void {
  const outlet=scene.thermal.bracket;
  const edge={x:l.caseX,y:l.caseY+outlet.y*l.scale,nx:-1,ny:0};
  if(scene.showVectors && outlet.cfm>0.01){
    ctx.save();
    ctx.translate(edge.x,edge.y);
    const len=Math.min(CANVAS_PAD-3,16+outlet.cfm*0.55);
    const grad=ctx.createLinearGradient(-len,0,24,0);
    grad.addColorStop(0,'#ff645000');grad.addColorStop(0.5,'#ff643fba');grad.addColorStop(1,'#ff9d5800');
    ctx.fillStyle=grad;ctx.fillRect(-len,-7,len+24,14);
    ctx.strokeStyle='#ffac78';ctx.lineWidth=2;
    ctx.beginPath();ctx.moveTo(18,0);ctx.lineTo(-len+2,0);ctx.lineTo(-len+8,-5);
    ctx.moveTo(-len+2,0);ctx.lineTo(-len+8,5);ctx.stroke();
    ctx.restore();
  }
  const pairs = scene.thermal.exhaust_recirc_pairs.filter((p) => p.intake_rise_c >= 0.15).slice(0, 3);
  if (pairs.length === 0) return;
  const dashShift = -((nowMs / 26) % 12);
  const margin = CANVAS_PAD - 6;

  for (const pair of pairs) {
    const ex = scene.geo.fans.find((f) => f.id === pair.exhaust_slot_id);
    const im = scene.geo.fans.find((f) => f.id === pair.intake_slot_id);
    if ((!ex && pair.exhaust_slot_id!=='GPU PCIe') || !im) continue;
    const a = ex?ventAnchor(l,ex):edge;
    const zone=ex?.zone??'rear';
    const b = ventAnchor(l, im);
    const strength = Math.min(1, Math.max(0.25, pair.intake_rise_c / 2.2));
    const color = pair.intake_rise_c >= 2.5 ? '#f87171' : '#fb923c';
    const alpha = 0.84 + 0.15 * strength;
    const lineWidth = 2.1 + 1.1 * strength;
    let apex = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    let labelAboveCase = false;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.shadowColor = pair.intake_rise_c >= 2.5 ? 'rgba(248,113,113,0.5)' : 'rgba(251,146,60,0.5)';
    ctx.shadowBlur = 8;
    ctx.globalAlpha = alpha;

    if (zone === im.zone) {
      // Same-panel loop: cubic Bezier bulging outward from the panel edge.
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy) || 1;
      const bulge = 12 + Math.min(8, dist * 0.035);
      const c1 = { x: a.x + a.nx * bulge + dx * 0.14, y: a.y + a.ny * bulge + dy * 0.14 };
      const c2 = { x: b.x + b.nx * bulge - dx * 0.14, y: b.y + b.ny * bulge - dy * 0.14 };
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.bezierCurveTo(c1.x, c1.y, c2.x, c2.y, b.x, b.y);
      ctx.setLineDash([7, 5]);
      ctx.lineDashOffset = dashShift;
      ctx.lineWidth = lineWidth;
      ctx.stroke();
      ctx.setLineDash([]);
      apex = {
        x: 0.125 * a.x + 0.375 * c1.x + 0.375 * c2.x + 0.125 * b.x,
        y: 0.125 * a.y + 0.375 * c1.y + 0.375 * c2.y + 0.125 * b.y,
      };
      labelAboveCase = zone === 'top';
    } else {
      // Corner loop: route around the shared outside corner of the two panels with a rounded bend.
      const rightSide = zone === 'front' || im.zone === 'front';
      const topSide = zone === 'top' || im.zone === 'top';
      const corner = {
        x: l.caseX + (rightSide ? l.caseW : 0) + (rightSide ? margin : -margin),
        y: l.caseY + (topSide ? 0 : l.caseH) + (topSide ? -margin : margin),
      };
      const towardCorner = (from: VentAnchor, d: number): { x: number; y: number } => {
        const vx = corner.x - from.x;
        const vy = corner.y - from.y;
        const len = Math.hypot(vx, vy) || 1;
        return { x: corner.x - (vx / len) * d, y: corner.y - (vy / len) * d };
      };
      const r = 13;
      const k1 = towardCorner(a, r);
      const k2 = towardCorner(b, r);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(k1.x, k1.y);
      ctx.quadraticCurveTo(corner.x, corner.y, k2.x, k2.y);
      ctx.lineTo(b.x, b.y);
      ctx.setLineDash([7, 5]);
      ctx.lineDashOffset = dashShift;
      ctx.lineWidth = lineWidth;
      ctx.stroke();
      ctx.setLineDash([]);
      apex = { x: corner.x, y: corner.y };
      labelAboveCase = topSide;
    }

    // Arrowhead at the intake vent, pointing back into the case (towards the intake fan).
    const inx = -b.nx;
    const iny = -b.ny;
    const tip = { x: b.x + inx * 3, y: b.y + iny * 3 };
    const base = { x: b.x - inx * 4, y: b.y - iny * 4 };
    const hw = 4.2 + strength * 1.7;
    ctx.beginPath();
    ctx.moveTo(tip.x, tip.y);
    ctx.lineTo(base.x - iny * hw, base.y + inx * hw);
    ctx.lineTo(base.x + iny * hw, base.y - inx * hw);
    ctx.closePath();
    ctx.fill();
    // Small puff dot at the exhaust outlet.
    ctx.beginPath();
    ctx.arc(a.x + a.nx * 2, a.y + a.ny * 2, 2 + strength, 0, Math.PI * 2);
    ctx.fill();

    // Temperature label for loops that run in the gap above the case (below the HUD).
    if (labelAboveCase) {
      const label = translate(scene.locale, 'canvas.recircArc', { delta: pair.intake_rise_c.toFixed(1) });
      const pillH = 17;
      const pillY = Math.max(CANVAS_HUD_TOP + 43, apex.y - 13 - pillH / 2);
      drawPill(ctx, Math.min(l.caseX + l.caseW - 36, Math.max(l.caseX + 36, apex.x)), pillY, label, {
        align: 'center',
        bg: 'rgba(40,16,4,0.92)',
        border: 'rgba(251,146,60,0.65)',
        color: '#fed7aa',
        font: `700 10px ${FONT_SANS}`,
        padX: 6,
        h: pillH,
      });
    }
    ctx.restore();
  }
}

function drawBadges(ctx: CanvasRenderingContext2D, l: CanvasLayout, scene: RenderScene): void {
  const { geo, cpu, gpu, locale } = scene;
  ctx.save();

  // --- CPU + GPU temperatures: one prominent HUD in the centre of the case ---
  drawTempHud(ctx, l, scene);

  // Vertical GPU tag
  const gRect = pxRect(l, geo.gpu.rect);
  if (geo.gpu.vertical) {
    const tag = translate(locale, 'canvas.verticalGpu');
    drawPill(ctx, gRect.x + gRect.w / 2, gRect.y + 8, tag, {
      align: 'center',
      border: 'rgba(167,139,250,0.6)',
      color: 'rgba(221,214,254,0.95)',
      font: `700 9.5px ${FONT_SANS}`,
      h: 19,
    });
  }

  // Subtle hardware names on the components
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.font = `700 9px ${FONT_MONO}`;
  if (!geo.gpu.vertical && gRect.h > 34) {
    ctx.fillStyle = 'rgba(226,232,240,0.52)';
    if(!scene.minimal)ctx.fillText(shortName(gpu.name, gpu.brand).toUpperCase(), gRect.x + 12, gRect.y + 11, Math.max(20, gRect.w - 24));
  }
  if (geo.cooler.kind === 'air') {
    const cr = pxRect(l, geo.cooler.rect);
    const cpuShort = shortName(cpu.name, cpu.brand).toUpperCase();
    ctx.font = `700 8.5px ${FONT_MONO}`;
    ctx.fillStyle = 'rgba(148,163,184,0.72)';
    const label = `${translate(locale, 'field.cooler').toUpperCase()} · ${cpuShort}`;
    if(!scene.minimal)ctx.fillText(label, cr.x + 2, Math.min(l.caseY + l.caseH - 8, cr.y + cr.h + 13), cr.w + 80);
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Main scene painter
// ---------------------------------------------------------------------------

export function drawScene(
  ctx: CanvasRenderingContext2D,
  l: CanvasLayout,
  scene: RenderScene,
  sim: AirflowSimulation,
  nowMs: number,
): void {
  const { geo, thermal } = scene;
  ctx.clearRect(0, 0, l.cssW, l.cssH);

  // Canvas backdrop
  ctx.save();
  rr(ctx, 0, 0, l.cssW, l.cssH, 18);
  const bg = ctx.createLinearGradient(0, 0, 0, l.cssH);
  bg.addColorStop(0, '#071120');
  bg.addColorStop(1, '#040912');
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.restore();

  // Case body
  ctx.save();
  ctx.shadowColor = 'rgba(34,211,238,0.22)';
  ctx.shadowBlur = 26;
  rr(ctx, l.caseX, l.caseY, l.caseW, l.caseH, 14);
  const caseGrad = ctx.createLinearGradient(l.caseX, l.caseY, l.caseX + l.caseW * 0.4, l.caseY + l.caseH);
  caseGrad.addColorStop(0, '#0c1729');
  caseGrad.addColorStop(0.55, '#081120');
  caseGrad.addColorStop(1, '#060c17');
  ctx.fillStyle = caseGrad;
  ctx.fill();
  ctx.restore();

  // Blueprint grid + interior clip
  ctx.save();
  rr(ctx, l.caseX, l.caseY, l.caseW, l.caseH, 14);
  ctx.clip();
  ctx.strokeStyle = 'rgba(148,163,184,0.05)';
  ctx.lineWidth = 1;
  const gridStep = 0.1 * l.scale;
  for (let x = l.caseX + gridStep; x < l.caseX + l.caseW; x += gridStep) {
    ctx.beginPath();
    ctx.moveTo(x + 0.5, l.caseY);
    ctx.lineTo(x + 0.5, l.caseY + l.caseH);
    ctx.stroke();
  }
  for (let y = l.caseY + gridStep; y < l.caseY + l.caseH; y += gridStep) {
    ctx.beginPath();
    ctx.moveTo(l.caseX, y + 0.5);
    ctx.lineTo(l.caseX + l.caseW, y + 0.5);
    ctx.stroke();
  }

  // Internal layout
  drawPsuShroud(ctx, l, geo);
  drawMotherboard(ctx, l, geo);
  drawRadiatorPlate(ctx, l, geo);
  if (geo.cooler.kind === 'aio') drawAioTubes(ctx, l, scene);
  drawGpu(ctx, l, scene, nowMs);
  if (geo.cooler.kind === 'air') drawAirCooler(ctx, l, scene, nowMs);

  // Case fans
  const fcById = new Map(thermal.fans.map((f) => [f.slot.id, f]));
  const hovered = scene.hovered;
  // slab fans first, then circle fans on top
  for (const pass of ['slab', 'circle'] as const) {
    for (const vis of geo.fans) {
      if (vis.disabled) continue;
      if ((pass === 'circle') !== (vis.shape === 'circle')) continue;
      const fc = fcById.get(vis.id);
      if (!fc) continue;
      drawFanShape(ctx, l, vis, fc, {
        hovered: hovered?.type === 'fan' && hovered.id === vis.id,
        nowMs,
      });
    }
  }
  if (geo.cooler.kind === 'aio') drawAioPump(ctx, l, scene);

  ctx.restore(); // end case clip

  // Overlays (interior + exterior CFD halo), clipped to the canvas backdrop so hot exhaust plumes
  // can be seen leaving the case and curling back into nearby intake vents.
  ctx.save();
  rr(ctx, 0, 0, l.cssW, l.cssH, 18);
  ctx.clip();
  if (scene.showHeatmap && sim.field) drawHeatOverlay(ctx, l, sim.field);
  if (scene.showVectors && sim.field) drawVectorOverlay(ctx, l, sim.field);
  drawParticles(ctx, l, sim, scene);
  ctx.restore();

  // Case frame strokes
  ctx.save();
  rr(ctx, l.caseX, l.caseY, l.caseW, l.caseH, 14);
  ctx.strokeStyle = 'rgba(56,189,248,0.36)';
  ctx.lineWidth = 1.3;
  ctx.stroke();
  rr(ctx, l.caseX + 3, l.caseY + 3, l.caseW - 6, l.caseH - 6, 11);
  ctx.strokeStyle = 'rgba(255,255,255,0.035)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.restore();

  // Glass-top bar, fan labels, highlights, badges
  drawGlassTop(ctx, l, scene);
  drawPsu(ctx, l, scene, sim.elapsed);
  for (const vis of geo.fans) {
    const fc = fcById.get(vis.id);
    if (fc) drawFanLabels(ctx, l, scene, vis, fc);
  }
  drawFanHighlights(ctx, l, geo, scene.selectedFanId, hovered);
  drawRadiatorDragHints(ctx, l, scene);
  if(scene.showVectors)drawExhaustRecircArrows(ctx, l, scene, nowMs);
  const wall=l.caseX-scene.thermal.bracket.gap/scene.geo.heightMm*l.scale;
  if(wall>=1){
    ctx.save();
    ctx.fillStyle='#889ab280';
    ctx.fillRect(wall-1,l.caseY-l.caseX,2,l.caseH+2*l.caseX);
    ctx.restore();
  }
  drawBadges(ctx, l, scene);
}
