# Como o Meu Plantio funciona

Este documento explica o projeto **por dentro**: como as peças se conectam, onde fica cada regra de negócio e o caminho que uma ação percorre do toque na tela até o banco. Funcionalidades, instalação e a lista de rotas estão no [README.md](README.md).

---

## 1. Visão geral

```mermaid
flowchart LR
  subgraph Celular
    APP[App Expo<br/>Expo Go / dev build]
  end
  subgraph Docker["docker compose"]
    METRO[mobile<br/>Metro bundler :8081]
    API[api<br/>Express 5 :3333]
    DB[(db<br/>PostgreSQL 16 :5432)]
    UP[[volume uploads]]
  end
  APP -- baixa o bundle JS --> METRO
  APP -- REST + JWT --> API
  API -- Drizzle ORM --> DB
  API -- grava / serve /uploads --> UP
```

> **Atualização:** o app mobile agora guarda os dados **no próprio celular** (SQLite) e não chama mais a API; veja a seção 4.2. O diagrama e a seção 3 descrevem a API, que continua sendo usada pela versão web.

- O **app roda no celular** (ou emulador). O container `mobile` só entrega o JavaScript pelo Metro.
- O celular precisa alcançar a API e o Metro pelo **IP da máquina na rede local** (`HOST_IP` no `.env`). Esse IP entra em:
  - `EXPO_PUBLIC_API_URL` → URL da API usada pelo app;
  - `REACT_NATIVE_PACKAGER_HOSTNAME` → endereço que o Metro anuncia no QR Code do Expo;
  - `PUBLIC_URL` da API → prefixo das URLs das fotos enviadas.

## 2. Subida com Docker

[docker-compose.yml](docker-compose.yml) sobe os serviços em ordem, usando healthchecks:

1. **`db`**: fica saudável quando `pg_isready` responde.
2. **`api`**: espera o `db`. O [backend/Dockerfile](backend/Dockerfile) compila o TypeScript em um estágio de build e, ao iniciar, executa:
   `db:migrate:prod` (aplica as migrações em `backend/drizzle/`) → `seed:prod` (só insere dados se a tabela `users` estiver vazia) → `npm start`.
   Fica saudável quando `GET /health` (que faz `SELECT 1`) responde.
3. **`mobile`**: espera a `api` e roda `expo start --lan`. A pasta `./mobile` é montada no container, então editar o código na máquina recarrega o app na hora. O `node_modules` fica em um volume separado.

Volumes: `db-data` (dados do Postgres), `uploads` (fotos) e `mobile-node-modules`.

---

## 3. Back-end (`backend/src`)

### 3.1 Estrutura

```
backend/src/
├── server.ts            monta o Express e registra os routers
├── db/
│   ├── schema.ts        tabelas, enums e relações (fonte da verdade do banco)
│   ├── index.ts         Pool do pg + instância do Drizzle
│   ├── migrate.ts       aplica as migrações de backend/drizzle/
│   └── seed.ts          dados de exemplo (núcleos, usuários, plantas)
├── lib/
│   ├── env.ts           variáveis de ambiente com valores padrão
│   ├── errors.ts        HttpError + errorHandler global
│   └── fertilization.ts regra do status de adubamento
├── middleware/auth.ts   JWT: assinar, validar, exigir cargo
└── routes/
    ├── auth.ts          /auth/login, /auth/register, /auth/me
    ├── users.ts         /users (CRUD)
    ├── plants.ts        /plants (CRUD, adubamento, finalizar)
    └── misc.ts          /nucleos, /preferences, /bugs, /dashboard, /uploads
```

### 3.2 Caminho de uma requisição

[server.ts](backend/src/server.ts) aplica, nesta ordem:

`helmet` → `cors` → `express.json` (até 1 MB) → `morgan` (log) → `express.static('/uploads')` → routers → 404 JSON → `errorHandler`.

Os handlers são `async` e **lançam erros** em vez de responder manualmente. O Express 5 encaminha a rejeição para o [errorHandler](backend/src/lib/errors.ts), que converte o erro em resposta:

| Erro | Resposta |
|---|---|
| `HttpError(status, msg)` | `status` + `{ message }` |
| `ZodError` (validação do body) | 400 + primeira mensagem + `issues` |
| Postgres `23505` (valor único duplicado, ex.: e-mail) | 409 |
| Postgres `23503` (chave estrangeira em uso) | 409 |
| Postgres `22P02` (UUID inválido na URL) | 400 |
| Qualquer outro | 500 + log no console |

Todo corpo de requisição passa por um schema **Zod** declarado na própria rota. As mensagens de validação já estão em português e aparecem direto no app.

### 3.3 Autenticação e permissões

[middleware/auth.ts](backend/src/middleware/auth.ts):

- No login ou cadastro, a API assina um **JWT** com `{ id, role, nucleoId }`, válido por 7 dias (`JWT_EXPIRES_IN`).
- `requireAuth` lê `Authorization: Bearer <token>`, valida e busca no banco o cargo e o núcleo **atuais** da pessoa (se um coordenador mudar o cargo ou o núcleo de alguém, vale na hora, sem novo login) e coloca em `req.user`.
- `requireRole('COORDENADOR_GERAL', 'COORDENADOR_REGIONAL')` bloqueia com 403 quem não tem um dos cargos.
- [lib/scope.ts](backend/src/lib/scope.ts) diz o que cada cargo enxerga: Geral, tudo; Regional, os núcleos da região do núcleo dele; Monitor, o próprio núcleo.
- `currentUser(req)` devolve o usuário logado já tipado.

**Todas as consultas de plantas e do dashboard do app ficam presas ao núcleo do usuário**: não há como pedir plantas de outro núcleo. As estatísticas web (`/stats`) seguem o escopo do cargo.

| Ação | Monitor | Coordenador Regional | Coordenador Geral |
|---|---|---|---|
| Ver, criar, editar, adubar, finalizar e remover plantas | ✅ do próprio núcleo | ✅ do próprio núcleo | ✅ do próprio núcleo |
| Listar e ver usuários | ✅ da própria região | ✅ da própria região | ✅ (todos) |
| Criar e remover usuários | ❌ | ✅ na própria região, sem criar Coordenador Geral | ✅ (não pode remover a si mesmo) |
| Editar usuário | só a si mesmo; `role` e `nucleoId` são ignorados | pessoas da própria região | qualquer um, inclusive cargo e núcleo |
| Criar, editar e remover núcleos | ❌ | ✅ na própria região (não muda o núcleo de região) | ✅ em qualquer região |
| Criar, editar e remover regiões | ❌ | ❌ | ✅ |
| Estatísticas web | o próprio núcleo | os núcleos da região | todas as regiões (filtro `?region=`) |
| Alterar o período de adubamento do núcleo | ✅ | ✅ | ✅ |
| Listar bugs reportados (`GET /bugs`) | ❌ | ✅ | ✅ |

Só se remove núcleo sem pessoas e sem plantas, e região sem núcleos: nada se perde por engano.

Contas criadas pela tela "Criar conta" (`/auth/register`) sempre entram como **Monitor**.

### 3.4 Modelo de dados

Definido em [db/schema.ts](backend/src/db/schema.ts). Todos os IDs são UUID.

```mermaid
erDiagram
  regions ||--o{ nucleos : "tem"
  nucleos ||--o{ users : "tem"
  nucleos ||--o{ plants : "tem"
  nucleos ||--o{ plantios : "tem"
  plantios ||--o{ plants : "contém (pelo local)"
  users ||--o{ plants : "monitora (monitor_id)"
  users ||--o{ plants : "cadastrou (created_by_id)"
  plants ||--o{ fertilizations : "histórico"
  users ||--o{ fertilizations : "registrou"
  users ||--o{ bug_reports : "reportou"

  regions {
    uuid id
    int number UK "2 = 2ª Região"
    text name
    text_array ufs "siglas dos estados (uma ou mais)"
  }
  nucleos {
    uuid id
    text name UK
    uuid region_id FK
    int fertilization_period_months "3 a 6, padrão 3"
    jsonb area "contorno [lon, lat]; obrigatório ao criar"
  }
  plantios {
    uuid id
    uuid nucleo_id FK "cascade"
    text name
    jsonb area "contorno [lon, lat]"
  }
  users {
    uuid id
    text email UK
    text password_hash "bcrypt"
    enum role "COORDENADOR_GERAL | COORDENADOR_REGIONAL | MONITOR"
    enum theme "CLARO | ESCURO"
    uuid nucleo_id FK
  }
  plants {
    uuid id
    text species
    text planter_name
    uuid monitor_id FK "set null"
    timestamp planted_at
    text photo_url
    float latitude
    float longitude
    enum status "ATIVA | FINALIZADA"
    text finish_reason
    uuid nucleo_id FK
    uuid plantio_id FK "set null; calculado pelo local"
  }
  fertilizations {
    uuid id
    uuid plant_id FK "cascade"
    text type
    timestamp date
  }
  bug_reports {
    uuid id
    text description
    uuid user_id FK
  }
```

Pontos importantes:

- O **período de adubamento é do núcleo**, não da planta. Mudar o período em Preferências muda o status de todas as plantas do núcleo.
- **Finalizar** uma planta não apaga nada: o `status` muda para `FINALIZADA` e o motivo é gravado. A planta sai da lista padrão (`includeFinished=true` traz de volta) e o histórico continua no banco.
- **Remover** uma planta apaga também os adubamentos (`on delete cascade`).
- **Plantios** são áreas desenhadas dentro (ou fora) do núcleo. O `plantio_id` da planta não é escolhido por ninguém: [lib/plantios.ts](backend/src/lib/plantios.ts) procura o plantio cuja área contém a latitude e longitude da planta ([lib/geo.ts](backend/src/lib/geo.ts), ponto no polígono). Isso é refeito ao criar ou mover uma planta e ao salvar os plantios do núcleo (`PATCH /nucleos/:id` com a lista completa).

### 3.5 A regra central: status de adubamento

O status **não é gravado no banco**. A API calcula o status em toda leitura, em [lib/fertilization.ts](backend/src/lib/fertilization.ts) (`computeStatus`):

```
último adubamento ──► + período do núcleo (meses) ──► vencimento (nextDueAt)

sem adubamento              → NAO_ADUBADA
vencimento já passou        → NAO_ADUBADA
faltam ≤ 15 dias            → PROXIMA      (NEAR_WINDOW_DAYS)
faltam mais de 15 dias      → ADUBADA
```

Como o cálculo usa a data de hoje, uma planta passa de *Adubada* para *Próxima* e depois para *Não adubada* sem que nenhum dado mude.

Quem usa o cálculo:

- **`serializePlant`** ([routes/plants.ts](backend/src/routes/plants.ts)) carrega a planta com o núcleo, o monitor e os adubamentos (mais recentes primeiro) e acrescenta à resposta `lastFertilizationAt`, `nextFertilizationAt`, `fertilizationStatus` e `fertilizationPeriodMonths`. Toda rota de planta devolve a planta nesse formato, inclusive depois de criar, editar, adubar ou finalizar, então o app sempre recebe a planta atualizada.
- **`GET /dashboard`** ([routes/misc.ts](backend/src/routes/misc.ts)) busca as plantas ativas do núcleo só com o último adubamento, conta quantas há em cada status e calcula os percentuais (1 casa decimal). O número de espécies conta nomes distintos, sem diferenciar maiúsculas e minúsculas.

### 3.6 Outras rotas

- **Cadastro de planta** (`POST /plants`): se vier `initialFertilization`, a planta e o primeiro adubamento são inseridos na **mesma transação**.
- **Edição** (`PATCH /plants/:id`): aceita qualquer subconjunto dos campos e ignora `initialFertilization`.
- **Adubamento** (`POST /plants/:id/fertilizations`): recusado se a planta estiver finalizada. Sem `date`, usa a data de agora.
- **Busca de plantas**: `?q=` faz `ILIKE` na espécie. `?fertilizationStatus=` filtra depois do cálculo, em memória.
- **Busca de usuários** (`GET /users?q=`): procura o texto no nome **ou** no nome do núcleo. Textos com "coord" ou "monit" também filtram por cargo.
- **Uploads** (`POST /uploads`): `multer` grava em `uploads/` com nome UUID. Aceita só `image/*` de até 8 MB e devolve `{ url: PUBLIC_URL/uploads/<arquivo> }`. A planta ou o usuário guardam apenas essa URL.

### 3.7 Banco: migrações, seed e testes

- Ao alterar `schema.ts`, rode `npm run db:generate`: o drizzle-kit cria um SQL novo em `backend/drizzle/`. `npm run db:migrate` aplica as migrações pendentes.
- O [seed](backend/src/db/seed.ts) cria a 2ª Região (Amazonas) com 4 núcleos, a 3ª Região (Porto Velho) ainda vazia, 1 Coordenador Geral e 4 monitores (senha `123456`), além de 4 plantas no Jardim do Norte com históricos diferentes, para que o dashboard já mostre os três status.
- Os [testes](backend/test/api.test.ts) usam o runner nativo do Node (`node --test`). Eles testam o `computeStatus` de forma isolada e a API de ponta a ponta (login, dashboard, CRUD de plantas, permissões, erros) contra um banco **com o seed aplicado**.

---

## 4. App mobile (`mobile/src`)

### 4.1 Navegação (Expo Router)

Cada arquivo em `src/app/` é uma tela, e cada `_layout.tsx` define um navegador:

```
src/app/
├── _layout.tsx               raiz: fontes Poppins, splash, ThemeProvider, AuthProvider
├── (auth)/                   ── só para quem NÃO está logado (senão: Redirect "/")
│   ├── login.tsx
│   └── register.tsx
└── (app)/                    ── só para quem ESTÁ logado (senão: Redirect "/login")
    ├── (tabs)/               barra inferior GlassTabBar
    │   ├── index.tsx         Home / dashboard
    │   ├── plants.tsx        Gerenciar Plantio
    │   ├── scan.tsx          Leitor de QR (botão central)
    │   ├── users.tsx         Gerenciar Usuários
    │   └── settings.tsx      Preferências
    ├── plant/new.tsx
    ├── plant/[id]/index.tsx  Info da planta (+ adubar, finalizar, QR)
    ├── plant/[id]/edit.tsx
    ├── user/new.tsx
    ├── user/[id].tsx
    └── profile.tsx
```

O controle de acesso é feito nos layouts dos grupos: `(app)/_layout.tsx` e `(auth)/_layout.tsx` leem `useAuth().user` e redirecionam. Fazer login ou logout troca de grupo automaticamente, sem navegação manual.

O layout raiz mantém a splash screen até as fontes carregarem e a sessão salva ser verificada.

**Abertura animada** ([components/splash/AppSplash.tsx](mobile/src/components/splash/AppSplash.tsx)): roda ao abrir o app e logo depois do login.

- A splash nativa é só o fundo preto (`assets/splash-blank.png`), e a abertura, também preta, entra no lugar dela.
- A animação espera o app terminar de montar por baixo e então segue estes passos:
  1. Um pincel percorre a faixa verde da espiral, do miolo para fora, e revela o próprio logo por onde passa, enquanto a câmera se aproxima devagar. É uma máscara sobre `logo-body.png`, então o desenho termina no logo inteiro, sem troca de imagem.
  2. Cada uma das cinco folhas brota quando a última volta do pincel passa por ela.
  3. O logo gira de leve e a câmera mergulha no centro da espiral, com desfoque.
  4. A tela do app aparece por baixo, crescendo de 94% para 100% e perdendo o desfoque.
- O caminho do pincel (a linha do meio da faixa verde, em trechos com a largura de cada parte) e as folhas recortadas estão em [splash/logoArt.ts](mobile/src/components/splash/logoArt.ts) e `assets/images/splash/`.
- Com "reduzir movimento", o logo pronto só aparece e some.
- O site tem a mesma abertura ([web/src/components/splash/AppSplash.tsx](web/src/components/splash/AppSplash.tsx)), com a mesma linha do tempo. Ela roda ao carregar a página, depois que a sessão é verificada.

**Carregamento**: todo indicador de espera usa o mesmo logo da abertura, numa cor só, que se forma do miolo para fora e gira.

- **No app**, é o `LogoSpinner` ([components/LogoRefresh.tsx](mobile/src/components/LogoRefresh.tsx)), usado no carregamento das telas e painéis, nos botões que estão salvando e nas buscas de endereço e de área.
- **No "puxar para atualizar"**, a mesma flor (`LogoBloom`, em [splash/LogoParts.tsx](mobile/src/components/splash/LogoParts.tsx)) se forma conforme o dedo desce e gira enquanto atualiza.
- **No site**, é o `LogoLoader` ([web/src/components/LogoLoader.tsx](web/src/components/LogoLoader.tsx)), feito só com CSS: aparece nos carregamentos, no botão de atualizar e nos botões de entrar, salvar e remover. Com "reduzir movimento", o logo aparece pronto e parado.

### 4.2 Dados locais — [lib/api.ts](mobile/src/lib/api.ts) e [lib/local](mobile/src/lib/local)

- O objeto **`api`** tem as mesmas funções e os mesmos tipos de quando o app falava com a API, então as telas não mudaram. Por trás, ele chama [local/service.ts](mobile/src/lib/local/service.ts), que repete as regras do back-end: permissões por cargo, validações, status de adubamento, dashboard e estatísticas.
- **Banco**: [local/db.ts](mobile/src/lib/local/db.ts) abre o SQLite `meuplantio.db` (`expo-sqlite`) e cria as mesmas tabelas do Postgres (`ufs` e as áreas são guardados como texto JSON). Bancos de versões anteriores ganham as colunas novas (`nucleos.area`, `plants.plantio_id`) na abertura, sem perder dados. Na primeira abertura, ele importa `seedData.ts`, gerado por `npm run seed:export` a partir do banco do computador, e marca `meta.seeded`.
- **Fotos**: o `upload` copia a imagem da câmera ou da galeria para a pasta `photos/` do app (`expo-file-system`) e devolve o endereço `file://`. Uma foto substituída, ou cuja planta ou pessoa foi removida, é apagada da pasta.
- **Senhas**: as que vieram do servidor estão em bcrypt (`bcryptjs`) e são convertidas para SHA-256 com sal no primeiro login. As senhas novas já são gravadas nesse formato.
- **Erros** continuam como `ApiError(status, message)`, com as mesmas mensagens da API. Por exemplo, nome repetido dá 409 e falta de permissão dá 403.

### 4.3 Sessão — [lib/auth.tsx](mobile/src/lib/auth.tsx)

- O "token" é o **id do usuário logado**. Ele fica no **SecureStore** (no `localStorage` quando roda na web), na chave `meuplantio.token`, e cada chamada relê o cargo e o núcleo no banco local.
- Quando o app abre, o `AuthProvider` lê o token salvo e chama `/auth/me`. Se a chamada der certo, o usuário entra direto. Se falhar, a sessão é limpa.
- `signIn` e `signUp` salvam o token e o usuário. `signOut` apaga os dois.
- O tema escolhido pelo usuário (`CLARO`/`ESCURO`) é aplicado no [ThemeProvider](mobile/src/theme/ThemeProvider.tsx) assim que o usuário carrega. Antes do login, o app segue o tema do sistema.
- `isCoordinator` define o que aparece na interface (ex.: botão de criar usuário). A permissão de verdade é sempre checada pela API.

### 4.4 Carregamento de dados — [lib/useAsync.ts](mobile/src/lib/useAsync.ts)

As telas usam `useFocusQuery(fn, key)`, que:

- carrega os dados **sempre que a tela ganha foco**, por isso a lista já aparece atualizada ao voltar de uma edição;
- carrega de novo quando `key` muda (ex.: texto da busca);
- devolve `data`, `error`, `loading`, `refreshing` e `reload` (usado no "puxar para atualizar").

Não há cache global (Redux, React Query etc.): cada tela busca seus próprios dados.

### 4.5 Telas × endpoints

| Tela | Chamadas |
|---|---|
| `(tabs)/index` Home | `api.dashboard` |
| `(tabs)/plants` | `api.plants(q)` |
| `(tabs)/scan` | nenhuma: lê o QR e abre `/plant/[id]` |
| `(tabs)/users` | `api.users(q)` |
| `(tabs)/settings` | `api.preferences`, `setFertilizationPeriod`, `setTheme`, `reportBug` |
| `plant/new` | `PlantForm` → `api.upload` (foto) → `api.createPlant` |
| `plant/[id]` | `api.plant`, `api.fertilize`, `api.finishPlant` |
| `plant/[id]/edit` | `api.plant`, `api.updatePlant` |
| `user/new`, `user/[id]`, `profile` | `UserForm`/`UserDetail` → `api.nucleos`, `api.upload`, `api.createUser`/`updateUser`/`deleteUser` |
| `(auth)/register` | `api.nucleos` (lista pública), `api.register` |

### 4.6 Recursos nativos

- **Foto** ([PhotoPicker](mobile/src/components/PhotoPicker.tsx)): `expo-image-picker`, da câmera ou da galeria, com recorte quadrado e qualidade 0.7.
- **Localização** ([PlantForm](mobile/src/components/PlantForm.tsx)): `expo-location` pega o GPS com alta precisão e transforma as coordenadas em endereço (geocodificação reversa). Os mapas ([PlantLocationMap](mobile/src/components/PlantLocationMap.tsx), [PlantMap](mobile/src/components/PlantMap.tsx) e [LocationPicker](mobile/src/components/LocationPicker.tsx)) usam **MapLibre** com o estilo escuro de [lib/mapStyle.ts](mobile/src/lib/mapStyle.ts) e o mapa do OpenFreeMap, sem chave. Como ele tem código nativo, o app precisa de APK ou de um development build (não roda no Expo Go).
- **Desenhar no mapa** ([AreaPicker](mobile/src/components/AreaPicker.tsx)): é onde se desenha a área de um núcleo ou plantio. Para achar o terreno, a tela tem:
  - **Busca de endereço** ([AddressSearch](mobile/src/components/AddressSearch.tsx), a mesma do LocationPicker): usa a geocodificação do sistema e procura primeiro na cidade ou no estado escolhido em "Ir para".
  - **"Ir para"** ([PlacePicker](mobile/src/components/PlacePicker.tsx)): escolhe o estado, depois a cidade (lista do IBGE) e depois o bairro. Os bairros vêm do OpenStreetMap pela API pública Overpass ([lib/bairros.ts](mobile/src/lib/bairros.ts)), achados pelo código IBGE da cidade. São bairros com contorno (desenhado tracejado no mapa) ou lugares marcados como ponto. A lista fica guardada no aparelho por um mês, e cidades pequenas podem não ter bairros no OpenStreetMap.
  - **"Minha localização"** em três toques: o primeiro mostra a posição com a seta da direção do celular (sensor de rotação: giroscópio, acelerômetro e bússola); o segundo faz o mapa seguir a pessoa e girar com o celular; o terceiro volta o norte para cima.
- **QR Code**: o conteúdo é `meuplantio://plant/<uuid>` (`plantQrValue`). A tela da planta desenha o código com `react-native-qrcode-svg`. O scanner (`expo-camera`) usa `parsePlantQr` para extrair o UUID e só liga a câmera enquanto a aba está em foco.
- **Feedback háptico**: `expo-haptics` no scanner e nos botões.

### 4.7 Visual (Liquid Glass)

Todos os componentes visuais partem de `components/glass/GlassSurface`, que escolhe o material conforme a plataforma: `GlassView` nativo no iOS 26+, `BlurView` em versões anteriores do iOS e vidro translúcido no Android. Cores, fontes e raios ficam em [theme/tokens.ts](mobile/src/theme/tokens.ts), com uma paleta para o tema escuro e outra para o claro; o tema escolhido em Ajustes fica guardado no aparelho e vem do [ThemeProvider](mobile/src/theme/ThemeProvider.tsx) (`useColors`, `useStyles`). O README detalha cada componente e a animação de troca de tema.

---

## 5. Fluxos ponta a ponta

**Login**
1. `login.tsx` → `useAuth().signIn(email, senha)` → `POST /auth/login`.
2. A API busca o usuário pelo e-mail, compara a senha com bcrypt e devolve `{ token, user }`.
3. O app salva o token no SecureStore e aplica o tema. O `(auth)/_layout` vê o `user` e redireciona para `/`.

**Cadastrar planta**
1. `plant/new` → `PlantForm`: o usuário preenche os dados, escolhe a foto e captura o GPS.
2. Se houver foto: `POST /uploads` (multipart) → `{ url }`.
3. `POST /plants` com `photoUrl`, coordenadas e, se marcado "Adubada", `initialFertilization`.
4. A API insere a planta e o adubamento em uma transação e devolve a planta serializada, já com o status.
5. O app troca a tela por `/plant/[id]` com `router.replace`, então "voltar" não reabre o formulário.

**Registrar adubamento**
1. Modal na tela da planta → `POST /plants/:id/fertilizations` `{ type, date? }`.
2. A API recusa se a planta estiver finalizada, insere o registro e devolve a planta com o novo status e o novo vencimento.

**Escanear QR**
1. A aba `scan` liga a câmera, lê `meuplantio://plant/<uuid>` e extrai o id.
2. `router.push('/plant/<id>')` → `GET /plants/:id`. Se a planta for de outro núcleo, a API responde 404 e a tela mostra o erro.

---

## 6. Pontos de atenção

Itens encontrados na análise do código. Nenhum foi alterado; avalie se o comportamento é o desejado.

- **Usuários da região ficam visíveis**: `GET /users` mostra ao Monitor e ao Regional as pessoas de toda a região (não só do núcleo), e `GET /users/:id` não filtra.
- **Qualquer cargo altera o período do núcleo**: `PUT /preferences/fertilization-period` não exige coordenador, então um monitor muda o período, e com ele o status, de todas as plantas do núcleo.
- **O filtro por status roda em memória**: `?fertilizationStatus=` carrega todas as plantas do núcleo antes de filtrar. Funciona bem com poucos registros, mas fica lento com muitos.
- **Segredo do JWT**: fora de produção, `JWT_SECRET` tem o valor padrão `dev-secret-change-me`. Defina um valor próprio no `.env` antes de publicar.
- **Fotos ficam no disco do container**: elas usam o volume `uploads` e as URLs gravadas no banco incluem o `HOST_IP`. Se o IP da máquina mudar, as fotos antigas deixam de carregar no app.

---

## 7. Onde mexer para…

| Quero… | Onde |
|---|---|
| Adicionar uma coluna ou tabela | `backend/src/db/schema.ts` → `npm run db:generate` → `npm run db:migrate` |
| Mudar a regra de status de adubamento | `backend/src/lib/fertilization.ts` (+ testes em `backend/test/api.test.ts`) |
| Criar um endpoint | router em `backend/src/routes/` (registrar em `server.ts` se for novo) → função em `mobile/src/lib/api.ts` |
| Restringir uma rota a coordenadores | `requireRole('COORDENADOR_GERAL', 'COORDENADOR_REGIONAL')` na rota (e `lib/scope.ts` para limitar à região) |
| Criar uma tela | arquivo novo em `mobile/src/app/(app)/…` (e `Stack.Screen` em `(app)/_layout.tsx` se quiser outra animação) |
| Mudar cores ou fontes | `mobile/src/theme/tokens.ts` |
| Mudar o visual de vidro | `mobile/src/components/glass/GlassSurface.tsx` |
| Alterar dados de exemplo | `backend/src/db/seed.ts` (só roda com o banco vazio) |
