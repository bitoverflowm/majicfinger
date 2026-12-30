const path = require('path')
const webpack = require('webpack')
const { withNextVideo } = require('next-video/process')

const duckdbBrowserEntry = path.join(
  __dirname,
  'node_modules',
  '@duckdb',
  'duckdb-wasm',
  'dist',
  'duckdb-browser.mjs',
)

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Next runs lint and typecheck together after compile. On an 8 GB builder
  // that overlap is killed for memory. `npm run build` runs both checks after
  // this process exits, and keeps the 6144 MB compile heap.
  eslint: {
    ignoreDuringBuilds: true,
  },
  typescript: {
    ignoreBuildErrors: true,
  },
  async redirects() {
    return [
      {
        source: '/tools',
        destination: '/',
        permanent: true,
      },
      {
        source: '/polymarket-live',
        destination: '/polymarket-live-data',
        permanent: true,
      },
      {
        source: '/polymarket-live/',
        destination: '/polymarket-live-data',
        permanent: true,
      },
    ]
  },
  async headers() {
    return [
      {
        source: '/polymarket-metadata',
        headers: [
          {
            key: 'Link',
            value: '<https://lycheedata.com>; rel=preconnect',
          },
        ],
      },
      {
        source: '/:username/charts/:slug*',
        headers: [
          {
            key: 'Content-Security-Policy',
            value: "frame-ancestors *",
          },
        ],
      },
      {
        source: '/:username/dashboards/:slug*',
        headers: [
          {
            key: 'Content-Security-Policy',
            value: "frame-ancestors *",
          },
        ],
      },
      // Formualizer Worker WASM must be application/wasm for ES module imports.
      {
        source: '/sheet-formula/vendor/pkg/:file*.wasm',
        headers: [
          {
            key: 'Content-Type',
            value: 'application/wasm',
          },
          {
            key: 'Cache-Control',
            value: 'public, max-age=31536000, immutable',
          },
        ],
      },
      {
        source: '/jarvis/wakeword/:file*.wasm',
        headers: [
          {
            key: 'Content-Type',
            value: 'application/wasm',
          },
          {
            key: 'Cache-Control',
            value: 'public, max-age=31536000, immutable',
          },
        ],
      },
      {
        source: '/jarvis/wakeword/:file*',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=31536000, immutable',
          },
        ],
      },
    ]
  },
  // formualizer stays off transpilePackages: its bundler-target .wasm breaks webpack parse.
  // Browser loads it via /public Worker + vendored npm copy; avoid esm.sh rewrite
  // which drops WASM start and throws "(void 0) is not a function". Node tests import directly.
  // onnxruntime-web ships ESM wasm bundles that use import.meta; leave them untranspiled.
  transpilePackages: ["@nivo", "@duckdb/duckdb-wasm", "apache-arrow", "react-tweet", "maplibre-gl", "@livekit/wakeword"],
  experimental: {
    esmExternals: 'loose',
    // The marketing nav reads content/ at request time; Vercel functions only ship traced files.
    outputFileTracingIncludes: {
      '/**': ['./content/**/*'],
    },
  },
  webpack: (config, { isServer, dev }) => {
    // Dev-only: mitigate intermittent ChunkLoadError on first open (layout chunk requested
    // before compile finishes). See https://github.com/vercel/next.js/issues/66526
    if (dev && !isServer) {
      config.output = {
        ...config.output,
        chunkLoadTimeout: 300000,
      }
    }
    // One Yjs module instance: @blocknote/core nests y-prosemirror; duplicate copies break
    // instanceof / constructor checks (https://github.com/yjs/yjs/issues/438).
    config.resolve.alias = {
      ...config.resolve.alias,
      yjs: path.join(__dirname, 'node_modules', 'yjs'),
      'y-protocols': path.join(__dirname, 'node_modules', 'y-protocols'),
      lib0: path.join(__dirname, 'node_modules', 'lib0'),
      '@duckdb/duckdb-wasm': duckdbBrowserEntry,
      // Client must never resolve Formualizer (14MB .wasm breaks webpack parse).
      ...(!isServer
        ? {
            formualizer$: false,
            'formualizer/worker$': false,
            'formualizer/worker-entry$': false,
          }
        : {}),
    }
    config.plugins.push(
      new webpack.IgnorePlugin({
        resourceRegExp: /duckdb-node(-blocking)?\.cjs$/,
      }),
    )
    config.module.rules.push({
      test: /\.mjs$/,
      include: /node_modules[\\/](onnxruntime-web|@livekit[\\/]wakeword)/,
      type: "javascript/auto",
      resolve: { fullySpecified: false },
    })
    return config
  },
  images: {
    remotePatterns: [
      { protocol: 'https', hostname: 'pbs.twimg.com' },
      { protocol: 'https', hostname: 'abs.twimg.com' },
      { protocol: 'https', hostname: 'randomuser.me' },
      { protocol: 'https', hostname: 'cdn.magicui.design' },
      { protocol: 'https', hostname: 'ph-avatars.imgix.net' },
      { protocol: 'https', hostname: 'media.theresanaiforthat.com' },
    ],
  },
}

module.exports = withNextVideo(nextConfig)
