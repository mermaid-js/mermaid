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

  it('should preserve target and add rel="noopener" on SVG anchor elements', () => {
    const sanitized = removeScript(
      `<svg><a href="https://mermaid.js.org/" target="_blank">note about mermaid</a></svg>`
    );
    expect(sanitized).toContain('target="_blank"');
    expect(sanitized).toContain('rel="noopener"');
  });

  it('should not promote an input data-temp-href-target attribute into target', () => {
    const sanitized = removeScript(
      `<svg><a href="https://mermaid.js.org/" data-temp-href-target="_blank">note about mermaid</a></svg>`
    );
    expect(sanitized).not.toContain(' target=');
    expect(sanitized).not.toContain('rel="noopener"');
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

  it('should respect dompurifyConfig FORBID_ATTR target for both HTML and SVG anchors', () => {
    const htmlLink = '<a href="https://mermaid.js.org/" target="_blank">note</a>';
    const svgLink = '<svg><a href="https://mermaid.js.org/" target="_blank">note</a></svg>';
    const config = {
      securityLevel: 'strict' as const,
      flowchart: { htmlLabels: true },
      dompurifyConfig: { FORBID_ATTR: ['target'] },
    };

    expect(sanitizeText(htmlLink, config)).not.toContain('target=');
    expect(sanitizeText(svgLink, config)).not.toContain('target=');
    expect(
      sanitizeText(htmlLink, {
        securityLevel: 'strict',
        flowchart: { htmlLabels: true },
        dompurifyConfig: { ALLOWED_ATTR: ['href'], ADD_ATTR: ['target'] },
      })
    ).toContain('target="_blank"');
    expect(
      sanitizeText(svgLink, {
        securityLevel: 'strict',
        flowchart: { htmlLabels: true },
        dompurifyConfig: { ALLOWED_ATTR: ['href'], ADD_ATTR: ['target'] },
      })
    ).toContain('target="_blank"');
    expect(
      sanitizeText(htmlLink, {
        securityLevel: 'strict',
        flowchart: { htmlLabels: true },
        dompurifyConfig: { ALLOWED_ATTR: ['href'], ADD_ATTR: ['TARGET'] },
      })
    ).toContain('target="_blank"');
    expect(
      sanitizeText(htmlLink, {
        securityLevel: 'strict',
        flowchart: { htmlLabels: true },
        dompurifyConfig: {
          ALLOWED_ATTR: ['href'],
          ADD_ATTR: (name, tag) => name === 'target' && tag === 'a',
        },
      })
    ).toContain('target="_blank"');
    expect(
      sanitizeText(svgLink, {
        securityLevel: 'strict',
        flowchart: { htmlLabels: true },
        dompurifyConfig: {
          ALLOWED_ATTR: ['href'],
          FORBID_ATTR: ['TARGET'],
          ADD_ATTR: (name, tag) => name === 'target' && tag === 'a',
        },
      })
    ).not.toContain('target=');
    expect(
      sanitizeText(svgLink, {
        securityLevel: 'strict',
        flowchart: { htmlLabels: true },
      })
    ).toContain('target="_blank"');
  });

  it('preserves existing rel tokens when adding noopener to SVG links with target="_blank"', () => {
    const svgWithNoreferrer =
      '<svg><a href="https://example.com" target="_blank" rel="noreferrer">link</a></svg>';
    const sanitized = sanitizeText(svgWithNoreferrer, {
      securityLevel: 'strict',
      flowchart: { htmlLabels: true },
    });
    expect(sanitized).toContain('target="_blank"');
    expect(sanitized).toContain('rel="noreferrer noopener"');

    const svgWithNoopener =
      '<svg><a href="https://example.com" target="_blank" rel="noopener noreferrer">link</a></svg>';
    expect(
      sanitizeText(svgWithNoopener, {
        securityLevel: 'strict',
        flowchart: { htmlLabels: true },
      })
    ).toContain('rel="noopener noreferrer"');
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
