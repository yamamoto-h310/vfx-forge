import test from 'node:test';
import assert from 'node:assert/strict';
import { pngMovie } from '../png-movie.js';

test('web MOV indexes each PNG sample and preserves broadcast timing', async () => {
  const frames = [4, 7, 3].map(n => new Blob([new Uint8Array(n)], {type:'image/png'}));
  for (const [fps, scale, delta] of [[29.97,30000,1001],[59.94,60000,1001],[30,30,1],[60,60,1]]) {
    const file = pngMovie({width:512,height:288,fps}, frames);
    assert.equal(file.type, 'video/quicktime');
    const buf = Buffer.from(await file.arrayBuffer());
    const read = (type, offset) => buf.readUInt32BE(buf.indexOf(type) + offset);
    assert.equal(read('mdhd',16), scale);
    assert.equal(read('mdhd',20), frames.length * delta);
    assert.equal(read('stts',12), frames.length);
    assert.equal(read('stts',16), delta);
    assert.equal(read('stco',12), buf.indexOf('mdat') + 4);
    assert.deepEqual(frames.map((_,i) => read('stsz',16 + i*4)), [4,7,3]);
  }
});

test('web MOV refuses empty or invalid output', () => {
  const options = {width:512,height:512,fps:60};
  assert.throws(() => pngMovie(options, []));
  assert.throws(() => pngMovie(options, [new Blob(['invalid'])]));
});
