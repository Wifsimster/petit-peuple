import { describe, expect, it } from 'vitest';
import { chatLine, hueOf, journalLine, prayerLine, richText, spoken, typing } from '../src/ui/chat';

describe('the conversation, drawn', () => {
  it('splits a spoken line into who and what, and leaves the rest alone', () => {
    expect(spoken('Zia : Bonjour : ça va ?')).toEqual({ who: 'Zia', words: 'Bonjour : ça va ?' });
    expect(spoken('Jean-Noël : oui')).toEqual({ who: 'Jean-Noël', words: 'oui' });
    expect(spoken('✨ Zia voit son rêve se réaliser (bâtir) : une maison')).toBeNull();
    expect(spoken('Roc-du-Midi a bien grandi.')).toBeNull();
  });

  it('puts the player at the end and without the "Toi :" the side already says', () => {
    const own = journalLine({ kind: 'creator', text: 'Toi : cueillez <les> baies' });
    expect(own).toContain('data-align="end"');
    expect(own).toContain('data-variant="primary"');
    expect(own).toContain('cueillez &lt;les&gt; baies');
    expect(own).not.toContain('Toi :');
    expect(journalLine({ kind: 'creator', text: 'Toi, au sanctuaire : merci' })).toContain('<div class="message-header">Au sanctuaire</div>');
  });

  it('gives a settler a name, an avatar and a bubble, and an event a marker', () => {
    const said = journalLine({ kind: 'settler', text: 'Zia : *sourit* d’accord' }, 'more', 'data-text="x"');
    expect(said).toContain('class="message entry settler more" data-align="start" data-text="x"');
    expect(said).toContain('<div class="message-header">Zia</div>');
    expect(said).toContain('<em>sourit</em>');
    expect(said).toMatch(/message-avatar"[^>]*style="--hue:\d+">Z</);
    // A gift is the player's doing but nobody's words; a dream come true names a settler without quoting them.
    expect(journalLine({ kind: 'creator', text: 'Une manne tombe du ciel.' })).toMatch(/^<div class="marker entry creator">/);
    expect(journalLine({ kind: 'settler', text: '✨ Zia voit son rêve se réaliser (bâtir) : une maison' })).toMatch(/^<div class="marker entry settler">/);
    expect(journalLine({ kind: 'learn', text: 'Ils savent <tisser>.' })).toContain('Ils savent &lt;tisser&gt;.');
    // Those it is about show their face, which says nothing more to whoever listens.
    const faced = journalLine({ kind: 'bond', text: 'Zia & Tom' }, '', 'data-person="3"', ['a.png', 'b.png']);
    expect(faced).toMatch(/^<div class="marker entry bond faced" data-person="3"/);
    expect(faced.match(/<img [^>]*alt="">/g)).toHaveLength(2);
    expect(faced).toContain('aria-hidden="true"');
    expect(faced).toContain('Zia &amp; Tom');
  });

  it('draws the sanctuary with the same pieces', () => {
    expect(chatLine({ kind: 'creator', text: 'Bonjour' })).toContain('data-align="end"');
    expect(chatLine({ kind: 'settler', text: 'Zia : Bonjour !' })).toContain('<div class="message-header">Zia</div>');
    expect(chatLine({ kind: 'settler', text: 'Une voix sans nom…' })).toContain('data-variant="muted"');
    expect(chatLine({ kind: 'system', text: 'Une coutume est née.' })).toMatch(/^<div class="marker">/);
    expect(prayerLine({ text: 'De la pluie !' })).toContain('data-variant="outline"');
    expect(typing('Zia & co')).toContain('Zia &amp; co réfléchit');
  });

  it('never lets what an LLM wrote become markup', () => {
    expect(richText('*<b>x</b>* <script>')).toBe('<em>&lt;b&gt;x&lt;/b&gt;</em> &lt;script&gt;');
    expect(hueOf('Zia')).toBe(hueOf('Zia'));
    expect(hueOf('Zia')).toBeGreaterThanOrEqual(0);
    expect(hueOf('Zia')).toBeLessThan(360);
  });
});
