import { Paciente, Consulta, Transacao, Prontuario, Anamnese, DocumentoPaciente } from '@/types/shared';

const STORAGE_KEYS = {
  PACIENTES: 'dental-system-pacientes',
  CONSULTAS: 'dental-system-consultas',
  TRANSACOES: 'dental-system-transacoes',
  PRONTUARIOS: 'dental-system-prontuarios',
  ANAMNESES: 'dental-system-anamneses',
  DOCUMENTOS: 'dental-system-documentos',
  SYSTEM_CONFIG: 'dental-system-config'
} as const;

class LocalStorageService {
  private getItem<T>(key: string): T[] {
    try {
      const item = localStorage.getItem(key);
      return item ? JSON.parse(item, this.dateReviver) : [];
    } catch (error) {
      console.error(`Erro ao ler ${key} do localStorage:`, error);
      return [];
    }
  }

  private setItem<T>(key: string, data: T[]): void {
    try {
      localStorage.setItem(key, JSON.stringify(data, this.dateReplacer));
      console.log(`Dados salvos no localStorage para ${key}:`, data.length, 'itens');
    } catch (error) {
      console.error(`Erro ao salvar ${key} no localStorage:`, error);
    }
  }

  private dateReplacer(key: string, value: any): any {
    if (value instanceof Date) {
      return { __type: 'Date', value: value.toISOString() };
    }
    return value;
  }

  private dateReviver(key: string, value: any): any {
    if (value && typeof value === 'object' && value.__type === 'Date') {
      return new Date(value.value);
    }
    return value;
  }

  private generateId(): string {
    return Date.now().toString(36) + Math.random().toString(36).substr(2);
  }

  // Métodos de limpeza
  clearPacientes(): void {
    localStorage.removeItem(STORAGE_KEYS.PACIENTES);
    console.log('Dados de pacientes limpos');
  }

  clearTransacoes(): void {
    localStorage.removeItem(STORAGE_KEYS.TRANSACOES);
    console.log('Dados financeiros limpos');
  }

  clearAnamneses(): void {
    localStorage.removeItem(STORAGE_KEYS.ANAMNESES);
    console.log('Dados de anamneses limpos');
  }

  clearAllPatientRelatedData(): void {
    localStorage.removeItem(STORAGE_KEYS.PACIENTES);
    localStorage.removeItem(STORAGE_KEYS.CONSULTAS);
    localStorage.removeItem(STORAGE_KEYS.TRANSACOES);
    localStorage.removeItem(STORAGE_KEYS.PRONTUARIOS);
    localStorage.removeItem(STORAGE_KEYS.ANAMNESES);
    localStorage.removeItem(STORAGE_KEYS.DOCUMENTOS);
    console.log('Todos os dados de pacientes e relacionados foram limpos');
  }

  // Pacientes
  getPacientes(): Paciente[] {
    return this.getItem<Paciente>(STORAGE_KEYS.PACIENTES);
  }

  savePaciente(paciente: Omit<Paciente, 'id' | 'criadoEm' | 'atualizadoEm'>): Paciente {
    const pacientes = this.getPacientes();
    const now = new Date();
    const newPaciente: Paciente = {
      ...paciente,
      id: this.generateId(),
      criadoEm: now,
      atualizadoEm: now,
      idade: Number(paciente.idade) || 0
    };
    
    pacientes.push(newPaciente);
    this.setItem(STORAGE_KEYS.PACIENTES, pacientes);
    console.log('Novo paciente salvo:', newPaciente);
    return newPaciente;
  }

  updatePaciente(id: string, updates: Partial<Paciente>): Paciente | null {
    const pacientes = this.getPacientes();
    const index = pacientes.findIndex(p => p.id === id);
    
    if (index === -1) return null;
    
    pacientes[index] = {
      ...pacientes[index],
      ...updates,
      atualizadoEm: new Date()
    };
    
    this.setItem(STORAGE_KEYS.PACIENTES, pacientes);
    console.log('Paciente atualizado:', pacientes[index]);
    return pacientes[index];
  }

  deletePaciente(id: string): boolean {
    const pacientes = this.getPacientes();
    const filteredPacientes = pacientes.filter(p => p.id !== id);
    
    if (filteredPacientes.length === pacientes.length) return false;
    
    this.setItem(STORAGE_KEYS.PACIENTES, filteredPacientes);
    console.log('Paciente removido:', id);
    return true;
  }

  // Consultas
  getConsultas(): Consulta[] {
    return this.getItem<Consulta>(STORAGE_KEYS.CONSULTAS);
  }

  saveConsulta(consulta: Omit<Consulta, 'id' | 'criadoEm' | 'atualizadoEm'>): Consulta {
    const consultas = this.getConsultas();
    const now = new Date();
    const newConsulta: Consulta = {
      ...consulta,
      id: this.generateId(),
      criadoEm: now,
      atualizadoEm: now
    };
    
    consultas.push(newConsulta);
    this.setItem(STORAGE_KEYS.CONSULTAS, consultas);
    return newConsulta;
  }

  updateConsulta(id: string, updates: Partial<Consulta>): Consulta | null {
    const consultas = this.getConsultas();
    const index = consultas.findIndex(c => c.id === id);
    
    if (index === -1) return null;
    
    consultas[index] = {
      ...consultas[index],
      ...updates,
      atualizadoEm: new Date()
    };
    
    this.setItem(STORAGE_KEYS.CONSULTAS, consultas);
    return consultas[index];
  }

  deleteConsulta(id: string): boolean {
    const consultas = this.getConsultas();
    const filteredConsultas = consultas.filter(c => c.id !== id);
    
    if (filteredConsultas.length === consultas.length) return false;
    
    this.setItem(STORAGE_KEYS.CONSULTAS, filteredConsultas);
    return true;
  }

  // Transações
  getTransacoes(): Transacao[] {
    return this.getItem<Transacao>(STORAGE_KEYS.TRANSACOES);
  }

  saveTransacao(transacao: Omit<Transacao, 'id' | 'criadoEm' | 'atualizadoEm'>): Transacao {
    const transacoes = this.getTransacoes();
    const now = new Date();
    const newTransacao: Transacao = {
      ...transacao,
      id: this.generateId(),
      criadoEm: now,
      atualizadoEm: now
    };
    
    transacoes.push(newTransacao);
    this.setItem(STORAGE_KEYS.TRANSACOES, transacoes);
    console.log('Nova transação salva:', newTransacao);
    return newTransacao;
  }

  updateTransacao(id: string, updates: Partial<Transacao>): Transacao | null {
    const transacoes = this.getTransacoes();
    const index = transacoes.findIndex(t => t.id === id);
    
    if (index === -1) return null;
    
    transacoes[index] = {
      ...transacoes[index],
      ...updates,
      atualizadoEm: new Date()
    };
    
    this.setItem(STORAGE_KEYS.TRANSACOES, transacoes);
    return transacoes[index];
  }

  deleteTransacao(id: string): boolean {
    const transacoes = this.getTransacoes();
    const filteredTransacoes = transacoes.filter(t => t.id !== id);
    
    if (filteredTransacoes.length === transacoes.length) return false;
    
    this.setItem(STORAGE_KEYS.TRANSACOES, filteredTransacoes);
    return true;
  }

  // Prontuários
  getProntuarios(): Prontuario[] {
    return this.getItem<Prontuario>(STORAGE_KEYS.PRONTUARIOS);
  }

  saveProntuario(prontuario: Omit<Prontuario, 'id' | 'criadoEm' | 'atualizadoEm'>): Prontuario {
    const prontuarios = this.getProntuarios();
    const now = new Date();
    const newProntuario: Prontuario = {
      ...prontuario,
      id: this.generateId(),
      criadoEm: now,
      atualizadoEm: now
    };
    
    prontuarios.push(newProntuario);
    this.setItem(STORAGE_KEYS.PRONTUARIOS, prontuarios);
    return newProntuario;
  }

  updateProntuario(id: string, updates: Partial<Prontuario>): Prontuario | null {
    const prontuarios = this.getProntuarios();
    const index = prontuarios.findIndex(p => p.id === id);
    
    if (index === -1) return null;
    
    prontuarios[index] = {
      ...prontuarios[index],
      ...updates,
      atualizadoEm: new Date()
    };
    
    this.setItem(STORAGE_KEYS.PRONTUARIOS, prontuarios);
    return prontuarios[index];
  }

  deleteProntuario(id: string): boolean {
    const prontuarios = this.getProntuarios();
    const filteredProntuarios = prontuarios.filter(p => p.id !== id);
    
    if (filteredProntuarios.length === prontuarios.length) return false;
    
    this.setItem(STORAGE_KEYS.PRONTUARIOS, filteredProntuarios);
    return true;
  }

  // Anamneses
  getAnamneses(): Anamnese[] {
    return this.getItem<Anamnese>(STORAGE_KEYS.ANAMNESES);
  }

  saveAnamnese(anamnese: Omit<Anamnese, 'id' | 'criadoEm' | 'atualizadoEm'> & { id?: string; criadoEm?: Date; atualizadoEm?: Date }): Anamnese {
    const anamneses = this.getAnamneses();
    const now = new Date();
    const finalId = (anamnese as any).id || this.generateId();
    
    // Se já existir uma anamnese com este mesmo ID, atualiza in-place para prevenir duplicações
    const existingIndex = anamneses.findIndex(a => a.id === finalId);
    if (existingIndex >= 0) {
      const updated: Anamnese = {
        ...anamneses[existingIndex],
        ...anamnese,
        id: finalId,
        atualizadoEm: now,
      };
      anamneses[existingIndex] = updated;
      this.setItem(STORAGE_KEYS.ANAMNESES, anamneses);
      return updated;
    }

    const newAnamnese: Anamnese = {
      ...anamnese,
      id: finalId,
      criadoEm: (anamnese as any).criadoEm ? new Date((anamnese as any).criadoEm) : now,
      atualizadoEm: (anamnese as any).atualizadoEm ? new Date((anamnese as any).atualizadoEm) : now,
      statusAssinatura: anamnese.statusAssinatura || 'pendente'
    };
    
    anamneses.push(newAnamnese);
    this.setItem(STORAGE_KEYS.ANAMNESES, anamneses);
    return newAnamnese;
  }

  updateAnamnese(id: string, updates: Partial<Anamnese>): Anamnese | null {
    const anamneses = this.getAnamneses();
    const index = anamneses.findIndex(a => a.id === id);
    
    if (index === -1) return null;
    
    anamneses[index] = {
      ...anamneses[index],
      ...updates,
      atualizadoEm: new Date()
    };
    
    this.setItem(STORAGE_KEYS.ANAMNESES, anamneses);
    return anamneses[index];
  }

  deleteAnamnese(id: string): boolean {
    const anamneses = this.getAnamneses();
    const filteredAnamneses = anamneses.filter(a => a.id !== id);
    
    if (filteredAnamneses.length === anamneses.length) return false;
    
    this.setItem(STORAGE_KEYS.ANAMNESES, filteredAnamneses);
    return true;
  }

  // Documentos
  getDocumentos(): DocumentoPaciente[] {
    return this.getItem<DocumentoPaciente>(STORAGE_KEYS.DOCUMENTOS);
  }

  saveDocumento(documento: Omit<DocumentoPaciente, 'id' | 'criadoEm' | 'atualizadoEm'>): DocumentoPaciente {
    const documentos = this.getDocumentos();
    const now = new Date();
    const newDocumento: DocumentoPaciente = {
      ...documento,
      id: this.generateId(),
      criadoEm: now,
      atualizadoEm: now
    };
    
    documentos.push(newDocumento);
    this.setItem(STORAGE_KEYS.DOCUMENTOS, documentos);
    return newDocumento;
  }

  updateDocumento(id: string, updates: Partial<DocumentoPaciente>): DocumentoPaciente | null {
    const documentos = this.getDocumentos();
    const index = documentos.findIndex(d => d.id === id);
    
    if (index === -1) return null;
    
    documentos[index] = {
      ...documentos[index],
      ...updates,
      atualizadoEm: new Date()
    };
    
    this.setItem(STORAGE_KEYS.DOCUMENTOS, documentos);
    return documentos[index];
  }

  deleteDocumento(id: string): boolean {
    const documentos = this.getDocumentos();
    const filteredDocumentos = documentos.filter(d => d.id !== id);
    
    if (filteredDocumentos.length === documentos.length) return false;
    
    this.setItem(STORAGE_KEYS.DOCUMENTOS, filteredDocumentos);
    return true;
  }

  // Métodos utilitários
  clearAllData(): void {
    Object.values(STORAGE_KEYS).forEach(key => {
      localStorage.removeItem(key);
    });
    console.log('Todos os dados foram limpos');
  }

  exportData() {
    return {
      pacientes: this.getPacientes(),
      consultas: this.getConsultas(),
      transacoes: this.getTransacoes(),
      prontuarios: this.getProntuarios(),
      anamneses: this.getAnamneses(),
      documentos: this.getDocumentos(),
      exportedAt: new Date()
    };
  }

  importData(data: any): boolean {
    try {
      if (data.pacientes) this.setItem(STORAGE_KEYS.PACIENTES, data.pacientes);
      if (data.consultas) this.setItem(STORAGE_KEYS.CONSULTAS, data.consultas);
      if (data.transacoes) this.setItem(STORAGE_KEYS.TRANSACOES, data.transacoes);
      if (data.prontuarios) this.setItem(STORAGE_KEYS.PRONTUARIOS, data.prontuarios);
      if (data.anamneses) this.setItem(STORAGE_KEYS.ANAMNESES, data.anamneses);
      if (data.documentos) this.setItem(STORAGE_KEYS.DOCUMENTOS, data.documentos);
      return true;
    } catch (error) {
      console.error('Erro ao importar dados:', error);
      return false;
    }
  }
}

export const localStorageService = new LocalStorageService();

// Limpar todos os dados existentes na inicialização (apenas uma vez no navegador)
if (typeof localStorage !== 'undefined' && !localStorage.getItem('dental-system-initialized')) {
  console.log('Inicializando sistema - limpando dados antigos...');
  localStorageService.clearAllData();
  localStorage.setItem('dental-system-initialized', 'true');
}
