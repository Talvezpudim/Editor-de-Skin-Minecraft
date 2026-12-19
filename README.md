# Editor de Skins 3D

Editor de skins de Minecraft em 3D, em HTML, CSS e JavaScript puros (sem build).

## Arquivos

```
index.html        estrutura da página
css/style.css     visual
js/script.js      comportamento (3D, pintura, skins, galeria)
skin/             PNGs que aparecem na "Galeria do site"
```

Envie todos para o repositório, mantendo as pastas.

## Publicar no GitHub Pages

1. Envie `index.html`, a pasta `css`, a pasta `js` e este `README.md` para a raiz do repositório.
2. Vá em **Settings → Pages**, escolha **Deploy from a branch**, branch `main` e pasta `/ (root)`.
3. Em alguns minutos o site fica em `https://SEU-USUARIO.github.io/NOME-DO-REPOSITORIO/`.

## Galeria do site

Qualquer PNG de skin (64×64 ou 64×32) colocado na pasta `skin/` aparece sozinho na galeria.

## Skins salvas

As skins salvas e favoritas ficam no navegador de quem usa o site (localStorage),
não dentro do repositório. Para levar para outro aparelho, use **Exportar backup** e depois
**Importar backup** (ou arraste o arquivo `.json` para a página).
