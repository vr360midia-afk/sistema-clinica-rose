
import { z } from 'zod';
import { parseDataCivilMaceio } from '@/utils/horarioConsulta';

// Schema para Paciente
export const pacienteSchema = z.object({
  id: z.string().optional(),
  nome: z.string().min(2, 'Nome deve ter pelo menos 2 caracteres'),
  email: z.string().email('Email inválido'),
  telefone: z.string().min(10, 'Telefone deve ter pelo menos 10 dígitos'),
  idade: z.number().min(0).max(120, 'Idade deve estar entre 0 e 120 anos').optional(),
  dataNascimento: z.date().optional().or(z.string().optional()),
  foto: z.string().optional(),
  convenio: z.string().min(1, 'Convênio é obrigatório'),
  origemLead: z.string().min(1, 'Origem do lead é obrigatória'),
  status: z.enum(['Ativo', 'Inativo', 'Arquivado']).default('Ativo'),
  ultimaConsulta: z.string().optional(),
  proximaConsulta: z.date().optional(),
  historicoMedico: z.string().optional(),
  alergias: z.string().optional(),
  medicamentos: z.string().optional(),
  observacoes: z.string().optional(),
  endereco: z.string().optional(),
  cpf: z.string().optional(),
  rg: z.string().optional(),
  profissao: z.string().optional(),
  estadoCivil: z.string().optional(),
  dataArquivamento: z.date().optional(),
  motivoArquivamento: z.string().optional(),
  criadoEm: z.date().default(() => new Date()),
  atualizadoEm: z.date().default(() => new Date())
});

// Schema para Consulta
export const consultaSchema = z.object({
  id: z.string().optional().nullable(),
  pacienteId: z.string().min(1, 'Paciente é obrigatório'),
  data: z.preprocess(
    (val) => {
      if (val === null || val === undefined || val === '') return undefined;
      const parsed = parseDataCivilMaceio(val);
      return parsed ?? val;
    },
    z
      .date({ error: 'Selecione uma data válida' })
      .refine((d) => !Number.isNaN(d.getTime()), 'Data inválida')
  ),
  hora: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Formato de hora inválido (HH:mm)'),
  horaFim: z.string().optional().nullable(),
  duracao: z.number().min(5, 'Duração mínima de 5 minutos').default(60),
  procedimento: z.string().min(1, 'Procedimento é obrigatório'),
  status: z.enum(['agendado', 'confirmado', 'realizado', 'cancelado', 'faltou', 'remarcado']).default('agendado'),
  dentista: z.string().optional().nullable().or(z.literal('')),
  observacoes: z.string().optional().nullable(),
  valor: z.number().optional().nullable(),
  criadoEm: z.date().optional(),
  atualizadoEm: z.date().optional()
});

// Schema para Transação
export const transacaoSchema = z.object({
  id: z.string().optional(),
  pacienteId: z.string().min(1, 'Paciente é obrigatório'),
  consultaId: z.string().optional(),
  valor: z.number().positive('Valor deve ser positivo'),
  tipo: z.enum(['receita', 'despesa']),
  status: z.enum(['pago', 'pendente', 'vencido', 'cancelado']).default('pendente'),
  metodoPagamento: z.enum(['dinheiro', 'cartao', 'pix', 'pix_parcelado', 'boleto', 'transferencia']),
  data: z.date(),
  vencimento: z.date().optional(),
  descricao: z.string().min(1, 'Descrição é obrigatória'),
  observacoes: z.string().optional(),
  criadoEm: z.date().default(() => new Date()),
  atualizadoEm: z.date().default(() => new Date())
});

// Schema para Prontuário
export const prontuarioSchema = z.object({
  id: z.string().optional(),
  pacienteId: z.string().min(1, 'Paciente é obrigatório'),
  consultaId: z.string().optional(),
  data: z.date(),
  queixaPrincipal: z.string().min(1, 'Queixa principal é obrigatória'),
  historiaDoenca: z.string().min(1, 'História da doença é obrigatória'),
  exameClinico: z.string().min(1, 'Exame clínico é obrigatório'),
  diagnostico: z.string().optional(),
  planoTratamento: z.string().optional(),
  procedimentosRealizados: z.array(z.string().max(300)).max(200).default([]),
  observacoes: z.string().max(5000).optional(),
  anexos: z.array(z.string().max(1000)).max(100).default([]),
  criadoEm: z.date().default(() => new Date()),
  atualizadoEm: z.date().default(() => new Date())
});

export type PacienteFormData = z.infer<typeof pacienteSchema>;
export type ConsultaFormData = z.infer<typeof consultaSchema>;
export type TransacaoFormData = z.infer<typeof transacaoSchema>;
export type ProntuarioFormData = z.infer<typeof prontuarioSchema>;




