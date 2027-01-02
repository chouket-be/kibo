import assert from 'node:assert/strict';
import { plainText, snippet } from '../src/utils/searchText';

const imported = '```slides\n## queues.pptx\n[p. 1]\n**Files d’attente** : notation de `Kendall` (M/M/1), $\\lambda$ et tab_name\n```\n:::def Loi de *Little*\n- N = λT\n:::';
const text = plainText(imported);
assert.match(text, /Kendall \(M\/M\/1\)|Kendall {0,1}\(M\/M\/1\)/);
assert.match(text, /tab_name/, 'an underscore inside a word stays');
assert.doesNotMatch(text, /[`$*#]|:::|slides|\[p\./);
assert.match(snippet(`${'avant '.repeat(20)}${text}`, ['kendall']), /^….*Kendall/);
console.log('Search text: ok');
