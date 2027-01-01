import assert from 'node:assert/strict';
import { hardwareData as data } from '../src/data';
import { createDefaultConfig, resolveBuild, changeCase, changeCooler, sanitizeConfig } from '../src/engine/build';
import { computeThermal } from '../src/engine/thermalCalc';
import { adviseFanConfigs, refineAdvice } from '../src/engine/advisor';
import { refineThermal } from '../src/engine/cfd/localHeat';

function tower(caseId: string) {
  const preset = changeCooler(changeCase(createDefaultConfig(data), data, caseId), data, 'noctua_nh_d15');
  const config = sanitizeConfig({ ...preset, gpuId: 'rtx_3080', load: 'gaming' }, data);
  assert.equal(config.caseId, caseId);
  return structuredClone({ ...resolveBuild(data, config), config });
}

// Calibration fixtures, NOT independent validation. No direct inlet probes were published.
// https://www.comptoir-hardware.com/articles/cartes-graphiques/42399-test-nvidia-geforce-rtx-3080.html?start=20
// Cosmos II, NH-D15 SE, loaded 3080 FE vs 2080 Ti FE: CPU +2 C.
// North XL geometry, fixed RPM, CFM, CPU, previous GPU power and through-flow
// are proxies. Vary just the card power and directed fraction to isolate the effect.
const newer = tower('fractal_design_north_xl');
for (const slot of newer.pcCase.fan_slots) {
  const id = slot.id;
  newer.config.fans[id] = {
    state: id === 'front_2' ? 'intake' : ['top_1', 'top_2', 'rear_1'].includes(id) ? 'exhaust' : 'none',
    rpm_pct: 70,
  };
  if (slot.zone === 'top') Object.assign(slot, { size_mm: 140, max_cfm: 84 });
  if (id === 'front_2') Object.assign(slot, { size_mm: 200, max_cfm: 145 });
}
const older = structuredClone(newer);
older.gpu.power_w.gaming = 260;
older.gpu.thermal_spec.flow_through_ratio = 0.1;
const a = refineThermal(newer);
const b = refineThermal(older);
const cpuDelta = a.cpu_temp_c - b.cpu_temp_c;
assert.ok(Math.abs(cpuDelta - 2) < 0.25);
assert.ok(a.local_heat!.plume_c > b.local_heat!.plume_c);
assert.equal(a.dT_bulk_c, computeThermal(newer).dT_bulk_c);
assert.deepEqual(refineThermal(newer), a);

// https://gamersnexus.net/hwreviews/3624-corsair-4000d-airflow-case-review-vs-solid-panel
// Two stock fans, GPU delta +4 C, CPU +9 C. Fit ONLY GPU response.
// Different heat sources and estimated solid-panel impedance; report CPU residual.
const mesh = tower('corsair_4000d_airflow');
for (const slot of mesh.pcCase.fan_slots) {
  mesh.config.fans[slot.id] = {
    state: slot.id === 'front_2' ? 'intake' : slot.zone === 'rear' ? 'exhaust' : 'none',
    rpm_pct: 100,
  };
}
const solid = structuredClone(mesh);
for (const slot of solid.pcCase.fan_slots) if (slot.zone === 'front') slot.panel_impedance = 0.65;
const open = refineThermal(mesh);
const closed = refineThermal(solid);
const gpuDelta = closed.gpu_temp_c - open.gpu_temp_c;
assert.ok(Math.abs(gpuDelta - 4) < 0.35);
assert.ok(open.local_heat!.pocket >= 0 && open.local_heat!.gpu.returning > 0 && open.local_heat!.gpu.stagnant > 0);
const noReturn = structuredClone(open.local_heat!);
noReturn.gpu.returning = 0;
assert.ok(computeThermal(mesh, noReturn).gpu_temp_c < open.gpu_temp_c);
noReturn.gpu.stagnant = 0;
assert.equal(computeThermal(mesh, noReturn).gpu_temp_c, computeThermal(mesh).gpu_temp_c);
console.log('Paired proxies (°C): GPU swap CPU', cpuDelta.toFixed(2), '/ 2; panel GPU', gpuDelta.toFixed(2),
  '/ 4; panel CPU (unfitted)', (closed.cpu_temp_c - open.cpu_temp_c).toFixed(2), '/ 9');

const config = sanitizeConfig({ ...createDefaultConfig(data), aioZone: 'top', aioFanMode: 'intake' }, data);
const aio = { ...resolveBuild(data, config), config };
const intake = refineThermal(aio);
assert.ok(intake.aio_bound && config.aioFanMode === 'intake');
assert.equal(intake.local_heat!.cpu_c, 0);
assert.equal(intake.cpu_temp_c, computeThermal(aio).cpu_temp_c);
const base = computeThermal(mesh);
const suggestions = refineAdvice(mesh, open, adviseFanConfigs(mesh, base), refineThermal);
assert.ok(suggestions.length);
for (const s of suggestions) {
  const applied = refineThermal({ ...mesh, config: s.nextConfig });
  assert.equal(s.delta_cpu, applied.cpu_temp_c - open.cpu_temp_c);
  assert.equal(s.delta_gpu, applied.gpu_temp_c - open.gpu_temp_c);
}
for (const pc of data.cases) {
  const input = tower(pc.id);
  const t = refineThermal(input);
  const h = t.local_heat!;
  assert.ok(h.cpu_c >= 0 && h.cpu_c <= 4 && h.gpu_c >= 0 && h.gpu_c <= 4, pc.id);
  assert.ok(Number.isFinite(t.cpu_temp_c + t.gpu_temp_c), pc.id);
  if (pc.layout.vertical_gpu_only) assert.equal(h.plume_c, 0);
}
console.log('Local CFD checks passed across', data.cases.length, 'cases');
