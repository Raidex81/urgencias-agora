# Urgências Agora

As urgências dos hospitais públicos de Portugal, antes de sair de casa. Uma aplicação gratuita para
Windows e Mac.

- **Cada unidade de saúde (ULS)** do SNS com urgência: que urgências tem (geral, pediátrica,
  obstétrica), a região, e quanto é procurada (atendimentos por dia, em média, no último mês publicado).
- **Tempos agora**: abre a página oficial do SNS com os tempos de espera em direto e copia o nome da
  unidade, para colar na pesquisa da página.
- **Favoritos** primeiro, pesquisa, regiões, e ordenar pelas mais ou menos procuradas.
- **Como chegar**, no mapa.
- O **SNS 24 (808 24 24 24)** e o **112** sempre à vista.
- **Atualiza-se sozinha** a partir das versões deste repositório (no Mac, o aviso leva à transferência).

Funciona sem internet com a última cópia dos dados que guardou (e com a que vem com a aplicação).
Não substitui aconselhamento médico.

## De onde vêm os dados

- **Dados abertos do SNS:** o conjunto “Atendimentos por Tipo de Urgência Hospitalar” do
  [Portal da Transparência do SNS](https://transparencia.sns.gov.pt), lido uma vez por dia
  (`lib/data.js`). Dá, por unidade, a região, a localização e os atendimentos de cada urgência por mês.
- **Tempos de espera em direto (próxima versão):** a interface oficial TEMS dos Serviços Partilhados
  do Ministério da Saúde (SPMS, especificação ET-RSE-WebAPI), que precisa de credenciais pedidas à
  SPMS. Dá, por instituição e por cor da triagem de Manchester, o tempo médio de espera e quantas
  pessoas estão à espera. Quando o acesso chegar, os tempos aparecem em cada unidade.

## Download

[Última versão](https://github.com/Raidex81/urgencias-agora/releases/latest): Windows =
`Urgencias-Agora-Setup-x.y.z.exe`; Mac = o `.dmg` (arm64 para chips Apple, x64 para Intel).

## Publicar uma versão

`scripts\3-publish-new-version.cmd`, ou um tag `v1.2.3`. O GitHub (Actions › Release) corre os testes,
abre a aplicação num ecrã virtual para confirmar que mostra as unidades sem erros, faz os dois
instaladores e só depois publica a versão.

## Licença

GPL-3.0-or-later. Os dados são do SNS.
