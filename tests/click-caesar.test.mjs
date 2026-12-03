// SDK transports below are explicit unit-test doubles. They do not prove live Google writes.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import zlib from 'node:zlib';
import {createConsentController} from '../scripts/click-caesar-client.js';
import {installClickCaesar,PUBLIC_SITE_CONFIG} from '../scripts/install-click-caesar.mjs';
const OK = Object.freeze({active:true,initialEventAccepted:true});
const RECEIPT = Object.freeze({accepted:true,enquiryId:'unit-enquiry-only'});
const LEAD = Object.freeze({phone:'+447700900123',requestedService:'Car towing',permissionToContact:true});
function gate(){let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};}
function fixture({privacy=()=>false,load=sdk=>sdk,start=async()=>OK,enquiry=async()=>RECEIPT,onStop=()=>{}}={}){
 const calls={loads:0,starts:0,stops:0,enquiries:[],states:[]};
 const sdk={start(options){calls.starts++;return start(options);},stop(){calls.stops++;onStop();},submitEnquiry(data){calls.enquiries.push(data);return enquiry(data);}};
 const controller=createConsentController({loadSdk(){calls.loads++;return load(sdk);},options:{clientId:'unit-site-only',consent:true},privacyBlocked:privacy,onState:state=>calls.states.push(state)});
 return {controller,sdk,calls};
}
test('no SDK load before permission, on denial, or with a browser privacy preference',async()=>{
 for(const privacy of [()=>false,()=>true]){const f=fixture({privacy});assert.equal(f.calls.loads,0);await f.controller.choose(false);assert.equal(f.calls.loads,0);assert.equal(f.controller.isActive(),false);if(privacy()){await f.controller.choose(true);assert.equal(f.calls.loads,0);assert.equal(f.calls.starts,0);}}
});
test('duplicate allows share one load and never restart an active collector',async()=>{
 const loaded=gate(),f=fixture({load:()=>loaded.promise});const first=f.controller.choose(true),second=f.controller.choose(true);assert.equal(first,second);assert.equal(f.calls.loads,1);loaded.resolve(f.sdk);await first;assert.equal(f.calls.starts,1);assert.equal(f.controller.isActive(),true);await f.controller.choose(true);assert.equal(f.calls.starts,1);
});
test('withdrawal during load prevents a stale start',async()=>{
 const loaded=gate(),f=fixture({load:()=>loaded.promise});const pending=f.controller.choose(true);await f.controller.choose(false);loaded.resolve(f.sdk);await pending;assert.equal(f.calls.starts,0);assert.equal(f.controller.isActive(),false);assert.equal(f.calls.states.at(-1),'off');
});
test('withdrawal stops immediately and cleans a late start without showing success',async()=>{
 const entered=gate(),started=gate();let running=false;const f=fixture({start:()=>{entered.resolve();return started.promise.then(()=>{running=true;return OK;});},onStop:()=>{running=false;}});const pending=f.controller.choose(true);await entered.promise;await f.controller.choose(false);assert.equal(f.calls.stops,1);started.resolve();await pending;assert.equal(running,false);assert.equal(f.controller.isActive(),false);assert.equal(f.calls.states.includes('received'),false);
});
test('a stale start does not stop a newer allowed session under the original SDK cancellation contract',async()=>{
 const entered=[gate(),gate()],finished=[gate(),gate()];let providerEpoch=0,index=0,running=0;const f=fixture({start:()=>{const slot=index++,own=++providerEpoch;entered[slot].resolve();return finished[slot].promise.then(()=>{if(own!==providerEpoch)return {active:false};running=own;return OK;});},onStop:()=>{providerEpoch++;running=0;}});const first=f.controller.choose(true);await entered[0].promise;await f.controller.choose(false);const second=f.controller.choose(true);await entered[1].promise;finished[1].resolve();await second;const newest=running;assert.ok(newest);finished[0].resolve();await first;assert.equal(running,newest);assert.equal(f.controller.isActive(),true);assert.equal(f.calls.stops,1);
});
for(const phase of ['load','start'])test(phase+' failures, including synchronous load errors, are unavailable and retryable',async()=>{
 let attempts=0;const f=fixture(phase==='load'?{load:sdk=>{if(++attempts===1)throw Error('Unit load failed');return sdk;}}:{start:()=>{if(++attempts===1)throw Error('Unit start failed');return OK;}});assert.equal((await f.controller.choose(true)).active,false);assert.equal(f.calls.states.at(-1),'unavailable');assert.equal(f.controller.isActive(),false);await f.controller.choose(true);assert.equal(f.controller.isActive(),true);
});
for(const result of [undefined,{active:false,initialEventAccepted:true},{active:true,initialEventAccepted:false},{active:'true',initialEventAccepted:'true'}])test('a startup without a strict event acknowledgement stays unavailable: '+JSON.stringify(result),async()=>{
 const f=fixture({start:async()=>result});await f.controller.choose(true);assert.equal(f.controller.isActive(),false);assert.equal(f.calls.states.at(-1),'unavailable');assert.ok(f.calls.stops);
});
test('a privacy change while loading prevents the SDK from starting',async()=>{
 let blocked=false;const loaded=gate(),f=fixture({privacy:()=>blocked,load:()=>loaded.promise});const pending=f.controller.choose(true);blocked=true;loaded.resolve(f.sdk);await pending;assert.equal(f.calls.starts,0);assert.equal(f.calls.states.at(-1),'off');
});
test('enquiry copies need active consent and strict contact permission',async()=>{
 const f=fixture();await assert.rejects(f.controller.submitEnquiry(LEAD));await f.controller.choose(true);for(const permissionToContact of [false,undefined,null,1,'true'])await assert.rejects(f.controller.submitEnquiry({...LEAD,permissionToContact}));assert.equal(f.calls.enquiries.length,0);assert.deepEqual(await f.controller.submitEnquiry(LEAD),RECEIPT);assert.deepEqual(f.calls.enquiries,[LEAD]);await f.controller.choose(false);await assert.rejects(f.controller.submitEnquiry(LEAD));assert.equal(f.calls.enquiries.length,1);
});
for(const receipt of [undefined,{}, {accepted:false},{accepted:'true',enquiryId:'unit'},{accepted:true},{accepted:true,enquiryId:''}])test('unconfirmed enquiry storage is rejected: '+JSON.stringify(receipt),async()=>{
 const f=fixture({enquiry:async()=>receipt});await f.controller.choose(true);await assert.rejects(f.controller.submitEnquiry(LEAD));
});
test('a late enquiry acknowledgement after withdrawal cannot produce success',async()=>{
 const entered=gate(),stored=gate(),f=fixture({enquiry:()=>{entered.resolve();return stored.promise;}});await f.controller.choose(true);const pending=f.controller.submitEnquiry(LEAD),rejected=assert.rejects(pending);await entered.promise;await f.controller.choose(false);stored.resolve(RECEIPT);await rejected;assert.equal(f.controller.isActive(),false);
});
function withStaticSite(run){
 const parent=path.resolve(os.tmpdir()),root=fs.mkdtempSync(path.join(parent,'dcr-click-caesar-'));
 try{fs.mkdirSync(path.join(root,'privacy'));const html='<!doctype html><html><head><title>Unit site</title></head><body><main><a href="tel:+971501263137">Call</a><a href="https://wa.me/971501263137">WhatsApp</a></main></body></html>';fs.writeFileSync(path.join(root,'index.html'),html);fs.writeFileSync(path.join(root,'index.html.gz'),zlib.gzipSync(html));fs.writeFileSync(path.join(root,'privacy','index.html'),html);fs.writeFileSync(path.join(root,'google2a1d0b0de1269394.html'),'google-site-verification: google2a1d0b0de1269394.html\n');return run(root);}finally{if(path.dirname(root)!==parent||!path.basename(root).startsWith('dcr-click-caesar-'))throw Error('Unsafe test cleanup path');fs.rmSync(root,{recursive:true,force:true});}
}
test('installer is idempotent, preserves contact links, updates gzip, and publishes exact public proof',()=>withStaticSite(root=>{
 assert.equal(installClickCaesar(root).pages,2);assert.equal(installClickCaesar(root).pages,2);for(const file of ['index.html','privacy/index.html']){const html=fs.readFileSync(path.join(root,file),'utf8');assert.equal((html.match(/data-click-caesar-site=/g)||[]).length,1);assert.ok(html.includes('type="module"'));assert.ok(html.includes('tel:+971501263137'));assert.ok(html.includes('https://wa.me/971501263137'));assert.ok(!html.includes('src="https://click-caesar.vercel.app/tracker.js"'));}const html=fs.readFileSync(path.join(root,'index.html'),'utf8');assert.equal(zlib.gunzipSync(fs.readFileSync(path.join(root,'index.html.gz'))).toString(),html);assert.equal(fs.readFileSync(path.join(root,'google2a1d0b0de1269394.html'),'utf8'),'google-site-verification: google2a1d0b0de1269394.html\n');const privacy=fs.readFileSync(path.join(root,'privacy','index.html'),'utf8');assert.equal((privacy.match(/id="click-caesar-privacy"/g)||[]).length,1);assert.ok(privacy.includes('Your name, pickup location, destination and notes are not included'));assert.equal(fs.readFileSync(path.join(root,'.well-known','click-caesar-verification.txt'),'utf8'),PUBLIC_SITE_CONFIG.verification+'\n');assert.match(fs.readFileSync(path.join(root,'click-caesar-client.js'),'utf8'),/export function createConsentController/);
}));
test('installer rejects malformed configuration before publishing anything',()=>withStaticSite(root=>{
 for(const change of [{origin:'http://example.com'},{origin:'https://user:password@example.com'},{publicId:'wrong'},{verification:'short'}])assert.throws(()=>installClickCaesar(root,{...PUBLIC_SITE_CONFIG,...change}));assert.equal(fs.existsSync(path.join(root,'.well-known')),false);
}));
