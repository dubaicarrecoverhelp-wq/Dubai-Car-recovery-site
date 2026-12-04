import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

// Owner request: the Call and WhatsApp bar is visible on every page from the
// first paint, never hides, and does not lag while scrolling. The Book button
// and the homepage request form are removed.
const css = '<style id="always-on-contact-bar">'
  + '.sticky-contact,.sticky-contact[hidden]{display:grid!important;position:fixed;left:0;right:0;bottom:0;grid-template-columns:1fr 1fr;gap:8px;z-index:2147483000;'
  + 'background:#07080b;-webkit-backdrop-filter:none;backdrop-filter:none;transform:translate3d(0,0,0);will-change:transform;contain:layout paint}'
  + 'footer{padding-bottom:calc(96px + env(safe-area-inset-bottom))}'
  + '</style>';

function write(file, text) {
  fs.writeFileSync(file, text);
  if (fs.existsSync(file + '.gz')) fs.writeFileSync(file + '.gz', zlib.gzipSync(text, {level: 9}));
}

// 1. The page script must stop hiding the bar.
const appFile = path.join('dist', 'app.js');
let app = fs.readFileSync(appFile, 'utf8');
const hideCall = 'sticky.hidden=!show;';
if (!app.includes(hideCall)) throw new Error('Expected sticky visibility code not found in app.js');
app = app.replace(hideCall, 'sticky.hidden=false;');
write(appFile, app);

// 2. Every page: bar always rendered, Book button gone, style applied.
const bookButton = '<a class="btn sticky-book" href="/book/">Book</a>';
let pages = 0, forms = 0;
function visit(dir) {
  for (const entry of fs.readdirSync(dir, {withFileTypes: true})) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) { visit(file); continue; }
    if (entry.name !== 'index.html') continue;
    let html = fs.readFileSync(file, 'utf8');
    const original = html;
    if (html.includes('class="sticky-contact"')) {
      html = html.replace('<div class="sticky-contact" hidden>', '<div class="sticky-contact">').replace(bookButton, '');
      if (!html.includes('id="always-on-contact-bar"')) html = html.replace('</head>', css + '</head>');
    }
    if (path.relative('dist', file) === 'index.html') {
      const start = html.indexOf('<section class="booking-section wrap" id="booking"');
      if (start >= 0) {
        const end = html.indexOf('</section>', start) + '</section>'.length;
        html = html.slice(0, start) + html.slice(end);
        forms++;
      }
    }
    if (html !== original) { write(file, html); pages++; }
  }
}
visit('dist');
console.log('Always-visible Call and WhatsApp bar applied to ' + pages + ' pages; homepage request form removed: ' + forms + '.');
