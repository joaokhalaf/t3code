<p align="center">
  <img src="./assets/kcode/icon.svg" width="88" height="88" alt="Ícone do K Code: um K com uma coroa, desenhado em pontos" />
</p>

<h1 align="center">K Code</h1>

<p align="center">Minha versão de um app para trabalhar com agentes de código, com temas ASCII e player de música.</p>

<p align="center">
  <strong>An unofficial fork based on the T3 Code source code.</strong><br />
  Not affiliated with, endorsed by, or maintained by T3 Tools, Inc.
</p>

<p align="center">
  <a href="https://github.com/joaokhalaf/t3code/releases/latest"><strong>Baixar para Windows</strong></a> ·
  <a href="#o-que-muda">O que muda</a> ·
  <a href="#rodar-do-código">Rodar do código</a> ·
  <a href="./docs/README.md">Documentação</a>
</p>

![Tela inicial do K Code com o tema ASCII Asta escuro](./.github/readme/home.webp)

<p align="center"><sub>Tema ASCII Asta. A música no painel é um exemplo.</sub></p>

O K Code roda os agentes que você já usa no computador, como Claude Code, Codex e OpenCode, em uma interface só. Essa base vem do [projeto original](https://github.com/pingdotgg/t3code), da T3 Tools. Este fork muda a aparência, a tela inicial e o painel de detalhes.

## O que muda

- **Temas ASCII.** São cinco: Crown, Asta, Ribbons, Galaxy e Whiskey. Crown é o tema da primeira abertura, e Asta tem também uma versão clara. Todos ficam em Settings → Appearance, junto dos temas originais.
- **Título da tela inicial.** A pergunta do início é sua: troque o texto em Settings → Appearance → New thread headline. O seletor de projeto fica logo abaixo.
- **Verificar alterações.** Um botão no painel de detalhes pede ao agente da conversa que rode os testes e relate o resultado, sem corrigir nada. Um comando só aparece como aprovado quando termina com código de saída zero.
- **Precisam de você.** Um ícone no rodapé da lateral conta as conversas paradas à espera de uma aprovação ou resposta. O clique abre a lista.
- **Player de música.** O painel de detalhes mostra o que está tocando no Windows, com capa, tempo, voltar, pausar e avançar. Ele lê a sessão de mídia do sistema, então funciona com qualquer player que apareça nos controles de mídia do Windows.
- **Limites de uso à vista.** O painel de detalhes já abre com os limites da sua assinatura.
- **Sem telemetria por padrão.** A telemetria e o envio de feedback dos agentes para a T3 Tools começam desligados.

| Ribbons                                                                 | Galaxy                                                                |
| ----------------------------------------------------------------------- | --------------------------------------------------------------------- |
| ![Tela inicial com o tema ASCII Ribbons](./.github/readme/ribbons.webp) | ![Tela inicial com o tema ASCII Galaxy](./.github/readme/galaxy.webp) |
| **Whiskey**                                                             | **Crown**                                                             |
| ![Tela inicial com o tema ASCII Whiskey](./.github/readme/whiskey.webp) | ![Tela inicial com o tema ASCII Crown](./.github/readme/crown.webp)   |

![Tela inicial com o tema ASCII Asta claro](./.github/readme/asta-light.webp)

![Ajustes de aparência com os cinco temas ASCII](./.github/readme/settings.webp)

## Instalar

Baixe o `.exe` em [Releases](https://github.com/joaokhalaf/t3code/releases/latest). O instalador é para Windows x64 e não tem assinatura digital. Por isso o SmartScreen avisa na primeira vez: clique em **Mais informações** e depois em **Executar assim mesmo**.

O K Code convive com o T3 Code oficial. Os dois têm identificador, pasta de dados e atalhos separados. O K Code guarda tudo em `~/.kcode` e começa sem histórico.

Você precisa de pelo menos um agente instalado e com login feito. [Os passos de cada um](./docs/user/install.md#providers) estão na documentação.

### O que não está incluído

- O T3 Connect, que é um serviço da T3 Tools. O acesso pela rede local e pelo Tailscale continua.
- Instaladores para macOS e Linux. Nesses sistemas, rode do código. O player de música só existe no Windows.

## Rodar do código

Instale o [Vite+](https://viteplus.dev/guide/), que já traz a versão certa do Node.

```bash
git clone --filter=blob:none https://github.com/joaokhalaf/t3code.git k-code
cd k-code
vp install
vp run dev
```

Abra o endereço de pareamento que aparece no terminal. O [guia de desenvolvimento](./docs/operations/00_development.md) tem os detalhes.

## Atualização automática

O K Code acompanha o projeto original sozinho. A cada 3 horas, o workflow [`sync.yml`](./.github/workflows/sync.yml) traz os commits novos, troca o nome e roda todas as checagens. A `main` só muda se tudo passar. Se houver conflito ou erro, ele abre uma issue neste repositório.

Depois da primeira versão publicada, a rotina também gera um instalador novo, no máximo um por dia, e o app se atualiza por ele.

Para atualizar à mão:

```bash
node scripts/sync-upstream.ts
```

Se o projeto original mudar os ícones, rode também `node apps/web/scripts/render-icons.ts`.

Os workflows originais ficam em `.github/upstream-workflows`, que o GitHub ignora.

A versão anterior deste fork, chamada Parade, está na branch [`parade`](https://github.com/joaokhalaf/t3code/tree/parade). A `main` antiga ficou em [`parade-legacy`](https://github.com/joaokhalaf/t3code/tree/parade-legacy).

## Licença e créditos

O código está sob a [licença MIT](./LICENSE), com copyright da T3 Tools Inc. A licença não cobre a marca T3 Code, como explica o [TRADEMARK.md](./TRADEMARK.md).

As imagens de fundo são versões em ASCII de arte de terceiros. Os personagens pertencem aos seus autores, e a licença MIT não vale para essas imagens. Asta é personagem de Black Clover, de Yūki Tabata.
