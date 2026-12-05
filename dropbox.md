# Configuração do Dropbox

Para o emulador acessar suas ROMs e saves no Dropbox, crie um aplicativo no Dropbox e configure o App key.

## 1. Criar o app

1. Acesse o [Dropbox App Console](https://www.dropbox.com/developers/apps) e clique em **Create app**.
2. **Choose an API**: `Scoped access`.
3. **Type of access**: `App folder` (o app só enxerga a própria pasta).
4. Dê um nome (ex.: `Meu EmulaGBA`) e clique em **Create app**.

## 2. Permissões

Na aba **Permissions**, marque e clique em **Submit**:

- `files.metadata.read` (listar ROMs e saves)
- `files.content.read` (baixar ROMs e saves)
- `files.content.write` (enviar saves)

## 3. Redirect URIs

Na aba **Settings**, em **OAuth 2 → Redirect URIs**, adicione o endereço do site seguido de `/auth/callback`, por exemplo:

- Desenvolvimento: `http://localhost:3000/auth/callback`
- Produção: `https://seu-dominio.surge.sh/auth/callback`

## 4. Variável de ambiente

Copie o **App key** para o arquivo `.env`:

```env
VITE_DROPBOX_CLIENT_ID=seu_app_key
```

O **App secret não é necessário** (e não deve ser colocado no frontend): o login usa OAuth PKCE.

## Estrutura de pastas

Depois de conectar, o Dropbox cria `Aplicativos/NomeDoSeuApp` (ou `Apps/NomeDoSeuApp`). Coloque seus `.gba` lá (subpastas também funcionam). Os saves ficam ao lado de cada ROM:

- `Jogo.state`: save state (botão Salvar/Carregar)
- `Jogo.srm`: save interno do jogo, sincronizado ao sair
