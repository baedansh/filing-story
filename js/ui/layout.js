// Centres each summary divider in the empty space before the next column.
export function placeDividers(list) {
  const cells = [...list.children];
  const columns = getComputedStyle(list).gridTemplateColumns.split(' ').length;
  // Measure the text itself: dt and dd boxes are as wide as the whole cell.
  const textWidth = (cell) => {
    const range = document.createRange();
    const rights = [...cell.children].map((child) => {
      range.selectNodeContents(child);
      return range.getBoundingClientRect().right;
    });
    return Math.max(...rights) - cell.getBoundingClientRect().left;
  };
  // One position per column, so lines stay aligned when the facts wrap into two rows.
  const widest = Array.from({ length: columns }, (_, c) => Math.max(0, ...cells.filter((_, i) => i % columns === c).map(textWidth)));
  cells.forEach((cell, i) => {
    const column = i % columns;
    cell.classList.toggle('divided', column < columns - 1 && i < cells.length - 1);
    cell.style.setProperty('--divider', `${(widest[column] + cell.getBoundingClientRect().width) / 2}px`);
  });
}
