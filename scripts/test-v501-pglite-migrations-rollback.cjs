const fs = require('fs');
const path = require('path');

(async () => {
  const { PGlite } = await import('@electric-sql/pglite');
  const db = new PGlite();

  // Simular ambiente mínimo Supabase (schema auth + role authenticated + clinica_id())
  await db.exec(`
    CREATE SCHEMA IF NOT EXISTS auth;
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
      clinica_id UUID NOT NULL,
      nome_clinica TEXT
    );
  `);

  const setCtx = async (uid, cid) => {
    await db.query('UPDATE public._sim_ctx SET current_uid = $1, current_clinica = $2', [uid, cid]);
  };

  // 1. Testar migration V4.9.0 UP + dados + ROLLBACK + UP
  const mig490 = fs.readFileSync(path.join('supabase', 'migrations', '20261211_v490_inteligencia_financeira_config.sql'), 'utf8');
  const rb490 = fs.readFileSync(path.join('supabase', 'migrations', 'rollback_20261211_v490_inteligencia_financeira_config.sql'), 'utf8');
  await db.exec(mig490);
  await db.exec(`INSERT INTO public.configuracoes (clinica_id, nome_clinica, inteligencia_financeira_config) VALUES ('11111111-1111-1111-1111-111111111111', 'Clinica Ficticia', '{"custoHora": 180}'::jsonb)`);
  const r490Before = await db.query(`SELECT nome_clinica, inteligencia_financeira_config FROM public.configuracoes`);
  if (r490Before.rows[0].inteligencia_financeira_config.custoHora !== 180) throw new Error('V4.9.0 UP falhou');
  await db.exec(rb490);
  const r490AfterRb = await db.query(`SELECT nome_clinica FROM public.configuracoes`);
  if (r490AfterRb.rows.length !== 1 || r490AfterRb.rows[0].nome_clinica !== 'Clinica Ficticia') throw new Error('V4.9.0 Rollback corrompeu dados existentes!');
  await db.exec(mig490);
  console.log('PASS [PGlite 1/5]: Migration V4.9.0 UP -> registro ficticio -> ROLLBACK preservando tabela -> RE-UP');

  // 2. Testar migration V5.0.1 UP
  const mig501 = fs.readFileSync(path.join('supabase', 'migrations', '20261211_v501_persistencia_cross_device_atendimento_pendencias.sql'), 'utf8');
  const rb501 = fs.readFileSync(path.join('supabase', 'migrations', 'rollback_20261211_v501_persistencia_cross_device_atendimento_pendencias.sql'), 'utf8');
  await db.exec(mig501);

  const clinicaA = '11111111-1111-1111-1111-111111111111';
  const userA = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  const consulta1 = 'cccccccc-cccc-cccc-cccc-cccccccccccc';
  const paciente1 = 'dddddddd-dddd-dddd-dddd-dddddddddddd';

  // 3. Testar PC salva v1 -> iPad lê v1 e salva v2 -> PC tenta salvar com versao_esperada=1 -> CONFLITO detectado sem sobrescrever!
  await setCtx(userA, clinicaA);
  const s1 = await db.query(`SELECT public.salvar_rascunho_atendimento_v501($1,$2,$3,$4,$5,$6,$7,$8) AS res`, [
    consulta1, paciente1, 'Nota iniciada no PC', '', '', 'Desktop-Chrome', null, false
  ]);
  if (!s1.rows[0].res.ok || s1.rows[0].res.versao !== 1) throw new Error('Falha criar v1: ' + JSON.stringify(s1.rows[0].res));

  const s2 = await db.query(`SELECT public.salvar_rascunho_atendimento_v501($1,$2,$3,$4,$5,$6,$7,$8) AS res`, [
    consulta1, paciente1, 'Nota continuada no iPad', 'Sensibilidade leve', '', 'iPad-Safari', 1, false
  ]);
  if (!s2.rows[0].res.ok || s2.rows[0].res.versao !== 2) throw new Error('Falha atualizar v2: ' + JSON.stringify(s2.rows[0].res));

  const sConflito = await db.query(`SELECT public.salvar_rascunho_atendimento_v501($1,$2,$3,$4,$5,$6,$7,$8) AS res`, [
    consulta1, paciente1, 'Edicao antiga do PC (stale)', '', '', 'Desktop-Chrome', 1, false
  ]);
  if (sConflito.rows[0].res.ok !== false || sConflito.rows[0].res.conflito !== true || sConflito.rows[0].res.versao_servidor !== 2) {
    throw new Error('Falha detectar conflito otimista: ' + JSON.stringify(sConflito.rows[0].res));
  }
  const checkIntacto = await db.query(`SELECT notas_rapidas, versao FROM public.rascunhos_atendimento_dia WHERE consulta_id = $1`, [consulta1]);
  if (checkIntacto.rows[0].notas_rapidas !== 'Nota continuada no iPad' || checkIntacto.rows[0].versao !== 2) {
    throw new Error('Conflito sobrescreveu dados!');
  }
  console.log('PASS [PGlite 2/5]: Cross-device PC -> iPad (v1->v2) e bloqueio de sobrescrita stale (conflito=true, dados intactos)');

  // 4. Testar Gestão de Pendências + conflito otimista
  const p1 = await db.query(`SELECT public.salvar_gestao_pendencia_v501($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9) AS res`, [
    'orc_pendente:123', 'alta', 'Dra. Rosangela', '2026-12-20', null, null, JSON.stringify([{ acao: 'Criada' }]), null, false
  ]);
  if (!p1.rows[0].res.ok || p1.rows[0].res.versao !== 1) throw new Error('Falha pendencia v1');

  const p2 = await db.query(`SELECT public.salvar_gestao_pendencia_v501($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9) AS res`, [
    'orc_pendente:123', 'media', 'Recepcao', '2026-12-22', '2026-12-18', 'Paciente viajando', JSON.stringify([{ acao: 'Adiada' }]), 1, false
  ]);
  if (!p2.rows[0].res.ok || p2.rows[0].res.versao !== 2) throw new Error('Falha pendencia v2');

  const pConflito = await db.query(`SELECT public.salvar_gestao_pendencia_v501($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9) AS res`, [
    'orc_pendente:123', 'baixa', 'Outro', null, null, null, '[]', 1, false
  ]);
  if (!pConflito.rows[0].res.conflito || pConflito.rows[0].res.versao_servidor !== 2) throw new Error('Falha conflito pendencia');
  console.log('PASS [PGlite 3/5]: Gestao de Pendencias cross-device + optimistic locking validados');

  // 5. Testar rejeição sem autenticação (anônimo)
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
  console.log('PASS [PGlite 4/5]: Chamada anonima bloqueada na RPC');

  // 6. Testar ROLLBACK V5.0.1 preservando configuracoes_clinica
  await db.exec(rb501);
  const checkTables = await db.query(`SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename IN ('rascunhos_atendimento_dia', 'pendencias_gestao_clinica')`);
  if (checkTables.rows.length !== 0) throw new Error('Rollback V5.0.1 nao removeu tabelas');
  const checkCfg = await db.query(`SELECT nome_clinica FROM public.configuracoes`);
  if (checkCfg.rows.length !== 1) throw new Error('Rollback V5.0.1 afetou tabela existente!');
  await db.exec(mig501);
  console.log('PASS [PGlite 5/5]: Rollback V5.0.1 limpo (0 impacto em tabelas existentes) e re-aplicacao idempotente OK');
  process.exit(0);
})().catch((e) => {
  console.error('FAIL:', e);
  process.exit(1);
});
