/**
 * Hook universal de gravação e transcrição de áudio para Orçamento Inteligente (V4.2.0)
 *
 * Compatibilidade priorizada:
 * - iPhone (Safari iOS & Chrome iOS): audio/mp4 + webkitSpeechRecognition + fallback upload de arquivo
 * - Android (Chrome): audio/webm;codecs=opus + SpeechRecognition pt-BR
 * - Desktop (Chrome, Edge, Safari, Firefox): MediaRecorder + Web Speech API + fallback arquivo/texto
 *
 * Privacidade / LGPD:
 * - Nunca grava automaticamente sem ação explícita do usuário.
 * - Áudio permanece exclusivamente em memória volátil (Blob/ObjectURL) e é revogado ao limpar/fechar.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';

export type EstadoGravacaoAudio =
  | 'ocioso'
  | 'gravando'
  | 'pausado'
  | 'gravado'
  | 'transcrevendo'
  | 'erro';

export interface ArquivoAudioCapturado {
  blob: Blob;
  url: string;
  mimeType: string;
  nomeArquivo: string;
  tamanhoBytes: number;
  duracaoSegundos: number;
  origem: 'microfone' | 'upload';
}

const MIME_TYPES_PRIORIDADE = [
  'audio/mp4', // Prioridade iOS Safari
  'audio/webm;codecs=opus', // Chrome Desktop / Android
  'audio/webm',
  'audio/ogg;codecs=opus',
  'audio/aac',
];

function escolherMimeTypeSuportado(): string {
  if (typeof window === 'undefined' || typeof MediaRecorder === 'undefined') return '';
  if (typeof MediaRecorder.isTypeSupported !== 'function') return '';
  for (const m of MIME_TYPES_PRIORIDADE) {
    try {
      if (MediaRecorder.isTypeSupported(m)) return m;
    } catch {
      // continua
    }
  }
  return '';
}

export type PoliticaPrivacidadeVoz = 'clinico_estrito' | 'comercial_padrao';

export interface OpcoesGravacaoAudio {
  politicaPrivacidade?: PoliticaPrivacidadeVoz;
}

export interface DiagnosticoPrivacidadeVoz {
  politicaPrivacidade: PoliticaPrivacidadeVoz;
  possuiWebSpeechApi: boolean;
  suportaProcessLocallyVerificado: boolean;
  reconhecimentoVozNuvemBloqueado: boolean;
  arquivosAudioApenasReproducao: boolean;
  motivoPolitica: string;
}

function getSpeechRecognitionCtor(): any {
  if (typeof window === 'undefined') return null;
  const w = window as any;
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

/**
 * Verifica se a SpeechRecognition API do navegador expõe explicitamente
 * a propriedade W3C `processLocally` para processamento estritamente on-device.
 * Na ausência dessa garantia técnica verificável, webkitSpeechRecognition tradicional
 * (Chrome/Edge/Safari) pode transmitir áudio a servidores de terceiros (Google/Apple/Microsoft).
 */
export function verificarSuporteProcessLocallyEstrito(): boolean {
  const Ctor = getSpeechRecognitionCtor();
  if (!Ctor) return false;
  try {
    const inst = new Ctor();
    const temProp = 'processLocally' in inst;
    const temMetodoAvailable = typeof Ctor.available === 'function';
    return Boolean(temProp && temMetodoAvailable);
  } catch {
    return false;
  }
}

async function blobParaBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const res = String(reader.result || '');
      const idx = res.indexOf(',');
      resolve(idx >= 0 ? res.slice(idx + 1) : res);
    };
    reader.onerror = () => reject(new Error('Falha ao ler arquivo de áudio em memória.'));
    reader.readAsDataURL(blob);
  });
}

export function formatarCronometroAudio(segundos: number): string {
  const s = Math.max(0, Math.floor(segundos));
  const min = Math.floor(s / 60);
  const seg = s % 60;
  return `${String(min).padStart(2, '0')}:${String(seg).padStart(2, '0')}`;
}

export function useGravacaoAudioOrcamento(
  onTranscricaoAtualizada?: (texto: string) => void,
  opcoes?: OpcoesGravacaoAudio
) {
  const politicaPrivacidade: PoliticaPrivacidadeVoz =
    opcoes?.politicaPrivacidade || 'clinico_estrito';
  const [estado, setEstado] = useState<EstadoGravacaoAudio>('ocioso');
  const [segundos, setSegundos] = useState(0);
  const [audioCapturado, setAudioCapturado] = useState<ArquivoAudioCapturado | null>(null);
  const [transcricaoAoVivo, setTranscricaoAoVivo] = useState('');
  const [erroAudio, setErroAudio] = useState<string | null>(null);
  const [avisoTranscricao, setAvisoTranscricao] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const segundosRef = useRef(0);
  const recognitionRef = useRef<any>(null);
  const transcricaoFinalRef = useRef('');
  const audioUrlRef = useRef<string | null>(null);

  const suportaMediaRecorder =
    typeof window !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices?.getUserMedia) &&
    typeof MediaRecorder !== 'undefined';

  const suportaPausa =
    suportaMediaRecorder && typeof MediaRecorder.prototype.pause === 'function';

  const possuiWebSpeechApi = Boolean(getSpeechRecognitionCtor());
  const suportaProcessLocallyVerificado = verificarSuporteProcessLocallyEstrito();
  const reconhecimentoVozNuvemBloqueado =
    politicaPrivacidade === 'clinico_estrito' && !suportaProcessLocallyVerificado;

  // Em modo clínico estrito, só considera ditado nativo disponível se houver garantia verificada de processLocally
  const suportaDitadoNativo =
    politicaPrivacidade === 'clinico_estrito'
      ? suportaProcessLocallyVerificado
      : possuiWebSpeechApi;

  const diagnosticoPrivacidade: DiagnosticoPrivacidadeVoz = {
    politicaPrivacidade,
    possuiWebSpeechApi,
    suportaProcessLocallyVerificado,
    reconhecimentoVozNuvemBloqueado,
    arquivosAudioApenasReproducao: true,
    motivoPolitica: reconhecimentoVozNuvemBloqueado
      ? 'Reconhecimento de voz em nuvem (webkitSpeechRecognition) desabilitado por proteção de privacidade: sem garantia técnica de processamento 100% local neste navegador. Gravação e arquivos de áudio funcionam apenas para reprodução local em memória volátil.'
      : suportaProcessLocallyVerificado
        ? 'Navegador com suporte a processLocally on-device detectado.'
        : 'Modo comercial padrão com ditado nativo do navegador.',
  };

  const limparTimer = useCallback(() => {
    if (timerRef.current != null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const pararStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {
          // ignora
        }
      });
      streamRef.current = null;
    }
  }, []);

  const pararReconhecimentoVoz = useCallback(() => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.onend = null;
        recognitionRef.current.stop();
      } catch {
        // ignora
      }
      recognitionRef.current = null;
    }
  }, []);

  const revogarAudioAnterior = useCallback(() => {
    if (audioUrlRef.current) {
      try {
        URL.revokeObjectURL(audioUrlRef.current);
      } catch {
        // ignora
      }
      audioUrlRef.current = null;
    }
  }, []);

  // Limpeza automática de memória volátil ao desmontar componente (LGPD)
  useEffect(() => {
    return () => {
      chunksRef.current = [];
      limparTimer();
      pararReconhecimentoVoz();
      pararStream();
      revogarAudioAnterior();
    };
  }, [limparTimer, pararReconhecimentoVoz, pararStream, revogarAudioAnterior]);

  const iniciarReconhecimentoVozNativo = useCallback(() => {
    // Trava obrigatória de privacidade (Auditoria V4.5.0):
    // Jamais envia áudio clínico ou dados pessoais a servidores Google/Apple/Microsoft via webkitSpeechRecognition!
    if (politicaPrivacidade === 'clinico_estrito') {
      if (!verificarSuporteProcessLocallyEstrito()) {
        setAvisoTranscricao(
          'Reconhecimento de voz automático desabilitado por privacidade (este navegador pode enviar áudio a servidores externos). O áudio gravado fica apenas em memória volátil para reprodução local; digite ou cole o texto abaixo.'
        );
        return;
      }
    }

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return;
    try {
      const rec = new Ctor();
      if (politicaPrivacidade === 'clinico_estrito') {
        rec.processLocally = true;
      }
      rec.lang = 'pt-BR';
      rec.continuous = true;
      rec.interimResults = true;
      rec.maxAlternatives = 1;

      rec.onresult = (event: any) => {
        let interim = '';
        let novoFinal = transcricaoFinalRef.current;
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const piece = String(event.results[i][0]?.transcript || '').trim();
          if (!piece) continue;
          if (event.results[i].isFinal) {
            novoFinal = `${novoFinal} ${piece}`.trim();
          } else {
            interim = `${interim} ${piece}`.trim();
          }
        }
        transcricaoFinalRef.current = novoFinal;
        const combinado = `${novoFinal} ${interim}`.trim();
        setTranscricaoAoVivo(combinado);
        onTranscricaoAtualizada?.(combinado);
      };

      rec.onerror = (ev: any) => {
        // Erros transitórios do reconhecimento nativo não interrompem a gravação do áudio!
        if (ev?.error === 'network') {
          setAvisoTranscricao(
            'Sem conexão para ditado nativo ao vivo. O áudio continua sendo gravado e você pode digitar ou transcrever ao reconectar.'
          );
        }
      };

      rec.onend = () => {
        // Reinicia automaticamente se o usuário ainda estiver gravando (comum no Safari iOS/Chrome)
        if (mediaRecorderRef.current?.state === 'recording') {
          try {
            rec.start();
          } catch {
            // ignora se já reiniciou
          }
        }
      };

      rec.start();
      recognitionRef.current = rec;
    } catch {
      // Se o navegador bloquear SpeechRecognition simultâneo ao MediaRecorder, segue gravando normalmente
    }
  }, [onTranscricaoAtualizada]);

  const iniciarGravacao = useCallback(async () => {
    setErroAudio(null);
    setAvisoTranscricao(null);

    if (!suportaMediaRecorder) {
      setEstado('erro');
      setErroAudio(
        'Gravação direta de áudio indisponível neste navegador. Você pode enviar um arquivo de áudio gravado no celular ou digitar a negociação abaixo.'
      );
      return;
    }

    try {
      revogarAudioAnterior();
      setAudioCapturado(null);
      chunksRef.current = [];
      transcricaoFinalRef.current = '';
      setTranscricaoAoVivo('');
      segundosRef.current = 0;
      setSegundos(0);

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      streamRef.current = stream;

      const mimeType = escolherMimeTypeSuportado();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        limparTimer();
        pararReconhecimentoVoz();
        pararStream();

        if (chunksRef.current.length === 0) {
          setEstado('ocioso');
          return;
        }

        const realMime = recorder.mimeType || mimeType || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: realMime });
        // Libera imediatamente os chunks brutos da memória após montar o Blob
        chunksRef.current = [];
        const url = URL.createObjectURL(blob);
        audioUrlRef.current = url;
        const ext = realMime.includes('mp4') ? 'm4a' : realMime.includes('ogg') ? 'ogg' : 'webm';

        setAudioCapturado({
          blob,
          url,
          mimeType: realMime,
          nomeArquivo: `negociacao-temporaria.${ext}`,
          tamanhoBytes: blob.size,
          duracaoSegundos: segundosRef.current,
          origem: 'microfone',
        });
        setEstado('gravado');
      };

      recorder.onerror = () => {
        limparTimer();
        pararReconhecimentoVoz();
        pararStream();
        setEstado('erro');
        setErroAudio('A gravação foi interrompida inesperadamente. Tente gravar novamente ou envie um arquivo de áudio.');
      };

      // Coleta pedaços a cada 1s para resiliência no iOS Safari / Android
      recorder.start(1000);
      setEstado('gravando');

      timerRef.current = window.setInterval(() => {
        segundosRef.current += 1;
        setSegundos(segundosRef.current);
      }, 1000);

      // Inicia ditado somente se permitido pela política de privacidade (em clinico_estrito bloqueia nuvem!)
      if (suportaDitadoNativo) {
        iniciarReconhecimentoVozNativo();
      } else if (politicaPrivacidade === 'clinico_estrito') {
        setAvisoTranscricao(
          'Gravação em memória local iniciada (sem envio externo). Reconhecimento de voz em nuvem desabilitado por privacidade — ouça a gravação após finalizar e digite/cole no campo de texto.'
        );
      }
    } catch (err: any) {
      pararStream();
      limparTimer();
      const name = String(err?.name || '');
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setErroAudio(
          'Permissão de microfone negada. Autorize o microfone nas configurações do navegador (Safari/Chrome) ou utilize "Enviar arquivo de áudio" / digitação.'
        );
      } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        setErroAudio(
          'Nenhum microfone encontrado neste dispositivo. Você pode enviar um arquivo de áudio ou digitar a negociação.'
        );
      } else {
        setErroAudio(
          `Não foi possível iniciar o microfone (${err?.message || 'erro desconhecido'}). Utilize o envio de arquivo ou a digitação manual.`
        );
      }
      setEstado('erro');
    }
  }, [
    suportaMediaRecorder,
    suportaDitadoNativo,
    revogarAudioAnterior,
    limparTimer,
    pararReconhecimentoVoz,
    pararStream,
    iniciarReconhecimentoVozNativo,
  ]);

  const pausarGravacao = useCallback(() => {
    const rec = mediaRecorderRef.current;
    if (!rec || rec.state !== 'recording' || !suportaPausa) return;
    try {
      rec.pause();
      limparTimer();
      pararReconhecimentoVoz();
      setEstado('pausado');
    } catch {
      // ignora se navegador não suportar pause em tempo de execução
    }
  }, [suportaPausa, limparTimer, pararReconhecimentoVoz]);

  const retomarGravacao = useCallback(() => {
    const rec = mediaRecorderRef.current;
    if (!rec || rec.state !== 'paused') return;
    try {
      rec.resume();
      setEstado('gravando');
      timerRef.current = window.setInterval(() => {
        segundosRef.current += 1;
        setSegundos(segundosRef.current);
      }, 1000);
      if (suportaDitadoNativo) {
        iniciarReconhecimentoVozNativo();
      }
    } catch {
      // ignora
    }
  }, [suportaDitadoNativo, iniciarReconhecimentoVozNativo]);

  const finalizarGravacao = useCallback(() => {
    const rec = mediaRecorderRef.current;
    if (!rec || (rec.state !== 'recording' && rec.state !== 'paused')) return;
    try {
      rec.stop();
    } catch {
      limparTimer();
      pararReconhecimentoVoz();
      pararStream();
      setEstado('ocioso');
    }
  }, [limparTimer, pararReconhecimentoVoz, pararStream]);

  const cancelarGravacao = useCallback(() => {
    chunksRef.current = [];
    const rec = mediaRecorderRef.current;
    if (rec && (rec.state === 'recording' || rec.state === 'paused')) {
      try {
        rec.onstop = null;
        rec.stop();
      } catch {
        // ignora
      }
    }
    mediaRecorderRef.current = null;
    limparTimer();
    pararReconhecimentoVoz();
    pararStream();
    revogarAudioAnterior();
    setAudioCapturado(null);
    setSegundos(0);
    segundosRef.current = 0;
    setErroAudio(null);
    setAvisoTranscricao(null);
    setEstado('ocioso');
  }, [limparTimer, pararReconhecimentoVoz, pararStream, revogarAudioAnterior]);

  const carregarArquivoAudio = useCallback(
    (file: File) => {
      setErroAudio(null);
      setAvisoTranscricao(null);

      if (!file) return;
      const maxBytes = 12 * 1024 * 1024;
      if (file.size > maxBytes) {
        setErroAudio('O arquivo de áudio excede o limite de 12 MB.');
        setEstado('erro');
        return;
      }

      const tipoValido =
        file.type.startsWith('audio/') ||
        /\.(m4a|mp3|wav|ogg|webm|aac|opus)$/i.test(file.name);
      if (!tipoValido) {
        setErroAudio('Formato inválido. Envie arquivos .m4a, .mp3, .wav, .ogg, .webm ou .aac.');
        setEstado('erro');
        return;
      }

      revogarAudioAnterior();
      const url = URL.createObjectURL(file);
      audioUrlRef.current = url;

      setAudioCapturado({
        blob: file,
        url,
        mimeType: file.type || 'audio/mp4',
        nomeArquivo: file.name,
        tamanhoBytes: file.size,
        duracaoSegundos: 0,
        origem: 'upload',
      });
      setAvisoTranscricao(
        'Arquivo carregado apenas em memória local para reprodução auditiva. Arquivos MP3/M4A/WAV não são transcritos automaticamente nem enviados a servidores externos.'
      );
      setEstado('gravado');
    },
    [revogarAudioAnterior]
  );

  const transcreverAudioViaBackend = useCallback(async (): Promise<{
    ok: boolean;
    texto?: string;
    motivo?: string;
  }> => {
    if (politicaPrivacidade === 'clinico_estrito') {
      const msg =
        'Envio de áudio para transcrição externa bloqueado pela política de privacidade clínica. Reproduza o áudio localmente e informe o texto no campo abaixo.';
      setAvisoTranscricao(msg);
      return { ok: false, motivo: msg };
    }
    if (!audioCapturado) {
      return { ok: false, motivo: 'Nenhum áudio disponível para transcrição.' };
    }

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      const msg =
        'Você está sem conexão com a internet. Edite ou digite a negociação no campo abaixo — o motor de interpretação funciona 100% offline.';
      setAvisoTranscricao(msg);
      return { ok: false, motivo: msg };
    }

    setEstado('transcrevendo');
    setErroAudio(null);
    setAvisoTranscricao(null);

    try {
      const base64 = await blobParaBase64(audioCapturado.blob);
      const { data, error } = await supabase.functions.invoke('orcamento-inteligente', {
        body: {
          action: 'transcribe',
          audioBase64: base64,
          mimeType: audioCapturado.mimeType,
        },
      });

      setEstado('gravado');

      if (error || !data?.ok) {
        const msg =
          data?.message ||
          'Transcrição automática em nuvem não ativada (política custo zero). Você pode reproduzir o áudio acima, usar o ditado ao vivo gratuito ou editar o texto abaixo.';
        setAvisoTranscricao(msg);
        return { ok: false, motivo: msg };
      }

      const texto = String(data.text || '').trim();
      setTranscricaoAoVivo(texto);
      onTranscricaoAtualizada?.(texto);
      return { ok: true, texto };
    } catch {
      setEstado('gravado');
      const msg =
        'Serviço de transcrição temporariamente indisponível. Reproduza o áudio gravado e revise ou digite o texto abaixo.';
      setAvisoTranscricao(msg);
      return { ok: false, motivo: msg };
    }
  }, [audioCapturado, onTranscricaoAtualizada]);

  return {
    estado,
    segundos,
    tempoFormatado: formatarCronometroAudio(segundos),
    audioCapturado,
    transcricaoAoVivo,
    erroAudio,
    avisoTranscricao,
    suportaMediaRecorder,
    suportaPausa,
    suportaDitadoNativo,
    reconhecimentoVozNuvemBloqueado,
    diagnosticoPrivacidade,
    iniciarGravacao,
    pausarGravacao,
    retomarGravacao,
    finalizarGravacao,
    cancelarGravacao,
    carregarArquivoAudio,
    transcreverAudioViaBackend,
  };
}
