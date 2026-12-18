// PWA ikonkalarini (PNG) web/public/icon.svg dan yasaydi — Slotbox chipta logotipi.
// Kompyuterdagi Chrome yoki Edge'ning "headless" rejimidan foydalanadi; qo'shimcha kutubxona kerak emas.
// Ishga tushirish: node scripts/make-icons.mjs   (brauzer yo'li boshqacha bo'lsa: CHROME=... node scripts/make-icons.mjs)
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const pub = resolve('web/public');
const svg = readFileSync(join(pub, 'icon.svg'), 'utf8');
const inner = svg.replace(/^<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');
const square = inner.replace('rx="88" ', '');

const ICONS = [
  // Oddiy: burchaklari yumaloq.
  { file: 'icon-192.png', size: 192, body: inner },
  { file: 'icon-512.png', size: 512, body: inner },
  // Maskable: fon chetigacha sariq, logotip xavfsiz zonada (76%).
  {
    file: 'icon-maskable-512.png',
    size: 512,
    body: `<rect width="400" height="400" fill="#FFE600"/><g transform="translate(48 48) scale(0.76)">${square}</g>`,
  },
];

const candidates = [
  process.env.CHROME,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].filter(Boolean);
const browser = candidates.find((p) => existsSync(p));
if (!browser) throw new Error('Chrome yoki Edge topilmadi. CHROME=<yo\'l> bilan ko\'rsating.');

const dir = mkdtempSync(join(tmpdir(), 'slotbox-icons-'));
try {
  for (const icon of ICONS) {
    const html = join(dir, `${icon.size}-${icon.file}.html`);
    writeFileSync(
      html,
      `<!doctype html><style>html,body{margin:0;background:transparent}svg{display:block;width:${icon.size}px;height:${icon.size}px}</style>` +
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400">${icon.body}</svg>`,
    );
    execFileSync(browser, [
      '--headless=new',
      '--disable-gpu',
      '--hide-scrollbars',
      '--default-background-color=00000000',
      '--force-device-scale-factor=1',
      `--window-size=${icon.size},${icon.size}`,
      `--screenshot=${join(pub, icon.file)}`,
      pathToFileURL(html).href,
    ]);
    console.log(`${icon.file} (${icon.size}px) tayyor`);
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}
