import { lazy, Suspense, useEffect } from 'react';
import {
  BrowserRouter as Router,
  Routes,
  Route,
  Outlet,
  useParams,
  useLocation,
  useNavigate,
  useSearchParams,
} from 'react-router-dom';
import { Toaster } from '@/components/ui/sonner';
import { AuthProvider } from '@/context/AuthContext';
import { SecurityProvider } from '@/context/SecurityContext';
import { ThemeProvider } from '@/context/ThemeContext';
import ProtectedRoute from '@/components/auth/ProtectedRoute';
import RoleRoute from '@/components/auth/RoleRoute';
import PermissionRoute from '@/components/auth/PermissionRoute';
import HomologacaoBanner from '@/components/HomologacaoBanner';

// DentalSystemProvider carregado em chunk separado exclusivamente para rotas administrativas autenticadas
const DentalSystemProvider = lazy(() =>
  import('@/context/DentalSystemContext').then((m) => ({ default: m.DentalSystemProvider }))
);

// Code Splitting por rota (React.lazy) — rotas públicas 100% isoladas das rotas administrativas
const Auth = lazy(() => import('@/pages/Auth'));
const AgendamentoPublico = lazy(() => import('@/pages/AgendamentoPublico'));
const AssinarAnamnese = lazy(() => import('@/pages/AssinarAnamnese'));
const AssinarExtrato = lazy(() => import('@/pages/AssinarExtrato'));
const AssinarContrato = lazy(() => import('@/pages/AssinarContrato'));
const VisualizarOrcamento = lazy(() => import('@/pages/VisualizarOrcamento'));
const VisualizarOrientacoesPos = lazy(() => import('@/pages/VisualizarOrientacoesPos'));
const VisualizarDocumentoClinico = lazy(() => import('@/pages/VisualizarDocumentoClinico'));
const VerificarRecibo = lazy(() => import('@/pages/VerificarRecibo'));
const ConfirmarAtendimentoPublico = lazy(() => import('@/pages/ConfirmarAtendimentoPublico'));
const NotFound = lazy(() => import('@/pages/NotFound'));

// Páginas administrativas (carregadas sob demanda apenas após autenticação)
const Index = lazy(() => import('@/pages/Index'));
const Dashboard = lazy(() => import('@/pages/Dashboard'));
const Pacientes = lazy(() => import('@/pages/Pacientes'));
const CRM = lazy(() => import('@/pages/CRM'));
const NovosLeads = lazy(() => import('@/pages/NovosLeads'));
const Agenda = lazy(() => import('@/pages/Agenda'));
const CentralAtendimentoDia = lazy(() => import('@/pages/CentralAtendimentoDia'));
const CentralPendencias = lazy(() => import('@/pages/CentralPendencias'));
const Financeiro = lazy(() => import('@/pages/Financeiro'));
const FaturamentoParceiros = lazy(() => import('@/pages/FaturamentoParceiros'));
const Prontuarios = lazy(() => import('@/pages/Prontuarios'));
const Relatorios = lazy(() => import('@/pages/Relatorios'));
const Configuracoes = lazy(() => import('@/pages/Configuracoes'));
const Estoque = lazy(() => import('@/pages/Estoque'));
const Procedimentos = lazy(() => import('@/pages/Procedimentos'));
const Comunicacao = lazy(() => import('@/pages/Comunicacao'));
const Notas = lazy(() => import('@/pages/Notas'));
const Tarefas = lazy(() => import('@/pages/Tarefas'));
const Anamnese = lazy(() => import('@/pages/Anamnese'));
const Admin = lazy(() => import('@/pages/Admin'));
const Lixeira = lazy(() => import('@/pages/Lixeira'));
const PrototipoRoseAI = lazy(() => import('@/pages/PrototipoRoseAI'));
const CentralSaudeSistema = lazy(() => import('@/pages/CentralSaudeSistema'));

const RouteFallback = () => (
  <div className="min-h-screen flex items-center justify-center bg-background text-muted-foreground">
    <div className="flex flex-col items-center gap-3">
      <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
      <span className="text-sm font-medium">Carregando...</span>
    </div>
  </div>
);

/**
 * Wrapper administrativo autenticado:
 * Mantém DentalSystemProvider isolado fora de todas as rotas públicas de pacientes.
 */
const AdminAuthenticatedShell = () => (
  <ProtectedRoute>
    <Suspense fallback={<RouteFallback />}>
      <DentalSystemProvider>
        <Suspense fallback={<RouteFallback />}>
          <Outlet />
        </Suspense>
      </DentalSystemProvider>
    </Suspense>
  </ProtectedRoute>
);

/**
 * Sanitiza rotas de redirecionamento SPA garantindo que sejam estritamente caminhos
 * internos da mesma origem (bloqueia open-redirect via //, \, \t, esquemas externos etc. — mitigação GHSA-wrjc-x8rr-h8h6).
 */
function sanitizeInternalSpaPath(raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  // Rejeita barra invertida, caracteres de controle/tab, protocolo-relativo (//) ou esquema (http:, javascript:)
  if (
    !trimmed.startsWith('/') ||
    trimmed.startsWith('//') ||
    trimmed.includes('\\') ||
    /[\u0000-\u001f\u007f]/.test(trimmed) ||
    /^\/[^?#]*:/.test(trimmed)
  ) {
    return null;
  }
  try {
    const resolved = new URL(trimmed, window.location.origin);
    if (resolved.origin !== window.location.origin) return null;
    return `${resolved.pathname}${resolved.search}${resolved.hash}`;
  } catch {
    return null;
  }
}

/**
 * Recuperador inteligente de rotas profundas para compatibilidade total com
 * Cloudflare Pages, GitHub Pages, Safari iOS/macOS e abas anônimas.
 */
const SpaRedirectHandler = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const location = useLocation();

  useEffect(() => {
    const spaParam = searchParams.get('_spa');
    if (spaParam) {
      let decoded = '';
      try {
        decoded = decodeURIComponent(spaParam);
      } catch {
        decoded = '';
      }
      const cleanParams = new URLSearchParams(searchParams);
      cleanParams.delete('_spa');
      const searchStr = cleanParams.toString() ? `?${cleanParams.toString()}` : '';
      const safePath = sanitizeInternalSpaPath(`${decoded}${searchStr}`);
      if (safePath) {
        navigate(safePath, { replace: true });
      } else {
        navigate('/', { replace: true });
      }
      return;
    }

    try {
      const stored = sessionStorage.getItem('spa_redirect');
      if (stored) {
        sessionStorage.removeItem('spa_redirect');
        const safeStored = sanitizeInternalSpaPath(stored);
        if (safeStored) {
          navigate(safeStored, { replace: true });
        }
      }
    } catch (_) {}
  }, [searchParams, location.pathname, navigate]);

  return null;
};

/**
 * Dispatcher inteligente para links públicos compartilhados com o paciente na raiz
 * (ex: /preencher-anamnese-maria-silva, /assinar-contrato-joao-silva, /assinar-extrato-pedro)
 */
const PublicLinkDispatcher = () => {
  const { publicSlug } = useParams<{ publicSlug: string }>();
  const location = useLocation();
  const slug = (publicSlug || location.pathname.replace(/^\//, '')).toLowerCase();

  if (
    slug.startsWith('preencher-anamnese') ||
    slug.startsWith('assinar-anamnese') ||
    slug.startsWith('anamnese-') ||
    slug.startsWith('anamnese')
  ) {
    return <AssinarAnamnese />;
  }

  if (
    slug.startsWith('assinar-contrato') ||
    slug.startsWith('contrato-') ||
    slug.startsWith('contrato') ||
    slug.includes('assinaturadocontrato') ||
    slug.includes('assinatura-do-contrato') ||
    slug.includes('assinatura-contrato') ||
    slug.endsWith('/contrato')
  ) {
    return <AssinarContrato />;
  }

  if (
    slug.startsWith('orcamento-') ||
    slug.startsWith('orcamento') ||
    slug.includes('/orcamento') ||
    slug.includes('orcamento')
  ) {
    return <VisualizarOrcamento />;
  }

  if (slug.startsWith('orientacoes-') || slug.startsWith('orientacoes')) {
    return <VisualizarOrientacoesPos />;
  }

  if (slug.startsWith('documento-clinico-') || slug.startsWith('documento-clinico')) {
    return <VisualizarDocumentoClinico />;
  }

  if (slug.startsWith('assinar-extrato') || slug.startsWith('extrato-')) {
    return <AssinarExtrato />;
  }

  if (
    slug.startsWith('confirmar-sessao') ||
    slug.startsWith('confirmar-atendimento') ||
    slug.startsWith('confirmacao-') ||
    slug.includes('confirmar-sessao')
  ) {
    return <ConfirmarAtendimentoPublico />;
  }

  return <NotFound />;
};

function App() {
  return (
    <AuthProvider>
      <SecurityProvider>
        <ThemeProvider>
          <Router>
            <SpaRedirectHandler />
            <div className="App min-h-screen bg-background text-foreground transition-colors duration-200">
              <HomologacaoBanner />
              <Suspense fallback={<RouteFallback />}>
                <Routes>
                  {/* ==================== ROTAS PÚBLICAS (SEM DentalSystemProvider) ==================== */}
                  <Route path="/auth" element={<Auth />} />
                  <Route path="/agendar" element={<AgendamentoPublico />} />
                  {/* V5.1 Experimental (100% dados fictícios, sem acesso ao banco real) */}
                  <Route path="/prototipo-rose-ai" element={<PrototipoRoseAI />} />
                  <Route path="/central-saude-sistema" element={<CentralSaudeSistema />} />

                  {/* Anamnese Pública */}
                  <Route path="/anamnese/:slug" element={<AssinarAnamnese />} />
                  <Route path="/anamnese/assinar/:slug" element={<AssinarAnamnese />} />
                  <Route path="/anamnese-paciente/:slug" element={<AssinarAnamnese />} />
                  <Route path="/preencher-anamnese/:slug" element={<AssinarAnamnese />} />
                  <Route path="/preencher-anamnese" element={<AssinarAnamnese />} />
                  <Route path="/assinar-anamnese/:slug" element={<AssinarAnamnese />} />
                  <Route path="/assinar-anamnese/:id" element={<AssinarAnamnese />} />
                  <Route path="/assinar-anamnese" element={<AssinarAnamnese />} />

                  {/* Extrato Público */}
                  <Route path="/assinar-extrato/:id" element={<AssinarExtrato />} />
                  <Route path="/assinar-extrato/:slug" element={<AssinarExtrato />} />
                  <Route path="/assinar-extrato" element={<AssinarExtrato />} />

                  {/* Orçamento Público */}
                  <Route path="/:pacienteSlug/orcamento/:identificador/:token" element={<VisualizarOrcamento />} />
                  <Route path="/:pacienteSlug/orcamento/:identificador" element={<VisualizarOrcamento />} />
                  <Route path="/orcamento/:identificador/:token" element={<VisualizarOrcamento />} />
                  <Route path="/orcamento/:identificador" element={<VisualizarOrcamento />} />
                  <Route path="/:pacienteSlug/orcamento" element={<VisualizarOrcamento />} />
                  <Route path="/orcamento" element={<VisualizarOrcamento />} />

                  {/* Contrato Público */}
                  <Route path="/:pacienteSlug/contrato/:identificador/:token" element={<AssinarContrato />} />
                  <Route path="/:pacienteSlug/contrato/:identificador" element={<AssinarContrato />} />
                  <Route path="/contrato/:identificador/:token" element={<AssinarContrato />} />
                  <Route path="/contrato/:identificador" element={<AssinarContrato />} />
                  <Route path="/:pacienteSlug/assinaturadocontrato" element={<AssinarContrato />} />
                  <Route path="/:pacienteSlug/assinatura-do-contrato" element={<AssinarContrato />} />
                  <Route path="/:pacienteSlug/assinatura-contrato" element={<AssinarContrato />} />
                  <Route path="/:pacienteSlug/contrato" element={<AssinarContrato />} />
                  <Route path="/assinar-contrato/:id/:token" element={<AssinarContrato />} />
                  <Route path="/assinar-contrato/:id" element={<AssinarContrato />} />
                  <Route path="/assinar-contrato/:slug" element={<AssinarContrato />} />
                  <Route path="/assinar-contrato" element={<AssinarContrato />} />
                  <Route path="/contrato/:id" element={<AssinarContrato />} />
                  <Route path="/contrato" element={<AssinarContrato />} />

                  {/* Orientações Pós-Procedimento (Público + noindex) */}
                  <Route path="/orientacoes/:codigo/:token" element={<VisualizarOrientacoesPos />} />
                  <Route path="/orientacoes/:codigo" element={<VisualizarOrientacoesPos />} />
                  <Route path="/orientacoes" element={<VisualizarOrientacoesPos />} />

                  {/* Central de Documentos Clínicos (Público + noindex + verificação proporcional) */}
                  <Route path="/documento-clinico/:codigo/:token" element={<VisualizarDocumentoClinico />} />
                  <Route path="/documento-clinico/:codigo" element={<VisualizarDocumentoClinico />} />
                  <Route path="/documento-clinico" element={<VisualizarDocumentoClinico />} />

                  {/* Confirmação Digital de Atendimento / Sessão */}
                  <Route path="/confirmar-sessao/:token" element={<ConfirmarAtendimentoPublico />} />
                  <Route path="/confirmar-sessao" element={<ConfirmarAtendimentoPublico />} />
                  <Route path="/confirmar-atendimento/:token" element={<ConfirmarAtendimentoPublico />} />
                  <Route path="/confirmar-atendimento" element={<ConfirmarAtendimentoPublico />} />

                  {/* Verificação Pública de Recibos */}
                  <Route path="/verificar/:hash" element={<VerificarRecibo />} />
                  <Route path="/verificar" element={<VerificarRecibo />} />

                  {/* ==================== ROTAS ADMINISTRATIVAS AUTENTICADAS ==================== */}
                  <Route element={<AdminAuthenticatedShell />}>
                    <Route path="/" element={<Index />} />
                    <Route path="/dashboard" element={<Dashboard />} />
                    <Route path="/novos-leads" element={<NovosLeads />} />
                    <Route path="/crm" element={<CRM />} />
                    <Route path="/pacientes" element={<PermissionRoute modulo="pacientes"><Pacientes /></PermissionRoute>} />
                    <Route path="/agenda" element={<PermissionRoute modulo="agenda"><Agenda /></PermissionRoute>} />
                    <Route path="/atendimento-dia" element={<PermissionRoute modulo="agenda"><CentralAtendimentoDia /></PermissionRoute>} />
                    <Route path="/pendencias" element={<CentralPendencias />} />
                    <Route path="/tarefas" element={<Tarefas />} />
                    <Route path="/financeiro" element={<PermissionRoute modulo="financeiro"><Financeiro /></PermissionRoute>} />
                    <Route path="/faturamento-parceiros" element={<RoleRoute allow={['admin']}><FaturamentoParceiros /></RoleRoute>} />
                    <Route path="/prontuarios" element={<PermissionRoute modulo="prontuarios"><Prontuarios /></PermissionRoute>} />
                    <Route path="/relatorios" element={<RoleRoute allow={['admin']}><Relatorios /></RoleRoute>} />
                    <Route path="/configuracoes" element={<PermissionRoute modulo="configuracoes"><Configuracoes /></PermissionRoute>} />
                    <Route path="/estoque" element={<PermissionRoute modulo="estoque"><Estoque /></PermissionRoute>} />
                    <Route path="/procedimentos" element={<Procedimentos />} />
                    <Route path="/comunicacao" element={<Comunicacao />} />
                    <Route path="/notas" element={<Notas />} />
                    <Route path="/anamnese" element={<PermissionRoute modulo="prontuarios"><Anamnese /></PermissionRoute>} />
                    <Route path="/admin" element={<RoleRoute allow={['admin']}><Admin /></RoleRoute>} />
                    <Route path="/lixeira" element={<RoleRoute allow={['admin']}><Lixeira /></RoleRoute>} />
                  </Route>

                  {/* Rota coringa para links públicos compartilhados com o paciente */}
                  <Route path="/:pacienteSlug/:tipoDoc" element={<PublicLinkDispatcher />} />
                  <Route path="/:publicSlug" element={<PublicLinkDispatcher />} />
                  <Route path="*" element={<NotFound />} />
                </Routes>
              </Suspense>
              <Toaster />
            </div>
          </Router>
        </ThemeProvider>
      </SecurityProvider>
    </AuthProvider>
  );
}

export default App;
