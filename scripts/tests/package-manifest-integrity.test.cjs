const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.resolve(__dirname, '../..');
const manifests = [
  'package.json',
  'package-lock.json',
  'client/package.json',
  'client/package-lock.json'
];

function parseJsonWithoutDuplicateKeys(source, file) {
  let index = 0;

  function skipWhitespace() {
    while (/\s/.test(source[index] ?? '')) index += 1;
  }

  function parseString() {
    const start = index;
    index += 1;
    let escaped = false;

    while (index < source.length) {
      const character = source[index];
      index += 1;

      if (escaped) {
        escaped = false;
      } else if (character === '\\') {
        escaped = true;
      } else if (character === '"') {
        return JSON.parse(source.slice(start, index));
      }
    }

    throw new SyntaxError(`Unterminated string in ${file}`);
  }

  function parseValue() {
    skipWhitespace();

    if (source[index] === '{') {
      parseObject();
    } else if (source[index] === '[') {
      parseArray();
    } else if (source[index] === '"') {
      parseString();
    } else {
      const start = index;
      while (index < source.length && !/[\s,}\]]/.test(source[index])) {
        index += 1;
      }
      JSON.parse(source.slice(start, index));
    }
  }

  function parseObject() {
    index += 1;
    skipWhitespace();
    const keys = new Set();

    if (source[index] === '}') {
      index += 1;
      return;
    }

    while (index < source.length) {
      skipWhitespace();
      if (source[index] !== '"') throw new SyntaxError(`Expected a key in ${file}`);
      const key = parseString();
      if (keys.has(key)) throw new SyntaxError(`Duplicate key ${JSON.stringify(key)} in ${file}`);
      keys.add(key);

      skipWhitespace();
      if (source[index] !== ':') throw new SyntaxError(`Expected ':' in ${file}`);
      index += 1;
      parseValue();
      skipWhitespace();

      if (source[index] === '}') {
        index += 1;
        return;
      }
      if (source[index] !== ',') throw new SyntaxError(`Expected ',' in ${file}`);
      index += 1;
    }

    throw new SyntaxError(`Unterminated object in ${file}`);
  }

  function parseArray() {
    index += 1;
    skipWhitespace();

    if (source[index] === ']') {
      index += 1;
      return;
    }

    while (index < source.length) {
      parseValue();
      skipWhitespace();

      if (source[index] === ']') {
        index += 1;
        return;
      }
      if (source[index] !== ',') throw new SyntaxError(`Expected ',' in ${file}`);
      index += 1;
    }

    throw new SyntaxError(`Unterminated array in ${file}`);
  }

  parseValue();
  skipWhitespace();
  if (index !== source.length) throw new SyntaxError(`Unexpected content in ${file}`);
}

test('root and client package manifests contain valid JSON with unique keys', () => {
  for (const manifest of manifests) {
    const file = path.join(root, manifest);
    assert.doesNotThrow(
      () => parseJsonWithoutDuplicateKeys(fs.readFileSync(file, 'utf8'), manifest),
      `${manifest} must not contain duplicate JSON keys`
    );
  }
});
