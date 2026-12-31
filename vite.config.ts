import tailwindcss from '@tailwindcss/vite';
import { defineConfig, loadEnv, type Plugin } from 'vite';

const HUB_PORT = process.env.HUB_PORT ?? '8787';

const PENDING_PRIVACY_DATA = {
  VITE_PRIVACY_NAME: '[pendiente: nombre completo]',
  VITE_PRIVACY_ADDRESS: '[pendiente: domicilio]',
  VITE_PRIVACY_EMAIL: '[pendiente: correo de contacto]',
};

function rejectPendingPrivacyData(): Plugin {
  return {
    name: 'reject-pending-privacy-data',
    generateBundle: {
      order: 'post',
      handler(_options, bundle) {
        const output = Object.values(bundle)
          .map((file) =>
            file.type === 'chunk' ? file.code : String(file.source)
          )
          .join('\n');
        const pending = new Set(output.match(/\[pendiente[^\]]*\]/gi));
        if (pending.size > 0) {
          this.error(
            `El aviso de privacidad está incompleto: ${[...pending].join(', ')}. Revisa .env.production.local y privacidad.html.`
          );
        }
      },
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_PRIVACY_');
  for (const [name, pending] of Object.entries(PENDING_PRIVACY_DATA)) {
    if (!env[name]?.trim()) process.env[name] = pending;
  }
  return {
    plugins: [
      tailwindcss(),
      ...(mode === 'production' ? [rejectPendingPrivacyData()] : []),
    ],
    build: { rollupOptions: { input: ['index.html', 'privacidad.html'] } },
    server: {
      port: 5173,
      strictPort: true,
      proxy: {
        '/api': {
          target: `http://localhost:${HUB_PORT}`,
          changeOrigin: true,
          rewrite: (path) => path.replace(/^\/api/, ''),
        },
        '/auth': {
          target: `http://localhost:${HUB_PORT}`,
          changeOrigin: true,
        },
        '/ws': {
          target: `ws://localhost:${HUB_PORT}`,
          ws: true,
          changeOrigin: true,
        },
      },
    },
  };
});
