import assert from 'node:assert/strict';
import test from 'node:test';

import { baseMediaMimeType } from '../src/lib/media/mime';

test('normalizes browser codec parameters to the API media allowlist type', () => {
  assert.equal(baseMediaMimeType('audio/webm;codecs=opus'), 'audio/webm');
  assert.equal(baseMediaMimeType(' audio/MP4; codecs=mp4a.40.2 '), 'audio/mp4');
  assert.equal(baseMediaMimeType('image/jpeg'), 'image/jpeg');
});
