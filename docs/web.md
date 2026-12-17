# offly na web

O mesmo código do app Expo gera um site (PWA) que funciona em qualquer navegador.

## O que funciona na web
Conta, assistente Offy, foco, respiração, hábitos, desafio, família (painel do responsável),
planos e pagamento PayPal, "Preciso de ajuda agora".

## O que só funciona no Android
Bloqueio de apps e sites, limites de tempo, horários, modo estrito, launcher e medição do
uso de apps. Os navegadores não deixam um site controlar outras apps. Na web essas
opções ficam escondidas e mostram um botão para descarregar o app Android.

## Gerar
    npm ci
    npm run build:web        # saída em apps/mobile/dist

## Publicar (Cloudflare Pages)
- Build command: `npm run build:web`
- Output directory: `apps/mobile/dist`
- Variável `NODE_VERSION=22`
- `apps/mobile/public/_headers` envia COOP/COEP (necessário para a base de dados local do navegador).
- Netlify: `netlify.toml` na raiz já tem tudo.

## Supabase
- Auth → URL Configuration: Site URL = `https://<domínio>`, Redirect URLs inclui `https://<domínio>/**`.
- Edge Functions → Secrets: `WEB_APP_URL=https://<domínio>` (o PayPal devolve o cliente ao site).
