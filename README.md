# Urgências Agora

As urgências dos hospitais públicos de Portugal, antes de sair de casa. Uma aplicação gratuita para
o telemóvel (no browser) e para Windows e Mac.

**👉 Página da aplicação: [raidex81.github.io/urgencias-agora](https://raidex81.github.io/urgencias-agora/)**

![Urgências Agora: o SNS 24 e o 112 sempre à vista, e cada unidade de saúde com as urgências que tem](screenshots/inicio.jpg)

- **Abertas, fechadas ou referenciadas, agora:** segundo as Escalas de Urgências do SNS, cada urgência
  de cada hospital está aberta, aberta com contacto prévio com o SNS 24, só para doentes enviados pelo
  INEM, ou fechada — com o horário e o que muda ao longo do dia e nos próximos 6 dias.
- **Cada unidade de saúde (ULS)** do SNS com urgência: que urgências tem (geral, pediátrica,
  obstétrica), a região, e quanto é procurada (atendimentos por dia, em média, no último mês publicado).
- **Tempos de espera em direto** (quando a SPMS der o acesso): em cada unidade, os seus hospitais, com a
  espera média e as pessoas à espera por cor da triagem.
- **Tempos de espera**: abre a página oficial do SNS com os tempos de espera em direto e copia o nome da
  unidade, para colar na pesquisa da página.
- **Favoritos** primeiro, pesquisa, regiões, e ordenar pelas mais ou menos procuradas.
- **Como chegar**, no mapa.
- O **SNS 24 (808 24 24 24)** e o **112** sempre à vista.
- **Atualiza-se sozinha** a partir das versões deste repositório (no Mac, o aviso leva à transferência).

Funciona sem internet com a última cópia dos dados que guardou (e com a que vem com a aplicação).
Não substitui aconselhamento médico.

![As unidades da região de Lisboa e Vale do Tejo, com os atendimentos por dia](screenshots/lisboa.jpg)

## No telemóvel

Abra **[raidex81.github.io/urgencias-agora/app](https://raidex81.github.io/urgencias-agora/app/)** e, no
menu do browser, escolha **Adicionar ao ecrã principal**. É a mesma aplicação (os mesmos ficheiros
`src/` e `lib/`), montada em `docs/app` por `node scripts/build-web.js`.

## Download

| Computador | Ficheiro |
|---|---|
| Windows 10/11 | `Urgencias-Agora-Setup-x.y.z.exe` |
| Mac com chip Apple (M1 ou mais recente) | o `.dmg` com `arm64` no nome |
| Mac com chip Intel | o `.dmg` com `x64` no nome |

**👉 [Transferir a última versão](https://github.com/Raidex81/urgencias-agora/releases/latest)** (em
**Assets**, escolha o ficheiro do seu computador).

- **Windows, na primeira instalação:** o Windows pode mostrar "O Windows protegeu o seu PC", porque a
  aplicação ainda não é assinada digitalmente. Clique em **Mais informações › Executar mesmo assim**.
  Só acontece uma vez.
- **Mac, na primeira instalação:** abra o `.dmg` e arraste a aplicação para Aplicações. Se o Mac disser
  que não a consegue abrir, vá a **Definições do Sistema › Privacidade e segurança › Abrir mesmo assim**.
  Só acontece uma vez.
- **Atualizações:** no Windows, cada versão nova é transferida em segundo plano e instalada quando
  fecha a aplicação, sem ter de fazer nada (ou logo, com **Atualizar** no aviso). No Mac, um aviso leva à transferência da versão nova.

## Como se usa

1. **Antes de ir, ligue para o SNS 24 (808 24 24 24).** Diz-lhe se precisa mesmo de ir e para onde.
   Numa emergência, ligue **112**.
2. Escolha a região (Norte, Centro, Lisboa e Vale do Tejo, Alentejo, Algarve) ou procure pela unidade
   ou pela cidade. Marque as suas com a estrela e use **Só favoritos**.
3. Cada cartão diz que urgências a unidade tem (**geral, pediátrica, obstétrica**; as que não tem
   aparecem riscadas) e quanto é procurada: os atendimentos por dia, em média, no último mês
   publicado, de **Menos procurada** a **Muito procurada**. **Por nome** muda a ordem.
4. **Tempos de espera** abre a página oficial do SNS com os tempos de espera em direto (e copia o nome da
   unidade, para colar na pesquisa dessa página). **Como chegar** abre o mapa.

## Privacidade

A aplicação não pede conta e não guarda nem envia nada sobre si: só lê os dados abertos do SNS e os tempos de espera (e procura versões novas no GitHub)
e guarda no computador os seus favoritos e a última cópia dos dados.

## De onde vêm os dados

- **Dados abertos do SNS:** o conjunto “Atendimentos por Tipo de Urgência Hospitalar” do
  [Portal da Transparência do SNS](https://transparencia.sns.gov.pt), lido uma vez por dia
  (`lib/data.js`). Dá, por unidade, a região, a localização e os atendimentos de cada urgência por mês.
- **Tempos de espera em direto:** a interface oficial TEMS dos Serviços Partilhados do Ministério da
  Saúde (SPMS, especificação ET-RSE-WebAPI). Dá, por hospital e por cor da triagem de Manchester, o
  tempo médio de espera e quantas pessoas estão à espera. As credenciais da SPMS não podem ir dentro de
  uma aplicação pública, por isso ficam num pequeno intermediário (`supabase/functions/urgencias-tems`)
  que as guarda e partilha a mesma resposta com todos durante 5 minutos (`lib/tems.js` liga cada hospital
  à sua unidade). Enquanto a SPMS não der o acesso, o intermediário responde que ainda não está ligado e
  a aplicação continua como antes: **Tempos de espera** abre a página oficial.

- **Urgências abertas, fechadas ou referenciadas:** as Escalas de Urgências do SNS, que a SPMS publica
  em [sns.gov.pt/servicos-de-urgencia-sns](https://www.sns.gov.pt/servicos-de-urgencia-sns/) a partir do
  que as unidades de saúde registam. Não há um conjunto de dados aberto com elas, por isso um
  intermediário (`supabase/functions/urgencias-escalas`) lê os dados públicos dessa página no máximo a
  cada 10 minutos e todas as cópias da aplicação partilham essa leitura (`lib/escalas.js` liga cada
  hospital à sua unidade e calcula o estado à hora de Portugal).

## Publicar uma versão

`scripts\3-publish-new-version.cmd`, ou um tag `v1.2.3`. O GitHub (Actions › Release) corre os testes,
abre a aplicação num ecrã virtual para confirmar que mostra as unidades sem erros, faz os dois
instaladores e só depois publica a versão.

## Licença

GPL-3.0-or-later. Os dados são do SNS.
