import assert from 'node:assert/strict';
import {hardwareData as data,getFan} from '../src/data';
import {changeCase,changeCooler,createDefaultConfig,selectSlotFan,resolveBuild,resetFansToDefaults,sanitizeConfig} from '../src/engine/build';
import {computeThermal} from '../src/engine/thermalCalc';
import {decodeShareHash,encodeShareHash} from '../src/utils/shareState';
import {defaults,optimize} from '../src/engine/optimizer';
import type {SimConfig} from '../src/types/hardware';

function input(c:SimConfig){
 const config=sanitizeConfig(c,data);
 return {...resolveBuild(data,config),config,fanModel:getFan(config.fanModelId??'')??null};
}
function run(c:SimConfig){
 const hash=encodeShareHash(c);
 const restored=decodeShareHash('#'+hash,data)!;
 assert.equal(encodeShareHash(restored),hash);
 const t=computeThermal(input(restored));
 assert(Math.abs(t.physics.residual)<.1&&Math.abs(t.physics.heatError)<1e-6);
 return t;
}
const fan=(c:SimConfig,id:string)=>run(c).fans.find(f=>f.slot.id===id)!;
const pick=(c:SimConfig,id:string,m:string)=>selectSlotFan(c,data,fan(c,id),m);
const base=createDefaultConfig(data);
const model='noctua_nf_a12x25_pwm',p12='arctic_p12_max';
const single=pick(base,'side_1',model);
assert.deepEqual(single.fans,base.fans);
assert.equal(fan(single,'side_1').max_cfm,getFan(model)!.airflow_cfm);
assert.equal(fan(single,'side_2').max_cfm,fan(base,'side_2').max_cfm);
const rad=pick(single,'top_1',p12);
assert.equal(fan(rad,'top_1').max_cfm,getFan(p12)!.airflow_cfm);
assert.equal(fan(rad,'top_2').max_cfm,fan(base,'top_2').max_cfm);
assert.notEqual(run(single).radiator_cfm,run(rad).radiator_cfm);
assert.equal(fan(pick(rad,'top_1','none'),'top_1').effective_cfm,0);
assert.equal(pick(rad,'top_1','arctic_p14_pwm_pst'),rad);
assert.equal(pick(rad,'side_1','arctic_p14_pwm_pst'),rad);
const empty=pick(rad,'rear_2',model);
assert.equal(fan(empty,'rear_2').state,'exhaust');
assert.equal(fan(pick(empty,'rear_2','none'),'rear_2').state,'none');
assert.equal(resetFansToDefaults(rad,data).slotFans,undefined);
assert.equal(changeCase(rad,data,'antec_c5_argb').slotFans,undefined);
const mixed:SimConfig={...empty,fanModelId:p12,zoneFans:{side:'stock'}};
assert.equal(fan(mixed,'side_1').max_cfm,getFan(model)!.airflow_cfm);
assert.equal(fan(pick(mixed,'side_1','global'),'side_1').max_cfm,getFan(p12)!.airflow_cfm);
assert.equal(fan(pick(mixed,'side_1',''),'side_1').max_cfm,fan(base,'side_1').max_cfm);
const tower=changeCooler(changeCase(base,data,'antec_c5_argb'),data,'thermalright_ps120_se');
const p14={...tower,fanModelId:'arctic_p14_pwm_pst'};
assert.equal(run(p14).fans.filter(f=>f.slot.zone==='side').length,2);
assert.equal(pick(p14,'side_1',p12),p14);
const search=optimize(input(mixed),{...defaults,existing:true},2);
assert(search.picks.overall);
for(const choice of Object.values(search.picks)){
 if(!choice)continue;
 assert.deepEqual(choice.config.slotFans,mixed.slotFans);
 assert.equal(choice.extra,0);
}
console.log('Slot overrides, empty slots, C5 dimensions, AIO, global/zone fallback, hash and mixed inventory passed');
