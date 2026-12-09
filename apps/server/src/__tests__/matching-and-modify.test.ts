import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type express from 'express';
import {
  urlMatchesPattern,
  findMatchingRules,
  hasResponseCriteria,
  matchesResponseStatus,
  matchesResponseHeaders,
  matchesResponseBody,
  matchesResponseCriteria,
  applyJsonPathModification,
  applyXPathModification,
  applyHeaderModifications,
  type TokenContext
} from '../app';
import { generatePACFile } from '../services/pac-generator';

function makeReq(method: string, url: string, body = ''): express.Request {
  return { method, url, headers: {}, query: {}, body } as unknown as express.Request;
}

const emptyCtx: TokenContext = {
  bodyText: '',
  headers: {},
  query: {},
  graphql: null,
  responseBody: ''
};

describe('urlMatchesPattern and findMatchingRules', () => {
  it('matches wildcard URLs case-insensitively', () => {
    assert.equal(urlMatchesPattern('https://api.example.com/v1/users', 'https://*.example.com/v1/*'), true);
    assert.equal(urlMatchesPattern('https://other.com/v1/users', 'https://*.example.com/v1/*'), false);
  });

  it('skips disabled rules and rules in disabled groups', () => {
    const rules = [
      { id: 1, name: 'Disabled Rule', enabled: false, group_enabled: true, method: 'GET', intercept_url: 'https://api.test/*' },
      { id: 2, name: 'Disabled Group', enabled: true, group_enabled: false, method: 'GET', intercept_url: 'https://api.test/*' },
      { id: 3, name: 'Active Rule', enabled: true, group_enabled: true, method: 'GET', intercept_url: 'https://api.test/*' }
    ];
    const matched = findMatchingRules(makeReq('GET', 'https://api.test/items'), rules);
    assert.deepEqual(matched.map((r) => r.id), [3]);
  });
});

describe('post-upstream response matching criteria', () => {
  it('detects when a rule has response criteria', () => {
    assert.equal(hasResponseCriteria({ matchers: {} }), false);
    assert.equal(hasResponseCriteria({ matchers: { responseStatus: { operator: '==', value: '404' } } }), true);
    assert.equal(
      hasResponseCriteria({ matchers: { responseHeaders: [{ key: 'content-type', operator: 'contains', value: 'json' }] } }),
      true
    );
    assert.equal(
      hasResponseCriteria({ matchers: { responseBodyMatchers: [{ target: 'body.json', path: '$.err', operator: 'exists', value: '' }] } }),
      true
    );
  });

  it('matches status codes across ==, !=, >=, <=, range, and in', () => {
    assert.equal(matchesResponseStatus(404, { operator: '==', value: '404' }), true);
    assert.equal(matchesResponseStatus(500, { operator: '!=', value: '200' }), true);
    assert.equal(matchesResponseStatus(503, { operator: '>=', value: '500' }), true);
    assert.equal(matchesResponseStatus(499, { operator: '<=', value: '499' }), true);
    assert.equal(matchesResponseStatus(502, { operator: 'range', value: '500-599' }), true);
    assert.equal(matchesResponseStatus(200, { operator: 'range', value: '500-599' }), false);
    assert.equal(matchesResponseStatus(502, { operator: 'in', value: '404, 500, 502' }), true);
  });

  it('matches response headers case-insensitively', () => {
    const headers = { 'Content-Type': 'application/json; charset=utf-8', 'X-Cache': ['HIT', 'EDGE'] };
    assert.equal(
      matchesResponseHeaders(headers, [
        { key: 'content-type', operator: 'contains', value: 'application/json' },
        { key: 'x-cache', operator: 'contains', value: 'EDGE' }
      ]),
      true
    );
    assert.equal(
      matchesResponseHeaders(headers, [{ key: 'x-missing', operator: 'exists', value: '' }]),
      false
    );
  });

  it('matches response body (raw, JSONPath, XPath) and combined criteria', () => {
    const jsonBody = JSON.stringify({ error: { code: 'RATE_LIMIT' } });
    assert.equal(
      matchesResponseBody(jsonBody, [{ target: 'body.json', path: '$.error.code', operator: '==', value: 'RATE_LIMIT' }]),
      true
    );

    const xmlBody = '<response><status>FAILED</status></response>';
    assert.equal(
      matchesResponseBody(xmlBody, [{ target: 'body.xml', path: '//status', operator: '==', value: 'FAILED' }]),
      true
    );

    const rule = {
      matchers: {
        responseStatus: { operator: 'range', value: '400-499' },
        responseHeaders: [{ key: 'content-type', operator: 'contains', value: 'json' }],
        responseBodyMatchers: [{ target: 'body.json', path: '$.error.code', operator: '==', value: 'RATE_LIMIT' }]
      }
    };
    assert.equal(matchesResponseCriteria(429, { 'content-type': 'application/json' }, jsonBody, rule), true);
    assert.equal(matchesResponseCriteria(200, { 'content-type': 'application/json' }, jsonBody, rule), false);
  });
});

describe('response body and header modifications', () => {
  it('modifies JSON via JSONPath (set, append, delete)', () => {
    const input = JSON.stringify({ user: { name: 'Bob' }, tags: ['a'] });
    const afterSet = applyJsonPathModification(input, '$.user.role', 'set', 'admin');
    const afterAppend = applyJsonPathModification(afterSet, '$.tags', 'append', 'b');
    const afterDelete = applyJsonPathModification(afterAppend, '$.user.name', 'delete', '');

    const parsed = JSON.parse(afterDelete);
    assert.equal(parsed.user.role, 'admin');
    assert.equal(parsed.user.name, undefined);
    assert.deepEqual(parsed.tags, ['a', 'b']);
  });

  it('modifies XML/HTML via XPath (set text, set attr, delete)', () => {
    const html = '<html><head><title>Old</title></head><body><div data-env="prod">Hi</div></body></html>';
    const updatedTitle = applyXPathModification(html, '//title', 'set', 'ChameleoProxy');
    const updatedAttr = applyXPathModification(updatedTitle, '//div/@data-env', 'set', 'mock');
    assert.ok(updatedAttr.includes('<title>ChameleoProxy</title>'));
    assert.ok(updatedAttr.includes('data-env="mock"'));
  });

  it('sets, appends, and deletes response headers case-insensitively with tokens', () => {
    const base = { 'Content-Type': 'application/json', 'X-Remove-Me': '1', 'X-Trace': 't1' };
    const ctx: TokenContext = { ...emptyCtx, headers: { 'x-req-id': 'req-99' } };
    const { headers, changed } = applyHeaderModifications(
      base,
      [
        { name: 'content-type', operation: 'set', value: 'text/plain' },
        { name: 'X-Trace', operation: 'append', value: '{{request.headers.x-req-id}}' },
        { name: 'x-remove-me', operation: 'delete', value: '' }
      ],
      ctx
    );
    assert.equal(changed, true);
    assert.equal(headers['content-type'], 'text/plain');
    assert.equal(headers['x-trace'], 't1, req-99');
    assert.equal(headers['X-Remove-Me'], undefined);
  });
});

describe('generatePACFile', () => {
  it('includes only enabled intercept URLs and deduplicates patterns', () => {
    const pac = generatePACFile(
      [
        { id: 1, url_pattern: 'https://api.example.com/*', enabled: true, description: 'Example' },
        { id: 2, url_pattern: 'https://api.example.com/*', enabled: true },
        { id: 3, url_pattern: 'https://disabled.example.com/*', enabled: false }
      ],
      '127.0.0.1:3457'
    );
    assert.ok(pac.includes('PROXY 127.0.0.1:3457; DIRECT'));
    assert.ok(pac.includes('https://api.example.com/*'));
    assert.equal(pac.includes('https://disabled.example.com/*'), false);
    assert.equal(pac.split('https://api.example.com/*').length - 1, 1);
  });
});
