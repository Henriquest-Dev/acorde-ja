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

## GitHub Pages (agora)
- Endereço: https://henriquest-dev.github.io/acorde-ja/
- Publicado pelo workflow `.github/workflows/pages.yml` em cada push (build: `npm run build:pages`, base `/acorde-ja`).
- Ativar uma vez: Settings → Pages → Source: **GitHub Actions**.
- O GitHub Pages não envia cabeçalhos: o `sw.js` junta COOP/COEP e a primeira visita recarrega uma vez.
- `404.html` = `index.html` (rotas diretas funcionam) e `.nojekyll` (para a pasta `_expo`).
- Supabase: Site URL `https://henriquest-dev.github.io/acorde-ja`, Redirect URL `https://henriquest-dev.github.io/acorde-ja/**`,
  Secret `WEB_APP_URL=https://henriquest-dev.github.io/acorde-ja`.

## Painel de administrador
- Endereço: `<site>/admin/` (ex.: https://henriquest-dev.github.io/acorde-ja/admin/). Ficheiros em `apps/mobile/public/admin/`.
- Login com uma conta offly que esteja em `admin_users` + verificação em 2 passos (TOTP) obrigatória.
- Dar acesso (SQL Editor do Supabase): `select public.admin_grant('email@exemplo.com', 'owner');`
  Papéis: `owner` (pode ressincronizar com o PayPal), `support`, `analyst` (só leitura). Tirar: `select public.admin_revoke('email');`
- Servidor: Edge Function `admin` (JWT ligado) + funções SQL `admin_*` só para service_role
  (migração `20261217000001_admin_dashboard.sql`). CORS só para a origem de `WEB_APP_URL` (+ `ADMIN_ORIGINS`).
- Cada pedido fica em `audit_logs` (secção "Acessos"); limite de 120 pedidos por minuto.
- Sessão só no separador (sessionStorage) e termina após 30 min parado. CSP estrita, sem scripts de terceiros.
- Utilizadores (só `owner`): ver nome/email/plano, bloquear/desbloquear (ban no Supabase Auth) e apagar
  (cancela primeiro no PayPal as assinaturas que ainda cobram). Nunca sobre si próprio nem sobre outro admin;
  bloquear e apagar pedem o email da conta escrito de novo.
