import test from 'node:test';
import assert from 'node:assert/strict';
import {MacPairing} from '../server/mac-pairing.ts';
import {cloudAuthorized} from '../server/cloud-access.ts';

test('Mac pairing codes expire, rotate and can be redeemed exactly once',()=>{
  const pairs=new MacPairing();
  const old=pairs.issue(100),fresh=pairs.issue(200);
  assert.equal(pairs.redeem(old.code,201),null);
  assert.equal(pairs.redeem(fresh.code,fresh.expires),null);
  const code=pairs.issue(400).code;
  const grant=pairs.redeem(code,401)!;
  assert.ok(grant);
  assert.equal(pairs.redeem(code,402),null);
  assert.equal(pairs.session(code,402),null);
  assert.equal(pairs.session(grant.token,grant.expires),null);
  const live=pairs.session(grant.token,402)!;
  pairs.close(grant.token);
  assert.ok(live.stop.signal.aborted);
  assert.equal(pairs.session(grant.token,403),null);
});
test('a Mac session cannot authorize owner, migration or permanent bridge routes',()=>{
  const pairs=new MacPairing();
  const {token}=pairs.redeem(pairs.issue().code)!;
  const req={headers:{'x-clarity-mac-session':token,'x-clarity-proxy-key':token,'x-clarity-bridge-key':token}};
  const env={CLARITY_CLOUD:'1',CLARITY_PROXY_KEY:'p'.repeat(48),CLARITY_BRIDGE_KEY:'b'.repeat(48)};
  for(const path of ['/api/codex/mac/pair','/api/export','/api/admin/migrate','/api/bridge/claim'])assert.equal(cloudAuthorized(req,path,env),false);
});
