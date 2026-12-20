import React, { useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Loader2,
  MapPin,
  Save,
  UserPlus,
  Users,
} from 'lucide-react';
import { toast } from 'sonner';
import { useDentalSystem } from '@/context/DentalSystemContext';
import { useOrigensLead } from '@/hooks/useOrigensLead';
import PatientPhotoCapture from './PatientPhotoCapture';
import SelectOrigemLead from './SelectOrigemLead';
import ImportarDadosWhatsappCard from './ImportarDadosWhatsappCard';
import { calcularIdade, formatarDataNascimento, parseDataNascimento } from '@/utils/idade';
import { consultarViaCep, formatarCepVisual } from '@/utils/viaCepService';
import {
  CampoCadastroImportavel,
  detectarPossiveisDuplicados,
  formatarCpf,
  integrarUltimaVisitaRelatadaNoHistorico,
  normalizarTelefoneBr,
  parsearDataNascimentoInteligente,
  validarCpf,
  validarEmail,
} from '@/utils/cadastroInteligenteWhatsappEngine';

interface PatientFormProps {
  onClose: () => void;
  patient?: any;
}

const PatientForm = ({ onClose, patient }: PatientFormProps) => {
  const { addPaciente, updatePaciente, pacientes } = useDentalSystem();
  const { origensAtivas } = useOrigensLead();
  const [loading, setLoading] = useState(false);
  const [cepBusca, setCepBusca] = useState('');
  const [buscandoCep, setBuscandoCep] = useState(false);
  // Informações complementares recolhidas por padrão em Novo Paciente; abertas ao editar paciente existente
  const [mostrarComplementares, setMostrarComplementares] = useState(Boolean(patient));

  const [formData, setFormData] = useState({
    nome: patient?.nome || '',
    email: patient?.email || '',
    telefone: patient?.telefone || '',
    dataNascimento: formatarDataNascimento(patient?.dataNascimento || patient?.data_nascimento) || '',
    endereco: patient?.endereco || '',
    cpf: patient?.cpf || '',
    rg: patient?.rg || '',
    profissao: patient?.profissao || '',
    estadoCivil: patient?.estadoCivil || patient?.estado_civil || '',
    convenio: patient?.convenio || 'particular',
    origemLead: patient?.origemLead || patient?.origem_lead || '',
    foto: patient?.foto || null,
    historicoMedico: patient?.historicoMedico || patient?.historico_medico || '',
    alergias: patient?.alergias || '',
    medicamentos: patient?.medicamentos || '',
    ultimaConsulta: patient?.ultimaConsulta || patient?.ultima_consulta || '',
    status: (patient?.status || 'Ativo') as string,
    observacoes: patient?.observacoes || '',
  });

  const handleInputChange = (field: string, value: string) => {
    setFormData((prev) => ({
      ...prev,
      [field]: value,
    }));
  };

  // Validações em tempo real (sem bloquear campos opcionais vazios)
  const validacaoCpfAtual = useMemo(() => {
    if (!formData.cpf.trim()) return null;
    return validarCpf(formData.cpf);
  }, [formData.cpf]);

  const validacaoDataAtual = useMemo(() => {
    if (!formData.dataNascimento.trim()) return null;
    return parsearDataNascimentoInteligente(formData.dataNascimento);
  }, [formData.dataNascimento]);

  const validacaoEmailAtual = useMemo(() => {
    if (!formData.email.trim()) return null;
    return validarEmail(formData.email);
  }, [formData.email]);

  // Detecção em tempo real de possíveis pacientes duplicados
  const possiveisDuplicados = useMemo(() => {
    if (
      !formData.nome.trim() &&
      !formData.cpf.trim() &&
      !formData.telefone.trim() &&
      !formData.email.trim()
    ) {
      return [];
    }
    return detectarPossiveisDuplicados(
      {
        nome: formData.nome,
        cpf: formData.cpf,
        telefone: formData.telefone,
        email: formData.email,
      },
      pacientes || [],
      patient?.id
    );
  }, [formData.nome, formData.cpf, formData.telefone, formData.email, pacientes, patient?.id]);

  // Contagem de campos complementares já preenchidos (para o resumo do botão recolhível)
  const qtdComplementaresPreenchidos = useMemo(() => {
    const valores = [
      formData.cpf,
      formData.rg,
      formData.dataNascimento,
      formData.email,
      formData.endereco,
      formData.profissao,
      formData.estadoCivil,
      formData.ultimaConsulta,
      formData.historicoMedico,
      formData.alergias,
      formData.medicamentos,
      formData.observacoes,
      formData.foto,
    ];
    return valores.filter((v) => Boolean(v && String(v).trim())).length;
  }, [formData]);

  const handleBuscarCep = async () => {
    setBuscandoCep(true);
    try {
      const res = await consultarViaCep(cepBusca);
      if (res.ok && res.endereco) {
        setFormData((prev) => ({ ...prev, endereco: res.endereco!.enderecoFormatado }));
        toast.success('Endereço preenchido via ViaCEP (complemente o número se desejar).');
      } else {
        toast.info(res.motivo || 'Preencha o endereço manualmente.');
      }
    } finally {
      setBuscandoCep(false);
    }
  };

  const handleAplicarImportacaoWhatsapp = (
    campos: Partial<Record<CampoCadastroImportavel, string>>,
    meta: { abrirComplementares: boolean; cepIdentificado?: string }
  ) => {
    if (meta.cepIdentificado) {
      setCepBusca(formatarCepVisual(meta.cepIdentificado));
    }
    if (campos.cep) {
      setCepBusca(formatarCepVisual(campos.cep));
    }

    setFormData((prev) => {
      const next = { ...prev };
      if (campos.nome !== undefined) next.nome = campos.nome;
      if (campos.telefone !== undefined) next.telefone = campos.telefone;
      if (campos.origemLead !== undefined) next.origemLead = campos.origemLead;
      if (campos.cpf !== undefined) next.cpf = campos.cpf;
      if (campos.rg !== undefined) next.rg = campos.rg;
      if (campos.dataNascimento !== undefined) next.dataNascimento = campos.dataNascimento;
      if (campos.email !== undefined) next.email = campos.email;
      if (campos.endereco !== undefined) next.endereco = campos.endereco;
      if (campos.profissao !== undefined) next.profissao = campos.profissao;
      if (campos.estadoCivil !== undefined) next.estadoCivil = campos.estadoCivil;
      if (campos.convenio !== undefined) next.convenio = campos.convenio;
      if (campos.ultimaConsulta !== undefined) next.ultimaConsulta = campos.ultimaConsulta;
      if (campos.alergias !== undefined) next.alergias = campos.alergias;
      if (campos.medicamentos !== undefined) next.medicamentos = campos.medicamentos;
      if (campos.historicoMedico !== undefined) next.historicoMedico = campos.historicoMedico;
      if (campos.observacoes !== undefined) next.observacoes = campos.observacoes;
      return next;
    });

    if (meta.abrirComplementares) {
      setMostrarComplementares(true);
    }
  };

  const validateFormData = () => {
    const errors: string[] = [];

    if (!formData.nome.trim()) {
      errors.push('Nome completo é obrigatório');
    }

    if (!formData.telefone.trim()) {
      errors.push('Telefone/WhatsApp é obrigatório');
    }

    if (formData.email.trim() && !validarEmail(formData.email).valido) {
      errors.push('E-mail deve ter um formato válido');
    }

    if (formData.cpf.trim() && !validarCpf(formData.cpf).valido) {
      errors.push('CPF inválido (verifique os dígitos)');
    }

    if (formData.dataNascimento.trim() && !parsearDataNascimentoInteligente(formData.dataNascimento).valida) {
      errors.push('Data de nascimento inválida');
    }

    return errors;
  };

  const handleSave = async () => {
    const validationErrors = validateFormData();
    if (validationErrors.length > 0) {
      toast.error(`Corrija os seguintes campos: ${validationErrors.join(', ')}`);
      return;
    }

    setLoading(true);

    try {
      const dtInteligente = formData.dataNascimento.trim()
        ? parsearDataNascimentoInteligente(formData.dataNascimento)
        : null;
      const dataNascimento =
        dtInteligente?.valida && dtInteligente.dataFormatadaBr
          ? parseDataNascimento(dtInteligente.dataFormatadaBr)
          : parseDataNascimento(formData.dataNascimento);

      const ultimaConsultaLimpa = formData.ultimaConsulta?.trim() || '';
      // Integração clínica segura: registra a última visita como relato do paciente no histórico clínico,
      // sem tratar como confirmação profissional e sem gerar anamnese assinada automaticamente.
      const historicoMedicoComRelato = ultimaConsultaLimpa
        ? integrarUltimaVisitaRelatadaNoHistorico(formData.historicoMedico || '', ultimaConsultaLimpa)
        : formData.historicoMedico?.trim() || '';

      const telNorm = normalizarTelefoneBr(formData.telefone);
      const cpfNorm = formData.cpf.trim() ? formatarCpf(formData.cpf) : '';

      const patientData = {
        nome: formData.nome.trim(),
        email: formData.email.trim().toLowerCase(),
        telefone: telNorm.valido ? telNorm.formatado : formData.telefone.trim(),
        dataNascimento,
        idade: dtInteligente?.idade ?? calcularIdade(dataNascimento) ?? 0,
        endereco: formData.endereco?.trim() || '',
        cpf: cpfNorm,
        rg: formData.rg?.trim() || '',
        profissao: formData.profissao?.trim() || '',
        estadoCivil: formData.estadoCivil || '',
        convenio: formData.convenio,
        origemLead: formData.origemLead as any,
        foto: formData.foto || '',
        historicoMedico: historicoMedicoComRelato,
        alergias: formData.alergias?.trim() || '',
        medicamentos: formData.medicamentos?.trim() || '',
        ultimaConsulta: ultimaConsultaLimpa,
        observacoes: formData.observacoes?.trim() || '',
        status: (formData.status || 'Ativo') as any,
      };

      if (patient) {
        await updatePaciente(patient.id, patientData);
        toast.success(`Paciente ${formData.nome.trim()} atualizado com sucesso!`);
      } else {
        await addPaciente(patientData);
        toast.success(`Paciente ${formData.nome.trim()} cadastrado com sucesso!`);
      }

      onClose();
    } catch (error: any) {
      let errorMessage = 'Erro desconhecido';
      if (typeof error === 'string') {
        errorMessage = error;
      } else if (error?.message) {
        if (error.code === '42501' || error.message.includes('policy') || error.message.includes('security')) {
          errorMessage = 'Permissão negada (RLS). Verifique sua sessão de login.';
        } else if (error.code === '23505' || error.message.includes('unique') || error.message.includes('duplicate')) {
          if (error.message.includes('cpf') || error.details?.includes('cpf')) {
            errorMessage = 'Já existe um paciente cadastrado com este CPF.';
          } else if (error.message.includes('email') || error.details?.includes('email')) {
            errorMessage = 'Já existe um paciente cadastrado com este Email.';
          } else if (error.message.includes('telefone') || error.details?.includes('telefone')) {
            errorMessage = 'Já existe um paciente cadastrado com este Telefone.';
          } else {
            errorMessage = 'Já existe um paciente cadastrado com estes dados (duplicidade).';
          }
        } else {
          errorMessage = error.message;
        }
      } else if (error?.details) {
        errorMessage = error.details;
      } else if (error instanceof Error) {
        errorMessage = error.message;
      }
      toast.error(`Erro ao salvar paciente: ${errorMessage}`);
    } finally {
      setLoading(false);
    }
  };

  const valoresAtuaisImportacao: Partial<Record<CampoCadastroImportavel, string>> = {
    nome: formData.nome,
    telefone: formData.telefone,
    origemLead: formData.origemLead,
    cpf: formData.cpf,
    rg: formData.rg,
    dataNascimento: formData.dataNascimento,
    email: formData.email,
    cep: cepBusca,
    endereco: formData.endereco,
    profissao: formData.profissao,
    estadoCivil: formData.estadoCivil,
    convenio: formData.convenio,
    ultimaConsulta: formData.ultimaConsulta,
    alergias: formData.alergias,
    medicamentos: formData.medicamentos,
    historicoMedico: formData.historicoMedico,
    observacoes: formData.observacoes,
  };

  return (
    <div className="space-y-5 pb-20 lg:pb-8 max-w-5xl mx-auto">
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="sm" onClick={onClose} aria-label="Voltar">
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-bold text-foreground truncate">
            {patient ? 'Editar Paciente' : 'Novo Paciente'}
          </h1>
          {!patient && (
            <p className="text-xs text-muted-foreground">
              Cadastro rápido com preenchimento inteligente de mensagens do WhatsApp
            </p>
          )}
        </div>
      </div>

      {/* 1. BLOCO ESSENCIAL INICIAL (Nome completo, Telefone/WhatsApp, Origem do paciente) */}
      <Card className="shadow-sm border-primary/25" data-testid="card-dados-essenciais-paciente">
        <CardHeader className="pb-3">
          <CardTitle className="text-base sm:text-lg font-semibold flex items-center gap-2">
            <UserPlus className="h-4 w-4 text-primary shrink-0" />
            Dados Essenciais
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div>
            <Label htmlFor="nome" className="font-medium">
              Nome completo *
            </Label>
            <Input
              id="nome"
              value={formData.nome}
              onChange={(e) => handleInputChange('nome', e.target.value)}
              placeholder="Nome completo do paciente"
              className="h-10 mt-1"
              autoFocus={!patient}
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <Label htmlFor="telefone" className="font-medium">
                Telefone / WhatsApp *
              </Label>
              <Input
                id="telefone"
                value={formData.telefone}
                onChange={(e) => handleInputChange('telefone', e.target.value)}
                onBlur={(e) => {
                  const norm = normalizarTelefoneBr(e.target.value);
                  if (norm.valido) handleInputChange('telefone', norm.formatado);
                }}
                placeholder="(82) 99999-9999"
                className="h-10 mt-1"
              />
            </div>

            <div>
              <Label htmlFor="origemLead" className="font-medium">
                Origem do paciente
              </Label>
              <SelectOrigemLead
                value={formData.origemLead}
                onChange={(value) => handleInputChange('origemLead', value)}
                placeholder="Como conheceu a clínica?"
                triggerClassName="h-10 mt-1"
              />
            </div>
          </div>

          {/* Alerta em tempo real de possível duplicidade no cadastro */}
          {possiveisDuplicados.length > 0 && (
            <div
              className="rounded-lg border border-amber-500/50 bg-amber-50/90 dark:bg-amber-950/35 p-3 space-y-1"
              data-testid="alerta-duplicidade-patient-form"
            >
              <div className="flex items-center gap-2 text-xs font-semibold text-amber-900 dark:text-amber-200">
                <Users className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                Atenção: possível paciente já cadastrado ({possiveisDuplicados.length})
              </div>
              <ul className="space-y-0.5 text-xs text-amber-900/90 dark:text-amber-200/90">
                {possiveisDuplicados.slice(0, 3).map((dup) => (
                  <li key={dup.pacienteId} className="break-words">
                    <strong>{dup.nome}</strong>
                    {dup.telefone ? ` • ${dup.telefone}` : ''}
                    {dup.cpf ? ` • CPF ${dup.cpf}` : ''} —{' '}
                    <span className="underline">{dup.motivos.join(', ')}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </CardContent>
      </Card>

      {/* 2. IMPORTAR DADOS DO WHATSAPP (100% local e determinístico) */}
      <ImportarDadosWhatsappCard
        valoresAtuais={valoresAtuaisImportacao}
        origensDisponiveis={origensAtivas.map((o) => ({ id: o.id, label: o.label }))}
        pacientesExistentes={pacientes || []}
        ignorarPacienteId={patient?.id}
        onAplicarCampos={handleAplicarImportacaoWhatsapp}
      />

      {/* 3. INFORMAÇÕES COMPLEMENTARES — RECOLHIDAS POR PADRÃO EM NOVO PACIENTE */}
      <div className="space-y-4">
        <Button
          type="button"
          variant="outline"
          onClick={() => setMostrarComplementares((v) => !v)}
          data-testid="btn-toggle-informacoes-complementares"
          aria-expanded={mostrarComplementares}
          className="w-full justify-between h-auto min-h-[44px] py-2.5 px-4 text-left"
        >
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <span className="text-sm font-semibold text-foreground">
              Informações complementares
            </span>
            <span className="text-xs text-muted-foreground">
              (CPF, RG, nascimento, e-mail, endereço, histórico clínico e foto)
            </span>
            {qtdComplementaresPreenchidos > 0 && (
              <Badge
                variant="secondary"
                className="text-[11px] bg-primary/10 text-primary border border-primary/20"
              >
                {qtdComplementaresPreenchidos} preenchido(s)
              </Badge>
            )}
          </div>
          {mostrarComplementares ? (
            <ChevronUp className="h-4 w-4 shrink-0 ml-2" />
          ) : (
            <ChevronDown className="h-4 w-4 shrink-0 ml-2" />
          )}
        </Button>

        {mostrarComplementares && (
          <div
            className="grid grid-cols-1 lg:grid-cols-3 gap-4"
            data-testid="secao-informacoes-complementares"
          >
            {/* Dados Complementares + Histórico Clínico */}
            <div className="lg:col-span-2 space-y-5 min-w-0">
              <Card className="shadow-sm">
                <CardHeader className="pb-4">
                  <CardTitle className="text-base sm:text-lg font-semibold">
                    Documentos, Contato e Endereço
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <Label htmlFor="cpf" className="font-medium">
                        CPF
                      </Label>
                      <Input
                        id="cpf"
                        value={formData.cpf}
                        onChange={(e) => handleInputChange('cpf', formatarCpf(e.target.value))}
                        placeholder="000.000.000-00"
                        className="h-10 mt-1"
                      />
                      {validacaoCpfAtual && (
                        <p
                          className={`text-xs mt-1 flex items-center gap-1 ${
                            validacaoCpfAtual.valido
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-amber-600 dark:text-amber-400'
                          }`}
                        >
                          {validacaoCpfAtual.valido ? (
                            <>
                              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                              CPF válido
                            </>
                          ) : (
                            <>
                              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                              {validacaoCpfAtual.motivo}
                            </>
                          )}
                        </p>
                      )}
                    </div>

                    <div>
                      <Label htmlFor="rg" className="font-medium">
                        RG
                      </Label>
                      <Input
                        id="rg"
                        value={formData.rg}
                        onChange={(e) => handleInputChange('rg', e.target.value)}
                        placeholder="00.000.000-0"
                        className="h-10 mt-1"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <Label htmlFor="dataNascimento" className="font-medium">
                        Data de Nascimento
                      </Label>
                      <Input
                        id="dataNascimento"
                        type="text"
                        placeholder="dd/mm/aaaa"
                        value={formData.dataNascimento}
                        onChange={(e) => handleInputChange('dataNascimento', e.target.value)}
                        onPaste={(e) => {
                          e.preventDefault();
                          const text = e.clipboardData.getData('text');
                          const parsed = parsearDataNascimentoInteligente(text);
                          handleInputChange(
                            'dataNascimento',
                            parsed.valida && parsed.dataFormatadaBr ? parsed.dataFormatadaBr : text
                          );
                        }}
                        onBlur={(e) => {
                          const parsed = parsearDataNascimentoInteligente(e.target.value);
                          if (parsed.valida && parsed.dataFormatadaBr) {
                            handleInputChange('dataNascimento', parsed.dataFormatadaBr);
                          }
                        }}
                        className="h-10 mt-1"
                      />
                      {validacaoDataAtual && (
                        <p
                          className={`text-xs mt-1 ${
                            validacaoDataAtual.valida
                              ? 'text-muted-foreground'
                              : 'text-amber-600 dark:text-amber-400'
                          }`}
                        >
                          {validacaoDataAtual.valida
                            ? `${validacaoDataAtual.idade} anos`
                            : validacaoDataAtual.motivo}
                        </p>
                      )}
                    </div>

                    <div>
                      <Label htmlFor="email" className="font-medium">
                        E-mail
                      </Label>
                      <Input
                        id="email"
                        type="email"
                        value={formData.email}
                        onChange={(e) => handleInputChange('email', e.target.value)}
                        placeholder="email@exemplo.com"
                        className="h-10 mt-1"
                      />
                      {validacaoEmailAtual && !validacaoEmailAtual.valido && (
                        <p className="text-xs text-amber-600 dark:text-amber-400 mt-1">
                          {validacaoEmailAtual.motivo}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="flex flex-col sm:flex-row gap-2 sm:items-end">
                      <div className="w-full sm:w-44">
                        <Label htmlFor="cepViaCep" className="font-medium text-xs">
                          CEP (ViaCEP sob solicitação)
                        </Label>
                        <Input
                          id="cepViaCep"
                          value={cepBusca}
                          onChange={(e) => setCepBusca(formatarCepVisual(e.target.value))}
                          placeholder="57036-250"
                          className="h-10 mt-1"
                        />
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={handleBuscarCep}
                        disabled={buscandoCep}
                        data-testid="btn-buscar-viacep-patient-form"
                        className="h-10 gap-1.5 text-xs"
                      >
                        {buscandoCep ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <MapPin className="h-3.5 w-3.5" />
                        )}
                        Consultar ViaCEP
                      </Button>
                    </div>
                    <div>
                      <Label htmlFor="endereco" className="font-medium">
                        Endereço completo
                      </Label>
                      <Input
                        id="endereco"
                        value={formData.endereco}
                        onChange={(e) => handleInputChange('endereco', e.target.value)}
                        placeholder="Endereço completo (ou consulte pelo CEP acima)"
                        className="h-10 mt-1"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <Label htmlFor="profissao" className="font-medium">
                        Profissão
                      </Label>
                      <Input
                        id="profissao"
                        value={formData.profissao}
                        onChange={(e) => handleInputChange('profissao', e.target.value)}
                        placeholder="Profissão"
                        className="h-10 mt-1"
                      />
                    </div>
                    <div>
                      <Label htmlFor="estadoCivil" className="font-medium">
                        Estado Civil
                      </Label>
                      <Select
                        value={formData.estadoCivil}
                        onValueChange={(value) => handleInputChange('estadoCivil', value)}
                      >
                        <SelectTrigger className="h-10 mt-1">
                          <SelectValue placeholder="Selecione..." />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="solteiro">Solteiro(a)</SelectItem>
                          <SelectItem value="casado">Casado(a)</SelectItem>
                          <SelectItem value="divorciado">Divorciado(a)</SelectItem>
                          <SelectItem value="viuvo">Viúvo(a)</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <Label htmlFor="status" className="font-medium">
                        Status do Paciente
                      </Label>
                      <Select
                        value={formData.status || 'Ativo'}
                        onValueChange={(value) => handleInputChange('status', value)}
                      >
                        <SelectTrigger className="h-10 mt-1">
                          <SelectValue placeholder="Selecione o status..." />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="Ativo">Ativo</SelectItem>
                          <SelectItem value="Pendente">Pendente</SelectItem>
                          <SelectItem value="Em Tratamento">Em Tratamento</SelectItem>
                          <SelectItem value="Tratamento Concluido">Tratamento Concluído</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div>
                      <Label htmlFor="convenio" className="font-medium">
                        Convênio
                      </Label>
                      <Select
                        value={formData.convenio}
                        onValueChange={(value) => handleInputChange('convenio', value)}
                      >
                        <SelectTrigger className="h-10 mt-1">
                          <SelectValue placeholder="Selecione o convênio..." />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="particular">Particular</SelectItem>
                          <SelectItem value="unimed">Unimed</SelectItem>
                          <SelectItem value="bradesco">Bradesco Dental</SelectItem>
                          <SelectItem value="amil">Amil</SelectItem>
                          <SelectItem value="sulamerica">SulAmérica</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                </CardContent>
              </Card>

              {/* Histórico Clínico */}
              <Card className="shadow-sm">
                <CardHeader className="pb-4">
                  <CardTitle className="text-base sm:text-lg font-semibold">
                    Histórico Clínico e Relato Inicial
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Label htmlFor="ultimaConsulta" className="font-medium">
                        Quando foi sua última visita ao dentista?
                      </Label>
                      <Badge
                        variant="outline"
                        className="text-[10px] border-sky-500/40 text-sky-700 dark:text-sky-300"
                      >
                        Relatado pelo paciente — não confirmado pela profissional
                      </Badge>
                    </div>
                    <Input
                      id="ultimaConsulta"
                      value={formData.ultimaConsulta}
                      onChange={(e) => handleInputChange('ultimaConsulta', e.target.value)}
                      placeholder="Ex: Há 6 meses, 1 ano, nunca foi, etc."
                      className="h-10 mt-1.5"
                    />
                    <p className="text-[11px] text-muted-foreground mt-1">
                      Registrado no histórico clínico como informação relatada pelo paciente. Não gera
                      anamnese assinada automaticamente.
                    </p>
                  </div>

                  <div>
                    <Label htmlFor="historicoMedico" className="font-medium">
                      Histórico Médico
                    </Label>
                    <Textarea
                      id="historicoMedico"
                      value={formData.historicoMedico}
                      onChange={(e) => handleInputChange('historicoMedico', e.target.value)}
                      placeholder="Descreva o histórico médico do paciente..."
                      rows={3}
                      className="mt-1 resize-none"
                    />
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <Label htmlFor="alergias" className="font-medium">
                        Alergias
                      </Label>
                      <Textarea
                        id="alergias"
                        value={formData.alergias}
                        onChange={(e) => handleInputChange('alergias', e.target.value)}
                        placeholder="Liste as alergias conhecidas..."
                        rows={2}
                        className="mt-1 resize-none"
                      />
                    </div>
                    <div>
                      <Label htmlFor="medicamentos" className="font-medium">
                        Medicamentos em Uso
                      </Label>
                      <Textarea
                        id="medicamentos"
                        value={formData.medicamentos}
                        onChange={(e) => handleInputChange('medicamentos', e.target.value)}
                        placeholder="Liste os medicamentos que o paciente está tomando..."
                        rows={2}
                        className="mt-1 resize-none"
                      />
                    </div>
                  </div>

                  <div>
                    <Label htmlFor="observacoes" className="font-medium">
                      Observações Gerais
                    </Label>
                    <Textarea
                      id="observacoes"
                      value={formData.observacoes}
                      onChange={(e) => handleInputChange('observacoes', e.target.value)}
                      placeholder="Observações adicionais..."
                      rows={3}
                      className="mt-1 resize-none"
                    />
                  </div>
                </CardContent>
              </Card>
            </div>

            {/* Foto do Paciente */}
            <div className="lg:col-span-1">
              <Card className="shadow-sm sticky top-6">
                <CardHeader className="pb-4">
                  <CardTitle className="text-base sm:text-lg font-semibold">Foto do Paciente</CardTitle>
                </CardHeader>
                <CardContent className="flex justify-center">
                  <PatientPhotoCapture
                    currentPhoto={formData.foto}
                    onPhotoChange={(photo) => handleInputChange('foto', photo || '')}
                  />
                </CardContent>
              </Card>
            </div>
          </div>
        )}
      </div>

      {/* 4. BARRA DE AÇÕES — CADASTRAR PACIENTE */}
      <div className="sticky bottom-14 bottom-mobile-nav lg:static z-30 flex flex-col-reverse sm:flex-row justify-end items-stretch sm:items-center gap-3 pt-3.5 pb-4 border-t border-border bg-card/95 backdrop-blur-md -mx-3.5 sm:-mx-6 px-4 sm:px-6 shadow-lg sm:shadow-none mt-6 rounded-t-xl sm:rounded-none">
        <Button
          type="button"
          variant="outline"
          onClick={onClose}
          disabled={loading}
          className="w-full sm:w-auto min-w-[120px] h-11 sm:h-10 text-sm font-medium"
        >
          Cancelar
        </Button>
        <Button
          type="button"
          onClick={handleSave}
          data-testid="btn-cadastrar-paciente"
          className="w-full sm:w-auto bg-blue-600 hover:bg-blue-700 min-w-[180px] h-11 sm:h-10 text-sm font-bold shadow-md gap-2"
          disabled={loading}
        >
          {loading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Salvando...
            </>
          ) : (
            <>
              <Save className="h-4 w-4" />
              {patient ? 'Atualizar Paciente' : 'Cadastrar Paciente'}
            </>
          )}
        </Button>
      </div>
    </div>
  );
};

export default PatientForm;
