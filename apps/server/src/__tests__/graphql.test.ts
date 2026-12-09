import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type express from 'express';
import { parseGraphQLRequest, matchesGraphQLCriteria } from '../app';

function makeReq(overrides: Partial<express.Request> = {}): express.Request {
  return {
    method: 'POST',
    url: 'https://api.example.com/graphql',
    headers: {},
    query: {},
    body: '',
    ...overrides
  } as unknown as express.Request;
}

describe('parseGraphQLRequest', () => {
  it('parses POST JSON query, operationName, and variables', () => {
    const req = makeReq({
      body: JSON.stringify({
        operationName: 'GetUser',
        query: 'query GetUser($id: ID!) { user(id: $id) { name } }',
        variables: { id: '123' }
      })
    });
    const parsed = parseGraphQLRequest(req);
    assert.deepEqual(parsed, {
      operationType: 'query',
      operationName: 'GetUser',
      variables: { id: '123' },
      query: 'query GetUser($id: ID!) { user(id: $id) { name } }'
    });
  });

  it('infers operationType and operationName for mutations and shorthand queries', () => {
    const mutReq = makeReq({
      body: JSON.stringify({ query: 'mutation CreateOrder($qty: Int) { createOrder(qty: $qty) { id } }' })
    });
    const mutParsed = parseGraphQLRequest(mutReq);
    assert.equal(mutParsed?.operationType, 'mutation');
    assert.equal(mutParsed?.operationName, 'CreateOrder');

    const shorthandReq = makeReq({
      body: JSON.stringify({ query: '{ viewer { email } }' })
    });
    const shortParsed = parseGraphQLRequest(shorthandReq);
    assert.equal(shortParsed?.operationType, 'query');
    assert.equal(shortParsed?.operationName, null);
  });

  it('parses GET GraphQL requests from query parameters', () => {
    const req = makeReq({
      method: 'GET',
      query: {
        query: 'subscription OnEvent { event { id } }',
        variables: '{"channel":"orders"}'
      }
    });
    const parsed = parseGraphQLRequest(req);
    assert.equal(parsed?.operationType, 'subscription');
    assert.equal(parsed?.operationName, 'OnEvent');
    assert.deepEqual(parsed?.variables, { channel: 'orders' });
  });

  it('returns null for non-GraphQL requests', () => {
    const req = makeReq({ body: JSON.stringify({ hello: 'world' }) });
    assert.equal(parseGraphQLRequest(req), null);
  });
});

describe('matchesGraphQLCriteria', () => {
  const sampleReq = makeReq({
    body: JSON.stringify({
      operationName: 'UpdateProfile',
      query: 'mutation UpdateProfile($input: ProfileInput!) { updateProfile(input: $input) { ok } }',
      variables: { input: { role: 'admin', active: true } }
    })
  });

  it('passes when no GraphQL criteria are configured', () => {
    assert.equal(matchesGraphQLCriteria(makeReq(), { matchers: {} }), true);
  });

  it('matches operationType, operationName, query, and nested variables', () => {
    const rule = {
      matchers: JSON.stringify({
        graphql: {
          operationType: 'mutation',
          operationName: { operator: '==', value: 'UpdateProfile' },
          query: { operator: 'contains', value: 'updateProfile' },
          variables: [
            { path: 'input.role', operator: '==', value: 'admin' },
            { path: 'input.active', operator: 'exists', value: '' }
          ]
        }
      })
    };
    assert.equal(matchesGraphQLCriteria(sampleReq, rule), true);
  });

  it('fails when operationType or variable value does not match', () => {
    const wrongOpType = {
      matchers: { graphql: { operationType: 'query' } }
    };
    assert.equal(matchesGraphQLCriteria(sampleReq, wrongOpType), false);

    const wrongVar = {
      matchers: {
        graphql: {
          variables: [{ path: 'input.role', operator: '==', value: 'guest' }]
        }
      }
    };
    assert.equal(matchesGraphQLCriteria(sampleReq, wrongVar), false);
  });

  it('fails when GraphQL criteria are set on a non-GraphQL request', () => {
    const restReq = makeReq({ body: '{"ping":true}' });
    const rule = { matchers: { graphql: { operationType: 'query' } } };
    assert.equal(matchesGraphQLCriteria(restReq, rule), false);
  });
});
