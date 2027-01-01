import type { Gpu, PcCase, SimConfig } from '../types/hardware';

// Scenario assumptions, not measured board-specific flow curves.
// The presets change heat routing, not the selected GPU's silicon or TDP.
export const routes = {
  auto: null,
  open: [0.05,0.18],
  through: [0.12,0.55],
  dual: [0.04,0.72],
  blower: [0.82,0.1],
} as const;
export type Route=keyof typeof routes;

export function rearOutlet(pc:PcCase,gpu:Gpu,c:SimConfig,watts=gpu.power_w[c.load],fanSpeed=1){
  const type=c.gpuRoute??'auto';
  const [share,up]=routes[type]??[gpu.thermal_spec.rear_bracket_exhaust_ratio,gpu.thermal_spec.flow_through_ratio];

  const h=pc.dimensions_mm.height;
  const height=Math.max(0.05,Math.min(0.35,gpu.dimensions_mm.thickness_mm/h));
  const y=pc.layout.vertical_gpu_only?0.81:Math.min(pc.layout.gpu_slot_xy.y,0.994-height)+height/2;
  const gap=c.rearGapMm??300;
  // A nearby wall restricts the jet and diverts part of the heat back inside.
  const restriction=Math.max(0,1-gap/200);
  const rearW=watts*share*(1-0.32*restriction)*Math.min(1,fanSpeed/0.6);
  const internalW=watts-rearW;
  // Estimate air volume from a nominal outlet temperature lift at operating load.
  const lift=(type==='blower'?20:14)+10*Math.sqrt(watts/Math.max(1,gpu.power_w.stress));
  const cfm=rearW/(0.569*lift);
  return {rearW,internalW,upW:internalW*up,cfm,y,gap,restriction,share,up};
}
