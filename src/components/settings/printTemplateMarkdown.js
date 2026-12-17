/**
 * The print template is stored as light markdown (**bold**, *italic*, ~~strike~~, line breaks) and edited as HTML
 * in a contentEditable box. Typed text is always escaped: markup typed in a template never runs.
 */
export const markdownToHtml = (md) => {
  if (!md) return '';
  let html = String(md)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  html = html.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
  html = html.replace(/~~(.*?)~~/g, '<del>$1</del>');
  html = html.replace(/\*(.*?)\*/g, '<em>$1</em>');
  html = html.replace(/\n/g, '<br>');
  return html;
};

export const htmlToMarkdown = (html) => {
  if (!html) return '';
  const tempDiv = document.createElement('div');
  tempDiv.innerHTML = html;

  function traverse(node) {
    if (node.nodeType === Node.TEXT_NODE) return node.textContent;
    if (node.nodeType === Node.ELEMENT_NODE) {
      const tag = node.tagName.toLowerCase();
      let inner = '';
      node.childNodes.forEach((child) => { inner += traverse(child); });
      if (tag === 'strong' || tag === 'b' || node.style?.fontWeight === 'bold' || Number(node.style?.fontWeight) >= 700) return inner ? `**${inner}**` : '';
      if (tag === 'em' || tag === 'i' || node.style?.fontStyle === 'italic') return inner ? `*${inner}*` : '';
      if (tag === 'del' || tag === 's' || tag === 'strike' || node.style?.textDecoration?.includes('line-through')) return inner ? `~~${inner}~~` : '';
      if (tag === 'br') return '\n';
      if (tag === 'div' || tag === 'p') return inner ? `\n${inner}` : '';
      return inner;
    }
    return '';
  }

  return traverse(tempDiv).replace(/^\n+/, '');
};
