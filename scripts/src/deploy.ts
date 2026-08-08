#!/usr/bin/env tsx
/**
 * Opseron Deployment CLI
 * Interactive deployment tool for pushing to GitHub and deploying to the Oracle server.
 * The server runs Docker Compose (no pm2) — see docker-compose.yml at the repo root.
 */

import { execSync, type ExecException } from 'child_process';
import { existsSync } from 'fs';
import { join } from 'path';
import { createInterface } from 'readline';

// ASCII Logo
const LOGO = `
 ██████╗ ███████╗████████╗██████╗  ██████╗ ██████╗ 
██╔═══██╗██╔════╝╚══██╔══╝██╔══██╗██╔═══██╗██╔══██╗
██║   ██║███████╗   ██║   ██████╔╝██║   ██║██████╔╝
██║   ██║╚════██║   ██║   ██╔══██╗██║   ██║██╔══██╗
╚██████╔╝███████║   ██║   ██║  ██╔══██╗╚██████╔╝██║  ██║
 ╚═════╝ ╚══════╝   ╚═╝   ╚═╝  ╚═╝ ╚═════╝ ╚═╝  ╚═╝
                                                
`;

// Server connection details come from the environment — never hardcoded.
// Set DEPLOY_HOST (IP/hostname), DEPLOY_USER, DEPLOY_SSH_KEY, DEPLOY_REPO_PATH
// in your shell or .env before running this CLI.
const SERVER_IP = process.env.DEPLOY_HOST ?? '';
const SERVER_USER = process.env.DEPLOY_USER ?? 'ubuntu';
const SERVER_REPO_PATH = process.env.DEPLOY_REPO_PATH ?? '/home/ubuntu/opseron';
const SSH_KEY_CANDIDATES = [
  join(process.env.USERPROFILE || process.env.HOME || '', '.ssh', process.env.DEPLOY_SSH_KEY ?? 'deploy-key'),
].filter((p) => Boolean(SERVER_IP));

// Backend images built from the universal docker/service.Dockerfile
const BACKEND_SERVICES = [
  'api-gateway',
  'auth-service',
  'sales-svc',
  'operations-svc',
  'platform-svc',
  'people-svc',
  'finance-svc',
  'launcher-service',
  'service-service',
];

// Frontend images built from the universal docker/frontend.Dockerfile
const FRONTEND_SERVICES = ['shell', 'website'];

// Infra services that should never be rebuilt/deployed individually
const INFRA_SERVICES = [
  'postgres',
  'redis',
  'kafka',
  'prometheus',
  'alertmanager',
  'subdomain-proxy',
];

const ALL_SERVICES = [...BACKEND_SERVICES, ...FRONTEND_SERVICES];

let sshKeyPath = '';

function printLogo() {
  console.log(LOGO);
  console.log('  Deployment CLI v2.0.0 (Docker Compose)'.padEnd(40));
  console.log('─'.repeat(60));
}

function printSuccess(message: string) {
  console.log(`✓ ${message}`);
}

function printError(message: string) {
  console.log(`✗ ${message}`);
}

function printInfo(message: string) {
  console.log(`  ${message}`);
}

function runCommand(command: string, options?: { cwd?: string; timeout?: number }): string {
  try {
    return execSync(command, {
      cwd: options?.cwd,
      timeout: options?.timeout || 120000,
      encoding: 'utf8',
      stdio: 'pipe',
    }).trim();
  } catch (error: unknown) {
    const execError = error as ExecException;
    if (execError.stdout) console.log(execError.stdout);
    if (execError.stderr) console.error(execError.stderr);
    throw new Error(`Command failed: ${command}`, { cause: error });
  }
}

function prompt(question: string, choices: string[], multiple = false): Promise<string | string[]> {
  return new Promise((resolve) => {
    const rl = createInterface({
      input: process.stdin,
      output: process.stdout,
    });

    if (multiple) {
      console.log(`\n${question}`);
      choices.forEach((choice, i) => {
        console.log(`  [${i + 1}] ${choice}`);
      });
      console.log('  [0] ← Back');
      console.log('  Select multiple (comma-separated): ');

      rl.question('', (answer) => {
        rl.close();
        if (answer === '0') {
          resolve([]);
          return;
        }
        const selections = answer.split(',').map((s) => s.trim()).filter(Boolean);
        const selected = selections
          .map((s) => choices[parseInt(s) - 1])
          .filter(Boolean);
        resolve(selected);
      });
    } else {
      console.log(`\n${question}`);
      choices.forEach((choice, i) => {
        console.log(`  [${i + 1}] ${choice}`);
      });
      console.log('  [0] ← Back');
      console.log('  Select: ');

      rl.question('', (answer) => {
        rl.close();
        if (answer === '0') {
          resolve('');
          return;
        }
        const selection = choices[parseInt(answer) - 1];
        resolve(selection || '');
      });
    }
  });
}

function resolveSshKey(): boolean {
  if (!SERVER_IP) {
    printError('DEPLOY_HOST is not set — configure DEPLOY_HOST, DEPLOY_USER, DEPLOY_SSH_KEY, DEPLOY_REPO_PATH in your environment.');
    return false;
  }
  for (const candidate of SSH_KEY_CANDIDATES) {
    if (existsSync(candidate)) {
      sshKeyPath = candidate;
      return true;
    }
  }
  return false;
}

function sshBase(): string {
  return `ssh -i "${sshKeyPath}" -o StrictHostKeyChecking=accept-new ${SERVER_USER}@${SERVER_IP}`;
}

async function checkGitStatus(): Promise<boolean> {
  try {
    const status = runCommand('git status --porcelain');
    if (status) {
      console.log('\n⚠️  Uncommitted changes detected:');
      console.log(status);
      const proceed = await prompt('Proceed anyway?', ['Yes', 'No']);
      return proceed === 'Yes';
    }
    return true;
  } catch {
    return false;
  }
}

async function pushToGitHub(): Promise<void> {
  console.log('\n📤 Pushing to GitHub...');
  try {
    runCommand('git add -A');
    const status = runCommand('git status --porcelain');
    if (!status) {
      printInfo('No changes to commit');
      return;
    }

    const branch = runCommand('git rev-parse --abbrev-ref HEAD');
    runCommand(`git push origin ${branch}`);
    printSuccess(`Pushed to GitHub (${branch})`);
  } catch (error: unknown) {
    printError(error instanceof Error ? error.message : String(error));
    throw error;
  }
}

async function pullFromServer(): Promise<void> {
  console.log('\n📥 Pulling from server...');

  if (!resolveSshKey()) {
    printError(`No SSH key found (looked for ~/.ssh/${process.env.DEPLOY_SSH_KEY ?? 'deploy-key'}). Set DEPLOY_SSH_KEY to the key file name.`);
    return;
  }

  try {
    const output = runCommand(
      `${sshBase()} "cd ${SERVER_REPO_PATH} && git pull origin main"`,
      { timeout: 120000 }
    );
    printSuccess(output);
  } catch (error: unknown) {
    printError(error instanceof Error ? error.message : String(error));
  }
}

async function deployOnServer(services: string[]): Promise<void> {
  console.log('\n🔨 Building and deploying on server...');

  if (!resolveSshKey()) {
    printError(`No SSH key found (looked for ~/.ssh/${process.env.DEPLOY_SSH_KEY ?? 'deploy-key'}). Set DEPLOY_SSH_KEY to the key file name.`);
    return;
  }

  const serviceList = services.length === 0 ? 'all' : services.join(', ');
  printInfo(`Deploying: ${serviceList}`);

  try {
    let command: string;

    if (services.length === 0) {
      // Build + recreate everything, then prune stale build cache/images.
      command = `${sshBase()} "cd ${SERVER_REPO_PATH} && docker compose build && docker compose up -d && docker image prune -af"`;
    } else {
      const targets = services.join(' ');
      command = `${sshBase()} "cd ${SERVER_REPO_PATH} && docker compose build ${targets} && docker compose up -d ${targets} && docker image prune -af"`;
    }

    const output = runCommand(command, { timeout: 1800000 });
    printSuccess('Deploy completed successfully');
    console.log(output.slice(-4000));
  } catch (error: unknown) {
    printError(error instanceof Error ? error.message : String(error));
  }
}

async function checkServerHealth(): Promise<void> {
  console.log('\n💚 Checking server health...');

  if (!resolveSshKey()) {
    printError(`No SSH key found (looked for ~/.ssh/${process.env.DEPLOY_SSH_KEY ?? 'deploy-key'}). Set DEPLOY_SSH_KEY to the key file name.`);
    return;
  }

  try {
    const output = runCommand(
      `${sshBase()} "docker compose -f ${SERVER_REPO_PATH}/docker-compose.yml ps --format '{{.Name}}: {{.Status}}' && curl -s -o /dev/null -w 'gateway:%{http_code} ' http://localhost:3000/healthz && curl -s -o /dev/null -w 'shell:%{http_code}\\n' http://localhost:5173/ && df -h / | tail -1"`,
      { timeout: 60000 }
    );
    console.log(output);
  } catch (error: unknown) {
    printError(error instanceof Error ? error.message : String(error));
  }
}

async function main() {
  printLogo();

  const actions = [
    'Push to GitHub only',
    'Push + Pull + Deploy on server',
    'Pull from server only',
    'Deploy on server only',
    'Check server health + disk usage',
    'Exit',
  ];

  const action = await prompt('What would you like to do?', actions);

  if (action === 'Exit') {
    console.log('\n👋 Goodbye!');
    process.exit(0);
  }

  if (action === 'Push to GitHub only') {
    const hasChanges = await checkGitStatus();
    if (hasChanges) {
      await pushToGitHub();
    }
  } else if (action === 'Push + Pull + Deploy on server') {
    const hasChanges = await checkGitStatus();
    if (hasChanges) {
      await pushToGitHub();
      await pullFromServer();

      console.log('\n🏗️  What would you like to deploy?');
      const buildOptions = [
        'All services',
        'Backend only',
        'Frontend only',
        'Specific services',
      ];

      const buildChoice = await prompt('Select deploy scope:', buildOptions);

      let services: string[] = [];

      if (buildChoice === 'All services') {
        services = [];
      } else if (buildChoice === 'Backend only') {
        services = BACKEND_SERVICES;
      } else if (buildChoice === 'Frontend only') {
        services = FRONTEND_SERVICES;
      } else if (buildChoice === 'Specific services') {
        services = await prompt('Select services to deploy:', ALL_SERVICES, true) as string[];
      }

      await deployOnServer(services);
      await checkServerHealth();
    }
  } else if (action === 'Pull from server only') {
    await pullFromServer();
  } else if (action === 'Deploy on server only') {
    console.log('\n🏗️  What would you like to deploy?');
    const buildOptions = [
      'All services',
      'Backend only',
      'Frontend only',
      'Specific services',
    ];

    const buildChoice = await prompt('Select deploy scope:', buildOptions);

    let services: string[] = [];

    if (buildChoice === 'All services') {
      services = [];
    } else if (buildChoice === 'Backend only') {
      services = BACKEND_SERVICES;
    } else if (buildChoice === 'Frontend only') {
      services = FRONTEND_SERVICES;
    } else if (buildChoice === 'Specific services') {
      services = await prompt('Select services to deploy:', ALL_SERVICES, true) as string[];
    }

    await deployOnServer(services);
    await checkServerHealth();
  } else if (action === 'Check server health + disk usage') {
    await checkServerHealth();
  }
}

main().catch((error) => {
  console.error('\n❌ Deployment failed:', error);
  process.exit(1);
});
