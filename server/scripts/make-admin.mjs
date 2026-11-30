// Usage: npm run make-admin -- someone@example.com
import prisma from '../src/db.js';

const email = process.argv[2];
if (!email) throw new Error('Usage: npm run make-admin -- <email>');
const { count } = await prisma.user.updateMany({ where: { email }, data: { role: 'admin' } });
console.log(count ? 'Done: this account is now an admin.' : 'No account with that email. Register on the site first.');
await prisma.$disconnect();
