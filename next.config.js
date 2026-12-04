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
    ]
  },
  transpilePackages: ["@nivo", "@duckdb/duckdb-wasm", "apache-arrow", "react-tweet", "maplibre-gl", "formualizer"],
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
    }
    config.plugins.push(
      new webpack.IgnorePlugin({
        resourceRegExp: /duckdb-node(-blocking)?\.cjs$/,
      }),
    )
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
