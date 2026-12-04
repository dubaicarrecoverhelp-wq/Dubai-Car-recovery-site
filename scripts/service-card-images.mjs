import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

// Owner request: each homepage service card shows a photo of that service in the
// area where its icon sat, and the card text sits in the lower part of the card.
// Carousel motion, card colours and sizes are left to the existing scripts.
const IMAGES = Object.freeze({
  'Car towing': 'car-towing',
  'Flatbed towing': 'flatbed-towing',
  'Luxury &amp; sports cars': 'luxury-sports-cars',
  'Breakdown recovery': 'breakdown-recovery',
  'Accident recovery': 'accident-recovery',
  'Roadside assistance': 'roadside-assistance',
  'Desert &amp; off-road recovery': 'desert-offroad-recovery',
  'Motorcycle transport': 'motorcycle-transport',
  'Basement car recovery': 'basement-car-recovery',
});
const css = '<style id="service-card-images">'
  + 'body[data-page] #our-services .card{display:flex}'
  + 'body[data-page] #our-services .card>.img{display:flex;flex-direction:column;flex:1 1 auto;width:100%}'
  + 'body[data-page] #our-services .service-art{position:relative;display:block;flex:1 1 auto;height:auto;min-height:120px;padding:0;overflow:hidden}'
  + 'body[data-page] #our-services .service-art img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;border-radius:inherit;display:block}'
  + '</style>';

const targetDir = path.join('dist', 'media', 'service-cards');
fs.mkdirSync(targetDir, {recursive: true});
for (const name of Object.values(IMAGES)) fs.copyFileSync(path.join('assets', 'service-cards', name + '.webp'), path.join(targetDir, name + '.webp'));

const file = path.join('dist', 'index.html');
let html = fs.readFileSync(file, 'utf8');
const start = html.indexOf('id="our-services"');
if (start < 0) throw new Error('Services section not found');
const end = html.indexOf('</section>', start);
let section = html.slice(start, end);
let replaced = 0;
section = section.replace(/<span class="service-art" aria-hidden="true">[\s\S]*?<\/span><h3>([^<]*)<\/h3>/g, (match, title) => {
  const image = IMAGES[title];
  if (!image) throw new Error('No service image for card: ' + title);
  replaced++;
  return '<span class="service-art" aria-hidden="true"><img src="/media/service-cards/' + image + '.webp" alt="" width="560" height="370" decoding="async"></span><h3>' + title + '</h3>';
});
if (replaced !== Object.keys(IMAGES).length) throw new Error('Expected ' + Object.keys(IMAGES).length + ' service cards, found ' + replaced);
html = html.slice(0, start) + section + html.slice(end);
if (!html.includes('id="service-card-images"')) html = html.replace('</head>', css + '</head>');
fs.writeFileSync(file, html);
if (fs.existsSync(file + '.gz')) fs.writeFileSync(file + '.gz', zlib.gzipSync(html, {level: 9}));
console.log('Service photos applied to ' + replaced + ' homepage cards.');
