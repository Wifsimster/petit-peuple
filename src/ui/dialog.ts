/**
 * What every sheet laid on the world shares: its name at the top left, the way
 * out at the top right, and the same three ways to leave: that button, Escape,
 * a press beside the sheet. The name and the way out stay in view while the rest scrolls.
 */

export interface Head {
  title: string;
  /** A line under the title, when there is something to say. */
  note?: Node | string;
  /** Buttons that stand before the way out. */
  tools?: readonly HTMLElement[];
  /** What the way out says when pointed at. */
  leave?: string;
}

function make<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]>, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...kids);
  return node;
}

/** The way out: the same round button in the same corner, whatever the sheet. */
export function wayOut(dialog: HTMLDialogElement, title = 'Fermer (Échap)'): HTMLButtonElement {
  const out = make('button', { type: 'button', className: 'sheet-close', title, onclick: () => dialog.close() }, '✕');
  out.setAttribute('aria-label', 'Fermer');
  // The keyboard starts at the top of the sheet, where one reads from, and not on whatever comes first further down.
  out.autofocus = true;
  return out;
}

/** Gives a dialog its head; whoever opens it only has to fill the rest. */
export function headOf(dialog: HTMLDialogElement, { title, note, tools = [], leave }: Head): DocumentFragment {
  const name = make('h1', { id: `${dialog.id}-title` }, title);
  dialog.setAttribute('aria-labelledby', name.id);
  const head = document.createDocumentFragment();
  head.append(make('header', { className: 'sheet-head' }, name, ...tools, wayOut(dialog, leave)));
  if (note !== undefined) head.append(make('p', { className: 'note sheet-note' }, note));
  return head;
}

export interface Question {
  emoji: string;
  title: string;
  /** What happens, and what does not. */
  text: string;
  yes: string;
  no?: string;
  /** What is done cannot be undone: the answer that changes nothing is the one under the finger. */
  grave?: boolean;
}

/** Asks before doing. Escape, a press beside the card and closing it any other way all mean no. */
export function sure({ emoji, title, text, yes, no = 'Annuler', grave = false }: Question): Promise<boolean> {
  return new Promise((answer) => {
    const dialog = make('dialog', { className: `ask${grave ? ' grave' : ''}` });
    const name = make('h1', { id: 'ask-title' }, title);
    const said = make('p', { id: 'ask-text' }, text);
    const stay = make('button', { type: 'button', autofocus: grave, onclick: () => dialog.close() }, no);
    const go = make('button', { type: 'button', className: grave ? 'primary grave' : 'primary', autofocus: !grave, onclick: () => dialog.close('yes') }, yes);
    dialog.setAttribute('role', 'alertdialog');
    dialog.setAttribute('aria-labelledby', name.id);
    dialog.setAttribute('aria-describedby', said.id);
    dialog.append(make('span', { className: 'ask-art', ariaHidden: 'true' }, emoji), name, said, make('div', { className: 'dialog-actions' }, stay, go));
    leaveBeside(dialog);
    dialog.addEventListener('close', () => {
      dialog.remove();
      answer(dialog.returnValue === 'yes');
    });
    document.body.append(dialog);
    dialog.showModal();
  });
}

const beside = (dialog: HTMLElement, e: PointerEvent | MouseEvent): boolean => {
  const box = dialog.getBoundingClientRect();
  return e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom;
};

/** A press beside the sheet leaves it. Beside, not on its margin; and begun there, not a text selected too far. */
export function leaveBeside(dialog: HTMLDialogElement): void {
  let began = false;
  dialog.addEventListener('pointerdown', (e) => (began = e.target === dialog && beside(dialog, e)));
  dialog.addEventListener('click', (e) => {
    if (began && e.target === dialog && beside(dialog, e)) dialog.close();
    began = false;
  });
}
