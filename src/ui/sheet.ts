/** On a phone, what can be passed on is a sheet over the village: up or down. Elsewhere it is always there, and none of this shows. */
export function raiseSheet(up: boolean): void {
  document.body.classList.toggle('sheet', up);
  document.getElementById('to-teach')?.setAttribute('aria-expanded', String(up));
}
