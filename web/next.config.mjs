/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'export',
  distDir: 'site-build',
  outputFileTracingRoot: import.meta.dirname,
  images: {
    unoptimized: true,
  },
};
export default nextConfig;
