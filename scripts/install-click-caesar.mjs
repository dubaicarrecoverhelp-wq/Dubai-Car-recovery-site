import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';

export const PUBLIC_SITE_CONFIG = Object.freeze({
  origin: 'https://www.dubaicarrecovery.site',
  publicId: 'cc_4cf202c3edc123450fc6b70e3585c508cfa4',
  verification: 'click-caesar-verification=PGYXnz2t_BO55UsXTdVsYnSaNrNvX9OQH4CckLU2xJo'
});
const privacy = '<section id="click-caesar-privacy"><h2>Optional visit analytics and enquiry copies</h2><p>You can allow or decline optional visit analytics using the controls at the top of each page. Contact options work either way. When allowed, Click Caesar receives a pseudonymous visitor identifier, time, activity type, public IP address, approximate country or city supplied by the hosting service, and any ad-click identifier or matched-keyword parameter present in the page address. These observations help us review repeated traffic. They do not establish a visitor’s identity or prove fraud.</p><p>Choosing “Save a copy of this enquiry for follow-up” and submitting the enquiry form also sends your supplied phone number and selected service to Click Caesar. Your name, pickup location, destination and notes are not included in that copy. Click Caesar uses Vercel and Supabase to process and store these records for this business. You can turn off visit analytics at any time. Withdrawal stops new collection and removes the local visitor identifier, but cannot retract a request already received. For questions about a saved enquiry or data removal, contact <a href="mailto:dubaicarrecoverhelp@gmail.com">dubaicarrecoverhelp@gmail.com</a>.</p><p>A WhatsApp message must still be reviewed and sent in WhatsApp. An enquiry copy, a contact-button tap or a website visit does not confirm a booking, dispatch, connected call, Google Ads exclusion or refund.</p></section>';

export function installClickCaesar(root = 'dist', config = PUBLIC_SITE_CONFIG) {
  const directory = path.resolve(root);
  const origin = new URL(config.origin);
  if (origin.protocol !== 'https:' || origin.origin !== config.origin || origin.username || origin.password || !/^cc_[a-f0-9]{36}$/.test(config.publicId) || !/^click-caesar-verification=[A-Za-z0-9_-]{32,128}$/.test(config.verification)) throw Error('Invalid public website configuration');
  const client = fs.readFileSync(new URL('./click-caesar-client.js', import.meta.url), 'utf8');
  const version = crypto.createHash('sha256').update(client).digest('hex').slice(0,12);
  const tag = '<script type="module" src="/click-caesar-client.js?v=' + version + '" data-click-caesar-site="' + config.publicId + '" data-click-caesar-origin="' + config.origin + '"></script>';
  let pages = 0, privacyUpdated = false;
  function visit(current) {
    for (const entry of fs.readdirSync(current, {withFileTypes: true})) {
      const file = path.join(current, entry.name);
      if (entry.isSymbolicLink()) throw Error('Unexpected link in the static output');
      if (entry.isDirectory()) { visit(file); continue; }
      if (!entry.name.endsWith('.html')) continue;
      let html = fs.readFileSync(file, 'utf8');
      // Google ownership files are proof assets, not visitor-facing HTML pages.
      if (/^google[0-9a-f]+\.html$/i.test(entry.name) && html.trim() === 'google-site-verification: ' + entry.name) continue;
      html = html.replace(/<script\b[^>]*\bdata-click-caesar-site="[^"]*"[^>]*><\/script>\s*/gi, '');
      if (!/<\/body>/i.test(html)) throw Error('A generated page has no body: ' + path.relative(directory,file));
      if (path.relative(directory,file).split(path.sep).join('/') === 'privacy/index.html') {
        html = html.replace(/<section id="click-caesar-privacy">[\s\S]*?<\/section>/g, '');
        if (!/<\/main>/i.test(html)) throw Error('The privacy page has no main content');
        html = html.replace(/<\/main>/i, privacy + '</main>');
        privacyUpdated = true;
      }
      html = html.replace(/<\/body>/i, tag + '\n</body>');
      fs.writeFileSync(file, html);
      if (fs.existsSync(file + '.gz')) fs.writeFileSync(file + '.gz', zlib.gzipSync(html));
      pages++;
    }
  }
  visit(directory);
  if (!pages || !privacyUpdated) throw Error('Website pages or the privacy notice were not found');
  fs.writeFileSync(path.join(directory,'click-caesar-client.js'), client);
  fs.mkdirSync(path.join(directory,'.well-known'), {recursive: true});
  fs.writeFileSync(path.join(directory,'.well-known','click-caesar-verification.txt'), config.verification + '\n');
  return {pages, privacyUpdated, publicId: config.publicId};
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = installClickCaesar();
  console.log('Click Caesar installed on ' + result.pages + ' pages. Optional consent and explicit enquiry permission required. Google Ads actions are separate.');
}
