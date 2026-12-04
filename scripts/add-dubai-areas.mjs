import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

// The business serves the Emirate of Dubai only. These are places inside the
// emirate's own borders: urban districts, rural and suburban areas, and desert.
// Other emirates are intentionally never listed. Coverage is still confirmed
// with the team for every request, as elsewhere on the site.
export const AREAS = Object.freeze({
  urban: ['Downtown Dubai', 'Business Bay', 'Dubai Marina', 'Jumeirah Lakes Towers', 'Palm Jumeirah', 'Jumeirah', 'Al Barsha', 'Dubai Hills Estate', 'Deira', 'Bur Dubai', 'Al Satwa', 'Mirdif', 'Dubai Silicon Oasis', 'Dubai Investment Park', 'Jebel Ali', 'Dubai South'],
  rural: ['Al Awir', 'Nad Al Sheba', 'Warsan', 'Al Lisaili', 'Margham', 'Lehbab', 'Saih Shuaib', 'Hatta'],
  desert: ['Al Qudra desert', 'Lehbab desert', 'Margham desert', 'Al Marmoom desert', 'Dubai Desert Conservation Reserve', 'Hatta mountain roads'],
});

const esc = value => String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const list = items => '<ul class="dubai-area-list">' + items.map(name => '<li>' + esc(name) + '</li>').join('') + '</ul>';
const style = '<style>.dubai-areas h3{margin:1.4rem 0 .5rem;font-size:1.05rem}.dubai-area-list{display:flex;flex-wrap:wrap;gap:.5rem;list-style:none;margin:0;padding:0}.dubai-area-list li{padding:.4rem .8rem;border:1px solid currentColor;border-radius:999px;font-size:.9rem;opacity:.92}</style>';
const note = '<p class="small-note">We serve the Emirate of Dubai only, not other emirates. Tell us your exact pickup point so the team can confirm access, timing and availability. Desert and rural recovery depends on the ground and the vehicle, and is confirmed per request.</p>';

function fullSection() {
  return '<section class="section dark dubai-areas" id="dubai-areas"><div class="wrap"><p class="eyebrow">DUBAI COVERAGE</p><h2>Across Dubai:<br>city, countryside and desert.</h2>'
    + '<p>Serving customers inside the Emirate of Dubai. Tell us your exact pickup location so we can discuss coverage and availability.</p>'
    + style + '<h3>City and urban Dubai</h3>' + list(AREAS.urban)
    + '<h3>Rural and suburban Dubai</h3>' + list(AREAS.rural)
    + '<h3>Desert and off-road Dubai</h3>' + list(AREAS.desert)
    + '<p><a class="text-link light" href="/contact/">Contact our team</a></p>' + note + '</div></section>';
}
function compactSection() {
  return '<section class="section wrap dubai-areas" id="dubai-areas"><p class="eyebrow red">DUBAI COVERAGE</p><h2>Areas we help in, across Dubai.</h2>' + style
    + '<h3>City and urban Dubai</h3>' + list(AREAS.urban) + '<h3>Rural and suburban Dubai</h3>' + list(AREAS.rural) + '<h3>Desert and off-road Dubai</h3>' + list(AREAS.desert) + note + '</section>';
}
function desertSection() {
  return '<section class="section wrap dubai-areas" id="dubai-desert-areas"><p class="eyebrow red">DESERT AREAS IN DUBAI</p><h2>Desert and rural locations inside Dubai.</h2>' + style
    + list(AREAS.desert) + '<h3>Rural and suburban Dubai</h3>' + list(AREAS.rural)
    + '<p class="small-note">Inside the Emirate of Dubai only. Send your exact location pin and describe the ground, because soft sand, tracks and distance affect what recovery is possible. The team confirms availability for each request.</p></section>';
}

const areaServed = '"areaServed":[{"@type":"City","name":"Dubai"}' + [...AREAS.urban, ...AREAS.rural, ...AREAS.desert]
  .map(name => ',{"@type":"Place","name":' + JSON.stringify(name + ', Dubai') + '}').join('') + ']';
const geoMeta = '<meta name="geo.region" content="AE-DU"><meta name="geo.placename" content="Dubai"><meta name="geo.country" content="AE">';

function write(file, html) {
  fs.writeFileSync(file, html);
  if (fs.existsSync(file + '.gz')) fs.writeFileSync(file + '.gz', zlib.gzipSync(html, {level: 9}));
}
function insertBeforeMainEnd(html, section) {
  if (html.includes('id="dubai-areas"') || html.includes('id="dubai-desert-areas"')) return html;
  if (!/<\/main>/i.test(html)) throw new Error('Expected a main element');
  return html.replace(/<\/main>/i, section + '</main>');
}
let pages = 0;
function visit(dir) {
  for (const entry of fs.readdirSync(dir, {withFileTypes: true})) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) { visit(file); continue; }
    if (entry.name !== 'index.html') continue;
    const rel = path.relative('dist', file).split(path.sep).join('/');
    let html = fs.readFileSync(file, 'utf8');
    const original = html;
    html = html.replaceAll('"areaServed":{"@type":"City","name":"Dubai"}', areaServed);
    if (!html.includes('name="geo.region"')) html = html.replace('</head>', geoMeta + '</head>');
    if (rel === 'index.html') {
      const pattern = /<section class="section dark"><div class="wrap"><p class="eyebrow">DUBAI COVERAGE<\/p>[\s\S]*?<\/section>/;
      if (!pattern.test(html) && !html.includes('id="dubai-areas"')) throw new Error('Homepage coverage section not found');
      html = html.replace(pattern, fullSection());
    } else if (rel === 'contact/index.html' || rel === 'services/index.html') {
      html = insertBeforeMainEnd(html, compactSection());
    } else if (rel === 'services/desert-recovery/index.html') {
      html = insertBeforeMainEnd(html, desertSection());
    }
    if (html !== original) { write(file, html); pages++; }
  }
}
visit('dist');
console.log('Dubai areas and Dubai-only location markup applied to ' + pages + ' pages.');
