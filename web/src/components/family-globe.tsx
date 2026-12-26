import { useReducedMotion } from 'motion/react';
import type { COBEOptions } from 'cobe';
import { Globe } from './ui/globe';

const PLACES: [number, number][] = [[6.52, 3.38], [9.08, 7.4], [51.51, -0.13], [40.71, -74], [43.65, -79.38], [25.2, 55.27], [-26.2, 28.05], [1.35, 103.82], [35.68, 139.69], [-23.55, -46.63], [52.52, 13.4], [-1.29, 36.82]];
const CONFIG: Omit<COBEOptions, 'width' | 'height'> = {
  devicePixelRatio: 2, phi: 4.6, theta: 0.25, dark: 1, diffuse: 1.2, mapSamples: 16000, mapBrightness: 5,
  baseColor: [0.28, 0.28, 0.28], glowColor: [0.09, 0.09, 0.09], markerColor: [0.94, 0.725, 0.043],
  markers: PLACES.map((location) => ({ location, size: 0.05 })),
};
export default function FamilyGlobe() {
  return <Globe config={CONFIG} autoRotate={!useReducedMotion()} />;
}
