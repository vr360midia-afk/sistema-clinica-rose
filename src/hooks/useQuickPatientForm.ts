
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useDentalSystem } from '@/context/DentalSystemContext';
import { useState } from 'react';
import { toast } from 'sonner';
import { calcularIdade } from '@/utils/idade';
import {
  formatarCpf,
  integrarUltimaVisitaRelatadaNoHistorico,
  normalizarTelefoneBr,
  validarCpf,
} from '@/utils/cadastroInteligenteWhatsappEngine';

const quickPatientSchema = z.object({
  nome: z.string().min(1, 'Nome é obrigatório'),
  email: z.string().email('Email inválido').optional().or(z.literal('')),
  telefone: z.string().min(1, 'Telefone é obrigatório'),
  dataNascimento: z.date().optional(),
  endereco: z.string().optional(),
  cpf: z.string().optional(),
  rg: z.string().optional(),
  profissao: z.string().optional(),
  estadoCivil: z.string().optional(),
  convenio: z.string().optional(),
  origemLead: z.string().optional(),
  foto: z.string().optional(),
  historicoMedico: z.string().optional(),
  alergias: z.string().optional(),
  medicamentos: z.string().optional(),
  ultimaConsulta: z.string().optional(),
  observacoes: z.string().optional()
});

export type QuickPatientFormData = z.infer<typeof quickPatientSchema>;

export const useQuickPatientForm = (onPatientCreated: (patientId: string) => void, onClose: () => void) => {
  const { addPaciente } = useDentalSystem();
  const [isLoading, setIsLoading] = useState(false);

  const form = useForm<QuickPatientFormData>({
    resolver: zodResolver(quickPatientSchema),
    defaultValues: {
      nome: '',
      email: '',
      telefone: '',
      dataNascimento: undefined,
      endereco: '',
      cpf: '',
      rg: '',
      profissao: '',
      estadoCivil: '',
      convenio: 'particular',
      origemLead: '',
      foto: '',
      historicoMedico: '',
      alergias: '',
      medicamentos: '',
      ultimaConsulta: '',
      observacoes: ''
    }
  });

  const onSubmit = async (data: QuickPatientFormData) => {
    try {
      if (data.cpf?.trim() && !validarCpf(data.cpf).valido) {
        toast.error('CPF inválido (verifique os dígitos verificadores).');
        return;
      }

      setIsLoading(true);
      
      const ultimaConsultaLimpa = data.ultimaConsulta?.trim() || '';
      const historicoMedicoComRelato = ultimaConsultaLimpa
        ? integrarUltimaVisitaRelatadaNoHistorico(data.historicoMedico || '', ultimaConsultaLimpa)
        : data.historicoMedico?.trim() || '';
      const telNorm = normalizarTelefoneBr(data.telefone);

      // Preparar dados conforme a interface Paciente
      const pacienteData = {
        nome: data.nome.trim(),
        email: (data.email || '').trim().toLowerCase(),
        telefone: telNorm.valido ? telNorm.formatado : data.telefone.trim(),
        dataNascimento: data.dataNascimento,
        idade: calcularIdade(data.dataNascimento) || 0,
        convenio: data.convenio || 'particular',
        origemLead: (data.origemLead || '') as any,
        status: 'Ativo' as const,
        endereco: data.endereco?.trim() || '',
        cpf: data.cpf?.trim() ? formatarCpf(data.cpf) : '',
        rg: data.rg?.trim() || '',
        profissao: data.profissao?.trim() || '',
        estadoCivil: data.estadoCivil || '',
        foto: data.foto || '',
        historicoMedico: historicoMedicoComRelato,
        alergias: data.alergias?.trim() || '',
        medicamentos: data.medicamentos?.trim() || '',
        ultimaConsulta: ultimaConsultaLimpa,
        observacoes: data.observacoes?.trim() || ''
      };
      
      const novoPaciente = await addPaciente(pacienteData);
      
      toast.success(`Paciente ${data.nome} cadastrado com sucesso!`);
      onPatientCreated(novoPaciente.id);
      onClose();
      form.reset();
      
    } catch (error: any) {
      console.error('Erro detalhado ao criar paciente:', error);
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
      setIsLoading(false);
    }
  };

  return {
    form,
    onSubmit,
    isLoading
  };
};
