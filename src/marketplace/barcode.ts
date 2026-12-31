// Code 39 uses nine alternating bars/spaces per character, three of them wide.
// The carton ID alphabet is restricted to uppercase letters, digits and a dash.
const alphabet = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ-';
const encoding = [
  0x034,0x121,0x061,0x160,0x031,0x130,0x070,0x025,0x124,0x064,
  0x109,0x049,0x148,0x019,0x118,0x058,0x00d,0x10c,0x04c,0x01c,
  0x103,0x043,0x142,0x013,0x112,0x052,0x007,0x106,0x046,0x016,
  0x181,0x0c1,0x1c0,0x091,0x190,0x0d0,0x085,
];

export function cartonBarcode(code: string) {
  const text = code.toUpperCase();
  if (!/^[A-Z0-9-]+$/.test(text)) throw new Error('Unsupported carton code.');
  let position = 20; // quiet zone
  const bars: { x: number; width: number }[] = [];
  for (const character of '*' + text + '*') {
    const pattern = character === '*' ? 0x094 : encoding[alphabet.indexOf(character)];
    for (let i = 0; i < 9; i++) {
      const width = ((pattern >> (8-i)) & 1) ? 6 : 2;
      if (i % 2 === 0) bars.push({ x: position, width });
      position += width;
    }
    position += 2; // inter-character narrow space
  }
  const width = position + 20;
  return { bars, width, text };
}

export function barcodeSvg(code: string) {
  const label = cartonBarcode(code);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${label.width} 112" width="${label.width}" height="112"><rect width="100%" height="100%" fill="white"/>${label.bars.map(b=>`<rect x="${b.x}" y="10" width="${b.width}" height="70" fill="black"/>`).join('')}<text x="${label.width/2}" y="100" font-size="13" text-anchor="middle" font-family="monospace">${label.text}</text></svg>`;
}
