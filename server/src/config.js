import dotenv from 'dotenv';

// ES modules are evaluated before the importing file's own code runs, so the
// environment is loaded here, by the module everything else imports.
dotenv.config();

export const isVercel = Boolean(process.env.VERCEL);

// This value was once committed to the public repository, so it must never
// be accepted: anyone could use it to sign a token for any account.
const LEAKED_JWT_SECRET = 'stepplify_secret_jwt_key_2026';

export const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET || JWT_SECRET === LEAKED_JWT_SECRET || JWT_SECRET.length < 32) {
  throw new Error('Set JWT_SECRET to a private random value of at least 32 characters (see server/.env.example).');
}
