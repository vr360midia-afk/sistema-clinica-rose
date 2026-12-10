/**
 * Cloudflare Pages Middleware — Open Graph V4.0.2 (Prévia de Compartilhamento WhatsApp)
 *
 * Responsabilidade exclusiva:
 * - Garantir URLs absolutas válidas (https://<host>/og-share-v402.jpg) em og:image,
 *   og:image:secure_url e twitter:image no HTML inicial (exigido pelo crawler do WhatsApp).
 * - Sanitizar og:url para `${origin}/`, garantindo ZERO exposição de tokens, nomes de
 *   pacientes, valores ou procedimentos nos metadados Open Graph (conformidade LGPD).
 * - Em rotas públicas de contratos e orçamentos (atuais e legadas), alinhar também <title>
 *   e <meta name="description"> no HTML inicial ao layout aprovado V4.0.2.
 * - Zero chamadas ao Supabase, zero banco de dados, zero aumento de egress.
 */

const OG_TITLE = "Seu novo sorriso começa aqui! ✨";
const OG_DESCRIPTION =
  "Cada grande transformação começa com uma decisão. Acesse seu documento e dê mais um passo rumo à realização do seu sonho.";
const OG_IMAGE_PATH = "/og-share-v402.jpg";

function isRotaPublicaDocumento(pathname) {
  const p = String(pathname || "").toLowerCase();
  return (
    /(?:^|\/)contrato(?:\/|$|-)/.test(p) ||
    /(?:^|\/)orcamento(?:\/|$|-)/.test(p) ||
    /(?:^|\/)orientacoes(?:\/|$|-)/.test(p) ||
    /(?:^|\/)documento-clinico(?:\/|$|-)/.test(p) ||
    /(?:^|\/)assinar-contrato/.test(p) ||
    /(?:^|\/)assinatura-?do-?contrato/.test(p) ||
    /(?:^|\/)visualizar-orcamento/.test(p)
  );
}

export async function onRequest(context) {
  const { request, next, env } = context;
  const method = request.method.toUpperCase();

  // Apenas GET e HEAD podem retornar HTML para navegadores e crawlers (WhatsApp/Meta/Telegram)
  if (method !== "GET" && method !== "HEAD") {
    return next();
  }

  const url = new URL(request.url);
  // Ignora diretamente arquivos estáticos com extensão conhecida (JS, CSS, imagens, fontes, etc.)
  if (/\.(?:js|mjs|css|map|png|jpe?g|gif|svg|webp|ico|woff2?|ttf|eot|pdf|json|webmanifest|txt|xml)$/i.test(url.pathname)) {
    return next();
  }

  let response = await next();

  // Em Cloudflare Pages, quando public/404.html existe, rotas SPA profundas (ex.: /:slug/contrato/:id)
  // retornam 404 no next() antes de _redirects. Buscamos /index.html via ASSETS para responder HTTP 200
  // imediatamente com o HTML completo + Open Graph (essencial para o crawler do WhatsApp).
  if (response.status === 404 && env && env.ASSETS) {
    const indexReq = new Request(new URL("/index.html", url.origin).toString(), {
      method: "GET",
      headers: request.headers,
    });
    const indexResp = await env.ASSETS.fetch(indexReq);
    if (indexResp && indexResp.status === 200) {
      response = new Response(indexResp.body, {
        status: 200,
        statusText: "OK",
        headers: indexResp.headers,
      });
    }
  }

  const contentType = response.headers.get("content-type") || "";
  if (!contentType.toLowerCase().includes("text/html")) {
    return response;
  }

  const origin = url.origin;
  const absoluteOgImage = `${origin}${OG_IMAGE_PATH}`;
  const sanitizedOgUrl = `${origin}/`;
  const isDocPublico = isRotaPublicaDocumento(url.pathname);

  const pathLower = String(url.pathname || "").toLowerCase();
  const isOrientacaoPublica =
    /(?:^|\/)orientacoes(?:\/|$|-)/.test(pathLower) ||
    /(?:^|\/)documento-clinico(?:\/|$|-)/.test(pathLower);
  const ogTitleDoc = /(?:^|\/)documento-clinico(?:\/|$|-)/.test(pathLower)
    ? "Documento Clínico | Dra. Rosângela"
    : isOrientacaoPublica
    ? "Orientações Pós-Procedimento | Dra. Rosângela"
    : OG_TITLE;
  const ogDescDoc = /(?:^|\/)documento-clinico(?:\/|$|-)/.test(pathLower)
    ? "Acesse com segurança seu documento clínico preparado pela equipe da Dra. Rosângela."
    : isOrientacaoPublica
    ? "Acesse suas orientações de cuidados e recuperação preparadas pela equipe da Dra. Rosângela."
    : OG_DESCRIPTION;

  let rewriter = new HTMLRewriter()
    .on('meta[property="og:url"]', {
      element(el) {
        el.setAttribute("content", sanitizedOgUrl);
      },
    })
    .on('meta[property="og:title"]', {
      element(el) {
        el.setAttribute("content", ogTitleDoc);
      },
    })
    .on('meta[property="og:description"]', {
      element(el) {
        el.setAttribute("content", ogDescDoc);
      },
    })
    .on('meta[property="og:image"]', {
      element(el) {
        el.setAttribute("content", absoluteOgImage);
      },
    })
    .on('meta[property="og:image:secure_url"]', {
      element(el) {
        el.setAttribute("content", absoluteOgImage);
      },
    })
    .on('meta[name="twitter:title"]', {
      element(el) {
        el.setAttribute("content", ogTitleDoc);
      },
    })
    .on('meta[name="twitter:description"]', {
      element(el) {
        el.setAttribute("content", ogDescDoc);
      },
    })
    .on('meta[name="twitter:image"]', {
      element(el) {
        el.setAttribute("content", absoluteOgImage);
      },
    });

  if (isDocPublico) {
    rewriter = rewriter
      .on("title", {
        element(el) {
          el.setInnerContent(ogTitleDoc);
        },
      })
      .on('meta[name="description"]', {
        element(el) {
          el.setAttribute("content", ogDescDoc);
        },
      });
  }

  if (isOrientacaoPublica) {
    rewriter = rewriter.on("head", {
      element(el) {
        el.append('<meta name="robots" content="noindex, nofollow, noarchive">', { html: true });
      },
    });
  }

  const rewritten = rewriter.transform(response);
  // Preserva headers e evita exposição de querystring com token em headers de referência
  const newHeaders = new Headers(rewritten.headers);
  newHeaders.set("Referrer-Policy", "no-referrer");
  if (isOrientacaoPublica) {
    newHeaders.set("X-Robots-Tag", "noindex, nofollow, noarchive");
  }
  return new Response(rewritten.body, {
    status: rewritten.status,
    statusText: rewritten.statusText,
    headers: newHeaders,
  });
}
