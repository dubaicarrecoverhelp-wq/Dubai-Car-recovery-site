import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import {findPickup, validPickup} from '../scripts/location-controller.js';

const fix = (accuracy = 25, timestamp = 100000) => ({coords: {latitude: 25.2, longitude: 55.3, accuracy}, timestamp});
function rig() {
 const result = {success: [], failure: [], cleared: []};
 const geo = {watchPosition(accept, fail, options) {result.accept = accept;result.fail = fail;result.options = options;return 9;}, clearWatch(id) {result.cleared.push(id);}};
 result.cancel = findPickup({geolocation: geo, now: () => 100000, success: p => result.success.push(p), failure: e => result.failure.push(e), setTimer: fn => {result.timer = fn;return 1;}, clearTimer: () => {}});
 return result;
}
test('location rejects malformed, stale, implausible and future coordinates', () => {
 assert(validPickup(fix(), 100000));
 for (const p of [null, fix(0), fix(1001), fix(25, 1), fix(25, 110000), {...fix(), coords: {...fix().coords, latitude: 91}}]) assert.equal(validPickup(p, 100000), false);
});
test('a usable first fix completes immediately and stops watching', () => {
 const r = rig();r.accept(fix(65));r.accept(fix(10));r.fail({code: 3});
 assert.equal(r.success.length, 1);assert.equal(r.failure.length, 0);assert.deepEqual(r.cleared, [9]);
 assert.equal(r.options.maximumAge, 10000);assert.equal(r.options.timeout, 8000);
});
test('coarse location is improved briefly, then returns the best honest accuracy', () => {
 const r = rig();r.accept(fix(900));r.accept(fix(250));r.timer();
 assert.equal(r.success[0].coords.accuracy, 250);assert.deepEqual(r.cleared, [9]);
});
test('permission denial and acquisition timeout return a failure without fabricated coordinates', () => {
 for (const code of [1, 2, 3]) {const r = rig();r.fail({code});assert.equal(r.failure[0].code, code);assert.equal(r.success.length, 0);}
});
test('cancelled requests cannot later share a location', () => {
 const r = rig();r.cancel();r.accept(fix());assert.equal(r.success.length, 0);assert.deepEqual(r.cleared, [9]);
});
test('synchronous geolocation callbacks still clean up their watcher', () => {
 let cleared;
 findPickup({geolocation: {watchPosition(ok) {ok(fix());return 7;}, clearWatch(id) {cleared = id;}}, now: () => 100000, success() {}, failure() {assert.fail();}});
 assert.equal(cleared, 7);
});
test('consented campaign analytics never delays ordinary WhatsApp navigation', () => {
 const listeners = {}, dataLayer = [];
 const context = {
  URLSearchParams, Date, Element: class {}, location: {search: '?dcr_campaign=24440969896', pathname: '/', assign() {assert.fail('Analytics must not navigate');}},
  navigator: {}, sessionStorage: {getItem(key) {return key === 'dcr_contact_analytics_choice' ? 'allow' : null;}, setItem() {}},
  window: {dataLayer}, document: {head: {append() {}}, createElement() {return {};}, addEventListener(type, handler) {listeners[type] = handler;}, querySelector() {return null;}},
  setTimeout() {assert.fail('Contact navigation must not wait on a timer');}
 };
 vm.runInNewContext(fs.readFileSync('scripts/contact-events.js', 'utf8')
  .replace('__DCR_CONTACT_CAMPAIGN_IDS__', '["24440969896"]')
  .replace('__DCR_CONTACT_MEASUREMENT_ID__', '"G-TESTONLY"'), context);
 const anchor = new context.Element();anchor.protocol = 'https:';anchor.hostname = 'wa.me';anchor.pathname = '/971501263137';anchor.classList = {contains: () => false};anchor.closest = () => anchor;
 listeners.click({target: anchor, defaultPrevented: false, preventDefault() {assert.fail('WhatsApp should use its native link');}});
 assert(dataLayer.some(row => row[0] === 'event' && row[1] === 'dcr_whatsapp_open'));
});

function builtContactAnalytics(campaign, choice = 'allow', privacy = {}) {
 const scripts = [...fs.readFileSync('dist/index.html', 'utf8').matchAll(/<script>([\s\S]*?)<\/script>/g)];
 const source = scripts.find(match => match[1].includes('const consentKey ='))?.[1];
 assert(source, 'Built homepage must contain contact analytics');
 const listeners = {}, dataLayer = [], loaded = [];
 const context = {
  URLSearchParams, Date, Element: class {}, navigator: privacy,
  location: {search: campaign ? '?dcr_campaign=' + campaign : '', pathname: '/'},
  sessionStorage: {getItem(key) {return key === 'dcr_contact_analytics_choice' ? choice : null;}, setItem() {}, removeItem() {}},
  window: {dataLayer},
  document: {head: {append(script) {loaded.push(script.src);}}, createElement() {return {};}, addEventListener(type, handler) {listeners[type] = handler;}, querySelector() {return null;}}
 };
 vm.runInNewContext(source, context);
 function click(href) {
  const url = new URL(href), anchor = new context.Element();
  Object.assign(anchor, {protocol: url.protocol, hostname: url.hostname, pathname: url.pathname, classList: {contains: () => false}, closest: () => anchor});
  listeners.click?.({target: anchor, defaultPrevented: false, preventDefault() {assert.fail('Contact navigation must remain native');}});
 }
 click('tel:+971501263137');
 click('https://wa.me/971501263137');
 listeners['dcr:booking-whatsapp-open']?.({preventDefault() {assert.fail('Booking handoff must remain native');}});
 return {dataLayer, loaded, events: dataLayer.filter(row => row[0] === 'event')};
}

test('built tracking accepts the new campaign and preserves existing campaign events', () => {
 for (const campaign of ['24440969896', '24460132745', '24597194309']) {
  const result = builtContactAnalytics(campaign);
  assert.deepEqual(result.events.map(row => row[1]), ['dcr_telephone_tap', 'dcr_whatsapp_open', 'dcr_booking_whatsapp_handoff'], campaign);
  const measurementId = result.dataLayer.find(row => row[0] === 'config')?.[1];
  assert.equal(measurementId, 'G-782LNJF9CB');
  assert.deepEqual(result.loaded, ['https://www.googletagmanager.com/gtag/js?id=' + measurementId]);
  for (const event of result.events) {
   assert.equal(event[2].send_to, measurementId);
   assert.equal(event[2].dcr_campaign_id, campaign);
  }
 }
});

test('new campaign tracking still requires consent and respects privacy signals', () => {
 for (const [campaign, choice, privacy] of [
  ['24597194309', null, {}], ['24597194309', 'deny', {}],
  ['24597194309', 'allow', {doNotTrack: '1'}], ['24597194309', 'allow', {globalPrivacyControl: true}],
  ['unknown', 'allow', {}], [null, 'allow', {}]
 ]) {
  const result = builtContactAnalytics(campaign, choice, privacy);
  assert.equal(result.events.length, 0);
  assert.equal(result.loaded.length, 0);
 }
});

test('preview diagnostics compare identifiers without logging their values or sending requests', () => {
 let observe;
 const logs = [];
 const context = {
  URL, URLSearchParams, location: {search: '?dcr_test=1'}, window: {},
  sessionStorage: {getItem: () => '1', setItem() {}},
  PerformanceObserver: class {constructor(callback) {observe = callback;} observe() {}},
  console: {info(label, value) {logs.push(JSON.parse(value));}},
  fetch() {assert.fail('Diagnostics must not send requests');}
 };
 vm.runInNewContext(fs.readFileSync('scripts/contact-events-preview.js', 'utf8'), context);
 const collect = (client, session) => ({name: 'https://www.google-analytics.com/g/collect?' + new URLSearchParams({
  en: 'dcr_whatsapp_open', tid: 'G-782LNJF9CB', cid: client, sid: session,
  _dbg: '1', gcs: 'G101', gcd: 'test-consent-signal', dl: 'https://www.dubaicarrecovery.site/'
 }), responseStatus: 204});
 observe({getEntries: () => [collect('private-client-one', 'private-session-one'), collect('private-client-one', 'private-session-one'), collect('private-client-two', 'private-session-two')]});
 assert.deepEqual(logs.map(row => [row.sameClientAsFirst, row.sameSessionAsFirst]), [[true, true], [true, true], [false, false]]);
 assert.equal(logs[0].endpoint, 'https://www.google-analytics.com/g/collect');
 assert.equal(logs[0]._dbg, '1');
 assert.equal(logs[0].gcs, 'G101');
 assert.equal(logs[0].gcd, 'test-consent-signal');
 assert(!/private-client|private-session/.test(JSON.stringify(logs)));
});

test('preview diagnostics remain inactive without the preview test choice', () => {
 vm.runInNewContext(fs.readFileSync('scripts/contact-events-preview.js', 'utf8'), {
  URLSearchParams, location: {search: ''}, window: {}, sessionStorage: {getItem: () => null},
  PerformanceObserver: class {constructor() {assert.fail('Inactive diagnostics must not observe or log');}}
 });
});

function locationUI(accuracy, inForm = false) {
 const result = {links: [], assigned: [], messages: []};
 const context = {
  window: {isSecureContext: true}, navigator: {geolocation: {}}, business: {name: 'DubaiCarRecovery.site', whatsapp: '971501263137'}, currentLocation: null,
  locationButtons: [{disabled: false, classList: {remove() {}}, querySelector() {return {};}}],
  locationResults: [{append(link) {result.links.push(link);}}],
  document: {querySelectorAll: () => [], createElement: () => ({})}, Event, encodeURIComponent,
  resetLocationButtons() {}, showLocation(...message) {result.messages.push(message);}, locationFailure(message) {result.error = message;},
  useLocation(position) {context.currentLocation = {mapsURL: 'https://www.google.com/maps/search/?api=1&query=25.200000%2C55.300000', accuracy: position.coords.accuracy};},
  findPickup({success}) {success(fix(accuracy));}, location: {assign(url) {result.assigned.push(url);}}
 };
 vm.runInNewContext(fs.readFileSync('scripts/fast-location.js', 'utf8'), context);
 context.requestLocation({currentTarget: {closest: () => inForm ? {} : null}});
 return result;
}
test('hero location immediately prepares the correct WhatsApp chat with map and accuracy', () => {
 const r = locationUI(65), url = new URL(r.assigned[0]);
 assert.equal(url.hostname, 'wa.me');assert.equal(url.pathname, '/971501263137');
 assert.match(url.searchParams.get('text'), /25.200000%2C55.300000/);
 assert.match(url.searchParams.get('text'), /within 65 metres/);
 assert.equal(r.links[0].href, r.assigned[0]);
});
test('approximate pins require a deliberate send tap and form location does not abandon the form', () => {
 for (const r of [locationUI(250), locationUI(25, true)]) {assert.equal(r.assigned.length, 0);assert.equal(r.links.length, 1);}
 assert(locationUI(250).messages.some(row => row[0].includes('approximate')));
});
