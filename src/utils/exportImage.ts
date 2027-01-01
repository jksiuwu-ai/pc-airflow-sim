import type {
  CompatibilityIssue,
  Cooler,
  Cpu,
  Gpu,
  Locale,
  PcCase,
  Severity,
  SimConfig,
  ThermalResult,
} from '../types/hardware';
import {getFan} from '../data';
import {resolveFan} from '../engine/operatingPoint';
import {fanLabel, formatNumber, shortName, translate } from '../i18n/translations';
import { INTL_LOCALE } from '../i18n/locales';
import { SITE_HOST } from '../config/site';

export interface ExportCardInput {
  sourceCanvas: HTMLCanvasElement;
  config: SimConfig;
  pcCase: PcCase;
  cpu: Cpu;
  gpu: Gpu;
  cooler: Cooler;
  thermal: ThermalResult;
  compatibility: CompatibilityIssue[];
  locale: Locale;
}

const CARD_W = 1600;

const FONT = 'Inter, "Segoe UI", system-ui, "Microsoft JhengHei", "PingFang TC", "Noto Sans TC", sans-serif';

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

function fitText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let s = text;
  while (s.length > 1 && ctx.measureText(`${s}…`).width > maxWidth) s = s.slice(0, -1);
  return `${s}…`;
}

/** Greedy wrap that handles both Latin words and CJK characters. */
function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] {
  const tokens = text.match(/[\u2E80-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]|[^\s\u2E80-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]+|\s+/g);
  if (!tokens) return [text];
  const lines: string[] = [];
  let line = '';
  let truncated = false;
  const flush = (): void => {
    lines.push(line.trimEnd());
    line = '';
  };
  outer: for (const token of tokens) {
    if (/^\s+$/.test(token)) {
      if (line && !line.endsWith(' ')) line += ' ';
      continue;
    }
    if (ctx.measureText(line + token).width <= maxWidth) {
      line += token;
      continue;
    }
    if (line.trim()) {
      if (lines.length === maxLines - 1) {
        truncated = true;
        break;
      }
      flush();
    }
    if (ctx.measureText(line + token).width <= maxWidth) {
      line += token;
      continue;
    }
    // Hard-break an over-long token (e.g. a long CJK run)
    for (const ch of token) {
      if (ctx.measureText(line + ch).width > maxWidth && line) {
        if (lines.length === maxLines - 1) {
          truncated = true;
          break outer;
        }
        flush();
      }
      line += ch;
    }
  }
  if (line.trim() && lines.length < maxLines) lines.push(line.trimEnd());
  if (truncated && lines.length > 0) {
    let last = lines[lines.length - 1];
    while (last.length > 1 && ctx.measureText(`${last}…`).width > maxWidth) last = last.slice(0, -1);
    lines[lines.length - 1] = `${last.trimEnd()}…`;
  }
  return lines;
}

function tempAccent(tempC: number, tjMax: number, normal: string): string {
  if (tempC >= tjMax || tempC / tjMax >= 0.995) return '#f87171';
  if (tempC / tjMax >= 0.88) return '#fbbf24';
  return normal;
}

function severityColor(severity: Severity): string {
  if (severity === 'danger') return '#f87171';
  if (severity === 'warn') return '#fbbf24';
  return '#34d399';
}

/** Render the full diagnostic card to an offscreen canvas (1600 px wide with a variable fan roster). */
export function renderDiagnosticCard(input: ExportCardInput): HTMLCanvasElement {
  const { sourceCanvas, config, pcCase, cpu, gpu, cooler, thermal, compatibility, locale } = input;
  const t = (key: string, params?: Record<string, string | number>): string => translate(locale, key, params);

  const canvas = document.createElement('canvas');
  canvas.width = CARD_W;
  const roster=thermal.fans.filter(f=>!f.disabled);
  const extension=Math.ceil(roster.length/2)*30+44;
  const CARD_H=1000+extension;
  canvas.height = CARD_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas context unavailable');

  // ---- Backdrop -------------------------------------------------------------
  const bg = ctx.createLinearGradient(0, 0, CARD_W, CARD_H);
  bg.addColorStop(0, '#071120');
  bg.addColorStop(0.55, '#050b16');
  bg.addColorStop(1, '#0a1526');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, CARD_W, CARD_H);

  const glow1 = ctx.createRadialGradient(160, -60, 0, 160, -60, 720);
  glow1.addColorStop(0, 'rgba(34,211,238,0.16)');
  glow1.addColorStop(1, 'rgba(34,211,238,0)');
  ctx.fillStyle = glow1;
  ctx.fillRect(0, 0, CARD_W, CARD_H);
  const glow2 = ctx.createRadialGradient(1540, 1040, 0, 1540, 1040, 700);
  glow2.addColorStop(0, 'rgba(251,146,60,0.12)');
  glow2.addColorStop(1, 'rgba(251,146,60,0)');
  ctx.fillStyle = glow2;
  ctx.fillRect(0, 0, CARD_W, CARD_H);

  rr(ctx, 20, 20, CARD_W - 40, CARD_H - 40, 24);
  ctx.strokeStyle = 'rgba(56,189,248,0.24)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // ---- Header ---------------------------------------------------------------
  // Logo mark
  const logo = ctx.createLinearGradient(56, 48, 104, 96);
  logo.addColorStop(0, '#22d3ee');
  logo.addColorStop(1, '#fb923c');
  rr(ctx, 56, 48, 48, 48, 13);
  ctx.fillStyle = 'rgba(8,17,32,0.9)';
  ctx.fill();
  ctx.strokeStyle = logo;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.save();
  ctx.translate(80, 72);
  ctx.strokeStyle = '#67e8f9';
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  for (let i = 0; i < 4; i++) {
    ctx.rotate(Math.PI / 2);
    ctx.beginPath();
    ctx.arc(0, 0, 12, -0.9, 0.25);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(0, 0, 3.4, 0, Math.PI * 2);
  ctx.fillStyle = '#fb923c';
  ctx.fill();
  ctx.restore();

  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.font = `700 30px ${FONT}`;
  ctx.fillStyle = '#f8fafc';
  ctx.fillText(t('export.title'), 120, 78);

  ctx.font = `500 15px ${FONT}`;
  const subLine = `${t('app.title')} · ${t('app.version')} · ${t('export.footerNote')}`;
  ctx.fillStyle = 'rgba(148,163,184,0.85)';
  ctx.fillText(fitText(ctx, subLine, 920), 120, 103);

  const now = new Date();
  const dateStr = now.toLocaleString(INTL_LOCALE[locale], {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
  ctx.textAlign = 'right';
  ctx.font = `500 14px ${FONT}`;
  ctx.fillStyle = 'rgba(148,163,184,0.8)';
  ctx.fillText(`${t('export.generated')} · ${dateStr}`, CARD_W - 56, 70);
  ctx.font = `600 13px ${FONT}`;
  ctx.fillStyle = 'rgba(125,211,252,0.85)';
  ctx.fillText(SITE_HOST, CARD_W - 56, 94);
  ctx.textAlign = 'left';

  // ---- Left: canvas snapshot -------------------------------------------------
  const frame = { x: 48, y: 128, w: 800, h: 792 };
  rr(ctx, frame.x, frame.y, frame.w, frame.h, 18);
  ctx.fillStyle = 'rgba(4,9,20,0.75)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(56,189,248,0.24)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  if (sourceCanvas.width > 0 && sourceCanvas.height > 0) {
    ctx.save();
    rr(ctx, frame.x + 1, frame.y + 1, frame.w - 2, frame.h - 2, 17);
    ctx.clip();
    const pad = 10;
    const scale = Math.min((frame.w - pad * 2) / sourceCanvas.width, (frame.h - pad * 2) / sourceCanvas.height);
    const dw = sourceCanvas.width * scale;
    const dh = sourceCanvas.height * scale;
    const dx = frame.x + (frame.w - dw) / 2;
    const dy = frame.y + (frame.h - dh) / 2;
    ctx.drawImage(sourceCanvas, dx, dy, dw, dh);
    ctx.restore();
  }

  // ---- Right column metrics ---------------------------------------------------
  const RX = 884;
  const RW = 668;

  const sectionLabel = (text: string, y: number): void => {
    ctx.fillStyle = '#38bdf8';
    rr(ctx, RX, y - 12, 3, 13, 1.5);
    ctx.fill();
    ctx.font = `700 13px ${FONT}`;
    ctx.fillStyle = 'rgba(148,197,255,0.95)';
    ctx.textAlign = 'left';
    ctx.fillText(text.toUpperCase(), RX + 11, y);
  };

  // Temperatures
  sectionLabel(t('export.temperatures'), 146);
  ctx.textAlign = 'right';
  ctx.font = `600 14px ${FONT}`;
  ctx.fillStyle = 'rgba(148,163,184,0.9)';
  ctx.fillText(`${t('temp.ambient')} ${formatNumber(thermal.ambient_c, 0)}°C`, RX + RW, 146);
  ctx.textAlign = 'left';

  const ramAccent =
    thermal.ram_temp_c >= 72 ? '#f87171' : thermal.ram_temp_c >= 60 ? '#fbbf24' : '#a78bfa';
  const tiles = [
    {
      label: t('temp.cpu'),
      temp: thermal.cpu_temp_c,
      accent: tempAccent(thermal.cpu_temp_c, cpu.thermal_spec.tj_max_c, '#22d3ee'),
      sub: thermal.cpu_throttled
        ? t('temp.limitReached')
        : t('temp.headroom', { delta: formatNumber(thermal.cpu_headroom_c, 1) }),
      danger: thermal.cpu_throttled,
    },
    {
      label: t('temp.gpu'),
      temp: thermal.gpu_temp_c,
      accent: tempAccent(thermal.gpu_temp_c, gpu.thermal_spec.tj_max_c, '#fb923c'),
      sub: thermal.gpu_throttled
        ? t('temp.limitReached')
        : t('temp.headroom', { delta: formatNumber(thermal.gpu_headroom_c, 1) }),
      danger: thermal.gpu_throttled,
    },
    {
      label: t('temp.ram'),
      temp: thermal.ram_temp_c,
      accent: ramAccent,
      sub: `+${formatNumber(thermal.ram_rise_c, 1)}°C ${t('temp.vsAmbient')}`,
      danger: false,
    },
    {
      label: t('temp.case'),
      temp: thermal.case_avg_temp_c,
      accent: '#34d399',
      sub: `+${formatNumber(thermal.case_avg_temp_c - thermal.ambient_c, 1)}°C ${t('temp.vsAmbient')}`,
      danger: false,
    },
  ];

  const tileY = 162;
  const tileH = 122;
  const gap = 10;
  const tileW = (RW - gap * 3) / 4;
  tiles.forEach((tile, i) => {
    const x = RX + i * (tileW + gap);
    rr(ctx, x, tileY, tileW, tileH, 15);
    const g = ctx.createLinearGradient(x, tileY, x, tileY + tileH);
    g.addColorStop(0, 'rgba(17,30,54,0.95)');
    g.addColorStop(1, 'rgba(10,19,36,0.95)');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = 'rgba(56,90,140,0.45)';
    ctx.lineWidth = 1;
    ctx.stroke();
    // accent bar
    ctx.save();
    rr(ctx, x, tileY, tileW, tileH, 15);
    ctx.clip();
    ctx.fillStyle = tile.accent;
    ctx.globalAlpha = 0.85;
    ctx.fillRect(x, tileY, tileW, 3);
    ctx.restore();

    ctx.textAlign = 'left';
    ctx.font = `600 12.5px ${FONT}`;
    ctx.fillStyle = 'rgba(148,163,184,0.95)';
    ctx.fillText(fitText(ctx, tile.label, tileW - 26), x + 14, tileY + 27);

    ctx.font = `700 42px ${FONT}`;
    ctx.fillStyle = tile.accent;
    ctx.fillText(`${tile.temp.toFixed(1)}°C`, x + 13, tileY + 80);

    ctx.font = `500 12px ${FONT}`;
    ctx.fillStyle = tile.danger ? '#f87171' : 'rgba(148,163,184,0.95)';
    ctx.fillText(fitText(ctx, tile.sub, tileW - 26), x + 14, tileY + 105);
  });

  // Build summary
  const buildY = 322;
  sectionLabel(t('export.build'), buildY);
  const coolerDesc =
    cooler.type === 'aio'
      ? thermal.aio_zone
        ? `${shortName(cooler.name, cooler.brand)} · ${t('zone.' + thermal.aio_zone)} · ${t('aio.' + config.aioFanMode)} · ${Math.round(config.aioRpmPct)}%`
        : `${shortName(cooler.name, cooler.brand)} · ${t('export.noMount')}`
      : `${shortName(cooler.name, cooler.brand)} · ${t('air.dir.' + config.airDirection)}`;
  const rows: Array<[string, string]> = [
    [t('field.case'), pcCase.name],
    [t('field.cpu'), `${cpu.name} · ${cpu.socket}`],
    [t('field.gpu'), `${gpu.name} · ${gpu.dimensions_mm.length} mm`],
    [t('field.cooler'), coolerDesc],
    [
      `${t('temp.ambient')} / ${t('export.load')}`,
      `${formatNumber(config.ambientC, 0)}°C · ${t('load.' + config.load)} (CPU ${thermal.power_cpu_w} W + GPU ${thermal.power_gpu_w} W)`,
    ],
  ];
  let rowY = buildY + 30;
  ctx.textBaseline = 'middle';
  for (const [label, value] of rows) {
    ctx.font = `500 13.5px ${FONT}`;
    ctx.fillStyle = 'rgba(148,163,184,0.85)';
    ctx.textAlign = 'left';
    ctx.fillText(label, RX, rowY);
    ctx.font = `600 16px ${FONT}`;
    ctx.fillStyle = '#e2e8f0';
    ctx.fillText(fitText(ctx, value, RW - 128), RX + 128, rowY);
    rowY += 31;
  }
  ctx.textBaseline = 'alphabetic';

  // Airflow summary box
  const boxY = 506;
  const boxH = 66;
  rr(ctx, RX, boxY, RW, boxH, 13);
  ctx.fillStyle = 'rgba(10,21,40,0.82)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(56,90,140,0.4)';
  ctx.lineWidth = 1;
  ctx.stroke();

  const pressureColor =
    thermal.pressure === 'positive'
      ? '#34d399'
      : thermal.pressure === 'negative'
        ? '#fbbf24'
        : thermal.pressure === 'balanced'
          ? '#7dd3fc'
          : '#94a3b8';
  const segments: Array<[string, string]> = [
    [`${t('airflow.intake')} ${formatNumber(thermal.total_intake_cfm, 1)} CFM`, '#22d3ee'],
    ['  ·  ', 'rgba(100,116,139,0.9)'],
    [`${t('airflow.exhaust')} ${formatNumber(thermal.total_exhaust_cfm, 1)} CFM`, '#fb923c'],
    ['  ·  ', 'rgba(100,116,139,0.9)'],
    [
      `${t('pressure.' + thermal.pressure)}${thermal.pressure === 'positive' || thermal.pressure === 'negative' ? ` ${Math.round(thermal.pressure_pct)}%` : ''}`,
      pressureColor,
    ],
    ['  ·  ', 'rgba(100,116,139,0.9)'],
    [`${t('airflow.derate')} ${Math.round(thermal.derate_factor * 100)}%`, thermal.derate_factor < 0.995 ? '#fbbf24' : '#cbd5e1'],
  ];
  let segFont = 15;
  const segWidth = (size: number): number => {
    ctx.font = `600 ${size}px ${FONT}`;
    return segments.reduce((sum, [txt]) => sum + ctx.measureText(txt).width, 0);
  };
  while (segFont > 11.5 && segWidth(segFont) > RW - 30) segFont -= 0.5;
  ctx.font = `600 ${segFont}px ${FONT}`;
  ctx.textAlign = 'left';
  let sx = RX + 15;
  const segY = boxY + 26;
  for (const [txt, color] of segments) {
    ctx.fillStyle = color;
    ctx.fillText(txt, sx, segY);
    sx += ctx.measureText(txt).width;
  }

  // Second line: derate breakdown or effective exchange summary
  const breakdownParts: string[] = [];
  const bd = thermal.derate_breakdown;
  const addPart = (pctValue: number, key: string): void => {
    if (pctValue > 0.004) breakdownParts.push(t(key, { pct: Math.round(pctValue * 100) }));
  };
  addPart(bd.short_circuit, 'airflow.breakdown.short');
  addPart(bd.rear_collision, 'airflow.breakdown.rear');
  addPart(bd.side_collision, 'airflow.breakdown.side');
  addPart(bd.top_steal, 'airflow.breakdown.top');

  const activeFans = thermal.fans.filter((f) => !f.disabled && f.state !== 'none' && f.effective_cfm > 0.01).length;
  const secondLineBase =
    breakdownParts.length > 0
      ? breakdownParts.join(' · ')
      : t('export.fansLine', { active: activeFans, exchange: formatNumber(thermal.effective_exchange_cfm, 1) });
  const retentionPart =
    thermal.recirculation_ratio >= 0.01
      ? ` · ${t('export.retention', { pct: Math.round(thermal.recirculation_ratio * 100) })}`
      : '';
  const exhaustRecircPart =
    thermal.exhaust_recirc_rise_c >= 0.05
      ? ` · ${t('export.exhaustRecirc', { delta: formatNumber(thermal.exhaust_recirc_rise_c, 1) })}`
      : '';
  const secondLine = `${secondLineBase} · ${t('advice.dust')} ${t('dust.level.' + thermal.dust_level)} ${thermal.dust_index}/100${retentionPart}${exhaustRecircPart}`;
  ctx.font = `500 13px ${FONT}`;
  ctx.fillStyle = breakdownParts.length > 0 ? 'rgba(251,191,36,0.9)' : 'rgba(148,163,184,0.9)';
  ctx.fillText(fitText(ctx, secondLine, RW - 30), RX + 15, boxY + 50);

  // Diagnosis list
  sectionLabel(t('export.aiDiagnosis'), 604);
  const items: Array<{ severity: Severity; text: string }> = [
    ...compatibility.map((issue) => ({
      severity: (issue.severity === 'danger' ? 'danger' : 'warn') as Severity,
      text: t(issue.code, issue.params),
    })),
    ...thermal.diagnostics.map((d) => ({ severity: d.severity, text: t(d.code, d.params) })),
  ];
  const sevOrder: Record<Severity, number> = { danger: 0, warn: 1, ok: 2 };
  items.sort((a, b) => sevOrder[a.severity] - sevOrder[b.severity]);

  const maxItems = 5;
  const shown = items.slice(0, maxItems);
  let dy = 630;
  ctx.textAlign = 'left';
  for (const item of shown) {
    const color = severityColor(item.severity);
    ctx.font = `500 15px ${FONT}`;
    const lines = wrapText(ctx, item.text, RW - 26, 2);
    // dot
    ctx.beginPath();
    ctx.arc(RX + 6, dy - 5, 4.5, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.font = `600 15px ${FONT}`;
    ctx.fillStyle = 'rgba(226,232,240,0.95)';
    lines.forEach((line, idx) => {
      ctx.fillText(line, RX + 22, dy + idx * 21);
    });
    dy += lines.length * 21 + 14;
    if (dy > 905) break;
  }
  if (items.length > shown.length) {
    ctx.font = `500 13px ${FONT}`;
    ctx.fillStyle = 'rgba(148,163,184,0.85)';
    ctx.fillText(t('export.more', { n: items.length - shown.length }), RX + 22, Math.min(dy - 4, 915));
  }

  const global=config.fanModelId?getFan(config.fanModelId):undefined;
  ctx.textAlign='left';
  ctx.font='700 16px '+FONT;
  ctx.fillStyle='#67e8f9';
  ctx.fillText(t('buy.cat.fan')+' · '+roster.length,52,960);
  roster.forEach((f,i)=>{
    const x=52+(i%2)*758,y=994+30*Math.floor(i/2);
    const model=resolveFan(f.slot,global,f.is_radiator);
    const desc=f.state==='none'?t('fanState.none'):model?.name??(f.is_radiator?cooler.name:pcCase.name);
    ctx.fillStyle='#cbd5e1';
    ctx.font='600 15px '+FONT;
    ctx.fillText(fitText(ctx,fanLabel(locale,f.slot)+(f.is_radiator?' · AIO':''),126),x,y);
    ctx.fillText(fitText(ctx,desc,322),x+130,y);
    ctx.fillStyle=f.state==='intake'?'#67e8f9':'#fdba74';
    if(f.state!=='none')ctx.fillText(f.slot.size_mm+' mm · '+t('fanState.'+f.state)+' · '+f.rpm_pct+'% · '+f.effective_cfm.toFixed(1)+' CFM',x+462,y,270);
  });
  ctx.translate(0,extension);
  // ---- Footer / watermark ----------------------------------------------------
  ctx.strokeStyle = 'rgba(148,163,184,0.16)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(48, 942);
  ctx.lineTo(CARD_W - 48, 942);
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.font = `500 13.5px ${FONT}`;
  ctx.fillStyle = 'rgba(100,116,139,0.95)';
  ctx.fillText(t('export.footerNote'), 52, 972);

  // Bottom-right watermark
  ctx.textAlign = 'right';
  ctx.font = `700 16.5px ${FONT}`;
  ctx.fillStyle = '#e2e8f0';
  ctx.fillText(t('export.watermark'), CARD_W - 52, 962);
  ctx.font = `600 13px ${FONT}`;
  ctx.fillStyle = 'rgba(56,189,248,0.95)';
  ctx.fillText(t('export.watermarkUrl'), CARD_W - 52, 981);

  return canvas;
}

/** Render the card and trigger a browser download. */
export async function downloadDiagnosticCard(input: ExportCardInput): Promise<void> {
  const card = renderDiagnosticCard(input);
  const blob = await new Promise<Blob | null>((resolve) => card.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('PNG encoding failed');
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `pc-airflow-diagnostic-${input.pcCase.id}.png`;
  link.rel = 'noopener';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  // Keep the anchor & blob URL alive long enough for slow browsers to finish the download,
  // then clean up.
  window.setTimeout(() => link.remove(), 15000);
  window.setTimeout(() => URL.revokeObjectURL(url), 30000);
}
