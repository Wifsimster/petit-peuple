import { knowledgeTree } from '../sim/knowledge';
import type { GameState } from '../sim/types';
import { SKILLS } from '../sim/catalog';
import { SOURCES } from '../sim/sources';
import './knowledge.css';

const escape = (s: string): string => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export function knowledgeHtml(state: GameState): string {
  const nodes = knowledgeTree(state);
  if (!nodes.length) return '<p class="empty">Rien encore. Leur arbre grandira avec leurs découvertes.</p>';
  const rows = new Map<number, number>();
  const positions = new Map(nodes.map((n) => {
    const row = rows.get(n.depth) ?? 0;
    rows.set(n.depth, row + 1);
    return [n.name, { x: n.depth * 220 + 12, y: row * 128 + 12 }];
  }));
  const width = (Math.max(...nodes.map((n) => n.depth)) + 1) * 220;
  const height = Math.max(...rows.values()) * 128 + 24;
  const edges = nodes.flatMap((n) => n.parents.map((p) => {
    const a = positions.get(p)!;
    const b = positions.get(n.name)!;
    return `<path d="M${a.x + 192},${a.y + 48} C${a.x + 210},${a.y + 48} ${b.x - 18},${b.y + 48} ${b.x},${b.y + 48}"/>`;
  })).join('');
  return `<p class="knowledge-note">🌱 Acquis · 💡 En cours<br>Les liens montrent leurs fondations. La suite naît de leurs choix.</p><div class="knowledge-scroll" tabindex="0" aria-label="Arbre des savoirs, défilement horizontal"><div class="knowledge-tree" style="width:${width}px;height:${height}px"><svg width="${width}" height="${height}" aria-hidden="true">${edges}</svg><ol>${nodes.map((n) => {
    const p = positions.get(n.name)!;
    const skill = state.known.find((id) => SKILLS[id].name === n.name);
    const source = skill ? SOURCES[skill] : undefined;
    const label = `${n.emoji} ${escape(n.name)}`;
    const heading = source && /^https?:\/\//i.test(source.url) ? `<a href="${escape(source.url)}" target="_blank" rel="noopener noreferrer" title="Source : ${escape(source.label)}">${label}</a>` : label;
    const percent = Math.round(Math.max(0, Math.min(1, n.progress ?? 0)) * 100);
    return `<li class="knowledge-node ${n.status}" style="left:${p.x}px;top:${p.y}px" title="${escape(n.desc)}"><strong>${heading}</strong><small>${n.status === 'acquired' ? 'Acquis' : `En cours · ${percent} %`}</small>${n.parents.length ? `<span>↳ ${escape(n.parents.join(' + '))}</span>` : '<span>Première fondation</span>'}${n.status === 'researching' ? `<progress value="${percent}" max="100" aria-label="Progression de ${escape(n.name)}"></progress>` : ''}</li>`;
  }).join('')}</ol></div></div>`;
}
