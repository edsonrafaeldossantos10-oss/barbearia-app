# Padrão visual do app da barbearia (v2.9.1)

Seguir este arquivo em toda tela nova, no app (`index.html`) e na página pública (`agendar.html`, copiada em `404.html`).

- **Cores:** fundo `#111111`, painel `#1b1b1b`, controle `#262626`, dourado `#d4ad35`, osso `#f3ecdd`, despesa `#e8604d`, positivo `#46b96b`. Dourado sempre chapado, sem degradê nem brilho.
- **Assinatura:** faixa do poste de barbeiro (osso, vermelho `#c43a2d`, azul `#2c4a86`), só embaixo da foto do topo. Fora dali, só aparece no ícone do app.
- **Ícone:** letra B dourada chapada com a haste em forma de poste de barbeiro, fundo `#111111` (`icons/poste-*.png`). Ao trocar o ícone, usar nome de arquivo novo, para o celular perceber a mudança.
- **Fontes:** Barlow Condensed (títulos, preços, horários e números grandes) e Inter (textos e botões). Hospedadas em `fonts/`.
- **Cantos:** foto pequena 8px, botão e campo 10px, painel 14px.
- **Fotos primeiro:** todo serviço e produto aparece com foto.
- **Textos:** só a primeira letra maiúscula; botão com verbo e objeto ("Registrar atendimento").
- **Toque:** botões com no mínimo 44px de altura.
- **Ao publicar:** mudar `CACHE` em `sw.js` e `versao` em `index.html`; copiar `agendar.html` para `404.html`.
