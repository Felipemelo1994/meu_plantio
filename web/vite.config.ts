import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * Em desenvolvimento, `/api/*` é repassado para a API (padrão http://localhost:3333),
 * então o navegador não precisa de CORS nem saber o IP da máquina.
 * Em produção quem faz esse papel é o nginx (veja nginx.conf).
 */
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  return {
    plugins: [react()],
    build: {
      // O MapLibre sozinho passa de 1 MB (minificado, ~300 kB com gzip) e já vem em arquivo à parte,
      // carregado depois da tela: o aviso padrão de 500 kB não ajuda aqui.
      chunkSizeWarningLimit: 1200,
      rolldownOptions: {
        output: {
          // Bibliotecas em arquivos separados: mudam pouco, ficam no cache do navegador entre versões.
          codeSplitting: {
            groups: [
              { name: 'maplibre', test: /node_modules[\\/]maplibre-gl[\\/]/ },
              { name: 'react', test: /node_modules[\\/](react|react-dom|react-router|scheduler)[\\/]/ },
            ],
          },
        },
      },
    },
    server: {
      port: 5173,
      host: true,
      proxy: {
        '/api': {
          target: env.API_PROXY_TARGET || 'http://localhost:3333',
          changeOrigin: true,
          rewrite: (path) => path.replace(/^\/api/, ''),
        },
      },
    },
  };
});
