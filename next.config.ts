import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output:"standalone",
  reactStrictMode: true,
  images: {
    // Enable optimization by default (remove unoptimized: true)
    remotePatterns: [
      {
        protocol: "https",
        hostname: "cdn-icons-png.flaticon.com",
      },
      {
        protocol: "https",
        hostname: "*.googleusercontent.com", // For Google Auth images
      },
      {
        protocol: "https",
        hostname: "lh3.googleusercontent.com", // Specific Google content domain
      },
      {
        protocol: "https",
        hostname: "avatars.githubusercontent.com",
      },
    ],
  },

  // Read offer files on the server: loaded from node_modules, not bundled (OCR and PDF worker scripts).
  serverExternalPackages: ["tesseract.js", "pdfjs-dist"],
  // Files those packages load at runtime (OCR wasm and worker, PDF worker) that the standalone
  // output does not trace on its own.
  outputFileTracingIncludes: {
    "/api/cv-file": [
      "./node_modules/tesseract.js/**/*",
      "./node_modules/tesseract.js-core/**/*",
      "./node_modules/{bmp-js,idb-keyval,is-url,node-fetch,regenerator-runtime,wasm-feature-detect,zlibjs}/**/*",
      "./node_modules/pdfjs-dist/legacy/build/**/*",
    ],
  },
  experimental: {
    // No experimental flags needed currently
  },
  webpack: (config: {
    resolve: { fallback: any; alias?: Record<string, any> };
  }) => {
    // Handle Node.js dependencies in browser environment
    config.resolve.fallback = {
      ...config.resolve.fallback,
      canvas: false, // Provides an empty module for the canvas dependency
      fs: false, // Disable fs module for browser compatibility
      path: false, // Disable path module for browser compatibility
      os: false, // Disable os module for browser compatibility
      "path2d-polyfill": false, // Ignore path2d-polyfill for browser compatibility
    };

    // Force browser-safe builds and stub node-only modules
    config.resolve.alias = {
      ...(config.resolve.alias || {}),
      canvas: require("path").resolve(__dirname, "src/shims/canvas-shim.js"),
      "pdfjs-dist/build/pdf": "pdfjs-dist/legacy/build/pdf",
      "pdfjs-dist": "pdfjs-dist/legacy/build/pdf",
    };
    return config;
  },
  // Add a custom header for security
  headers: async () => {
    return [
      {
        // Apply these headers to all routes
        source: "/(.*)",
        headers: [
          {
            key: "X-Content-Type-Options",
            value: "nosniff",
          },
          {
            key: "X-Frame-Options",
            value: "DENY",
          },
          {
            key: "X-XSS-Protection",
            value: "1; mode=block",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
