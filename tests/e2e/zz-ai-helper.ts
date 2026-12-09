export function illustrationSvgForTest() {
  const bars = Array.from({ length: 14 }, (_, i) => `<rect x="${150 + (i % 3) * 20}" y="${560 - Math.floor(i / 3) * 56}" width="${700 + (i % 4) * 30}" height="46" rx="23" fill="#9aa2aa"/>`).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="900"><rect width="1200" height="900" fill="#3b4148"/><rect y="700" width="1200" height="200" fill="#2b2a28"/><rect x="120" y="682" width="960" height="18" fill="#8a6a45"/>${bars}</svg>`;
}
