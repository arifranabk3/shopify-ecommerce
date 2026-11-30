import { describe, it } from 'node:test';
import assert from 'node:assert';
import { hashPayload, encrypt, decrypt, slugify } from '@elvora/shared';
import { ApprovalEngine } from '@elvora/approval-engine';

describe('Shared Utilities & Policy Validation', () => {
  it('hashPayload produces deterministic SHA-256 irrespective of key order', () => {
    const objA = { price: 100, sku: 'TEST-1' };
    const objB = { sku: 'TEST-1', price: 100 };
    assert.strictEqual(hashPayload(objA), hashPayload(objB));
  });

  it('encrypt and decrypt roundtrips correctly with AES-256-GCM', () => {
    const key = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
    const text = 'my-shopify-access-token-12345';
    const encrypted = encrypt(text, key);
    const decrypted = decrypt(encrypted, key);
    assert.strictEqual(decrypted, text);
  });

  it('slugify converts titles to url-safe strings', () => {
    assert.strictEqual(slugify('My Brand New Store!'), 'my-brand-new-store');
  });

  it('ApprovalEngine correctly requires approval for sensitive actions', () => {
    assert.strictEqual(ApprovalEngine.isApprovalRequired('PRODUCT_PUBLISH'), true);
    assert.strictEqual(ApprovalEngine.isApprovalRequired('PRICE_CHANGE'), true);
  });

  it('ApprovalEngine strictly blocks prohibited actions without approval', () => {
    assert.throws(() => {
      ApprovalEngine.isApprovalRequired('SPEND_MONEY');
    }, /strictly prohibited/);
  });
});
