import { describe, expect, it } from 'vitest';
import { sanitizeSvgContent } from '@/utils/sanitizeSvg';

describe('sanitizeSvgContent', () => {
  it('preserves valid SVG elements', () => {
    const raw = '<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="40" fill="#2563EB" /></svg>';
    expect(sanitizeSvgContent(raw)).toContain('<circle');
  });

  it('strips script tags, foreignObject, event handlers, and javascript: URIs', () => {
    const malicious =
      '<svg onload="alert(1)"><script>alert("xss")</script><foreignObject><div>hi</div></foreignObject><a href="javascript:alert(2)" onclick="steal()">link</a></svg>';
    const clean = sanitizeSvgContent(malicious);
    expect(clean).not.toContain('<script');
    expect(clean).not.toContain('foreignObject');
    expect(clean).not.toContain('onload');
    expect(clean).not.toContain('onclick');
    expect(clean).not.toContain('javascript:');
  });

  it('throws when root <svg> tag is missing', () => {
    expect(() => sanitizeSvgContent('<div>not an svg</div>')).toThrow();
  });
});
