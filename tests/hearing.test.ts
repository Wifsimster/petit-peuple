import { describe, expect, it } from 'vitest';
import { Ear, MOST_HEARD, SILENCE, reading, type Speech } from '../src/render/hearing';

const DT = 1 / 30;
const said = (id: number, text: string, over: Partial<Speech> = {}): Speech => ({ id, text, first: false, aloud: false, circle: `c${id}`, far: id, ...over });

/** Listens for a while to what `at` says at each moment, and gives back who was heard, in order. */
function listen(ear: Ear, seconds: number, at: (t: number) => Speech[]): Array<{ t: number; texts: string[] }> {
  const heard: Array<{ t: number; texts: string[] }> = [];
  for (let t = 0; t < seconds; t += DT) {
    const texts = [...ear.listen(at(t), DT).values()].map((h) => h.text);
    if (texts.join('|') !== heard.at(-1)?.texts.join('|')) heard.push({ t, texts });
  }
  return heard;
}

describe('what is heard of the village', () => {
  it('follows one conversation at a time, the nearest, out of thirty', () => {
    const ear = new Ear();
    const crowd = Array.from({ length: 30 }, (_, i) => said(i, `phrase ${i}`, { circle: `c${i >> 1}`, far: 30 - i }));
    expect([...ear.listen(crowd, DT).keys()].sort()).toEqual([28, 29]);
  });

  it('leaves a line up for as long as it takes to read, even once they have said something else', () => {
    const long = 'Le sel garde le poisson tout l’hiver, à condition de le sécher d’abord.';
    const heard = listen(new Ear(), 20, (t) => [said(1, t < 1 ? long : 'Voilà.')]);
    expect(heard.map((h) => h.texts)).toEqual([[long], ['Voilà.']]);
    expect(heard[1]!.t).toBeGreaterThanOrEqual(reading(long) - DT);
    expect(reading(long)).toBeGreaterThan(5);
    expect(reading('Oui.')).toBeGreaterThanOrEqual(2.5);
  });

  it('does not leave a conversation for a neighbour’s the moment it goes quiet', () => {
    const ear = new Ear();
    // The first two stop after a second; the others never do.
    const heard = listen(ear, 20, (t) => [...(t < 1 ? [said(1, 'Tu viens ?', { circle: 'a' })] : []), said(2, 'Il pleut.', { circle: 'b', far: 9 })]);
    const other = heard.find((h) => h.texts.includes('Il pleut.'))!;
    expect(other.t).toBeGreaterThan(reading('Tu viens ?') + SILENCE - 0.5);
  });

  it('always hears an answer to the player and whoever they look at, and never more than can be followed', () => {
    const ear = new Ear();
    ear.listen([said(1, 'Bonjour.', { circle: 'a' }), said(2, 'Bonjour !', { circle: 'a' })], DT);
    const now = [said(1, 'Bonjour.', { circle: 'a' }), said(2, 'Bonjour !', { circle: 'a' }), said(3, 'Je t’entends.', { aloud: true, far: 50 }), said(4, 'Et moi ?', { aloud: true, far: 60 })];
    expect([...ear.listen(now, DT).values()].map((h) => h.text)).toEqual(['Bonjour.', 'Bonjour !', 'Je t’entends.']);
    expect(MOST_HEARD).toBe(3);

    // Someone is followed: the rest of the village lowers its voice.
    const beside = new Ear();
    expect([...beside.listen([said(1, 'Ici.', { far: 1 }), said(9, 'Là-bas.', { first: true, far: 80 })], DT).keys()]).toEqual([9]);
  });

  it('keeps everything up while the game is paused', () => {
    const ear = new Ear();
    ear.listen([said(1, 'Un instant.')], DT);
    for (let i = 0; i < 500; i++) ear.listen([said(1, 'Un instant.')], 0);
    expect(ear.listen([], 0).get(1)).toEqual({ text: 'Un instant.', alpha: 1 });
  });
});
