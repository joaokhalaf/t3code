<p align="center">
  <img src="./assets/jaca/icon.svg" width="88" height="88" alt="Logo do Jaca: um hexágono dividido em facetas" />
</p>

<h1 align="center">Jaca</h1>

<p align="center"><strong>Just Another Code App</strong></p>

<p align="center">O Jaca é o T3 Code com algumas funções novas.</p>

<p align="center">
  An unofficial fork based on the <a href="https://github.com/pingdotgg/t3code">T3 Code</a> source code.<br />
  Not affiliated with, endorsed by, or maintained by T3 Tools, Inc.
</p>

<p align="center">
  <a href="https://github.com/joaokhalaf/t3code/releases/latest"><strong>Baixar para Windows</strong></a> ·
  <a href="#o-que-o-jaca-acrescenta">O que muda</a> ·
  <a href="#rodar-do-código">Rodar do código</a> ·
  <a href="./docs/README.md">Documentação</a>
</p>

![Tela inicial do Jaca com o tema ASCII Asta escuro](./.github/readme/home.webp)

> [!IMPORTANT]
> Quase tudo aqui é trabalho da equipe do [T3 Code](https://github.com/pingdotgg/t3code): os agentes, as conversas, o Git, o terminal, o navegador, os aplicativos e a documentação. Este repositório é um fork pessoal. Ele troca o nome e o ícone, como pede a [política de marca](./TRADEMARK.md) do projeto original, e acrescenta a lista abaixo. Se você não precisa dela, use o [T3 Code oficial](https://t3.codes).

## O que o Jaca acrescenta

- **Quadro.** Cada projeto tem quadros para desenhar e comentar. O agente também desenha neles, lê os seus comentários e monta protótipos em HTML que você testa ali mesmo. [Como usar](./docs/user/whiteboard.md).
- **Chamada de voz.** Um botão ao lado do microfone abre uma conversa falada: você fala, o agente responde em voz alta e volta a ouvir. [Como usar](./docs/user/voice-input.md#voice-call).
- **Plugins do Claude.** Settings → Tools busca, instala, liga e remove plugins do Claude Code. [Como usar](./docs/user/tools.md#claude-plugins).
- **Temas próprios.** São cinco temas ASCII (Crown, Asta, Ribbons, Galaxy e Whiskey) e cinco de pontos (Waves, Aurora, Spiral, Jackfruit e Dog). Ficam em Settings → Appearance, junto dos originais.
- **Título da tela inicial.** Troque a pergunta do início em Settings → Appearance → New thread headline.
- **Verificar alterações.** Um botão no painel de detalhes pede ao agente da conversa que rode os testes e relate o resultado, sem corrigir nada.
- **Precisam de você.** Um ícone no rodapé da lateral conta as conversas à espera de uma aprovação ou resposta.
- **Player de música.** O painel de detalhes mostra e controla o que está tocando no Windows.
- **Limites de uso à vista.** O painel de detalhes já abre com os limites da sua assinatura.
- **Sem telemetria por padrão.** A telemetria e o envio de feedback dos agentes para a T3 Tools começam desligados.

![Quadro aberto ao lado de uma conversa](./.github/readme/whiteboard.webp)

| Ribbons                                                                 | Galaxy                                                                |
| ----------------------------------------------------------------------- | --------------------------------------------------------------------- |
| ![Tela inicial com o tema ASCII Ribbons](./.github/readme/ribbons.webp) | ![Tela inicial com o tema ASCII Galaxy](./.github/readme/galaxy.webp) |
| **Whiskey**                                                             | **Dots Waves**                                                        |
| ![Tela inicial com o tema ASCII Whiskey](./.github/readme/whiskey.webp) | ![Tela inicial com o tema Dots Waves](./.github/readme/waves.webp)    |

## Instalar

Baixe o `.exe` em [Releases](https://github.com/joaokhalaf/t3code/releases/latest). O instalador é para Windows x64 e não tem assinatura digital. Por isso o SmartScreen avisa na primeira vez: clique em **Mais informações** e depois em **Executar assim mesmo**.

O Jaca convive com o T3 Code oficial: identificador, pasta de dados e atalhos são separados. Ele guarda tudo em `~/.kcode` e começa sem histórico. A pasta tem esse nome porque o app já se chamou K Code.

Você precisa de pelo menos um agente instalado e com login feito. [Os passos de cada um](./docs/user/install.md#providers) estão na documentação, que é a do T3 Code e por isso usa o nome dele.

### O que não está incluído

- O T3 Connect, que é um serviço da T3 Tools. O acesso pela rede local e pelo Tailscale continua.
- Instaladores para macOS e Linux. Nesses sistemas, rode do código. O player de música só existe no Windows.
- As funções novas nos aplicativos de celular. Elas existem na web e no desktop.

## Rodar do código

Instale o [Vite+](https://viteplus.dev/guide/), que já traz a versão certa do Node.

```bash
git clone --filter=blob:none https://github.com/joaokhalaf/t3code.git jaca
cd jaca
vp install
vp run dev
```

Abra o endereço de pareamento que aparece no terminal. O [guia de desenvolvimento](./docs/operations/00_development.md) tem os detalhes.

## Atualização automática

O Jaca acompanha o T3 Code. Uma vez por dia, o workflow [`sync.yml`](./.github/workflows/sync.yml) traz os commits novos, troca o nome e roda todas as checagens. A `main` só muda se tudo passar. Se houver conflito, ele abre um PR em rascunho com os trechos marcados. Se houver erro, abre uma issue. Toda mudança do app que chega à `main`, pela rotina ou por um PR juntado à mão, gera um instalador novo depois que as checagens passam, e o app se atualiza por ele.

Para atualizar à mão:

```bash
node scripts/sync-upstream.ts
```

Com `--keep-conflicts`, os conflitos entram no commit, marcados para você resolver. Junte o PR do sync sempre com **Create a merge commit**, porque squash ou rebase faz os conflitos voltarem.

Se o projeto original mudar os ícones, rode também `node apps/web/scripts/render-icons.ts`.

Os workflows originais ficam em `.github/upstream-workflows`, que o GitHub ignora.

A versão anterior deste fork, chamada Parade, está na branch [`parade`](https://github.com/joaokhalaf/t3code/tree/parade). A `main` antiga ficou em [`parade-legacy`](https://github.com/joaokhalaf/t3code/tree/parade-legacy).

## Licença e créditos

O código está sob a [licença MIT](./LICENSE), com copyright da T3 Tools Inc. A licença não cobre a marca T3 Code, como explica o [TRADEMARK.md](./TRADEMARK.md).

As imagens de fundo são versões em ASCII de arte de terceiros. Os personagens pertencem aos seus autores, e a licença MIT não vale para essas imagens. Asta é personagem de Black Clover, de Yūki Tabata.
