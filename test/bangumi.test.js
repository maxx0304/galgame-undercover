import test from 'node:test';
import assert from 'node:assert/strict';
import { findMatch, extract, matchSubject } from '../js/bangumi.js';

const entry = { name: '常陸茉子', summary: '作为巫女公主的护卫被养大的少女。工作认真，但性格并不死板，喜欢恶作剧捉弄别人。',
  infobox: [{ key: '简体中文名', value: '常陆茉子' }, { key: '别名', value: [{ k: '日文名', v: '常陸 茉子' }] }] };

test('比對日文名，忽略空白', () => {
  assert.equal(findMatch({ name: '常陸 茉子' }, [{ name: 'x' }, entry]), entry);
  assert.equal(findMatch({ name: '別人' }, [entry]), undefined);
});

test('只採用中文介紹', () => {
  assert.equal(extract(entry).nameZh, '常陆茉子');
  assert.ok(extract(entry).descriptionZh);
  assert.equal(extract({ summary: '巫女姫様の護衛として育てられた少女。仕事にはまじめだが、性格まで生真面目というわけではない。' }).descriptionZh, null);
});

test('作品名可接副標題，但不認外傳', () => {
  const main = { name: 'WHITE ALBUM2 -幸せの向こう側-', name_cn: '白色相簿2' };
  const side = { name: 'WHITE ALBUM2 ミニアフターストーリー', name_cn: 'x' };
  assert.equal(matchSubject('WHITE ALBUM2', [side, main]), main);
  assert.equal(matchSubject('WHITE ALBUM', [main, side]), undefined);
});
