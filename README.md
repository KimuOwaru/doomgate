# My Lovable Store

Faça um site baseado nesse que eu te mandei que foi gerado por ia te mandarei as mesma intruções e você deve fazer melhor e corrigir os erros
pegue esses prompts melhore eles e junte um só paragrafo sme pontos separados

o adm deve poder trocar a logo do site e o nome, na parte de permições deve ter a opção de permitir criação de produtos dentro de uma categoria especifica, e na parte de produtos deve ser possível dar uma descrição ao produto, ajustar o tamanho da imagem, decidir se que por estoque ou não(se chegar a zero ele não pdoe ser comprado até que algume altere o estoque dele), decidir apagar o item do catalogo, editar o item, e a opção de validade deve ser pra eu escolher em dias, por exmeplo eu coloco ta item trer validade de 30 dias, a partir do momento que o jogador comprar, la no iventario ao lado do item aparece um time correndo em momento real. na parte de comprar deve ser possivel o cliente pdoer escolher a qunatidade que quer comprar de uma vez, lembrando que se ele comprar 5 produtos que possuem validade na mesma hora eles ficma em stack de 5 correndo o memso tmepo mas se for separado fica em stacks separados por tmepos separados, itens sem validade ficam em stack(juntos mostrando a qunatidade na frente) la em iventario o adm deve pdoer gerenciar o iventario dos outros pdoendo adicionar itens que existe(escolhendo a qunatidade que quer adicionar ou remover esoclhendo a quantidade) deve ter uma opção pra procurar pesquisando o nome do usuario pra ele clicar e pdoer gerenciar. em chat deve ter a opção de mandar imagens pelo chat ou criar grupos, deve ter a parte de pedido pois pra adicionar a outra pessoa deve aceitar o pedido, ou se for adicionar ao um grupo a pessoa tem que aceitar o pedido também.

adicione a opção também de decidir se é uma conta corporativa ou uma conta perssoal lá em usuarios, pois se for uma conta de usuario deve ser atrelar o nick da conta do roblox, o nick vai ser usado pra conectar o valor da conta com base nos dados da api

local API_KEY = "sb_publishable_tg4gM737pa-KVlxeK1LXKg_LxpvMQr9"

local API_URL = "https://arwricmiwnrwwoflypml.supabase.co/rest/v1/users"

ou sej ao valor da conta vai ser a que esta la, e caso receba salario, o valor é adicionado la também atravez de uma requisitação de api, la na api database tem duas colunas a de user e de money, deve ter uma nova aba também de transaçõe sonde pode enviar dinheiro pra uma conta, ou itens(se tiver validade vai ser enviado com o tempo restante que tem), ou fazer a solicitação de uma troca, lembrando que na api pra encontrar a conta do usuario deve procurar pelo nick do roblox que vai ser colocado na conta e procurar na api na coluna user o referente.

Deixe por padrão o tema escuro, adicione configurações e la a opção de mudar o tema, nas permissões é pra eu poder esolher se quero dar permissão de administrador pra outras contas(só adm oficial pode dar essa perm), e outro tipo de permissão é a de ver categorias especificas na loja(lembrando que a categoria geral deve ta criada ja inicialmente e permitida pra todos comprar, é pra ter na area de usuarios a parte de criar categorias de usuarios e poder gerenciar permissões que recebem por esta naquela categoria e tbm esta com um problem não esta dando pra comprar o item memso com dinheiro, e a imagem do item tbm não esta aparecendo

crie um site com login e senha . sendo o login do adminitradoir: admin senha: mmttt123, o adiministrador pdoe criar logins e senha e velos ou mudar-los para acesso escolher permissões que essas contas podem ter, paginas que pode acessar seja a de cadastrar produto pra venda(com validade em tempo real caso ativado que tem validade o produto, e imagme tbm), criação de categoria de produtos, visibilidade de certa categoria de produtos, sessão de chat(pode enviar messagem adicionando a pessoa como amigo pelo login e aceitandoo pedido e pode ver a listas de conversas abertas na aba ), sessão de inventario, sessão de gerenciar iventario adicionar ou remover iten sdos outros ou só ver, sessão pra dar diheiro(creditos) ou remover, gerenciar salarios e o periodo do tempo que deve ser recebido seja dias ou semanas etc

la no login deve ter a opção de criar conta tbm mas só pode criar um nome de login que não exista e começa com apenas as permições iniciais de chat e comprar vendo apens a categoria padrão

algumas coisas que eu disse ja foram feitas pra essa ia só que deixe de forma que ela entenda o que tem que ajustasr mesmo se ja tiver adicionado

This project was built with [Lovable](https://lovable.dev).

**Live app**: https://doomgate.lovable.app

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/e0f894bc-2f5a-4603-87db-eb55ccc3e5b7).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
