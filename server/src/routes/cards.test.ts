import * as XLSX from 'xlsx';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { signUpGuardian } from '../test/family.js';
import { createTestServices } from '../test/services.js';

let app: ReturnType<typeof createApp>;

beforeEach(() => {
  app = createApp(createTestServices());
});

async function examOf(agent: Awaited<ReturnType<typeof signUpGuardian>>['agent']) {
  const { body } = await agent
    .post('/api/exams')
    .send({ title: 'אנגלית', examDate: '2027-01-05', dailyMinutes: 15 })
    .expect(201);
  return `/api/exams/${body.exam.id}`;
}

describe('/api/exams/:id/cards', () => {
  it('adds, lists in order, edits and deletes cards, trimming both sides', async () => {
    const { agent } = await signUpGuardian(app);
    const exam = await examOf(agent);

    const first = await agent.post(`${exam}/cards`).send({ front: ' dog ', back: ' כלב ' });
    await agent.post(`${exam}/cards`).send({ front: 'cat', back: 'חתול' }).expect(201);
    const edited = await agent
      .patch(`${exam}/cards/${first.body.card.id}`)
      .send({ back: 'כלב (זכר)' })
      .expect(200);

    expect(first.status).toBe(201);
    expect(first.body.card).toEqual({ id: expect.any(String), front: 'dog', back: 'כלב' });
    expect(edited.body.card.back).toBe('כלב (זכר)');
    expect(
      (await agent.get(`${exam}/cards`)).body.cards.map((c: { front: string }) => c.front),
    ).toEqual(['dog', 'cat']);

    await agent.delete(`${exam}/cards/${first.body.card.id}`).expect(204);
    await agent.delete(`${exam}/cards/${first.body.card.id}`).expect(404);
    expect((await agent.get(`${exam}/cards`)).body.cards).toHaveLength(1);
  });

  it.each([
    [{ front: '', back: 'כלב' }, /חסר מושג/],
    [{ front: 'dog', back: '   ' }, /חסרה הגדרה/],
    [{ front: 'א'.repeat(501), back: 'x' }, /המושג ארוך מדי/],
    [{ front: 'x', back: 'א'.repeat(501) }, /ההגדרה ארוכה מדי/],
  ])('rejects %j', async (card, message) => {
    const { agent } = await signUpGuardian(app);
    const exam = await examOf(agent);

    const res = await agent.post(`${exam}/cards`).send(card);

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(message);
  });

  it('does not reach a card through another exam', async () => {
    const { agent } = await signUpGuardian(app);
    const english = await examOf(agent);
    const other = await examOf(agent);
    const { body } = await agent.post(`${english}/cards`).send({ front: 'dog', back: 'כלב' });

    await agent.patch(`${other}/cards/${body.card.id}`).send({ back: 'x' }).expect(404);
    await agent.delete(`${other}/cards/${body.card.id}`).expect(404);
  });

  it('keeps cards of another family’s exam out of reach', async () => {
    const owner = await signUpGuardian(app);
    const stranger = await signUpGuardian(app);
    const exam = await examOf(owner.agent);
    const { body } = await owner.agent.post(`${exam}/cards`).send({ front: 'dog', back: 'כלב' });

    await stranger.agent.get(`${exam}/cards`).expect(404);
    await stranger.agent.post(`${exam}/cards`).send({ front: 'x', back: 'y' }).expect(404);
    await stranger.agent.patch(`${exam}/cards/${body.card.id}`).send({ back: 'x' }).expect(404);
    await stranger.agent.delete(`${exam}/cards/${body.card.id}`).expect(404);
  });
});

describe('POST /api/exams/:id/cards/import', () => {
  it('previews pasted text on a dry run without saving anything', async () => {
    const { agent } = await signUpGuardian(app);
    const exam = await examOf(agent);
    await agent.post(`${exam}/cards`).send({ front: 'dog', back: 'כלב' });

    const res = await agent
      .post(`${exam}/cards/import?dryRun=true`)
      .send({ text: 'dog – כלב\ncat – חתול\n\nbird\n' })
      .expect(200);

    expect(res.body).toEqual({
      cards: [{ row: 2, front: 'cat', back: 'חתול' }],
      errors: [{ row: 4, message: 'שורה 4: חסרה הגדרה' }],
      duplicates: [{ row: 1, message: 'שורה 1: הכרטיסייה כבר קיימת' }],
    });
    expect((await agent.get(`${exam}/cards`)).body.cards).toHaveLength(1);
  });

  it('saves the valid rows and answers how many were added', async () => {
    const { agent } = await signUpGuardian(app);
    const exam = await examOf(agent);

    const res = await agent
      .post(`${exam}/cards/import`)
      .send({ text: 'dog – כלב\ncat\tחתול\nbird' })
      .expect(201);

    expect(res.body).toMatchObject({ added: 2, errors: [{ row: 3 }] });
    expect(
      (await agent.get(`${exam}/cards`)).body.cards.map((c: { back: string }) => c.back),
    ).toEqual(['כלב', 'חתול']);
    expect((await agent.get('/api/exams')).body.exams[0].cardCount).toBe(2);
  });

  it('accepts a pasted list larger than the 10 kB limit of other routes', async () => {
    const { agent } = await signUpGuardian(app);
    const exam = await examOf(agent);
    const text = Array.from({ length: 1_500 }, (_, i) => `מילה ${i} – הגדרה ${i}`).join('\n');

    const res = await agent.post(`${exam}/cards/import`).send({ text }).expect(201);

    expect(res.body.added).toBe(1_500);
  });

  it('reads an uploaded CSV with a byte-order mark', async () => {
    const { agent } = await signUpGuardian(app);
    const exam = await examOf(agent);
    const csv = Buffer.from('\uFEFFמושג,הגדרה\ndog,כלב\n', 'utf8');

    const res = await agent
      .post(`${exam}/cards/import?dryRun=true`)
      .attach('file', csv, 'words.csv')
      .expect(200);

    expect(res.body.cards).toEqual([{ row: 2, front: 'dog', back: 'כלב' }]);
  });

  it('reads an uploaded XLSX and saves it', async () => {
    const { agent } = await signUpGuardian(app);
    const exam = await examOf(agent);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([['שבע כפול שמונה', 56]]));
    const xlsx = XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' }) as Buffer;

    const res = await agent
      .post(`${exam}/cards/import`)
      .attach('file', xlsx, 'כפל.xlsx')
      .expect(201);

    expect(res.body.added).toBe(1);
    expect((await agent.get(`${exam}/cards`)).body.cards[0]).toMatchObject({ back: '56' });
  });

  it.each([
    [
      'a file of the wrong type',
      (a: ReturnType<typeof upload>) => a.attach('file', Buffer.from('%PDF'), 'x.pdf'),
      400,
      /רק קובץ CSV/,
    ],
    [
      'a file over 1 MB',
      (a: ReturnType<typeof upload>) =>
        a.attach('file', Buffer.alloc(1024 * 1024 + 1, 'a'), 'x.csv'),
      413,
      /גדול מ-1MB/,
    ],
    [
      'two files',
      (a: ReturnType<typeof upload>) =>
        a.attach('file', Buffer.from('a,b'), 'a.csv').attach('file', Buffer.from('a,b'), 'b.csv'),
      400,
      /קובץ אחד/,
    ],
    [
      'a form without a file',
      (a: ReturnType<typeof upload>) => a.field('note', 'x'),
      400,
      /קובץ אחד/,
    ],
    [
      'a broken form',
      (a: ReturnType<typeof upload>) =>
        a
          .set('Content-Type', 'multipart/form-data; boundary=x')
          .send('--x\r\nContent-Disposition: form-data; name="file"; filename="a.csv"\r\n\r\nab'),
      400,
      /לא הגיע בשלמותו/,
    ],
    [
      'plain text',
      (a: ReturnType<typeof upload>) => a.set('Content-Type', 'text/plain').send('dog – כלב'),
      415,
      /קובץ או טקסט/,
    ],
    [
      'an empty paste',
      (a: ReturnType<typeof upload>) => a.send({ text: '  \n ' }),
      400,
      /לא הודבק טקסט/,
    ],
  ])('refuses %s with a Hebrew hint', async (_name, send, status, message) => {
    const { agent } = await signUpGuardian(app);
    const exam = await examOf(agent);

    const res = await send(upload(agent, exam));

    expect(res.status).toBe(status);
    expect(res.body.error).toMatch(message);
  });

  it('refuses more than 2,000 rows', async () => {
    const { agent } = await signUpGuardian(app);
    const exam = await examOf(agent);
    const text = Array.from({ length: 2_001 }, (_, i) => `${i}-x`).join('\n');

    const res = await agent.post(`${exam}/cards/import?dryRun=true`).send({ text });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/יותר מ-2,000 שורות/);
  });

  it('saves chosen cards sent as JSON, skipping ones the exam has', async () => {
    const { agent } = await signUpGuardian(app);
    const exam = await examOf(agent);
    await agent.post(`${exam}/cards`).send({ front: 'תא', back: 'יחידת החיים' });
    const cards = [
      { front: ' תא ', back: 'יחידת החיים' },
      { front: 'גן', back: 'קטע של DNA' },
      { front: 'גן', back: 'קטע של DNA' },
    ];

    const preview = await agent
      .post(`${exam}/cards/import?dryRun=true`)
      .send({ cards })
      .expect(200);
    const saved = await agent.post(`${exam}/cards/import`).send({ cards }).expect(201);

    expect(preview.body.cards).toEqual([{ row: 2, front: 'גן', back: 'קטע של DNA' }]);
    expect(saved.body).toMatchObject({ added: 1, duplicates: [{ row: 1 }, { row: 3 }] });
    expect((await agent.get(`${exam}/cards`)).body.cards).toHaveLength(2);
  });

  it.each([
    ['no cards', { cards: [] }, /לא נבחרו כרטיסיות/],
    ['an empty side', { cards: [{ front: 'תא', back: '  ' }] }, /חסרה הגדרה/],
    ['a side too long', { cards: [{ front: 'תא', back: 'א'.repeat(501) }] }, /ארוכה מדי/],
    ['not a list', { cards: 'תא' }, /לא נבחרו כרטיסיות/],
    [
      'more than 2,000',
      { cards: Array.from({ length: 2_001 }, (_, i) => ({ front: `${i}`, back: 'x' })) },
      /יותר מ-2,000/,
    ],
  ])('refuses JSON cards with %s', async (_name, body, message) => {
    const { agent } = await signUpGuardian(app);
    const exam = await examOf(agent);

    const res = await agent.post(`${exam}/cards/import`).send(body).expect(400);

    expect(res.body.error).toMatch(message);
  });

  it('keeps another family out', async () => {
    const owner = await signUpGuardian(app);
    const stranger = await signUpGuardian(app);
    const exam = await examOf(owner.agent);

    await stranger.agent.post(`${exam}/cards/import`).send({ text: 'a – b' }).expect(404);
    expect((await owner.agent.get(`${exam}/cards`)).body.cards).toEqual([]);
  });
});

function upload(agent: Awaited<ReturnType<typeof signUpGuardian>>['agent'], exam: string) {
  return agent.post(`${exam}/cards/import`);
}
