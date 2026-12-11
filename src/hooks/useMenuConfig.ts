import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '@/context/AuthContext';
import { AppRole } from '@/hooks/useUserRoles';
import {
  Home,
  Sparkles,
  Target,
  Calendar,
  CalendarCheck2,
  StickyNote,
  Users,
  FileText,
  Clipboard,
  Wrench,
  DollarSign,
  Handshake,
  MessageSquare,
  Package,
  BarChart3,
  Settings,
  Trash2,
  Shield,
  Stethoscope,
  BellRing,
  type LucideIcon,
} from 'lucide-react';

export interface MenuItemConfig {
  id: string;
  name: string;
  href: string;
  iconName: string;
  icon: LucideIcon;
  ativo: boolean;
  allow?: AppRole[];
  badge?: boolean;
  fixo?: boolean; // Não pode ser desativado (ex: Configurações)
  descricao?: string;
}

export interface StoredMenuItem {
  id: string;
  ativo: boolean;
}

export const MENU_ITENS_PADRAO: MenuItemConfig[] = [
  {
    id: 'dashboard',
    name: 'Dashboard',
    href: '/',
    iconName: 'Home',
    icon: Home,
    ativo: true,
    descricao: 'Visão geral da clínica e indicadores principais',
  },
  {
    id: 'novos_leads',
    name: 'Novos Leads',
    href: '/novos-leads',
    iconName: 'Sparkles',
    icon: Sparkles,
    badge: true,
    ativo: false, // Desativado conforme solicitação do usuário
    descricao: 'Módulo de captação e triagem de novos leads',
  },
  {
    id: 'crm',
    name: 'CRM / Leads',
    href: '/crm',
    iconName: 'Target',
    icon: Target,
    ativo: false, // Desativado conforme solicitação do usuário
    descricao: 'Gestão de funil de vendas e oportunidades de tratamento',
  },
  {
    id: 'agenda',
    name: 'Agenda',
    href: '/agenda',
    iconName: 'Calendar',
    icon: Calendar,
    ativo: true,
    descricao: 'Controle de consultas e horários clínicos',
  },
  {
    id: 'atendimento_dia',
    name: 'Atendimento do Dia',
    href: '/atendimento-dia',
    iconName: 'Stethoscope',
    icon: Stethoscope,
    ativo: true,
    descricao: 'Central inteligente do atendimento diário e modo atendimento unificado',
  },
  {
    id: 'pendencias',
    name: 'Pendências',
    href: '/pendencias',
    iconName: 'BellRing',
    icon: BellRing,
    ativo: true,
    descricao: 'Central proativa de pendências comerciais, clínicas e financeiras',
  },
  {
    id: 'tarefas',
    name: 'Tarefas da Equipe',
    href: '/tarefas',
    iconName: 'CalendarCheck2',
    icon: CalendarCheck2,
    ativo: true,
    descricao: 'Quadro de afazeres operacionais da clínica',
  },
  {
    id: 'notas',
    name: 'Notas',
    href: '/notas',
    iconName: 'StickyNote',
    icon: StickyNote,
    ativo: true,
    descricao: 'Bloco de notas e lembretes rápidos',
  },
  {
    id: 'pacientes',
    name: 'Pacientes',
    href: '/pacientes',
    iconName: 'Users',
    icon: Users,
    ativo: true,
    descricao: 'Cadastro completo, histórico e contatos de pacientes',
  },
  {
    id: 'anamnese',
    name: 'Anamnese',
    href: '/anamnese',
    iconName: 'FileText',
    icon: FileText,
    ativo: true,
    descricao: 'Questionários de saúde e histórico médico',
  },
  {
    id: 'prontuarios',
    name: 'Prontuários',
    href: '/prontuarios',
    iconName: 'Clipboard',
    icon: Clipboard,
    ativo: true,
    descricao: 'Evoluções clínicas, odontograma e imagens',
  },
  {
    id: 'procedimentos',
    name: 'Procedimentos',
    href: '/procedimentos',
    iconName: 'Wrench',
    icon: Wrench,
    ativo: true,
    descricao: 'Tabela de tratamentos e precificação de procedimentos',
  },
  {
    id: 'financeiro',
    name: 'Financeiro',
    href: '/financeiro',
    iconName: 'DollarSign',
    icon: DollarSign,
    allow: ['admin'],
    ativo: true,
    descricao: 'Caixa, faturamento, despesas e extrato financeiro',
  },
  {
    id: 'faturamento_parceiros',
    name: 'Parceiros (Fat.)',
    href: '/faturamento-parceiros',
    iconName: 'Handshake',
    icon: Handshake,
    allow: ['admin'],
    ativo: true,
    descricao: 'Comissões e repasses de faturamento de parceiros',
  },
  {
    id: 'comunicacao',
    name: 'Comunicação',
    href: '/comunicacao',
    iconName: 'MessageSquare',
    icon: MessageSquare,
    ativo: true,
    descricao: 'Mensagens automáticas e comunicação com pacientes',
  },
  {
    id: 'estoque',
    name: 'Estoque',
    href: '/estoque',
    iconName: 'Package',
    icon: Package,
    ativo: true,
    descricao: 'Controle de insumos, materiais e validade',
  },
  {
    id: 'relatorios',
    name: 'Relatórios',
    href: '/relatorios',
    iconName: 'BarChart3',
    icon: BarChart3,
    allow: ['admin'],
    ativo: true,
    descricao: 'Relatórios gerenciais e métricas de desempenho',
  },
  {
    id: 'configuracoes',
    name: 'Configurações',
    href: '/configuracoes',
    iconName: 'Settings',
    icon: Settings,
    allow: ['admin'],
    ativo: true,
    fixo: true, // Menu essencial de governança
    descricao: 'Preferências gerais, integrações e personalização do sistema',
  },
  {
    id: 'lixeira',
    name: 'Lixeira',
    href: '/lixeira',
    iconName: 'Trash2',
    icon: Trash2,
    allow: ['admin'],
    ativo: true,
    descricao: 'Restauração de registros excluídos',
  },
  {
    id: 'admin',
    name: 'Admin',
    href: '/admin',
    iconName: 'Shield',
    icon: Shield,
    allow: ['admin'],
    ativo: true,
    descricao: 'Painel mestre de administração e segurança',
  },
];

const STORAGE_KEY_PREFIX = 'sistema_clinica_menu_config_';
const MENU_UPDATE_EVENT = 'sistema_clinica_menu_updated';

export const getMenuStorageKey = (clinicaId?: string | null): string => {
  return `${STORAGE_KEY_PREFIX}${clinicaId || 'padrao'}`;
};

/**
 * Carrega a configuração do menu persistida e reconcilia com os itens padrão do sistema.
 */
export const carregarMenuConfigSync = (clinicaId?: string | null): MenuItemConfig[] => {
  if (typeof window === 'undefined') {
    return MENU_ITENS_PADRAO;
  }

  const key = getMenuStorageKey(clinicaId);
  try {
    const raw = localStorage.getItem(key);
    if (!raw) {
      return MENU_ITENS_PADRAO;
    }

    const parsed: StoredMenuItem[] = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) {
      return MENU_ITENS_PADRAO;
    }

    const mapaPadrao = new Map<string, MenuItemConfig>();
    MENU_ITENS_PADRAO.forEach((item) => mapaPadrao.set(item.id, item));

    const resultado: MenuItemConfig[] = [];
    const idsInseridos = new Set<string>();

    // 1. Aplica a ordem e status salvos
    for (const itemSalvo of parsed) {
      const base = mapaPadrao.get(itemSalvo.id);
      if (base) {
        resultado.push({
          ...base,
          // Se for menu fixo (ex: configurações), mantém sempre ativo por segurança
          ativo: base.fixo ? true : Boolean(itemSalvo.ativo),
        });
        idsInseridos.add(itemSalvo.id);
      }
    }

    // 2. Se houver novos menus adicionados ao sistema que não constavam no storage, insere no final
    for (const itemPadrao of MENU_ITENS_PADRAO) {
      if (!idsInseridos.has(itemPadrao.id)) {
        resultado.push(itemPadrao);
      }
    }

    return resultado;
  } catch (err) {
    console.error('Erro ao ler configuração do menu do storage:', err);
    return MENU_ITENS_PADRAO;
  }
};

/**
 * Salva a lista de menus no localStorage e dispara evento de sincronização em tempo real.
 */
export const salvarMenuConfigSync = (
  itens: MenuItemConfig[],
  clinicaId?: string | null
): void => {
  if (typeof window === 'undefined') return;

  const key = getMenuStorageKey(clinicaId);
  try {
    const paraSalvar: StoredMenuItem[] = itens.map((item) => ({
      id: item.id,
      ativo: item.fixo ? true : item.ativo,
    }));

    localStorage.setItem(key, JSON.stringify(paraSalvar));
    window.dispatchEvent(new CustomEvent(MENU_UPDATE_EVENT, { detail: itens }));
  } catch (err) {
    console.error('Erro ao salvar configuração do menu no storage:', err);
  }
};

/**
 * Hook para consumir e manipular a visibilidade e ordem dos menus do sistema.
 */
export const useMenuConfig = () => {
  const { clinicaId } = useAuth();
  const [menuItens, setMenuItens] = useState<MenuItemConfig[]>(() =>
    carregarMenuConfigSync(clinicaId)
  );

  // Sincronização inicial ou quando mudar a clínica
  useEffect(() => {
    setMenuItens(carregarMenuConfigSync(clinicaId));
  }, [clinicaId]);

  // Escuta alterações em tempo real feitas em qualquer aba ou componente
  useEffect(() => {
    const handleUpdate = () => {
      setMenuItens(carregarMenuConfigSync(clinicaId));
    };

    window.addEventListener(MENU_UPDATE_EVENT, handleUpdate);
    window.addEventListener('storage', handleUpdate);

    return () => {
      window.removeEventListener(MENU_UPDATE_EVENT, handleUpdate);
      window.removeEventListener('storage', handleUpdate);
    };
  }, [clinicaId]);

  /**
   * Alterna a visibilidade (ativo/inativo) de um item de menu
   */
  const toggleItemAtivo = useCallback(
    (id: string) => {
      setMenuItens((prev) => {
        const novos = prev.map((item) => {
          if (item.id === id) {
            if (item.fixo) return item; // Itens fixos não podem ser desativados
            return { ...item, ativo: !item.ativo };
          }
          return item;
        });
        salvarMenuConfigSync(novos, clinicaId);
        return novos;
      });
    },
    [clinicaId]
  );

  /**
   * Move um item uma posição para cima ou para baixo
   */
  const moverItem = useCallback(
    (id: string, direcao: 'up' | 'down') => {
      setMenuItens((prev) => {
        const idx = prev.findIndex((i) => i.id === id);
        if (idx === -1) return prev;
        if (direcao === 'up' && idx === 0) return prev;
        if (direcao === 'down' && idx === prev.length - 1) return prev;

        const targetIdx = direcao === 'up' ? idx - 1 : idx + 1;
        const novos = [...prev];
        const [removido] = novos.splice(idx, 1);
        novos.splice(targetIdx, 0, removido);

        salvarMenuConfigSync(novos, clinicaId);
        return novos;
      });
    },
    [clinicaId]
  );

  /**
   * Reordena a lista completa (para arrastar e soltar - Drag & Drop)
   */
  const reordenarItens = useCallback(
    (novosItens: MenuItemConfig[]) => {
      setMenuItens(novosItens);
      salvarMenuConfigSync(novosItens, clinicaId);
    },
    [clinicaId]
  );

  /**
   * Move um item de uma posição para outra
   */
  const moverParaPosicao = useCallback(
    (origemId: string, destinoId: string) => {
      setMenuItens((prev) => {
        const idxOrigem = prev.findIndex((i) => i.id === origemId);
        const idxDestino = prev.findIndex((i) => i.id === destinoId);
        if (idxOrigem === -1 || idxDestino === -1 || idxOrigem === idxDestino) {
          return prev;
        }

        const novos = [...prev];
        const [item] = novos.splice(idxOrigem, 1);
        novos.splice(idxDestino, 0, item);

        salvarMenuConfigSync(novos, clinicaId);
        return novos;
      });
    },
    [clinicaId]
  );

  /**
   * Restaura para as configurações de fábrica (Novos Leads e CRM desativados por padrão)
   */
  const restaurarPadrao = useCallback(() => {
    setMenuItens(MENU_ITENS_PADRAO);
    salvarMenuConfigSync(MENU_ITENS_PADRAO, clinicaId);
  }, [clinicaId]);

  /**
   * Ativa todos os itens do menu
   */
  const ativarTodos = useCallback(() => {
    setMenuItens((prev) => {
      const novos = prev.map((item) => ({ ...item, ativo: true }));
      salvarMenuConfigSync(novos, clinicaId);
      return novos;
    });
  }, [clinicaId]);

  return {
    menuItens,
    toggleItemAtivo,
    moverItem,
    moverParaPosicao,
    reordenarItens,
    restaurarPadrao,
    ativarTodos,
  };
};
