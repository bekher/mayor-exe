// Small helpers for the parts of the map that are built without React.

type Tags = HTMLElementTagNameMap;

export function el<K extends keyof Tags>(
  tag: K,
  className = '',
  ...children: (Node | string)[]
): Tags[K] {
  const element = document.createElement(tag);
  if (className) element.className = className;
  element.append(...children);
  return element;
}

export function button(text: string, onClick: () => void, className = '') {
  const element = el('button', className, text);
  element.type = 'button';
  element.addEventListener('click', onClick);
  return element;
}

/** Finds a part of the page that the React chrome always renders. */
export function part<T extends Element>(
  root: ParentNode,
  selector: string,
  type: new () => T,
): T {
  const element = root.querySelector(selector);
  if (!(element instanceof type)) throw Error('Missing ' + selector);
  return element;
}
