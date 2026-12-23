import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const apiTarget = env.API_PROXY_TARGET ?? `http://127.0.0.1:${env.AGT_PORT ?? '3001'}`;
  return {
    plugins: [react()],
    optimizeDeps: {
      include: ['three/examples/jsm/geometries/ConvexGeometry.js', 'three/examples/jsm/geometries/RoundedBoxGeometry.js', 'three/examples/jsm/environments/RoomEnvironment.js'],
    },
    server: {
      host: '127.0.0.1',
      port: 5173,
      proxy: {
        '/api': apiTarget,
      },
    },
    build: {
      outDir: 'dist/client',
      emptyOutDir: true,
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes('/node_modules/three/')) return 'three-vendor';
            if (id.includes('/node_modules/maplibre-gl/')) return 'map-vendor';
            if (id.includes('/node_modules/react/') || id.includes('/node_modules/react-dom/') || id.includes('/node_modules/scheduler/')) return 'react-vendor';
          },
        },
      },
    },
  };
});
