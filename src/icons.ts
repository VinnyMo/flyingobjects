// Feather 4.29.2, MIT. The same local sprite serves every section.
export function icon(name: string) {
  return (
    '<svg class="icon" aria-hidden="true" focusable="false"><use href="/instrument-icons.svg#' +
    name +
    '"></use></svg>'
  );
}
