import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { resolveDynamicTokens, type TokenContext } from '../app';

function makeCtx(overrides: Partial<TokenContext> = {}): TokenContext {
  return {
    bodyText: '',
    headers: {},
    query: {},
    graphql: null,
    ...overrides
  };
}

describe('resolveDynamicTokens', () => {
  it('resolves {{uuid}} to a valid UUID v4', () => {
    const out = resolveDynamicTokens('id={{uuid}}', makeCtx());
    assert.match(out, /^id=[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
  });

  it('resolves date tokens and date.addDays(n)', () => {
    const out = resolveDynamicTokens(
      '{{date.timestamp}}|{{date.now}}|{{date.iso}}|{{date.year}}|{{date.month}}|{{date.day}}|{{date.hour}}|{{date.minute}}|{{date.second}}|{{date.addDays(7)}}|{{date.addDays(-2)}}',
      makeCtx()
    );
    const parts = out.split('|');
    assert.equal(parts.length, 11);
    assert.match(parts[0], /^\d{13,}$/);
    assert.match(parts[1], /^\d{4}-\d{2}-\d{2}T/);
    assert.match(parts[2], /^\d{4}-\d{2}-\d{2}T/);
    assert.match(parts[3], /^\d{4}$/);
    assert.ok(parts[4].length > 0);
    assert.match(parts[5], /^\d{2}$/);
    assert.match(parts[6], /^\d{2}$/);
    assert.match(parts[7], /^\d{2}$/);
    assert.match(parts[8], /^\d{2}$/);

    const plus7 = new Date(parts[9]).getTime();
    const minus2 = new Date(parts[10]).getTime();
    const diffDays = Math.round((plus7 - minus2) / 86400000);
    assert.equal(diffDays, 9);
  });

  it('resolves request.headers.* and request.query.*', () => {
    const ctx = makeCtx({
      headers: { authorization: 'Bearer abc-123', 'x-tenant': 'acme' },
      query: { page: '2', filter: 'active' }
    });
    const out = resolveDynamicTokens(
      'auth={{request.headers.Authorization}},tenant={{request.headers.x-tenant}},page={{request.query.page}},missing={{request.query.none}}',
      ctx
    );
    assert.equal(out, 'auth=Bearer abc-123,tenant=acme,page=2,missing=');
  });

  it('resolves request.body.json.* and response.body.json.*', () => {
    const ctx = makeCtx({
      bodyText: JSON.stringify({ user: { id: 42, profile: { name: 'Ada' } }, items: [{ sku: 'A1' }] }),
      responseBody: JSON.stringify({ status: 'ok', meta: { count: 9 } })
    });
    const out = resolveDynamicTokens(
      'uid={{request.body.json.$.user.id}},name={{request.body.json.$.user.profile.name}},sku={{request.body.json.$.items[0].sku}},res={{response.body.json.$.meta.count}}',
      ctx
    );
    assert.equal(out, 'uid=42,name=Ada,sku=A1,res=9');
  });

  it('resolves request.body.xml.* and response.body.xml.*', () => {
    const ctx = makeCtx({
      bodyText: '<order id="99"><customer>Alice</customer></order>',
      responseBody: '<result code="200"><message>Saved</message></result>'
    });
    const out = resolveDynamicTokens(
      'cid={{request.body.xml.//order/@id}},cust={{request.body.xml.//customer}},code={{response.body.xml.//result/@code}},msg={{response.body.xml.//message}}',
      ctx
    );
    assert.equal(out, 'cid=99,cust=Alice,code=200,msg=Saved');
  });

  it('resolves GraphQL operation name and nested variables', () => {
    const ctx = makeCtx({
      graphql: {
        operationType: 'mutation',
        operationName: 'UpdateUser',
        variables: { input: { id: 'u-7', role: 'admin' } },
        query: 'mutation UpdateUser { ... }'
      }
    });
    const out = resolveDynamicTokens(
      'op={{request.operation.name}},id={{request.operation.variables.input.id}},role={{request.operation.variables.input.role}}',
      ctx
    );
    assert.equal(out, 'op=UpdateUser,id=u-7,role=admin');
  });

  it('leaves unknown tokens unchanged', () => {
    const out = resolveDynamicTokens('hello {{unknown.token}}!', makeCtx());
    assert.equal(out, 'hello {{unknown.token}}!');
  });
});
