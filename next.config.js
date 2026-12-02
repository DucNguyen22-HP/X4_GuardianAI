/** @type {import('next').NextConfig} */
module.exports = {
  reactStrictMode: true,
  experimental: {
    outputFileTracingIncludes: {
      "/api/analyze": ["./data/scenarios/**/*", "./data/fallback/**/*"],
    },
  },
};
