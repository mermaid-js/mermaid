/**
 * Persistent child-process worker for TypeScript typechecking (`mode: 'check'`) and emit
 * (`mode: 'emit'`). Loads `typescript` once per worker process and creates a fresh, completely
 * isolated `CompilerHost` and `Program` for every request so cross-project state can never leak.
 */
import { mkdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import ts from 'typescript';

export type TsWorkerMode = 'check' | 'emit';

export interface TsWorkerRequest {
  readonly id: number;
  readonly mode: TsWorkerMode;
  readonly cwd: string;
  readonly project: string;
  readonly buildInfoFile?: string;
  readonly color?: boolean;
}

export interface TsWorkerResponse {
  readonly id: number;
  readonly ok: boolean;
  readonly output: string;
  readonly ms: number;
}

export interface TsWorkerShutdown {
  readonly shutdown: true;
}

function resolveConfigPath(cwd: string, project: string): string {
  const full = resolve(cwd, project);
  try {
    if (statSync(full).isDirectory()) return join(full, 'tsconfig.json');
  } catch {
    // Let TypeScript report the missing config diagnostic.
  }
  return full;
}

function formatDiagnostics(
  diagnostics: readonly ts.Diagnostic[],
  cwd: string,
  color: boolean
): string {
  if (diagnostics.length === 0) return '';
  const host: ts.FormatDiagnosticsHost = {
    getCanonicalFileName: (p) => (ts.sys.useCaseSensitiveFileNames ? p : p.toLowerCase()),
    getCurrentDirectory: () => cwd,
    getNewLine: () => ts.sys.newLine,
  };
  return color
    ? ts.formatDiagnosticsWithColorAndContext(diagnostics, host)
    : ts.formatDiagnostics(diagnostics, host);
}

function checkProject(
  config: unknown,
  configPath: string,
  buildInfoFile?: string
): readonly ts.Diagnostic[] {
  if (buildInfoFile) mkdirSync(dirname(buildInfoFile), { recursive: true });
  const overrides: ts.CompilerOptions = buildInfoFile
    ? { incremental: true, tsBuildInfoFile: buildInfoFile, noEmit: true }
    : { noEmit: true };
  const parsed = ts.parseJsonConfigFileContent(
    config,
    ts.sys,
    dirname(configPath),
    overrides,
    configPath
  );
  const host = ts.createIncrementalCompilerHost(parsed.options);
  const program = ts.createIncrementalProgram({
    rootNames: parsed.fileNames,
    options: parsed.options,
    host,
    projectReferences: parsed.projectReferences,
    configFileParsingDiagnostics: parsed.errors,
  });
  const diagnostics: ts.Diagnostic[] = [
    ...program.getConfigFileParsingDiagnostics(),
    ...program.getOptionsDiagnostics(),
    ...program.getSyntacticDiagnostics(),
    ...program.getGlobalDiagnostics(),
    ...program.getSemanticDiagnostics(),
  ];
  if (parsed.options.declaration || parsed.options.composite) {
    diagnostics.push(...program.getDeclarationDiagnostics());
  }
  if (buildInfoFile) {
    // Only write the .tsbuildinfo file; never emit .js or .d.ts into the workspace.
    const buildInfoResult = program.emit(undefined, (fileName, text, writeByteOrderMark) => {
      if (fileName.endsWith('.tsbuildinfo')) ts.sys.writeFile(fileName, text, writeByteOrderMark);
    });
    diagnostics.push(...buildInfoResult.diagnostics);
  }
  return ts.sortAndDeduplicateDiagnostics(diagnostics);
}

function emitProject(config: unknown, configPath: string): readonly ts.Diagnostic[] {
  const parsed = ts.parseJsonConfigFileContent(config, ts.sys, dirname(configPath), {}, configPath);
  const host = ts.createCompilerHost(parsed.options);
  const program = ts.createProgram({
    rootNames: parsed.fileNames,
    options: parsed.options,
    host,
    projectReferences: parsed.projectReferences,
    configFileParsingDiagnostics: parsed.errors,
  });
  const preEmit = ts.getPreEmitDiagnostics(program);
  const emitResult = program.emit();
  return ts.sortAndDeduplicateDiagnostics([...preEmit, ...emitResult.diagnostics]);
}

/** Runs one TypeScript project in complete isolation and returns its diagnostics and timing. */
export function runTsProject(req: TsWorkerRequest): TsWorkerResponse {
  const start = performance.now();
  const prevCwd = process.cwd();
  process.chdir(req.cwd);
  try {
    const configPath = resolveConfigPath(req.cwd, req.project);
    const raw = ts.readConfigFile(configPath, (path) => ts.sys.readFile(path));
    if (raw.error) {
      return {
        id: req.id,
        ok: false,
        output: formatDiagnostics([raw.error], req.cwd, req.color === true),
        ms: performance.now() - start,
      };
    }
    const config: unknown = raw.config;
    const diagnostics =
      req.mode === 'check'
        ? checkProject(config, configPath, req.buildInfoFile)
        : emitProject(config, configPath);
    const ok = !diagnostics.some((d) => d.category === ts.DiagnosticCategory.Error);
    return {
      id: req.id,
      ok,
      output: formatDiagnostics(diagnostics, req.cwd, req.color === true),
      ms: performance.now() - start,
    };
  } finally {
    process.chdir(prevCwd);
  }
}

if (typeof process.send === 'function') {
  process.on('message', (msg: TsWorkerRequest | TsWorkerShutdown) => {
    if ('shutdown' in msg) {
      process.exit(0);
    }
    try {
      process.send?.(runTsProject(msg));
    } catch (error) {
      const message = error instanceof Error ? (error.stack ?? error.message) : String(error);
      const failure: TsWorkerResponse = {
        id: msg.id,
        ok: false,
        output: `${message}\n`,
        ms: 0,
      };
      process.send?.(failure);
    }
  });
}
