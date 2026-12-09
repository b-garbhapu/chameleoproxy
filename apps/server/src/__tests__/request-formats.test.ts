import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type express from 'express';
import {
  findMatchingRules,
  matchesResponseBody,
  applyJsonPathModification,
  applyXPathModification
} from '../app';

function makeReq(overrides: Partial<express.Request> = {}): express.Request {
  return {
    method: 'POST',
    url: 'https://api.example.com/v1/orders?env=prod&debug=1',
    headers: {},
    query: { env: 'prod', debug: '1' },
    body: '',
    ...overrides
  } as unknown as express.Request;
}

describe('request-phase matching for headers, query, JSON, XML, and HTML', () => {
  it('matches request headers case-insensitively', () => {
    const req = makeReq({
      headers: { 'x-api-key': 'secret-123', 'content-type': 'application/json' }
    });
    const matchingRule = {
      id: 1,
      name: 'Header Match',
      enabled: true,
      method: 'POST',
      intercept_url: 'https://api.example.com/*',
      matchers: {
        headers: [
          { key: 'X-Api-Key', operator: '==', value: 'secret-123' },
          { key: 'content-type', operator: 'contains', value: 'json' }
        ]
      }
    };
    const nonMatchingRule = {
      id: 2,
      name: 'Header Mismatch',
      enabled: true,
      method: 'POST',
      intercept_url: 'https://api.example.com/*',
      matchers: {
        headers: [{ key: 'X-Api-Key', operator: '==', value: 'wrong-key' }]
      }
    };

    const matched = findMatchingRules(req, [matchingRule, nonMatchingRule]);
    assert.deepEqual(matched.map((r) => r.id), [1]);
  });

  it('matches request queryParams and raw queryStrings', () => {
    const req = makeReq({
      url: 'https://api.example.com/v1/orders?env=prod&debug=1',
      query: { env: 'prod', debug: '1' }
    });
    const matchingRule = {
      id: 10,
      name: 'Query Match',
      enabled: true,
      method: 'POST',
      intercept_url: 'https://api.example.com/*',
      matchers: {
        queryParams: [{ key: 'env', operator: '==', value: 'prod' }],
        queryStrings: [{ operator: 'contains', value: 'debug=1' }]
      }
    };
    const nonMatchingRule = {
      id: 11,
      name: 'Query Mismatch',
      enabled: true,
      method: 'POST',
      intercept_url: 'https://api.example.com/*',
      matchers: {
        queryParams: [{ key: 'env', operator: '==', value: 'staging' }]
      }
    };

    const matched = findMatchingRules(req, [matchingRule, nonMatchingRule]);
    assert.deepEqual(matched.map((r) => r.id), [10]);
  });

  it('matches JSON request bodies via JSONPath bodyMatchers', () => {
    const req = makeReq({
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ order: { total: 150, currency: 'USD' }, items: [{ sku: 'PRO-1' }] })
    });
    const matchingRule = {
      id: 20,
      name: 'JSON Body Match',
      enabled: true,
      method: 'POST',
      intercept_url: 'https://api.example.com/*',
      matchers: {
        bodyMatchers: [
          { target: 'body.json', path: '$.order.currency', operator: '==', value: 'USD' },
          { target: 'body.json', path: '$.items[0].sku', operator: 'startsWith', value: 'PRO-' }
        ]
      }
    };
    const nonMatchingRule = {
      id: 21,
      name: 'JSON Body Mismatch',
      enabled: true,
      method: 'POST',
      intercept_url: 'https://api.example.com/*',
      matchers: {
        bodyMatchers: [{ target: 'body.json', path: '$.order.currency', operator: '==', value: 'EUR' }]
      }
    };

    const matched = findMatchingRules(req, [matchingRule, nonMatchingRule]);
    assert.deepEqual(matched.map((r) => r.id), [20]);
  });

  it('matches XML request bodies via XPath bodyMatchers', () => {
    const req = makeReq({
      headers: { 'content-type': 'application/xml' },
      body: '<soap:Envelope><soap:Body><GetPrice item="widget"><Currency>USD</Currency></GetPrice></soap:Body></soap:Envelope>'
    });
    const matchingRule = {
      id: 30,
      name: 'XML Body Match',
      enabled: true,
      method: 'POST',
      intercept_url: 'https://api.example.com/*',
      matchers: {
        bodyMatchers: [
          { target: 'body.xml', path: '//GetPrice/@item', operator: '==', value: 'widget' },
          { target: 'body.xml', path: '//Currency', operator: '==', value: 'USD' }
        ]
      }
    };
    const nonMatchingRule = {
      id: 31,
      name: 'XML Body Mismatch',
      enabled: true,
      method: 'POST',
      intercept_url: 'https://api.example.com/*',
      matchers: {
        bodyMatchers: [{ target: 'body.xml', path: '//Currency', operator: '==', value: 'GBP' }]
      }
    };

    const matched = findMatchingRules(req, [matchingRule, nonMatchingRule]);
    assert.deepEqual(matched.map((r) => r.id), [30]);
  });

  it('matches raw/HTML request bodies via bodyMatchers', () => {
    const req = makeReq({
      headers: { 'content-type': 'text/html' },
      body: '<html><body><form action="/submit"><input name="token" value="xyz"/></form></body></html>'
    });
    const matchingRule = {
      id: 40,
      name: 'HTML Body Match',
      enabled: true,
      method: 'POST',
      intercept_url: 'https://api.example.com/*',
      matchers: {
        bodyMatchers: [{ target: 'body', path: '', operator: 'contains', value: 'action="/submit"' }]
      }
    };
    const nonMatchingRule = {
      id: 41,
      name: 'HTML Body Mismatch',
      enabled: true,
      method: 'POST',
      intercept_url: 'https://api.example.com/*',
      matchers: {
        bodyMatchers: [{ target: 'body', path: '', operator: 'contains', value: 'action="/other"' }]
      }
    };

    const matched = findMatchingRules(req, [matchingRule, nonMatchingRule]);
    assert.deepEqual(matched.map((r) => r.id), [40]);
  });
});

describe('JSON, XML, and HTML modification & edge cases', () => {
  it('updates wildcard array fields in JSON via applyJsonPathModification', () => {
    const json = JSON.stringify({ items: [{ price: 10 }, { price: 20 }] });
    const modified = applyJsonPathModification(json, '$.items[*].price', 'replace', '0');
    const parsed = JSON.parse(modified);
    assert.deepEqual(parsed.items, [{ price: 0 }, { price: 0 }]);
  });

  it('modifies pure XML via XPath (set, append, delete) without wrapping in HTML tags', () => {
    const xml = '<catalog><book id="1"><title>Alpha</title><note>Draft</note></book></catalog>';
    const afterSet = applyXPathModification(xml, '//book[@id="1"]/title', 'set', 'Beta');
    const afterAppend = applyXPathModification(afterSet, '//book/title', 'append', ' v2');
    const afterDelete = applyXPathModification(afterAppend, '//note', 'delete', '');

    assert.equal(afterDelete.includes('<html>'), false);
    assert.ok(afterDelete.includes('<title>Beta v2</title>'));
    assert.equal(afterDelete.includes('<note>'), false);
  });

  it('matches raw HTML response bodies and handles malformed JSON/XML gracefully', () => {
    const html = '<!doctype html><html><body><h1>Maintenance Mode</h1></body></html>';
    assert.equal(
      matchesResponseBody(html, [{ target: 'body', operator: 'contains', value: 'Maintenance Mode' }]),
      true
    );

    const malformedJson = '{not valid json';
    assert.equal(applyJsonPathModification(malformedJson, '$.a', 'set', '1'), malformedJson);

    const emptyXPath = applyXPathModification('<root/>', '', 'set', 'x');
    assert.equal(emptyXPath, '<root/>');
  });
});
