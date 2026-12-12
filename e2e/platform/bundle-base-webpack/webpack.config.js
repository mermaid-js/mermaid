// webpack app for @mermaid-js/mermaid-base (spec #1704, #1721).
import { fileURLToPath } from 'node:url';

export default {
  mode: 'production',
  entry: {
    'src/base': './src/base.js',
  },
  output: {
    path: fileURLToPath(new URL('dist', import.meta.url)),
    filename: '[name].js',
    chunkFilename: 'chunks/[name]-[contenthash].js',
    publicPath: '/',
    clean: true,
  },
  // The test maps each chunk to the packages in it through its source map.
  devtool: 'source-map',
};
