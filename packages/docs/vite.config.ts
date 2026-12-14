import { defineConfig, searchForWorkspaceRoot } from 'vite';
import type { PluginOption, Plugin } from 'vite';
import path from 'path';
import fs from 'fs';
import Components from 'unplugin-vue-components/vite';
import Icons from 'unplugin-icons/vite';
import { FileSystemIconLoader } from 'unplugin-icons/loaders';
import Unocss from 'unocss/vite';
import { presetAttributify, presetIcons, presetUno } from 'unocss';
import { resolve } from 'pathe';
import fg from 'fast-glob';
import { getPlausibleSettings } from './.vitepress/plausibleSettings.js';

const virtualModuleId = 'virtual:mermaid-config';
const resolvedVirtualModuleId = '\0' + virtualModuleId;
const packagesRoot = path.resolve(__dirname, '..');

function workspacePackagePlugin(): Plugin {
  return {
    name: 'mermaid-workspace-source',
    enforce: 'pre',
    resolveId(source) {
      if (source === 'mermaid') return path.join(packagesRoot, 'mermaid/src/index.ts');
      if (source.startsWith('mermaid/fonts/')) {
        const file = source.slice('mermaid/fonts/'.length);
        return path.join(packagesRoot, 'mermaid/src/generated/fonts', file);
      }
      if (!source.startsWith('@mermaid-js/')) return undefined;
      const rest = source.slice('@mermaid-js/'.length);
      const slash = rest.indexOf('/');
      const pkgDir = slash < 0 ? rest : rest.slice(0, slash);
      const subpath = slash < 0 ? '.' : `./${rest.slice(slash + 1)}`;
      const pkgJsonPath = path.join(packagesRoot, pkgDir, 'package.json');
      if (!fs.existsSync(pkgJsonPath)) return undefined;
      const pkgJson = JSON.parse(fs.readFileSync(pkgJsonPath, 'utf8')) as {
        exports?: Record<string, Record<string, string> | string>;
      };
      const entry = pkgJson.exports?.[subpath];
      const target =
        typeof entry === 'string'
          ? entry
          : entry?.['mermaid-source'] ?? entry?.default;
      return target ? path.join(packagesRoot, pkgDir, target) : undefined;
    },
  };
}

export default defineConfig({
  define: {
    __DOCS_HOSTNAME__: JSON.stringify(process.env.DOCS_HOSTNAME ?? 'mermaid.js.org'),
    __DOCS_PLAUSIBLE__: JSON.stringify(getPlausibleSettings()),
  },
  build: {
    target: 'modules',
  },
  optimizeDeps: {
    exclude: ['vitepress'],
  },
  resolve: {
    conditions: ['mermaid-source', 'module', 'browser', 'development|production'],
    dedupe: [
      '@codemirror/state',
      '@codemirror/view',
      '@codemirror/language',
      '@codemirror/commands',
      '@codemirror/autocomplete',
      '@codemirror/lint',
      '@lezer/common',
      '@lezer/highlight',
      '@lezer/lr',
    ],
    alias: {
      '@codemirror/state': path.resolve(__dirname, 'node_modules/@codemirror/state'),
      '@codemirror/view': path.resolve(__dirname, 'node_modules/@codemirror/view'),
      '@codemirror/language': path.resolve(__dirname, 'node_modules/@codemirror/language'),
      '@codemirror/commands': path.resolve(__dirname, 'node_modules/@codemirror/commands'),
      '@codemirror/autocomplete': path.resolve(__dirname, 'node_modules/@codemirror/autocomplete'),
      '@codemirror/lint': path.resolve(__dirname, 'node_modules/@codemirror/lint'),
      '@lezer/common': path.resolve(__dirname, 'node_modules/@lezer/common'),
      '@lezer/highlight': path.resolve(__dirname, 'node_modules/@lezer/highlight'),
      '@lezer/lr': path.resolve(__dirname, 'node_modules/@lezer/lr'),
    },
  },
  plugins: [
    workspacePackagePlugin(),
    // @ts-ignore This package has an incorrect exports.
    Components({
      include: [/\.vue/, /\.md/],
      dirs: '.vitepress/components',
      dts: '.vitepress/components.d.ts',
    }) as Plugin,
    Icons({
      compiler: 'vue3',
      customCollections: {
        brand: FileSystemIconLoader('./.vitepress/icons/brand'),
        'logos-mono': monochromeLogo,
      },
    }) as Plugin,
    // @ts-ignore This package has an incorrect exports.
    Unocss({
      safelist: mdiClassesInSources(),
      shortcuts: [
        [/^mdi-([\w-]+)$/, ([, name]) => `before:i-mdi-${name}`],
        [
          'btn',
          'px-4 py-1 rounded inline-flex justify-center gap-2 text-white leading-30px children:mya !no-underline cursor-pointer disabled:cursor-default disabled:bg-gray-600 disabled:opacity-50',
        ],
      ],
      presets: [
        presetUno({
          dark: 'media',
        }),
        presetAttributify(),
        presetIcons({
          scale: 1.2,
          customizations: {
            iconCustomizer(collection, _icon, props) {
              if (collection === 'mdi') {
                props.width = '1em';
                props.height = '1em';
              }
            },
          },
        }),
      ],
    }) as unknown as Plugin,
    IncludesPlugin(),
    {
      name: 'fix-virtual',
      resolveId(id: string) {
        if (id === virtualModuleId) {
          return resolvedVirtualModuleId;
        }
      },
      load(id: string) {
        if (id === resolvedVirtualModuleId) {
          return `export default ${JSON.stringify({
            securityLevel: 'loose',
            startOnLoad: false,
          })};`;
        }
      },
    } as PluginOption,
  ],
  server: {
    cors: {
      origin: '*',
    },
    fs: {
      allow: [searchForWorkspaceRoot(process.cwd()), path.resolve(__dirname, '../..')],
    },
  },
});

function IncludesPlugin(): Plugin {
  return {
    name: 'include-plugin',
    enforce: 'pre',
    transform(code: string, id: string): string | undefined {
      let changed = false;
      code = code.replace(/\[@@include]\((.*?)\)/, (_: string, url: string): string => {
        changed = true;
        const full = resolve(id, url);
        return fs.readFileSync(full, 'utf-8');
      });
      if (changed) {
        return code;
      }
    },
  } as Plugin;
}

function mdiClassesInSources(): string[] {
  const files = fg.sync(['.vitepress/**/*.{ts,vue}', '**/*.md'], {
    cwd: __dirname,
    ignore: ['node_modules/**', '.vitepress/dist/**', '.vitepress/cache/**'],
  });
  const names = files.flatMap(
    (file) => fs.readFileSync(path.join(__dirname, file), 'utf8').match(/\bmdi-[a-z0-9-]+/g) ?? []
  );
  return [...new Set(names)];
}

function monochromeLogo(name: string): string | undefined {
  const set = JSON.parse(
    fs.readFileSync(path.join(__dirname, 'node_modules/@iconify-json/logos/icons.json'), 'utf8')
  ) as { width: number; height: number; icons: Record<string, { body: string; width?: number; height?: number }> };
  const icon = set.icons[name];
  if (!icon) return undefined;
  const body = icon.body.replace(/fill="#[0-9a-f]{6}"/g, 'fill="currentColor"');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${icon.width ?? set.width} ${icon.height ?? set.height}">${body}</svg>`;
}
