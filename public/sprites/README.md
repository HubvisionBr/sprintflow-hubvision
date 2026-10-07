# Folha de sprites dos personagens de projeto

Os bonequinhos que ficam em cima dos cartões de projeto podem vir de um arquivo
de imagem. Sem nenhum arquivo aqui, o app usa os personagens embutidos no código.

## Como ativar

1. Coloque a imagem nesta pasta (PNG, GIF ou WebP), com os quadros em grade:
   todos do mesmo tamanho, sem espaço entre eles, de preferência com fundo transparente.
2. Copie `mascots.example.json` para `mascots.json` e ajuste os números.
3. Recarregue a página.

Para voltar aos personagens embutidos, apague ou renomeie `mascots.json`.

## Campos do `mascots.json`

| Campo | O que é |
|---|---|
| `image` | Nome do arquivo de imagem nesta pasta. |
| `frameWidth`, `frameHeight` | Tamanho de um quadro, em pixels da imagem. |
| `columns`, `rows` | Quantos quadros a imagem tem na horizontal e na vertical. |
| `scale` | Quantos px de tela vale cada pixel do sprite. Padrão 2. |
| `characters` | Lista de personagens. Cada projeto recebe sempre o mesmo. |

Em cada personagem:

- `stand`: `[coluna, linha]` do quadro de pé, contando a partir de 0.
- `frames` (opcional): lista de `[coluna, linha]` que se alternam enquanto o
  personagem está de pé, formando um movimento pequeno (ex.: os quadros de andar
  de frente). A velocidade vem de `fps` na raiz do arquivo (padrão 3).
- `jump` (opcional): lista de `[coluna, linha]` com os quadros de comemoração
  (ex.: braços para cima). Aparecem quando o projeto está concluído, junto com o
  pulinho. Sem eles, o boneco pula no quadro parado.
- `sleep` (opcional): `[coluna, linha]` do quadro deitado ou dormindo. Sem ele,
  o app deita o quadro de pé girando 90°.
- `offsetY` (opcional): ajuste fino, em pixels da imagem. Positivo desce o boneco,
  negativo sobe. Use quando o ponto mais baixo do desenho não são os pés.
- `name` (opcional): aparece ao passar o mouse.

O personagem anda no lugar enquanto o projeto tem atividade, deita depois de
2 dias sem ninguém mexer (ou quando o projeto está suspenso) e dá pulinhos
quando o projeto está concluído.

Use apenas imagens que você tem o direito de usar.

O app mede sozinho o espaço vazio embaixo de cada boneco dentro do quadro e o
desce esse tanto, para ele ficar apoiado na borda do cartão em vez de flutuar.

## Várias folhas

Para usar mais de uma imagem, o `mascots.json` pode ter uma lista:

```json
{ "sheets": [ { "image": "a.png", "...": "..." }, { "image": "b.png", "...": "..." } ] }
```

Cada item tem os mesmos campos de uma folha única. Os personagens de todas entram
na mesma lista. Os personagens embutidos do app só aparecem quando não há folha.

## O que a imagem precisa ter

- Fundo transparente (PNG com canal alfa). Imagem com fundo pintado aparece como
  um retângulo em cima do cartão.
- Grade regular: todos os quadros do mesmo tamanho, alinhados, sem margem.
