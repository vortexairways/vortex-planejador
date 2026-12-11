// Tema claro escolhido antes de pintar a página (fora do HTML por causa da CSP, que não aceita script embutido).
try { if (localStorage.getItem("vortex-tema") === "light") document.documentElement.dataset.vortexTheme = "light"; } catch {}
