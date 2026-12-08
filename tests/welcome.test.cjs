const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
test('welcome pages use the correct language and PDF without claiming verified payment', () => {
  for (const [route, lang, pdf] of [['boas-vindas', 'pt-PT', 'antes-da-primeira-aula.pdf'], ['welcome', 'en', 'before-your-first-class.pdf']]) {
    const html = fs.readFileSync(path.join(root, 'public/academy', route, 'index.html'), 'utf8');
    assert.ok(html.includes(`lang="${lang}"`));
    assert.ok(html.includes(`media/${pdf}`));
    assert.equal(fs.readFileSync(path.join(root, 'public/academy', route, 'media', pdf)).subarray(0,5).toString(), '%PDF-');
    assert.doesNotMatch(html, /autoplay|PRÉVIA|Checkout por ligar|pagamento confirmado|payment confirmed/i);
    assert.match(html, /após validação do pagamento|once payment has been verified/);
    assert.match(html, /<video src="media\/welcome-desktop.mp4"/);
  }
});
test('mobile loads only the vertical source and preserves position on orientation change', () => {
  const events = {}, classes = new Set();
  const video = {currentTime: 0, paused:true, ended:false, duration:32, addEventListener:(n,cb)=>events[n]=cb};
  const nodes = {'welcome-video':video, 'video-wrap':{classList:{toggle:(n,on)=>on?classes.add(n):classes.delete(n)}}, 'play-button':{addEventListener(){}}, 'video-error':{}, 'download-video':{}};
  const mq={matches:true,addEventListener:(n,cb)=>events.resize=cb};
  const context = {document:{getElementById:id=>nodes[id]},matchMedia:()=>mq};
  vm.runInNewContext(fs.readFileSync(path.join(root,'academy/app.js'),'utf8'),context);
  assert.equal(video.src,'media/welcome-mobile.mp4');assert.ok(classes.has('portrait'));assert.equal(video.preload,'none');
  video.currentTime=12;mq.matches=false;events.resize();events.loadedmetadata();
  assert.equal(video.src,'media/welcome-desktop.mp4');assert.equal(video.currentTime,12);assert.ok(!classes.has('portrait'));
});
