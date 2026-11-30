/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  transpilePackages: ['@elvora/shared', '@elvora/validation']
};

module.exports = nextConfig;
