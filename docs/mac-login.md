# Phase 48 · Start Memora at macOS login

After signing in to your Mac, open [Memora](http://127.0.0.1:8080/) in a browser. A per-user LaunchAgent runs a pinned server on loopback. It does not start before sign-in, wake a sleeping Mac, open a tunnel, enable phone access or start interactive browser helpers. The YouTube scheduler runs inside the server.

## Enable on a local source installation

Complete the ordinary local setup once. Docker Desktop, Java 21, Python 3 and a working PostgreSQL container must already be installed. Stop the interactive server before enabling the login item. Verify an encrypted backup before upgrading the database. Use the same macOS account as the installation.

```sh
(cd memora-server && mvn -B -ntp clean verify)
python3 scripts/login-agent.py enable
python3 scripts/login-agent.py status
python3 scripts/health.py
```

Registration starts the service immediately. Give Docker and the server time to start before running the health check. You can pass `--jar /path/to/tested/memora-server.jar` to install an isolated build. Only install trusted builds. The installer checks the application manifest and packaged files. It does not verify who produced the JAR.

## Operation and privacy

- The plist at `~/Library/LaunchAgents/com.memora.local.plist` contains executable paths and launch settings. The private directory `~/Library/Application Support/Memora/login` holds the JAR, startup log, scripts and a runtime snapshot. The agent can run without access to your Documents folder.
- The snapshot includes separate owner-only copies of `.env` and, if present, `.memora.properties`. Treat them as secrets. It also includes installed media, OCR, Ollama and reranking tools. The existing database, Ollama model store and YouTube key directory stay in place. The snapshot does not copy notes or browser profiles.
- At login the job opens Docker Desktop if necessary, waits for PostgreSQL, resumes configured optional containers and warms installed models. It never rebuilds the application, pulls missing models or recreates the database. If port 8080 is occupied, the job exits without taking it over.
- If launch fails, check `startup.log` in the private directory. After fixing Docker or freeing port 8080, run `python3 scripts/login-agent.py start`. This requests a start without forcing a running job to stop. If macOS disables background items, check Login Items in System Settings.

## Disable or upgrade

```sh
python3 scripts/login-agent.py disable
```

This stops the registered server and removes the plist, runtime copy and installed JAR. The original checkout, original settings, database and Docker containers remain. A private startup log remains for troubleshooting.

Changes to the checkout, local credentials and optional tools are not picked up automatically. To update, prepare the tested replacement first, then disable and enable the item again. Disable it before switching to managed release delivery. This login mode targets a source installation and does not follow a managed database pointer.
