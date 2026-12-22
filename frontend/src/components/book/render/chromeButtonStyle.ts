interface Options {
  open?: boolean;
  /** Phone-bar buttons also tint their fill while open. */
  tintOpen?: boolean;
}

export const chromeButtonStyle = ({ open = false, tintOpen = false }: Options = {}) => ({
  background: open && tintOpen ? 'var(--book-brass-soft)' : 'var(--book-pop)',
  color: 'var(--book-ink)',
  boxShadow: open ? '0 0 0 1.5px var(--book-brass)' : '0 0 0 1px var(--book-rule-strong)',
});
