import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import prisma from './db.js';

export async function seedDatabase() {
  try {
    const userCount = await prisma.user.count();
    if (userCount > 0) {
      console.log('Database already contains records. Skipping initial seeding.');
      return;
    }

    console.log('Seeding initial data for Stepplify database...');

    // Random and never shown, so nobody can log in to the demo profiles.
    const defaultPassword = await bcrypt.hash(crypto.randomBytes(32).toString('hex'), 10);

    // Create demo users from Kazakh schools and universities
    const usersData = [
      { email: 'aigerim@nis.kz', fullName: 'Айгерим Қайратова', region: 'г. Алматы', district: 'г. Алматы', school: 'НИШ Алматы-Медеу', grade: '11 класс', points: 450, level: 5 },
      { email: 'erlan@kbtu.kz', fullName: 'Ерлан Смагулов', region: 'Павлодарская область', district: 'Павлодарская область', school: 'НИШ города Павлодар', grade: '12 класс', points: 380, level: 4 },
      { email: 'dana@nis.kz', fullName: 'Дана Ахметова', region: 'г. Астана', district: 'г. Астана', school: 'НИШ Астана-Нура', grade: '10 класс', points: 310, level: 4 },
      { email: 'timur@kaznu.kz', fullName: 'Тимур Жаксыбеков', region: 'Восточно-Казахстанская область', district: 'Восточно-Казахстанская область', school: 'НИШ города Усть-Каменогорск', grade: '11 класс', points: 290, level: 3 },
      { email: 'askhat@enu.kz', fullName: 'Асхат Бекенов', region: 'Карагандинская область', district: 'Карагандинская область', school: 'НИШ города Караганда', grade: '12 класс', points: 260, level: 3 },
      { email: 'daniyar@satbayev.kz', fullName: 'Данияр Сериков', region: 'Жамбылская область', district: 'Жамбылская область', school: 'НИШ города Тараз', grade: '10 класс', points: 220, level: 3 },
    ];

    const users = [];
    for (const u of usersData) {
      const createdUser = await prisma.user.create({
        data: {
          ...u,
          passwordHash: defaultPassword,
          pointLogs: {
            create: {
              points: u.points,
              reason: 'Начисление начального рейтинга',
            },
          },
        },
      });
      users.push(createdUser);
    }

    // Note: no demo/sample articles are seeded here on purpose — the
    // article feed and catalog should only ever show what real users
    // actually publish through the app, not placeholder content.

    // Create demo contest winners
    const winnersData = [
      { name: 'Айдана Сапарова', meta: 'НИШ ФМН · 11 класс', destination: 'Бурабай', img: 'https://i.pravatar.cc/300?img=47', quote: 'Не ожидала, что статья про озёра приведёт меня к отдыху на настоящем озере!' },
      { name: 'Нурлан Ахметов', meta: 'КБТУ · 3 курс', destination: 'Түркістан', img: 'https://i.pravatar.cc/300?img=13', quote: 'Опубликовал статью для портфолио — а получил путёвку в Түркістан.' },
      { name: 'Дана Ермекова', meta: 'НИШ ХБН · 10 класс', destination: 'Медеу', img: 'https://i.pravatar.cc/300?img=25', quote: 'Даже не думала, что моё эссе выберут — и вот я еду в горы!' },
      { name: 'Тимур Жаксыбеков', meta: 'КазНУ · 3 курс', destination: 'Щучинск', img: 'https://i.pravatar.cc/300?img=14', quote: 'Регулярно публиковался — и однажды это окупилось поездкой.' },
      { name: 'Асхат Бекенов', meta: 'ЕНУ · 4 курс', destination: 'Шарын', img: 'https://i.pravatar.cc/300?img=51', quote: 'Публикуюсь ради практики, а тут ещё и каньон в подарок.' },
    ];

    for (const w of winnersData) {
      await prisma.winner.create({ data: w });
    }

    console.log('Seeding completed successfully!');
  } catch (err) {
    console.error('Error seeding database:', err);
  }
}
