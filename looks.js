// The light, sky, rock and water of each stage. Colours are linear RGB.
import { Vector3 } from 'three';

const norm = (x, y, z) => { const v = new Vector3(x, y, z).normalize(); return [v.x, v.y, v.z]; };
export const LOOKS = [
  { // golden hour, red rock
    sun: norm(-0.62, 0.36, -0.55), low: [1.02, 0.60, 0.33], mid: [0.60, 0.50, 0.54], high: [0.13, 0.30, 0.58], glow: [1, 0.55, 0.24], disc: 14, cloud: 0.72, haze: [0.60, 0.43, 0.36], hazeSun: [1.15, 0.72, 0.40], range: 430,
    light: 0xffb273, power: 5.2, fill: [0x9fb6e0, 0x8a4a2a, 0.75], rock: [[0.235, 0.095, 0.062], [0.50, 0.235, 0.135], [0.70, 0.49, 0.335]], sand: [[0.46, 0.275, 0.165], [0.33, 0.215, 0.125]], moss: 0.8, wet: 0,
    water: [[0.010, 0.048, 0.046], [0.055, 0.125, 0.095]], leaf: [1, 1, 1], exposure: 1.02, bend: 24, seed: 0 },
  { // clear morning, pale limestone, turquoise river
    sun: norm(-0.55, 0.60, -0.48), low: [0.74, 0.80, 0.84], mid: [0.34, 0.54, 0.78], high: [0.07, 0.21, 0.52], glow: [0.9, 0.75, 0.5], disc: 14, cloud: 0.85, haze: [0.52, 0.62, 0.70], hazeSun: [0.98, 0.90, 0.74], range: 520,
    light: 0xffe9cc, power: 5.0, fill: [0xa9c8f5, 0x9a8462, 0.95], rock: [[0.33, 0.245, 0.17], [0.56, 0.45, 0.325], [0.76, 0.68, 0.54]], sand: [[0.58, 0.47, 0.33], [0.46, 0.38, 0.27]], moss: 0.9, wet: 0,
    water: [[0.006, 0.105, 0.115], [0.045, 0.30, 0.27]], leaf: [0.85, 1.15, 0.75], exposure: 0.88, bend: -30, seed: 37 },
  { // misty dawn, grey granite, moss
    sun: norm(-0.68, 0.24, -0.55), low: [1.02, 0.66, 0.56], mid: [0.60, 0.50, 0.68], high: [0.19, 0.26, 0.52], glow: [1, 0.6, 0.45], disc: 12, cloud: 0.8, haze: [0.55, 0.49, 0.57], hazeSun: [1.12, 0.76, 0.62], range: 330,
    light: 0xffc2a0, power: 4.4, fill: [0xaab4e6, 0x545a48, 0.95], rock: [[0.105, 0.11, 0.125], [0.25, 0.25, 0.265], [0.43, 0.415, 0.40]], sand: [[0.175, 0.20, 0.095], [0.23, 0.225, 0.13]], moss: 1, wet: 0.1,
    water: [[0.012, 0.045, 0.055], [0.05, 0.11, 0.11]], leaf: [0.7, 1.1, 0.6], exposure: 1.0, bend: 34, seed: 71 },
  { // storm at night, moon behind cloud
    sun: norm(-0.50, 0.58, -0.52), low: [0.10, 0.145, 0.215], mid: [0.055, 0.085, 0.14], high: [0.022, 0.036, 0.068], glow: [0.20, 0.27, 0.38], disc: 0.8, cloud: 1, haze: [0.085, 0.12, 0.175], hazeSun: [0.20, 0.27, 0.38], range: 230,
    light: 0xa9c2ff, power: 2.3, fill: [0x7f9fd8, 0x2b3347, 0.95], rock: [[0.12, 0.085, 0.085], [0.26, 0.19, 0.175], [0.40, 0.33, 0.30]], sand: [[0.20, 0.17, 0.14], [0.15, 0.135, 0.12]], moss: 0.6, wet: 1,
    water: [[0.004, 0.014, 0.022], [0.016, 0.040, 0.055]], leaf: [0.6, 0.75, 0.8], exposure: 1.5, bend: -22, seed: 113 },
  { // red sunset over black volcanic rock
    sun: norm(-0.66, 0.19, -0.60), low: [1.30, 0.40, 0.13], mid: [0.66, 0.22, 0.20], high: [0.13, 0.10, 0.24], glow: [1.2, 0.42, 0.12], disc: 16, cloud: 0.9, haze: [0.46, 0.22, 0.19], hazeSun: [1.45, 0.52, 0.18], range: 330,
    light: 0xff8244, power: 6.0, fill: [0x9a86c8, 0x5a2618, 0.95], rock: [[0.070, 0.050, 0.050], [0.185, 0.105, 0.088], [0.36, 0.185, 0.125]], sand: [[0.20, 0.115, 0.085], [0.14, 0.09, 0.075]], moss: 0.25, wet: 0,
    water: [[0.012, 0.022, 0.030], [0.075, 0.055, 0.050]], leaf: [1.05, 0.72, 0.5], exposure: 1.1, bend: 20, seed: 151 },
];
const N = LOOKS.length, f = (n) => Number(n).toFixed(4);
const arr = (name, key) => `const vec3 ${name}[${N}] = vec3[${N}](${LOOKS.map((l) => `vec3(${l[key].map(f).join(',')})`).join(',')});`;
// Every shader gets the whole table and picks its row with the look number.
export const TABLE = [arr('L_SUN', 'sun'), arr('L_LOW', 'low'), arr('L_MID', 'mid'), arr('L_HIGH', 'high'), arr('L_GLOW', 'glow'), arr('L_HAZE', 'haze'), arr('L_HAZES', 'hazeSun')].join('\n');
