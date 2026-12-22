import { expect, it } from 'vitest';
import { named, wantsPause, writing } from '../src/ui/keys';

/** An element that answers to its own tag, as far as these rules ask. */
const on = (tag: string) => ({ matches: (selector: string) => selector.split(', ').includes(tag) });
const key = (code: string, held = {}) => ({ code, ctrlKey: false, metaKey: false, altKey: false, ...held });

it('leaves the space bar to whoever is writing', () => {
  // The words said to the people are written in a textarea: a space there is a space.
  for (const field of ['textarea', 'input', 'select']) {
    expect(writing(on(field))).toBe(true);
    expect(wantsPause(key('Space'), on(field), false)).toBe(false);
  }
});

it('stops the clock with the space bar from anywhere else', () => {
  expect(wantsPause(key('Space'), on('canvas'), false)).toBe(true);
  expect(wantsPause(key('Space'), null, true)).toBe(true);
  // A button clicked with the mouse keeps the focus: the bar still pauses. One reached with Tab is pressed.
  expect(wantsPause(key('Space'), on('button'), false)).toBe(true);
  expect(wantsPause(key('Space'), on('button'), true)).toBe(false);
  expect(wantsPause(key('KeyS'), on('canvas'), false)).toBe(false);
  expect(wantsPause(key('Space', { ctrlKey: true }), on('canvas'), false)).toBe(false);
});

it('names a digit by its place and a letter by what is written on it', () => {
  // On a French keyboard the unshifted « 1 » writes « & », and the key marked M lies elsewhere.
  expect(named({ code: 'Digit1', key: '&' })).toBe('1');
  expect(named({ code: 'Numpad3', key: '3' })).toBe('3');
  expect(named({ code: 'Semicolon', key: 'm' })).toBe('m');
  expect(named({ code: 'KeyJ', key: 'J' })).toBe('j');
});
