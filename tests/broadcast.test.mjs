import test from 'node:test';
import assert from 'node:assert/strict';
import { BROADCAST_TEMPLATES } from '../broadcast-catalog.js';
import { broadcastTiming } from '../broadcast-settings.js';
import { telops } from '../telop.js';
import { reveals } from '../reveal.js';

test('all broadcast presets have a renderer in their family', () => {
  for (const { type, defaults } of BROADCAST_TEMPLATES) {
    const family = type === 'telop' ? telops : reveals;
    assert.equal(typeof family[defaults.broadcastStyle], 'function', defaults.broadcastStyle);
  }
});

test('speed controls keep motion continuous through the end of the cue', () => {
  for (const motionSpeed of [40, 100, 180]) {
    const config = { motionSpeed, startDelay: 20 };
    let previous = broadcastTiming(config, .2).motion;
    assert.equal(previous, 0);
    for (let i = 21; i <= 100; i++) {
      const { motion } = broadcastTiming(config, i / 100);
      assert.ok(motion > previous && motion <= 1);
      previous = motion;
    }
    assert.equal(previous, 1);
  }
});
