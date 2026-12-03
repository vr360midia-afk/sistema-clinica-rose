
import { useEffect } from 'react';
import { BrowserRouter as Router, Routes, Route, useParams, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { Toaster } from '@/components/ui/sonner';
import { DentalSystemProvider } from '@/context/DentalSystemContext';
import { AuthProvider } from '@/context/AuthContext';
import { SecurityProvider } from '@/context/SecurityContext';
import { ThemeProvider } from '@/context/ThemeContext';
import ProtectedRoute from '@/components/auth/ProtectedRoute';
import RoleRoute from '@/components/auth/RoleRoute';
import PermissionRoute from '@/components/auth/PermissionRoute';
import Index from '@/pages/Index';
import Auth from '@/pages/Auth';
import AgendamentoPublico from '@/pages/AgendamentoPublico';
import Dashboard from '@/pages/Dashboard';
import Pacientes from '@/pages/Pacientes';
import CRM from '@/pages/CRM';
import NovosLeads from '@/pages/NovosLeads';
import Agenda from '@/pages/Agenda';
import Financeiro from '@/pages/Financeiro';
import FaturamentoParceiros from '@/pages/FaturamentoParceiros';
import Prontuarios from '@/pages/Prontuarios';
import Relatorios from '@/pages/Relatorios';
import Configuracoes from '@/pages/Configuracoes';
import Estoque from '@/pages/Estoque';
import Procedimentos from '@/pages/Procedimentos';
import Comunicacao from '@/pages/Comunicacao';
import Notas from '@/pages/Notas';
import Tarefas from '@/pages/Tarefas';
import Anamnese from '@/pages/Anamnese';
import Admin from '@/pages/Admin';
import Lixeira from '@/pages/Lixeira';
import AssinarAnamnese from '@/pages/AssinarAnamnese';
import AssinarExtrato from '@/pages/AssinarExtrato';
import AssinarContrato from '@/pages/AssinarContrato';
import VisualizarOrcamento from '@/pages/VisualizarOrcamento';
import VerificarRecibo from '@/pages/VerificarRecibo';
import ConfirmarAtendimentoPublico from '@/pages/ConfirmarAtendimentoPublico';
import NotFound from '@/pages/NotFound';
import HomologacaoBanner from '@/components/HomologacaoBanner';

/**
 * Recuperador inteligente de rotas profundas para compatibilidade total com
 * Cloudflare Pages, GitHub Pages, Safari iOS/macOS e abas anônimas.
 */
const SpaRedirectHandler = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const location = useLocation();

  useEffect(() => {
    // 1. Verifica parâmetro _spa na URL (gerado pelo 404.html)
    const spaParam = searchParams.get('_spa');
    if (spaParam) {
      const decoded = decodeURIComponent(spaParam);
      const cleanParams = new URLSearchParams(searchParams);
      cleanParams.delete('_spa');
      const searchStr = cleanParams.toString() ? `?${cleanParams.toString()}` : '';
      navigate(`${decoded}${searchStr}`, { replace: true });
      return;
    }

    // 2. Verifica contingência salva no sessionStorage
    try {
      const stored = sessionStorage.getItem('spa_redirect');
      if (stored) {
        sessionStorage.removeItem('spa_redirect');
        navigate(stored, { replace: true });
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
          <DentalSystemProvider>
            <Router>
              <SpaRedirectHandler />
              <div className="App min-h-screen bg-background text-foreground transition-colors duration-200">
                <HomologacaoBanner />
                <Routes>
              {/* Rotas Públicas */}
              <Route path="/auth" element={<Auth />} />
              <Route path="/agendar" element={<AgendamentoPublico />} />

              {/* Anamnese Pública (Preenchimento e Assinatura) */}
              <Route path="/anamnese/:slug" element={<AssinarAnamnese />} />
              <Route path="/anamnese-paciente/:slug" element={<AssinarAnamnese />} />
              <Route path="/preencher-anamnese/:slug" element={<AssinarAnamnese />} />
              <Route path="/preencher-anamnese" element={<AssinarAnamnese />} />
              <Route path="/assinar-anamnese/:slug" element={<AssinarAnamnese />} />
              <Route path="/assinar-anamnese/:id" element={<AssinarAnamnese />} />
              <Route path="/assinar-anamnese" element={<AssinarAnamnese />} />

              {/* Extrato e Contrato Públicos */}
              <Route path="/assinar-extrato/:id" element={<AssinarExtrato />} />
              <Route path="/assinar-extrato/:slug" element={<AssinarExtrato />} />
              <Route path="/assinar-extrato" element={<AssinarExtrato />} />

              {/* Orçamento Público (Apresentação e Aprovação Online) */}
              <Route path="/:pacienteSlug/orcamento/:identificador/:token" element={<VisualizarOrcamento />} />
              <Route path="/:pacienteSlug/orcamento/:identificador" element={<VisualizarOrcamento />} />
              <Route path="/orcamento/:identificador/:token" element={<VisualizarOrcamento />} />
              <Route path="/orcamento/:identificador" element={<VisualizarOrcamento />} />
              <Route path="/:pacienteSlug/orcamento" element={<VisualizarOrcamento />} />
              <Route path="/orcamento" element={<VisualizarOrcamento />} />

              {/* Rotas Amigáveis de Contrato: /:pacienteSlug/contrato/:identificador?token=... */}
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

              {/* Confirmação Digital de Atendimento / Sessão */}
              <Route path="/confirmar-sessao/:token" element={<ConfirmarAtendimentoPublico />} />
              <Route path="/confirmar-sessao" element={<ConfirmarAtendimentoPublico />} />
              <Route path="/confirmar-atendimento/:token" element={<ConfirmarAtendimentoPublico />} />
              <Route path="/confirmar-atendimento" element={<ConfirmarAtendimentoPublico />} />

              {/* Verificação Pública de Recibos */}
              <Route path="/verificar/:hash" element={<VerificarRecibo />} />
              <Route path="/verificar" element={<VerificarRecibo />} />
              <Route path="/" element={<ProtectedRoute><Index /></ProtectedRoute>} />
              <Route path="/dashboard" element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
              <Route path="/novos-leads" element={<ProtectedRoute><NovosLeads /></ProtectedRoute>} />
              <Route path="/crm" element={<ProtectedRoute><CRM /></ProtectedRoute>} />
              <Route path="/pacientes" element={<ProtectedRoute><PermissionRoute modulo="pacientes"><Pacientes /></PermissionRoute></ProtectedRoute>} />
              <Route path="/agenda" element={<ProtectedRoute><PermissionRoute modulo="agenda"><Agenda /></PermissionRoute></ProtectedRoute>} />
              <Route path="/tarefas" element={<ProtectedRoute><Tarefas /></ProtectedRoute>} />
              <Route path="/financeiro" element={<ProtectedRoute><PermissionRoute modulo="financeiro"><Financeiro /></PermissionRoute></ProtectedRoute>} />
              <Route path="/faturamento-parceiros" element={<ProtectedRoute><RoleRoute allow={['admin']}><FaturamentoParceiros /></RoleRoute></ProtectedRoute>} />
              <Route path="/prontuarios" element={<ProtectedRoute><PermissionRoute modulo="prontuarios"><Prontuarios /></PermissionRoute></ProtectedRoute>} />
              <Route path="/relatorios" element={<ProtectedRoute><RoleRoute allow={['admin']}><Relatorios /></RoleRoute></ProtectedRoute>} />
              <Route path="/configuracoes" element={<ProtectedRoute><PermissionRoute modulo="configuracoes"><Configuracoes /></PermissionRoute></ProtectedRoute>} />
              <Route path="/estoque" element={<ProtectedRoute><PermissionRoute modulo="estoque"><Estoque /></PermissionRoute></ProtectedRoute>} />
              <Route path="/procedimentos" element={<ProtectedRoute><Procedimentos /></ProtectedRoute>} />
              <Route path="/comunicacao" element={<ProtectedRoute><Comunicacao /></ProtectedRoute>} />
              <Route path="/notas" element={<ProtectedRoute><Notas /></ProtectedRoute>} />
              <Route path="/anamnese" element={<ProtectedRoute><PermissionRoute modulo="prontuarios"><Anamnese /></PermissionRoute></ProtectedRoute>} />
              <Route path="/admin" element={<ProtectedRoute><RoleRoute allow={['admin']}><Admin /></RoleRoute></ProtectedRoute>} />
              <Route path="/lixeira" element={<ProtectedRoute><RoleRoute allow={['admin']}><Lixeira /></RoleRoute></ProtectedRoute>} />
              {/* Rota coringa para links públicos compartilhados com o paciente */}
              <Route path="/:pacienteSlug/:tipoDoc" element={<PublicLinkDispatcher />} />
              <Route path="/:publicSlug" element={<PublicLinkDispatcher />} />
              <Route path="*" element={<NotFound />} />
            </Routes>
            <Toaster />
          </div>
        </Router>
      </DentalSystemProvider>
      </ThemeProvider>
      </SecurityProvider>
    </AuthProvider>
  );
}

export default App;
