// Rebuild the small, vector-only Lottie asset. No images, fonts, or external assets.
const fs = require('fs');
const path = require('path');
const segments = [
  { cm: 'intro', tm: 0, dr: 30 },
  { cm: 'loop', tm: 30, dr: 120 },
  { cm: 'loop_slow', tm: 150, dr: 180 },
  { cm: 'finish', tm: 330, dr: 21 },
];
const property = value => ({ a: 0, k: value });
// Linear samples avoid making the entire field pause at shared ease-in/ease-out points.
const keyframe = (t, s) => ({ t, s, o: { x: 0.33, y: 0.33 }, i: { x: 0.67, y: 0.67 } });
const times = [0, 30, 45, 60, 75, 90, 105, 120, 135, 150, 172.5, 195, 217.5, 240, 262.5, 285, 307.5, 330, 340, 351];
const phaseCount = 8;
const angle = (frame, phase) => {
  const cycle = frame <= 150 ? (frame - 30) / 120 : (frame - 150) / 180;
  return cycle * Math.PI * 2 + phase * Math.PI * 2 / phaseCount;
};
const amplitude = (frame, phase) => {
  if (frame === 0 || frame === 351) return 0;
  if (frame === 340) return 0.22;
  return Math.pow((1 + Math.cos(angle(frame, phase))) / 2, 1.4);
};
const assets = Array.from({ length: phaseCount }, (_, phase) => ({
  id: `thread-${phase}`, w: 10, h: 10,
  layers: [{
    ddd: 0, ind: 1, ty: 4, nm: 'Thread dot', sr: 1, ip: 0, op: 352, st: 0,
    ks: {
      a: property([0, 0, 0]), r: property(0),
      p: { a: 1, k: times.map(t => keyframe(t, [Number((5 + 1.1 * Math.sin(angle(t, phase))).toFixed(2)), 5, 0])) },
      o: { a: 1, k: times.map(t => keyframe(t, [t === 0 || t === 351 ? 0 : Math.round(12 + 62 * amplitude(t, phase))])) },
      s: { a: 1, k: times.map(t => {
        const size = Math.round(28 + 82 * amplitude(t, phase));
        return keyframe(t, [size, size, 100]);
      }) },
    },
    shapes: [
      { ty: 'el', d: 1, p: property([0, 0]), s: property([3.2, 3.2]), nm: 'Dot' },
      { ty: 'fl', c: property([0.067, 0.094, 0.153, 1]), o: property(100), r: 1, nm: 'Glook ink' },
    ],
  }],
}));
const layers = [];
for (let row = 0; row < 32; row++) {
  for (let column = 0; column < 22; column++) {
    // The negative column phase carries the pulse left to right. Curving its
    // front by row creates the soft wandering sweep seen in the reference.
    const phase = ((Math.round(-column * 0.38 + Math.sin(row * 0.22) * 1.7 + Math.cos(row * 0.11) * 0.8) % phaseCount) + phaseCount) % phaseCount;
    const edge = Math.min(column / 3, (21 - column) / 3, row / 3, (31 - row) / 3, 1);
    layers.push({
      ddd: 0, ind: layers.length + 1, ty: 0, refId: `thread-${phase}`, sr: 1,
      w: 10, h: 10, ip: 0, op: 352, st: 0,
      ks: { o: property(Math.round((25 + 75 * edge) * (0.85 + 0.15 * Math.cos(row * 0.3)))), r: property(0),
        p: property([Number((7 + column * 306 / 21).toFixed(2)), Number((8 + row * 464 / 31).toFixed(2)), 0]), a: property([5, 5, 0]), s: property([100, 100, 100]) },
    });
  }
}
const animation = { v: '5.12.2', fr: 30, ip: 0, op: 352, w: 320, h: 480,
  nm: 'Glook — woven light', ddd: 0, assets, layers, markers: segments };
const output = JSON.stringify(animation);
if (Buffer.byteLength(output) >= 200000) throw new Error('Loading animation exceeds 200 KB');
const destination = path.join(__dirname, '../assets/animations/tryon-loading.json');
fs.mkdirSync(path.dirname(destination), { recursive: true });
fs.writeFileSync(destination, output + '\n');
console.log(`Built try-on loading animation: ${Buffer.byteLength(output)} bytes, 30fps, ${layers.length} dots`);
