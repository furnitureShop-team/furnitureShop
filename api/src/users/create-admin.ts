import { existsSync } from 'node:fs';
import { loadEnvFile, stdin, stdout } from 'node:process';
import { Prisma, PrismaClient, Role } from '@prisma/client';
import bcrypt from 'bcrypt';

if (existsSync('.env')) loadEnvFile('.env');

function readPassword(): Promise<string> {
  if (!stdin.isTTY || typeof stdin.setRawMode !== 'function') {
    throw new Error('Run this command from an interactive terminal');
  }

  return new Promise((resolve, reject) => {
    let password = '';
    stdout.write('Admin password (input hidden): ');
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding('utf8');

    const finish = (error?: Error) => {
      stdin.setRawMode(false);
      stdin.pause();
      stdin.removeListener('data', onData);
      stdout.write('\n');
      if (error) reject(error);
      else resolve(password);
    };

    const onData = (chunk: string) => {
      for (const character of chunk) {
        if (character === '\u0003') return finish(new Error('Cancelled'));
        if (character === '\r' || character === '\n') return finish();
        if (character === '\u007f' || character === '\b') {
          password = password.slice(0, -1);
        } else if (character >= ' ') {
          password += character;
        }
      }
    };

    stdin.on('data', onData);
  });
}

const prisma = new PrismaClient();

try {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const username = process.env.ADMIN_USERNAME?.trim();
  const password = await readPassword();
  const saltRounds = Number(process.env.BCRYPT_SALT_ROUNDS || 12);

  if (!email || !/^\S+@\S+\.\S+$/.test(email)) {
    throw new Error('Set a valid ADMIN_EMAIL environment variable');
  }
  if (!username || username.length < 3 || username.length > 64) {
    throw new Error(
      'Set ADMIN_USERNAME to a value between 3 and 64 characters',
    );
  }
  if (
    Buffer.byteLength(password, 'utf8') < 8 ||
    Buffer.byteLength(password, 'utf8') > 72
  ) {
    throw new Error('Password must be between 8 and 72 bytes');
  }
  if (!Number.isInteger(saltRounds) || saltRounds < 10 || saltRounds > 15) {
    throw new Error('BCRYPT_SALT_ROUNDS must be an integer between 10 and 15');
  }

  const passwordHash = await bcrypt.hash(password, saltRounds);
  await prisma.$transaction(
    async (transaction) => {
      const existingAdmin = await transaction.user.findFirst({
        where: { role: Role.ADMIN },
        select: { id: true },
      });
      if (existingAdmin) {
        throw new Error(
          'An administrator already exists; refusing to create another',
        );
      }

      await transaction.user.create({
        data: { email, username, password: passwordHash, role: Role.ADMIN },
        select: { id: true },
      });
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
  );
  stdout.write('Administrator account created.\n');
} catch (error) {
  stdout.write(
    `${error instanceof Error ? error.message : 'Administrator creation failed'}\n`,
  );
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
