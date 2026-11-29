const width = 256;
const height = 128;

export function randomSurface(seed: number, land: number) {
  let state = seed;
  const next = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
  const waves = Array.from({length: 24}, (_, i) => ({
    x: next() * 2 - 1, y: next() * 2 - 1, z: next() * 2 - 1,
    phase: next() * 2 * Math.PI, frequency: 3 + i * 1.8, weight: 1 / (1 + i * 0.45),
  }));
  const samples = Array.from({length: width * height}, (_, index) => {
    const lat = Math.PI * (0.5 - (Math.floor(index / width) + 0.5) / height);
    const lon = 2 * Math.PI * ((index % width + 0.5) / width - 0.5);
    const x = Math.cos(lat) * Math.cos(lon);
    const y = Math.sin(lat);
    const z = Math.cos(lat) * Math.sin(lon);
    const elevation = waves.reduce((sum, wave) => sum + wave.weight *
      Math.sin(wave.phase + wave.frequency * (wave.x * x + wave.y * y + wave.z * z)), 0);
    return {elevation, weight: Math.cos(lat), latitude: Math.abs(y)};
  });
  const sorted = [...samples].sort((a, b) => b.elevation - a.elevation);
  let remaining = samples.reduce((sum, sample) => sum + sample.weight, 0) * land / 100;
  const sea = sorted.find(sample => (remaining -= sample.weight) <= 0)!.elevation;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  const pixels = ctx.createImageData(width, height);
  samples.forEach(({elevation, latitude}, index) => {
    const relief = elevation - sea;
    const color = relief < -0.16 ? [25, 65, 90] :
      relief < 0 ? [42, 101, 118] :
      latitude > 0.93 || relief > 1.15 ? [194, 198, 183] :
      relief > 0.55 ? [149, 132, 91] : [97, 127, 79];
    pixels.data.set([...color, 255], index * 4);
  });
  ctx.putImageData(pixels, 0, 0);
  return canvas;
}
