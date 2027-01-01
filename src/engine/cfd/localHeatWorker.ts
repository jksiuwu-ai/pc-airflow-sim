import { refineAdvice } from '../advisor';
import type { ThermalInput } from '../thermalCalc';
import type { AdviceSuggestion, ThermalResult } from '../../types/hardware';
import { refineThermal } from './localHeat';

export interface HeatJob {
  input: ThermalInput;
  thermal: ThermalResult;
  advice: AdviceSuggestion[];
}

self.onmessage = ({ data }: MessageEvent<HeatJob>) => {
  const { input, thermal, advice } = data;
  const result = refineThermal(input, thermal);
  self.postMessage({ thermal: result, advice: refineAdvice(input, result, advice, refineThermal) });
};
