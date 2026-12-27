import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {inflateSync} from 'node:zlib';
import {render, view} from '../npm/index.cjs';

const scene = {
  format:'3draft-scene', version:3, palette:[],
  objects:[{name:'</script>NEVER_EMBED',mesh:{
    pos:[0,0,0, 1,0,0, 0,1,0],faces:[[0,1,2]],
    faceMats:[-1,1],faceColors:{0:'#dc1f3a'}
  }}]
};

test('PNG header, scanlines and repeatability',()=>{
  const opts={width:32,samples:1};
  const png=render(scene,opts);
  assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
  assert.equal(png.readUInt32BE(16),32);
  assert.equal(png.readUInt32BE(20),18);
  const start=png.indexOf('IDAT');
  assert.equal(inflateSync(png.subarray(start+4,start+4+png.readUInt32BE(start-4))).length,18*(1+32*3));
  assert.deepEqual(png,render(JSON.stringify(scene),opts));
});

test('path tracing: another picture, repeatable, and the studio light can be set',()=>{
  const opts={width:32,samples:2,path:true};
  const png=render(scene,opts);
  assert.equal(png.readUInt32BE(16),32);
  assert.deepEqual(png,render(scene,opts));
  assert.notDeepEqual(png,render(scene,{width:32,samples:2}));
  assert.notDeepEqual(png,render(scene,{...opts,light:0}));
  assert.notDeepEqual(png,render(scene,{...opts,sun:[30,70]}));
  assert.notDeepEqual(png,render(scene,{...opts,raw:true}));
  const lying=structuredClone(scene);
  lying.objects[0].mesh.pos=[0,0,0, 0,0,1, 1,0,0];
  assert.notDeepEqual(render(lying,opts),render(lying,{...opts,worn:1}));
  assert.throws(()=>render(scene,{...opts,worn:2}),RangeError);
  assert.throws(()=>render(scene,{...opts,sun:[95,0]}),RangeError);
  assert.throws(()=>render(scene,{...opts,light:-1}),RangeError);
});

test('standalone view has the red startup spider and unchanged 3D colors',()=>{
  const html=view(Buffer.from(JSON.stringify(scene)));
  assert.ok(html.indexOf('id="startSpider"') < html.indexOf('id=mesh'));
  assert.ok(html.includes('id="startSpider"') && html.includes('color:#dc1f3a'));
  assert.ok(html.includes('data-opaque=3>') && !html.includes('NEVER_EMBED'));
  const icon=decodeURIComponent(html.match(/data:image\/svg\+xml,([^"]+)/)[1]);
  assert.equal(icon,readFileSync(new URL('../favicon.svg',import.meta.url),'utf8').trim());
  assert.deepEqual(icon.match(/#[a-f0-9]{6}/g),['#0e0f10','#212224','#9b5923','#b06f2f','#dc1f3a','#dc1f3a']);
});

test('reject invalid settings and geometry',()=>{
  assert.throws(()=>render(scene,{width:0}),RangeError);
  assert.throws(()=>view({...scene,objects:[]}));
  assert.throws(()=>view({}),TypeError);
});
