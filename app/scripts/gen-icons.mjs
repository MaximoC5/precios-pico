import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const outDir = path.resolve('assets');
fs.mkdirSync(outDir, { recursive: true });

const fullSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 512 512">
  <defs>
    <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#16A34A"/>
      <stop offset="55%" stop-color="#15803D"/>
      <stop offset="100%" stop-color="#146C34"/>
    </linearGradient>
  </defs>
  <rect x="0" y="0" width="512" height="512" fill="url(#bg)"/>
  <path d="M 278 268 L 308.1 190.1 Q 312 180 315.9 190.1 L 341.9 257.9 Q 345.8 268 335.8 268 Z" fill="#BBF7D0"/>
  <path d="M 220 268 Q 210 268 213.9 257.9 L 256.1 148.1 Q 260 138 263.9 148.1 L 306.1 257.9 Q 310 268 300 268 Z" fill="#FFFFFF"/>
  <path d="M 122 172 L 144 172 Q 156 172 160 184 L 186 290 Q 190 304 205 304 L 349 304 Q 364 304 368 290 L 392 214" fill="none" stroke="#FFFFFF" stroke-width="25" stroke-linecap="round" stroke-linejoin="round"/>
  <circle cx="222" cy="356" r="21" fill="#FFFFFF"/>
  <circle cx="332" cy="356" r="21" fill="#FFFFFF"/>
</svg>`;

const fgSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 512 512">
  <g transform="translate(256 256) scale(0.84) translate(-256 -256)">
    <path d="M 278 268 L 308.1 190.1 Q 312 180 315.9 190.1 L 341.9 257.9 Q 345.8 268 335.8 268 Z" fill="#BBF7D0"/>
    <path d="M 220 268 Q 210 268 213.9 257.9 L 256.1 148.1 Q 260 138 263.9 148.1 L 306.1 257.9 Q 310 268 300 268 Z" fill="#FFFFFF"/>
    <path d="M 122 172 L 144 172 Q 156 172 160 184 L 186 290 Q 190 304 205 304 L 349 304 Q 364 304 368 290 L 392 214" fill="none" stroke="#FFFFFF" stroke-width="25" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="222" cy="356" r="21" fill="#FFFFFF"/>
    <circle cx="332" cy="356" r="21" fill="#FFFFFF"/>
  </g>
</svg>`;

const bgSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 512 512">
  <defs>
    <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#16A34A"/>
      <stop offset="55%" stop-color="#15803D"/>
      <stop offset="100%" stop-color="#146C34"/>
    </linearGradient>
  </defs>
  <rect x="0" y="0" width="512" height="512" fill="url(#bg)"/>
</svg>`;

const splashSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="2732" height="2732" viewBox="0 0 2732 2732">
  <defs>
    <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#16A34A"/>
      <stop offset="55%" stop-color="#15803D"/>
      <stop offset="100%" stop-color="#146C34"/>
    </linearGradient>
  </defs>
  <rect width="2732" height="2732" fill="#F6F7F9"/>
  <g transform="translate(1066 1066) scale(1.171875)">
    <rect x="0" y="0" width="512" height="512" rx="112" fill="url(#bg)"/>
    <path d="M 278 268 L 308.1 190.1 Q 312 180 315.9 190.1 L 341.9 257.9 Q 345.8 268 335.8 268 Z" fill="#BBF7D0"/>
    <path d="M 220 268 Q 210 268 213.9 257.9 L 256.1 148.1 Q 260 138 263.9 148.1 L 306.1 257.9 Q 310 268 300 268 Z" fill="#FFFFFF"/>
    <path d="M 122 172 L 144 172 Q 156 172 160 184 L 186 290 Q 190 304 205 304 L 349 304 Q 364 304 368 290 L 392 214" fill="none" stroke="#FFFFFF" stroke-width="25" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="222" cy="356" r="21" fill="#FFFFFF"/>
    <circle cx="332" cy="356" r="21" fill="#FFFFFF"/>
  </g>
</svg>`;

await sharp(Buffer.from(fullSvg)).png().toFile(path.join(outDir, 'icon-only.png'));
await sharp(Buffer.from(fgSvg)).png().toFile(path.join(outDir, 'icon-foreground.png'));
await sharp(Buffer.from(bgSvg)).png().toFile(path.join(outDir, 'icon-background.png'));
await sharp(Buffer.from(splashSvg)).png().toFile(path.join(outDir, 'splash.png'));
console.log('Generated 4 PNG assets in app/assets');
