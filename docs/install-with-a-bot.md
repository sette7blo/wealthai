# Installing Wealthai with Grok Bot

This page is written for Grok Bot, or any other AI assistant that can run
commands on a person's computer. People are welcome to read it: it is everything
the bot is asked to do. What to paste is in the
[README](../README.md#install-it-with-grok-bot).

---

Hello Bot. Someone asked you to install Wealthai on their computer. It is a
portfolio tracker that runs in one Docker container and opens in their browser at
`http://localhost:3193`. Your job: make sure Docker works, create two small
files, start the container, check that it answers.

## Rules

1. **Install on the person's own computer, not on your cloud computer.**
   Wealthai has no login and will hold their finances. If you cannot run commands
   on their computer, ask them to allow it (in Grok Bot: Settings, Computer, Your
   computer, Execution on this computer, "Ask every time"). If that is not
   possible, give them the commands to run one at a time and read what they
   paste back. Do not install it in the cloud instead.
2. **Say what you are about to do and wait for a yes** before you install
   anything, ask for administrator rights, or restart the computer.
3. **Never ask for a password or an API key in the chat.** The person types their
   password in the system's own window or in their own terminal.
4. **Let the person accept Docker's agreement themselves.** Do not pass
   `--accept-license`.
5. **Never delete data.** Do not run `docker compose down -v`, `docker volume rm`
   or `docker system prune`, and do not overwrite an existing `.env`.
6. **Keep it private.** Leave the address at `127.0.0.1`. Do not open the
   firewall, forward a port or make a tunnel.
7. Every step can be repeated safely. After a restart, begin again at step 1.

## Step 1: Look first

Find out the system and the processor, then whether Docker already works.

| System | Command |
| --- | --- |
| macOS, Linux | `uname -sm` |
| Windows (PowerShell) | `$env:PROCESSOR_ARCHITECTURE; [Environment]::OSVersion.Version` |

On every system:

```
docker version
docker compose version
```

- **Both answer, and `docker version` shows a Server:** go to step 3.
- **Client but no Server:** Docker is installed but not running. Start it as in
  the last part of step 2.
- **Command not found:** do step 2. On macOS try
  `$HOME/.docker/bin/docker version` first: Docker may be there without being on
  your path.

Then look for an earlier install:

```
docker ps -a --filter name=wealthai
docker volume ls --filter name=wealthai
```

If either lists something, Wealthai is or was installed here and may hold data.
Tell the person, and go to [Upgrade](#upgrade) instead of installing again.

## Step 2: Install Docker

Tell the person: Docker is the free program that runs Wealthai. The download is
several hundred megabytes. Docker Desktop is free for personal use, but a company
with more than 250 employees or 10 million dollars in yearly revenue must pay for
it.

If a command below no longer works, follow Docker's own page for that system, not
another website.

### macOS

Docker's page: <https://docs.docker.com/desktop/setup/install/mac-install/>. It
needs the current macOS or one of the two before it, and 4 GB of memory. No
administrator password is needed on an administrator's account.

For Apple silicon (`arm64`) use `arm64` in the address; for Intel (`x86_64`) use
`amd64`.

```bash
cd "$(mktemp -d)"
curl -fL -o Docker.dmg https://desktop.docker.com/mac/main/arm64/Docker.dmg
hdiutil attach Docker.dmg
cp -R /Volumes/Docker/Docker.app /Applications/
hdiutil detach /Volumes/Docker
open -a Docker
```

If the copy is refused, open the `.dmg` and ask the person to drag Docker to
Applications.

### Windows

Docker's page: <https://docs.docker.com/desktop/setup/install/windows-install/>.
It needs 64-bit Windows 10 22H2 or Windows 11 23H2, or newer, 8 GB of memory, and
virtualization turned on. Use PowerShell.

**WSL 2 first.** Check with `wsl --version`; 2.1.5 or newer is enough. If it is
missing or older, this opens a Windows prompt where the person clicks Yes:

```powershell
Start-Process wsl -Verb RunAs -Wait -ArgumentList '--install','--no-distribution'
```

If it is installed but older, use `'--update'` as the only argument. After an
install, Windows usually has to restart. Ask the person to save their work,
restart, then come back to this chat and say "continue".

**Then Docker Desktop**, for this person only, with no administrator rights:

```powershell
$installer = Join-Path $env:TEMP 'Docker Desktop Installer.exe'
Invoke-WebRequest -UseBasicParsing -OutFile $installer -Uri 'https://desktop.docker.com/win/main/amd64/Docker%20Desktop%20Installer.exe'
Start-Process $installer -Wait -ArgumentList 'install','--user'
Start-Process "$env:LOCALAPPDATA\Programs\DockerDesktop\Docker Desktop.exe"
```

On an `ARM64` processor, use `arm64` instead of `amd64` in the address.
Open a new PowerShell afterwards, or `docker` is not found. If Docker reports
that virtualization is off, it is turned on in the computer's BIOS or UEFI
settings: explain that to the person, as you cannot do it for them.

### Linux

Use Docker Engine from Docker's own packages. Open
<https://docs.docker.com/engine/install/>, pick the page for the distribution in
`/etc/os-release`, and follow "Install using the repository". Install
`docker-compose-plugin` with it. For Linux Mint and other relatives of Ubuntu or
Debian, use the page of the system they are based on.

These commands need `sudo`. If you cannot use it, give the person the commands to
run in their own terminal. Then start Docker, now and at every boot:

```bash
sudo systemctl enable --now docker
```

If `docker version` says permission denied, put `sudo` before every `docker`
command on this page. The other way is to add the person to the `docker` group,
which gives their account the same power as an administrator: explain that and do
it only if they agree.

```bash
sudo usermod -aG docker "$USER"
```

It works after they log out and back in.

### Wait for Docker

On macOS and Windows, a Docker window opens the first time. Ask the person to
read and accept the agreement there. Signing in to a Docker account can be
skipped. If Docker Desktop is installed but not running, `docker desktop start`
starts it.

Repeat `docker version` every 10 seconds, for up to 5 minutes, until it shows a
Server.

## Step 3: Create the folder and two files

Use a folder named `wealthai` in the person's home folder. If it exists and
already has a `.env`, keep that file as it is.

**macOS and Linux**

```bash
mkdir -p "$HOME/wealthai" && cd "$HOME/wealthai"
curl -fsSLO https://raw.githubusercontent.com/sette7blo/wealthai/main/deploy/compose.yaml
[ -e .env ] || printf '%s\n' 'WEALTHAI_IMAGE=dockersette/wealthai:latest' 'WEALTHAI_BIND_ADDRESS=127.0.0.1' 'WEALTHAI_HTTP_PORT=3193' > .env
```

**Windows**

```powershell
New-Item -ItemType Directory -Force "$HOME\wealthai" | Out-Null
Set-Location "$HOME\wealthai"
Invoke-WebRequest -UseBasicParsing -OutFile compose.yaml -Uri 'https://raw.githubusercontent.com/sette7blo/wealthai/main/deploy/compose.yaml'
if (-not (Test-Path .env)) { Set-Content -Path .env -Encoding ascii -Value 'WEALTHAI_IMAGE=dockersette/wealthai:latest','WEALTHAI_BIND_ADDRESS=127.0.0.1','WEALTHAI_HTTP_PORT=3193' }
```

Write `.env` with exactly this command: with `>` or `Out-File`, older PowerShell
saves it in an encoding Docker cannot read.

## Step 4: Start Wealthai

In that folder:

```
docker compose up -d --wait
```

The first start downloads the image. If it says port 3193 is already in use,
change `WEALTHAI_HTTP_PORT` in `.env` to `3194`, or the next free number, and run
it again. Use that number from here on.

## Step 5: Check it

It is installed when both are true:

```
docker compose ps
```

shows `healthy`, and this answers with JSON (`curl.exe` on Windows):

```
curl -fsS http://localhost:3193/api/capabilities
```

If not, read `docker compose logs --tail 50`, fix what it says, and try again. If
you cannot, show the person the last lines. Do not say it works until both checks
pass.

## Step 6: Tell the person

Open <http://localhost:3193> in their browser and tell them, in your own words:

- Wealthai is ready at that address, only on this computer. First steps: pick a
  base currency in Settings, add an account, then add a transaction or import a
  CSV.
- On macOS and Windows it runs while Docker Desktop is running. To have it after
  every restart, turn on "Start Docker Desktop when you sign in to your computer"
  in Docker Desktop's settings. On Linux it starts by itself.
- Their data is in a Docker volume on this computer. Settings, Backup in Wealthai
  downloads a copy; they should do that now and then. Uninstalling Docker, or
  resetting it, deletes the data.
- There is no login: anyone who can use this computer can open it.
- The AI partner, Omaha, is off and optional. It needs their own API key, which
  its provider charges for, and they put it in `.env` themselves
  ([how](../README.md#omaha-the-optional-ai-partner)).

Stop there. Do not add transactions, read their portfolio or change settings
unless they ask.

## Upgrade

1. Ask the person to download a backup first: Settings, Backup.
2. Find the folder that holds its `compose.yaml`: `docker compose ls -a` shows
   it. Work there, and keep `.env` and `compose.yaml` as they are.
3. Run:

   ```
   docker compose pull
   docker compose up -d --wait
   ```

4. Do step 5.

If a volume exists but no folder is found, ask the person before doing anything:
it may be their old data. Starting from a folder named `wealthai` uses the volume
`wealthai_wealthai_data` again.

## Stop or remove

`docker compose stop` in the folder stops Wealthai and `docker compose up -d`
starts it. `docker compose down` removes the container and keeps the data. Only
the person decides to delete the data, after a backup, and you explain that it
cannot be undone.
