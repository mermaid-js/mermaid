import * as configApi from './config.js';
import { getDiagram, registerDiagram } from './diagram-api/diagramAPI.js';
import { detectType, getDiagramLoader } from './diagram-api/detectType.js';
import { UnknownDiagramError } from './errors.js';
import defaultConfig from './defaultConfig.js';
import { log } from './logger.js';
import type { LineJoin } from './diagram-api/sourceLines.js';
import { remapParseErrorLines } from './diagram-api/sourceLines.js';
import { encodeColumns, encodeEntities } from './utils.js';
import { validateGridPlacementCoordinates } from './utils/gridPlacement.js';
import type { DetailedError } from './utils.js';
import type { DiagramCode, DiagramDefinition, DiagramMetadata } from './diagram-api/types.js';
import type { MermaidConfig } from './config.type.js';

// eslint-disable-next-line @typescript-eslint/no-redundant-type-constituents
export type ParseErrorFunction = (err: string | DetailedError | unknown, hash?: any) => void;

/** Registers the diagram `type` from its loader, unless it is registered already. */
const ensureDiagramRegistered = async (type: string): Promise<void> => {
  try {
    getDiagram(type);
  } catch {
    const loader = getDiagramLoader(type);
    if (!loader) {
      throw new UnknownDiagramError(`Diagram ${type} not found.`);
    }
    // Diagram not available, loading it.
    // new diagram will try getDiagram again and if fails then it is a valid throw
    const { id, diagram } = await loader();
    registerDiagram(id, diagram);
  }
};

const prepareDb = (
  { db, parser, init }: Pick<DiagramDefinition, 'db' | 'parser' | 'init'>,
  config: MermaidConfig,
  metadata: Pick<DiagramMetadata, 'title'>
) => {
  if (parser.parser) {
    // The parser.parser.yy is only present in JISON parsers. So, we'll only set if required.
    parser.parser.yy = db;
  }
  db.clear?.();
  init?.(config);
  // This block was added for legacy compatibility. Use frontmatter instead of adding more special cases.
  if (metadata.title) {
    db.setDiagramTitle?.(metadata.title);
  }
};

/**
 * `joins` of `text`, moved to the columns of `encodeEntities(text)`, which the parser reports.
 * The encoding works within a line, so a join keeps its line and moves with the character it
 * starts at; each line with joins is encoded once.
 */
const encodedJoins = (text: string, joins: readonly LineJoin[]): LineJoin[] => {
  const lines = text.split('\n');
  const encoded: LineJoin[] = [];
  for (let first = 0; first < joins.length; ) {
    const { line } = joins[first];
    let end = first;
    while (end < joins.length && joins[end].line === line) {
      end++;
    }
    const lineJoins = joins.slice(first, end);
    const columns = encodeColumns(
      lines[line - 1],
      lineJoins.map(({ column }) => column)
    );
    lineJoins.forEach((join, index) => encoded.push({ ...join, column: columns[index] }));
    first = end;
  }
  return encoded;
};

/**
 * The text the parser of a diagram with `db` reads, the source line of each of its lines, and
 * where a line goes on with text from another source line.
 *
 * Diagrams that report source positions set `preserveCommentsWhenParsing`
 * so that parser positions stay meaningful in original-source space. Every
 * other diagram parses the comment-stripped text, as before.
 *
 * `cleaned` is `withComments` with the comment lines removed, so the two
 * can differ without bound — a diagram padded with `%%` comments has a tiny
 * `cleaned` and an arbitrarily large `withComments`. Whichever string we
 * pick is the one the lexer walks, so the cap is enforced here, on the
 * string actually being handed over, rather than on `cleaned` alone. This
 * covers `parse()` as well as `render()`; only the latter has its own
 * truncation path.
 */
const selectSource = (code: DiagramCode, db: DiagramDefinition['db'], config: MermaidConfig) => {
  const cleaned = {
    text: code.cleaned,
    sourceLines: code.cleanedSourceLines ?? [],
    joins: code.cleanedJoins ?? [],
  };
  if (!db.preserveCommentsWhenParsing || !code.withComments) {
    return cleaned;
  }
  const maxTextSize = config.maxTextSize ?? defaultConfig.maxTextSize;
  if (code.withComments.length > maxTextSize) {
    log.warn(
      `Comment-preserving source exceeds maxTextSize (${code.withComments.length} > ${maxTextSize}); parsing the comment-stripped text instead. Reported source positions will not account for comment lines.`
    );
    return cleaned;
  }
  return {
    text: code.withComments,
    sourceLines: code.withCommentsSourceLines ?? [],
    joins: code.withCommentsJoins ?? [],
  };
};

/**
 * An object representing a parsed mermaid diagram definition.
 * @privateRemarks This is exported as part of the public mermaidAPI.
 */
export class Diagram {
  public static async fromText(
    codeObjectOrText: DiagramCode | string,
    metadata: Pick<DiagramMetadata, 'title'> = {}
  ) {
    // Accept either a raw string (legacy callers) or a DiagramCode object from
    // preprocessDiagram(). When given a string we normalise to a minimal code
    // object so downstream selection logic stays consistent.
    const code: DiagramCode =
      typeof codeObjectOrText === 'string'
        ? { raw: codeObjectOrText, cleaned: codeObjectOrText }
        : codeObjectOrText;
    // A mutable copy: third-party detectors and `init()` hooks may still write to it.
    // TODO(v13, frozen config): pass `configApi.getConfig()` and document `DiagramDetector`
    // and `DiagramDefinition.init` as receiving a read-only config.
    const config = configApi.getConfigCopy();
    const type = detectType(code.cleaned, config);
    await ensureDiagramRegistered(type);
    const { db, parser, renderer, init } = getDiagram(type);
    prepareDb({ db, parser, init }, config, metadata);
    const source = selectSource(code, db, config);
    const textToParse = encodeEntities(source.text) + '\n';
    // Pass frontmatter line offset so positions can be adjusted to match the
    // original source (which includes frontmatter) shown in the editor.
    if (code.frontmatterLineOffset) {
      db.setFrontmatterLineOffset?.(code.frontmatterLineOffset);
    }
    try {
      await parser.parse(textToParse);
    } catch (error) {
      remapParseErrorLines(error, source.sourceLines, encodedJoins(source.text, source.joins));
      throw error;
    }
    // Validate configured placements for every diagram type without loading the layout renderer.
    // Diagram DBs validate their own inline placement metadata through the hook below.
    if (config.layout === 'grid') {
      validateGridPlacementCoordinates(config.grid?.placements, []);
    }
    db.validate?.();
    return new Diagram(type, textToParse, db, parser, renderer);
  }

  private constructor(
    public type: string,
    public text: string,
    public db: DiagramDefinition['db'],
    public parser: DiagramDefinition['parser'],
    public renderer: DiagramDefinition['renderer']
  ) {}

  async render(id: string, version: string) {
    await this.renderer.draw(this.text, id, version, this);
  }

  getParser() {
    return this.parser;
  }

  getType() {
    return this.type;
  }
}
