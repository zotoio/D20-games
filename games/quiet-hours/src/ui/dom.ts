/** Safe DOM helpers — all dynamic text is assigned strictly via textContent. */
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs?: {
    className?: string;
    text?: string;
    id?: string;
    role?: string;
    ariaLabel?: string;
    dataPage?: string;
    dataModal?: string;
    title?: string;
    type?: string;
  },
  children?: readonly (HTMLElement | Text | null | undefined)[],
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (attrs?.className) node.className = attrs.className;
  if (attrs?.id) node.id = attrs.id;
  if (attrs?.text !== undefined) node.textContent = attrs.text;
  if (attrs?.role) node.setAttribute("role", attrs.role);
  if (attrs?.ariaLabel) node.setAttribute("aria-label", attrs.ariaLabel);
  if (attrs?.dataPage) node.setAttribute("data-page", attrs.dataPage);
  if (attrs?.dataModal) node.setAttribute("data-modal", attrs.dataModal);
  if (attrs?.title) node.title = attrs.title;
  if (attrs?.type && "type" in node) (node as HTMLButtonElement | HTMLInputElement).type = attrs.type;
  if (children) {
    for (const c of children) {
      if (c) node.appendChild(c);
    }
  }
  return node;
}

export function clear(node: HTMLElement): void {
  while (node.firstChild) node.removeChild(node.firstChild);
}
