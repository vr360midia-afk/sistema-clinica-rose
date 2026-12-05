import React from 'react';
import { PainelContasFinanceirasV4 } from '@/components/financeiro/contas-v4/PainelContasFinanceirasV4';

/**
 * Gerenciador de Contas Financeiras e Conciliação Bancária (V4)
 * Persistido no Supabase com RLS multi-clínica, centavos inteiros, Marco Zero e Conciliação OFX/CSV.
 */
export const ContasBancariasManager: React.FC = () => {
  return <PainelContasFinanceirasV4 />;
};

export default ContasBancariasManager;
