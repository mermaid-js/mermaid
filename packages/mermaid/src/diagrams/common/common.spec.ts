import DOMPurify from 'dompurify';
import { afterEach, vi } from 'vitest';
import {
  sanitizeText,
  removeScript,
  parseGenericTypes,
  countOccurrence,
  hasBreaks,
  splitBreaks,
} from './common.js';

describe('when securityLevel is antiscript, all script must be removed', () => {
  /**
   * @param original - The original text
   * @param result - The expected sanitized text
   */
  function compareRemoveScript(original: string, result: string) {
    expect(removeScript(original).trim()).toEqual(result);
  }

  it('should remove all script block, script inline.', () => {
    const labelString = `1
		Act1: Hello 1<script src="http://abc.com/script1.js"></script>1
		<b>Act2</b>:
		1<script>
			alert('script run......');
		</script>1
	1`;
    const exactlyString = `1
		Act1: Hello 11
		<b>Act2</b>:
		11
	1`;
    compareRemoveScript(labelString, exactlyString);
  });

  it('should remove all javascript urls', () => {
    compareRemoveScript(
      `This is a <a href="javascript:runHijackingScript();">clean link</a> + <a href="javascript:runHijackingScript();">clean link</a>
  and <a href="javascript&colon;bypassedMining();">me too</a>`,
      `This is a <a>clean link</a> + <a>clean link</a>
  and <a>me too</a>`
    );
  });

  it('should detect malicious images', () => {
    compareRemoveScript(`<img onerror="alert('hello');">`, `<img>`);
  });

  it('should detect unsecured target attribute, if value is _blank then generate a secured link', () => {
    compareRemoveScript(
      `<a href="https://mermaid.js.org/" target="_blank">note about mermaid</a>`,
      `<a href="https://mermaid.js.org/" target="_blank" rel="noopener">note about mermaid</a>`
    );
  });

  it('should detect unsecured target attribute from links', () => {
    compareRemoveScript(
      `<a href="https://mermaid.js.org/" target="_self">note about mermaid</a>`,
      `<a href="https://mermaid.js.org/" target="_self">note about mermaid</a>`
    );
  });

  it('should detect iframes', () => {
    compareRemoveScript(
      `<iframe src="http://abc.com/script1.js"></iframe>
    <iframe src="http://example.com/iframeexample"></iframe>`,
      ''
    );
  });
});

describe('Sanitize text', () => {
  it('should remove script tag', () => {
    const maliciousStr = 'javajavascript:script:alert(1)';
    const result = sanitizeText(maliciousStr, {
      securityLevel: 'strict',
      flowchart: { htmlLabels: true },
    });
    expect(result).not.toContain('javascript:alert(1)');
  });

  it('should allow HTML tags in sandbox mode', () => {
    const htmlStr = '<p>This is a <strong>bold</strong> text</p>';
    const result = sanitizeText(htmlStr, {
      securityLevel: 'sandbox',
      flowchart: { htmlLabels: true },
    });
    expect(result).toContain('<p>');
    expect(result).toContain('<strong>');
    expect(result).toContain('</strong>');
    expect(result).toContain('</p>');
  });

  it('should remove script tags in sandbox mode', () => {
    const maliciousStr = '<p>Hello <script>alert(1)</script> world</p>';
    const result = sanitizeText(maliciousStr, {
      securityLevel: 'sandbox',
      flowchart: { htmlLabels: true },
    });
    expect(result).not.toContain('<script>');
    expect(result).not.toContain('alert(1)');
    expect(result).toContain('<p>');
    expect(result).toContain('Hello');
    expect(result).toContain('world');
  });
});

describe('generic parser', () => {
  it.each([
    ['test~T~', 'test<T>'],
    ['test~Array~Array~string~~~', 'test<Array<Array<string>>>'],
    ['test~Array~Array~string[]~~~', 'test<Array<Array<string[]>>>'],
    ['test ~Array~Array~string[]~~~', 'test <Array<Array<string[]>>>'],
    ['~test', '~test'],
    ['~test~T~', '~test<T>'],
  ])('should parse generic types: %s to %s', (input: string, expected: string) => {
    expect(parseGenericTypes(input)).toEqual(expected);
  });
});

it.each([
  ['', '', 0],
  ['', 'x', 0],
  ['test', 'x', 0],
  ['test', 't', 2],
  ['test', 'te', 1],
  ['test~T~', '~', 2],
  ['test~Array~Array~string~~~', '~', 6],
])(
  'should count `%s` to contain occurrences of `%s` to be `%i`',
  (str: string, substring: string, count: number) => {
    expect(countOccurrence(str, substring)).toEqual(count);
  }
);

describe('line breaks', () => {
  // `</br>` is malformed but common in the wild, and HTML parsers already treat it as a
  // `<br>`. It previously survived as literal text wherever labels render as SVG text.
  it.each(['<br>', '<br/>', '<br />', '<br  />', '</br>', '</br >', '<BR>', '</BR>'])(
    'splits on %s',
    (br) => {
      expect(splitBreaks(`first${br}second`)).toEqual(['first', 'second']);
      expect(hasBreaks(`first${br}second`)).toBe(true);
    }
  );

  it('does not treat unrelated markup as a break', () => {
    expect(hasBreaks('no breaks here')).toBe(false);
    expect(hasBreaks('<brochure>')).toBe(false);
    expect(splitBreaks('a<b>c')).toEqual(['a<b>c']);
  });

  it('reports the same result when called repeatedly', () => {
    // lineBreakRegex is global; testing it directly would advance lastIndex and alternate.
    expect([
      hasBreaks('a<br>b'),
      hasBreaks('<br>'),
      hasBreaks('a<br>b'),
      hasBreaks('<br>'),
    ]).toEqual([true, true, true, true]);
  });
});

describe('sanitizeText with the default DOMPurify config', () => {
  const config = { securityLevel: 'strict', htmlLabels: true } as const;

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('does not route labels through the shared DOMPurify instance', () => {
    const shared = vi.spyOn(DOMPurify, 'sanitize');
    sanitizeText('<p>Step 1</p>', config);
    sanitizeText('plain label', config);
    expect(shared).not.toHaveBeenCalled();
  });

  it('sanitizes exactly as the shared instance does with the same config', () => {
    removeScript('');
    const inputs = [
      'plain label',
      '<p>Step <b>1</b></p>',
      '<style>p { color: red }</style><p>styled</p>',
      '<img src=x onerror=alert(1)>',
      '<a href="https://mermaid.js.org/" target="_blank">link</a>',
      '<script>alert(1)</script>text',
      '<svg><g onload="alert(1)"><text>t</text></g></svg>',
      'a &amp; b &lt; c',
    ];
    for (const input of inputs) {
      const expected = DOMPurify.sanitize(removeScript(input), {
        FORBID_TAGS: ['style'],
      }).toString();
      expect(sanitizeText(input, config)).toBe(expected);
    }
  });

  it('keeps link targets in loose mode', () => {
    expect(
      sanitizeText('<a href="https://mermaid.js.org/" target="_blank">link</a>', {
        securityLevel: 'loose',
        htmlLabels: true,
      })
    ).toBe('<a href="https://mermaid.js.org/" target="_blank" rel="noopener">link</a>');
  });

  it('keeps existing rel tokens when adding noopener', () => {
    const loose = { securityLevel: 'loose', htmlLabels: true } as const;
    expect(
      sanitizeText(
        '<a href="https://mermaid.js.org/" target="_blank" rel="noreferrer">l</a>',
        loose
      )
    ).toBe('<a href="https://mermaid.js.org/" rel="noreferrer noopener" target="_blank">l</a>');
    expect(
      sanitizeText('<a href="https://mermaid.js.org/" target="_blank" rel="noopener">l</a>', loose)
    ).toBe('<a href="https://mermaid.js.org/" rel="noopener" target="_blank">l</a>');
  });
});

describe('sanitizeText under Trusted Types', () => {
  const config = { securityLevel: 'strict', htmlLabels: true } as const;

  /** Mimics `trusted-types dompurify` without `allow-duplicates`. */
  const stubTrustedTypes = (claimed = new Set<string>()) => {
    const createPolicy = vi.fn(
      (
        name: string,
        rules: { createHTML: (s: string) => string; createScriptURL: (s: string) => string }
      ) => {
        if (claimed.has(name)) {
          throw new TypeError(`Policy ${name} already exists`);
        }
        claimed.add(name);
        return { name, ...rules };
      }
    );
    vi.stubGlobal('trustedTypes', { createPolicy });
    return createPolicy;
  };

  const loadFresh = async () => {
    vi.resetModules();
    const { default: purify } = await import('dompurify');
    const common = await import('./common.js');
    return { purify, ...common };
  };

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.resetModules();
  });

  it('creates a single dompurify policy shared by every purifier', async () => {
    const createPolicy = stubTrustedTypes();
    const { purify, sanitizeText, removeScript } = await loadFresh();

    expect(removeScript('<b>a</b><script>x</script>')).toBe('<b>a</b>');
    expect(sanitizeText('<p>b</p><style>p{}</style>', config)).toBe('<p>b</p>');
    expect(purify.sanitize('<i>c</i>')).toBe('<i>c</i>');
    expect(createPolicy).toHaveBeenCalledTimes(1);
  });

  it('falls back to the global instance when the policy name is already taken', async () => {
    const createPolicy = stubTrustedTypes(new Set(['dompurify']));
    const { purify, sanitizeText } = await loadFresh();
    const shared = vi.spyOn(purify, 'sanitize');

    expect(sanitizeText('<p>b</p><style>p{}</style>', config)).toBe('<p>b</p>');
    expect(shared).toHaveBeenCalled();
    expect(createPolicy).toHaveBeenCalledWith('dompurify', expect.anything());
  });
});
