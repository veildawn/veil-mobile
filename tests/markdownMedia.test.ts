import assert from 'node:assert/strict';
import test from 'node:test';
import { markdown } from '../src/message.ts';
import { mediaTarget, mediaTime, splitMedia } from '../src/markdownMedia.ts';

function parts(source: string) {
  return markdown(source).flatMap(block => splitMedia('tokens' in block && block.tokens ? block.tokens : [block]));
}

test('workspace references preserve relative paths and decode once before hashing', () => {
  assert.deepEqual(mediaTarget('./图%20片.png?version=2#preview', ''), {
    kind: 'image', remote: false, target: './图 片.png', label: '图 片.png',
  });
  assert.equal(mediaTarget('file:///tmp/audio%2520file.m4a', '')?.target, '/tmp/audio%20file.m4a');
  assert.equal(mediaTarget('https://example.com/image?id=1', 'Header', 'image')?.remote, true);
  assert.equal(mediaTarget('https://example.com/audio.mp3?sig=42', '')?.target, 'https://example.com/audio.mp3?sig=42');
  for (const url of ['//external.example/1.jpg', 'file://other/a.png', '../x.jpg', '%2e%2e/x.jpg', 'a%00.jpg',
    'data:image/png;base64,test.png', 'javascript:example.png', 'http://user@host/a.jpg', 'bad%zz.jpg', 'docs.pdf']) {
    assert.equal(mediaTarget(url, '', 'image'), undefined, url);
  }
});

test('mixed media keep order, adjacent styles, titles and reference definitions', () => {
  const result = parts('**Before ![封面](./a.png) after** [clip](<影片 (1).MP4> "Demo") [song][file]\n\n[file]: audio/a.mp3');
  assert.deepEqual(result.flatMap(part => 'media' in part ? [part.media.kind] : []), ['image', 'video', 'audio']);
  for (const index of [0, 2]) {
    const part = result[index]!;
    assert.ok('tokens' in part && part.tokens[0]?.type === 'strong');
  }
  const linked = parts('[![alt](photo.jpg)](https://example.com)');
  assert.ok(linked[0] && 'media' in linked[0] && linked[0].media.target === 'photo.jpg');
});

test('HTML media attributes are inert, code examples and unrelated links remain text', () => {
  const result = parts('<video controls><source src="clip.mp4"></video>\n\n<audio src="file.wav"></audio>\n\n<img src="a.png" alt="Example"/>');
  assert.deepEqual(result.flatMap(part => 'media' in part ? [part.media.target] : []), ['clip.mp4', 'file.wav', 'a.png']);
  for (const text of ['`![alt](x.jpg)`', '```md\n![a](x.png)\n```', '[Docs](https://example.com)',
    '<img src="javascript:x.png"/>', '[source](main.swift)']) {
    assert.ok(parts(text).every(part => 'tokens' in part));
  }
});

test('media controls handle hour boundaries, invalid clocks, and Apple audio files', () => {
  assert.equal(mediaTime(59.7), '0:59');
  assert.equal(mediaTime(3601), '60:01');
  assert.equal(mediaTime(NaN), '0:00');
  assert.equal(mediaTime(-1), '0:00');
  for (const ext of ['aif', 'aiff', 'caf']) assert.equal(mediaTarget('demo.' + ext, '')?.kind, 'audio');
});
