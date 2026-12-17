import { describe, expect, it } from 'vitest';
import { markdownToHtml } from './printTemplateMarkdown.js';

describe('markdownToHtml', () => {
  it('turns the template marks into formatting', () => {
    expect(markdownToHtml('**Rua** *1*\n~~velho~~')).toBe('<strong>Rua</strong> <em>1</em><br><del>velho</del>');
    expect(markdownToHtml('')).toBe('');
  });

  // The editor shows the HTML in a contentEditable box: markup typed in a template must never run
  it('escapes typed markup', () => {
    expect(markdownToHtml('<img src=x onerror=alert(1)> & co')).toBe('&lt;img src=x onerror=alert(1)&gt; &amp; co');
  });
});
