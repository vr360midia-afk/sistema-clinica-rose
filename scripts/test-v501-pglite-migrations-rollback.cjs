const fs = require('fs');
const path = require('path');

(async () => {
  const { PGlite } = await import('@electric-sql/pglite');
  const db = new PGlite();

  // Simular ambiente mínimo Supabase anterior (V4.0.2) + schemas auth/storage + role authenticated/anon + clinica_id()
  await db.exec(`
    CREATE SCHEMA IF NOT EXISTS auth;
    CREATE SCHEMA IF NOT EXISTS storage;
    DO $$ BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
        CREATE ROLE authenticated;
      END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        CREATE ROLE anon;
      END IF;
    END $$;

    CREATE TABLE IF NOT EXISTS public._sim_ctx (
      current_uid UUID,
      current_clinica UUID
    );
    INSERT INTO public._sim_ctx VALUES (NULL, NULL);

    CREATE OR REPLACE FUNCTION auth.uid() RETURNS UUID LANGUAGE sql AS $$
      SELECT current_uid FROM public._sim_ctx LIMIT 1;
    $$;

    CREATE OR REPLACE FUNCTION public.clinica_id() RETURNS UUID LANGUAGE sql AS $$
      SELECT current_clinica FROM public._sim_ctx LIMIT 1;
    $$;

    CREATE TABLE IF NOT EXISTS public.configuracoes (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL,
      nome_clinica TEXT
    );
    CREATE TABLE IF NOT EXISTS public.pacientes (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL,
      nome TEXT
    );
    CREATE TABLE IF NOT EXISTS public.documentos_clinicos (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID,
      clinica_id UUID,
      paciente_id UUID,
      identificador TEXT,
      tipo TEXT,
      assinado_em TIMESTAMPTZ,
      itens JSONB DEFAULT '{}'::jsonb
    );
    CREATE TABLE IF NOT EXISTS public.documentos_paciente (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL,
      paciente_id UUID,
      url TEXT
    );
    CREATE TABLE IF NOT EXISTS public.user_roles (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL,
      clinica_id UUID,
      role TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS public.equipe (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      usuario_id UUID NOT NULL,
      clinica_id UUID NOT NULL
    );
    CREATE TABLE IF NOT EXISTS storage.buckets (
      id TEXT PRIMARY KEY,
      name TEXT,
      public BOOLEAN DEFAULT true
    );
    CREATE TABLE IF NOT EXISTS storage.objects (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      bucket_id TEXT,
      name TEXT,
      owner UUID
    );
    INSERT INTO storage.buckets (id, name, public) VALUES ('documentos-pacientes', 'documentos-pacientes', true);
  `);

  const setCtx = async (uid, cid) => {
    await db.query('UPDATE public._sim_ctx SET current_uid = $1, current_clinica = $2', [uid, cid]);
  };

  const clinicaA = '11111111-1111-1111-1111-111111111111';
  const userA = '11111111-1111-1111-1111-111111111111';
  const clinicaB = '22222222-2222-2222-2222-222222222222';
  const userB = '22222222-2222-2222-2222-222222222222';
  const consulta1 = 'cccccccc-cccc-cccc-cccc-cccccccccccc';
  const paciente1 = 'dddddddd-dddd-dddd-dddd-dddddddddddd';

  // Seed pré-atualização (simulando V4.0.2 com dados históricos + contrato assinado)
  await db.query(`INSERT INTO public.configuracoes (user_id, nome_clinica) VALUES ($1, 'Clinica Ficticia V402')`, [clinicaA]);
  await db.query(`INSERT INTO public.pacientes (id, user_id, nome) VALUES ($1, $2, 'Paciente Historico')`, [paciente1, clinicaA]);
  await db.query(
    `INSERT INTO public.documentos_clinicos (user_id, clinica_id, identificador, tipo, assinado_em, itens) VALUES ($1, $1, 'CTR-ASSINADO-01', 'contrato', now(), '{"pdfStoragePath":"contratos/CTR-ASSINADO-01/final.pdf"}'::jsonb)`,
    [clinicaA]
  );

  // 1. Testar migration V4.9.0 UP + registro pós-atualização + ROLLBACK zero-data-loss!
  const mig490 = fs.readFileSync(path.join('supabase', 'migrations', '20261211_v490_inteligencia_financeira_config.sql'), 'utf8');
  const rb490 = fs.readFileSync(path.join('supabase', 'migrations', 'rollback_20261211_v490_inteligencia_financeira_config.sql'), 'utf8');
  await db.exec(mig490);
  await db.exec(`UPDATE public.configuracoes SET inteligencia_financeira_config = '{"custoHora": 180}'::jsonb WHERE nome_clinica = 'Clinica Ficticia V402'`);
  await db.exec(rb490);
  // Verifica que o rollback arquivou E preservou o registro pós-atualização!
  const r490Arch = await db.query(`SELECT payload FROM public.rollback_archive_v490_inteligencia_financeira`);
  const r490Preserved = await db.query(`SELECT nome_clinica, inteligencia_financeira_config FROM public.configuracoes`);
  if (r490Arch.rows.length !== 1 || r490Arch.rows[0].payload.custoHora !== 180) throw new Error('Rollback V4.9.0 não arquivou dados pós-atualização!');
  if (r490Preserved.rows[0].inteligencia_financeira_config.custoHora !== 180) throw new Error('Rollback V4.9.0 destruiu dados pós-atualização!');
  await db.exec(mig490);
  console.log('PASS [PGlite 1/6]: Migration V4.9.0 UP -> dados pós-atualização -> ROLLBACK zero-data-loss (arquivado + preservado)');

  // 2. Testar migration V5.0.1 UP + cross-device + conflito otimista
  const mig501 = fs.readFileSync(path.join('supabase', 'migrations', '20261211_v501_persistencia_cross_device_atendimento_pendencias.sql'), 'utf8');
  const rb501 = fs.readFileSync(path.join('supabase', 'migrations', 'rollback_20261211_v501_persistencia_cross_device_atendimento_pendencias.sql'), 'utf8');
  await db.exec(mig501);

  await setCtx(userA, clinicaA);
  const s1 = await db.query(`SELECT public.salvar_rascunho_atendimento_v501($1,$2,$3,$4,$5,$6,$7,$8) AS res`, [
    consulta1, paciente1, 'Nota iniciada no PC', '', '', 'Desktop-Chrome', null, false
  ]);
  if (!s1.rows[0].res.ok || s1.rows[0].res.versao !== 1) throw new Error('Falha criar v1');

  const s2 = await db.query(`SELECT public.salvar_rascunho_atendimento_v501($1,$2,$3,$4,$5,$6,$7,$8) AS res`, [
    consulta1, paciente1, 'Nota continuada no iPad', 'Sensibilidade leve', '', 'iPad-Safari', 1, false
  ]);
  if (!s2.rows[0].res.ok || s2.rows[0].res.versao !== 2) throw new Error('Falha atualizar v2');

  const sConflito = await db.query(`SELECT public.salvar_rascunho_atendimento_v501($1,$2,$3,$4,$5,$6,$7,$8) AS res`, [
    consulta1, paciente1, 'Edicao antiga do PC (stale)', '', '', 'Desktop-Chrome', 1, false
  ]);
  if (!sConflito.rows[0].res.conflito || sConflito.rows[0].res.versao_servidor !== 2) throw new Error('Falha detectar conflito otimista');
  console.log('PASS [PGlite 2/6]: Cross-device PC -> iPad (v1->v2) e bloqueio de sobrescrita stale');

  // 3. Testar Gestão de Pendências + conflito otimista
  const p1 = await db.query(`SELECT public.salvar_gestao_pendencia_v501($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9) AS res`, [
    'orc_pendente:123', 'alta', 'Dra. Rosangela', '2026-12-20', null, null, JSON.stringify([{ acao: 'Criada' }]), null, false
  ]);
  const p2 = await db.query(`SELECT public.salvar_gestao_pendencia_v501($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9) AS res`, [
    'orc_pendente:123', 'media', 'Recepcao', '2026-12-22', '2026-12-18', 'Paciente viajando', JSON.stringify([{ acao: 'Adiada' }]), 1, false
  ]);
  const pConflito = await db.query(`SELECT public.salvar_gestao_pendencia_v501($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9) AS res`, [
    'orc_pendente:123', 'baixa', 'Outro', null, null, null, '[]', 1, false
  ]);
  if (!p1.rows[0].res.ok || !p2.rows[0].res.ok || !pConflito.rows[0].res.conflito) throw new Error('Falha pendencias');
  console.log('PASS [PGlite 3/6]: Gestao de Pendencias cross-device + optimistic locking');

  // 4. Testar rejeição anônima na RPC
  await setCtx(null, null);
  let anonBlocked = false;
  try {
    await db.query(`SELECT public.salvar_rascunho_atendimento_v501($1,$2,$3,$4,$5,$6,$7,$8)`, [
      consulta1, paciente1, 'Hack anonimo', '', '', 'Anon', null, true
    ]);
  } catch (e) {
    anonBlocked = /Autentica/i.test(e.message);
  }
  if (!anonBlocked) throw new Error('Anonimo nao foi bloqueado na RPC!');
  console.log('PASS [PGlite 4/6]: Chamada anonima bloqueada na RPC');

  // 5. Testar ROLLBACK V5.0.1 ZERO-DATA-LOSS: tabelas com dados criados pós-atualização DEVEM SER PRESERVADAS!
  await db.exec(rb501);
  const rascPres = await db.query(`SELECT notas_rapidas, versao FROM public.rascunhos_atendimento_dia`);
  const pendPres = await db.query(`SELECT chave_pendencia, responsavel FROM public.pendencias_gestao_clinica`);
  if (rascPres.rows.length !== 1 || rascPres.rows[0].notas_rapidas !== 'Nota continuada no iPad') {
    throw new Error('Rollback V5.0.1 destruiu rascunhos criados pós-atualização!');
  }
  if (pendPres.rows.length !== 1 || pendPres.rows[0].responsavel !== 'Recepcao') {
    throw new Error('Rollback V5.0.1 destruiu pendências criadas pós-atualização!');
  }
  await db.exec(mig501);
  console.log('PASS [PGlite 5/6]: Rollback V5.0.1 ZERO-DATA-LOSS preservou 100% dos rascunhos e pendências pós-atualização + RE-UP OK');

  // 6. Testar migration V5.0.2 (Hardening Storage Multitenant) sobre schema V4.0.2 + proteção contrato assinado + rollback mantendo public=false
  const mig502 = fs.readFileSync(path.join('supabase', 'migrations', '20261211_v502_hardening_storage_rls_multitenant.sql'), 'utf8');
  const rb502 = fs.readFileSync(path.join('supabase', 'migrations', 'rollback_20261211_v502_hardening_storage_rls_multitenant.sql'), 'utf8');
  await db.exec(mig502);
  const bState = await db.query(`SELECT public FROM storage.buckets WHERE id = 'documentos-pacientes'`);
  if (bState.rows[0].public !== false) throw new Error('Bucket não ficou privado!');

  // Clínica A pode ler seu contrato assinado, mas NÃO pode deletar contrato assinado!
  await setCtx(userA, clinicaA);
  const canSelA = await db.query(`SELECT public.pode_acessar_objeto_storage_clinica('contratos/CTR-ASSINADO-01/final.pdf', NULL, 'SELECT') AS ok`);
  const canDelSignedA = await db.query(`SELECT public.pode_acessar_objeto_storage_clinica('contratos/CTR-ASSINADO-01/final.pdf', NULL, 'DELETE') AS ok`);
  if (canSelA.rows[0].ok !== true || canDelSignedA.rows[0].ok !== false) {
    throw new Error(`Regra contrato assinado falhou: sel=${canSelA.rows[0].ok}, del=${canDelSignedA.rows[0].ok}`);
  }
  // Clínica B NÃO pode ler, subir ou deletar no namespace da Clínica A!
  await setCtx(userB, clinicaB);
  const canSelB = await db.query(`SELECT public.pode_acessar_objeto_storage_clinica('contratos/CTR-ASSINADO-01/final.pdf', NULL, 'SELECT') AS ok`);
  const canInsB = await db.query(`SELECT public.pode_acessar_objeto_storage_clinica('${clinicaA}/hack.pdf', '${userB}'::uuid, 'INSERT') AS ok`);
  if (canSelB.rows[0].ok !== false || canInsB.rows[0].ok !== false) {
    throw new Error(`Isolamento multitenant Storage falhou: selB=${canSelB.rows[0].ok}, insB=${canInsB.rows[0].ok}`);
  }
  // Rollback V5.0.2 mantém bucket public=false!
  await db.exec(rb502);
  const bAfterRb = await db.query(`SELECT public FROM storage.buckets WHERE id = 'documentos-pacientes'`);
  if (bAfterRb.rows[0].public !== false) throw new Error('Rollback V5.0.2 reabriu bucket público!');
  await db.exec(mig502);
  console.log('PASS [PGlite 6/6]: Migration V5.0.2 Storage multitenant + imutabilidade contrato assinado + rollback mantendo public=false OK');
  process.exit(0);
})().catch((e) => {
  console.error('FAIL:', e);
  process.exit(1);
});
