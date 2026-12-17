import React, { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ArrowLeft, Save, Loader2, MapPin } from 'lucide-react';
import { toast } from 'sonner';
import { useDentalSystem } from '@/context/DentalSystemContext';
import PatientPhotoCapture from './PatientPhotoCapture';
import SelectOrigemLead from './SelectOrigemLead';
import { calcularIdade, formatarDataNascimento, parseDataNascimento } from '@/utils/idade';
import { consultarViaCep, formatarCepVisual } from '@/utils/viaCepService';

interface PatientFormProps {
  onClose: () => void;
  patient?: any;
}

const PatientForm = ({ onClose, patient }: PatientFormProps) => {
  const { addPaciente, updatePaciente } = useDentalSystem();
  const [loading, setLoading] = useState(false);
  const [cepBusca, setCepBusca] = useState('');
  const [buscandoCep, setBuscandoCep] = useState(false);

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
    observacoes: patient?.observacoes || ''
  });

  console.log('PatientForm mounted:', { patient, formData });

  const handleInputChange = (field: string, value: string) => {
    setFormData(prev => ({
      ...prev,
      [field]: value
    }));
  };

  const validateFormData = () => {
    const errors = [];
    
    if (!formData.nome.trim()) {
      errors.push('Nome é obrigatório');
    }
    
    if (formData.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email)) {
      errors.push('Email deve ter um formato válido');
    }
    
    if (!formData.telefone.trim()) {
      errors.push('Telefone é obrigatório');
    }
    
    return errors;
  };

  const handleSave = async () => {
    console.log('Attempting to save patient:', formData);
    
    const validationErrors = validateFormData();
    if (validationErrors.length > 0) {
      toast.error(`Corrija os seguintes campos: ${validationErrors.join(', ')}`);
      return;
    }

    setLoading(true);

    try {
      // Preparar dados conforme a interface Paciente
      const dataNascimento = parseDataNascimento(formData.dataNascimento);
      const patientData = {
        nome: formData.nome.trim(),
        email: formData.email.trim().toLowerCase(),
        telefone: formData.telefone.trim(),
        dataNascimento,
        idade: calcularIdade(dataNascimento) || 0,
        endereco: formData.endereco?.trim() || '',
        cpf: formData.cpf?.trim() || '',
        rg: formData.rg?.trim() || '',
        profissao: formData.profissao?.trim() || '',
        estadoCivil: formData.estadoCivil || '',
        convenio: formData.convenio,
        origemLead: formData.origemLead as any,
        foto: formData.foto || '',
        historicoMedico: formData.historicoMedico?.trim() || '',
        alergias: formData.alergias?.trim() || '',
        medicamentos: formData.medicamentos?.trim() || '',
        ultimaConsulta: formData.ultimaConsulta?.trim() || '',
        observacoes: formData.observacoes?.trim() || '',
        status: (formData.status || 'Ativo') as any
      };

      console.log('Patient data to save:', patientData);

      if (patient) {
        console.log('Updating existing patient with ID:', patient.id);
        await updatePaciente(patient.id, patientData);
        toast.success(`Paciente ${formData.nome} atualizado com sucesso!`);
      } else {
        console.log('Creating new patient');
        const newPatient = await addPaciente(patientData);
        console.log('New patient created:', newPatient);
        toast.success(`Paciente ${formData.nome} cadastrado com sucesso!`);
      }
      
      onClose();
    } catch (error: any) {
      console.error('Error saving patient:', error);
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

  return (
    <div className="space-y-6 pb-20 lg:pb-8">
      <div className="flex items-center gap-4">
        <Button variant="ghost" size="sm" onClick={onClose}>
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <h1 className="text-xl sm:text-2xl font-bold text-foreground">
          {patient ? 'Editar Paciente' : 'Novo Paciente'}
        </h1>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Dados Pessoais */}
        <div className="lg:col-span-2 space-y-6">
          <Card className="shadow-sm">
            <CardHeader className="pb-4">
              <CardTitle className="text-lg font-semibold">Dados Pessoais</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="nome" className="font-medium">Nome Completo *</Label>
                  <Input
                    id="nome"
                    value={formData.nome}
                    onChange={(e) => handleInputChange('nome', e.target.value)}
                    placeholder="Nome completo do paciente"
                    className="h-10 mt-1"
                  />
                </div>
                <div>
                  <Label htmlFor="dataNascimento" className="font-medium">Data de Nascimento</Label>
                  <Input
                    id="dataNascimento"
                    type="text"
                    placeholder="dd/mm/aaaa"
                    value={formData.dataNascimento}
                    onChange={(e) => handleInputChange('dataNascimento', e.target.value)}
                    onPaste={(e) => {
                      e.preventDefault();
                      const text = e.clipboardData.getData('text');
                      const parsed = parseDataNascimento(text);
                      handleInputChange('dataNascimento', parsed ? formatarDataNascimento(parsed) : text);
                    }}
                    onBlur={(e) => {
                      const parsed = parseDataNascimento(e.target.value);
                      if (parsed) {
                        handleInputChange('dataNascimento', formatarDataNascimento(parsed));
                      }
                    }}
                    className="h-10 mt-1"
                  />
                  {formData.dataNascimento && (
                    <p className="text-xs text-muted-foreground mt-1">
                      {calcularIdade(parseDataNascimento(formData.dataNascimento))} anos
                    </p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="email" className="font-medium">Email</Label>
                  <Input
                    id="email"
                    type="email"
                    value={formData.email}
                    onChange={(e) => handleInputChange('email', e.target.value)}
                    placeholder="email@exemplo.com"
                    className="h-10 mt-1"
                  />
                </div>
                <div>
                  <Label htmlFor="telefone" className="font-medium">Telefone *</Label>
                  <Input
                    id="telefone"
                    value={formData.telefone}
                    onChange={(e) => handleInputChange('telefone', e.target.value)}
                    placeholder="(11) 99999-9999"
                    className="h-10 mt-1"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="cpf" className="font-medium">CPF</Label>
                  <Input
                    id="cpf"
                    value={formData.cpf}
                    onChange={(e) => handleInputChange('cpf', e.target.value)}
                    placeholder="000.000.000-00"
                    className="h-10 mt-1"
                  />
                </div>
                <div>
                  <Label htmlFor="rg" className="font-medium">RG</Label>
                  <Input
                    id="rg"
                    value={formData.rg}
                    onChange={(e) => handleInputChange('rg', e.target.value)}
                    placeholder="00.000.000-0"
                    className="h-10 mt-1"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex flex-col sm:flex-row gap-2 sm:items-end">
                  <div className="w-full sm:w-44">
                    <Label htmlFor="cepViaCep" className="font-medium text-xs">CEP (ViaCEP opcional)</Label>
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
                    {buscandoCep ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <MapPin className="h-3.5 w-3.5" />}
                    Buscar CEP
                  </Button>
                </div>
                <div>
                  <Label htmlFor="endereco" className="font-medium">Endereço</Label>
                  <Input
                    id="endereco"
                    value={formData.endereco}
                    onChange={(e) => handleInputChange('endereco', e.target.value)}
                    placeholder="Endereço completo (ou preencha pelo CEP acima)"
                    className="h-10 mt-1"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="profissao" className="font-medium">Profissão</Label>
                  <Input
                    id="profissao"
                    value={formData.profissao}
                    onChange={(e) => handleInputChange('profissao', e.target.value)}
                    placeholder="Profissão"
                    className="h-10 mt-1"
                  />
                </div>
                <div>
                  <Label htmlFor="estadoCivil" className="font-medium">Estado Civil</Label>
                  <Select value={formData.estadoCivil} onValueChange={(value) => handleInputChange('estadoCivil', value)}>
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

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <Label htmlFor="status" className="font-medium">Status do Paciente</Label>
                  <Select value={formData.status || 'Ativo'} onValueChange={(value) => handleInputChange('status', value)}>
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
                  <Label htmlFor="convenio" className="font-medium">Convênio</Label>
                  <Select value={formData.convenio} onValueChange={(value) => handleInputChange('convenio', value)}>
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
                <div>
                  <Label htmlFor="origemLead" className="font-medium">Origem do Lead</Label>
                  <SelectOrigemLead
                    value={formData.origemLead}
                    onChange={(value) => handleInputChange('origemLead', value)}
                    placeholder="Como conheceu a clínica?"
                    triggerClassName="h-10 mt-1"
                  />
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Histórico Médico */}
          <Card className="shadow-sm">
            <CardHeader className="pb-4">
              <CardTitle className="text-lg font-semibold">Histórico Médico</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <Label htmlFor="ultimaConsulta" className="font-medium">Quando foi a última consulta odontológica?</Label>
                <Input
                  id="ultimaConsulta"
                  value={formData.ultimaConsulta}
                  onChange={(e) => handleInputChange('ultimaConsulta', e.target.value)}
                  placeholder="Ex: 6 meses atrás, 1 ano, nunca fui, etc."
                  className="h-10 mt-1"
                />
              </div>

              <div>
                <Label htmlFor="historicoMedico" className="font-medium">Histórico Médico</Label>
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
                  <Label htmlFor="alergias" className="font-medium">Alergias</Label>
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
                  <Label htmlFor="medicamentos" className="font-medium">Medicamentos em Uso</Label>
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
                <Label htmlFor="observacoes" className="font-medium">Observações Gerais</Label>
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
              <CardTitle className="text-lg font-semibold">Foto do Paciente</CardTitle>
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

      {/* Barra de Ações com Salvar e Cancelar - Destaque Responsivo e Visível */}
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
          className="w-full sm:w-auto bg-blue-600 hover:bg-blue-700 min-w-[160px] h-11 sm:h-10 text-sm font-bold shadow-md gap-2"
          disabled={loading}
        >
          {loading ? (
            <>
              <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              Salvando...
            </>
          ) : (
            <>
              <Save className="h-4 w-4 mr-2" />
              {patient ? 'Atualizar Paciente' : 'Salvar Paciente'}
            </>
          )}
        </Button>
      </div>
    </div>
  );
};

export default PatientForm;
