import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import createHttpError from 'http-errors';
import { hasNul } from '../middlewares/rejectNulCharacters';
import { failure, failureStatus, isForeignKeyViolation, publicErrorMessage } from './errors';
import { containsPattern } from './likePattern';
import { MAX_PAGE, parseLimit, parsePage } from './paginationUtils';

/** An error as Drizzle reports it: the query in the message, the Postgres error as its cause. */
const dbError = (code: string) => Object.assign(new Error('Failed query: select secret from users'), { cause: { code } });

describe('replies about failures', () => {
  it('gives database refusals a client status and never the query', () => {
    for (const [code, status] of [['23505', 409], ['23502', 400], ['22001', 400], ['22021', 400], ['23503', 400], ['42P01', 500]] as const) {
      assert.equal(failureStatus(dbError(code)), status, code);
      assert.doesNotMatch(publicErrorMessage(dbError(code)), /secret|select/);
    }
    assert.ok(isForeignKeyViolation(dbError('23503')));
    assert.ok(!isForeignKeyViolation(dbError('23505')));
  });

  it('keeps messages written for the client and hides the rest', () => {
    assert.equal(publicErrorMessage(createHttpError(404, 'Tour not found')), 'Tour not found');
    assert.equal(publicErrorMessage(new Error('ENOENT /srv/app'), 'Could not save'), 'Could not save');
    assert.equal(failure(new Error('ENOENT /srv/app'), 'Could not save').message, 'Could not save');
  });
});

describe('request values', () => {
  it('turns any page and limit into numbers the database accepts', () => {
    assert.deepEqual(['3', '-5', 'x', '1e30', undefined].map(parsePage), [3, 1, 1, MAX_PAGE, 1]);
    assert.deepEqual(['20', '-5', 'x', '1e30', undefined].map((v) => parseLimit(v)), [20, 1, 10, 100, 10]);
  });

  it('searches for % and _ as ordinary letters', () => {
    assert.equal(containsPattern('50%_a\\b'), '%50\\%\\_a\\\\b%');
    assert.equal(containsPattern('trek'), '%trek%');
  });

  it('finds a NUL character at any depth', () => {
    assert.ok(hasNul({ a: [{ b: 'x\0y' }] }));
    assert.ok(hasNul({ 'k\0': 1 }));
    assert.ok(!hasNul({ a: ['x', null, 3] }));
  });
});
