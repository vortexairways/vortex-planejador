// Publicação no GitHub num commit só (revisão do Codex, 28/11/2026, item 5). Antes, cada arquivo da sincronização
// (dados.json, reservado.json, vagas.json) era um commit separado: uma falha no meio deixava o site com partes de
// coletas diferentes, e dois autores podiam intercalar arquivos. Agora:
//  - todos os arquivos são montados a partir da MESMA versão do site (o commit da ponta da main);
//  - saem juntos, num commit só, e a main avança SEM forçar;
//  - se outro autor publicou no meio (o Rafael pelo coletor, outro admin, o dono), a montagem é refeita sobre a
//    versão nova, até 3 vezes. Ou entram todos os arquivos, ou nenhum.
// Segunda revisão do Codex (28/11): conflito, erro de acesso e sucesso não se confundem mais.
//  - Depois de uma recusa 409/422, a ponta da main é consultada de novo com espera curta (no máximo 3 vezes) antes de
//    concluir que ninguém publicou: a réplica que responde logo depois pode estar atrasada.
//  - 403/404/429 dizem o motivo: limite de consultas do GitHub, main protegida ou código sem permissão de gravar.
//  - Envio da main sem resposta (rede caiu, erro 5xx): a ponta é conferida antes de qualquer conclusão. Se o commit
//    entrou, é sucesso; se a main não mudou, nada foi publicado; se não deu para conferir, o erro diz que é incerto.
// Usado pela extensão Vortex · Admin (cópia publicacao-github.js gerada pelo montador dela, a partir deste arquivo) e
// pela Vortex · Dono, em aposentadoria (cópia gerada por tools/empacotar-extensao-vagas.ps1). O coletor do Rafael já
// publica num commit só, pelo git.

export class PublishError extends Error {
  constructor(code, status, message) { super(message); this.code = code; this.status = status; }
}

// Hora de captura de cada parte: uma parte publicada por outro autor DEPOIS que esta leitura começou é mais nova e
// não recebe uma leitura mais velha por cima. Uma hora mais de 5 minutos no futuro (relógio errado no computador de
// quem publicou) não trava as sincronizações dos outros.
export function newerThan(published, startedAt, now = Date.now()) {
  const at = Date.parse(published?.capturedAt);
  return Number.isFinite(at) && at > startedAt && at <= now + 5 * 60 * 1000;
}

const fromBase64 = text => new TextDecoder().decode(Uint8Array.from(atob(text.replace(/\s/g, "")), c => c.charCodeAt(0)));
const asText = data => JSON.stringify(data, null, 1) + "\n";

// Motivo de uma recusa do GitHub, pelo código, pelos cabeçalhos de limite e pela mensagem da API.
async function refusal(response) {
  let detail = "";
  try { detail = String((await response.json())?.message ?? "").slice(0, 160); } catch { /* sem corpo */ }
  const header = name => { try { return response.headers?.get?.(name) ?? null; } catch { return null; } };
  const limited = response.status === 429 || (response.status === 403 &&
    (header("retry-after") !== null || header("x-ratelimit-remaining") === "0" || /rate limit/i.test(detail)));
  const kind = limited ? "rate"
    : (response.status === 403 || response.status === 422 || response.status === 409) && /protected branch|rule violation|repository rule/i.test(detail) ? "protected"
      : response.status === 403 || response.status === 404 ? "token" : "github";
  return { kind, detail };
}

// build(read): read(path) lê um arquivo JSON do site NA MESMA VERSÃO (null se ele não existir). build devolve
// { "docs/arquivo.json": conteúdo, ... } e pode lançar um erro para não publicar nada. Devolve
// { files, commit, attempts, late }; commit é null quando nada mudou (nenhum commit vazio é criado); late é true
// quando o envio ficou sem resposta e a conferência da main mostrou que ele entrou.
export async function publishTogether({ repo, token, message, build, branch = "main", fetch: request = globalThis.fetch,
  pause = ms => new Promise(resolve => setTimeout(resolve, ms)),
  refused = "O GitHub recusou o acesso (código vencido ou apagado).",
  readOnly = "O acesso ao GitHub deste código não pode gravar no planejador." }) {
  const api = async (path, options = {}) => {
    const response = await request("https://api.github.com/repos/" + repo + "/" + path, { ...options, cache: "no-store", headers: {
      Accept: "application/vnd.github+json", Authorization: "Bearer " + token, "X-GitHub-Api-Version": "2022-11-28",
      ...(options.body ? { "Content-Type": "application/json" } : {}) } });
    if (response.status === 401) throw new PublishError("token", 401, refused);
    return response;
  };
  const fail = async (response, what) => {
    const { kind, detail } = await refusal(response);
    const why = detail ? " (" + detail + ")" : "";
    if (kind === "rate") {
      throw new PublishError("rate", response.status, "O GitHub limitou as consultas deste código por agora ao " + what +
        ". Nada foi publicado; tente de novo em alguns minutos.");
    }
    if (kind === "protected") throw new PublishError("protected", response.status, "A main do planejador está protegida contra este envio" + why + ". Nada foi publicado.");
    if (kind === "token") throw new PublishError("token", response.status, readOnly + (response.status === 404 ? " (o GitHub não mostrou o planejador para este código)" : ""));
    throw new PublishError("github", response.status, "O GitHub respondeu " + response.status + " ao " + what + why + ". Nada foi publicado.");
  };
  const tipNow = async () => {
    const response = await api("git/ref/heads/" + branch);
    if (!response.ok) await fail(response, "consultar a versão do site");
    return (await response.json()).object.sha;
  };
  // Ponta da main depois de uma recusa ou de um envio sem resposta: consulta até 3 vezes, com espera curta, até vê-la
  // mudar. Devolve a última ponta vista, ou null se nenhuma consulta respondeu.
  const tipAfter = async tip => {
    let seen = null;
    for (let check = 0; check < 3; check++) {
      if (check) await pause(800);
      try { seen = await tipNow(); } catch { /* conta como sem resposta */ }
      if (seen !== null && seen !== tip) return seen;
    }
    return seen;
  };
  const post = async (path, body, what) => {
    const response = await api(path, { method: "POST", body: JSON.stringify(body) });
    if (!response.ok) await fail(response, what);
    return response.json();
  };
  for (let attempt = 1; attempt <= 3; attempt++) {
    const tip = await tipNow();
    const head = await api("git/commits/" + tip);
    if (!head.ok) await fail(head, "consultar a versão do site");
    const baseTree = (await head.json()).tree.sha;
    const read = async path => {
      const response = await api("contents/" + path + "?ref=" + tip);
      if (response.status === 404) return null;
      if (!response.ok) await fail(response, "consultar " + path);
      const body = await response.json();
      let content = body.content;
      // Acima de 1 MB a API de conteúdo não traz o arquivo: lê o blob.
      if (!content && body.sha) {
        const blob = await api("git/blobs/" + body.sha);
        if (!blob.ok) await fail(blob, "consultar " + path);
        content = (await blob.json()).content;
      }
      return JSON.parse(fromBase64(content));
    };
    const files = await build(read);
    const paths = Object.keys(files);
    if (!paths.length) return { files, commit: null, attempts: attempt, late: false };
    const tree = await post("git/trees", { base_tree: baseTree,
      tree: paths.map(path => ({ path, mode: "100644", type: "blob", content: asText(files[path]) })) }, "montar a publicação");
    if (tree.sha === baseTree) return { files, commit: null, attempts: attempt, late: false };
    const commit = await post("git/commits", { message, tree: tree.sha, parents: [tip] }, "criar o commit");
    let moved = null;
    try {
      moved = await api("git/refs/heads/" + branch, { method: "PATCH", body: JSON.stringify({ sha: commit.sha, force: false }) });
    } catch (error) {
      if (error instanceof PublishError) throw error;
    }
    if (moved?.ok) return { files, commit: commit.sha, attempts: attempt, late: false };
    if (!moved || moved.status >= 500) {
      // Sem resposta: o envio pode ter entrado. Só a ponta da main diz.
      const seen = await tipAfter(tip);
      if (seen === commit.sha) return { files, commit: commit.sha, attempts: attempt, late: true };
      if (seen === null) {
        throw new PublishError("uncertain", moved?.status ?? 0, "O GitHub não respondeu ao envio e não deu para conferir se ele entrou. " +
          "Veja se o site mudou nos próximos minutos antes de sincronizar de novo.");
      }
      if (seen === tip) {
        throw new PublishError("github", moved?.status ?? 0, "O GitHub não confirmou o envio" + (moved ? " (" + moved.status + ")" : "") +
          "; conferido na main: nada foi publicado. Tente de novo.");
      }
    } else if (moved.status === 409 || moved.status === 422) {
      // Recusa compatível com outro autor. Main parada depois da espera: é erro de verdade, e repetir não adianta.
      const seen = await tipAfter(tip);
      if (seen === commit.sha) return { files, commit: commit.sha, attempts: attempt, late: true };
      if (seen === null || seen === tip) await fail(moved, "publicar");
    } else {
      await fail(moved, "publicar");
    }
    // Outro autor publicou no meio: remonta sobre a versão nova.
    if (attempt < 3) await pause(1500);
  }
  throw new PublishError("github", 422, "Outra publicação entrou no GitHub durante o envio três vezes seguidas. Nada foi publicado; tente de novo.");
}
