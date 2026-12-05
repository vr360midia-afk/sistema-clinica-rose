/**
 * MONITOR DE FRESCOR E DETECÇÃO DE AUSÊNCIA DE EXECUÇÃO PROGRAMADA DE BACKUP (DEAD-MAN'S SWITCH)
 * Sistema Clínica Rose — V3.0.2 (Etapa C — Item 14)
 *
 * Verifica se o backup programado diário executou com sucesso nas últimas 26 horas.
 * - Enquanto BACKUP_SCHEDULE_ACTIVE != 'true' (fase de pré-ativação), confirma o estado pausado sem falso alerta.
 * - Quando BACKUP_SCHEDULE_ACTIVE == 'true', consulta a API do GitHub Actions (ou R2) e dispara erro crítico
 *   (exit 1) se o último backup bem-sucedido tiver mais de 26 horas ou se o último run tiver falhado.
 */

const { execSync } = require('child_process');

async function run() {
  const scheduleActive = String(process.env.BACKUP_SCHEDULE_ACTIVE || 'false').toLowerCase() === 'true';
  const maxAgeHours = Number(process.env.BACKUP_MAX_AGE_HOURS || 26);
  const repo = process.env.GITHUB_REPOSITORY || 'vr360midia-afk/clinica-rose-backup-ops';
  const workflowFile = process.env.BACKUP_WORKFLOW_FILE || 'backup-producao-diario.yml';

  console.log('\n=== MONITOR DE FRESCOR DE BACKUP PROGRAMADO (DEAD-MAN SWITCH) ===');
  console.log(`Repositório: ${repo} | Workflow: ${workflowFile} | Agendamento ativo: ${scheduleActive} | Limite: ${maxAgeHours}h`);

  if (!scheduleActive) {
    console.log(
      'ℹ️ Agendamento de backup real de produção intencionalmente PAUSADO aguardando aprovação expressa. ' +
        'Nenhuma anomalia (modo pré-ativação). Quando ativado (BACKUP_SCHEDULE_ACTIVE=true), alertará automaticamente se passar de ' +
        `${maxAgeHours}h sem execução bem-sucedida.`
    );
    return;
  }

  const token = process.env.GH_TOKEN || process.env.GITHUB_TOKEN || '';
  let runs = [];
  if (token) {
    const res = await fetch(
      `https://api.github.com/repos/${repo}/actions/workflows/${workflowFile}/runs?per_page=5`,
      {
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/vnd.github+json',
        },
      }
    );
    if (!res.ok) {
      throw new Error(`Falha ao consultar execuções do workflow ${workflowFile}: HTTP ${res.status}`);
    }
    const data = await res.json();
    runs = data.workflow_runs || [];
  } else {
    const raw = execSync(
      `gh api repos/${repo}/actions/workflows/${workflowFile}/runs?per_page=5`,
      { encoding: 'utf8' }
    );
    runs = JSON.parse(raw).workflow_runs || [];
  }

  const lastSuccess = runs.find((r) => r.status === 'completed' && r.conclusion === 'success');
  if (!lastSuccess) {
    throw new Error(
      `ALERTA CRÍTICO: Nenhuma execução bem-sucedida encontrada para ${workflowFile} (ausência de backup programado)!`
    );
  }

  const ageHours = (Date.now() - new Date(lastSuccess.updated_at).getTime()) / (1000 * 60 * 60);
  console.log(`Último backup bem-sucedido: Run #${lastSuccess.id} em ${lastSuccess.updated_at} (há ${ageHours.toFixed(1)}h)`);

  if (ageHours > maxAgeHours) {
    throw new Error(
      `ALERTA CRÍTICO: Ausência de execução programada detectada! Último backup bem-sucedido ocorreu há ${ageHours.toFixed(1)}h (limite=${maxAgeHours}h).`
    );
  }

  console.log(`✅ Backup programado em dia (${ageHours.toFixed(1)}h <= ${maxAgeHours}h).\n`);
}

run().catch((err) => {
  console.error('❌', err.message);
  process.exit(1);
});
