# Trocas Ultracell — Cloudflare Pages + D1

Esta versão troca o `localStorage` como fonte principal por **Cloudflare Pages Functions + D1**.

## O que muda

- Os dados passam a ser gravados online no D1.
- O navegador ainda guarda um cache local para evitar perda temporária se a conexão cair.
- O banner continua iniciando oculto.
- O fluxo continua em 2 etapas: **adicionar peças → concluir lista → preencher custos → enviar**.
- A senha do ADM e do reset continua `519824` por padrão, mas você pode trocar usando a secret `APP_PASSWORD`.

## Estrutura

- `index.html`, `style.css`, `script.js` → frontend
- `functions/api/state.js` → leitura e gravação do estado online
- `functions/api/auth/verify.js` → validação da senha do ADM
- `functions/api/reset.js` → reset remoto protegido por senha
- `schema.sql` → criação da tabela no D1
- `wrangler.jsonc` → configuração do projeto Pages + D1

## Passo a passo

### 1) Instale as dependências

```bash
npm install
```

### 2) Faça login no Cloudflare

```bash
npx wrangler login
```

### 3) Crie o banco D1

```bash
npx wrangler d1 create trocas-ultracell
```

O comando vai devolver um `database_id`. Copie esse valor e cole em `wrangler.jsonc` no campo:

```json
"database_id": "COLE_AQUI_O_DATABASE_ID"
```

### 4) Crie a tabela no D1

```bash
npx wrangler d1 execute trocas-ultracell --file=./schema.sql --remote
```

### 5) Opcional: trocar a senha padrão

Se quiser alterar a senha `519824` no servidor:

```bash
npx wrangler secret put APP_PASSWORD
```

Digite a nova senha quando o Wrangler pedir.

### 6) Rodar localmente

```bash
npm run dev
```

### 7) Publicar no Cloudflare Pages

```bash
npm run deploy
```

Na primeira publicação, o Wrangler pode pedir o nome do projeto Pages.

## Observações

- O sistema usa **revisão** no estado para reduzir sobrescrita acidental quando dois acessos tentam salvar ao mesmo tempo.
- Se a internet cair, o frontend mantém cache local e tenta sincronizar depois.
- Se a senha do `APP_PASSWORD` não for definida, o backend usa `519824` como fallback.
