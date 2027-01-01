import assert from 'node:assert/strict';
import { hardwareData as data } from '../src/data';
import { createDefaultConfig, resolveBuild, changeCase, changeCooler, sanitizeConfig } from '../src/engine/build';
import { computeThermal } from '../src/engine/thermalCalc';
import { adviseFanConfigs, refineAdvice } from '../src/engine/advisor';
import { refineThermal } from '../src/engine/cfd/localHeat';

import { fixtures } from './benchmarks';
const {tower,a,b,newer,mesh,open,closed,cpuDelta,gpuDelta,solid}=fixtures(data);
assert.ok(Math.abs(cpuDelta - 2) < 0.25);
assert.ok(a.local_heat!.plume_c > b.local_heat!.plume_c);
assert.equal(a.dT_bulk_c, computeThermal(newer).dT_bulk_c);
assert.deepEqual(refineThermal(newer), a);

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
