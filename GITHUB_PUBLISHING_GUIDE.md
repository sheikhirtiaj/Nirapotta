# Publish Nirapotta to GitHub — safe upload checklist

## Before creating the repository
- Use the `Nirapotta_GitHub_Ready_Source.zip` as the source package.
- This package excludes local `.env.local`, `.env.production`, `.data`, `node_modules`, `.next`, logs and internal `AGENTS.md`.
- `.env.example` contains placeholders. Replace them privately on your machine; do not commit real secrets.
- Keep AppLink mode in `mock` for public demo unless real credentials have been issued and live integration has been verified.

## Create the repository
1. Sign in to GitHub.
2. Select **New repository**.
3. Repository name: `nirapotta-worker-safety`.
4. Description: `SMS-first worker safety platform for shift workers in Bangladesh — AppQuest 2.0`.
5. Choose **Public** only if the competition requires a publicly accessible code repository and the team approves public source disclosure. Otherwise choose Private and confirm whether the jury can access it.
6. Do not initialize with a README, .gitignore or licence because this source package already includes project files.
7. Create the repository.

## Upload using GitHub Desktop (recommended)
1. Install GitHub Desktop: https://desktop.github.com/
2. Extract the ZIP to a local folder.
3. In GitHub Desktop choose **File → Add Local Repository**; if it is not yet a Git repository, choose **Create a New Repository** and point it at the extracted folder.
4. Review the changed files. Confirm `.env.local`, `.env.production`, `.data`, `node_modules` and `.next` are not present.
5. Commit with message: `Initial Nirapotta AppQuest 2.0 submission`.
6. Publish repository to GitHub.
7. Copy the repository URL, e.g. `https://github.com/YOUR-USERNAME/nirapotta-worker-safety`.

## Before submitting the link
- Open the repository in a private/incognito browser window to confirm jury access.
- Confirm README explains mock vs live AppLink status.
- Confirm proposal PDF and DOCX are present under `submission/`.
- Never upload live AppLink credentials, passwords, private keys, worker phone numbers, real GPS traces or real subscriber records.
