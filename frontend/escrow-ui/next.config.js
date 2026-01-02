/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: {
    allowedDevOrigins: ["http://192.168.12.205:3000", "http://localhost:3000"],
  },
};

module.exports = nextConfig;

