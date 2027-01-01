import {adviseFanConfigs,refineAdvice} from '../advisor';
import type { ThermalInput } from '../thermalCalc';
import type { AdviceSuggestion, ThermalResult } from '../../types/hardware';
import { refineThermal } from './localHeat';

export interface HeatJob { input:ThermalInput;thermal:ThermalResult }
export interface HeatResult { thermal:ThermalResult;advice?:AdviceSuggestion[] }

self.onmessage=({data:{input,thermal}}:MessageEvent<HeatJob>)=>{
  const result=refineThermal(input,thermal);
  self.postMessage({thermal:result});
  const shortlist=adviseFanConfigs(input,thermal);
  self.postMessage({thermal:result,advice:refineAdvice(input,result,shortlist,refineThermal)});
};
