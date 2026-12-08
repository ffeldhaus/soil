import { createHash } from 'node:crypto';
import { expect } from 'chai';
import * as sinon from 'sinon';
import { db, internalSubmitFeedback, setGenAiClientForTests } from './index';
import { mailService } from './mail.service';
import { resetRateLimitStore } from './research.service';

describe('Feedback Idempotent Ratings & Notifications', () => {
  let sandbox: sinon.SinonSandbox;
  let feedbackStore: Map<string, Record<string, any>>;
  let autoIdCounter: number;
  let generateContentStub: sinon.SinonStub;
  let sendEmailStub: sinon.SinonStub;

  beforeEach(() => {
    sandbox = sinon.createSandbox();
    resetRateLimitStore();
    feedbackStore = new Map();
    autoIdCounter = 0;

    generateContentStub = sandbox.stub().resolves({
      candidates: [
        {
          content: {
            parts: [
              {
                text: JSON.stringify({
                  summary: 'Positives Feedback zur Mechanik',
                  suggestedActions: ['Beibehalten'],
                  sentiment: 'positive',
                }),
              },
            ],
          },
        },
      ],
    });
    setGenAiClientForTests({
      models: { generateContent: generateContentStub },
    } as any);

    const collectionStub = sandbox.stub(db, 'collection');
    collectionStub.withArgs('feedback').returns({
      doc: sandbox.stub().callsFake((id?: string) => {
        const docId = id || `auto-fb-${++autoIdCounter}`;
        return {
          id: docId,
          get: sandbox.stub().callsFake(async () => {
            const existing = feedbackStore.get(docId);
            return {
              exists: Boolean(existing),
              data: () => (existing ? { ...existing } : undefined),
            };
          }),
          set: sandbox.stub().callsFake(async (data: Record<string, any>, options?: { merge?: boolean }) => {
            if (options?.merge && feedbackStore.has(docId)) {
              feedbackStore.set(docId, { ...feedbackStore.get(docId), ...data });
            } else {
              feedbackStore.set(docId, { ...data });
            }
          }),
          update: sandbox.stub().callsFake(async (data: Record<string, any>) => {
            feedbackStore.set(docId, { ...(feedbackStore.get(docId) || {}), ...data });
          }),
        };
      }),
    } as any);

    collectionStub.withArgs('users').returns({
      where: sandbox.stub().returns({
        get: sandbox.stub().resolves({ docs: [] }),
      }),
    } as any);

    sendEmailStub = sandbox.stub(mailService, 'sendEmail').resolves();
  });

  afterEach(() => {
    setGenAiClientForTests(null);
    sandbox.restore();
    resetRateLimitStore();
  });

  it('creates a deterministic rating_<hash> doc silently for star-only ratings without Gemini or email', async () => {
    const token = '550e8400-e29b-41d4-a716-446655440000';
    const expectedId = `rating_${createHash('sha256').update(token).digest('hex').slice(0, 24)}`;

    const res = await internalSubmitFeedback({
      category: 'other',
      rating: 4,
      comment: '',
      ratingToken: token,
    });

    expect(res).to.deep.equal({ success: true, id: expectedId, updated: false });
    expect(feedbackStore.size).to.equal(1);
    const saved = feedbackStore.get(expectedId);
    expect(saved?.id).to.equal(expectedId);
    expect(saved?.rating).to.equal(4);
    expect(saved?.comment).to.equal('');
    expect(saved?.status).to.equal('new');
    expect(saved?.adminNotified).to.be.undefined;
    expect(generateContentStub.called).to.be.false;
    expect(sendEmailStub.called).to.be.false;
  });

  it('overwrites rating in place for the same ratingToken while preserving createdAt and avoiding duplicates', async () => {
    const token = 'token_abcdef1234567890_session';
    const first = await internalSubmitFeedback({
      category: 'other',
      rating: 3,
      comment: '',
      ratingToken: token,
    });
    const firstCreatedAt = feedbackStore.get(first.id!)?.createdAt;

    const second = await internalSubmitFeedback({
      category: 'other',
      rating: 5,
      comment: '',
      ratingToken: token,
    });

    expect(second.id).to.equal(first.id);
    expect(second.updated).to.be.true;
    expect(feedbackStore.size).to.equal(1);
    const saved = feedbackStore.get(first.id!);
    expect(saved?.rating).to.equal(5);
    expect(saved?.createdAt).to.equal(firstCreatedAt);
    expect(generateContentStub.called).to.be.false;
    expect(sendEmailStub.called).to.be.false;
  });

  it('enriches the same doc with comment/email, runs Gemini, notifies admins once, and does not re-notify on later star edits', async () => {
    const token = 'a1b2c3d4-e5f6-7890-abcd-ef1234567890';

    const step1 = await internalSubmitFeedback({
      category: 'other',
      rating: 4,
      comment: '',
      ratingToken: token,
    });
    expect(sendEmailStub.called).to.be.false;
    expect(generateContentStub.called).to.be.false;

    const step2 = await internalSubmitFeedback({
      category: 'mechanics',
      rating: 4,
      comment: 'Super Fruchtfolge-Simulation!',
      email: 'lehrkraft@schule.de',
      ratingToken: token,
    });
    expect(step2.id).to.equal(step1.id);
    expect(step2.updated).to.be.true;
    expect(feedbackStore.size).to.equal(1);
    expect(generateContentStub.calledOnce).to.be.true;
    expect(sendEmailStub.calledOnce).to.be.true;
    expect(sendEmailStub.firstCall.args[0].text).to.contain('Super Fruchtfolge-Simulation!');
    expect(sendEmailStub.firstCall.args[0].text).to.contain('lehrkraft@schule.de');

    const savedAfterComment = feedbackStore.get(step1.id!);
    expect(savedAfterComment?.adminNotified).to.be.true;
    expect(savedAfterComment?.aiAnalysis?.sentiment).to.equal('positive');

    // Subsequent star change with empty comment preserves comment, email, aiAnalysis, and does NOT re-send email or Gemini
    const step3 = await internalSubmitFeedback({
      category: 'mechanics',
      rating: 5,
      comment: '',
      ratingToken: token,
    });
    expect(step3.id).to.equal(step1.id);
    expect(step3.updated).to.be.true;
    expect(feedbackStore.size).to.equal(1);
    expect(generateContentStub.calledOnce).to.be.true;
    expect(sendEmailStub.calledOnce).to.be.true;

    const finalDoc = feedbackStore.get(step1.id!);
    expect(finalDoc?.rating).to.equal(5);
    expect(finalDoc?.comment).to.equal('Super Fruchtfolge-Simulation!');
    expect(finalDoc?.userEmail).to.equal('lehrkraft@schule.de');
    expect(finalDoc?.aiAnalysis?.sentiment).to.equal('positive');
    expect(finalDoc?.adminNotified).to.be.true;
  });

  it('allows classroom NAT bursts up to 60 feedback requests per minute from one IP and blocks the 61st', async () => {
    const rawRequest = { ip: '203.0.113.77' };
    for (let i = 0; i < 60; i++) {
      const res = await internalSubmitFeedback(
        {
          category: 'other',
          rating: 5,
          comment: '',
          ratingToken: `classroom_student_token_${String(i).padStart(4, '0')}`,
        },
        undefined,
        rawRequest,
      );
      expect(res.success).to.be.true;
    }

    try {
      await internalSubmitFeedback(
        {
          category: 'other',
          rating: 5,
          comment: '',
          ratingToken: 'classroom_student_token_0060',
        },
        undefined,
        rawRequest,
      );
      expect.fail('Expected 61st request from same IP to throw resource-exhausted');
    } catch (err: any) {
      expect(err.code).to.equal('resource-exhausted');
    }
  });
});
