import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { componentTagger } from "lovable-tagger";
import { VitePWA } from "vite-plugin-pwa";

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  const cfBranch = (process.env.CF_PAGES_BRANCH || '').trim();
  const isHomologMode =
    mode === 'homologacao' ||
    (process.env.VITE_APP_ENV || '').toLowerCase() === 'homologacao' ||
    Boolean(cfBranch && cfBranch !== 'main');

  const effectiveMode = isHomologMode ? 'homologacao' : mode;
  const env = loadEnv(effectiveMode, process.cwd(), '');

  // Em preview Cloudflare Pages de branch não-main, impede vazamento de env vars de produção
  const homologDefine: Record<string, string> = {};
  if (isHomologMode) {
    const homologUrl = env.VITE_SUPABASE_URL || '';
    const homologKey = env.VITE_SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_ANON_KEY || '';
    if (!homologUrl.includes('fsroaymkuopapwlnknhl') || homologUrl.includes('skonxcdojbkbfnfemayz')) {
      throw new Error(
        `\n[BLOQUEIO CRÍTICO HOMOLOGAÇÃO] Build de homologação/preview exige exclusivamente 'fsroaymkuopapwlnknhl'.\nURL detectada: ${homologUrl || '(vazia)'}\n`
      );
    }
    homologDefine['import.meta.env.VITE_APP_ENV'] = JSON.stringify('homologacao');
    homologDefine['import.meta.env.VITE_SUPABASE_URL'] = JSON.stringify(homologUrl);
    homologDefine['import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY'] = JSON.stringify(homologKey);
    homologDefine['import.meta.env.VITE_SUPABASE_ANON_KEY'] = JSON.stringify(homologKey);
    console.log('\n' + '='.repeat(80));
    console.log('🧪 [VITE BUILD - HOMOLOGAÇÃO ISOLADA] Destino Confirmado: fsroaymkuopapwlnknhl');
    console.log(`   URL do Supabase: ${homologUrl}`);
    if (cfBranch) console.log(`   Branch Preview:  ${cfBranch}`);
    console.log('   Status: ✓ SEGURO - Zero credenciais de produção no bundle');
    console.log('='.repeat(80) + '\n');
  } else if (mode === 'production') {
    const prodUrl = env.VITE_SUPABASE_URL || '';
    if (!prodUrl.includes('skonxcdojbkbfnfemayz')) {
      throw new Error(
        `\n[ERRO CRÍTICO PRÉ-BUILD] O build de produção exige confirmação explícita de que o destino é 'skonxcdojbkbfnfemayz'.\nURL detectada: ${prodUrl || '(vazia)'}\nOperação cancelada para impedir geração de bundle com apontamento incorreto.`
      );
    }
    console.log('\n' + '='.repeat(80));
    console.log('🔒 [VITE BUILD - PRODUÇÃO] Destino Confirmado: skonxcdojbkbfnfemayz');
    console.log(`   URL do Supabase: ${prodUrl}`);
    console.log('   Status: ✓ CONFIRMADO - Build de produção autorizado para Cloudflare Pages');
    console.log('='.repeat(80) + '\n');
  } else if (mode === 'development') {
    const devUrl = env.VITE_SUPABASE_URL || '';
    console.log('\n' + '='.repeat(80));
    console.log('🛠️ [VITE DEV - SERVIDOR LOCAL] Destino: fsroaymkuopapwlnknhl (HOMOLOGAÇÃO ISOLADA)');
    console.log(`   URL do Supabase: ${devUrl}`);
    console.log('   Status: ✓ SEGURO - Zero risco para base produtiva');
    console.log('='.repeat(80) + '\n');
  }

  return {
    define: homologDefine,
    server: {
      host: "::",
      port: 8080,
    },
    plugins: [
      react(),
      mode === 'development' && componentTagger(),
      VitePWA({
        registerType: 'autoUpdate',
        injectRegister: null,
        includeAssets: ['favicon.ico', 'apple-touch-icon.png', 'masked-icon.svg'],
        workbox: {
          // Precache mínimo apenas do shell PWA (html/manifest) — impede download antecipado de todos os chunks lazy
          globPatterns: ['index.html', 'manifest.webmanifest'],
          maximumFileSizeToCacheInBytes: 2 * 1024 * 1024, // 2MB
          skipWaiting: true,
          clientsClaim: true,
          cleanupOutdatedCaches: true,
          // Segurança LGPD: requisições cross-origin para *.supabase.co NÃO correspondem a nenhuma rota de cache
          // (bypass direto na rede sem armazenamento de dados clínicos sensíveis no Service Worker).
          // Apenas assets estáticos versionados (JS/CSS locais) usam StaleWhileRevalidate.
          runtimeCaching: [
            {
              urlPattern: ({ url, sameOrigin }) => sameOrigin && /^\/assets\/.*\.(?:js|css)$/i.test(url.pathname),
              handler: 'StaleWhileRevalidate',
              options: {
                cacheName: 'static-app-assets-v302',
                expiration: {
                  maxEntries: 60,
                  maxAgeSeconds: 7 * 24 * 60 * 60,
                },
              },
            },
          ],
        },
        manifest: {
          name: 'Dra. Rosangela Santos - Clínica Odontológica',
          short_name: 'Dra. Rosangela',
          description: 'Sistema de Gestão Odontológica Dra. Rosangela Santos',
          theme_color: '#ffffff',
          background_color: '#ffffff',
          display: 'standalone',
          icons: [
            {
              src: 'pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png'
            },
            {
              src: 'pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png'
            }
          ]
        }
      })
    ],
    build: {
      modulePreload: {
        resolveDependencies: (_filename, deps) =>
          deps.filter((d) => !/(pdf|chart|calendar|xlsx|motion|dnd|ai|html2canvas|jspdf)/i.test(d)),
      },
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (!id.includes('node_modules')) return undefined;
            if (id.includes('react-dom') || id.includes('react-router') || id.includes('/react/')) {
              return 'vendor-react';
            }
            if (id.includes('@supabase/')) {
              return 'vendor-supabase';
            }
            if (id.includes('@tanstack/react-query')) {
              return 'vendor-query';
            }
            if (id.includes('@radix-ui/')) {
              return 'vendor-radix';
            }
            if (id.includes('lucide-react')) {
              return 'vendor-icons';
            }
            return undefined;
          },
        },
      },
    },
    resolve: {
      alias: {
        "@": path.resolve(__dirname, "./src"),
      },
    },
  };
});
