# Editor de Skins 3D

Editor de skins de Minecraft em 3D, em HTML, CSS e JavaScript puros (sem build).

## Arquivos

```
index.html        estrutura da página
style.css         visual
script.js         comportamento (3D, pintura, skins, galeria)
skin/             PNGs que aparecem na "Galeria do site"
```

Envie todos para a raiz do repositório.

## Recursos

- Pintura 3D e textura 2D (64 × 64) lado a lado, com pincel, borracha, balde, conta-gotas e tamanho do pincel
- Duas camadas no boneco (base e externa), várias skins empilhadas, desfazer e refazer
- Cores recentes e paleta salva (ficam no navegador)
- Poses e animações (andando, correndo, acenando, braços abertos, sentado)
- Salvar imagem do boneco em PNG, com fundo transparente ou escuro
- Busca de skin pelo nick (serviço gratuito MC-Heads; o nick digitado é enviado a mc-heads.net)
- Galeria do site (pasta `skin/`), skins salvas com favoritos e backup em `.json`

## Publicar no GitHub Pages

1. Envie `index.html`, `style.css`, `script.js` e este `README.md` para a raiz do repositório.
2. Vá em **Settings → Pages**, escolha **Deploy from a branch**, branch `main` e pasta `/ (root)`.
3. Em alguns minutos o site fica em `https://SEU-USUARIO.github.io/NOME-DO-REPOSITORIO/`.

## Galeria do site

Qualquer PNG de skin (64×64 ou 64×32) colocado na pasta `skin/` aparece sozinho na galeria.

## Skins salvas

As skins salvas e favoritas ficam no navegador de quem usa o site (localStorage),
não dentro do repositório. Para levar para outro aparelho, use **Exportar backup** e depois
**Importar backup** (ou arraste o arquivo `.json` para a página).
