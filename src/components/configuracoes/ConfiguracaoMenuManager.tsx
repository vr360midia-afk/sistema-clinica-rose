import React, { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { useToast } from '@/hooks/use-toast';
import {
  useMenuConfig,
  MenuItemConfig,
  MENU_ITENS_PADRAO,
} from '@/hooks/useMenuConfig';
import {
  Menu,
  ArrowUp,
  ArrowDown,
  RotateCcw,
  CheckCircle2,
  Eye,
  EyeOff,
  GripVertical,
  Search,
  ShieldCheck,
  Sparkles,
  Info,
} from 'lucide-react';

export const ConfiguracaoMenuManager: React.FC = () => {
  const { toast } = useToast();
  const {
    menuItens,
    toggleItemAtivo,
    moverItem,
    moverParaPosicao,
    restaurarPadrao,
    ativarTodos,
  } = useMenuConfig();

  const [busca, setBusca] = useState('');
  const [arrastandoId, setArrastandoId] = useState<string | null>(null);
  const [sobreId, setSobreId] = useState<string | null>(null);

  // Contadores
  const totalItens = menuItens.length;
  const ativosCount = menuItens.filter((m) => m.ativo).length;
  const inativosCount = totalItens - ativosCount;

  // Filtragem para busca
  const itensFiltrados = menuItens.filter(
    (item) =>
      item.name.toLowerCase().includes(busca.toLowerCase()) ||
      item.href.toLowerCase().includes(busca.toLowerCase()) ||
      (item.descricao && item.descricao.toLowerCase().includes(busca.toLowerCase()))
  );

  const handleToggle = (item: MenuItemConfig) => {
    if (item.fixo) {
      toast({
        title: 'Menu Essencial',
        description: 'O menu de Configurações deve permanecer sempre ativo por segurança administrativa.',
      });
      return;
    }

    toggleItemAtivo(item.id);
    const novoStatus = !item.ativo;
    toast({
      title: novoStatus ? 'Menu Ativado' : 'Menu Desativado',
      description: `O módulo "${item.name}" foi ${novoStatus ? 'adicionado à' : 'removido da'} barra lateral.`,
    });
  };

  const handleMover = (id: string, direcao: 'up' | 'down', nome: string) => {
    moverItem(id, direcao);
    toast({
      title: 'Ordem Alterada',
      description: `O menu "${nome}" foi movido para ${direcao === 'up' ? 'cima' : 'baixo'}.`,
    });
  };

  const handleRestaurar = () => {
    restaurarPadrao();
    toast({
      title: 'Menu Restaurado',
      description: 'Ordem original restabelecida com "Novos Leads" e "CRM / Leads" desativados por padrão.',
    });
  };

  const handleAtivarTodos = () => {
    ativarTodos();
    toast({
      title: 'Todos Ativados',
      description: 'Todos os módulos estão visíveis na barra lateral.',
    });
  };

  // Drag and drop handlers
  const handleDragStart = (e: React.DragEvent, id: string) => {
    setArrastandoId(id);
    e.dataTransfer.setData('text/plain', id);
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDragOver = (e: React.DragEvent, id: string) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (sobreId !== id) {
      setSobreId(id);
    }
  };

  const handleDrop = (e: React.DragEvent, targetId: string) => {
    e.preventDefault();
    const sourceId = e.dataTransfer.getData('text/plain') || arrastandoId;
    if (sourceId && sourceId !== targetId) {
      moverParaPosicao(sourceId, targetId);
      toast({
        title: 'Posição Atualizada',
        description: 'A nova ordem dos menus foi salva com sucesso.',
      });
    }
    setArrastandoId(null);
    setSobreId(null);
  };

  const handleDragEnd = () => {
    setArrastandoId(null);
    setSobreId(null);
  };

  return (
    <div className="space-y-6">
      {/* Cabeçalho do Gerenciador */}
      <Card className="border border-border/80 shadow-xs">
        <CardHeader className="pb-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-lg bg-purple-100 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300">
                  <Menu className="h-5 w-5" />
                </div>
                <CardTitle className="text-xl font-bold tracking-tight">
                  Organização e Visibilidade dos Menus
                </CardTitle>
              </div>
              <CardDescription className="text-xs sm:text-sm">
                Ative ou desative itens da barra lateral e organize a ordem de exibição conforme a rotina da sua clínica.
              </CardDescription>
            </div>

            {/* Ações Rápidas */}
            <div className="flex items-center gap-2 flex-wrap">
              <Button
                variant="outline"
                size="sm"
                onClick={handleAtivarTodos}
                className="h-8 text-xs gap-1.5"
              >
                <Eye className="h-3.5 w-3.5 text-emerald-600" />
                Ativar Todos
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={handleRestaurar}
                className="h-8 text-xs gap-1.5 border-dashed"
                title="Restaura a ordem original mantendo Novos Leads e CRM desativados"
              >
                <RotateCcw className="h-3.5 w-3.5 text-muted-foreground" />
                Restaurar Padrão
              </Button>
            </div>
          </div>

          {/* Cards de Métricas e Status */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-4 pt-4 border-t border-border/60">
            <div className="p-3 rounded-lg bg-muted/40 border border-border/60 flex items-center justify-between">
              <div>
                <p className="text-[11px] font-medium text-muted-foreground">Total de Menus</p>
                <p className="text-xl font-bold">{totalItens}</p>
              </div>
              <Badge variant="outline" className="text-xs font-semibold">
                Cadastrados
              </Badge>
            </div>

            <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/40 flex items-center justify-between">
              <div>
                <p className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">Ativos na Sidebar</p>
                <p className="text-xl font-bold text-emerald-800 dark:text-emerald-300">{ativosCount}</p>
              </div>
              <Badge className="bg-emerald-600 hover:bg-emerald-600 text-white text-[11px] gap-1">
                <CheckCircle2 className="h-3 w-3" /> Visíveis
              </Badge>
            </div>

            <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/40 flex items-center justify-between">
              <div>
                <p className="text-[11px] font-medium text-amber-700 dark:text-amber-400">Desativados (Ocultos)</p>
                <p className="text-xl font-bold text-amber-800 dark:text-amber-300">{inativosCount}</p>
              </div>
              <Badge variant="secondary" className="bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300 text-[11px] gap-1">
                <EyeOff className="h-3 w-3" /> Ocultos
              </Badge>
            </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          {/* Caixa explicativa */}
          <div className="p-3 rounded-lg bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200/80 dark:border-blue-800/40 flex items-start gap-2.5 text-xs text-blue-900 dark:text-blue-300 leading-relaxed">
            <Info className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400 mt-0.5" />
            <div>
              <span className="font-semibold">Como funciona a personalização:</span>
              <ul className="list-disc list-inside mt-1 space-y-0.5 text-[11.5px] text-blue-800/90 dark:text-blue-300/90">
                <li>Use o botão <strong>Switch</strong> à direita para exibir ou ocultar qualquer menu da barra lateral.</li>
                <li>Use as setas <strong>⬆️ Subir</strong> e <strong>⬇️ Descer</strong> (ou arraste pelo ícone) para ajustar a sequência exata de menus.</li>
                <li>Por solicitação, os módulos <strong>Novos Leads</strong> e <strong>CRM / Leads</strong> vêm desativados por padrão.</li>
                <li>O menu <strong>Configurações</strong> é mantido fixo para que administradores nunca percam acesso ao painel de controle.</li>
              </ul>
            </div>
          </div>

          {/* Barra de Busca de Menus */}
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Buscar menu por nome, rota ou funcionalidade..."
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              className="pl-9 text-xs sm:text-sm h-9"
            />
          </div>

          {/* Lista de Menus Reordenáveis */}
          <div className="space-y-2">
            {itensFiltrados.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground text-xs">
                Nenhum menu encontrado para a busca "{busca}".
              </div>
            ) : (
              itensFiltrados.map((item, index) => {
                const IconComponent = item.icon;
                const isFirst = index === 0;
                const isLast = index === itensFiltrados.length - 1;
                const isArrastando = arrastandoId === item.id;
                const isSobre = sobreId === item.id;

                return (
                  <div
                    key={item.id}
                    draggable={!busca} // só permite drag quando a lista inteira estiver visível
                    onDragStart={(e) => handleDragStart(e, item.id)}
                    onDragOver={(e) => handleDragOver(e, item.id)}
                    onDrop={(e) => handleDrop(e, item.id)}
                    onDragEnd={handleDragEnd}
                    className={`flex items-center justify-between gap-3 p-3 rounded-lg border transition-all ${
                      item.ativo
                        ? 'bg-card border-border/80 hover:border-purple-300/80 dark:hover:border-purple-800/60 shadow-2xs'
                        : 'bg-muted/30 border-dashed border-border/60 opacity-75 hover:opacity-100'
                    } ${isArrastando ? 'opacity-40 scale-[0.99] border-purple-500' : ''} ${
                      isSobre ? 'border-purple-600 bg-purple-50/50 dark:bg-purple-950/20' : ''
                    }`}
                  >
                    {/* Alça e Posição */}
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className="cursor-grab active:cursor-grabbing text-muted-foreground/60 hover:text-foreground p-1 rounded"
                        title="Arraste para reordenar"
                      >
                        <GripVertical className="h-4 w-4" />
                      </div>

                      <span className="w-6 text-[11px] font-bold text-muted-foreground/70 text-center shrink-0">
                        #{index + 1}
                      </span>

                      {/* Ícone */}
                      <div
                        className={`p-2 rounded-lg shrink-0 ${
                          item.ativo
                            ? 'bg-purple-100 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300'
                            : 'bg-muted text-muted-foreground'
                        }`}
                      >
                        <IconComponent className="h-4 w-4" />
                      </div>

                      {/* Dados do Menu */}
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span
                            className={`text-sm font-semibold truncate ${
                              item.ativo ? 'text-foreground' : 'text-muted-foreground'
                            }`}
                          >
                            {item.name}
                          </span>

                          {item.id === 'novos_leads' && (
                            <Badge
                              variant="outline"
                              className="text-[10px] h-4.5 px-1.5 bg-purple-50 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300 border-purple-300/60"
                            >
                              <Sparkles className="h-2.5 w-2.5 mr-0.5" /> Destaque
                            </Badge>
                          )}

                          {item.fixo && (
                            <Badge
                              variant="secondary"
                              className="text-[10px] h-4.5 px-1.5 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
                            >
                              <ShieldCheck className="h-2.5 w-2.5 mr-0.5" /> Essencial
                            </Badge>
                          )}

                          {item.allow?.includes('admin') && (
                            <Badge
                              variant="outline"
                              className="text-[10px] h-4.5 px-1.5 border-amber-300 text-amber-700 dark:text-amber-400 bg-amber-50/50 dark:bg-amber-950/30"
                            >
                              Admin
                            </Badge>
                          )}
                        </div>

                        <div className="flex items-center gap-2 mt-0.5 text-xs text-muted-foreground">
                          <span className="font-mono text-[11px] text-muted-foreground/80">{item.href}</span>
                          {item.descricao && (
                            <>
                              <span>•</span>
                              <span className="truncate hidden sm:inline text-[11.5px]">{item.descricao}</span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Controles de Ordem e Visibilidade */}
                    <div className="flex items-center gap-2 shrink-0">
                      {/* Botões de Reordenação (⬆️ e ⬇️) */}
                      {!busca && (
                        <div className="flex items-center border border-border/70 rounded-md bg-muted/40 p-0.5">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            disabled={isFirst}
                            onClick={() => handleMover(item.id, 'up', item.name)}
                            className="h-7 w-7 text-muted-foreground hover:text-foreground disabled:opacity-30 cursor-pointer"
                            title="Subir posição"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            disabled={isLast}
                            onClick={() => handleMover(item.id, 'down', item.name)}
                            className="h-7 w-7 text-muted-foreground hover:text-foreground disabled:opacity-30 cursor-pointer"
                            title="Descer posição"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      )}

                      {/* Badge de Visibilidade */}
                      <span className="hidden md:inline-flex">
                        {item.ativo ? (
                          <Badge className="bg-emerald-100 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 border border-emerald-300/40 text-[10.5px] font-medium h-6">
                            Visível
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="text-muted-foreground text-[10.5px] font-medium h-6">
                            Oculto
                          </Badge>
                        )}
                      </span>

                      {/* Switch de Ativação / Desativação */}
                      <div className="flex items-center gap-1.5 pl-1">
                        <Switch
                          checked={item.ativo}
                          disabled={item.fixo}
                          onCheckedChange={() => handleToggle(item)}
                          title={item.fixo ? 'Menu essencial do sistema' : `Clique para ${item.ativo ? 'desativar' : 'ativar'}`}
                          className="data-[state=checked]:bg-emerald-600"
                        />
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
};

export default ConfiguracaoMenuManager;
