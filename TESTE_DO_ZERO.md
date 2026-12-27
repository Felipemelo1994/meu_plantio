# Roteiro de teste: começar do zero

Este roteiro serve para subir o Meu Plantio com o banco vazio, criar um usuário com acesso a tudo (o **Coordenador Geral**) e testar o sistema no celular e no site, incluindo o uso sem internet.

Os comandos foram feitos para Windows. Quando um comando usa variáveis de ambiente, há uma versão para o **Git Bash** e outra para o **PowerShell**. Os demais funcionam nos dois.

---

## 0. Antes de começar

- **Programas no computador**: Docker Desktop aberto e Node 22.
- **No celular**: o app **Meu Plantio (dev)** instalado. É o *development build*: o app não roda no Expo Go.
- **Rede**: o celular e o computador na **mesma rede Wi-Fi**.
- **IP do computador**: rode `ipconfig` e procure "Endereço IPv4" do adaptador Wi-Fi, algo como `192.168.1.15`. Neste roteiro ele aparece como `<IP>`.
- **Dependências**: `npm install` em `backend/`, `mobile/` e `web/`, se ainda não tiver rodado.

---

## 1. Iniciar a aplicação do zero

Há dois jeitos. Escolha um.

| | Opção A: zerar o Docker | Opção B: banco de teste separado |
|---|---|---|
| O que acontece | Apaga o banco de desenvolvimento e as fotos, e recria tudo | Cria outro banco ao lado; os dados de desenvolvimento ficam intactos |
| Onde a API roda | No container, porta **3333** | No computador, porta **3334** |
| Quando usar | Quer começar de verdade do zero | Quer testar sem perder nada |

### Opção A: zerar o ambiente Docker

> ⚠️ **`docker compose down -v` apaga o banco de desenvolvimento e as fotos enviadas** (volumes `db-data` e `uploads`). Não tem volta.

1. Crie o `.env` na raiz do projeto, se ainda não existir:

   ```bash
   cp .env.example .env          # PowerShell: Copy-Item .env.example .env
   ```

2. Ajuste estes valores no `.env`:
   - `HOST_IP`: o `<IP>` do computador;
   - `ADMIN_NAME`, `ADMIN_EMAIL` e `ADMIN_PASSWORD` (6 caracteres ou mais): o Coordenador Geral que será criado;
   - `JWT_SECRET`: qualquer texto longo.

3. Apague tudo e suba o banco e a API:

   ```bash
   docker compose down -v
   docker compose up -d --build db api
   docker compose logs api
   ```

**Resultado esperado no log**

```
✅ Migrações aplicadas
🌱 Coordenador Geral criado: <ADMIN_EMAIL>
```

**Teste**: `curl http://localhost:3333/health` responde `{"status":"ok"}`.

A API fica em `http://<IP>:3333`.

### Opção B: banco de teste separado

1. Suba só o banco e crie o banco de teste `meuplantio_zero`:

   ```bash
   docker compose up -d db
   docker compose exec db psql -U meuplantio -d postgres -c "CREATE DATABASE meuplantio_zero"
   ```

2. Na pasta `backend/`, crie as tabelas e o Coordenador Geral, e suba a API na porta 3334.

   **Git Bash**

   ```bash
   cd backend
   export DATABASE_URL=postgres://meuplantio:meuplantio@localhost:5432/meuplantio_zero
   npm run db:migrate
   ADMIN_EMAIL=admin@teste.local ADMIN_PASSWORD=teste123 npm run seed
   PORT=3334 PUBLIC_URL=http://<IP>:3334 UPLOAD_DIR=uploads/zero npm run dev
   ```

   **PowerShell**

   ```powershell
   cd backend
   $env:DATABASE_URL = "postgres://meuplantio:meuplantio@localhost:5432/meuplantio_zero"
   npm run db:migrate
   $env:ADMIN_EMAIL = "admin@teste.local"; $env:ADMIN_PASSWORD = "teste123"; npm run seed
   $env:PORT = "3334"; $env:PUBLIC_URL = "http://<IP>:3334"; $env:UPLOAD_DIR = "uploads/zero"; npm run dev
   ```

**Resultado esperado**

- O seed mostra `🌱 Coordenador Geral criado: admin@teste.local`.
- `curl http://localhost:3334/health` responde `{"status":"ok"}`.

**Observações**

- Se no `.env` você trocou `POSTGRES_USER` ou `POSTGRES_PASSWORD`, use os mesmos valores no `psql -U` e na `DATABASE_URL`.
- As variáveis valem só para aquela janela do terminal. **Feche-a ao terminar**, para não rodar outra coisa no banco de teste sem querer.
- Para começar com **dados de exemplo** em vez do banco vazio, troque `npm run seed` por `npm run seed:demo`. Ele cria duas regiões, quatro núcleos, plantas e estes usuários, todos com a senha `123456`:
  - `felipe@meuplantio.app`, Coordenador Geral;
  - `andre@`, `lucas@`, `julio@` e `julia@meuplantio.app`, monitores.

  Os dois seeds só rodam com o banco sem nenhum usuário.

---

## 2. Criar um usuário com acesso a tudo (Coordenador Geral)

O Coordenador Geral vê e altera todas as regiões, núcleos, plantios, plantas e usuários.

### 2.1 Banco vazio: o primeiro é criado sozinho

O seed cria o Coordenador Geral com `ADMIN_EMAIL` e `ADMIN_PASSWORD`, **sem núcleo**. Ele só faz isso quando o banco não tem nenhum usuário; depois disso, mostra `ℹ️ Banco já possui usuários, seed ignorado`.

Se o log mostrar `⚠️ Banco vazio: defina ADMIN_EMAIL e ADMIN_PASSWORD`:

- **Opção A**: preencha os valores no `.env` e rode `docker compose up -d api`. Um `restart` não lê o `.env` de novo.
- **Opção B**: rode `npm run seed` de novo, com as variáveis.

### 2.2 Já existe um Coordenador Geral: pelo app

Gerenciar usuários precisa de internet.

**Criar uma pessoa**

1. Entre no app como Coordenador Geral.
2. Em **Início**, toque em **Novo usuário**. Também dá para usar a aba **Gerenciar Usuários**.
3. Preencha nome, e-mail e senha.
4. Em **Cargo**, escolha **Coordenador Geral**.
5. Em **Núcleo**, escolha **Sem núcleo** (coordenação geral) ou um núcleo.
6. Salve.

**Promover alguém que já existe**: **Gerenciar Usuários** → toque na pessoa → lápis (**Editar**) → **Cargo**.

O site não cadastra usuários; ele só gerencia regiões e núcleos.

> **Coordenador Geral sem núcleo**: vê tudo, mas para cadastrar plantas ou definir o período de adubamento precisa ter um núcleo. Sem núcleo, o app avisa "Escolha o seu núcleo no perfil para fazer isso".
>
> Para escolher: **Preferências** → **Ver perfil** → lápis → **Núcleo**.

### 2.3 Emergência: ninguém consegue entrar

Use quando não há como entrar com nenhum Coordenador Geral, por exemplo depois de esquecer a senha. O comando abaixo roda dentro do container da API (a Opção A precisa estar no ar):

- se o e-mail **já existe**, a pessoa vira Coordenador Geral e recebe a senha nova, mantendo o núcleo que tinha;
- se **não existe**, é criada como Coordenador Geral sem núcleo.

Troque o e-mail e a senha. O `NOME` só é usado se a pessoa for criada. Copie o comando inteiro, com as aspas simples; ele funciona no Git Bash e no PowerShell.

```bash
docker compose exec -T -e EMAIL=admin@teste.local -e SENHA=nova-senha -e NOME="Coordenador Geral" api node -e '
const { Pool } = require(`pg`);
const bcrypt = require(`bcryptjs`);
const { EMAIL = ``, SENHA = ``, NOME = `Coordenador Geral`, DATABASE_URL } = process.env;
(async () => {
  if (!EMAIL.includes(`@`) || SENHA.length < 6) throw new Error(`Defina EMAIL e SENHA (6+ caracteres)`);
  const pool = new Pool({ connectionString: DATABASE_URL });
  const { rows } = await pool.query(
    `INSERT INTO users (name, email, password_hash, role) VALUES ($1, lower($2), $3, $4)
     ON CONFLICT (email) DO UPDATE SET role = EXCLUDED.role, password_hash = EXCLUDED.password_hash
     RETURNING email`,
    [NOME, EMAIL.trim(), await bcrypt.hash(SENHA, 10), `COORDENADOR_GERAL`]);
  console.log(`Coordenador Geral pronto: ${rows[0].email}`);
  await pool.end();
})().catch((e) => { console.error(e.message); process.exit(1); });
'
```

**Resultado esperado**: `Coordenador Geral pronto: admin@teste.local`.

**Na Opção B**, aponte o comando para o banco de teste: acrescente `-e DATABASE_URL=postgres://meuplantio:meuplantio@db:5432/meuplantio_zero` logo depois de `-T`.

O cargo muda na hora, sem precisar entrar de novo: a API confere o cargo no banco a cada pedido.

---

## 3. Ligar o app no celular

1. Aponte o app para a API no arquivo `mobile/.env.local`. Crie o arquivo se não existir; ele não vai para o git.

   ```
   EXPO_PUBLIC_API_URL=http://<IP>:3334
   ```

   Use a porta `3333` na Opção A e `3334` na Opção B.

2. Suba o Metro. O `--clear` é obrigatório depois de mudar o `.env.local`, porque o endereço entra no código na hora de montar o app.

   ```bash
   cd mobile
   npx expo start --dev-client --lan --clear
   ```

3. No celular, abra **Meu Plantio (dev)** e escolha o servidor que aparece (o `<IP>`, porta 8081).

**Para o celular começar limpo**, use um destes caminhos:

- Android → **Configurações** → **Apps** → **Meu Plantio (dev)** → **Armazenamento** → **Limpar dados**;
- com o celular no `adb`: `adb shell pm clear app.meuplantio.dev`;
- entrar com outra conta: o app apaga a cópia local da conta anterior.

**Se o banco do servidor foi recriado** com o app ainda logado, o app avisa "Sua sessão no servidor venceu". Vá em **Preferências** → **Sair** e entre de novo; o app baixa tudo do zero. As alterações que estavam aguardando envio eram do banco antigo e se perdem.

---

## 4. Ligar o site (opcional)

Na Opção B, aponte o site para a porta 3334.

**Git Bash**

```bash
cd web
API_PROXY_TARGET=http://localhost:3334 npm run dev
```

**PowerShell**

```powershell
cd web
$env:API_PROXY_TARGET = "http://localhost:3334"; npm run dev
```

Na Opção A, basta `npm run dev`: o padrão já é a porta 3333.

Abra `http://localhost:5173` e entre com o Coordenador Geral.

---

## 5. Roteiro de teste

Faça na ordem. Cada passo depende dos anteriores.

| # | O que fazer | Resultado esperado |
|---|---|---|
| 1 | Com internet, entre no app com o Coordenador Geral | Entra. O Início mostra "Coordenação geral". Em **Preferências** → **Sincronização**: "Tudo enviado". |
| 2 | **Início** → **Regiões** → **Nova região** (número, nome, estados) | A região aparece na lista e, em segundos, no site (recarregue a página). |
| 3 | Na região, **Novo núcleo na …**; se quiser, **Desenhar no mapa** | O núcleo aparece no app e no site. |
| 4 | No núcleo, **Novo plantio** e desenhe a área | O plantio aparece no mapa do núcleo. |
| 5 | **Preferências** → **Ver perfil** → lápis → **Núcleo** → Salvar | O Início passa a mostrar o núcleo escolhido. |
| 6 | **Novo usuário**: cargo **Monitor**, no núcleo criado | O monitor aparece em **Gerenciar Usuários**. |
| 7 | Aba **Adicionar planta**: foto, espécie e o resto → Salvar | A planta aparece na lista. Se o GPS estiver dentro da área do plantio, ela fica nele. |
| 8 | Na planta, registre um adubamento | O adubamento aparece no histórico. |
| 9 | **Sem internet**: modo avião, ou pare a API com `Ctrl+C`. Cadastre outra planta com foto e um adubamento | Tudo funciona. O ícone de nuvem no Início mostra "2 alterações aguardando envio". |
| 10 | Volte a internet, ou suba a API de novo | Em poucos segundos o app envia sozinho e mostra "Tudo enviado"; também dá para tocar em **Sincronizar agora**. A planta e a foto aparecem no site (recarregue a página). |
| 11 | No site, mude o nome do núcleo | O app mostra o nome novo ao voltar para a tela ou ao puxar a lista para baixo. |
| 12 | Sem internet, tente criar um usuário | Aviso: "Sem conexão com o servidor: conecte-se à internet para …". |
| 13 | Conflito: com o celular sem internet, crie no app uma região com um número novo (por exemplo, 9). Ao mesmo tempo, crie no site outra região com o **mesmo número**. Depois volte a internet | Em **Preferências** → **Sincronização** aparece "1 alteração não aceita", com o motivo. A região do celular some e fica a do site. (Um número que o celular já conhece é recusado na hora: "Já existe a …".) |
| 14 | Com tudo enviado: **Sair**, modo avião, entre de novo com a mesma conta | Com a senha certa, entra sem internet; com a senha errada, é recusado. Só funciona para a última pessoa que entrou no celular. |
| 15 | Com internet: **Sair** e entre com o Monitor | O app apaga a cópia anterior e baixa só o que é do núcleo do monitor. |

Antes de **Sair**, confira se está "Tudo enviado": o app avisa se ainda há alterações aguardando envio.

---

## 6. Problemas comuns

| Sintoma | O que fazer |
|---|---|
| O celular não abre o app pelo Metro | Confira o Wi-Fi. Suba o Metro com o IP fixo: `REACT_NATIVE_PACKAGER_HOSTNAME=<IP> npx expo start --dev-client --lan --clear` (PowerShell: `$env:REACT_NATIVE_PACKAGER_HOSTNAME = "<IP>"` antes). |
| O app não alcança a API ("Sem conexão com o servidor") | Abra `http://<IP>:3334/health` (ou `:3333`) no navegador do celular. Se não abrir, libere o Node.js no Firewall do Windows para redes privadas. |
| O app continua usando o endereço antigo da API | Reinicie o Metro com `--clear`. |
| "Escolha o seu núcleo no perfil para fazer isso" | O Coordenador Geral está sem núcleo: veja a seção 2.2. |
| As fotos não aparecem no site ou no app | O `PUBLIC_URL` da API precisa usar o `<IP>`, não `localhost`. |
| Na Opção A, o seed não criou ninguém | Faltou `ADMIN_EMAIL` ou `ADMIN_PASSWORD` no `.env`; veja a seção 2.1. |

---

## 7. Limpeza

**Opção B**

1. Pare a API com `Ctrl+C` e feche o terminal.
2. Apague o banco de teste:

   ```bash
   docker compose exec db psql -U meuplantio -d postgres -c "DROP DATABASE meuplantio_zero"
   ```

3. Apague a pasta `backend/uploads/zero`, onde ficaram as fotos do teste.
4. Volte o `mobile/.env.local` para o endereço de sempre e reinicie o Metro com `--clear`.

**Opção A**: `docker compose down` para tudo e mantém os dados. Com `-v`, apaga os dados de novo.
