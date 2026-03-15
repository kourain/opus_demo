import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
	serverExternalPackages: ['ogg-opus-decoder', 'opus-decoder', '@eshaz/web-worker'],
	turbopack: {
	},
	allowedDevOrigins: ['lap-us.maiquyen.name.vn'],
};

export default nextConfig;
