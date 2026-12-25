// Renders the D.A. Lab metallic logo (resources/da-lab-logo-dark.png) into
// Windows (NSIS/Electron) and Android (adaptive icon + splash) PNG assets.
import sharp from 'sharp';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const resDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'resources');
const srcLogo = readFileSync(path.join(resDir, 'da-lab-logo-dark.png'));
const out = (name) => path.join(resDir, name);

// Crop the bold "D [tooth] A" monogram (above the clean gap at y=387..432)
// so app icons stay sharp and legible even at 16–48px.
const meta = await sharp(srcLogo).metadata();
const cropH = Math.min(meta.height, Math.round(meta.height * 0.64));
const monogramRaw = await sharp(srcLogo)
  .extract({ left: 0, top: 0, width: meta.width, height: cropH })
  .toBuffer();
const monogram = await sharp(monogramRaw)
  .trim({ threshold: 10 })
  .toBuffer();

const fullLogo = await sharp(srcLogo)
  .trim({ threshold: 10 })
  .toBuffer();

// Subtle obsidian metallic background matching the D.A. Lab dark login screen.
function bgSvg(size, rounded = false) {
  const rx = rounded ? Math.round(size * 0.215) : 0;
  const strokeInset = Math.round(size * 0.012);
  const strokeSize = size - strokeInset * 2;
  const border = rounded
    ? `<rect x="${strokeInset}" y="${strokeInset}" width="${strokeSize}" height="${strokeSize}" rx="${Math.max(0, rx - strokeInset)}" fill="none" stroke="url(#rim)" stroke-width="${Math.max(2, Math.round(size * 0.008))}"/>`
    : '';
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  <defs>
    <radialGradient id="glow" cx="50%" cy="46%" r="62%">
      <stop offset="0%" stop-color="#221f1c"/>
      <stop offset="48%" stop-color="#111113"/>
      <stop offset="100%" stop-color="#070709"/>
    </radialGradient>
    <linearGradient id="rim" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#e8dcc8" stop-opacity="0.34"/>
      <stop offset="45%" stop-color="#b8b8c2" stop-opacity="0.14"/>
      <stop offset="100%" stop-color="#d8b88a" stop-opacity="0.28"/>
    </linearGradient>
  </defs>
  <rect x="0" y="0" width="${size}" height="${size}" rx="${rx}" fill="url(#glow)"/>
  ${border}
</svg>`);
}

// Slight vertical offset (+18px) balances the optical center of the D-tooth-A mark.
const winMark = await sharp(monogram)
  .resize(780, 780, { fit: 'inside', withoutEnlargement: false })
  .png()
  .toBuffer();

await sharp(bgSvg(1024, true))
  .composite([{ input: winMark, gravity: 'center' }])
  .png()
  .toFile(out('icon.png'));

// Full-bleed icon for legacy Android launchers & stores (no transparent corners).
const onlyMark = await sharp(monogram)
  .resize(740, 740, { fit: 'inside', withoutEnlargement: false })
  .png()
  .toBuffer();

await sharp(bgSvg(1024, false))
  .composite([{ input: onlyMark, gravity: 'center' }])
  .png()
  .toFile(out('icon-only.png'));

// Android adaptive icon foreground: keep inside the 61% central safe zone (~590px).
const fgMark = await sharp(monogram)
  .resize(590, 590, { fit: 'inside', withoutEnlargement: false })
  .png()
  .toBuffer();

await sharp({ create: { width: 1024, height: 1024, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
  .composite([{ input: fgMark, gravity: 'center' }])
  .png()
  .toFile(out('icon-foreground.png'));

// Android adaptive icon background.
await sharp(bgSvg(1024, false))
  .png()
  .toFile(out('icon-background.png'));

// Splash screens with the full "D.A. Lab / Зуботехнічна лабораторія" lockup.
const splashMark = await sharp(fullLogo)
  .resize(980, 980, { fit: 'inside', withoutEnlargement: false })
  .png()
  .toBuffer();

for (const name of ['splash.png', 'splash-dark.png']) {
  await sharp(bgSvg(2732, false))
    .composite([{ input: splashMark, gravity: 'center' }])
    .png()
    .toFile(out(name));
}

console.log('icons ready (metallic D.A. Lab logo)');
