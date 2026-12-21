// Renders the app logo (resources/logo*.svg) into the PNG files the installers need.
import sharp from 'sharp';
import { readFileSync } from 'node:fs';

const res = new URL('../resources/', import.meta.url);
const logo = readFileSync(new URL('logo.svg', res));
const fg = readFileSync(new URL('logo-fg.svg', res));
const out = (name) => new URL(name, res).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const BG = '#1b3858';

await sharp(logo, { density: 144 }).resize(1024, 1024).png().toFile(out('icon.png'));
await sharp(logo, { density: 144 }).resize(1024, 1024).png().toFile(out('icon-only.png'));
await sharp(fg, { density: 144 }).resize(1024, 1024).png().toFile(out('icon-foreground.png'));
await sharp({ create: { width: 1024, height: 1024, channels: 4, background: BG } }).png().toFile(out('icon-background.png'));

const small = await sharp(logo, { density: 144 }).resize(560, 560).png().toBuffer();
for (const name of ['splash.png', 'splash-dark.png']) {
  await sharp({ create: { width: 2732, height: 2732, channels: 4, background: '#0f1f33' } })
    .composite([{ input: small, gravity: 'center' }])
    .png()
    .toFile(out(name));
}
console.log('icons ready');
