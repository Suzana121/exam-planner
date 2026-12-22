import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { buildDocx, buildPdf, paragraph, table } from '../test/documents.js';
import { signUpGuardian } from '../test/family.js';
import { createTestServices } from '../test/services.js';

let app: ReturnType<typeof createApp>;

beforeEach(() => {
  app = createApp(createTestServices());
});

type Agent = Awaited<ReturnType<typeof signUpGuardian>>['agent'];

async function examOf(agent: Agent, learnerId?: string) {
  const { body } = await agent
    .post('/api/exams')
    .send({ title: 'ביולוגיה', examDate: '2027-01-05', dailyMinutes: 15, learnerId })
    .expect(201);
  return `/api/exams/${body.exam.id}`;
}

const notes = () =>
  buildDocx([
    paragraph('סיכום', 'Heading1'),
    paragraph([{ text: 'מיטוכונדריה', bold: true }, { text: ' – תחנת הכוח של התא' }]),
    table([
      ['מושג', 'הגדרה'],
      ['ריבוזום', 'אברון שמייצר חלבונים'],
    ]),
  ]);

const analyze = (agent: Agent, exam: string, file: Buffer, name: string) =>
  agent.post(`${exam}/documents/analyze`).attach('file', file, name);

describe('POST /api/exams/:id/documents/analyze', () => {
  it('answers with the text and the suggested cards, saving nothing', async () => {
    const { agent } = await signUpGuardian(app);
    const exam = await examOf(agent);

    const res = await analyze(agent, exam, notes(), 'סיכום.docx').expect(200);

    expect(res.body.blocks.map((b: { kind: string }) => b.kind)).toEqual([
      'heading',
      'paragraph',
      'tableRow',
      'tableRow',
    ]);
    expect(res.body.suggestions).toEqual([
      {
        id: 's1',
        front: 'מיטוכונדריה',
        back: 'תחנת הכוח של התא',
        rule: 'boldTerm',
        confidence: 'high',
        blockId: 'b2',
      },
      expect.objectContaining({ front: 'ריבוזום', rule: 'table', blockId: 'b4' }),
    ]);
    expect(res.body.warnings).toEqual([]);
    expect((await agent.get(`${exam}/cards`)).body.cards).toEqual([]);
  });

  it('reads a Hebrew PDF and gives page numbers', async () => {
    const { agent } = await signUpGuardian(app);
    const exam = await examOf(agent);
    const pdf = await buildPdf([[{ text: 'פוטוסינתזה: תהליך שבו צמחים הופכים אור לאנרגיה' }]]);

    const res = await analyze(agent, exam, pdf, 'summary.pdf').expect(200);

    expect(res.body.suggestions).toMatchObject([
      { front: 'פוטוסינתזה', back: 'תהליך שבו צמחים הופכים אור לאנרגיה', page: 1 },
    ]);
  });

  it('leaves out cards the exam already has, and says so', async () => {
    const { agent } = await signUpGuardian(app);
    const exam = await examOf(agent);
    await agent.post(`${exam}/cards`).send({ front: 'ריבוזום', back: 'אברון שמייצר חלבונים' });

    const res = await analyze(agent, exam, notes(), 'a.docx').expect(200);

    expect(res.body.suggestions.map((s: { front: string }) => s.front)).toEqual(['מיטוכונדריה']);
    expect(res.body.warnings).toEqual(['הגדרה אחת כבר קיימת במבחן, ולכן לא הוצעה שוב.']);
  });

  it('lets a guardian analyze for a child, and keeps another family out before reading', async () => {
    const guardian = await signUpGuardian(app);
    const child = await guardian.addChild('נועה');
    const childExam = await examOf(guardian.agent, child.id);
    const stranger = await signUpGuardian(app);

    await analyze(guardian.agent, childExam, notes(), 'a.docx').expect(200);
    await analyze(child.agent, childExam, notes(), 'a.docx').expect(200);
    const res = await analyze(stranger.agent, childExam, notes(), 'a.docx').expect(404);

    expect(res.body.error).toMatch(/המבחן הזה לא נמצא/);
  });

  it('needs a signed-in user', async () => {
    const { agent } = await signUpGuardian(app);
    const exam = await examOf(agent);
    await agent.post('/api/auth/logout');

    await analyze(agent, exam, notes(), 'a.docx').expect(401);
  });

  it.each([
    [
      'an old .doc',
      Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]),
      'old.doc',
      400,
      /‎.doc‎ ישנים/,
    ],
    ['a spreadsheet', Buffer.from('a,b'), 'cards.csv', 400, /רק קובץ PDF או Word/],
    ['a file over 10 MB', Buffer.alloc(10 * 1024 * 1024 + 1), 'big.pdf', 413, /גדול מ-10MB/],
  ])('refuses %s with a Hebrew hint', async (_name, file, name, status, message) => {
    const { agent } = await signUpGuardian(app);
    const exam = await examOf(agent);

    const res = await analyze(agent, exam, file, name);

    expect(res.status).toBe(status);
    expect(res.body.error).toMatch(message);
  });

  it('refuses a request without a file, or one that is not an upload', async () => {
    const { agent } = await signUpGuardian(app);
    const exam = await examOf(agent);

    const empty = await agent.post(`${exam}/documents/analyze`).field('note', 'x');
    const json = await agent.post(`${exam}/documents/analyze`).send({ file: 'x' });

    expect(empty.status).toBe(400);
    expect(json.status).toBe(415);
    expect(json.body.error).toMatch(/שלחו קובץ PDF או Word/);
  });

  it('limits analyses per user', async () => {
    const services = createTestServices();
    services.documents.rateLimit = { windowMs: 60_000, limit: 1 };
    const limited = createApp(services);
    const { agent } = await signUpGuardian(limited);
    const exam = await examOf(agent);

    await analyze(agent, exam, notes(), 'a.docx').expect(200);
    const res = await analyze(agent, exam, notes(), 'a.docx').expect(429);

    expect(res.body.error).toMatch(/חכו כמה דקות/);
  });
});
