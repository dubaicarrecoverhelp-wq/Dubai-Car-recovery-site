import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

// Owner request (Search Console): stop Google discovering seven duplicate
// /book/?service=... URLs, and publish a complete Terms and Conditions page.

function write(file, text) {
  fs.writeFileSync(file, text);
  if (fs.existsSync(file + '.gz')) fs.writeFileSync(file + '.gz', zlib.gzipSync(text, {level: 9}));
}

// 1. Service pages link to /book/#service=slug. A fragment is never crawled as a
//    separate URL, so Google only ever sees the single canonical /book/ page.
let linkPages = 0;
function walk(dir) {
  for (const entry of fs.readdirSync(dir, {withFileTypes: true})) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) { walk(file); continue; }
    if (entry.name !== 'index.html') continue;
    // Owner instruction: leave the retired tyre and fuel pages untouched.
    if (/tyre|fuel/i.test(file)) continue;
    const html = fs.readFileSync(file, 'utf8');
    const updated = html.replace(/href="\/book\/\?service=([a-z0-9-]+)"/g, 'href="/book/#service=$1"');
    if (updated === html) continue;
    write(file, updated);
    linkPages++;
  }
}
walk('dist');
if (linkPages === 0) throw new Error('No /book/?service= links found to rewrite');

// 2. The booking form still preselects the requested service, now from the fragment.
const appFile = path.join('dist', 'app.js');
let app = fs.readFileSync(appFile, 'utf8');
const oldRead = "const requested=new URLSearchParams(location.search).get('service');";
const newRead = "const requested=new URLSearchParams(location.search).get('service')||new URLSearchParams(location.hash.slice(1)).get('service');";
if (!app.includes(oldRead)) throw new Error('Expected service preselect code not found in app.js');
write(appFile, app.replace(oldRead, newRead));

// 3. Terms and Conditions.
const termsFile = path.join('dist', 'terms', 'index.html');
let terms = fs.readFileSync(termsFile, 'utf8');
const description = 'Terms and Conditions for DubaiCarRecovery.site: how enquiries, quotes, payment, cancellations and car and bike recovery services in Dubai work. Call +971 50 126 3137.';
terms = terms
  .replaceAll('Service enquiry terms from DubaiCarRecovery.site. Contact +971 50 126 3137 for questions about our Dubai car and bike transport enquiries.', description)
  .replaceAll('Service enquiry terms', 'Terms and Conditions');

const section = '<section class="wrap prose">'
  + '<h2>About these terms</h2><p>These Terms and Conditions apply to your use of DubaiCarRecovery.site and to any enquiry you make to Dubai Car Recovery about vehicle recovery, towing, flatbed transport, roadside assistance or motorcycle transport in Dubai. By using the website or contacting us, you accept these terms.</p>'
  + '<h2>Our service area</h2><p>We serve requests within Dubai, including urban districts, rural areas and desert routes. Each request is assessed for availability, access and suitability before we agree to it. We do not accept jobs outside Dubai.</p>'
  + '<h2>Enquiries and confirmation</h2><p>This website provides information and ways to contact the team by phone, WhatsApp or the contact page. An enquiry, a call or a WhatsApp message is not a confirmed booking. A job is confirmed only when our team agrees the pickup point, destination, vehicle, price and timing with you directly.</p>'
  + '<h2>Information you give us</h2><p>Please describe your vehicle, its condition, its exact location and any access limits (basement parking, low clearance, soft sand, locked wheels or steering) accurately. Wrong or missing details can change the equipment needed, the price and the arrival time. We may refuse or stop a job if the information is not accurate or the site is unsafe.</p>'
  + '<h2>Quotes and payment</h2><p>Prices depend on the vehicle, the distance, the access and the work required. The website does not publish fixed prices. We will give you a quote before the work starts and you should agree it, together with the payment method, before the service begins. Extra work that was not in the agreed quote needs your approval first.</p>'
  + '<h2>Arrival times</h2><p>Any arrival time we give is an estimate. Traffic, weather, road conditions, the location and demand can change it. We will tell you if the estimate changes significantly.</p>'
  + '<h2>Changes and cancellation</h2><p>If you need to change or cancel, contact us as soon as possible by phone or WhatsApp. If a driver has already been sent, we may charge a fair fee for the work and travel already done. Any cancellation conditions are agreed with you when the job is confirmed.</p>'
  + '<h2>Authorisation and ownership</h2><p>You must own the vehicle or have the owner&#39;s permission to arrange its recovery or transport. We may ask for proof of ownership or authorisation, and we may decline a request if we cannot verify it.</p>'
  + '<h2>Your safety and your belongings</h2><p>Stay in a safe place away from moving traffic while you wait. In an emergency, call the Dubai emergency services on 999. Please remove valuables and personal items from the vehicle before it is moved, and tell us about any damage that already exists. Please tell us if the vehicle has a modified or lowered body, an electric or hybrid drivetrain, or a locked gearbox.</p>'
  + '<h2>Condition of the vehicle</h2><p>Our team takes reasonable care when loading, moving and unloading your vehicle. Where it is safe to do so, we may record the condition of the vehicle before the move. Please report any concern to the driver before the job is completed.</p>'
  + '<h2>Limits of liability</h2><p>We are responsible for our own services as required by the laws of the United Arab Emirates. We are not responsible for delays or failures caused by events outside our control, for items left in the vehicle, or for faults that existed before we arrived. Nothing in these terms limits any right you have by law that cannot be limited.</p>'
  + '<h2>Reviews and website content</h2><p>Customer reviews are the views of the people who wrote them. The content of this website is for general information and may change without notice. Read our <a href="/disclaimer/">Disclaimer</a> for more detail.</p>'
  + '<h2>Privacy</h2><p>How we handle your personal information is explained in our <a href="/privacy/">Privacy Policy</a>.</p>'
  + '<h2>Changes to these terms</h2><p>We may update these terms from time to time. The version on this page at the time you make an enquiry is the version that applies to it.</p>'
  + '<h2>Governing law</h2><p>These terms are governed by the laws of the United Arab Emirates as applied in the Emirate of Dubai. Disputes are subject to the courts of Dubai.</p>'
  + '<h2>Contact</h2><p>Phone and WhatsApp: +971 50 126 3137<br>Email: dubaicarrecoverhelp@gmail.com<br>The registered business address is shown on our <a href="/contact/">Contact</a> page.</p>'
  + '</section>';

const prose = /<section class="wrap prose">[\s\S]*?<\/section>/;
if (!prose.test(terms)) throw new Error('Terms prose section not found');
terms = terms.replace(prose, () => section);
write(termsFile, terms);

console.log(`Rewrote booking links on ${linkPages} service pages and rebuilt the Terms and Conditions page.`);
